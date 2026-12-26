import { createHash } from "node:crypto";

function clientAddress(request: Request) {
  return request.headers.get("x-real-ip")?.trim()
    || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || "";
}

/** Enforce Turnstile on auth endpoints when its secret is configured. */
export async function verifyTurnstile(token: unknown, request: Request): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true; // Existing deployments retain compatibility until configured.
  if (typeof token !== "string" || !token || token.length > 2048) return false;

  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret, response: token, remoteip: clientAddress(request) }),
      signal: AbortSignal.timeout(8_000),
    });
    const result = await response.json().catch(() => null);
    return response.ok && result?.success === true;
  } catch {
    return false;
  }
}
