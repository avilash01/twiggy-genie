const base = process.env.NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000";
export function getToken(){return typeof window==="undefined"?"":sessionStorage.getItem("twiggy-token")||"";}
export function setToken(token:string){if(token)sessionStorage.setItem("twiggy-token",token);else sessionStorage.removeItem("twiggy-token");}
export async function request<T>(path:string,body?:unknown):Promise<T>{
  const res=await fetch(base+path,{method:body===undefined?"GET":"POST",cache:"no-store",
    headers:{...(getToken()?{Authorization:"Bearer "+getToken()}:{}),...(body!==undefined?{"Content-Type":"application/json"}:{})},
    ...(body!==undefined?{body:JSON.stringify(body)}:{})});
  if(!res.ok){if(res.status===401&&!path.startsWith("/api/auth/")){setToken("");window.dispatchEvent(new Event("twiggy-expired"));}
    const e=await res.json().catch(()=>({detail:"Request failed"}));throw Error(typeof e.detail==="string"?e.detail:"Request failed");}
  return res.json();
}
export function action<T>(name:string,args:Record<string,unknown>={}){return request<T>("/api/action",{name,args});}
export async function streamChat(text:string,onEvent:(event:{word?:string;tool?:string;result?:unknown;done?:boolean;reply?:string;error?:string})=>void){
  const res=await fetch(base+"/api/chat",{method:"POST",headers:{Authorization:"Bearer "+getToken(),"Content-Type":"application/json"},body:JSON.stringify({text})});
  if(!res.ok){const e=await res.json().catch(()=>({detail:"Genie unavailable"}));throw Error(e.detail||"Genie unavailable");}
  const reader=res.body?.getReader();if(!reader)throw Error("Streaming unavailable");
  const decoder=new TextDecoder();let buffer="";
  while(true){const {value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});
    let i;while((i=buffer.indexOf("\n\n"))>=0){const frame=buffer.slice(0,i);buffer=buffer.slice(i+2);
      const line=frame.split("\n").find(x=>x.startsWith("data: "));if(line)onEvent(JSON.parse(line.slice(6)));}}
}
export async function streamOrderEvents(signal:AbortSignal,onOrder:(event:{id:string;status:string})=>void){
  const res=await fetch(base+"/api/events",{headers:{Authorization:"Bearer "+getToken()},signal});
  if(!res.ok)throw Error("Live order updates unavailable");
  const reader=res.body?.getReader();if(!reader)throw Error("Live order updates unavailable");
  const decoder=new TextDecoder();let buffer="";
  while(true){const {value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});
    let i;while((i=buffer.indexOf("\n\n"))>=0){const frame=buffer.slice(0,i);buffer=buffer.slice(i+2);
      const kind=frame.split("\n").find(x=>x.startsWith("event: "))?.slice(7);
      const line=frame.split("\n").find(x=>x.startsWith("data: "));
      if(kind==="order"&&line)onOrder(JSON.parse(line.slice(6)));}}
}
export async function mcpRpc(method:string,params?:unknown){
  const res=await fetch(base+"/mcp",{method:"POST",headers:{Authorization:"Bearer "+getToken(),"Content-Type":"application/json",
    Accept:"application/json, text/event-stream","MCP-Protocol-Version":"2025-03-26"},
    body:JSON.stringify({jsonrpc:"2.0",id:Date.now(),method,...(params?{params}:{})})});
  if(!res.ok)throw Error("MCP request failed ("+res.status+")");
  const text=await res.text();const data= text.startsWith("event:")||text.startsWith("data:")?JSON.parse(text.split("\n").find(x=>x.startsWith("data: "))!.slice(6)):JSON.parse(text);
  if(data.error)throw Error(data.error.message);return data.result;
}
