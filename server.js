import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {openStore} from './storage.js';
import {createGenie} from './agent.js';
import {createApplication} from './routes.js';
import {withMcpTools} from './mcp-bridge.js';
import {createPlanner} from './llm.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const readJSON = async name => JSON.parse(await readFile(path.join(root,'data/twiggy_genie_v1',name+'.json'),'utf8'));
export const restaurants = await readJSON('restaurants');
export const dishes = await readJSON('dishes');
export const cities = [...new Set(restaurants.map(r=>r.city))].sort();
const byRestaurant = new Map(restaurants.map(r=>[r.id,r]));
const byDish = new Map(dishes.map(d=>[d.id,d]));
const centers = {Bengaluru:[12.9716,77.5946],Mumbai:[19.076,72.8777],Delhi:[28.6139,77.209],Hyderabad:[17.385,78.4867],Chennai:[13.0827,80.2707],Pune:[18.5204,73.8567]};
export function distance(r,lat,lng){const rad=x=>x*Math.PI/180; const a=Math.sin(rad(lat-r.lat)/2)**2+Math.cos(rad(r.lat))*Math.cos(rad(lat))*Math.sin(rad(lng-r.lng)/2)**2;return 6371*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));}
export function eta(d,r,p){const [lat,lng]=centers[p.city]||centers.Bengaluru;return d.prep_minutes+Math.ceil(distance(r,p.lat??lat,p.lng??lng)*3+5);}
export function coordinatePair(lat,lng){
  const empty=v=>v===null||v===undefined||v==='';
  if(empty(lat)&&empty(lng))return {lat:null,lng:null};
  if(empty(lat)||empty(lng))throw Error('Enter both latitude and longitude, or leave both blank.');
  const a=Number(lat),b=Number(lng);
  if(!Number.isFinite(a)||!Number.isFinite(b)||a < -90||a > 90||b < -180||b > 180)
    throw Error('Latitude or longitude is outside its valid range.');
  return {lat:a,lng:b};
}
const knownAllergens=new Set(['peanut','tree_nut','dairy','gluten','soy','egg','shellfish']);
export function allowed(d,p){
  if(!d||!['veg','egg','nonveg'].includes(d.veg_type))return false;
  const avoid=p.allergens||[];
  if(avoid.length&&(!Array.isArray(d.allergens)||d.allergens.some(a=>!knownAllergens.has(a))))return false;
  return (p.diet==='nonveg'||(p.diet==='eggetarian'&&d.veg_type!=='nonveg')||(p.diet==='veg'&&d.veg_type==='veg')||(p.diet==='jain'&&d.veg_type==='veg'&&d.jain_friendly===true)) && !avoid.some(a=>d.allergens?.includes(a));
}
export function createSession(profile={}){return {profile:{city:'Bengaluru',diet:'veg',allergens:[],budget:500,address:'Central Bengaluru',...profile},cart:[],orders:[],previews:new Map(),lastDish:null};}
export function search(s,f={}){return restaurants.filter(r=>r.city===s.profile.city&&(!f.cuisine||r.cuisine.toLowerCase().includes(f.cuisine.toLowerCase()))&&(!f.rating||r.rating>=f.rating)&&(!f.open_only||r.is_open)).map(r=>{const matches=dishes.filter(d=>d.restaurant_id===r.id&&allowed(d,s.profile)&&(!f.max_price||d.price<=f.max_price)&&(!f.veg||d.veg_type==='veg')&&(!f.max_eta||eta(d,r,s.profile)<=f.max_eta));return {...r,matching:matches.length,veg_matching:matches.filter(d=>d.veg_type==='veg').length,min_eta:matches.length?Math.min(...matches.map(d=>eta(d,r,s.profile))):null};}).filter(r=>r.matching>0);}
export function add(s,id,quantity=1){const d=byDish.get(id);if(!d)throw Error('Dish not found');if(!Number.isInteger(quantity)||quantity<1||quantity>20)throw Error('Choose a quantity from 1 to 20');if(!byRestaurant.get(d.restaurant_id).is_open)throw Error('Restaurant is closed');if(byRestaurant.get(d.restaurant_id).city!==s.profile.city)throw Error('Restaurant is outside your delivery city');if(!allowed(d,s.profile))throw Error('This dish conflicts with your dietary preferences');if(s.cart.length&&byDish.get(s.cart[0].id).restaurant_id!==d.restaurant_id)throw Error('Your cart contains food from another restaurant. Clear it first.');const x=s.cart.find(x=>x.id===id);if(x)x.quantity=Math.min(20,x.quantity+quantity);else s.cart.push({id,quantity});s.lastDish=id;s.previews.clear();return cart(s);}
const roundMoney=n=>Math.round((n+Number.EPSILON)*100)/100;
// Simulated delivery and tax policy. All prices originate in the supplied dataset.
export function priceBreakdown(items){
  const subtotal=roundMoney(items.reduce((n,d)=>n+d.price*d.quantity,0));
  const delivery_fee=items.length?29:0,tax=roundMoney(subtotal*0.05);
  return {subtotal,delivery_fee,tax,total:roundMoney(subtotal+delivery_fee+tax)};
}
export function cart(s){
  const items=s.cart.map(x=>({...byDish.get(x.id),quantity:x.quantity,restaurant:byRestaurant.get(byDish.get(x.id).restaurant_id).name}));
  return {items,...priceBreakdown(items)};
}
export function updateCart(s,id,quantity){
  if(!Number.isInteger(quantity)||quantity<0||quantity>20)throw Error('Invalid quantity');
  const item=s.cart.find(x=>x.id===id);if(!item)throw Error('Cart item not found');
  if(quantity===0)s.cart=s.cart.filter(x=>x!==item);else item.quantity=quantity;
  s.previews.clear();s.pending=null;return cart(s);
}
export function preview(s){const c=cart(s);if(!c.items.length)throw Error('Your cart is empty');const id=randomUUID();s.previews.set(id,{expires:Date.now()+300000,signature:JSON.stringify(c),high:c.total>2000});return {...c,confirmation_id:id,requires_extra_confirmation:c.total>2000};}
export function place(s,id,extra=false){
  const p=s.previews.get(id);if(!p||p.expires<Date.now()||p.signature!==JSON.stringify(cart(s)))throw Error('A fresh cart preview is required');
  if(p.high&&!extra)throw Error('Confirm the total above ₹2,000 again');
  for(const x of s.cart){const d=byDish.get(x.id),r=byRestaurant.get(d?.restaurant_id);
    if(!Number.isInteger(x.quantity)||x.quantity<1||x.quantity>20||!allowed(d,s.profile)||!r?.is_open||r.city!==s.profile.city)throw Error('Cart is no longer available');}
  const o={id:randomUUID(),...cart(s),created:Date.now()};s.orders.unshift(o);s.cart=[];s.previews.clear();return status(o);
}
export function status(o){if(o.cancelled)return {...o,status:'CANCELLED'};const stages=['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED'];return {...o,status:stages[Math.min(4,Math.floor((Date.now()-o.created)/15000))]};}
function menu(id,s){const r=byRestaurant.get(id);if(!r)throw Error('Restaurant not found');return {restaurant:r,dishes:dishes.filter(d=>d.restaurant_id===id).map(d=>({...d,available:r.is_open&&allowed(d,s.profile),eta:eta(d,r,s.profile)}))};}
function runTool(n,a,s){switch(n){case 'search_restaurants':return search(s,a);case 'get_menu':return menu(a.restaurant_id,s);case 'add_to_cart':return add(s,a.dish_id,a.quantity??1);case 'view_cart':return cart(s);case 'update_cart_item':return updateCart(s,a.dish_id,a.quantity);case 'preview_order':return preview(s);case 'place_order':return place(s,a.confirmation_id,a.extra_confirmation);case 'track_order':{const o=s.orders.find(o=>o.id===a.order_id);if(!o)throw Error('Order not found');return status(o);}case 'cancel_order':{const o=s.orders.find(o=>o.id===a.order_id);if(!o)throw Error('Order not found');if(['OUT_FOR_DELIVERY','DELIVERED'].includes(status(o).status))throw Error('Order can no longer be cancelled');o.cancelled=true;return status(o);}default:throw Error('Unknown tool');}}
const conversation=createGenie({dishes,restaurants,byDish,byRestaurant,allowed,eta,cart,priceBreakdown});
const planner=createPlanner();
export async function genie(session,input,onTool=()=>{}){
  let plan;
  // Confirmation commands are always handled locally and never delegated to a model.
  if(planner&&!/^(yes|confirm|place order|preview|checkout|make it|swap)\b/i.test(input.trim())){
    try{plan=await planner(input);}
    catch{return {reply:'The language service is unavailable. No cart changes were made. Please try again.',calls:[],cart:cart(session)};}
  }
  return withMcpTools(runTool,session,call=>conversation(session,input,async(name,args)=>{
    const result=await call(name,args);onTool(name);return result;
  },plan));
}

export function makeServer(store,options={}){
  return createApplication({store,root,createSession,cities,search,cart,menu,runTool,genie,status,
    allowed,byDish,byRestaurant,coordinatePair,...options});
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const store=openStore(process.env.TWIGGY_DATA_DIR||path.join(root,'runtime-data'));
  const server=makeServer(store,{evalEnabled:process.env.TWIGGY_ENABLE_EVAL==='1'});
  server.listen(Number(process.env.PORT||3000),'127.0.0.1',()=>console.log('Twiggy Genie at http://127.0.0.1:'+(process.env.PORT||3000)));
  const shutdown=()=>server.close(()=>{store.close();process.exit(0);});
  process.on('SIGTERM',shutdown);process.on('SIGINT',shutdown);
}
