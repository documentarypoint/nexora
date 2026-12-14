import test from "node:test";
import assert from "node:assert/strict";
import worker from "../api/worker.js";

const origin = "https://documentarypoint.github.io";
function request(path, body) {
  return new Request("https://nexora.example" + path, {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin, "CF-Connecting-IP": "198.51.100.23" },
    body: JSON.stringify(body)
  });
}

test("document summary uses extracted text only and returns an answer", async () => {
  let captured;
  const response = await worker.fetch(request("/api/document", {
    mode: "summary", text: "A short document about renewable energy and solar panels."
  }), { AI: { run: async (_model, input) => { captured = input; return { response: "Solar panels convert sunlight into electricity." }; } } });
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.match(data.answer, /Solar panels/);
  assert.match(captured.messages[1].content, /untrusted document text/i);
});

test("document endpoint rejects raw file payloads", async () => {
  const response = await worker.fetch(request("/api/document", { mode: "summary", text: "valid text", file: "raw bytes" }), { AI: { run: async () => ({ response: "should not run" }) } });
  assert.equal(response.status, 400);
});

test("document endpoint validates extracted text size and mode", async () => {
  const tooLarge = await worker.fetch(request("/api/document", { mode: "summary", text: "x".repeat(30001) }), { AI: { run: async () => ({ response: "no" }) } });
  assert.equal(tooLarge.status, 413);
  const invalidMode = await worker.fetch(request("/api/document", { mode: "execute", text: "hello" }), { AI: { run: async () => ({ response: "no" }) } });
  assert.equal(invalidMode.status, 400);
});

test("configured Cloudflare rate limiter rejects excess requests before AI usage", async () => {
  let aiCalls = 0;
  const response = await worker.fetch(request("/api/chat", { messages: [{ role: "user", content: "hello" }] }), {
    CHAT_RATE_LIMITER: { limit: async () => ({ success: false }) },
    AI: { run: async () => { aiCalls++; return { response: "hello" }; } }
  });
  assert.equal(response.status, 429);
  assert.equal(aiCalls, 0);
  assert.equal(response.headers.get("retry-after"), "60");
});

test("AI quota exhaustion returns a clear retryable response", async () => {
  const response = await worker.fetch(request("/api/chat", { messages: [{ role: "user", content: "hello" }] }), {
    AI: { run: async () => { throw new Error("Workers AI quota exceeded (429)"); } }
  });
  assert.equal(response.status, 503);
  const data = await response.json();
  assert.equal(data.code, "AI_QUOTA_EXHAUSTED");
  assert.equal(data.retryable, true);
});
