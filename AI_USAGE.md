# AI usage

Codex assisted with implementation, tests, documentation and interface work. Review the code and test results before submission.

At runtime, Genie uses local constraint parsing unless `TWIGGY_LLM_MODEL` and `OPENAI_API_KEY` are configured. The optional LangChain integration sends the user request to the configured OpenAI-compatible provider for structured constraint extraction. Commerce results and order actions are validated by the server and executed through MCP tools.

The automated provider test uses a local HTTP fixture. A real external model and hosted deployment have not been verified. Record any additional AI tools or manual changes used before submission.
