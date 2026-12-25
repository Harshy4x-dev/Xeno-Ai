import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

type ChatMessage = { role: "user" | "model"; text: string };

export async function POST(request: NextRequest) {
  const apiKey = process.env.XAI_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "The Grok API key is not configured on the server." }, { status: 500 });
  }

  try {
    const body = await request.json();
    const messages = body?.messages as ChatMessage[] | undefined;

    if (!Array.isArray(messages) || messages.length === 0 || messages.length > 30) {
      return NextResponse.json({ error: "Please send a valid conversation (up to 30 messages)." }, { status: 400 });
    }

    const chatMessages = messages.map((message) => {
      if (!message || !["user", "model"].includes(message.role) || typeof message.text !== "string") {
        throw new Error("Invalid message format.");
      }
      const content = message.text.trim().slice(0, 8000);
      if (!content) throw new Error("Messages cannot be empty.");
      return { role: message.role === "model" ? "assistant" : "user", content };
    });

    const response = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`
      },
      body: JSON.stringify({
        model: "grok-4.7",
        messages: [
          {
            role: "system",
            content: "You are XENO Core, the intelligent assistant inside XENO AI. Be clear, helpful, thoughtful, and practical. Support creative work, planning, learning, coding, and business operations. Use a confident but friendly tone. Do not claim to have performed external actions you did not perform."
          },
          ...chatMessages
        ],
        temperature: 0.7,
        max_tokens: 2048
      }),
      signal: AbortSignal.timeout(60000)
    });

    const data = await response.json();
    if (!response.ok) {
      console.error("xAI API returned status", response.status, data?.error?.message || "No provider error message");
      return NextResponse.json(
        { error: response.status === 401 || response.status === 403
          ? "Grok rejected the API key. Check that XAI_API_KEY is valid and your xAI account has API access."
          : response.status === 429
            ? "Grok usage limit or available credits reached. Check your xAI API account and try again."
            : "Grok could not complete the request. Please try again." },
        { status: response.status === 429 ? 429 : 502 }
      );
    }

    const content = data?.choices?.[0]?.message?.content;
    const reply = typeof content === "string"
      ? content.trim()
      : Array.isArray(content)
        ? content.map((part: { text?: string }) => part?.text || "").join("").trim()
        : "";

    if (!reply) {
      return NextResponse.json({ error: "Grok returned an empty response. Please try again." }, { status: 502 });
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
