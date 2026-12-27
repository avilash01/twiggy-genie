"use client";
import {useEffect,useState,useRef,FormEvent,ReactNode} from "react";
import {request,action,getToken,setToken,streamChat,mcpRpc} from "./api";
import type {Bootstrap,Cart,ChatEntry,Dish,Menu,Order,Preview,Profile,Restaurant,Tool} from "./types";

function ChatText({text}:{text:string}){
  const inline=(value:string)=>value.split(/(\*\*[^*]+\*\*)/g).map((part,j)=>
    part.startsWith("**")&&part.endsWith("**")?<strong key={j}>{part.slice(2,-2)}</strong>:part);
  const cells=(line:string)=>line.trim().replace(/^\||\|$/g,"").split("|").map(cell=>cell.trim());
  const lines=text.split("\n");
  const blocks:ReactNode[]=[];
  for(let i=0;i<lines.length;i++){
    const line=lines[i];
    if(!line.trim())continue;
    if(line.includes("|")&&i+1<lines.length&&cells(lines[i+1]).every(cell=>/^:?-{3,}:?$/.test(cell))){
      const headers=cells(line),rows:string[][]=[];
      i+=2;
      while(i<lines.length&&lines[i].includes("|")){rows.push(cells(lines[i]));i++;}
      i--;
      blocks.push(<div className="chat-table-wrap" key={i}><table><thead><tr>{headers.map((c,j)=><th key={j} scope="col">{inline(c)}</th>)}</tr></thead>
        <tbody>{rows.map((row,r)=><tr key={r}>{headers.map((_,j)=><td key={j}>{inline(row[j]||"")}</td>)}</tr>)}</tbody></table></div>);
      continue;
    }
    const bullet=/^\s*[-*•]\s+/.test(line),heading=/^\s*#{1,6}\s+/.test(line);
    const content=line.replace(/^\s*(?:[-*•]|#{1,6})\s+/,"");
    blocks.push(<div key={i} className={bullet?"chat-line bullet":heading?"chat-line heading":"chat-line"}>{inline(content)}</div>);
  }
  return <div className="chat-text">{blocks}</div>;
}

function Dialog({title,close,children}:{title:string;close?:()=>void;children:ReactNode}){
  return <div className="overlay"><section role="dialog" aria-modal="true" aria-label={title} className="dialog-card">
    {close&&<button className="close" onClick={close} aria-label="Close">×</button>}
    <div className="kicker tracking-widest">TWIGGY</div><h2>{title}</h2>{children}</section></div>;
}
function Auth({onLogin}:{onLogin:()=>Promise<void>}){
  const [register,setRegister]=useState(false),[error,setError]=useState(""),[busy,setBusy]=useState(false);
  async function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();setBusy(true);setError("");
    const f=new FormData(e.currentTarget);
    try{const r=await request<{token:string}>("/api/auth/"+(register?"register":"login"),
      {email:f.get("email"),password:f.get("password")});setToken(r.token);await onLogin();}
    catch(err){setError((err as Error).message);}finally{setBusy(false);}}
  return <Dialog title={register?"Create account":"Sign in"}><p className="muted">Access your personal cart and orders.</p>
    <form onSubmit={submit}><label className="form-field">Email<input name="email" type="email" required autoComplete="email"/></label>
    <label className="form-field">Password<input name="password" type="password" minLength={12} maxLength={72} required autoComplete={register?"new-password":"current-password"}/></label>
    {error&&<p role="alert">{error}</p>}<button className="primary wide" disabled={busy}>{register?"Create account":"Sign in"}</button></form>
    <button className="outline more wide" onClick={()=>{setRegister(!register);setError("");}}>{register?"Sign in instead":"Create an account"}</button></Dialog>;
}
function CartPanel({cart,change,review}:{cart:Cart;change:(id:string,q:number)=>void;review:()=>void}){
  return <section className="panel cart-panel"><div className="panel-heading"><span className="cart-icon">▤</span><div><h3>Your cart</h3><p>{cart.items[0]?.restaurant||"Ready when you are"}</p></div></div>
    {cart.items.length?cart.items.map(d=><div className="cart-row" key={d.id}><div><strong>{d.name}</strong><small>₹{d.price} each</small></div>
      <div className="stepper"><button onClick={()=>change(d.id,(d.quantity||1)-1)}>−</button>{d.quantity}<button onClick={()=>change(d.id,Math.min(20,(d.quantity||1)+1))}>+</button></div></div>):<p className="muted">Your cart is empty.</p>}
    {!!cart.items.length&&<><div className="total"><span>Food subtotal</span><span>₹{cart.subtotal}</span></div>
      <div className="total"><span>Delivery</span><span>₹{cart.delivery_fee}</span></div><div className="total"><span>Tax</span><span>₹{cart.tax}</span></div>
      <div className="total"><strong>Total</strong><strong>₹{cart.total}</strong></div>
      <button className="primary wide" onClick={review}>Review order →</button></>}</section>;
}
export default function Home(){
  const [data,setData]=useState<Bootstrap|null>(null),[ready,setReady]=useState(false),[page,setPage]=useState<"explore"|"genie"|"orders">("explore");
  const [modal,setModal]=useState<"profile"|"menu"|"preview"|"mcp"|null>(null),[menu,setMenu]=useState<Menu|null>(null),[preview,setPreview]=useState<Preview|null>(null);
  const [error,setError]=useState(""),[query,setQuery]=useState(""),[cuisine,setCuisine]=useState(""),[limit,setLimit]=useState(9);
  const [messages,setMessages]=useState<ChatEntry[]>([]),[logs,setLogs]=useState<{tool:string;result:unknown}[]>([]),[input,setInput]=useState(""),[busy,setBusy]=useState(false);
  const messageList=useRef<HTMLDivElement>(null);
  useEffect(()=>{const el=messageList.current;if(el)el.scrollTop=el.scrollHeight;},[messages,busy,page]);
  const [tools,setTools]=useState<Tool[]>([]),[tool,setTool]=useState(""),[args,setArgs]=useState("{}"),[result,setResult]=useState("");
  async function refresh(){const d=await request<Bootstrap>("/api/bootstrap");setData(d);}
  async function loggedIn(){await refresh();const h=await request<ChatEntry[]>("/api/chat/history");setMessages(h);setReady(true);}
  useEffect(()=>{if(getToken())loggedIn().catch(()=>{setToken("");setData(null);setReady(true);});else setReady(true);
    const expire=()=>{setData(null);setMessages([]);setLogs([]);setModal(null);};window.addEventListener("twiggy-expired",expire);
    return ()=>window.removeEventListener("twiggy-expired",expire);},[]);
  useEffect(()=>{if(page!=="orders"||!data)return;const timer=setInterval(()=>refresh().catch(()=>{}),5000);return ()=>clearInterval(timer);},[page,!!data]);
  function run(fn:()=>Promise<void>){setError("");fn().catch(e=>setError((e as Error).message));}
  async function logout(){try{await request("/api/auth/logout",{});}finally{setToken("");setData(null);setMessages([]);setLogs([]);setModal(null);setPage("explore");}}
  function openMenu(id:string){run(async()=>{setMenu(await request<Menu>("/api/menu?id="+encodeURIComponent(id)));setModal("menu");});}
  function change(id:string,q:number){run(async()=>{const cart=await request<Cart>("/api/cart/update",{id,quantity:q});setData(d=>d?{...d,cart}:d);});}
  function add(id:string){run(async()=>{const cart=await action<Cart>("add_to_cart",{dish_id:id});setData(d=>d?{...d,cart}:d);setError("Added to cart");});}
  function review(){run(async()=>{setPreview(await action<Preview>("preview_order"));setModal("preview");});}
  function place(extra:boolean){if(!preview)return;run(async()=>{await request("/api/checkout/confirm",{confirmation_id:preview.confirmation_id,confirmed:true,extra_confirmation:extra});
    await action<Order>("place_order",{confirmation_id:preview.confirmation_id,extra_confirmation:extra});
    setModal(null);setPreview(null);await refresh();setPage("orders");});}
  function saveProfile(e:FormEvent<HTMLFormElement>){e.preventDefault();const f=new FormData(e.currentTarget);
    run(async()=>{await request("/api/profile",{city:f.get("city"),diet:f.get("diet"),address:f.get("address"),
      allergens:String(f.get("allergens")||"").split(",").map(s=>s.trim().toLowerCase()).filter(Boolean),
      budget:Number(f.get("budget")),lat:f.get("lat")?Number(f.get("lat")):null,lng:f.get("lng")?Number(f.get("lng")):null});
      await refresh();setModal(null);});}
  function send(text:string){if(!text.trim()||busy)return;setInput("");setBusy(true);setError("");setLogs([]);
    setMessages(m=>[...m,{role:"user",text},{role:"assistant",text:""}]);
    streamChat(text,ev=>{
      if(ev.word)setMessages(m=>m.map((x,i)=>i===m.length-1?{...x,text:x.text+ev.word}:x));
      if(ev.tool)setLogs(l=>[...l,{tool:ev.tool!,result:ev.result}]);
      if(ev.done&&ev.reply)setMessages(m=>m.map((x,i)=>i===m.length-1?{...x,text:ev.reply!}:x));
      if(ev.error){setError(ev.error);setMessages(m=>m.map((x,i)=>i===m.length-1&&!x.text?{...x,text:"Genie couldn’t finish this request. Please check your cart before retrying."}:x));}
    }).then(()=>refresh().catch(()=>{})).catch(e=>{setError((e as Error).message);setMessages(m=>m.filter((x,i)=>i!==m.length-1||!!x.text));}).finally(()=>setBusy(false));}
  function openMcp(){run(async()=>{await mcpRpc("initialize",{protocolVersion:"2025-03-26",capabilities:{},clientInfo:{name:"twiggy-web",version:"1"}});
    const r=await mcpRpc("tools/list");setTools(r.tools);setTool(r.tools[0]?.name||"");setArgs("{}");setResult("");setModal("mcp");});}
  function callMcp(){run(async()=>{const parsed=JSON.parse(args);if(["place_order","cancel_order"].includes(tool)&&!window.confirm("Confirm this simulated order action?"))return;
    if(tool==="place_order")await request("/api/checkout/confirm",{confirmation_id:parsed.confirmation_id,confirmed:true,extra_confirmation:!!parsed.extra_confirmation});
    const r=await mcpRpc("tools/call",{name:tool,arguments:parsed});setResult(JSON.stringify(r.structuredContent??r.content,null,2));await refresh();});}
  if(!ready)return <main className="shell">Loading Twiggy…</main>;
  if(!data)return <Auth onLogin={loggedIn}/>;
  const restaurants=data.restaurants.filter(r=>(r.name+" "+r.cuisine).toLowerCase().includes(query.toLowerCase())&&(!cuisine||r.cuisine===cuisine));
  return <div className={page==="genie"?"genie-mode":""}>
    <header className="top"><div className="nav-wrap"><button className="brand" onClick={()=>setPage("explore")}><span className="brand-icon">✿</span>twiggy<span className="brand-dot">.</span></button>
      <nav>{(["explore","genie","orders"] as const).map(p=><button key={p} className={"nav-link "+(page===p?"active":"")} onClick={()=>setPage(p)}>{p==="genie"?"Genie chat":p==="explore"?"Explore":"Orders"}</button>)}</nav>
      <div className="nav-actions"><button className="location" onClick={()=>setModal("profile")}><span className="pin">⌖</span><span><small>Deliver to</small><b>{data.profile.city}</b></span></button>
      <button className="outline" onClick={()=>run(logout)}>Sign out</button></div></div></header>
    <main className="shell">{error&&<div role="status" className="notice" onClick={()=>setError("")}>{error} · Dismiss</div>}
    {page==="orders"?<section><div className="page-heading"><div className="kicker">YOUR ACTIVITY</div><h2>Orders</h2></div>
      {data.orders.length?data.orders.map(o=><article className="order-card" key={o.id}><div className="total"><b>Order {o.id}</b><span className="status-pill">{o.status}</span></div>
        <p>{o.items.map(d=>(d.quantity||1)+" × "+d.name).join(", ")}</p><p>₹{o.total} · {new Date(o.created).toLocaleString()}</p>
        {!["CANCELLED","OUT_FOR_DELIVERY","DELIVERED"].includes(o.status)&&<button className="outline" onClick={()=>run(async()=>{await action("cancel_order",{order_id:o.id});await refresh();})}>Cancel order</button>}</article>):<p>No orders yet.</p>}</section>:
    <section>
      {page==="explore"&&<div className="hero"><div className="hero-copy"><span className="eyebrow">✦ TWIGGY GENIE</span><h1>Your next meal,<br/><em>made simple.</em></h1><p>Discover food or ask Genie to find a meal that fits.</p><button className="primary" onClick={()=>setPage("genie")}>✦ Ask Genie ↗</button></div>
        <div className="hero-art"><img src="/images/bowl-0.svg" alt=""/></div></div>}
      <div className="content-grid">
        {page==="explore"&&<section className="discover"><div className="section-head"><div><div className="kicker">THE FOOD EDIT</div><h2>Explore restaurants</h2><p className="catalog-summary">{restaurants.length} matching places in {data.profile.city} · 120 restaurants and 3,000 dishes in the full dataset</p></div><span className="count">{restaurants.length} places</span></div>
          <div className="filters"><div className="search"><input placeholder="Search restaurants or cuisines" value={query} onChange={e=>{setQuery(e.target.value);setLimit(9);}}/></div>
          <select value={cuisine} onChange={e=>setCuisine(e.target.value)}><option value="">All cuisines</option>{[...new Set(data.restaurants.map(r=>r.cuisine))].sort().map(c=><option key={c}>{c}</option>)}</select></div>
          <div className="chips"><button className="chip selected" onClick={()=>setModal("profile")}>Diet: {data.profile.diet} · Edit</button></div>
          <div className="cards">{restaurants.slice(0,limit).map((r,i)=><button className="restaurant" key={r.id} onClick={()=>openMenu(r.id)}>
            <div className={"card-art c"+(i%4)}><img src={"/images/bowl-"+(i%4)+".svg"} alt=""/><span className="rating">★ {r.rating.toFixed(1)}</span></div>
            <div className="card-body min-w-0"><h3>{r.name}</h3><p>{r.cuisine} · {r.city}</p><div className="card-meta">◷ ~{r.min_eta} min · {r.is_open?"Open":"Closed"}</div></div></button>)}</div>
          {!restaurants.length&&<p>No matching restaurants.</p>}{limit<restaurants.length&&<button className="outline more" onClick={()=>setLimit(limit+9)}>Show 9 more · {restaurants.length-limit} left</button>}
          <section className="dataset-card"><div><div className="kicker">PROJECT DATASET</div><h3>Explore the complete dataset</h3><p>120 restaurants · 3,000 dishes · 40 sample intents</p></div><div className="dataset-links"><a href="/datasets/restaurants.csv" download>Restaurants CSV ↓</a><a href="/datasets/dishes.csv" download>Dishes CSV ↓</a><a href="/datasets/restaurants.json" download>Restaurants JSON ↓</a><a href="/datasets/dishes.json" download>Dishes JSON ↓</a><a href="/datasets/intents.json" download>Sample intents ↓</a><a href="/datasets/README.md" target="_blank" rel="noreferrer">Field guide ↗</a></div></section></section>}
        <aside className="side">
          <section className="panel chat-panel" id="chat-panel"><div className="panel-heading"><span className="genie-icon" aria-hidden="true">✦</span><div><div className="chat-kicker">YOUR FOOD ASSISTANT</div><h3>Genie chat</h3><p>{data.agent_mode==="llm"?"Find meals that fit your preferences":"Chat is currently unavailable"}</p></div></div>
            <div ref={messageList} className="messages overscroll-contain" role="log" aria-label="Genie conversation" aria-live="polite">{messages.length?messages.map((m,i)=><div key={i} className={"bubble "+(m.role==="user"?"user":"bot")}><span className="bubble-label">{m.role==="user"?"You":"Genie"}</span>{m.text?<ChatText text={m.text}/>:<span className="thinking">Genie is thinking…</span>}</div>):<div className="chat-welcome"><span aria-hidden="true">✦</span><strong>What are you craving?</strong><p>Ask for a meal, a budget or a dietary preference. I can help you find options and review your cart.</p></div>}</div>
            <div className="suggestions" aria-label="Suggested prompts"><button disabled={busy||data.agent_mode!=="llm"} onClick={()=>send("Find something spicy under 300")}>Spicy under ₹300</button><button disabled={busy||data.agent_mode!=="llm"} onClick={()=>send("Find a quick vegetarian meal")}>Quick vegetarian</button></div>
            <form className="chat-form" onSubmit={e=>{e.preventDefault();send(input);}}><input aria-label="Message Genie" value={input} onChange={e=>setInput(e.target.value)} placeholder="Ask Genie about a meal…" maxLength={2000} disabled={data.agent_mode!=="llm"} required/><button disabled={busy||!input.trim()||data.agent_mode!=="llm"} aria-label="Send message">↑</button></form>
            <p className="chat-hint">Genie can help with your cart. You confirm orders at checkout.</p>
            {!!logs.length&&<details className="tool-log"><summary>MCP tool results · {logs.length}</summary>{logs.map((l,i)=><details key={i}><summary>{l.tool}</summary><pre>{JSON.stringify(l.result,null,2)}</pre></details>)}</details>}
          </section>
          <CartPanel cart={data.cart} change={change} review={review}/>
          <section className="panel"><h3>MCP server</h3><p className="muted">Inspect authenticated tools</p><button className="outline wide more" onClick={openMcp}>Open MCP console</button></section>
        </aside>
      </div>
    </section>}</main>
    {modal==="menu"&&menu&&<Dialog title={menu.restaurant.name} close={()=>setModal(null)}><p className="muted">{menu.restaurant.cuisine} · {menu.restaurant.city}</p>
      {menu.dishes.map(d=><div className="menu-row" key={d.id}><div><b>{d.name}</b><small>₹{d.price} · ~{d.eta} min · {d.veg_type} · {d.allergens.join(", ")||"No allergens listed"}</small></div>
        <button className="add" disabled={!d.available} onClick={()=>add(d.id)}>+ Add</button></div>)}</Dialog>}
    {modal==="preview"&&preview&&<Dialog title="Review order" close={()=>setModal(null)}>
      {preview.items.map(d=><div className="menu-row" key={d.id}><b>{d.quantity} × {d.name}</b><span>₹{d.price*(d.quantity||1)}</span></div>)}
      <p>Food ₹{preview.subtotal} · Delivery ₹{preview.delivery_fee} · Tax ₹{preview.tax}</p><div className="total"><strong>Total</strong><strong>₹{preview.total}</strong></div>
      <form onSubmit={e=>{e.preventDefault();place(preview.requires_extra_confirmation);}}>{preview.requires_extra_confirmation&&<label><input type="checkbox" required/> Confirm total above ₹2,000</label>}
      <button className="primary wide more">Confirm and place order</button></form></Dialog>}
    {modal==="profile"&&<Dialog title="Delivery profile" close={()=>setModal(null)}><form onSubmit={saveProfile}>
      <label className="form-field">City<select name="city" defaultValue={data.profile.city}>{data.cities.map(c=><option key={c}>{c}</option>)}</select></label>
      <label className="form-field">Diet<select name="diet" defaultValue={data.profile.diet}>{["veg","jain","eggetarian","nonveg"].map(d=><option key={d}>{d}</option>)}</select></label>
      <label className="form-field">Allergens to avoid<input name="allergens" defaultValue={data.profile.allergens.join(", ")}/></label>
      <label className="form-field">Address<input name="address" defaultValue={data.profile.address}/></label>
      <label className="form-field">Budget ₹<input name="budget" type="number" min="1" defaultValue={data.profile.budget} required/></label>
      <label className="form-field">Latitude<input name="lat" type="number" step="any" defaultValue={data.profile.lat??""}/></label>
      <label className="form-field">Longitude<input name="lng" type="number" step="any" defaultValue={data.profile.lng??""}/></label><button className="primary wide">Save profile</button></form></Dialog>}
    {modal==="mcp"&&<Dialog title="MCP console" close={()=>setModal(null)}><p className="muted">Calls use your signed-in account.</p>
      <label className="form-field">Tool<select value={tool} onChange={e=>{setTool(e.target.value);setArgs("{}");setResult("");}}>{tools.map(t=><option key={t.name}>{t.name}</option>)}</select></label>
      <details><summary>Input schema</summary><pre>{JSON.stringify(tools.find(t=>t.name===tool)?.inputSchema,null,2)}</pre></details>
      <label className="form-field">Arguments JSON<textarea value={args} onChange={e=>setArgs(e.target.value)} rows={4}/></label>
      <button className="primary wide" onClick={callMcp}>Run tool</button><pre>{result}</pre></Dialog>}
  </div>;
}
