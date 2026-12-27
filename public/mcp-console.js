import {createMcpClient} from './mcp-client.js';

export function mountMcpConsole({getToken,openModal,refresh,getData}) {
  const button=document.getElementById('mcp-open');
  const el=id=>document.getElementById(id);
  let lastPreview='',lastOrder='',lastDish='',lastRestaurant='',accountToken='';
  button.onclick=async()=>{
    if(accountToken!==getToken()){
      accountToken=getToken();lastPreview=lastOrder=lastDish=lastRestaurant='';
    }
    openModal(`<div class="kicker">DEVELOPER TOOLS</div><h2>MCP console</h2>
      <p class="muted">Calls go directly to /mcp using your signed-in account.</p>
      <p id="mcp-state" role="status">Connecting…</p>
      <form id="mcp-form" hidden>
        <label class="form-field">Tool<select id="mcp-tool"></select></label>
        <p id="mcp-description" class="muted"></p>
        <label class="form-field">Arguments (JSON)<textarea id="mcp-args" rows="4" spellcheck="false"></textarea></label>
        <details><summary>Input schema</summary><pre id="mcp-schema"></pre></details>
        <button class="primary wide more" id="mcp-run">Run tool</button>
      </form><pre id="mcp-result" aria-live="polite"></pre>`);
    const state=el('mcp-state'),form=el('mcp-form');
    const client=createMcpClient('/mcp',getToken);
    try{
      const info=await client.connect(),{tools}=await client.listTools();
      if(!form.isConnected)return;
      state.textContent=`Connected to ${info.serverInfo.name} · ${tools.length} tools`;
      const select=el('mcp-tool');
      for(const tool of tools){const option=document.createElement('option');option.value=tool.name;option.textContent=tool.name;select.append(option);}
      const defaults=()=>({get_menu:{restaurant_id:lastRestaurant||getData()?.restaurants[0]?.id||''},
        add_to_cart:{dish_id:lastDish,quantity:1},update_cart_item:{dish_id:lastDish,quantity:1},place_order:{confirmation_id:lastPreview},
        track_order:{order_id:lastOrder},cancel_order:{order_id:lastOrder}}[select.value]||{});
      const describe=()=>{
        const tool=tools.find(t=>t.name===select.value);
        el('mcp-description').textContent=tool?.description||'';
        el('mcp-schema').textContent=JSON.stringify(tool?.inputSchema,null,2);
        el('mcp-args').value=JSON.stringify(defaults(),null,2);
      };
      select.onchange=describe;describe();form.hidden=false;
      form.onsubmit=async event=>{
        event.preventDefault();
        const name=select.value,resultBox=el('mcp-result'),run=el('mcp-run');
        try{
          const args=JSON.parse(el('mcp-args').value||'{}');
          if(!args||typeof args!=='object'||Array.isArray(args))throw Error('Arguments must be a JSON object.');
          if(['place_order','cancel_order'].includes(name)&&!window.confirm(`Run ${name} on your account? Orders are simulated.`))return;
          run.disabled=true;
          const result=await client.callTool(name,args);
          resultBox.textContent=JSON.stringify(result.structuredContent??result.content,null,2);
          const value=result.structuredContent?.result;
          if(name==='search_restaurants'&&Array.isArray(value))lastRestaurant=value[0]?.id||'';
          if(name==='get_menu')lastDish=value?.dishes?.find(d=>d.available)?.id||'';
          if(name==='preview_order')lastPreview=value?.confirmation_id||'';
          if(name==='place_order')lastOrder=value?.id||'';
          if(!result.isError&&['add_to_cart','update_cart_item','place_order','cancel_order'].includes(name))await refresh();
        }catch(error){resultBox.textContent=error.message;}
        finally{run.disabled=false;}
      };
    }catch(error){if(state.isConnected)state.textContent='Connection failed · '+error.message;}
  };
}
