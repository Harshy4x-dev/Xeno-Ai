"use client";

import Link from "next/link";

import { FormEvent, useEffect, useRef, useState } from "react";
import { startNexus } from "./nexus-engine";

// Words wrapped in *asterisks* are highlighted.
const scenes = [
  { tab: "Start", kicker: "THE INTELLIGENCE LAYER FOR BUSINESS", title: "BUSINESS, IN A NEW *DIMENSION.*", body: "Your business has a thousand moving parts. XENO brings them together with one intelligence." },
  { tab: "Idea", kicker: "A DIFFERENT WAY TO OPERATE", title: "Not another tool. A *smarter* way to run business.", body: "XENO is being built to connect customers, decisions, projects, money and workflows." },
  { tab: "Core", kicker: "01 / MODULE", title: "XENO *Core*", body: "A central intelligence that understands your business, remembers context and helps you make better decisions.", node: 0 },
  { tab: "CRM", kicker: "02 / MODULE", title: "XENO *CRM*", body: "Bring customers, conversations, relationships and opportunities into one connected view.", node: 1 },
  { tab: "Flow", kicker: "03 / MODULE", title: "XENO *Flow*", body: "Connect repetitive work into intelligent workflows that move your business forward.", node: 2 },
  { tab: "Insights", kicker: "04 / MODULE", title: "XENO *Insights*", body: "Turn activity and business data into clear signals, patterns and next steps.", node: 3 },
  { tab: "Why", kicker: "THE XENO PRINCIPLE", title: "Clarity from *complexity.*", body: "Less switching. Less scattered context. More room to think, decide and move." },
  { tab: "Join", kicker: "THE NEXT WAY TO WORK", title: "Your business. *One intelligence.*", body: "XENO AI is taking shape. Be part of what comes next." }
];

// Sample product panels for the four modules. Static markup with made-up data.
const demos = [
  "<div class=\"demo\"><p class=\"tag\"><span>Ask XENO</span><span>Concept · sample data</span></p><div class=\"ask\" style=\"--d:0\">What needs my attention today?</div><div class=\"line\" style=\"--d:1\"><span>Invoice for Client A</span><b>Overdue</b></div><div class=\"line\" style=\"--d:2\"><span>Proposal for Client B</span><b>Due today</b></div></div>",
  "<div class=\"demo\"><p class=\"tag\"><span>Customer</span><span>Concept · sample data</span></p><div class=\"line\" style=\"--d:0\"><span>Client A</span><b>Active</b></div><div class=\"line\" style=\"--d:1\"><span>Last message</span><em>Asked for a new quote</em></div><div class=\"line\" style=\"--d:2\"><span>Next step</span><em>Send quote Friday</em></div></div>",
  "<div class=\"demo\"><p class=\"tag\"><span>Workflow</span><span>Concept · sample data</span></p><div class=\"step\" style=\"--d:0\">New enquiry received</div><div class=\"step\" style=\"--d:1\">Contact added to CRM</div><div class=\"step\" style=\"--d:2\">Follow-up scheduled</div></div>",
  "<div class=\"demo\"><p class=\"tag\"><span>Weekly enquiries</span><span>Concept · sample data</span></p><div class=\"bars\"><i style=\"--h:30%;--d:0\"></i><i style=\"--h:42%;--d:1\"></i><i style=\"--h:38%;--d:2\"></i><i style=\"--h:55%;--d:3\"></i><i style=\"--h:64%;--d:4\"></i><i style=\"--h:82%;--d:5\"></i></div><div class=\"ask\" style=\"--d:3\">Enquiries are trending up over six weeks.</div></div>"
];

// Set in .env.local: any URL that accepts a JSON POST of { email }.
const WAITLIST_ENDPOINT = process.env.NEXT_PUBLIC_WAITLIST_ENDPOINT;

function Title({ text }: { text: string }) {
  let highlight = false;
  return (
    <>
      {text.split(" ").map((word, i) => {
        if (word.startsWith("*")) highlight = true;
        const className = highlight ? "w hi" : "w";
        if (word.endsWith("*")) highlight = false;
        return <span key={i}><span className={className} style={{ animationDelay: `${i * 45}ms` }}>{word.replace(/\*/g, "")}</span>{" "}</span>;
      })}
    </>
  );
}

function WaitlistForm() {
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const email = new FormData(e.currentTarget).get("email");
    if (!WAITLIST_ENDPOINT) return setMessage("Signups aren't open yet. Please check back soon.");
    setSending(true);
    try {
      const res = await fetch(WAITLIST_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ email })
      });
      setMessage(res.ok ? "You're on the list." : "That didn't go through. Please try again.");
    } catch {
      setMessage("That didn't go through. Please try again.");
    }
    setSending(false);
  };

  return (
    <>
      <form onSubmit={submit}>
        <input type="email" name="email" required autoComplete="email" placeholder="you@company.com" aria-label="Work email" />
        <button className="cta" disabled={sending}>{sending ? "Sending…" : "Get early access"}</button>
      </form>
      <p role="status">{message}</p>
    </>
  );
}

