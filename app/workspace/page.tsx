"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import { onAuthStateChanged, signOut, User } from "firebase/auth";
import { auth } from "../../lib/firebase";

const sections = ["New chat", "Projects", "CRM", "Flow", "Insights", "Settings"];
const prompts = ["Create a growth strategy for my business", "Help me organize today's priorities", "Draft a professional client proposal", "Analyze a business idea"];

export default function WorkspacePage() {
  const [user, setUser] = useState<User | null>(null);
  const [active, setActive] = useState("New chat");
  const [input, setInput] = useState("");
  const [sent, setSent] = useState("");
  const [reply, setReply] = useState("");
  const [chatHistory, setChatHistory] = useState<{role: "user" | "model"; text: string}[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    if (!auth) { setAuthReady(true); return; }
    return onAuthStateChanged(auth, (current) => { setUser(current); setAuthReady(true); });
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const value = input.trim();
    if (!value || loading) return;
    setSent(value); setInput(""); setReply(""); setError(""); setLoading(true);
    const nextHistory = [...chatHistory, { role: "user" as const, text: value }];
    setChatHistory(nextHistory);
    try {
      const response = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: nextHistory }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "XENO couldn't respond. Please try again.");
      setReply(data.reply); setChatHistory([...nextHistory, { role: "model", text: data.reply }]);
    } catch (err) { setError(err instanceof Error ? err.message : "Something went wrong."); }
    finally { setLoading(false); }
  };

  if (!authReady) return <main className="xeno-workspace-loading">Initializing NEXUS…</main>;
  if (!user) return <main className="xeno-workspace-loading"><p>Sign in to access your private workspace.</p><Link href="/access">Go to secure access</Link></main>;

  return <main className="xeno-workspace">
    <aside className="xeno-sidebar">
      <Link href="/" className="xeno-ws-brand">XENO<span>AI</span><small>NEXUS WORKSPACE</small></Link>
      <button className="xeno-new-chat" onClick={() => { setActive("New chat"); setSent(""); setReply(""); setChatHistory([]); setInput(""); setError(""); }}>＋ New conversation</button>
      <p className="xeno-nav-label">WORKSPACE</p>
      <nav>{sections.map((item, i) => <button key={item} className={active === item ? "active" : ""} onClick={() => { setActive(item); setSent(""); }}><span className="xeno-nav-symbol">{["◈","▦","◎","⌘","▥","⚙"][i]}</span>{item}</button>)}</nav>
      <div className="xeno-sidebar-bottom"><div className="xeno-avatar">{(user.displayName || user.email || "X").slice(0,1).toUpperCase()}</div><div className="xeno-user-copy"><b>{user.displayName || "XENO User"}</b><span>{user.email}</span></div><button aria-label="Sign out" title="Sign out" onClick={() => signOut(auth!)}>↗</button></div>
    </aside>
    <section className="xeno-work-main">
      <header className="xeno-ws-top"><span><i className="xeno-live-dot"/> NEXUS / {active.toUpperCase()}</span><div><span className="xeno-plan">PERSONAL WORKSPACE</span><button className="xeno-profile" onClick={() => setActive("Settings")}>Profile</button></div></header>
      {active === "New chat" ? <div className="xeno-chat-area">
        <div className="xeno-chat-intro"><div className="xeno-core-orb"><span/></div><p className="xeno-eyebrow">XENO CORE · INTELLIGENCE INTERFACE</p><h1>Think beyond<br/><em>the ordinary.</em></h1><p className="xeno-chat-sub">Your intelligence layer for ideas, decisions, and business operations.</p></div>
        {chatHistory.length > 0 && <div className="xeno-conversation">{chatHistory.map((message, index) => <div className={"xeno-chat-message " + (message.role === "user" ? "user" : "assistant")} key={index}><span>{message.role === "user" ? "YOU" : "XENO CORE"}</span><p>{message.text}</p></div>)}{loading && <div className="xeno-chat-message assistant"><span>XENO CORE</span><p className="xeno-thinking">Thinking…</p></div>}{error && <div className="xeno-chat-error">{error}</div>}</div>}
        {!sent && <div className="xeno-prompt-grid">{prompts.map(p => <button key={p} onClick={() => setInput(p)}>{p}<span>↗</span></button>)}</div>}
        <form className="xeno-composer" onSubmit={submit}><textarea value={input} onChange={e=>setInput(e.target.value)} placeholder="Ask XENO anything…" rows={2}/><div><span>{loading ? "GEMINI · GENERATING RESPONSE" : "XENO CORE · GEMINI ENGINE"}</span><button type="submit" disabled={!input.trim() || loading}>{loading ? "…" : "↑"}</button></div></form>
        <p className="xeno-disclaimer">XENO may make mistakes. Verify important information.</p>
      </div> : <div className="xeno-module-view"><p className="xeno-eyebrow">NEXUS MODULE</p><div className="xeno-core-orb small"><span/></div><h1>{active}</h1><p>This module is part of the XENO AI workspace roadmap. Its functional build will follow the Core chat interface.</p><div className="xeno-module-status">MODULE STATUS <b>IN DEVELOPMENT</b></div><button onClick={() => setActive("New chat")}>Return to XENO Core</button></div>}
    </section>
  </main>;
}
