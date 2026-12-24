"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowRight, ArrowUpRight, Activity, BrainCircuit, Command, Layers3, Menu, Network, ShieldCheck, Sparkles, Workflow, X } from "lucide-react";
import gsap from "gsap";

const modules = [
  { number: "01", title: "XENO Core", text: "A central intelligence that understands your business, remembers context and helps you make better decisions.", icon: BrainCircuit },
  { number: "02", title: "XENO CRM", text: "Bring customers, conversations, relationships and opportunities into one connected view.", icon: Network },
  { number: "03", title: "XENO Flow", text: "Connect repetitive work into intelligent workflows that move your business forward.", icon: Workflow },
  { number: "04", title: "XENO Insights", text: "Turn activity and business data into clear signals, patterns and next steps.", icon: Activity }
];

function FracturedMark({ small = false }: { small?: boolean }) {
  return (
    <svg className={small ? "fractured-mark fractured-mark-small" : "fractured-mark"} viewBox="0 0 100 100" fill="none" aria-hidden="true">
      <path d="M12 13H34L50 34L67 13H89L63 50L89 87H66L50 66L34 87H11L37 50L12 13Z" fill="url(#metal)" />
      <path d="M43 42L55 49L48 60L37 52L43 42Z" fill="#00D9FF" />
      <path d="M42 39L55 47" stroke="#A6F0FF" strokeWidth="2" strokeLinecap="round" />
      <defs>
        <linearGradient id="metal" x1="12" y1="13" x2="88" y2="88" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F4F7FA" /><stop offset=".48" stopColor="#788897" /><stop offset="1" stopColor="#DCE5ED" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export default function Home() {
  const heroRef = useRef<HTMLElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const ctx = gsap.context(() => {
      gsap.from(".hero-kicker, .hero-title, .hero-copy, .hero-actions", {
        y: 28, opacity: 0, duration: 1, stagger: 0.13, ease: "power3.out", delay: 0.2
      });
      gsap.from(".core-orb", {
        scale: 0.72, opacity: 0, rotate: -18, duration: 1.5, ease: "power3.out", delay: 0.35
      });
      gsap.to(".orbit-ring", {
        rotate: 360, duration: 34, repeat: -1, ease: "none"
      });
      gsap.to(".core-fragment", {
        y: -9, duration: 3.2, yoyo: true, repeat: -1, ease: "sine.inOut", stagger: 0.18
      });
    }, heroRef);
    return () => ctx.revert();
  }, []);

  const closeMenu = () => setMenuOpen(false);

  return (
    <main>
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />
      <header className="site-header">
        <a className="brand" href="#" aria-label="XENO AI home">
          <FracturedMark small />
          <span>XENO<span className="brand-ai">AI</span></span>
        </a>
        <nav className={menuOpen ? "nav nav-open" : "nav"}>
          <a href="#platform" onClick={closeMenu}>Platform</a>
          <a href="#intelligence" onClick={closeMenu}>Intelligence</a>
          <a href="#principles" onClick={closeMenu}>Why XENO</a>
          <a className="nav-mobile-cta" href="#waitlist" onClick={closeMenu}>Get early access <ArrowUpRight size={15}/></a>
        </nav>
        <a className="header-cta" href="#waitlist">Get early access <ArrowUpRight size={15}/></a>
        <button className="menu-toggle" onClick={() => setMenuOpen(!menuOpen)} aria-label={menuOpen ? "Close menu" : "Open menu"}>
          {menuOpen ? <X /> : <Menu />}
        </button>
      </header>

      <section className="hero" ref={heroRef}>
        <div className="hero-grid" />
        <div className="hero-content">
          <div className="hero-kicker"><span className="status-dot" /> THE INTELLIGENCE LAYER FOR BUSINESS</div>
          <h1 className="hero-title">BUSINESS,<br /><span>IN A NEW</span><br /><em>DIMENSION.</em></h1>
          <p className="hero-copy">Your business has a thousand moving parts.<br className="desktop-break" /> XENO brings them together with one intelligence.</p>
          <div className="hero-actions">
            <a className="button button-primary" href="#platform">Explore the platform <ArrowRight size={17}/></a>
            <a className="text-link" href="#intelligence">Discover XENO <ArrowDown size={15}/></a>
          </div>
          <div className="hero-footnote"><span>01 / 04</span><span>INTELLIGENCE, IN MOTION.</span></div>
        </div>
        <div className="hero-visual" aria-label="XENO fractured core visual">
          <div className="visual-label visual-label-top"><span>FIG. 001</span><span>THE FRACTURED CORE</span></div>
          <div className="core-stage">
            <div className="orbit-ring orbit-ring-one" />
            <div className="orbit-ring orbit-ring-two" />
            <div className="core-halo" />
            <div className="core-orb">
              <div className="core-glass" />
              <div className="core-fragment fragment-a" />
              <div className="core-fragment fragment-b" />
              <div className="core-fragment fragment-c" />
              <div className="core-fragment fragment-d" />
              <div className="core-light" />
            </div>
            <div className="core-coordinate">X / 00<br/>NEXUS SYSTEM</div>
          </div>
          <div className="visual-label visual-label-bottom"><span>CONNECTED INTELLIGENCE</span><span className="cyan-text">● ONLINE CONCEPT</span></div>
        </div>
        <a href="#platform" className="scroll-cue"><span>SCROLL TO EXPLORE</span><ArrowDown size={14}/></a>
      </section>

      <section className="manifesto" id="intelligence">
        <div className="section-index">[ 001 — THE IDEA ]</div>
        <div className="manifesto-content">
          <p className="eyebrow">A DIFFERENT WAY TO OPERATE</p>
          <h2>Not another tool.<br/><span>A more intelligent</span><br/>way to run business.</h2>
          <p className="manifesto-copy">XENO is being built to connect the work behind your business — customers, decisions, projects, money and workflows — through one intelligent system.</p>
        </div>
        <div className="manifesto-aside"><FracturedMark/><span>ONE INTELLIGENCE.<br/>EVERY OPERATION.</span></div>
      </section>

      <section className="platform-section" id="platform">
        <div className="section-heading">
          <div><p className="eyebrow">[ 002 — THE PLATFORM ]</p><h2>Everything connected.<br/><span>Nothing isolated.</span></h2></div>
          <p className="section-intro">A connected operating system for the details, decisions and direction of modern business.</p>
        </div>
        <div className="module-grid">
          {modules.map((module) => {
            const Icon = module.icon;
            return <article className="module-card" key={module.number}>
              <div className="module-top"><span>{module.number} / MODULE</span><Icon size={21} strokeWidth={1.4}/></div>
              <div className="module-icon"><Icon size={26} strokeWidth={1.25}/></div>
              <h3>{module.title}</h3>
              <p>{module.text}</p>
              <span className="module-arrow"><ArrowUpRight size={17}/></span>
            </article>;
          })}
        </div>
      </section>

      <section className="principles" id="principles">
        <div className="principles-art"><div className="principles-orbit"/><FracturedMark/><span className="principles-caption">BUILT AROUND YOUR BUSINESS</span></div>
        <div className="principles-copy">
          <p className="eyebrow">[ 003 — THE XENO PRINCIPLE ]</p>
          <h2>Clarity from<br/><em>complexity.</em></h2>
          <p>Less switching. Less scattered context. More room to think, decide and move. XENO is designed to make the whole picture easier to see — and the next move easier to make.</p>
          <div className="principle-points"><span><Layers3 size={17}/> One connected workspace</span><span><ShieldCheck size={17}/> Human control, by design</span><span><Sparkles size={17}/> Intelligence with context</span></div>
        </div>
      </section>

      <section className="closing" id="waitlist">
        <div className="closing-glow"/>
        <p className="eyebrow">THE NEXT WAY TO WORK</p>
        <h2>Your business.<br/><span>One intelligence.</span></h2>
        <p>XENO AI is taking shape. Be part of what comes next.</p>
        <a className="button button-primary" href="mailto:hello@xeno.ai?subject=XENO%20AI%20Early%20Access">Request early access <ArrowUpRight size={17}/></a>
        <div className="closing-mark"><FracturedMark/></div>
      </section>

      <footer className="site-footer">
        <a className="brand" href="#"><FracturedMark small/><span>XENO<span className="brand-ai">AI</span></span></a>
        <span>INTELLIGENCE, IN MOTION.</span>
        <span>© {new Date().getFullYear()} XENO AI. ALL RIGHTS RESERVED.</span>
      </footer>
    </main>
  );
}