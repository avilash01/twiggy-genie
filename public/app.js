import {mountMcpConsole} from './mcp-console.js';
const $=id=>document.getElementById(id);
let data,filter='all',limit=9,page='explore',currentPreview=null,events,readAloud=false;
let historyLoaded=false;
let token=sessionStorage.getItem('twiggy-token')||'',registering=false,eventController;
const authHeaders=()=>token?{Authorization:'Bearer '+token}:{};
function showAuth(){
  if($('modal').open)close();
  $('auth-error').textContent='';$('auth-password').value='';
  if(!$('auth-modal').open)$('auth-modal').showModal();
}
$('auth-modal').addEventListener('cancel',e=>e.preventDefault());
$('auth-toggle').onclick=()=>{
  registering=!registering;
  $('auth-title').textContent=$('auth-submit').textContent=registering?'Create account':'Sign in';
  $('auth-toggle').textContent=registering?'Already registered? Sign in':'Create an account';
  $('auth-password').autocomplete=registering?'new-password':'current-password';
  $('auth-error').textContent='';
};
$('auth-form').onsubmit=async e=>{
  e.preventDefault();$('auth-submit').disabled=true;
  try{
    const r=await fetch('/api/auth/'+(registering?'register':'login'),{method:'POST',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({email:$('auth-email').value,password:$('auth-password').value})});
    const j=await r.json();if(!r.ok)throw Error(j.error||'Sign in failed');
    token=j.token;sessionStorage.setItem('twiggy-token',token);$('auth-password').value='';
    $('auth-modal').close();showPage('explore');await load();
  }catch(error){$('auth-error').textContent=error.message;}
  finally{$('auth-submit').disabled=false;}
};
function clearAccount(){
  token='';sessionStorage.removeItem('twiggy-token');eventController?.abort();events=null;data=null;currentPreview=null;historyLoaded=false;
  $('history-list').textContent='';$('tool-log').textContent='';
  $('messages').innerHTML='<div class="bubble bot">Hi! Tell me what you’re craving.</div>';
  for(const id of ['cards','cart-items','cart-total','orders-list','trace','city-label','cart-sub'])$(id).textContent='';
  if($('modal').open)close();
  showPage('explore');showAuth();
}
async function logout(){
  try{await fetch('/api/auth/logout',{method:'POST',headers:authHeaders()});}catch{}
  clearAccount();
}
document.querySelector('.brand').onclick=event=>{event.preventDefault();showPage('explore');};
const logoutButton=document.createElement('button');
logoutButton.className='outline';logoutButton.textContent='Sign out';logoutButton.style.padding='8px';
logoutButton.onclick=logout;document.querySelector('.nav-actions').append(logoutButton);
function startEvents(){
  const seen=new Map(data.orders.map(o=>[o.id,o.status]));
  eventController=new AbortController();events=eventController;
  const controller=eventController;
  (async()=>{
    while(!controller.signal.aborted&&token){
      try{
        const response=await fetch('/api/events',{headers:authHeaders(),signal:controller.signal});
        if(response.status===401){clearAccount();return;}
        if(!response.ok)throw Error('Event stream unavailable');
        const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';
        while(true){
          const {done,value}=await reader.read();if(done)break;
          buffer+=decoder.decode(value,{stream:true});let i;
          while((i=buffer.indexOf('\n\n'))>=0){
            const frame=buffer.slice(0,i);buffer=buffer.slice(i+2);
            const line=frame.split('\n').find(l=>l.startsWith('data: '));
            if(!line)continue;
            const {id,status}=JSON.parse(line.slice(6));
            if(seen.get(id)===status)continue;
            seen.set(id,status);bubble('Order '+id+' · '+status.replaceAll('_',' '),'bot');
            if(page==='orders')renderOrders().catch(()=>{});
          }
        }
      }catch{if(controller.signal.aborted)return;}
      await new Promise(resolve=>setTimeout(resolve,3000));
    }
  })();
}
$('speak').onclick=()=>{
  if(!window.speechSynthesis){toast('Read aloud is unavailable in this browser.');return;}
  readAloud=!readAloud;$('speak').setAttribute('aria-pressed',String(readAloud));
  $('speak').textContent=readAloud?'Read aloud on':'Read replies aloud';
  if(!readAloud)speechSynthesis.cancel();
};
$('listen').onclick=()=>{
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!Recognition){toast('Voice input is unavailable in this browser.');return;}
  const recognition=new Recognition();recognition.lang='en-IN';recognition.interimResults=false;
  recognition.onresult=event=>{$('chat-input').value=event.results[0][0].transcript;$('chat-input').focus();};
  recognition.onerror=()=>toast('Voice input could not start.');
  recognition.onend=()=>{$('listen').textContent='Voice input';};
  try{recognition.start();$('listen').textContent='Listening…';toast('Your browser may use an online speech service.');}catch{toast('Voice input could not start.');}
};
let speechTimer;
new MutationObserver(()=>{
  clearTimeout(speechTimer);
  if(!readAloud)return;
  speechTimer=setTimeout(()=>{
    const last=$('messages').lastElementChild;
    if(last?.classList.contains('bot')&&last.textContent){speechSynthesis.cancel();speechSynthesis.speak(new SpeechSynthesisUtterance(last.textContent));}
  },500);
}).observe($('messages'),{childList:true,subtree:true,characterData:true});
async function api(url,body){
  const r=await fetch(url,{...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)}),
    headers:{...authHeaders(),...(body===undefined?{}:{'Content-Type':'application/json'})}});
  const j=await r.json();
  if(r.status===401)clearAccount();
  if(!r.ok)throw Error(j.error||'Something went wrong');return j;
}
const action=(name,args={})=>api('/api/action',{name,args});
let toastTimer;
function toast(t){$('toast').textContent=t;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2800);}
function modal(html){$('modal-body').innerHTML=html;if(!$('modal').open)$('modal').showModal();}
mountMcpConsole({getToken:()=>token,openModal:modal,refresh:load,getData:()=>data});
function close(){$('modal').close();}
function minutes(r){return r.min_eta??30;}
function renderCards(){let rows=data.restaurants;const q=$('search').value.toLowerCase(),c=$('cuisine').value;rows=rows.filter(r=>(r.name+' '+r.cuisine).toLowerCase().includes(q)&&(!c||r.cuisine===c)&&(filter!=='rating'||r.rating>=4)&&(filter!=='fast'||minutes(r)<30)&&(filter!=='veg'||r.veg_matching>0));$('result-count').textContent=rows.length+' places';$('cards').innerHTML=rows.slice(0,limit).map((r,i)=>`<button class="restaurant" data-id="${r.id}"><div class="card-art c${i%4}"><img src="/images/bowl-${i%4}.svg" alt=""><span class="rating">★ ${r.rating.toFixed(1)}</span></div><div class="card-body"><h3>${r.name}</h3><p>${r.cuisine} · ${r.city}</p><div class="card-meta"><span>◷ ~${minutes(r)} min</span><span>${r.is_open?'● Open':'Closed'}</span></div></div></button>`).join('')||'<p class="muted">No restaurants match your filters.</p>';$('more').hidden=rows.length<=limit;document.querySelectorAll('.restaurant').forEach(b=>b.onclick=()=>openMenu(b.dataset.id));}
function renderCart(c){data.cart=c;$('cart-sub').textContent=c.items.length?c.items[0].restaurant:'Ready when you are';$('cart-items').innerHTML=c.items.length?c.items.map(d=>`<div class="cart-row"><div><strong>${d.name}</strong><small>₹${d.price} each</small></div><div class="stepper"><button data-id="${d.id}" data-q="${d.quantity-1}">−</button>${d.quantity}<button data-id="${d.id}" data-q="${d.quantity+1}">+</button></div></div>`).join(''):'<div class="cart-empty">Your cart is empty. Explore a menu or ask Genie for a recommendation.</div>';$('cart-total').innerHTML=c.items.length?`<div class="total"><span>Subtotal</span><span>₹${c.subtotal??c.total}</span></div><div class="total"><span>Delivery</span><span>₹${c.delivery_fee??0}</span></div><div class="total"><span>Tax (5%)</span><span>₹${c.tax??0}</span></div><div class="total"><strong>Total</strong><strong>₹${c.total}</strong></div><button class="primary wide" id="review">Review order →</button>`:'';document.querySelectorAll('.stepper button').forEach(b=>b.onclick=async()=>{try{renderCart(await api('/api/cart/update',{id:b.dataset.id,quantity:Number(b.dataset.q)}));}catch(e){toast(e.message);}});if($('review'))$('review').onclick=review;}
async function load(){if(!token){showAuth();return;}data=await api('/api/bootstrap');$('genie-mode-label').textContent=data.agent_mode==='langchain'?'Language model connected':'Local rules mode';$('city-label').textContent=data.profile.city;const cuisines=[...new Set(data.restaurants.map(r=>r.cuisine))].sort();$('cuisine').innerHTML='<option value="">All cuisines</option>'+cuisines.map(c=>`<option>${c}</option>`).join('');renderCards();renderCart(data.cart);if(!historyLoaded)await loadHistory();if(!events)startEvents();}
async function openMenu(id){try{const m=await api('/api/menu?id='+id);if(!m.restaurant.is_open){modal('<div class="kicker">RESTAURANT STATUS</div><h2>Restaurant closed</h2><p class="muted">This restaurant is not accepting orders right now.</p>');return;}modal(`<div class="kicker">RESTAURANT MENU</div><h2>${m.restaurant.name}</h2><p class="muted">${m.restaurant.cuisine} · ★ ${m.restaurant.rating} · ${m.restaurant.city}</p><div>${m.dishes.filter(d=>d.available).sort((a,b)=>b.rating-a.rating).map(d=>`<div class="menu-row"><div><b>${d.name}</b><small>₹${d.price} · ~${d.eta??d.prep_minutes} min · Spice ${d.spice_level}/5 · ${d.veg_type} · Allergens: ${d.allergens?.join(', ')||'none listed'} ${d.jain_friendly?'· Jain':''}</small></div><button class="add" data-add="${d.id}">+ Add</button></div>`).join('')||'<p>No dishes match your profile.</p>'}</div>`);document.querySelectorAll('[data-add]').forEach(b=>b.onclick=async()=>{try{renderCart(await action('add_to_cart',{dish_id:b.dataset.add}));toast('Added to your cart');}catch(e){toast(e.message);}});}catch(e){toast(e.message);}}
async function review(){try{currentPreview=await action('preview_order');const p=currentPreview;modal(`<div class="kicker">ORDER REVIEW</div><h2>Confirm your meal</h2><p class="muted">Review your items before placing the order.</p>${p.items.map(d=>`<div class="menu-row"><b>${d.quantity} × ${d.name}</b><span>₹${d.price*d.quantity}</span></div>`).join('')}<div class="total"><span>Food</span><span>₹${p.subtotal??p.total}</span></div><div class="total"><span>Delivery</span><span>₹${p.delivery_fee??0}</span></div><div class="total"><span>Tax</span><span>₹${p.tax??0}</span></div><div class="total"><strong>Total</strong><strong>₹${p.total}</strong></div>${p.requires_extra_confirmation?'<label class="form-field"><span><input type="checkbox" id="extra"> I confirm this total exceeds ₹2,000.</span></label>':''}<button class="primary wide" id="place">Place order</button>`);$('place').onclick=async()=>{try{await action('place_order',{confirmation_id:p.confirmation_id,extra_confirmation:!!$('extra')?.checked});close();await load();toast('Order placed successfully');showPage('orders');}catch(e){toast(e.message);}};}catch(e){toast(e.message);}}
async function loadHistory(){
  const history=await api('/api/chat/history');historyLoaded=true;
  $('history-list').replaceChildren(...history.map(m=>{const row=document.createElement('p');row.textContent=(m.role==='user'?'You: ':'Genie: ')+m.text;return row;}));
  if(history.length){$('messages').replaceChildren();for(const m of history)bubble(m.text,m.role==='user'?'user':'bot');}
}
function renderToolLog(results){
  const target=$('tool-log');target.replaceChildren();
  for(const entry of results){const detail=document.createElement('details'),summary=document.createElement('summary'),pre=document.createElement('pre');
    summary.textContent=entry.name;pre.textContent=JSON.stringify(entry.result,null,2);detail.append(summary,pre);target.append(detail);}
}
function bubble(t,role){const el=document.createElement('div');el.className='bubble '+role;el.textContent=t;$('messages').append(el);$('messages').scrollTop=$('messages').scrollHeight;return el;}
async function chat(t){if(!t.trim())return;$('trace').textContent='';bubble(t,'user');$('chat-input').value='';const b=bubble('','bot');try{const r=await fetch('/api/chat',{method:'POST',headers:{...authHeaders(),'Content-Type':'application/json'},body:JSON.stringify({text:t})});if(!r.ok)throw Error((await r.json()).error);const reader=r.body.getReader(),decoder=new TextDecoder();let buf='';while(true){const {done,value}=await reader.read();if(done)break;buf+=decoder.decode(value,{stream:true});let pos;while((pos=buf.indexOf('\n\n'))>=0){const line=buf.slice(0,pos);buf=buf.slice(pos+2);if(!line.startsWith('data: '))continue;const j=JSON.parse(line.slice(6));if(j.tool){$('trace').textContent=($('trace').textContent+' · '+j.tool).replace(/^ · /,'Tools · ');}if(j.error)b.textContent=j.error;if(j.done){b.textContent=j.reply;renderCart(j.cart);$('trace').textContent=j.calls.length?'Tools · '+j.calls.join(' → '):'';renderToolLog(j.tool_results||[]);}}$('messages').scrollTop=$('messages').scrollHeight;}}catch(e){b.textContent=e.message;}}
function profile(){const p=data.profile;modal(`<div class="kicker">YOUR SETTINGS</div><h2>Delivery profile</h2><form id="profile-form"><label class="form-field">City<select id="p-city">${data.cities.map(c=>`<option>${c}</option>`).join('')}</select></label><label class="form-field">Address<input id="p-address"></label><label class="form-field">Latitude (optional)<input id="p-lat" type="number" min="-90" max="90" step="any" placeholder="City center by default"></label><label class="form-field">Longitude (optional)<input id="p-lng" type="number" min="-180" max="180" step="any" placeholder="City center by default"></label><label class="form-field">Diet<select id="p-diet"><option value="veg">Vegetarian</option><option value="jain">Jain</option><option value="eggetarian">Eggetarian</option><option value="nonveg">Non-vegetarian</option></select></label><label class="form-field">Allergens to avoid (comma separated)<input id="p-allergens" placeholder="peanut, dairy, gluten"></label><label class="form-field">Default budget (₹)<input type="number" min="1" id="p-budget" required></label><button class="primary wide">Save profile</button></form>`);$('p-city').value=p.city;$('p-lat').value=p.lat??'';$('p-lng').value=p.lng??'';$('p-city').onchange=()=>{$('p-lat').value='';$('p-lng').value='';};$('p-address').value=p.address;$('p-diet').value=p.diet;$('p-allergens').value=p.allergens.join(', ');$('p-budget').value=p.budget;$('profile-form').onsubmit=async e=>{e.preventDefault();try{await api('/api/profile',{city:$('p-city').value,address:$('p-address').value,lat:$('p-lat').value,lng:$('p-lng').value,diet:$('p-diet').value,allergens:$('p-allergens').value.toLowerCase().split(',').map(x=>x.trim()).filter(Boolean),budget:Number($('p-budget').value)});close();await load();toast('Profile saved');}catch(e){toast(e.message);}};}
async function renderOrders(){const orders=await api('/api/orders');$('orders-list').innerHTML=orders.map(o=>`<div class="order-card"><div class="total"><span>Order ${o.id}</span><span class="status-pill">${o.status.replaceAll('_',' ')}</span></div><p>${o.items.map(d=>`${d.quantity} × ${d.name}`).join(', ')}</p><p class="muted">₹${o.total} · ${new Date(o.created).toLocaleString()}</p>${!['OUT_FOR_DELIVERY','DELIVERED','CANCELLED'].includes(o.status)?`<button class="outline more" data-cancel="${o.id}">Cancel order</button>`:''}</div>`).join('')||'<div class="panel"><p>No orders yet. Your placed orders will appear here.</p></div>';document.querySelectorAll('[data-cancel]').forEach(b=>b.onclick=async()=>{try{await action('cancel_order',{order_id:b.dataset.cancel});await renderOrders();toast('Order cancelled');}catch(e){toast(e.message);}});}
function showPage(p){page=p;document.body.classList.toggle('genie-mode',p==='genie');document.querySelectorAll('.nav-link').forEach(b=>b.classList.toggle('active',b.dataset.page===p));$('explore-page').hidden=p==='orders';$('orders-page').hidden=p!=='orders';if(p==='orders')renderOrders();if(p==='genie'){$('chat-panel').scrollIntoView({behavior:'smooth',block:'center'});$('chat-input').focus();}else window.scrollTo({top:0,behavior:'smooth'});}
document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>showPage(b.dataset.page));$('ask-genie').onclick=()=>showPage('genie');$('profile').onclick=profile;$('location').onclick=profile;$('close').onclick=close;$('search').oninput=()=>{limit=9;renderCards();};$('cuisine').onchange=()=>{limit=9;renderCards();};document.querySelectorAll('.chip').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;limit=9;document.querySelectorAll('.chip').forEach(x=>x.classList.toggle('selected',x===b));renderCards();});$('more').onclick=()=>{limit+=9;renderCards();};$('chat-form').onsubmit=e=>{e.preventDefault();chat($('chat-input').value);};document.querySelectorAll('[data-prompt]').forEach(b=>b.onclick=()=>chat(b.dataset.prompt));setInterval(()=>{if(page==='orders')renderOrders().catch(()=>{});},5000);load().catch(e=>toast(e.message));

