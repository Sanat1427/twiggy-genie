import test from "node:test";
import assert from "node:assert/strict";
import { understand } from "../src/genie/intent";
test("simulated 429 on Gemini moves interpretation to Groq, both unavailable enter guided mode", async () => {
  const before = global.fetch;
  const orig = [process.env.GEMINI_API_KEY, process.env.GROQ_API_KEY];
  process.env.GEMINI_API_KEY = "fake-test";
  process.env.GROQ_API_KEY = "fake-test";
  let offline = false;
  try {
    global.fetch = async (url) => {
      if (offline || !String(url).includes("groq.com"))
        return Response.json(
          {
            error: {
              message: "rate limit",
              code: 429,
              status: "RESOURCE_EXHAUSTED",
              type: "rate_limit_error",
            },
          },
          { status: 429 },
        );
      return Response.json({
        id: "test",
        created: 1,
        model: "mock",
        object: "chat.completion",
        choices: [
          {
            index: 0,
            message: {
              role: "assistant",
              content: null,
              tool_calls: [
                {
                  type: "function",
                  id: "abc",
                  function: {
                    name: "interpret",
                    arguments: '{"action":"search","query":"dosa"}',
                  },
                },
              ],
            },
            finish_reason: "tool_calls",
          },
        ],
        usage: { prompt_tokens: 100, completion_tokens: 5, total_tokens: 105 },
      });
    };
    const found = await understand("show dosa", "");
    assert.deepEqual(found.attempts, ["Gemini", "Groq"]);
    assert.equal(found.provider, "Groq");
    assert.equal(found.intent.query, "dosa");
    offline = true;
    assert.equal((await understand("show dosa", "")).provider, "Guided");
  } finally {
    global.fetch = before;
    ["GEMINI_API_KEY", "GROQ_API_KEY"].forEach((k, i) => {
      if (orig[i]) process.env[k] = orig[i];
      else delete process.env[k];
    });
  }
});
