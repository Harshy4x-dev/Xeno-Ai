"use client";

import { FormEvent, useEffect, useState } from "react";
import Link from "next/link";
import {
  createUserWithEmailAndPassword, onAuthStateChanged, sendEmailVerification,
  sendPasswordResetEmail, signInWithEmailAndPassword, signOut, updateProfile, User
} from "firebase/auth";
import { auth } from "../../lib/firebase";

type Mode = "login" | "signup" | "reset";
function messageFor(error: unknown) {
  const code = typeof error === "object" && error && "code" in error ? String(error.code) : "";
  const map: Record<string,string> = {
    "auth/email-already-in-use":"An account already exists with this email. Try signing in.",
    "auth/invalid-email":"Enter a valid email address.",
    "auth/weak-password":"Choose a password with at least 6 characters.",
    "auth/invalid-credential":"Email or password is incorrect.",
    "auth/user-not-found":"No account was found with that email.",
    "auth/too-many-requests":"Too many attempts. Wait a little and try again.",
    "auth/network-request-failed":"Network issue. Check your connection and try again."
  };
  return map[code] || "Something went wrong. Please try again.";
}

export default function AccessPage() {
  const [mode,setMode]=useState<Mode>("login");
  const [user,setUser]=useState<User|null>(null);
  const [name,setName]=useState("");
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [status,setStatus]=useState("");
  const [busy,setBusy]=useState(false);

  useEffect(()=>{
    if(!auth){setStatus("Firebase is not configured yet. Check the XENO environment variables.");return;}
    return onAuthStateChanged(auth,setUser);
  },[]);

  const submit=async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();setStatus("");setBusy(true);
    try{
      if(!auth) throw new Error("Firebase is not configured yet. Check the XENO environment variables.");
      if(mode==="reset"){
        await sendPasswordResetEmail(auth,email.trim());
        setStatus("Password reset instructions have been sent to your email.");
      }else if(mode==="signup"){
        const credential=await createUserWithEmailAndPassword(auth,email.trim(),password);
        if(name.trim()) await updateProfile(credential.user,{displayName:name.trim()});
        await sendEmailVerification(credential.user);
        setStatus("Account created. Check your inbox and verify your email before using XENO.");
      }else{
        await signInWithEmailAndPassword(auth,email.trim(),password);
        setStatus("You're signed in. Your XENO workspace is the next stage we're building.");
      }
    }catch(error){setStatus(error instanceof Error && error.message.startsWith("Firebase is")?error.message:messageFor(error));}
    finally{setBusy(false);}
  };
  const switchMode=(next:Mode)=>{setMode(next);setPassword("");setStatus("");};

  return <main className="xeno-access">
    <div className="access-top"><Link href="/" className="access-wordmark">XENO<span>AI</span></Link><span className="access-status">NEXUS / SECURE ACCESS</span></div>
    <section className="access-card">
      <div className="access-mark" aria-hidden="true"><i/><i/><i/><i/><b/></div>
      <p className="access-kicker">YOUR INTELLIGENCE LAYER</p>
      <h1>{user?"You're connected.":mode==="signup"?"Create your account.":mode==="reset"?"Reset your password.":"Welcome back."}</h1>
      <p className="access-subtitle">{user?"Your XENO identity is active on this device.":mode==="signup"?"One account. A more connected way to work.":mode==="reset"?"We'll send a secure reset link to your inbox.":"Sign in to continue to XENO AI."}</p>
      {user?<div className="access-session">
        <div className="access-user">{user.displayName||user.email}</div>
        <p>{user.emailVerified?"Email verified":"Email verification pending"}</p>
        {!user.emailVerified&&<button className="access-secondary" onClick={async()=>{if(auth){await sendEmailVerification(user);setStatus("A new verification email has been sent.");}}}>Resend verification email</button>}
        <button className="access-submit" onClick={async()=>{if(auth){await signOut(auth);setStatus("You have been signed out.");}}}>Sign out</button>
      </div>:<>
        {mode!=="reset"&&<div className="access-switch"><button className={mode==="login"?"selected":""} onClick={()=>switchMode("login")}>Sign in</button><button className={mode==="signup"?"selected":""} onClick={()=>switchMode("signup")}>Create account</button></div>}
        <form className="access-form" onSubmit={submit}>
          {mode==="signup"&&<label>Full name<input value={name} onChange={e=>setName(e.target.value)} autoComplete="name" placeholder="Your name" required/></label>}
          <label>Email address<input type="email" value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email" placeholder="you@company.com" required/></label>
          {mode!=="reset"&&<label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} autoComplete={mode==="signup"?"new-password":"current-password"} placeholder="At least 6 characters" minLength={6} required/></label>}
          {mode==="login"&&<button type="button" className="access-text-button" onClick={()=>switchMode("reset")}>Forgot password?</button>}
          <button className="access-submit" type="submit" disabled={busy}>{busy?"Please wait…":mode==="signup"?"Create XENO account":mode==="reset"?"Send reset link":"Sign in"}</button>
        </form>
        {mode==="reset"&&<button className="access-text-button back-login" onClick={()=>switchMode("login")}>Back to sign in</button>}
      </>}
      <p className="access-message" role="status">{status}</p>
      <p className="access-legal">Secure account access powered by Firebase Authentication.</p>
    </section>
    <footer className="access-footer"><span>XENO AI</span><span>ONE INTELLIGENCE. EVERY OPERATION.</span></footer>
  </main>;
}
