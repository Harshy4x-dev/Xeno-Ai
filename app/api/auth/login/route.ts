import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { getAdminAuth, getAdminDb } from "../../../../lib/firebase-admin";

export const runtime = "nodejs";

const WINDOW_MS = 15 * 60_000;
const ACCOUNT_MAX_FAILURES = 5;
const IP_MAX_ATTEMPTS = 10;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

function clientAddress(request: Request) {
  // Vercel's trusted edge proxy supplies these headers in production.
  return request.headers.get("x-real-ip")?.trim()
    || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || "";
}

async function reserveIpAttempt(db: ReturnType<typeof getAdminDb>, address: string) {
  if (!address) return { allowed: true as const, retryAfter: 0 };
  const ref = db.collection("loginIpRateLimits").doc(hash(address));
  const now = Date.now();
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data();
    const start = typeof data?.windowStart === "number" ? data.windowStart : 0;
    const count = typeof data?.count === "number" ? data.count : 0;
    const active = now >= start && now - start < WINDOW_MS;
    if (active && count >= IP_MAX_ATTEMPTS) {
      return { allowed: false as const, retryAfter: Math.max(1, Math.ceil((start + WINDOW_MS - now) / 1000)) };
    }
    tx.set(ref, {
      windowStart: active ? start : now,
      count: active ? count + 1 : 1,
      updatedAt: now,
    });
    return { allowed: true as const, retryAfter: 0 };
  });
}

async function checkAccountLock(db: ReturnType<typeof getAdminDb>, email: string) {
  const ref = db.collection("loginAccountProtection").doc(hash(email));
  const now = Date.now();
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data();
    const lockedUntil = Number(data?.lockedUntil || 0);
    if (lockedUntil > now) {
      return { locked: true, retryAfter: Math.max(1, Math.ceil((lockedUntil - now) / 1000)) };
    }
    // Start a fresh failure window after an expired lockout.
    if (lockedUntil && lockedUntil <= now) {
      tx.delete(ref);
    }
    return { locked: false, retryAfter: 0 };
  });
}

async function recordFailure(db: ReturnType<typeof getAdminDb>, email: string) {
  const ref = db.collection("loginAccountProtection").doc(hash(email));
  const now = Date.now();
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data();
    const start = typeof data?.windowStart === "number" ? data.windowStart : 0;
    const active = now >= start && now - start < WINDOW_MS;
    const failures = active && typeof data?.failures === "number" ? data.failures : 0;
    const next = failures + 1;
    const lockedUntil = next >= ACCOUNT_MAX_FAILURES ? now + WINDOW_MS : 0;
    tx.set(ref, {
      windowStart: active ? start : now,
      failures: next,
      lockedUntil,
      updatedAt: now,
    });
    return { locked: next >= ACCOUNT_MAX_FAILURES, retryAfter: lockedUntil ? 900 : 0 };
  });
}

async function clearAccountFailures(db: ReturnType<typeof getAdminDb>, email: string) {
  await db.collection("loginAccountProtection").doc(hash(email)).delete();
}

export async function POST(request: Request) {
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > 8 * 1024) {
      return NextResponse.json({ error: "Request is too large." }, { status: 413 });
    }

    let body: any;
    try { body = JSON.parse(raw); }
    catch { return NextResponse.json({ error: "Invalid request payload." }, { status: 400 }); }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
    }

    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (!emailPattern.test(email) || !password || password.length > 1024) {
      return NextResponse.json({ error: "Email or password is incorrect." }, { status: 401 });
    }

    const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
    if (!apiKey) {
      return NextResponse.json({ error: "Sign-in is temporarily unavailable." }, { status: 503 });
    }

    const db = getAdminDb();
    const ipLimit = await reserveIpAttempt(db, clientAddress(request));
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: "Too many sign-in attempts from this network. Please wait before trying again." },
        { status: 429, headers: { "Retry-After": String(ipLimit.retryAfter) } }
      );
    }

    const account = await checkAccountLock(db, email);
    if (account.locked) {
      return NextResponse.json(
        { error: "This account is temporarily locked after repeated failed sign-in attempts. Please try again later or reset your password." },
        { status: 423, headers: { "Retry-After": String(account.retryAfter) } }
      );
    }

    // Turnstile is enforced when the server secret is configured in Vercel.
    const turnstileSecret = process.env.TURNSTILE_SECRET_KEY;
    if (turnstileSecret) {
      const token = typeof body.turnstileToken === "string" ? body.turnstileToken : "";
      if (!token || token.length > 2048) {
        return NextResponse.json({ error: "Please complete the human verification challenge." }, { status: 403 });
      }
      const verification = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ secret: turnstileSecret, response: token, remoteip: clientAddress(request) }),
        signal: AbortSignal.timeout(8_000),
      });
      const verificationResult = await verification.json().catch(() => null);
      if (!verification.ok || verificationResult?.success !== true) {
        return NextResponse.json({ error: "Human verification failed. Please try again." }, { status: 403 });
      }
    }

    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, returnSecureToken: true }),
        signal: AbortSignal.timeout(12_000),
      }
    );
    const result = await response.json().catch(() => null);

    if (!response.ok || typeof result?.localId !== "string") {
      const errorCode = String(result?.error?.message || "");
      if (["EMAIL_NOT_FOUND", "INVALID_PASSWORD", "INVALID_LOGIN_CREDENTIALS", "USER_DISABLED"].includes(errorCode)) {
        const failure = await recordFailure(db, email);
        return NextResponse.json(
          { error: failure.locked
            ? "Too many failed sign-in attempts. This account is locked for 15 minutes."
            : "Email or password is incorrect." },
          failure.locked ? { status: 423, headers: { "Retry-After": "900" } } : { status: 401 }
        );
      }
      if (errorCode === "TOO_MANY_ATTEMPTS_TRY_LATER") {
        return NextResponse.json({ error: "Firebase has temporarily limited sign-in attempts. Please wait and try again." }, { status: 429 });
      }
      return NextResponse.json({ error: "Sign-in is temporarily unavailable. Please try again." }, { status: 503 });
    }

    await clearAccountFailures(db, email);
    const customToken = await getAdminAuth().createCustomToken(result.localId);
    return NextResponse.json({ customToken, message: "Signed in. Opening your XENO workspace…" });
  } catch (error) {
    console.error("XENO login protection failed:", error instanceof Error ? error.name : "Unknown error");
    return NextResponse.json({ error: "Sign-in is temporarily unavailable. Please try again." }, { status: 503 });
  }
}
