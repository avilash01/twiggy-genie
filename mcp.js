import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {z} from 'zod';

const dish=z.object({
  id:z.string(),restaurant_id:z.string(),name:z.string(),veg_type:z.enum(['veg','egg','nonveg']),
  jain_friendly:z.boolean(),spice_level:z.number(),allergens:z.array(z.string()),
  price:z.number(),prep_minutes:z.number(),rating:z.number()
}).passthrough();
const restaurant=z.object({
  id:z.string(),name:z.string(),city:z.string(),cuisine:z.string(),rating:z.number(),
  is_open:z.boolean(),lat:z.number(),lng:z.number()
}).passthrough();
const cart=z.object({items:z.array(dish.extend({quantity:z.number(),restaurant:z.string()})),
  subtotal:z.number().optional(),delivery_fee:z.number().optional(),tax:z.number().optional(),total:z.number()});
const order=cart.extend({id:z.string(),created:z.number(),status:z.string(),cancelled:z.boolean().optional()});
const definitions=[
  ['search_restaurants','Find restaurants in the current city.',{
    cuisine:z.string().optional(),max_price:z.number().optional(),rating:z.number().optional(),
    max_eta:z.number().optional(),veg:z.boolean().optional(),open_only:z.boolean().optional()
  },z.array(restaurant)],
  ['get_menu','Get dishes and availability for a restaurant.',{restaurant_id:z.string()},z.object({restaurant,dishes:z.array(dish)})],
  ['add_to_cart','Add a dish to the current cart.',{dish_id:z.string(),quantity:z.number().int().min(1).max(20).optional()},cart],
  ['view_cart','Show the current cart.',{},cart],
  ['update_cart_item','Set a cart item quantity. Use zero to remove it.',{dish_id:z.string(),quantity:z.number().int().min(0).max(20)},cart],
  ['preview_order','Preview the cart before placing an order.',{},cart.extend({confirmation_id:z.string(),requires_extra_confirmation:z.boolean()})],
  ['place_order','Place an order using a fresh preview.',{confirmation_id:z.string(),extra_confirmation:z.boolean().optional()},order],
  ['track_order','Get the current delivery status.',{order_id:z.string()},order],
  ['cancel_order','Cancel an eligible order.',{order_id:z.string()},order]
];

export function createMcpServer(runTool,session){
  const server=new McpServer({name:'twiggy-genie',version:'1.0.0'});
  for(const [name,description,inputSchema,resultSchema] of definitions){
    server.registerTool(name,{description,inputSchema:z.strictObject(inputSchema),outputSchema:{result:resultSchema}},args=>{
      const result=runTool(name,args,session);
      return {content:[{type:'text',text:JSON.stringify(result)}],structuredContent:{result}};
    });
  }
  return server;
}

export async function handleMcpRequest(req,res,runTool,session){
  const server=createMcpServer(runTool,session);
  const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
  res.on('close',()=>{void server.close();});
  await server.connect(transport);
  await transport.handleRequest(req,res);
}