export default function Home() {
  const rootRef = useRef<HTMLElement>(null);
  const globeRef = useRef<HTMLCanvasElement>(null);
  const starsRef = useRef<HTMLCanvasElement>(null);
  const tabsRef = useRef<HTMLElement>(null);
  const engine = useRef<{ select: (i: number) => void; stop: () => void } | null>(null);
  const [active, setActive] = useState(0);
  const [ready, setReady] = useState(false);
  const [showIntro, setShowIntro] = useState(true);

  useEffect(() => {
    const timer = window.setTimeout(() => setShowIntro(false), 2800);
    return () => window.clearTimeout(timer);
  }, []);

  const go = (i: number) => rootRef.current?.querySelectorAll("section")[i]?.scrollIntoView();

  useEffect(() => {
    document.documentElement.classList.add("x3d-snap");
    engine.current = startNexus(globeRef.current!);
    setReady(true);

    const sections = Array.from(rootRef.current!.querySelectorAll("section"));
    const observer = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(sections.indexOf(e.target as HTMLElement))),
      { threshold: 0.6 }
    );
    sections.forEach((s) => observer.observe(s));

    // Quiet star field that drifts towards the viewer.
    const canvas = starsRef.current!, ctx = canvas.getContext("2d")!;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const stars = Array.from({ length: 90 }, () => [Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random()]);
    let frame = 0;
    const draw = () => {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      ctx.clearRect(0, 0, w, h);
      for (const s of stars) {
        if (!still) s[2] -= 0.0005;
        if (s[2] <= 0.05) s[2] = 1;
        ctx.fillStyle = `rgba(166,240,255,${(1 - s[2]) * 0.4})`;
        ctx.fillRect(w / 2 + (s[0] / s[2]) * w * 0.3, h / 2 + (s[1] / s[2]) * h * 0.3, 2 - s[2], 2 - s[2]);
      }
      if (!still) frame = requestAnimationFrame(draw);
    };
    draw();

    return () => {
      document.documentElement.classList.remove("x3d-snap");
      engine.current?.stop();
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    engine.current?.select(scenes[active].node ?? -1);
    const nav = tabsRef.current!, tab = nav.children[active] as HTMLElement;
    nav.scrollTo({ left: tab.offsetLeft - nav.clientWidth / 2 + tab.offsetWidth / 2 });
  }, [active]);

  return (
    <main ref={rootRef} className={`x3d${ready ? " ready" : ""}${scenes[active].node !== undefined ? " mod" : ""}`}>
      {showIntro && <div className="xeno-intro-screen" role="status" aria-label="XENO AI loading"><div className="xeno-intro-grid" /><div className="xeno-intro-orb"><i/><i/><i/><b/></div><div className="xeno-intro-wordmark">XENO<span>AI</span></div><p className="xeno-intro-caption">INTELLIGENCE, IN MOTION.</p><div className="xeno-intro-progress"><i/></div><span className="xeno-intro-loading">INITIALIZING NEXUS <b>...</b></span></div>}
      <canvas ref={starsRef} className="x3d-stars" aria-hidden="true" />
      <canvas ref={globeRef} className="x3d-globe" role="img" aria-label="Spinning network globe with four XENO modules" />
      <header>
        <span>XENO<b>AI</b></span>
        <div className="x3d-header-actions"><Link href="/access">Sign in</Link><button onClick={() => go(scenes.length - 1)}>Get early access</button></div>
      </header>

      {scenes.map((scene, i) => (
        <section key={scene.tab} className={i === active ? "on" : ""}>
          <div className="panel">
            {scene.node !== undefined && <div dangerouslySetInnerHTML={{ __html: demos[scene.node] }} />}
            <p className="kicker">{scene.kicker}</p>
            {i === 0 ? <h1><Title text={scene.title} /></h1> : <h2><Title text={scene.title} /></h2>}
            <p className="body">{scene.body}</p>
            {i === 0 && <button className="cta" onClick={() => go(1)}>Explore the platform</button>}
            {i === scenes.length - 1 && <WaitlistForm />}
          </div>
        </section>
      ))}

      <nav ref={tabsRef} aria-label="Scenes">
        {scenes.map((scene, i) => (
          <button key={scene.tab} onClick={() => go(i)} aria-current={i === active ? "step" : undefined}>{scene.tab}</button>
        ))}
      </nav>
    </main>
  );
}
