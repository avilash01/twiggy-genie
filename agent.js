export function createGenie({dishes,restaurants,byDish,byRestaurant,allowed,eta,cart,runTool}){
  const allergens={peanut:['peanut','peanuts'],dairy:['dairy','milk'],gluten:['gluten'],soy:['soy'],egg:['egg'],tree_nut:['tree nut','tree nuts','tree_nut'],shellfish:['shellfish','prawn','prawns']};
  const foods=['dosa','biryani','paneer','rice','chicken','soup','noodles','thali','samosa','pizza','burger','chaat','prawn'];
  return function genie(s,input){
    let t=input.toLowerCase().trim();
    const calls=[];
    const call=(name,args={})=>{calls.push(name);return runTool(name,args,s);};
    const answer=reply=>({reply,calls,cart:cart(s)});
    if(s.clarification&&!/^(yes|confirm|preview|make it|swap)/.test(t)){
      t=s.clarification+' '+t;s.clarification=null;
    }
    for(const [key,terms] of Object.entries(allergens)){
      if(terms.some(term=>t.includes('no '+term)||t.includes('without '+term)||t.includes('allergic to '+term)||t.includes(term+' free')||t.includes(term+'-free'))&&!s.profile.allergens.includes(key))s.profile.allergens.push(key);
    }
    if(/\bjain\b/.test(t))s.profile.diet='jain';
    else if(/\b(vegetarian|veg)\b/.test(t)&&s.profile.diet!=='jain')s.profile.diet='veg';

    if(/^(yes|confirm|place order)\b/.test(t)){
      if(!s.pending)return answer('Please preview your cart first.');
      if(s.pending.requires_extra_confirmation&&!s.highAsked){s.highAsked=true;return answer('Your total is above ₹2,000. Please confirm again to place the order.');}
      try{const order=call('place_order',{confirmation_id:s.pending.confirmation_id,extra_confirmation:s.highAsked});s.pending=null;s.highAsked=false;return answer(`Order ${order.id} is placed! Follow its progress in Orders.`);}catch(e){s.pending=null;return answer(e.message);}
    }
    if(/make it (two|2|three|3)/.test(t)){
      const item=s.cart.find(x=>x.id===s.lastDish);
      if(!item)return answer('Which dish should I change?');
      item.quantity=/three|3/.test(t)?3:2;s.previews.clear();s.pending=null;call('view_cart');
      return answer('Updated the quantity. Say “preview cart” when you are ready.');
    }
    if(/\b(cart|checkout|preview)\b/.test(t)){
      try{const p=call('preview_order');s.pending=p;s.highAsked=false;
        return answer('Cart preview\n'+p.items.map(d=>`${d.quantity} × ${d.name} · ₹${d.price*d.quantity}`).join('\n')+`\nTotal ₹${p.total}\nShall I place the order? Reply yes to confirm.`);
      }catch(e){return answer(e.message);}
    }
    if(/swap|less spicy/.test(t)){
      const named=foods.find(f=>t.includes(f));
      const item=(named?s.cart.find(x=>byDish.get(x.id).name.toLowerCase().includes(named)):s.cart.find(x=>x.id===s.lastDish));
      if(!item)return answer('Which dish would you like to swap?');
      const old=byDish.get(item.id),menu=call('get_menu',{restaurant_id:old.restaurant_id});
      const next=menu.dishes.filter(d=>d.available&&d.id!==old.id&&d.spice_level<old.spice_level).sort((a,b)=>b.rating-a.rating)[0];
      if(!next)return answer('I could not find a less spicy option at this restaurant.');
      const quantity=item.quantity;s.cart=s.cart.filter(x=>x!==item);call('add_to_cart',{dish_id:next.id,quantity});s.pending=null;
      return answer(`Swapped ${old.name} for ${next.name}. Review your cart when ready.`);
    }
    if(/^(something nice|anything|surprise me)[.! ]*$/.test(t)){
      s.clarification=t;return answer('What cuisine would you like?');
    }

    const quantity=Math.min(20,Number(t.match(/order\s+(\d+)/)?.[1]||(/for two/.test(t)?2:1)));
    const max=Number(t.match(/(?:under|below|budget|₹)\s*₹?\s*(\d+)/)?.[1]||s.profile.budget*quantity);
    const limit=Number(t.match(/(\d+)\s*(?:min|minute)/)?.[1]||999);
    const spicy=/spicy|hot/.test(t),dessert=/dessert|sweet/.test(t);
    const terms=foods.filter(f=>t.includes(f));
    const cuisine=[...new Set(restaurants.map(r=>r.cuisine))].find(c=>t.includes(c.toLowerCase()));
    const named=restaurants.find(r=>t.includes(r.name.toLowerCase()));
    const places=call('search_restaurants',{...(cuisine?{cuisine}:{}),max_price:Math.floor(max/quantity),max_eta:limit});
    const ids=new Set(places.filter(r=>r.is_open&&(!named||r.id===named.id)).map(r=>r.id));
    const candidates=dishes.filter(d=>{
      const r=byRestaurant.get(d.restaurant_id);
      return ids.has(r.id)&&allowed(d,s.profile)&&d.price*quantity<=max&&eta(d,r,s.profile)<=limit&&(!spicy||d.spice_level>=4)&&terms.every(term=>d.name.toLowerCase().includes(term))&&(!dessert||/gulab jamun|brownie|kheer|halwa|kulfi|jalebi|rasgulla|ice cream|ladoo|payasam/i.test(d.name));
    }).sort((a,b)=>b.rating-a.rating||a.price-b.price);
    if(!candidates.length)return answer('I couldn’t find a matching dish. Could you broaden the request?');
    const dish=candidates[0];
    if(s.cart.length&&byDish.get(s.cart[0].id).restaurant_id!==dish.restaurant_id)return answer('Your cart has another restaurant. Clear it before adding a new meal.');
    call('get_menu',{restaurant_id:dish.restaurant_id});call('add_to_cart',{dish_id:dish.id,quantity});s.pending=null;
    return answer(`Added ${quantity} × ${dish.name} for ₹${dish.price*quantity} from ${byRestaurant.get(dish.restaurant_id).name}. Say “preview cart” to review.`);
  };
}
