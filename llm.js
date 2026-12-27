import {z} from 'zod';

const planSchema=z.object({
  diet:z.enum(['veg','jain','eggetarian','nonveg']).nullable(),
  allergens:z.array(z.enum(['peanut','tree_nut','dairy','gluten','soy','egg','shellfish'])),
  unknown_allergen:z.boolean(),
  max_total:z.number().positive().nullable(),
  max_minutes:z.number().positive().nullable(),
  spicy:z.boolean()
});

// Provider access is opt-in. Only the user's request is sent to the model.
export function createPlanner(env=process.env){
  if(!env.TWIGGY_LLM_MODEL)return null;
  if(!env.OPENAI_API_KEY)throw Error('OPENAI_API_KEY is required when TWIGGY_LLM_MODEL is set.');
  let model;
  return async text=>{
    if(!model){
      const {ChatOpenAI}=await import('@langchain/openai');
      model=new ChatOpenAI({model:env.TWIGGY_LLM_MODEL,apiKey:env.OPENAI_API_KEY,temperature:0,
        ...(env.OPENAI_BASE_URL?{configuration:{baseURL:env.OPENAI_BASE_URL}}:{})})
        .withStructuredOutput(planSchema,{name:'food_request',method:'functionCalling'});
    }
    const result=await model.invoke([
      ['system','Extract food constraints only. Mark unknown_allergen true for any requested allergen not in the supported list. Never infer permission to order. Use null for unspecified limits and diet.'],
      ['human',text]
    ]);
    return planSchema.parse(result);
  };
}
