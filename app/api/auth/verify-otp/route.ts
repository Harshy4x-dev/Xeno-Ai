import { NextResponse } from "next/server";
import { createHash, timingSafeEqual } from "node:crypto";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminAuth, getAdminDb } from "../../../../lib/firebase-admin";
import { verifyTurnstile } from "../../../../lib/turnstile";

export const runtime = "nodejs";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const challengeId = (email: string) => createHash("sha256").update(email.toLowerCase()).digest("hex");

type VerificationResult = "valid" | "missing" | "expired" | "locked" | "incorrect" | "name_mismatch" | "already_used";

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
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const code = typeof body.code === "string" ? body.code.trim() : "";
    const name = typeof body.name === "string" ? body.name.trim().slice(0, 100) : "";
    const password = typeof body.password === "string" ? body.password : "";

    if (!emailPattern.test(email) || !/^\d{6}$/.test(code) || !name || password.length < 6) {
      return NextResponse.json({ error: "Enter your name, email, 6-digit code, and a password of at least 6 characters." }, { status: 400 });
    }

    if (!(await verifyTurnstile(body.turnstileToken, request))) {
      return NextResponse.json({ error: "Human verification failed. Please complete the challenge and try again." }, { status: 403 });
    }

    const secret = process.env.OTP_HASH_SECRET;
    if (!secret) return NextResponse.json({ error: "OTP service is not configured yet." }, { status: 503 });

    const ref = adminDb.collection("emailOtpChallenges").doc(challengeId(email));
    const actual = createHash("sha256").update(email + ":" + code + ":" + secret).digest("hex");

    // Keep attempt checks, increments, expiry checks and one-time consumption atomic.
    const result = await adminDb.runTransaction<VerificationResult>(async (transaction) => {
      const snapshot = await transaction.get(ref);
      if (!snapshot.exists) return "missing";

      const data = snapshot.data()!;
      if (data.consumedAt) return "already_used";

      const expiresAt = data.expiresAt as Timestamp | undefined;
      if (!expiresAt || expiresAt.toMillis() <= Date.now()) {
        transaction.delete(ref);
        return "expired";
      }

      const attempts = Number(data.attempts || 0);
      if (attempts >= 5) {
        transaction.delete(ref);
        return "locked";
      }

      if (String(data.name || "") !== name) return "name_mismatch";

      const expected = String(data.codeHash || "");
      const matched = expected.length === actual.length && timingSafeEqual(Buffer.from(expected), Buffer.from(actual));

      if (!matched) {
        if (attempts + 1 >= 5) transaction.delete(ref);
        else transaction.update(ref, { attempts: attempts + 1 });
        return attempts + 1 >= 5 ? "locked" : "incorrect";
      }

      transaction.update(ref, { consumedAt: FieldValue.serverTimestamp() });
      return "valid";
    });

    if (result !== "valid") {
      const responses: Record<Exclude<VerificationResult, "valid">, { error: string; status: number }> = {
        missing: { error: "No active code found. Request a new one.", status: 400 },
        expired: { error: "This code has expired. Request a new one.", status: 400 },
        locked: { error: "Too many incorrect attempts. Request a new code.", status: 429 },
        incorrect: { error: "That code is incorrect. Check it and try again.", status: 400 },
        name_mismatch: { error: "Name doesn't match the signup request. Request a new code.", status: 400 },
        already_used: { error: "This code has already been used. Request a new one.", status: 400 },
      };
      const response = responses[result];
      return NextResponse.json({ error: response.error }, { status: response.status });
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
