"use client";
import {useEffect,useState,useRef,FormEvent,ReactNode} from "react";
import {request,action,getToken,setToken,streamChat,streamOrderEvents} from "./api";
import type {Bootstrap,Cart,ChatEntry,Dish,Menu,Order,Preview,Profile,Restaurant,RestaurantLocation} from "./types";

type SpeechRecognitionLike={lang:string;continuous:boolean;interimResults:boolean;onresult:((event:{results:ArrayLike<ArrayLike<{transcript:string}>>;resultIndex:number})=>void)|null;onerror:((event:{error:string})=>void)|null;onend:(()=>void)|null;start:()=>void;stop:()=>void};
type SpeechRecognitionConstructor=new()=>SpeechRecognitionLike;
type SpeechWindow=Window&{SpeechRecognition?:SpeechRecognitionConstructor;webkitSpeechRecognition?:SpeechRecognitionConstructor};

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
function traceSummary(tool:string,result:unknown){
  if(Array.isArray(result))return `${result.length} ${tool==="search_restaurants"?"places found":"results"}`;
  if(result&&typeof result==="object"){
    const value=result as Record<string,unknown>;
    if(Array.isArray(value.dishes))return `${value.dishes.length} menu items checked`;
    if(Array.isArray(value.items))return `${value.items.length} cart items`;
    if(typeof value.total==="number")return `Cart total ₹${value.total}`;
    if(typeof value.status==="string")return `Order ${value.status.toLowerCase().replaceAll("_"," ")}`;
  }
  return "Done";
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
function DeliveryMap({dish,city,progress=0,distanceTravelled=0,distance,travelMinutes,tracking=false,etaMinutes,orderCreated,orderStatus}:{dish:Dish;city:string;progress?:number;distanceTravelled?:number;distance?:number;travelMinutes?:number;tracking?:boolean;etaMinutes?:number;orderCreated?:number;orderStatus?:string}){
  const [clockNow,setClockNow]=useState(()=>Date.now());
  const [roadKm,setRoadKm]=useState<number|null>(null);
  const mapElement=useRef<HTMLDivElement|null>(null);
  const mapState=useRef<{map:any;route:any;courier:any;coordinates:[number,number][]}|null>(null);
  const [mapStateLabel,setMapStateLabel]=useState("Loading street map…");
  useEffect(()=>{
    if(!tracking||orderStatus==="DELIVERED"||orderStatus==="CANCELLED")return;
    const timer=window.setInterval(()=>setClockNow(Date.now()),15000);
    return ()=>window.clearInterval(timer);
  },[tracking,orderStatus]);
  const total=distance??dish.distance_km,travel=travelMinutes??dish.travel_minutes;
  const estimate=etaMinutes??dish.eta;
  const expectedAt=orderCreated?orderCreated+estimate*60000:undefined;
  const remaining=expectedAt?Math.max(0,Math.ceil((expectedAt-clockNow)/60000)):estimate;
  const delivered=orderStatus==="DELIVERED";
  const cancelled=orderStatus==="CANCELLED";
  const pickedUp=["OUT_FOR_DELIVERY","DELIVERED"].includes(orderStatus||"");
  const routeUrl=dish.destination_exact
    ?`https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=${dish.restaurant_lat},${dish.restaurant_lng};${dish.destination_lat},${dish.destination_lng}`
    :`https://www.openstreetmap.org/?mlat=${dish.restaurant_lat}&mlon=${dish.restaurant_lng}#map=15/${dish.restaurant_lat}/${dish.restaurant_lng}`;
  useEffect(()=>{
    let cancelled=false;
    const loadMap=async()=>{
      if(!mapElement.current)return;
      const w=window as Window&{L?:any};
      if(!document.querySelector("link[data-twiggy-leaflet]")){
        const link=document.createElement("link");link.rel="stylesheet";link.href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";link.dataset.twiggyLeaflet="true";document.head.appendChild(link);
      }
      if(!w.L){
        await new Promise<void>((resolve,reject)=>{
          const existing=document.querySelector<HTMLScriptElement>("script[data-twiggy-leaflet]");
          if(existing){existing.addEventListener("load",()=>resolve(),{once:true});existing.addEventListener("error",()=>reject(new Error("Map library failed to load")),{once:true});return;}
          const script=document.createElement("script");script.src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";script.async=true;script.dataset.twiggyLeaflet="true";script.onload=()=>resolve();script.onerror=()=>reject(new Error("Map library failed to load"));document.head.appendChild(script);
        });
      }
      if(cancelled||!mapElement.current)return;
      const L=(window as unknown as {L:any}).L;
      const start:[number,number]=[dish.restaurant_lat,dish.restaurant_lng];
      const end:[number,number]=dish.destination_exact?[dish.destination_lat,dish.destination_lng]:[dish.destination_lat,dish.destination_lng];
      const map=L.map(mapElement.current,{zoomControl:true,scrollWheelZoom:false,attributionControl:true});
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map);
      const route=L.polyline([start,end],{color:"#e76538",weight:5,opacity:.85,dashArray:"8 7"}).addTo(map);
      const pin=(label:string,color:string,courier=false)=>L.divIcon({className:courier?"delivery-map-icon courier-map-icon":"delivery-map-icon",html:`<span style="--pin-color:${color}">${label}</span>`,iconSize:[32,32],iconAnchor:[16,16]});
      L.marker(start,{icon:pin("R","#2f7d62")}).addTo(map).bindPopup("Restaurant pickup");
      L.marker(end,{icon:pin("H","#e76538")}).addTo(map).bindPopup(dish.destination_exact?"Delivery address":"Approximate city-center drop-off");
      const courier=L.marker(start,{icon:pin("●","#29251f",true),zIndexOffset:1000}).addTo(map).bindPopup("Courier · simulated demo position");
      map.fitBounds(route.getBounds(),{padding:[25,25],maxZoom:14});
      mapState.current={map,route,courier,coordinates:[start,end]};
      setMapStateLabel("Finding a road route…");
      try{
        const url=`https://routing.openstreetmap.de/routed-car/route/v1/driving/${start[1]},${start[0]};${end[1]},${end[0]}?overview=full&geometries=geojson&steps=false`;
        const response=await fetch(url);if(!response.ok)throw new Error("Road routing unavailable");
        const data=await response.json();const coords=data.routes?.[0]?.geometry?.coordinates;
        if(!Array.isArray(coords)||coords.length<2)throw new Error("No road route returned");
        const points:[number,number][]=coords.map((point:number[])=>[point[1],point[0]]);
        if(cancelled)return;
        route.setLatLngs(points);map.fitBounds(route.getBounds(),{padding:[25,25],maxZoom:14});mapState.current.coordinates=points;
        setRoadKm(Number(data.routes[0].distance)/1000||null);
        setMapStateLabel("Road route · demo courier position");
      }catch{if(!cancelled)setMapStateLabel("Road routing unavailable · showing pickup and drop-off");}
    };
    loadMap().catch(()=>{if(!cancelled)setMapStateLabel("Street map unavailable");});
    return()=>{cancelled=true;mapState.current?.map.remove();mapState.current=null;};
  },[dish.id]);
  useEffect(()=>{
    const state=mapState.current;if(!state)return;
    const points=state.coordinates,amount=delivered?1:Math.max(0,Math.min(1,progress));
    let total=0;const lengths:number[]=[0];
    for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i];const d=Math.hypot((b[0]-a[0])*111,(b[1]-a[1])*111*Math.cos(a[0]*Math.PI/180));total+=d;lengths.push(total);}
    const target=total*amount;let index=1;while(index<lengths.length-1&&lengths[index]<target)index++;
    const a=points[index-1],b=points[index],span=Math.max(.000001,lengths[index]-lengths[index-1]),fraction=Math.max(0,Math.min(1,(target-lengths[index-1])/span));
    state.courier.setLatLng([a[0]+(b[0]-a[0])*fraction,a[1]+(b[1]-a[1])*fraction]);
  },[progress,delivered,mapStateLabel]);
  return <section className="delivery-map" aria-label={`${tracking?"Delivery progress":"Estimated delivery route"} in ${city}`}>
    <div className="delivery-map-head"><div><div className="kicker">{tracking?"ESTIMATED ARRIVAL":"DELIVERY ROUTE"}</div><strong>{tracking?(delivered?"Delivered":cancelled?"Cancelled":expectedAt?`Arrives by ${new Date(expectedAt).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})}`:`About ${estimate} min`):`${roadKm?roadKm.toFixed(1):total.toFixed(1)} km ${roadKm?"road distance":"estimated distance"}`}</strong>{tracking&&!delivered&&!cancelled&&<span className="eta-countdown">About {remaining} min away</span>}{tracking&&<span className="delivery-stage">{orderStatus?.replaceAll("_"," ")||"Order placed"}</span>}</div><span className="map-city">{city}</span></div>
    <div className="map-canvas street-map" ref={mapElement} role="img" aria-label={`Street map route from ${dish.restaurant} to ${dish.destination_exact?"your delivery address":"the approximate city center"}`} />
    <div className="delivery-pickup-time">{tracking&&pickedUp?"Picked up · courier is on the way":`Pickup estimate · about ${dish.prep_minutes} min for restaurant preparation`}</div>
    <div className="delivery-map-foot"><span>◷ {tracking?`~${estimate} min total estimate (${dish.prep_minutes} min prep + ${travel} min travel)`: `${dish.prep_minutes} min prep + ${travel} min travel estimate`}</span><span>{tracking?`${((roadKm??total)*Math.max(0,Math.min(1,progress))).toFixed(1)} km travelled of ${(roadKm??total).toFixed(1)} km · demo progress`: `Road distance ${roadKm?`${roadKm.toFixed(1)} km`:`~${total.toFixed(1)} km`}`}</span></div>
    <p className="map-disclaimer">{mapStateLabel}. ETA uses menu prep time plus the saved delivery distance. Courier movement is a demo simulation; this app is not connected to a rider GPS or live traffic feed. Demo order stages move faster than a real delivery.</p>
    <a className="delivery-route-link" href={routeUrl} target="_blank" rel="noreferrer">{dish.destination_exact?"Open restaurant-to-address route in OpenStreetMap ↗":"Open restaurant pin in OpenStreetMap ↗"}</a>
  </section>;
}
function RestaurantMap({places,cities,initialCity}:{places:RestaurantLocation[];cities:string[];initialCity:string}){
  const [city,setCity]=useState(initialCity),[selectedId,setSelectedId]=useState("");
  const locations=places.filter(place=>place.city===city);
  const selected=locations.find(place=>place.id===selectedId)||locations[0];
  const minLat=Math.min(...locations.map(p=>p.lat)),maxLat=Math.max(...locations.map(p=>p.lat));
  const minLng=Math.min(...locations.map(p=>p.lng)),maxLng=Math.max(...locations.map(p=>p.lng));
  const point=(p:RestaurantLocation)=>({left:`${8+(p.lng-minLng)/Math.max(.00001,maxLng-minLng)*84}%`,top:`${88-(p.lat-minLat)/Math.max(.00001,maxLat-minLat)*76}%`});
  return <section className="restaurant-map-panel"><div className="restaurant-map-heading"><div><div className="kicker">RESTAURANT LOCATIONS</div><h3>Find a place on the map</h3><p>{locations.length} restaurant coordinates from the project dataset</p></div>
    <div className="map-selects"><label className="map-city-select">City<select aria-label="Map city" value={city} onChange={e=>{setCity(e.target.value);setSelectedId("");}}>{cities.map(c=><option key={c}>{c}</option>)}</select></label>
      <label className="map-city-select">Restaurant<select aria-label="Map restaurant" value={selected?.id||""} onChange={e=>setSelectedId(e.target.value)}>{locations.map(place=><option key={place.id} value={place.id}>{place.name}</option>)}</select></label></div></div>
    <div className="coordinate-map" role="group" aria-label={`${locations.length} restaurant locations in ${city}`}>
      <div className="coordinate-map-grid" aria-hidden="true"><span>North ↑</span><span>West ← longitude → East</span></div>
      {locations.map(place=>{const pos=point(place);return <button key={place.id} type="button" className={`map-marker ${place.id===(selected?.id)?"active":""}`} style={pos} onClick={()=>setSelectedId(place.id)} title={`${place.name}: ${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`} aria-label={`Show ${place.name}, exact coordinates ${place.lat.toFixed(5)}, ${place.lng.toFixed(5)}`} aria-pressed={place.id===(selected?.id)}><span/></button>;})}
    </div>
    {selected&&<div className="map-location-detail"><div><strong>{selected.name}</strong><span>{selected.cuisine} · {selected.city} · {selected.is_open?"Open":"Closed"}</span><code>{selected.lat.toFixed(5)}° N, {selected.lng.toFixed(5)}° E</code></div>
      <a className="outline map-link" href={`https://www.openstreetmap.org/?mlat=${selected.lat}&mlon=${selected.lng}#map=17/${selected.lat}/${selected.lng}`} target="_blank" rel="noreferrer">Open exact pin ↗</a></div>}
    <p className="map-disclaimer">Pins use the dataset latitude and longitude. Select any pin to see its exact coordinates; OpenStreetMap opens the selected location.</p>
  </section>;
}
export default function Home(){
  const [data,setData]=useState<Bootstrap|null>(null),[ready,setReady]=useState(false),[page,setPage]=useState<"explore"|"genie"|"orders">("explore");
  const [modal,setModal]=useState<"profile"|"menu"|"preview"|null>(null),[menu,setMenu]=useState<Menu|null>(null),[preview,setPreview]=useState<Preview|null>(null);
  const [error,setError]=useState(""),[query,setQuery]=useState(""),[cuisine,setCuisine]=useState(""),[limit,setLimit]=useState(9);
  const [maxPrice,setMaxPrice]=useState(""),[minRating,setMinRating]=useState(""),[maxEta,setMaxEta]=useState(""),[vegOnly,setVegOnly]=useState(false),[searchResults,setSearchResults]=useState<Restaurant[]>([]);
  const [messages,setMessages]=useState<ChatEntry[]>([]),[logs,setLogs]=useState<{tool:string;result:unknown}[]>([]),[input,setInput]=useState(""),[busy,setBusy]=useState(false);
  const [listening,setListening]=useState(false),[voiceSupported,setVoiceSupported]=useState(false),[voiceLanguage,setVoiceLanguage]=useState<"en-IN"|"hi-IN">("en-IN");
  const [liveOrderUpdate,setLiveOrderUpdate]=useState<{id:string;status:string}|null>(null);
  const recognition=useRef<SpeechRecognitionLike|null>(null);
  const messageList=useRef<HTMLDivElement>(null);
  useEffect(()=>{const el=messageList.current;if(el)el.scrollTop=el.scrollHeight;},[messages,busy,page]);
  async function refresh(){const d=await request<Bootstrap>("/api/bootstrap");setData(d);}
  async function loggedIn(){await refresh();const h=await request<ChatEntry[]>("/api/chat/history");setMessages(h);setReady(true);}
  useEffect(()=>{if(getToken())loggedIn().catch(()=>{setToken("");setData(null);setReady(true);});else setReady(true);
    const expire=()=>{setData(null);setMessages([]);setLogs([]);setModal(null);};window.addEventListener("twiggy-expired",expire);
    return ()=>window.removeEventListener("twiggy-expired",expire);},[]);
  useEffect(()=>{const w=window as SpeechWindow;setVoiceSupported(!!(w.SpeechRecognition||w.webkitSpeechRecognition));return ()=>recognition.current?.stop();},[]);
  useEffect(()=>{if(!data)return;const controller=new AbortController();
    streamOrderEvents(controller.signal,event=>{setLiveOrderUpdate(event);refresh().catch(()=>{});}).catch(()=>{});
    return ()=>controller.abort();},[!!data]);
  const profileKey=data?`${data.profile.city}|${data.profile.diet}|${data.profile.allergens.join(",")}`:"";
  useEffect(()=>{if(!data)return;let active=true;const params=new URLSearchParams();
    const typedCuisine=query&&data.restaurants.some(r=>r.cuisine.toLowerCase().includes(query.toLowerCase()));
    if(query)params.set(typedCuisine?"cuisine":"restaurant_name",query);
    if(cuisine)params.set("cuisine",cuisine);
    if(maxPrice)params.set("max_price",maxPrice);
    if(minRating)params.set("rating",minRating);
    if(maxEta)params.set("max_eta",maxEta);
    if(vegOnly)params.set("veg","true");
    request<Restaurant[]>("/api/search?"+params.toString()).then(rows=>{if(active)setSearchResults(rows);}).catch(e=>{if(active)setError((e as Error).message);});
    return ()=>{active=false;};
  },[profileKey,query,cuisine,maxPrice,minRating,maxEta,vegOnly]);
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
  function clearChat(){
    if(busy||!messages.length)return;
    if(!window.confirm("Clear your saved Genie conversation? Your cart and orders will stay unchanged."))return;
    run(async()=>{await request<{cleared:boolean}>("/api/chat/clear",{});setMessages([]);setLogs([]);});
  }
  function toggleVoice(){
    if(listening){recognition.current?.stop();setListening(false);return;}
    const w=window as SpeechWindow,Speech=w.SpeechRecognition||w.webkitSpeechRecognition;
    if(!Speech){setError("Voice input is not supported in this browser. Try Chrome or use the text box.");return;}
    const rec=new Speech();rec.lang=voiceLanguage;rec.continuous=false;rec.interimResults=false;
    rec.onresult=e=>{const spoken=e.results[e.resultIndex]?.[0]?.transcript?.trim();if(spoken)send(spoken);};
    rec.onerror=e=>setError(e.error==="not-allowed"?"Microphone access is blocked. Allow it in your browser settings to use voice ordering.":"Voice input stopped. Please try again.");
    rec.onend=()=>setListening(false);recognition.current=rec;setListening(true);
    try{rec.start();}catch{setListening(false);setError("Voice input could not start. Please try again.");}
  }
  function speak(text:string){if(!window.speechSynthesis){setError("Spoken replies are not supported in this browser.");return;}
    window.speechSynthesis.cancel();const utterance=new SpeechSynthesisUtterance(text.replace(/[*#|]/g," "));utterance.lang=voiceLanguage;window.speechSynthesis.speak(utterance);}
  if(!ready)return <main className="shell">Loading Twiggy…</main>;
  if(!data)return <Auth onLogin={loggedIn}/>;
  const restaurants=searchResults;
  return <div className={page==="genie"?"genie-mode":""}>
    <header className="top"><div className="nav-wrap"><button className="brand" onClick={()=>setPage("explore")}><span className="brand-icon">✿</span>twiggy<span className="brand-dot">.</span></button>
      <nav>{(["explore","genie","orders"] as const).map(p=><button key={p} className={"nav-link "+(page===p?"active":"")} onClick={()=>setPage(p)}>{p==="genie"?"Genie chat":p==="explore"?"Explore":"Orders"}</button>)}</nav>
      <div className="nav-actions"><button className="location" onClick={()=>setModal("profile")}><span className="pin">⌖</span><span><small>Deliver to</small><b>{data.profile.city}</b></span></button>
      <button className="outline" onClick={()=>run(logout)}>Sign out</button></div></div></header>
    <main className="shell">{error&&<div role="status" className="notice" onClick={()=>setError("")}>{error} · Dismiss</div>}
    {page==="orders"?<section><div className="page-heading"><div className="kicker">YOUR ACTIVITY</div><h2>Orders</h2></div>
      {data.orders.length?data.orders.map(o=><article className="order-card" key={o.id}><div className="total"><b>Order {o.id}</b><span className="status-pill">{o.status.replaceAll("_"," ")}</span></div>
        <p>{o.items.map(d=>(d.quantity||1)+" × "+d.name).join(", ")}</p><p>₹{o.total} · {new Date(o.created).toLocaleString()}</p>
        {o.items[0]&&<DeliveryMap dish={o.items[0]} city={data.profile.city} tracking distance={o.delivery_distance_km} distanceTravelled={o.distance_travelled_km} travelMinutes={o.travel_minutes} progress={o.delivery_progress} etaMinutes={Math.max(0,...o.items.map(item=>item.eta))} orderCreated={o.created} orderStatus={o.status}/>}
        {!["CANCELLED","OUT_FOR_DELIVERY","DELIVERED"].includes(o.status)&&<button className="outline" onClick={()=>run(async()=>{await action("cancel_order",{order_id:o.id});await refresh();})}>Cancel order</button>}</article>):<p>No orders yet.</p>}</section>:
    <section>
      {page==="explore"&&<div className="hero"><div className="hero-copy"><span className="eyebrow">✦ TWIGGY GENIE</span><h1>Your next meal,<br/><em>made simple.</em></h1><p>Discover food or ask Genie to find a meal that fits.</p><button className="primary" onClick={()=>setPage("genie")}>✦ Ask Genie ↗</button></div>
        <div className="hero-art"><img src="/images/bowl-0.svg" alt=""/></div></div>}
      <div className="content-grid">
        {page==="explore"&&<section className="discover"><div className="section-head"><div><div className="kicker">THE FOOD EDIT</div><h2>Explore restaurants</h2><p className="catalog-summary">Showing {restaurants.length} places in {data.profile.city}</p></div><span className="count">{restaurants.length} places</span></div>
          <div className="filters"><div className="search"><input placeholder="Search restaurants or cuisines" value={query} onChange={e=>{setQuery(e.target.value);setLimit(9);}}/></div>
          <select aria-label="Cuisine" value={cuisine} onChange={e=>{setCuisine(e.target.value);setLimit(9);}}><option value="">All cuisines</option>{[...new Set(data.restaurants.map(r=>r.cuisine))].sort().map(c=><option key={c}>{c}</option>)}</select></div>
          <div className="commerce-filters"><select aria-label="Maximum dish price" value={maxPrice} onChange={e=>{setMaxPrice(e.target.value);setLimit(9);}}><option value="">Any price</option><option value="250">Up to ₹250</option><option value="500">Up to ₹500</option><option value="1000">Up to ₹1,000</option></select>
            <select aria-label="Minimum restaurant rating" value={minRating} onChange={e=>{setMinRating(e.target.value);setLimit(9);}}><option value="">Any rating</option><option value="3.5">3.5+ stars</option><option value="4">4+ stars</option><option value="4.5">4.5+ stars</option></select>
            <select aria-label="Maximum delivery ETA" value={maxEta} onChange={e=>{setMaxEta(e.target.value);setLimit(9);}}><option value="">Any ETA</option><option value="30">Within 30 min</option><option value="45">Within 45 min</option><option value="60">Within 60 min</option></select>
            <button type="button" className={`chip ${vegOnly?"selected":""}`} aria-pressed={vegOnly} onClick={()=>{setVegOnly(v=>!v);setLimit(9);}}>Veg only</button></div>
          <div className="chips"><button className="chip selected" onClick={()=>setModal("profile")}>Diet: {data.profile.diet} · Edit</button></div>
          <RestaurantMap places={data.map_restaurants} cities={data.cities} initialCity={data.profile.city}/>
          <div className="cards">{restaurants.slice(0,limit).map((r,i)=><button className="restaurant" key={r.id} onClick={()=>openMenu(r.id)}>
            <div className={"card-art c"+(i%4)}><img src={"/images/bowl-"+(i%4)+".svg"} alt=""/><span className="rating">★ {r.rating.toFixed(1)}</span></div>
            <div className="card-body min-w-0"><h3>{r.name}</h3><p>{r.cuisine} · {r.city}</p><div className="card-meta">◷ ~{r.min_eta} min · {r.distance_km.toFixed(1)} km · {r.is_open?"Open":"Closed"}</div></div></button>)}</div>
          {!restaurants.length&&<p>No matching restaurants.</p>}{limit<restaurants.length&&<button className="outline more" onClick={()=>setLimit(limit+9)}>Show 9 more · {restaurants.length-limit} left</button>}
          </section>}
        <aside className="side">
          <section className="panel chat-panel" id="chat-panel"><div className="panel-heading"><span className="genie-icon" aria-hidden="true">✦</span><div className="chat-heading-copy"><div className="chat-kicker">YOUR FOOD ASSISTANT</div><h3>Genie chat</h3><p>{data.agent_mode==="llm"?"Find meals that fit your preferences":"Chat is currently unavailable"}</p></div><button type="button" className="clear-chat" onClick={clearChat} disabled={busy||!messages.length}>Clear chat</button></div>
            {liveOrderUpdate&&page==="genie"&&<div className="live-order-note" role="status"><span>LIVE ORDER</span><strong>Order {liveOrderUpdate.id.slice(0,8)} · {liveOrderUpdate.status.replaceAll("_"," ")}</strong><button type="button" onClick={()=>setPage("orders")}>Track order →</button></div>}
            <div ref={messageList} className="messages overscroll-contain" role="log" aria-label="Genie conversation" aria-live="polite">{messages.length?messages.map((m,i)=><div key={i} className={"bubble "+(m.role==="user"?"user":"bot")}><span className="bubble-label">{m.role==="user"?"You":"Genie"}</span>{m.text?<ChatText text={m.text}/>:<span className="thinking">Genie is thinking…</span>}{m.role==="assistant"&&m.text&&<button type="button" className="speak-reply" onClick={()=>speak(m.text)} aria-label="Read Genie reply aloud">🔊 Listen</button>}</div>):<div className="chat-welcome"><span aria-hidden="true">✦</span><strong>What are you craving?</strong><p>Ask for a meal, a budget or a dietary preference. I can help you find options and review your cart.</p></div>}</div>
            <div className="suggestions" aria-label="Suggested prompts"><button disabled={busy||data.agent_mode!=="llm"} onClick={()=>send("Find something spicy under 300")}>Spicy under ₹300</button><button disabled={busy||data.agent_mode!=="llm"} onClick={()=>send("Find a quick vegetarian meal")}>Quick vegetarian</button></div>
            <form className="chat-form" onSubmit={e=>{e.preventDefault();send(input);}}><input aria-label="Message Genie" value={input} onChange={e=>setInput(e.target.value)} placeholder="Ask Genie about a meal…" maxLength={2000} disabled={data.agent_mode!=="llm"} required/><button disabled={busy||!input.trim()||data.agent_mode!=="llm"} aria-label="Send message">↑</button></form>
            <div className="voice-row"><button type="button" className="voice-button" onClick={toggleVoice} disabled={busy||data.agent_mode!=="llm"||!voiceSupported} aria-pressed={listening} title={voiceSupported?"Speak your order":"Voice input requires a supported browser"}>{listening?"■ Stop listening":"🎙 Speak your order"}</button><label className="voice-language">Voice<select aria-label="Voice language" value={voiceLanguage} onChange={e=>setVoiceLanguage(e.target.value as "en-IN"|"hi-IN")}><option value="en-IN">English</option><option value="hi-IN">Hindi / Hinglish</option></select></label></div>
            <p className="voice-note">{voiceSupported?"Voice requests follow your profile and checkout safeguards. Genie can answer in the selected language.":"Voice input is unavailable in this browser."}</p>
            <p className="chat-hint">Genie can help with your cart. You confirm orders at checkout.</p>
            {!!logs.length&&<details className="genie-trace"><summary>Genie steps · {logs.length}</summary><ol>{logs.map((l,i)=><li key={i}><strong>{({search_restaurants:"Searched restaurants",get_menu:"Checked a menu",add_to_cart:"Updated your cart",update_cart_item:"Edited your cart",view_cart:"Reviewed your cart",preview_order:"Prepared order preview",track_order:"Checked order status"} as Record<string,string>)[l.tool]||"Checked order details"}</strong><span>{traceSummary(l.tool,l.result)}</span></li>)}</ol></details>}
          </section>
          <CartPanel cart={data.cart} change={change} review={review}/>
        </aside>
      </div>
    </section>}</main>
    {modal==="menu"&&menu&&<Dialog title={menu.restaurant.name} close={()=>setModal(null)}><p className="muted">{menu.restaurant.cuisine} · {menu.restaurant.city}</p>
      {menu.dishes[0]&&<DeliveryMap dish={menu.dishes[0]} city={data.profile.city}/>}
      {menu.dishes.map(d=><div className="menu-row" key={d.id}><div><b>{d.name}</b><small>₹{d.price} · {d.prep_minutes} min prep + {d.travel_minutes} min travel ≈ {d.eta} min · {d.veg_type} · {d.allergens.join(", ")||"No allergens listed"}</small></div>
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
  </div>;
}
