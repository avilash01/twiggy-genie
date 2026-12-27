export function createGenie({dishes,restaurants,byDish,byRestaurant,allowed,eta,cart,priceBreakdown}){
  const allergens={peanut:['peanut','peanuts'],dairy:['dairy','milk'],gluten:['gluten'],soy:['soy'],egg:['egg'],tree_nut:['tree nut','tree nuts','tree_nut'],shellfish:['shellfish','prawn','prawns']};
  const foods=['dosa','biryani','paneer','rice','chicken','soup','noodles','thali','samosa','pizza','burger','chaat','prawn'];
  return async function genie(s,input,mcpCall,plan){
    let t=input.toLowerCase().trim()
      .replace(/kam teekha|kam tikha/g,'less spicy')
      .replace(/do kar do|do karna/g,'make it two');
    const calls=[],tool_results=[];
    const call=async(name,args={})=>{calls.push(name);const result=await mcpCall(name,args);tool_results.push({name,result});return result;};
    const answer=reply=>({reply,calls,tool_results,cart:cart(s)});
    if(plan?.unknown_allergen)return answer('I cannot verify that allergen from the supplied menu data. Please clarify before ordering.');
    const requested=[];
    for(const match of t.replace(/tree nuts?/g,'tree_nut').matchAll(/\b(?:allergic to|allergy to|without|no)\s+([a-z_]+)(?:\s+(?:and|or)\s+([a-z_]+))?|\b([a-z_]+)-free\b/g)){
      for(const word of match.slice(1).filter(Boolean)){
        const key=Object.keys(allergens).find(k=>allergens[k].includes(word));
        if(!key)return answer('I cannot verify that restriction from the supplied allergen data. Please clarify before ordering.');
        requested.push(key);
      }
    }
    const confirming=/^(yes|confirm|place order)[.! ]*$/.test(t);
    if(!confirming){s.pending=null;s.suggestion=null;}
    if(s.clarification&&!/^(yes|confirm|preview|make it|swap)/.test(t)){
      t=s.clarification+' '+t;s.clarification=null;
    }
    for(const [key,terms] of Object.entries(allergens)){
      if(terms.some(term=>t.includes('no '+term)||t.includes('without '+term)||t.includes('allergic to '+term)||t.includes(term+' free')||t.includes(term+'-free'))&&!s.profile.allergens.includes(key))s.profile.allergens.push(key);
    }
    for(const allergen of [...requested,...(plan?.allergens||[])])if(!s.profile.allergens.includes(allergen))s.profile.allergens.push(allergen);
    if(/\bjain\b/.test(t))s.profile.diet='jain';
    else if(/\b(vegetarian|veg)\b/.test(t)&&s.profile.diet!=='jain')s.profile.diet='veg';
    if(plan?.diet){
      // Apply stricter dietary constraints only. Profile changes can relax them explicitly.
      const rank={jain:0,veg:1,eggetarian:2,nonveg:3};
      if(rank[plan.diet]<rank[s.profile.diet])s.profile.diet=plan.diet;
    }
    const unsafe=s.cart.filter(item=>!allowed(byDish.get(item.id),s.profile));
    if(unsafe.length){
      for(const item of unsafe)await call('update_cart_item',{dish_id:item.id,quantity:0});
      return answer('I removed cart items that conflict with your new dietary restrictions. Please review your cart before continuing.');
    }

    if(confirming){
      if(s.suggestion){
        const proposal=s.suggestion;s.suggestion=null;
        try{await call('add_to_cart',proposal);return answer('Added the alternative. Say “preview cart” to review before ordering.');}
        catch(e){return answer(e.message);}
      }
      if(!s.pending)return answer('Please preview your cart first.');
      if(s.pending.requires_extra_confirmation&&!s.highAsked){s.highAsked=true;return answer('Your total is above ₹2,000. Please confirm again to place the order.');}
      try{const order=await call('place_order',{confirmation_id:s.pending.confirmation_id,extra_confirmation:s.highAsked});s.pending=null;s.highAsked=false;return answer(`Order ${order.id} is placed! Follow its progress in Orders.`);}catch(e){s.pending=null;return answer(e.message);}
    }
    if(/make it (two|2|three|3)/.test(t)){
      const item=s.cart.find(x=>x.id===s.lastDish);
      if(!item)return answer('Which dish should I change?');
      await call('update_cart_item',{dish_id:item.id,quantity:/three|3/.test(t)?3:2});
      return answer('Updated the quantity. Say “preview cart” when you are ready.');
    }
    if(/\b(cart|checkout|preview)\b/.test(t)){
      try{const p=await call('preview_order');s.pending=p;s.highAsked=false;
        return answer('Cart preview\n'+p.items.map(d=>`${d.quantity} × ${d.name} · ₹${d.price*d.quantity}`).join('\n')+`\nTotal ₹${p.total}\nShall I place the order? Reply yes to confirm.`);
      }catch(e){return answer(e.message);}
    }
    if(/swap|less spicy/.test(t)){
      const named=foods.find(f=>t.includes(f));
      const item=(named?s.cart.find(x=>byDish.get(x.id).name.toLowerCase().includes(named)):s.cart.find(x=>x.id===s.lastDish));
      if(!item)return answer('Which dish would you like to swap?');
      const old=byDish.get(item.id),menu=await call('get_menu',{restaurant_id:old.restaurant_id});
      const next=menu.dishes.filter(d=>d.available&&d.id!==old.id&&d.spice_level<old.spice_level).sort((a,b)=>b.rating-a.rating)[0];
      if(!next)return answer('I could not find a less spicy option at this restaurant.');
      const quantity=item.quantity;await call('update_cart_item',{dish_id:item.id,quantity:0});
      try{await call('add_to_cart',{dish_id:next.id,quantity});}
      catch(error){await call('add_to_cart',{dish_id:item.id,quantity});return answer(error.message);}
      return answer(`Swapped ${old.name} for ${next.name}. Review your cart when ready.`);
    }
    if(/\busual\b|order again|repeat my last order/.test(t)){
      const named=restaurants.find(r=>t.includes(r.name.toLowerCase()));
      const previous=s.orders.find(o=>!o.cancelled&&(!named||o.items.some(d=>d.restaurant===named.name)));
      if(!previous)return answer('I don’t have a previous order from that restaurant yet. What would you like?');
      if(s.cart.length)return answer('Please clear your current cart before adding your usual.');
      if(previous.total>s.profile.budget)return answer(`Your usual costs ₹${previous.total}, above your default budget. Please update your budget or choose another meal.`);
      const available=previous.items.every(d=>allowed(d,s.profile)&&byRestaurant.get(d.restaurant_id)?.is_open);
      if(!available)return answer('Your usual no longer matches your preferences or availability. What would you like instead?');
      for(const dish of previous.items)await call('add_to_cart',{dish_id:dish.id,quantity:dish.quantity});
      s.pending=null;
      return answer('I added your usual to the cart. Say “preview cart” to review.');
    }
    if(/^(something nice|anything|surprise me)[.! ]*$/.test(t)){
      s.clarification=t;return answer('What cuisine would you like?');
    }

    const quantity=Math.min(20,Number(t.match(/order\s+(\d+)/)?.[1]||(/for two/.test(t)?2:1)));
    const max=Math.min(Number(t.match(/(?:under|below|budget|₹)\s*₹?\s*(\d+)/)?.[1]||s.profile.budget),plan?.max_total??Infinity);
    const limit=Math.min(Number(t.match(/(\d+)\s*(?:min|minute)/)?.[1]||999),plan?.max_minutes??Infinity);
    const spicy=/spicy|hot/.test(t)||!!plan?.spicy,dessert=/dessert|sweet/.test(t);
    const sweetDish=d=>/gulab jamun|brownie|kheer|halwa|kulfi|jalebi|rasgulla|ice cream|ladoo|payasam/i.test(d.name);
    const terms=foods.filter(f=>t.includes(f));
    const cuisine=[...new Set(restaurants.map(r=>r.cuisine))]
      .find(c=>!foods.includes(c.toLowerCase())&&t.includes(c.toLowerCase()));
    const named=restaurants.find(r=>t.includes(r.name.toLowerCase()));
    const places=await call('search_restaurants',{...(cuisine?{cuisine}:{}),max_eta:limit});
    const ids=new Set(places.filter(r=>r.is_open&&(!named||r.id===named.id)).map(r=>r.id));
    const inventory=[];
    for(const id of ids){const menu=await call('get_menu',{restaurant_id:id});inventory.push(...menu.dishes.filter(d=>d.available));}
    const fits=d=>priceBreakdown([...cart(s).items,{...d,quantity}]).total<=max;
    const candidates=inventory.filter(d=>{
      const r=byRestaurant.get(d.restaurant_id);
      return ids.has(r.id)&&allowed(d,s.profile)&&fits(d)&&eta(d,r,s.profile)<=limit&&(!spicy||d.spice_level>=4)&&terms.every(term=>d.name.toLowerCase().includes(term))&&(!dessert||sweetDish(d));
    }).sort((a,b)=>b.rating-a.rating||a.price-b.price);
    if(!candidates.length){
      let alternative=terms.length?inventory.filter(d=>{
        const r=byRestaurant.get(d.restaurant_id);
        return ids.has(r.id)&&allowed(d,s.profile)&&fits(d)&&eta(d,r,s.profile)<=limit
          &&(!s.cart.length||byDish.get(s.cart[0].id).restaurant_id===d.restaurant_id)
          &&terms.some(term=>d.name.toLowerCase().includes(term));
      }).sort((a,b)=>{
        const matches=d=>terms.filter(term=>d.name.toLowerCase().includes(term)).length;
        return matches(b)-matches(a)||b.rating-a.rating;
      })[0]:null;
      if(!alternative&&dessert){
        alternative=inventory.filter(d=>{
          const r=byRestaurant.get(d.restaurant_id);
          return r.city===s.profile.city&&r.is_open&&allowed(d,s.profile)&&fits(d)&&sweetDish(d)
            &&(!cuisine||r.cuisine===cuisine)&&(!named||r.id===named.id)&&eta(d,r,s.profile)<=limit
            &&(!s.cart.length||byDish.get(s.cart[0].id).restaurant_id===d.restaurant_id);
        }).sort((a,b)=>a.price-b.price||b.rating-a.rating)[0];
      }
      if(!alternative&&!dessert){
        alternative=inventory.filter(d=>ids.has(d.restaurant_id)&&allowed(d,s.profile)
          &&fits(d)&&eta(d,byRestaurant.get(d.restaurant_id),s.profile)<=limit
          &&(!spicy||d.spice_level>=4)&&(!s.cart.length||byDish.get(s.cart[0].id).restaurant_id===d.restaurant_id))
          .sort((a,b)=>b.rating-a.rating||a.price-b.price)[0];
      }
      if(alternative){
        s.suggestion={dish_id:alternative.id,quantity};
        return answer(`That exact dish is unavailable within your constraints in ${s.profile.city}. Would you like ${quantity} × ${alternative.name} instead? Food ₹${alternative.price*quantity}, estimated cart total ₹${priceBreakdown([...cart(s).items,{...alternative,quantity}]).total}.`);
      }
      return answer(`I couldn’t find a matching dish in ${s.profile.city} within those constraints. Would you like to change the dish or budget?`);
    }
    const dish=candidates[0];
    if(s.cart.length&&byDish.get(s.cart[0].id).restaurant_id!==dish.restaurant_id)return answer('Your cart has another restaurant. Clear it before adding a new meal.');
    await call('add_to_cart',{dish_id:dish.id,quantity});s.pending=null;
    return answer(`Added ${quantity} × ${dish.name} for ₹${dish.price*quantity} from ${byRestaurant.get(dish.restaurant_id).name}. Say “preview cart” to review.`);
  };
}
