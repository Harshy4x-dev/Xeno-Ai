"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  onAuthStateChanged, sendEmailVerification, sendPasswordResetEmail,
  signInWithCustomToken, signOut, User
} from "firebase/auth";
import { auth } from "../../lib/firebase";

type Mode = "login" | "signup" | "reset";
const turnstileSiteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";

declare global {
  interface Window {
    turnstile?: {
      render: (container: HTMLElement, options: Record<string, unknown>) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId: string) => void;
    };
  }
}
function messageFor(error: unknown) {
  const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
  const map: Record<string,string> = {
    "auth/invalid-email":"Enter a valid email address.",
    "auth/weak-password":"Choose a password with at least 6 characters.",
    "auth/invalid-credential":"Email or password is incorrect.",
    "auth/user-not-found":"No account was found with that email.",
    "auth/too-many-requests":"Too many attempts. Wait a little and try again.",
    "auth/network-request-failed":"Network issue. Check your connection and try again."
  };
  return map[code] || (error instanceof Error ? error.message : "Something went wrong. Please try again.");
}

export default function AccessPage() {
  const router = useRouter();
  const [mode,setMode]=useState<Mode>("login");
  const [user,setUser]=useState<User|null>(null);
  const [name,setName]=useState("");
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [otp,setOtp]=useState("");
  const [otpSent,setOtpSent]=useState(false);
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);
  const [turnstileToken,setTurnstileToken]=useState("");
  const turnstileContainer=useRef<HTMLDivElement|null>(null);
  const turnstileWidget=useRef<string|null>(null);

  useEffect(()=>{
    if(!auth){setStatus("Firebase is not configured yet. Check the XENO environment variables.");return;}
    return onAuthStateChanged(auth,(current)=>{setUser(current);if(current)router.replace("/workspace");});
  },[]);

  useEffect(()=>{
    if((mode!=="login" && mode!=="signup") || !turnstileSiteKey || !turnstileContainer.current) return;
    let cancelled=false;
    const mount=()=>{
      if(cancelled || !window.turnstile || !turnstileContainer.current || turnstileWidget.current) return;
      turnstileWidget.current=window.turnstile.render(turnstileContainer.current,{
        sitekey:turnstileSiteKey,
        theme:"dark",
        callback:(token:string)=>setTurnstileToken(token),
        "expired-callback":()=>setTurnstileToken(""),
        "error-callback":()=>{setTurnstileToken("");setStatus("Human verification could not load. Please retry.");},
      });
    };
    const existing=document.querySelector<HTMLScriptElement>('script[src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"]');
    if(window.turnstile){mount();}
    else if(existing){existing.addEventListener("load",mount,{once:true});}
    else{
      const script=document.createElement("script");
      script.src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      script.async=true;script.defer=true;script.onload=mount;
      document.head.appendChild(script);
    }
    return ()=>{cancelled=true;if(turnstileWidget.current&&window.turnstile){window.turnstile.remove(turnstileWidget.current);turnstileWidget.current=null;}};
  },[mode]);

  const sendCode=async()=>{
    setStatus("");setBusy(true);
    try{
      const response=await fetch("/api/auth/send-otp",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:email.trim(),name:name.trim(),turnstileToken})});
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||"Unable to send a code.");
      setOtpSent(true);setStatus(data.message||"A 6-digit code has been sent. Check your inbox.");
    }catch(error){setStatus(messageFor(error));}
    finally{setBusy(false);setTurnstileToken("");if(turnstileWidget.current&&window.turnstile)window.turnstile.reset(turnstileWidget.current);}
  };

  const submit=async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();setStatus("");setBusy(true);
    try{
      if(!auth)throw new Error("Firebase is not configured yet. Check the XENO environment variables.");
      if(mode==="reset"){
        await sendPasswordResetEmail(auth,email.trim());
        setStatus("Password reset instructions have been sent to your email.");
      }else if(mode==="signup"){
        if(!otpSent){
          setBusy(false);
          await sendCode();
          return;
        }
        const response=await fetch("/api/auth/verify-otp",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:email.trim(),name:name.trim(),password,code:otp.trim(),turnstileToken})});
        const data=await response.json();
        if(!response.ok)throw new Error(data.error||"Unable to verify your code.");
        await signInWithCustomToken(auth,data.customToken);
        setStatus(data.message||"Email verified. Your XENO account is ready.");
        router.push("/workspace");
      }else{
        const response=await fetch("/api/auth/login",{
          method:"POST",
          headers:{"Content-Type":"application/json"},
          body:JSON.stringify({email:email.trim(),password,turnstileToken})
        });
        const data=await response.json();
        if(!response.ok)throw new Error(data.error||"Unable to sign in.");
        setTurnstileToken("");
        if(turnstileWidget.current&&window.turnstile)window.turnstile.reset(turnstileWidget.current);
        await signInWithCustomToken(auth,data.customToken);
        setStatus(data.message||"Signed in. Opening your XENO workspace…");
        router.push("/workspace");
      }
    }catch(error){setStatus(error instanceof Error && error.message.startsWith("Firebase is")?error.message:messageFor(error));}
    finally{setBusy(false);if(mode!=="reset"){setTurnstileToken("");if(turnstileWidget.current&&window.turnstile)window.turnstile.reset(turnstileWidget.current);}}
  };

  const switchMode=(next:Mode)=>{setMode(next);setPassword("");setOtp("");setOtpSent(false);setTurnstileToken("");setStatus("");};

  return <main className="xeno-access">
    <div className="access-top"><Link href="/" className="access-wordmark">XENO<span>AI</span></Link><span className="access-status">NEXUS / SECURE ACCESS</span></div>
    <section className="access-card">
      <div className="access-mark" aria-hidden="true"><i/><i/><i/><i/><b/></div>
      <p className="access-kicker">YOUR INTELLIGENCE LAYER</p>
      <h1>{user?"You're connected.":mode==="signup"?"Create your account.":mode==="reset"?"Reset your password.":"Welcome back."}</h1>
      <p className="access-subtitle">{user?"Your XENO identity is active on this device.":mode==="signup"?(otpSent?"Enter the code sent to your email.":"One account. A more connected way to work."):mode==="reset"?"We'll send a secure reset link to your inbox.":"Sign in to continue to XENO AI."}</p>
      {user?<div className="access-session">
        <div className="access-user">{user.displayName||user.email}</div>
        <p>{user.emailVerified?"Email verified":"Email verification pending"}</p>
        {!user.emailVerified&&<button className="access-secondary" onClick={async()=>{if(auth){await sendEmailVerification(user);setStatus("A verification email has been sent.");}}}>Resend verification email</button>}
        <button className="access-submit" onClick={()=>router.push("/workspace")}>Open XENO workspace</button>
        <button className="access-submit" onClick={async()=>{if(auth){await signOut(auth);setStatus("You have been signed out.");}}}>Sign out</button>
      </div>:<>
        {mode!=="reset"&&<div className="access-switch"><button className={mode==="login"?"selected":""} onClick={()=>switchMode("login")}>Sign in</button><button className={mode==="signup"?"selected":""} onClick={()=>switchMode("signup")}>Create account</button></div>}
        <form className="access-form" onSubmit={submit}>
          {mode==="signup"&&<label>Full name<input value={name} onChange={e=>setName(e.target.value)} autoComplete="name" placeholder="Your name" required disabled={otpSent}/></label>}
          <label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email" placeholder="you@company.com" required disabled={otpSent}/></label>
          {mode!=="reset"&&<label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete={mode==="signup"?"new-password":"current-password"} placeholder="At least 6 characters" minLength={6} required/></label>}
          {mode==="signup"&&otpSent&&<label>6-digit email code<input inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,"").slice(0,6))} placeholder="000000" minLength={6} maxLength={6} pattern="[0-9]{6}" required/></label>}
          {(mode==="login"||mode==="signup")&&turnstileSiteKey&&<div className="access-human-check"><span>PROVE YOU’RE HUMAN</span><div ref={turnstileContainer}/></div>}
          {mode==="login"&&<button type="button" className="access-text-button" onClick={()=>switchMode("reset")}>Forgot password?</button>}
          <button className="access-submit" type="submit" disabled={busy||((mode==="login"||mode==="signup")&&!!turnstileSiteKey&&!turnstileToken)}>{busy?"Please wait…":mode==="signup"?(turnstileSiteKey&&!turnstileToken?"Complete human verification":otpSent?"Verify code & create account":"Send verification code"):mode==="reset"?"Send reset link":turnstileSiteKey&&!turnstileToken?"Complete human verification":"Sign in"}</button>
        </form>
        {mode==="signup"&&otpSent&&<button className="access-text-button back-login" type="button" disabled={busy} onClick={sendCode} disabled={!!turnstileSiteKey&&!turnstileToken}>Resend code</button>}
        {mode==="reset"&&<button className="access-text-button back-login" onClick={()=>switchMode("login")}>Back to sign in</button>}
      </>}
      <p className="access-message" role="status">{status}</p>
      <p className="access-legal">Secure account access powered by Firebase Authentication.</p>
    </section>
    <footer className="access-footer"><span>XENO AI</span><span>ONE INTELLIGENCE. EVERY OPERATION.</span></footer>
  </main>;
}
