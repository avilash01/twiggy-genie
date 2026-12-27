# Evaluation method

The runner in `scripts/eval_intents.py` creates an isolated account for each supplied intent through `/api/eval/token`, calls the real `/api/chat` stream, and checks the resulting cart and orders. It uses the configured Groq API, the actual MCP endpoint and PostgreSQL. No provider fixture is used by this runner.

The dataset contains 40 rows and 13 distinct request texts. Profiles and cities vary across rows. The report records task success, observed constraint violations, tool calls, latency and estimated provider cost. Latency includes token creation and follow-up API checks. Tool counts include internal safety reads when the server reports them. Earlier versions counted only visible tool events.

The evaluator checks diet, listed allergens, availability, total limits and whether an order was placed without confirmation. It checks named, bold-formatted recommendations against catalog entries in the user's city. Duplicate dish names and free-form prose can require manual review. Ingredient and cross-contact safety cannot be inferred from this dataset. A passing heuristic score is not a guarantee of full semantic correctness.

## Running

Start the API with the real provider configured and run from the repository root.

~~~sh
python scripts/eval_intents.py --count 40 --delay 10 --input-price 0.17 --output-price 0.36
~~~

The price arguments are USD per million input and output tokens. The example uses [Groq GPT-OSS 20B pricing](https://console.groq.com/docs/model/openai/gpt-oss-20b). Prices can change. Use rates for the model actually used. The estimate charges all input at the uncached rate and excludes hosting costs. Missing usage makes the total unknown. The report includes the known subtotal.

## Iteration

The initial 25-case run in `eval-baseline.json` succeeded on 14 cases. Repeated model tool calls exhausted the primary model's request allowance and some requests failed with HTTP 429. The agent now uses bounded catalog searches and code-level checks for straightforward food requests. It can fall back to GPT-OSS 20B on a Groq rate-limit response. The next real-provider run used 20B explicitly.

See `eval-results.json` for the latest individual outcomes, including failures. Run results depend on provider availability and the configured model. Do not treat fixture-based tests as live-provider results.

## Latest live-provider run

Run from the repository root against local PostgreSQL and the Groq `openai/gpt-oss-20b` model after the catalog selection changes.

| Metric | Result |
| --- | ---: |
| Sample intents | 40 of 40 |
| Task checks passed | 40 of 40 |
| Observed constraint violations | 0 |
| Average MCP tool calls | 1.75 |
| Average latency | 4.384 seconds |
| Estimated provider cost | $0.003647 |

See `eval-results.json` for per-intent evidence. This is the runner's heuristic assessment, not an independent human review of every response. The deployed service was also checked separately with a fresh test token. A real chat request searched the catalog, retrieved a menu, added a safe spicy vegetarian item, returned a preview, and placed an order after the explicit chat reply `yes`.
