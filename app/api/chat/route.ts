import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

type ChatMessage = { role: "user" | "model"; text: string };

const SYSTEM_PROMPT =
  "You are XENO Core, the intelligent assistant inside XENO AI. Be clear, helpful, thoughtful, and practical. Support creative work, planning, learning, coding, and business operations. Use a confident but friendly tone. Do not claim to have performed external actions you did not perform. When a task would require an external action, explain what you can do and ask for approval before taking it.";

function extractText(data: any): string {
  if (typeof data?.output_text === "string") return data.output_text.trim();

  const chunks: string[] = [];
  if (Array.isArray(data?.output)) {
    for (const item of data.output) {
      if (!Array.isArray(item?.content)) continue;
      for (const part of item.content) {
        if (part?.type === "output_text" && typeof part.text === "string") {
          chunks.push(part.text);
        }
      }
    }
  }
  return chunks.join("\n").trim();
}

export async function POST(request: NextRequest) {
  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "The Grok API key is not configured on the server." },
      { status: 500 }
    );
  }

  try {
    const body = await request.json();
    const messages = body?.messages as ChatMessage[] | undefined;

    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 30) {
      return NextResponse.json(
        { error: "Please send a valid conversation (up to 30 messages)." },
        { status: 400 }
      );
    }

    const input = messages.map((message) => {
      if (!message || !["user", "model"].includes(message.role) || typeof message.text !== "string") {
        throw new Error("Invalid message format.");
      }

      const text = message.text.trim().slice(0, 8000);
      if (!text) throw new Error("Messages cannot be empty.");

      return {
        role: message.role === "model" ? "assistant" : "user",
        content: text,
      };
    });

    const response = await fetch("https://api.x.ai/v1/responses", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "grok-4.7",
        input: [
          { role: "system", content: SYSTEM_PROMPT },
          ...input,
        ],
        max_output_tokens: 2048,
        store: false,
      }),
      signal: AbortSignal.timeout(60000),
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const providerMessage =
        typeof data?.error?.message === "string" ? data.error.message : "";
      console.error("xAI API returned status", response.status, providerMessage);

      const message =
        response.status === 401 || response.status === 403
          ? "Grok rejected the API key. Check that XAI_API_KEY is valid and your xAI account has API access."
          : response.status === 429
            ? "Grok usage limit or available credits reached. Check your xAI API account and try again."
            : response.status === 400
              ? "Grok could not accept this request. Please shorten your message or try again."
              : "Grok could not complete the request. Please try again.";

      return NextResponse.json(
        { error: message },
        { status: response.status === 429 ? 429 : 502 }
      );
    }

    const reply = extractText(data);
    if (!reply) {
      console.error("xAI returned no text output", data?.status || "unknown status");
      return NextResponse.json(
        { error: "Grok returned an empty response. Please try again." },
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
