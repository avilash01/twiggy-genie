# Deployment

No public deployment has been verified. Hosting accounts and an LLM API key must be configured by the owner.

## Render

1. Connect this repository to Render and create a Blueprint from render.yaml.
2. Configure OPENAI_API_KEY as a secret with your Groq key. The blueprint sets OPENAI_BASE_URL to the Groq endpoint and OPENAI_MODEL to openai/gpt-oss-120b. Use a managed PostgreSQL instance.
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

Keep credentials in the hosting platforms' secret settings. Never publish tokens or enable TWIGGY_ENABLE_EVAL on an unrestricted deployment.

## Operational notes

Use a single API instance initially. Configure shared rate limiting, database backups and monitoring before scaling. Provider costs and retention depend on the configured service. After verification, record the actual URLs in SUBMISSION.md.
