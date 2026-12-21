import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {openStore} from './storage.js';
import {createGenie} from './agent.js';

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
export function allowed(d,p){return (p.diet==='nonveg'||(p.diet==='eggetarian'&&d.veg_type!=='nonveg')||(p.diet==='veg'&&d.veg_type==='veg')||(p.diet==='jain'&&d.veg_type==='veg'&&d.jain_friendly)) && !(p.allergens||[]).some(a=>d.allergens.includes(a));}
export function createSession(profile={}){return {profile:{city:'Bengaluru',diet:'veg',allergens:[],budget:500,address:'Central Bengaluru',...profile},cart:[],orders:[],previews:new Map(),lastDish:null};}
export function search(s,f={}){return restaurants.filter(r=>r.city===s.profile.city&&(!f.cuisine||r.cuisine.toLowerCase().includes(f.cuisine.toLowerCase()))&&(!f.rating||r.rating>=f.rating)&&(!f.open_only||r.is_open)).map(r=>{const matches=dishes.filter(d=>d.restaurant_id===r.id&&allowed(d,s.profile)&&(!f.max_price||d.price<=f.max_price)&&(!f.veg||d.veg_type==='veg')&&(!f.max_eta||eta(d,r,s.profile)<=f.max_eta));return {...r,matching:matches.length,veg_matching:matches.filter(d=>d.veg_type==='veg').length,min_eta:matches.length?Math.min(...matches.map(d=>eta(d,r,s.profile))):null};}).filter(r=>r.matching>0);}
export function cart(s){const items=s.cart.map(x=>({...byDish.get(x.id),quantity:x.quantity,restaurant:byRestaurant.get(byDish.get(x.id).restaurant_id).name}));return {items,total:items.reduce((n,d)=>n+d.price*d.quantity,0)};}
export function add(s,id,quantity=1){const d=byDish.get(id);if(!d)throw Error('Dish not found');if(!Number.isInteger(quantity)||quantity<1||quantity>20)throw Error('Choose a quantity from 1 to 20');if(!byRestaurant.get(d.restaurant_id).is_open)throw Error('Restaurant is closed');if(!allowed(d,s.profile))throw Error('This dish conflicts with your dietary preferences');if(s.cart.length&&byDish.get(s.cart[0].id).restaurant_id!==d.restaurant_id)throw Error('Your cart contains food from another restaurant. Clear it first.');const x=s.cart.find(x=>x.id===id);if(x)x.quantity=Math.min(20,x.quantity+quantity);else s.cart.push({id,quantity});s.lastDish=id;s.previews.clear();return cart(s);}
export function preview(s){const c=cart(s);if(!c.items.length)throw Error('Your cart is empty');const id=randomUUID();s.previews.set(id,{expires:Date.now()+300000,signature:JSON.stringify(s.cart),high:c.total>2000});return {...c,confirmation_id:id,requires_extra_confirmation:c.total>2000};}
export function place(s,id,extra=false){const p=s.previews.get(id);if(!p||p.expires<Date.now()||p.signature!==JSON.stringify(s.cart))throw Error('A fresh cart preview is required');if(p.high&&!extra)throw Error('Confirm the total above ₹2,000 again');for(const x of s.cart){const d=byDish.get(x.id);if(!allowed(d,s.profile)||!byRestaurant.get(d.restaurant_id).is_open)throw Error('Cart is no longer available');}const o={id:randomUUID().slice(0,8).toUpperCase(),...cart(s),created:Date.now()};s.orders.unshift(o);s.cart=[];s.previews.clear();return status(o);}
export function status(o){if(o.cancelled)return {...o,status:'CANCELLED'};const stages=['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED'];return {...o,status:stages[Math.min(4,Math.floor((Date.now()-o.created)/15000))]};}
const session=createSession();
let store;
const send=(res,code,obj)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(obj));};
async function body(req){let s='';for await(const c of req)s+=c;return s?JSON.parse(s):{};}
function menu(id,s){const r=byRestaurant.get(id);if(!r)throw Error('Restaurant not found');return {restaurant:r,dishes:dishes.filter(d=>d.restaurant_id===id).map(d=>({...d,available:r.is_open&&allowed(d,s.profile),eta:eta(d,r,s.profile)}))};}
const toolDefs=[['search_restaurants','Search restaurants',{cuisine:'string',max_price:'number',rating:'number',max_eta:'number'}],['get_menu','Get a restaurant menu',{restaurant_id:'string'}],['add_to_cart','Add a dish',{dish_id:'string',quantity:'number'}],['view_cart','View the cart',{}],['preview_order','Preview the current cart',{}],['place_order','Place a previewed order',{confirmation_id:'string',extra_confirmation:'boolean'}],['track_order','Track an order',{order_id:'string'}],['cancel_order','Cancel an order',{order_id:'string'}]];
function runTool(n,a,s){switch(n){case 'search_restaurants':return search(s,a);case 'get_menu':return menu(a.restaurant_id,s);case 'add_to_cart':return add(s,a.dish_id,a.quantity??1);case 'view_cart':return cart(s);case 'preview_order':return preview(s);case 'place_order':return place(s,a.confirmation_id,a.extra_confirmation);case 'track_order':{const o=s.orders.find(o=>o.id===a.order_id);if(!o)throw Error('Order not found');return status(o);}case 'cancel_order':{const o=s.orders.find(o=>o.id===a.order_id);if(!o)throw Error('Order not found');if(['OUT_FOR_DELIVERY','DELIVERED'].includes(status(o).status))throw Error('Order can no longer be cancelled');o.cancelled=true;return status(o);}default:throw Error('Unknown tool');}}
export const genie=createGenie({dishes,restaurants,byDish,byRestaurant,allowed,eta,cart,runTool});
export const server=http.createServer(async(req,res)=>{try{const u=new URL(req.url,'http://localhost');const p=u.pathname;
 if(p==='/api/bootstrap')return send(res,200,{profile:session.profile,cities,restaurants:search(session),cart:cart(session),orders:session.orders.map(status)});
 if(p==='/api/menu')return send(res,200,menu(u.searchParams.get('id'),session));
 if(p==='/api/search')return send(res,200,search(session,Object.fromEntries(u.searchParams)));
 if(p==='/api/profile'&&req.method==='POST'){const b=await body(req);if(!cities.includes(b.city)||!['veg','jain','eggetarian','nonveg'].includes(b.diet))throw Error('Invalid profile');Object.assign(session.profile,{city:b.city,diet:b.diet,allergens:Array.isArray(b.allergens)?b.allergens:[],budget:Number(b.budget)||500,address:String(b.address||'')});session.cart=session.cart.filter(x=>allowed(byDish.get(x.id),session.profile)&&byRestaurant.get(byDish.get(x.id).restaurant_id).city===b.city);session.previews.clear();return send(res,200,{profile:session.profile,cart:cart(session)});}
 if(p==='/api/action'&&req.method==='POST'){const b=await body(req);return send(res,200,runTool(b.name,b.args||{},session));}
 if(p==='/api/cart/update'&&req.method==='POST'){const b=await body(req);const x=session.cart.find(x=>x.id===b.id);if(x){if(b.quantity<=0)session.cart=session.cart.filter(y=>y!==x);else x.quantity=Math.min(20,Math.floor(b.quantity));}session.previews.clear();session.pending=null;return send(res,200,cart(session));}
 if(p==='/api/chat'&&req.method==='POST'){const b=await body(req);const result=genie(session,String(b.text||''));res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'});for(const word of result.reply.match(/\S+\s*/g)||[]){res.write('data: '+JSON.stringify({word})+'\n\n');await new Promise(resolve=>setTimeout(resolve,12));}res.end('data: '+JSON.stringify({done:true,...result})+'\n\n');return;}
 if(p==='/api/orders')return send(res,200,session.orders.map(status));
 if(p==='/mcp'&&req.method==='POST'){const b=await body(req);let result;if(b.method==='initialize')result={protocolVersion:b.params?.protocolVersion||'2025-03-26',capabilities:{tools:{}},serverInfo:{name:'twiggy-local-demo',version:'1.0.0'}};else if(b.method==='tools/list')result={tools:toolDefs.map(([name,description,fields])=>({name,description,inputSchema:{type:'object',properties:Object.fromEntries(Object.entries(fields).map(([k,type])=>[k,{type}])),required:Object.keys(fields).filter(k=>['restaurant_id','dish_id','confirmation_id','order_id'].includes(k))}}))};else if(b.method==='tools/call'){try{const v=runTool(b.params.name,b.params.arguments||{},session);result={content:[{type:'text',text:JSON.stringify(v)}]};}catch(e){result={isError:true,content:[{type:'text',text:e.message}]};}}else if(b.id===undefined){res.writeHead(202);res.end();return;}else return send(res,200,{jsonrpc:'2.0',id:b.id,error:{code:-32601,message:'Method not found'}});return send(res,200,{jsonrpc:'2.0',id:b.id,result});}
 const file=p==='/'?'index.html':p.slice(1);if(file.includes('..'))return send(res,404,{error:'Not found'});const content=await readFile(path.join(root,'public',file));const ext=path.extname(file);res.writeHead(200,{'Content-Type':({'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml'})[ext]||'application/octet-stream'});res.end(content);
 }catch(e){if(!res.headersSent)send(res,e.code==='ENOENT'?404:400,{error:e.message});}
 finally{if(req.method==='POST'&&store)store.save(session);}});
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  store=openStore(process.env.TWIGGY_DATA_DIR||path.join(root,'runtime-data'));
  store.restore(session);
  server.listen(Number(process.env.PORT||3000),'127.0.0.1',()=>console.log('Twiggy Genie at http://127.0.0.1:'+(process.env.PORT||3000)));
}
