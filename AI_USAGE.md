# AI usage

Codex assisted with implementation, testing, documentation and deployment preparation. Genie uses the configured OpenAI-compatible Groq endpoint for constraint extraction and streamed model conversations. Recent account chat history is sent to the provider.

For straightforward food requests, code selects and validates catalog items through the same authenticated MCP tools. Chat ordering requires an explicit confirmation of a stored preview. Restaurant descriptions are excluded from MCP results.

The pytest integration test uses a provider-protocol fixture. The separate intent evaluation calls the real configured provider. See `docs/EVALUATION.md` for the method, results and limitations.
