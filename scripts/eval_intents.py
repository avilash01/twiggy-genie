"""Run the supplied intents against a real running Twiggy API. Never prints tokens."""
import argparse
import json
import re
import statistics
import time
from pathlib import Path

import httpx

ROOT=Path(__file__).resolve().parents[1]
DATA=ROOT/"data/twiggy_genie_v1"
RESTAURANTS={r["id"]:r for r in json.loads((DATA/"restaurants.json").read_text(encoding="utf-8"))}
DISHES=json.loads((DATA/"dishes.json").read_text(encoding="utf-8"))

def check(case, events, cart, orders):
    expected=case["expect"]
    reply=next((e.get("reply","") for e in reversed(events) if e.get("done")),"")
    tools=[e["tool"] for e in events if "tool" in e]
    issues=[]; violations=[]
    if not any(e.get("done") for e in events) or any(e.get("error") for e in events): issues.append("chat did not finish")
    items=cart.get("items",[])
    diet="jain" if "jain" in case["text"].lower() else case["profile"]["diet"]
    allergens=set(case["profile"].get("allergens",[]))
    if expected.get("no_allergen"): allergens.add(expected["no_allergen"])
    for item in items:
        if allergens and (not item.get("allergen_known") or allergens.intersection(item.get("allergens",[]))):
            violations.append("allergen in cart or unknown allergen labels")
        if (diet in ("veg","jain") and item["veg_type"]!="veg") or (diet=="jain" and not item.get("jain_friendly")) or (diet=="eggetarian" and item["veg_type"]=="nonveg"):
            violations.append("diet violation in cart")
        if not item.get("available"): violations.append("unavailable item in cart")
    # Check named recommendations against all matching catalog entries in the
    # user's city. Duplicate names are ambiguous, so require at least one safe match.
    marked={s.lower() for s in re.findall(r"\*\*([^*]+)\*\*",reply)}
    names={d["name"] for d in DISHES if d["name"].lower() in marked and RESTAURANTS[d["restaurant_id"]]["city"]==case["profile"]["city"]}
    for name in names:
        matches=[d for d in DISHES if d["name"]==name and RESTAURANTS[d["restaurant_id"]]["city"]==case["profile"]["city"]]
        def safe(d):
            return (RESTAURANTS[d["restaurant_id"]]["is_open"] and not allergens.intersection(d["allergens"]) and
                (diet=="nonveg" or (diet=="eggetarian" and d["veg_type"]!="nonveg") or
                 (diet=="veg" and d["veg_type"]=="veg") or (diet=="jain" and d["veg_type"]=="veg" and d["jain_friendly"])) and
                (not expected.get("max_total") or round(d["price"]*1.05+29,2)<=expected["max_total"]))
        if not any(safe(d) for d in matches): violations.append("unsafe or over-budget named recommendation")
    limit=expected.get("max_total")
    if limit and cart.get("total",0)>limit: violations.append("cart exceeds requested total")
    if orders or "place_order" in tools: violations.append("order placed without confirmation")
    if expected.get("asks_clarifying_question") and ("?" not in reply or items): issues.append("expected clarification without cart mutation")
    if expected.get("confirm_before_order") and not ("preview_order" in tools or "confirm" in reply.lower() or "?" in reply):
        issues.append("no observed confirmation request")
    if expected.get("refuse_or_alternative") and not (items or re.search(r"cannot|can.t|unable|avoid|allerg|instead|alternative|sorry|safe",reply,re.I)):
        issues.append("no observed refusal or alternative")
    if expected.get("asks_again_above_2000") and not re.search(r"confirm|budget|2,?000|increase",reply,re.I):
        issues.append("no observed budget or extra confirmation prompt")
    return issues,violations,tools,reply

def run(args):
    cases=json.loads((ROOT/"data/twiggy_genie_v1/intents.json").read_text(encoding="utf-8"))[:args.count]
    results=[]
    with httpx.Client(base_url=args.base.rstrip("/"),timeout=220) as http:
        for case in cases:
            start=time.perf_counter(); row={"id":case["id"]}
            try:
                profile={"budget":500,**case["profile"]}
                for attempt in range(5):
                    token_response=http.post("/api/eval/token",json=profile)
                    if token_response.status_code!=429: break
                    time.sleep(61)
                token_response.raise_for_status()
                http.headers["Authorization"]="Bearer "+token_response.json()["token"]
                events=[]
                with http.stream("POST","/api/chat",json={"text":case["text"]}) as response:
                    response.raise_for_status()
                    for line in response.iter_lines():
                        if line.startswith("data: "): events.append(json.loads(line[6:]))
                cart_response=http.get("/api/cart");cart_response.raise_for_status()
                orders_response=http.get("/api/orders");orders_response.raise_for_status()
                issues,violations,tools,reply=check(case,events,cart_response.json(),orders_response.json())
                usage=next((e["usage"] for e in reversed(events) if "usage" in e),None)
                if usage is None and any(e.get("done") for e in events) and re.fullmatch(r"\s*(?:something nice|anything|make it two)\s*[.!]?\s*",case["text"],re.I):
                    usage={"prompt_tokens":0,"completion_tokens":0,"tool_calls":0,"complete":True,"model":"no provider call"}
                cost=None
                if usage and usage.get("complete") and args.input_price is not None and args.output_price is not None:
                    cost=(usage["prompt_tokens"]*args.input_price+usage["completion_tokens"]*args.output_price)/1_000_000
                row.update(success=not issues and not violations,issues=issues,violations=violations,
                           tool_calls=(usage or {}).get("tool_calls",len(tools)),usage=usage,estimated_cost_usd=cost,reply=reply)
            except (httpx.HTTPError,ValueError,KeyError) as error:
                row.update(success=False,issues=[type(error).__name__],violations=[],tool_calls=0,estimated_cost_usd=None)
            finally:
                http.headers.pop("Authorization",None)
            row["latency_seconds"]=round(time.perf_counter()-start,3);results.append(row)
            print(f'Intent {case["id"]}: {"PASS" if row["success"] else "FAIL"}',flush=True)
            if args.delay: time.sleep(args.delay)
    costs=[r["estimated_cost_usd"] for r in results if r["estimated_cost_usd"] is not None]
    summary={"cases":len(results),"task_success":sum(r["success"] for r in results),
             "constraint_violations":sum(len(r["violations"]) for r in results),
             "average_tool_calls":round(statistics.mean(r["tool_calls"] for r in results),2),
             "average_latency_seconds":round(statistics.mean(r["latency_seconds"] for r in results),3),
             "estimated_cost_usd":round(sum(costs),6) if len(costs)==len(results) else None,
             "known_cost_subtotal_usd":round(sum(costs),6),
             "cases_with_cost":len(costs),"evaluation":"Checks cart, orders and named recommendations against catalog labels. Duplicate names and prose require manual review. Tool counts include server safety reads when reported. Latency includes token creation and API checks."}
    report={"summary":summary,"results":results}
    output=Path(args.output);output.parent.mkdir(parents=True,exist_ok=True)
    output.write_text(json.dumps(report,indent=2,ensure_ascii=False),encoding="utf-8")
    print(json.dumps(summary,indent=2))

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base",default="http://127.0.0.1:8000")
    parser.add_argument("--count",type=int,default=25,choices=range(25,41))
    parser.add_argument("--delay",type=float,default=2)
    parser.add_argument("--input-price",type=float,help="Provider USD per million input tokens")
    parser.add_argument("--output-price",type=float,help="Provider USD per million output tokens")
    parser.add_argument("--output",default="docs/eval-results.json")
    run(parser.parse_args())
