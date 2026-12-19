import test from "node:test";
import assert from "node:assert/strict";
import { reviewWithGemini } from "../services/gemini.js";

test("uses the default Gemini model and returns the AI review", async () => {
  const previousApiKey = process.env.GEMINI_API_KEY;
  const previousModel = process.env.GEMINI_MODEL;
  const previousFetch = globalThis.fetch;
  process.env.GEMINI_API_KEY = "test-api-key";
  delete process.env.GEMINI_MODEL;

  globalThis.fetch = async (url, options) => {
    assert.equal(
      url,
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent",
    );
    assert.equal(options.headers["x-goog-api-key"], "test-api-key");
    return new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    score: 91,
                    summary: "Review completed.",
                    fixedCode: null,
                    findings: [],
                  }),
                },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  };

  try {
    const result = await reviewWithGemini("const value = 1;", "JavaScript");
    assert.equal(result.engine, "Gemini AI");
    assert.equal(result.score, 91);
    assert.equal(result.summary, "Review completed.");
  } finally {
    globalThis.fetch = previousFetch;
    if (previousApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousApiKey;
    if (previousModel === undefined) delete process.env.GEMINI_MODEL;
    else process.env.GEMINI_MODEL = previousModel;
  }
});

test("reports provider authentication failures when falling back locally", async () => {
  const previousApiKey = process.env.GEMINI_API_KEY;
  const previousFetch = globalThis.fetch;
  process.env.GEMINI_API_KEY = "test-api-key";
  globalThis.fetch = async () => new Response("", { status: 403 });

  try {
    const result = await reviewWithGemini("const value = 1;", "JavaScript");
    assert.equal(result.engine, "Local static analysis");
    assert.match(result.warning, /rejected the API key or project access/i);
    assert.match(result.warning, /local static analysis was used/i);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousApiKey;
  }
});
