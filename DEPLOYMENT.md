# Deployment

The [frontend](https://twiggy-genie-one-lemon.vercel.app/) is hosted on Vercel. The [API health endpoint](https://twiggy-commerce-2amn.onrender.com/health) and MCP service are hosted on Render. Verify the latest deployment status after each push.

## Render

1. Connect this repository to Render and create a Blueprint from render.yaml.
2. Configure OPENAI_API_KEY as a secret with your Groq key. The blueprint sets OPENAI_BASE_URL to the Groq endpoint and OPENAI_MODEL to openai/gpt-oss-120b. A rate-limited Groq request can fall back to openai/gpt-oss-20b. Use a managed PostgreSQL instance.
3. Set CORS_ORIGINS and MCP_ALLOWED_ORIGINS to the exact HTTPS Vercel frontend origin. Set MCP_ALLOWED_HOSTS to the API hostname if it is not supplied by Render.
4. Deploy the Docker service. Its startup runs Alembic and seeds the supplied catalog. The health endpoint is /health. Render provides DATABASE_URL and generates JWT_SECRET.
5. Verify /health and authenticated /mcp over HTTPS. MCP clients send Authorization: Bearer TOKEN.

The Docker image excludes local environment files and databases. Do not expose the database publicly. Set a strong JWT_SECRET of at least 32 characters if configuring it manually.

## Vercel

1. Import this repository with root directory frontend.
2. Set NEXT_PUBLIC_API_URL to the HTTPS Render API origin before building.
3. Deploy and update the Render CORS and MCP origin settings with the final frontend origin.
4. Open the deployed URL in an incognito window. Register, browse, add to cart, confirm a simulated order, track it and open the MCP console. Test a second account for isolation.
5. Test Genie with a real provider key and a request with budget, dietary and ETA restrictions.

Keep credentials in the hosting platforms' secret settings. The assessment requires `/api/eval/token`, enabled by default. Set `TWIGGY_ENABLE_EVAL=0` when the assessment no longer needs it. The endpoint creates isolated accounts and is rate-limited. Monitor abuse and database growth while it is enabled.

## Operational notes

Use a single API instance initially. Configure shared rate limiting, database backups and monitoring before scaling. Provider costs and retention depend on the configured service. After verification, record the actual URLs in SUBMISSION.md.
