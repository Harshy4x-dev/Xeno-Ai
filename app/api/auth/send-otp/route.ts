import { NextResponse } from "next/server";
import { createHash, randomInt } from "node:crypto";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminAuth, getAdminDb } from "../../../../lib/firebase-admin";
import { verifyTurnstile } from "../../../../lib/turnstile";

export const runtime = "nodejs";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const challengeId = (email: string) => createHash("sha256").update(email.toLowerCase()).digest("hex");
const IP_WINDOW_MS = 15 * 60_000;
const IP_MAX_REQUESTS = 5;

async function reserveIpOtpRequest(db: ReturnType<typeof getAdminDb>, request: Request) {
  // Vercel supplies the client address through its proxy headers. Store only a
  // one-way hash; never persist the raw IP address.
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const address = forwarded || request.headers.get("x-real-ip")?.trim();
  if (!address) return; // Local/dev environments may not provide proxy headers.

  const key = createHash("sha256").update(address).digest("hex");
  const ref = db.collection("otpIpRateLimits").doc(key);
  const now = Date.now();

  await db.runTransaction(async (tx) => {
    const snapshot = await tx.get(ref);
    const data = snapshot.data();
    const start = typeof data?.windowStart === "number" ? data.windowStart : 0;
    const count = typeof data?.count === "number" ? data.count : 0;
    const active = now >= start && now - start < IP_WINDOW_MS;

    if (active && count >= IP_MAX_REQUESTS) {
      throw new Error("Too many verification requests from this network. Please wait 15 minutes.");
    }

    tx.set(ref, {
      windowStart: active ? start : now,
      count: active ? count + 1 : 1,
      updatedAt: now,
    });
  });
}

function verificationEmail(code: string, expiresInMinutes = 10) {
  const safe = code.replace(/[^a-zA-Z0-9]/g, "");
  const subject = "Your XENO AI verification code";

  const text = `Your XENO AI verification code is ${safe}.
It expires in ${expiresInMinutes} minutes.
If you didn't request this, you can ignore this email. Never share this code with anyone.`;

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${subject}</title>
</head>
<body style="margin:0;padding:0;background:#05070b;">
<div style="display:none;max-height:0;overflow:hidden;">Use this code to verify your email. It expires in ${expiresInMinutes} minutes.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#05070b" style="background:#05070b;">
<tr><td align="center" style="padding:32px 16px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#0b1119" style="max-width:480px;background:#0b1119;border:1px solid #1c2733;border-radius:12px;font-family:Arial,Helvetica,sans-serif;">
    <tr><td style="padding:28px 32px 0;font-size:20px;font-weight:bold;color:#f4f7fa;">XENO <span style="color:#00d9ff;font-size:14px;">AI</span></td></tr>
    <tr><td style="padding:28px 32px 0;font-size:24px;font-weight:bold;color:#f4f7fa;">Verify your email</td></tr>
    <tr><td style="padding:12px 32px 0;font-size:15px;line-height:24px;color:#aab6c2;">Enter this code to continue:</td></tr>
    <tr><td style="padding:20px 32px;">
      <div style="background:#05070b;border:1px solid #00d9ff;border-radius:8px;padding:18px;text-align:center;font-family:'Courier New',monospace;font-size:34px;font-weight:bold;letter-spacing:8px;color:#a6f0ff;">${safe}</div>
    </td></tr>
    <tr><td style="padding:0 32px;font-size:14px;line-height:22px;color:#aab6c2;">This code expires in ${expiresInMinutes} minutes. Never share it with anyone.</td></tr>
    <tr><td style="padding:20px 32px 28px;font-size:12px;line-height:20px;color:#8495a5;">If you didn't request this code, you can safely ignore this email.</td></tr>
  </table>
  <p style="font-family:Arial,Helvetica,sans-serif;font-size:11px;color:#6f7f8e;margin:20px 0 0;">XENO AI · Intelligence, in motion.</p>
</td></tr>
</table>
</body>
</html>`;

  return { subject, html, text };
}

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > 8 * 1024) {
      return NextResponse.json({ error: "Request is too large." }, { status: 413 });
    }
    let body: any;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }

    const adminAuth = getAdminAuth();
    const adminDb = getAdminDb();
    await reserveIpOtpRequest(adminDb, request);
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";

    if (!emailPattern.test(email)) {
      return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });
    }
    if (!name) {
      return NextResponse.json({ error: "Enter your name to create an account." }, { status: 400 });
    }

    if (!(await verifyTurnstile(body.turnstileToken, request))) {
      return NextResponse.json({ error: "Human verification failed. Please complete the challenge and try again." }, { status: 403 });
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
        ...verificationEmail(code, 10)
      }),
      signal: AbortSignal.timeout(12_000)
    });

    if (!response.ok) {
      await ref.delete();
      return NextResponse.json({ error: "We couldn't send the email. Check the sender setup in Resend and try again." }, { status: 502 });
    }

    return NextResponse.json({ message: "A 6-digit code has been sent. Check your inbox." });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Something went wrong.";
    const status = message.includes("wait 60 seconds") || message.includes("wait 15 minutes") ? 429 : 500;
    return NextResponse.json({ error: status === 429 ? message : "Unable to send a verification code right now." }, { status });
  }
}
