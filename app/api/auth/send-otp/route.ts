import { NextResponse } from "next/server";
import { createHash, randomInt } from "node:crypto";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminAuth, getAdminDb } from "../../../../lib/firebase-admin";

export const runtime = "nodejs";

const emailPattern = /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/;
const challengeId = (email: string) => createHash("sha256").update(email.toLowerCase()).digest("hex");

export async function POST(request: Request) {
  try {
    const adminAuth = getAdminAuth();
    const adminDb = getAdminDb();
    const body = await request.json();
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";

    if (!emailPattern.test(email)) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }
    if (!name) {
      return NextResponse.json({ error: "Enter your name to create an account." }, { status: 400 });
    }

    const apiKey = process.env.RESEND_API_KEY;
    const from = process.env.XENO_OTP_FROM;
    const secret = process.env.OTP_HASH_SECRET;
    if (!apiKey || !from || !secret) {
      return NextResponse.json({ error: "OTP email service is not configured yet." }, { status: 503 });
    }

    const existing = await adminAuth.getUserByEmail(email).catch((error: { code?: string }) => {
      if (error.code === "auth/user-not-found") return null;
      throw error;
    });
    if (existing) {
      return NextResponse.json({ error: "An account already exists with this email. Try signing in." }, { status: 409 });
    }

    const id = challengeId(email);
    const ref = adminDb.collection("emailOtpChallenges").doc(id);
    const now = Date.now();
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    const codeHash = createHash("sha256").update(email + ":" + code + ":" + secret).digest("hex");

    await adminDb.runTransaction(async (tx) => {
      const snapshot = await tx.get(ref);
      const sentAt = snapshot.exists ? Number(snapshot.data()?.sentAtMs || 0) : 0;
      if (now - sentAt < 60_000) {
        throw new Error("Please wait 60 seconds before requesting another code.");
      }
      tx.set(ref, {
        email,
        name,
        codeHash,
        attempts: 0,
        sentAtMs: now,
        expiresAt: Timestamp.fromMillis(now + 10 * 60_000),
        createdAt: FieldValue.serverTimestamp()
      });
    });

    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [email],
        subject: "Your XENO AI verification code",
        text: `Your XENO AI verification code is ${code}. It expires in 10 minutes. If you didn't request this, you can ignore this email.`,
        html: `<div style="font-family:Arial,sans-serif;background:#05070b;color:#f4f7fa;padding:32px"><p style="color:#00d9ff;letter-spacing:3px">XENO AI · NEXUS</p><h1>Your verification code</h1><p>Use this code to create your XENO account.</p><div style="font-size:36px;letter-spacing:10px;font-weight:700;padding:18px 0">${code}</div><p>This code expires in 10 minutes. If you didn't request it, ignore this email.</p></div>`
      })
    });

    if (!response.ok) {
      await ref.delete();
      return NextResponse.json({ error: "We couldn't send the email. Check the sender setup in Resend and try again." }, { status: 502 });
    }

    return NextResponse.json({ message: "A 6-digit code has been sent. Check your inbox." });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Something went wrong.";
    const status = message.includes("wait 60 seconds") ? 429 : 500;
    return NextResponse.json({ error: status === 429 ? message : "Unable to send a verification code right now." }, { status });
  }
}
