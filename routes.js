import http from 'node:http';
import path from 'node:path';
import {readFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {createAuth,AuthError} from './auth.js';
import {handleMcpRequest} from './mcp.js';

const send=(res,code,obj)=>{
  res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});
  res.end(JSON.stringify(obj));
};
async function body(req){
  let text='';
  for await(const chunk of req){
    text+=chunk;
    if(Buffer.byteLength(text)>16384)throw Error('Request body too large');
  }
  return text?JSON.parse(text):{};
}

export function createApplication({store,root,createSession,cities,search,cart,menu,runTool,genie,status,allowed,byDish,byRestaurant,coordinatePair,evalEnabled=false}){
  const auth=createAuth(store,()=>createSession().profile);
  const sessions=new Map();
  const attempts=new Map();
  const sessionFor=id=>{
    if(!sessions.has(id))sessions.set(id,store.loadUser(id));
    return sessions.get(id);
  };
  const authenticate=req=>{
    const {userId}=auth.authenticate(req.headers.authorization);
    return {userId,session:sessionFor(userId)};
  };
  const limitAuth=req=>{
    const key=req.socket.remoteAddress||'local',now=Date.now();
    const record=attempts.get(key)||{start:now,count:0};
    if(now-record.start>60000){record.start=now;record.count=0;}
    record.count++;attempts.set(key,record);
    if(record.count>30)throw Object.assign(Error('Too many attempts. Try again later.'),{status:429});
  };
  return http.createServer(async(req,res)=>{
    let userId,session;
    try{
      const url=new URL(req.url,'http://localhost'),p=url.pathname,method=req.method;
      // Reject DNS-rebinding requests to the local-only listener.
      if(!/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(req.headers.host||''))
        return send(res,403,{error:'Host not allowed'});
      // Browser requests from another origin must never use this loopback service.
      if(req.headers.origin){
        let origin;try{origin=new URL(req.headers.origin);}catch{return send(res,403,{error:'Invalid origin'});}
        if(origin.host!==req.headers.host)return send(res,403,{error:'Origin not allowed'});
      }
      if(p==='/api/auth/register'&&method==='POST'){
        limitAuth(req);const b=await body(req);
        return send(res,201,await auth.register(b.email,b.password));
      }
      if(p==='/api/auth/login'&&method==='POST'){
        limitAuth(req);const b=await body(req);
        return send(res,200,await auth.login(b.email,b.password));
      }
      if(p==='/api/eval/token'&&method==='POST'&&evalEnabled){
        limitAuth(req);const b=await body(req);
        if(!cities.includes(b.city)||!['veg','jain','eggetarian','nonveg'].includes(b.diet)||
          !Array.isArray(b.allergens)||b.allergens.some(a=>typeof a!=='string'||!['peanut','tree_nut','dairy','gluten','soy','egg','shellfish'].includes(a))||
          !Number.isFinite(b.budget)||b.budget<=0)throw Error('Invalid evaluation profile');
        const result=await auth.register(randomBytes(18).toString('hex')+'@eval.invalid',randomBytes(32).toString('base64url'));
        const {userId:id}=auth.authenticate('Bearer '+result.token);
        const s=sessionFor(id);Object.assign(s.profile,{city:b.city,diet:b.diet,allergens:b.allergens,budget:b.budget,address:'Evaluation address'});
        store.saveUser(id,s);
        return send(res,201,{token:result.token});
      }
      if(p==='/mcp'||p.startsWith('/api/')){
        ({userId,session}=authenticate(req));
        if(p==='/mcp'){
          const scopedTool=(name,args,s)=>{
            const result=runTool(name,args,s);store.saveUser(userId,s);return result;
          };
          return await handleMcpRequest(req,res,scopedTool,session);
        }
        if(p==='/api/auth/logout'&&method==='POST'){auth.logout(req.headers.authorization);return send(res,200,{ok:true});}
        if(p==='/api/bootstrap'&&method==='GET')return send(res,200,{profile:session.profile,cities,restaurants:search(session),cart:cart(session),orders:session.orders.map(status),agent_mode:process.env.TWIGGY_LLM_MODEL?'langchain':'local'});
        if(p==='/api/menu'&&method==='GET')return send(res,200,menu(url.searchParams.get('id'),session));
        if(p==='/api/search'&&method==='GET')return send(res,200,search(session,Object.fromEntries(url.searchParams)));
        if(p==='/api/profile'&&method==='POST'){
          const b=await body(req);
          if(!cities.includes(b.city)||!['veg','jain','eggetarian','nonveg'].includes(b.diet)||
            !Array.isArray(b.allergens)||b.allergens.some(a=>typeof a!=='string'||!['peanut','tree_nut','dairy','gluten','soy','egg','shellfish'].includes(a))||
            !Number.isFinite(Number(b.budget))||Number(b.budget)<=0)throw Error('Invalid profile');
          Object.assign(session.profile,{city:b.city,diet:b.diet,allergens:b.allergens,budget:Number(b.budget),
            address:String(b.address||'').slice(0,500),...coordinatePair(b.lat,b.lng)});
          session.cart=session.cart.filter(x=>allowed(byDish.get(x.id),session.profile)&&byRestaurant.get(byDish.get(x.id).restaurant_id).city===b.city);
          session.previews.clear();session.pending=null;store.saveUser(userId,session);
          return send(res,200,{profile:session.profile,cart:cart(session)});
        }
        if(p==='/api/action'&&method==='POST'){
          const b=await body(req),result=runTool(b.name,b.args||{},session);
          store.saveUser(userId,session);return send(res,200,result);
        }
        if(p==='/api/cart/update'&&method==='POST'){
          const b=await body(req);
          if(!Number.isInteger(b.quantity)||b.quantity<0||b.quantity>20)throw Error('Invalid quantity');
          const x=session.cart.find(x=>x.id===b.id);
          if(x){if(b.quantity===0)session.cart=session.cart.filter(y=>y!==x);else x.quantity=b.quantity;}
          session.previews.clear();session.pending=null;store.saveUser(userId,session);
          return send(res,200,cart(session));
        }
        if(p==='/api/chat'&&method==='POST'){
          const b=await body(req),text=String(b.text||'').slice(0,2000);
          if(!text.trim())throw Error('Enter a message.');
          res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache'});
          try{
            const result=await genie(session,text,name=>res.write('data: '+JSON.stringify({tool:name})+'\n\n'));
            store.saveUser(userId,session);store.appendChat(userId,text,result.reply);
            res.end('data: '+JSON.stringify({done:true,...result})+'\n\n');
          }catch{
            res.end('data: '+JSON.stringify({error:'Genie could not complete the request. Please review your cart.'})+'\n\n');
          }
          return;
        }
        if(p==='/api/chat/history'&&method==='GET')return send(res,200,store.chatHistory(userId));
        if(p==='/api/orders'&&method==='GET')return send(res,200,session.orders.map(status));
        if(p==='/api/events'&&method==='GET'){
          res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});
          const seen=new Map();
          const publish=()=>{
            // Recheck expiry and revocation for long-lived streams.
            try{auth.authenticate(req.headers.authorization);}catch{res.end();return;}
            for(const order of session.orders){
              const current=status(order);
              if(seen.get(order.id)!==current.status){
                seen.set(order.id,current.status);
                res.write('event: order\ndata: '+JSON.stringify({id:order.id,status:current.status})+'\n\n');
              }
            }
          };
          publish();const timer=setInterval(publish,3000);
          res.on('close',()=>clearInterval(timer));return;
        }
        return send(res,404,{error:'Not found'});
      }
      if(method!=='GET'&&method!=='HEAD')return send(res,405,{error:'Method not allowed'});
      const file=p==='/'?'index.html':p.slice(1);
      if(file.includes('..')||file.includes('\\')||path.isAbsolute(file))return send(res,404,{error:'Not found'});
      const content=await readFile(path.join(root,'public',file));
      res.writeHead(200,{'Content-Type':({'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml'})[path.extname(file)]||'application/octet-stream',
        'X-Content-Type-Options':'nosniff'});
      res.end(method==='HEAD'?undefined:content);
    }catch(error){
      if(!res.headersSent)send(res,error instanceof AuthError?401:error.status|| (error.code==='ENOENT'?404:400),
        {error:error instanceof AuthError?error.message:error.code==='ENOENT'?'Not found':error.message});
      else res.end();
    }
  });
}
