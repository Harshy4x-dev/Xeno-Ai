"use client";
import { FormEvent, KeyboardEvent, ReactNode, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { onAuthStateChanged, signOut, User } from "firebase/auth";
import { auth } from "../../lib/firebase";
import "./workspace.css";

type Message = { role: "user" | "model"; text: string };
type Chat = { id: string; title: string; messages: Message[] };
type Profile = { business: string; customers: string; goal: string };
const emptyProfile: Profile = { business: "", customers: "", goal: "" };
const fields: {key:keyof Profile;label:string;hint:string}[] = [
 {key:"business",label:"What does your business do?",hint:"e.g. We design and sell office furniture"},
 {key:"customers",label:"Who are your customers?",hint:"e.g. Small companies in Lagos"},
 {key:"goal",label:"What is your main goal right now?",hint:"e.g. Win five new clients this quarter"}
];
const sections = [
 {name:"New chat",label:"XENO Core",icon:"◈",about:""},
 {name:"Business",label:"My business",icon:"✦",about:""},
 {name:"Projects",label:"Projects",icon:"▦",about:"Keep projects, decisions and context together."},
 {name:"CRM",label:"CRM",icon:"◎",about:"Customers, conversations, relationships and opportunities."},
 {name:"Flow",label:"Flow",icon:"⌘",about:"Intelligent workflows that take repetitive work off your hands."},
 {name:"Insights",label:"Insights",icon:"▥",about:"Signals, patterns and next steps from your business data."},
 {name:"Settings",label:"Settings",icon:"⚙",about:""}
];
const prompts = [
 {tag:"STRATEGY",text:"Create a growth strategy for my business"},
 {tag:"FOCUS",text:"Help me organize today's priorities"},
 {tag:"WRITING",text:"Draft a professional client proposal"},
 {tag:"ANALYSIS",text:"Analyze a business idea"}
];
function load<T>(key:string,fallback:T):T { try { return JSON.parse(localStorage.getItem(key)||"null")??fallback; } catch { return fallback; } }
function save(key:string,value:unknown) { try { localStorage.setItem(key,JSON.stringify(value)); } catch {} }
function withProfile(history:Message[],profile:Profile):Message[] {
 const facts=fields.filter(f=>profile[f.key].trim()).map(f=>f.label+" "+profile[f.key].trim());
 if(!facts.length)return history;
 return history.map((m,i)=>i?m:{...m,text:"Background about my business:\n"+facts.join("\n")+"\n\nMy message: "+m.text});
}
function inline(text:string):ReactNode[] {
 return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((p,i)=>p.startsWith("**")&&p.endsWith("**")?<strong key={i}>{p.slice(2,-2)}</strong>:p.startsWith("`")&&p.endsWith("`")?<code key={i}>{p.slice(1,-1)}</code>:p);
}
function Reply({text}:{text:string}) {
 return <div className="nx-reply">{text.split("```").map((chunk,c)=>c%2?<pre key={c}>{chunk.replace(/^[\w+-]*\n/,"")}</pre>:chunk.split("\n").map((line,i)=>{
 const key=c+"-"+i,heading=line.match(/^#{1,6}\s+(.*)/),bullet=line.match(/^\s*[-*]\s+(.*)/),number=line.match(/^\s*(\d+)\.\s+(.*)/);
 if(!line.trim())return null;
 if(heading)return <h3 key={key}>{inline(heading[1])}</h3>;
 if(bullet)return <p key={key} className="nx-item" data-mark="•">{inline(bullet[1])}</p>;
 if(number)return <p key={key} className="nx-item" data-mark={number[1]+"."}>{inline(number[2])}</p>;
 return <p key={key}>{inline(line)}</p>;
}))}</div>;
}
function Core({busy=false,small=false}:{busy?:boolean;small?:boolean}) { return <div className={"nx-core"+(small?" small":"")+(busy?" busy":"")} aria-hidden="true"><i/><i/><i/><b/></div>; }

export default function WorkspacePage() {
 const [user,setUser]=useState<User|null>(null),[active,setActive]=useState("New chat"),[input,setInput]=useState("");
 const [chats,setChats]=useState<Chat[]>([]),[chatId,setChatId]=useState(""),[profile,setProfile]=useState<Profile>(emptyProfile);
 const [saved,setSaved]=useState(false),[owner,setOwner]=useState(""),[confirming,setConfirming]=useState("");
 const [loading,setLoading]=useState(false),[error,setError]=useState(""),[authReady,setAuthReady]=useState(false),[drawer,setDrawer]=useState(false),[copied,setCopied]=useState(-1);
 const request=useRef<AbortController|null>(null),endRef=useRef<HTMLDivElement>(null),inputRef=useRef<HTMLTextAreaElement>(null);
 const chatHistory=chats.find(c=>c.id===chatId)?.messages??[];
 useEffect(()=>{if(!auth){setAuthReady(true);return;}return onAuthStateChanged(auth,u=>{setUser(u);setAuthReady(true);});},[]);
 useEffect(()=>()=>request.current?.abort(),[]);
 useEffect(()=>{request.current?.abort();request.current=null;setLoading(false);setChatId("");setInput("");setError("");setChats(user?load<Chat[]>(`xeno:${user.uid}:chats`,[]):[]);setProfile(user?{...emptyProfile,...load<Partial<Profile>>(`xeno:${user.uid}:profile`,{})}:emptyProfile);setOwner(user?.uid??"");},[user?.uid]);
 useEffect(()=>{if(user&&owner===user.uid)save(`xeno:${owner}:chats`,chats);},[chats,owner,user]);
 useEffect(()=>{if(chatHistory.length)endRef.current?.scrollIntoView({block:"end"});},[chatHistory.length,chatId,loading,error,active]);
 const ask=async(history:Message[])=>{
  const id=chatId||String(Date.now());
  const store=(messages:Message[])=>setChats(list=>[{id,title:messages[0]?.text.slice(0,40)||"New chat",messages},...list.filter(c=>c.id!==id)].slice(0,30));
  const controller=new AbortController();request.current=controller;setChatId(id);store(history);setError("");setLoading(true);
  try { if(!user)throw new Error("Sign in again to continue.");const idToken=await user.getIdToken();const res=await fetch("/api/chat",{method:"POST",headers:{"Content-Type":"application/json","Authorization":`Bearer ${idToken}`},body:JSON.stringify({messages:withProfile(history,profile)}),signal:controller.signal});const data=await res.json();if(!res.ok)throw new Error(data.error||"XENO couldn't respond. Please try again.");if(!controller.signal.aborted)store([...history,{role:"model",text:data.reply}]); }
  catch(err){if(!controller.signal.aborted)setError(err instanceof Error?err.message:"Something went wrong.");}
  finally{if(request.current===controller){request.current=null;setLoading(false);}}
 };
 const stop=()=>{request.current?.abort();request.current=null;setLoading(false);};
 const submit=(e?:FormEvent)=>{e?.preventDefault();const value=input.trim();if(!value||loading)return;setInput("");const base=chatHistory[chatHistory.length-1]?.role==="user"?chatHistory.slice(0,-1):chatHistory;void ask([...base,{role:"user",text:value}]);};
 const onKey=(e:KeyboardEvent<HTMLTextAreaElement>)=>{if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing&&window.matchMedia("(pointer: fine)").matches){e.preventDefault();submit();}};
 const reset=()=>{stop();setActive("New chat");setChatId("");setInput("");setError("");setDrawer(false);};
 const openChat=(id:string)=>{stop();setChatId(id);setError("");setActive("New chat");setDrawer(false);};
 const remove=(id:string)=>{if(confirming!==id){setConfirming(id);return;}if(id===chatId)reset();setChats(list=>list.filter(c=>c.id!==id));setConfirming("");};
 const saveProfile=(e:FormEvent)=>{e.preventDefault();if(!user)return;save(`xeno:${user.uid}:profile`,profile);setSaved(true);};
 const copy=async(text:string,index:number)=>{try{await navigator.clipboard.writeText(text);setCopied(index);window.setTimeout(()=>setCopied(-1),1500);}catch{setCopied(-1);}};
 if(!authReady)return <main className="nx-gate"><Core busy/><p>Initializing NEXUS…</p></main>;
 if(!user)return <main className="nx-gate"><Core/><p>Sign in to access your private workspace.</p><Link href="/access" className="nx-button">Go to secure access</Link></main>;
 const section=sections.find(s=>s.name===active)!;const name=user.displayName||"XENO User",empty=chatHistory.length===0,unanswered=!loading&&chatHistory[chatHistory.length-1]?.role==="user";
 return <main className="nx">
 {drawer&&<button className="nx-scrim" aria-label="Close menu" onClick={()=>setDrawer(false)}/>}
 <aside className={drawer?"nx-side open":"nx-side"}>
 <Link href="/" className="nx-brand">XENO<span>AI</span><small>NEXUS WORKSPACE</small></Link><button className="nx-new" onClick={reset}>＋ New conversation</button>
 <nav aria-label="Workspace">{sections.map(item=><button key={item.name} aria-current={active===item.name? "page":undefined} onClick={()=>{setActive(item.name);setDrawer(false);}}><span aria-hidden="true">{item.icon}</span>{item.label}{item.about&&<em>SOON</em>}</button>)}</nav>
 {chats.length>0&&<div className="nx-recent"><p>RECENT</p>{chats.map(chat=><div key={chat.id} className={chat.id===chatId?"current":""}><button onClick={()=>openChat(chat.id)}>{chat.title}</button><button aria-label={"Delete "+chat.title} onClick={()=>remove(chat.id)} onBlur={()=>setConfirming("")}>{confirming===chat.id?"Delete?":"×"}</button></div>)}</div>}
 <div className="nx-user"><div className="nx-avatar">{(user.displayName||user.email||"X").slice(0,1).toUpperCase()}</div><div><b>{name}</b><span>{user.email}</span></div><button aria-label="Sign out" title="Sign out" onClick={()=>signOut(auth!)}>↗</button></div></aside>
 <section className="nx-main"><header className="nx-top"><button className="nx-menu" aria-label="Open menu" aria-expanded={drawer} onClick={()=>setDrawer(true)}>☰</button><span><i className={loading?"busy":""}/>NEXUS / {section.label.toUpperCase()}</span><button className="nx-profile" onClick={()=>setActive("Settings")}>Profile</button></header>
 {active==="New chat"?<>
 <div className="nx-scroll">{empty?<div className="nx-intro"><Core/><p className="nx-eyebrow">XENO CORE · INTELLIGENCE INTERFACE</p><h1>Think beyond <em>the ordinary.</em></h1><p className="nx-sub">{user.displayName?"Welcome, "+user.displayName.split(" ")[0]+". ":""}What are we working on?</p>{!profile.business.trim()&&<button className="nx-setup" onClick={()=>setActive("Business")}>Tell XENO about your business for better answers →</button>}<div className="nx-prompts">{prompts.map((p,i)=><button key={p.tag} style={{animationDelay:(.3+i*.08)+"s"}} onClick={()=>{setInput(p.text);inputRef.current?.focus();}}><small>{p.tag}</small>{p.text}</button>)}</div></div>
 :<div className="nx-thread" aria-live="polite">{chatHistory.map((m,i)=><article className={"nx-msg "+m.role} key={i}><span>{m.role==="user"?"YOU":"XENO CORE"}</span>{m.role==="user"?<p>{m.text}</p>:<Reply text={m.text}/ >}{m.role==="model"&&<button onClick={()=>copy(m.text,i)}>{copied===i?"Copied":"Copy"}</button>}</article>)}{loading&&<div className="nx-thinking"><Core small busy/>Thinking…</div>}{unanswered&&<div className="nx-error" role="alert">{error||"Response stopped."}<button onClick={()=>void ask(chatHistory)}>Retry</button></div>}{!loading&&chatHistory[chatHistory.length-1]?.role==="model"&&<div className="nx-actions">{[{label:"Make a checklist",prompt:"Turn your last reply into a short checklist."},{label:"Make it shorter",prompt:"Make your last reply shorter."},{label:"Draft the email",prompt:"Draft an email based on your last reply."}].map(a=><button key={a.label} onClick={()=>void ask([...chatHistory,{role:"user",text:a.prompt}])}>{a.label}</button>)}</div>}<div ref={endRef}/></div>}</div>
 <div className="nx-dock"><form className={loading?"nx-composer busy":"nx-composer"} onSubmit={submit}><textarea ref={inputRef} value={input} onChange={e=>setInput(e.target.value)} onKeyDown={onKey} placeholder="Ask XENO anything…" aria-label="Message XENO" rows={2}/><div><span>{loading?"GEMINI · GENERATING RESPONSE":"XENO CORE · GEMINI ENGINE"}</span>{loading?<button type="button" aria-label="Stop" onClick={stop}>■</button>:<button type="submit" aria-label="Send" disabled={!input.trim()}>↑</button>}</div></form><p>XENO may make mistakes. Verify important information.</p></div>
 </>:active==="Business"?<div className="nx-scroll"><form className="nx-profile-form" onSubmit={saveProfile}><p className="nx-eyebrow">XENO MEMORY</p><h1>My business</h1><p>XENO uses this in every answer. It is saved on this device and sent to the AI with your messages.</p>{fields.map(f=><label key={f.key}>{f.label}<textarea rows={2} maxLength={400} placeholder={f.hint} value={profile[f.key]} onChange={e=>{setProfile({...profile,[f.key]:e.target.value});setSaved(false);}}/></label>)}<button className="nx-button" type="submit">Save profile</button><span role="status">{saved?"Saved.":""}</span></form></div>
 :<div className="nx-scroll"><div className="nx-module" key={active}><Core/><p className="nx-eyebrow">NEXUS MODULE</p><h1>{section.label}</h1>{active==="Settings"?<><p>Signed in as {user.email}</p><button className="nx-button" onClick={()=>signOut(auth!)}>Sign out</button></>:<><p>{section.about}</p><div className="nx-status">MODULE STATUS <b>IN DEVELOPMENT</b></div><button className="nx-button" onClick={()=>setActive("New chat")}>Return to XENO Core</button></>}</div></div>}</section></main>;
}
