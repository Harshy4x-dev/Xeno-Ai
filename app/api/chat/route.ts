import { NextRequest, NextResponse } from "next/server";
import { getAdminAuth, getAdminDb } from "../../../lib/firebase-admin";

export const runtime = "nodejs";

type ChatMessage = { role: "user" | "model"; text: string };

const SYSTEM_PROMPT =
  "You are XENO Core, the intelligent assistant inside XENO AI. Be clear, helpful, thoughtful, and practical. Support creative work, planning, learning, coding, and business operations. Use a confident but friendly tone. Do not claim to have performed external actions you did not perform. When a task would require an external action, explain what you can do and ask for approval before taking it.";

const CHAT_WINDOW_MS = 60_000;
const CHAT_REQUESTS_PER_WINDOW = 12;
const MAX_BODY_BYTES = 128 * 1024;

function extractText(data: any): string {
  const parts = data?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return "";
  return parts
    .filter((part: any) => typeof part?.text === "string")
    .map((part: any) => part.text)
    .join("\n")
    .trim();
}

async function reserveChatRequest(uid: string) {
  const db = getAdminDb();
  const ref = db.collection("chatRateLimits").doc(uid);
  const now = Date.now();

  return db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(ref);
    const data = snapshot.data();
    const windowStart =
      typeof data?.windowStart === "number" ? data.windowStart : 0;
    const count = typeof data?.count === "number" ? data.count : 0;
    const windowIsActive = now - windowStart < CHAT_WINDOW_MS && now >= windowStart;

    if (windowIsActive && count >= CHAT_REQUESTS_PER_WINDOW) {
      return {
        allowed: false as const,
        retryAfter: Math.max(1, Math.ceil((windowStart + CHAT_WINDOW_MS - now) / 1000)),
      };
    }

    transaction.set(
      ref,
      {
        windowStart: windowIsActive ? windowStart : now,
        count: windowIsActive ? count + 1 : 1,
        updatedAt: now,
      },
      { merge: true }
    );

    return { allowed: true as const, retryAfter: 0 };
  });
}

export async function POST(request: NextRequest) {
  const authorization = request.headers.get("authorization") || "";
  const tokenMatch = authorization.match(/^Bearer\\s+(.+)$/i);
  if (!tokenMatch) {
    return NextResponse.json({ error: "Sign in to use XENO Core." }, { status: 401 });
  }

  let uid: string;
  try {
    const decodedToken = await getAdminAuth().verifyIdToken(tokenMatch[1]);
    uid = decodedToken.uid;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("Firebase Admin credentials are missing")) {
      return NextResponse.json({ error: "XENO authentication is temporarily unavailable. Please try again later." }, { status: 503 });
    }
    return NextResponse.json({ error: "Your session is invalid or expired. Please sign in again." }, { status: 401 });
  }

  let rawBody: string;
  try {
    rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
      return NextResponse.json({ error: "This conversation is too large. Please shorten it and try again." }, { status: 413 });
    }
  } catch {
    return NextResponse.json({ error: "Unable to read the conversation. Please try again." }, { status: 400 });
  }

  // Reserve a per-account request slot before calling the paid AI provider.
  // Fail closed if Firestore is unavailable so the limit cannot be bypassed.
  try {
    const limit = await reserveChatRequest(uid);
    if (!limit.allowed) {
      return NextResponse.json(
        { error: "You've reached the XENO Core request limit. Please wait a moment and try again." },
        { status: 429, headers: { "Retry-After": String(limit.retryAfter) } }
      );
    }
  } catch (error) {
    console.error("XENO chat rate-limit check failed:", error instanceof Error ? error.name : "Unknown error");
    return NextResponse.json(
      { error: "XENO Core is temporarily unavailable while account protection is checked. Please try again shortly." },
      { status: 503 }
    );
  }

  const apiKey =
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY;

  if (!apiKey) {
    return NextResponse.json(
      { error: "The Gemini API key is not configured on the server. Add GEMINI_API_KEY in Vercel." },
      { status: 500 }
    );
  }

  try {
    let body: any;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: "The conversation payload is not valid JSON." }, { status: 400 });
    }
    const messages = body?.messages as ChatMessage[] | undefined;

    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 30) {
      return NextResponse.json(
        { error: "Please send a valid conversation (up to 30 messages)." },
        { status: 400 }
      );
    }

    const contents = messages.map((message) => {
      if (!message || !["user", "model"].includes(message.role) || typeof message.text !== "string") {
        throw new Error("Invalid message format.");
      }

      const text = message.text.trim().slice(0, 8000);
      if (!text) throw new Error("Messages cannot be empty.");

      return {
        role: message.role === "model" ? "model" : "user",
        parts: [{ text }],
      };
    });

    const requestBody = JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents,
      generationConfig: { maxOutputTokens: 2048 },
    });

    // Briefly retry temporary provider overload before returning an error.
    let response: Response | null = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      response = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: requestBody,
          signal: AbortSignal.timeout(60000),
        }
      );
      if (response.status !== 503 || attempt === 2) break;
      await new Promise((resolve) => setTimeout(resolve, 900 * (attempt + 1)));
    }

    if (!response) throw new Error("Gemini request did not produce a response.");

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const providerMessage =
        typeof data?.error?.message === "string" ? data.error.message : "";
      console.error("Gemini API returned status", response.status, providerMessage);

      const message =
        response.status === 401 || response.status === 403
          ? "Gemini rejected the API key. Check that GEMINI_API_KEY is valid and your Google AI account has API access."
          : response.status === 429
            ? "Gemini usage limit reached. Check your Gemini API quota and try again."
            : response.status === 400
              ? "Gemini could not accept this request. Please shorten your message or try again."
              : response.status === 404
                ? "The Gemini model or API endpoint was not found. Check model access in your Google AI account."
                : "Gemini could not complete the request. Please try again.";

      return NextResponse.json(
        { error: message },
        { status: response.status === 429 ? 429 : 502 }
      );
    }

    const reply = extractText(data);
    if (!reply) {
      const reason = data?.candidates?.[0]?.finishReason;
      console.error("Gemini returned no text output", reason || "unknown finish reason");
      return NextResponse.json(
        { error: "Gemini returned an empty response. Please try again." },
        { status: 502 }
      );
    }

    return NextResponse.json({ reply });
  } catch (error) {
    if (error instanceof Error && error.message === "Invalid message format.") {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    if (error instanceof Error && error.message === "Messages cannot be empty.") {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    console.error("XENO chat route failed:", error instanceof Error ? error.name : "Unknown error");
    return NextResponse.json(
      { error: "Unable to reach XENO Core right now. Please try again." },
      { status: 500 }
    );
  }
}
