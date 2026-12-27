// Minimal JSON-RPC client for the stateless Streamable HTTP endpoint.
export function createMcpClient(endpoint, getToken) {
  let nextId=0, version='2025-03-26';
  async function request(method,params,notification=false) {
    const id=notification?undefined:++nextId;
    const response=await fetch(endpoint,{
      method:'POST',headers:{'Content-Type':'application/json',
        Accept:'application/json, text/event-stream',Authorization:'Bearer '+getToken(),
        'MCP-Protocol-Version':version},
      body:JSON.stringify({jsonrpc:'2.0',...(notification?{}:{id}),method,...(params?{params}:{})})
    });
    if(!response.ok)throw Error('MCP request failed ('+response.status+')');
    if(notification)return;
    const message=await response.json();
    if(message.error)throw Error(message.error.message||'MCP error');
    if(message.id!==id)throw Error('Unexpected MCP response');
    return message.result;
  }
  return {
    async connect(){
      const result=await request('initialize',{protocolVersion:version,capabilities:{},
        clientInfo:{name:'twiggy-web-console',version:'1.0.0'}});
      version=result.protocolVersion;
      await request('notifications/initialized',undefined,true);
      return result;
    },
    listTools:()=>request('tools/list'),
    callTool:(name,args)=>request('tools/call',{name,arguments:args})
  };
}
