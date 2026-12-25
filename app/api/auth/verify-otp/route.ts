import { NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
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
    const code = typeof body.code === "string" ? body.code.trim() : "";
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!emailPattern.test(email) || !/^\d{6}$/.test(code) || !name || password.length < 6) {
      return NextResponse.json({ error: "Enter your name, email, 6-digit code, and a password of at least 6 characters." }, { status: 400 });
    }

    const secret = process.env.OTP_HASH_SECRET;
    if (!secret) return NextResponse.json({ error: "OTP service is not configured yet." }, { status: 503 });

    const ref = adminDb.collection("emailOtpChallenges").doc(challengeId(email));
    const snapshot = await ref.get();
    if (!snapshot.exists) {
      return NextResponse.json({ error: "No active code found. Request a new one." }, { status: 400 });
    }

    const data = snapshot.data()!;
    const expiresAt = data.expiresAt as Timestamp;
    if (!expiresAt || expiresAt.toMillis() <= Date.now()) {
      await ref.delete();
      return NextResponse.json({ error: "This code has expired. Request a new one." }, { status: 400 });
    }

    if (Number(data.attempts || 0) >= 5) {
      await ref.delete();
      return NextResponse.json({ error: "Too many incorrect attempts. Request a new code." }, { status: 429 });
    }

    const expected = String(data.codeHash || "");
    const actual = createHash("sha256").update(email + ":" + code + ":" + secret).digest("hex");
    const matched = expected.length === actual.length && timingSafeEqual(Buffer.from(expected), Buffer.from(actual));

    if (!matched) {
      await ref.update({ attempts: Number(data.attempts || 0) + 1 });
      return NextResponse.json({ error: "That code is incorrect. Check it and try again." }, { status: 400 });
    }

    if (String(data.name || "") !== name) {
      return NextResponse.json({ error: "Name doesn't match the signup request. Request a new code." }, { status: 400 });
    }

    const user = await adminAuth.createUser({ email, displayName: name, password, emailVerified: true });
    const customToken = await adminAuth.createCustomToken(user.uid);
    await ref.delete();

    return NextResponse.json({ customToken, message: "Email verified. Your account is ready." });
  } catch (error) {
    const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
    if (code === "auth/email-already-exists") {
      return NextResponse.json({ error: "An account already exists with this email. Try signing in." }, { status: 409 });
    }
    return NextResponse.json({ error: "Unable to verify the code right now. Please try again." }, { status: 500 });
  }
}
