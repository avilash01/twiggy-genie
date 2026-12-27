import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {createMcpServer} from './mcp.js';

// The same tool definitions and validation are used by HTTP and Genie.
export async function withMcpTools(runTool,session,work){
  const server=createMcpServer(runTool,session);
  const client=new Client({name:'twiggy-genie-agent',version:'1.0.0'});
  const [clientTransport,serverTransport]=InMemoryTransport.createLinkedPair();
  try{
    await server.connect(serverTransport);await client.connect(clientTransport);
    return await work(async(name,args={})=>{
      const result=await client.callTool({name,arguments:args});
      if(result.isError)throw Error(result.content?.find(c=>c.type==='text')?.text||'MCP tool failed');
      return result.structuredContent.result;
    });
  }finally{await client.close().catch(()=>{});await server.close().catch(()=>{});}
}
