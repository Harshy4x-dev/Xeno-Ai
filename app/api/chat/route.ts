import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

type ChatMessage = { role: "user" | "model"; text: string };

export async function POST(request: NextRequest) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "The Gemini API key is not configured on the server." }, { status: 500 });
  }

  try {
    const body = await request.json();
    const messages = body?.messages as ChatMessage[] | undefined;

    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 30) {
      return NextResponse.json({ error: "Please send a valid conversation (up to 30 messages)." }, { status: 400 });
    }

    const contents = messages.map((message) => {
      if (!message || !["user", "model"].includes(message.role) || typeof message.text !== "string") {
        throw new Error("Invalid message format.");
      }
      const text = message.text.trim().slice(0, 8000);
      if (!text) throw new Error("Messages cannot be empty.");
      return { role: message.role, parts: [{ text }] };
    });

    const response = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{
              text: "You are XENO Core, the intelligent assistant inside XENO AI. Be clear, helpful, thoughtful, and practical. Support creative work, planning, learning, coding, and business operations. Use a confident but friendly tone. Do not claim to have performed external actions you did not perform."
            }]
          },
          contents,
          generationConfig: { temperature: 0.7, maxOutputTokens: 2048 }
        }),
        signal: AbortSignal.timeout(60000)
      }
    );

    const data = await response.json();
    if (!response.ok) {
      console.error("Gemini API returned status", response.status, data?.error?.message || "No provider error message");
      return NextResponse.json(
        { error: response.status === 401 || response.status === 403
          ? "Gemini rejected the API key. Check that the key is valid and the Gemini API is enabled."
          : response.status === 404
            ? "The configured Gemini model is unavailable. XENO is switching to a newer model; please try again after deployment."
            : response.status === 429
              ? "Gemini usage limit reached. Please wait a little and try again."
              : "Gemini could not complete the request. Please try again." },
        { status: response.status === 429 ? 429 : 502 }
      );
    }

    const reply = data?.candidates?.[0]?.content?.parts
      ?.map((part: { text?: string }) => part.text || "")
      .join("")
      .trim();

    if (!reply) {
      return NextResponse.json({ error: "Gemini returned an empty response. Please try again." }, { status: 502 });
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
    return NextResponse.json({ error: "Unable to reach XENO Core right now. Please try again." }, { status: 500 });
  }
}
