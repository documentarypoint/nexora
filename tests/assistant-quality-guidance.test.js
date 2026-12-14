import test from "node:test";
import assert from "node:assert/strict";
import worker from "../api/worker.js";

async function runChat(messages) {
  let modelInput;
  const request = new Request("https://nexora.example/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://documentarypoint.github.io"
    },
    body: JSON.stringify({ messages })
  });
  const response = await worker.fetch(request, {
    AI: {
      run: async (_model, input) => {
        modelInput = input;
        return { response: "A clear and useful test response." };
      }
    }
  });
  assert.equal(response.status, 200);
  return modelInput;
}

test("assistant receives concise guidance for context, empathy, language and readable output", async () => {
  const input = await runChat([
    { role: "user", content: "Bhai mera result kharab aaya, ab kya karun?" }
  ]);
  const core = input.messages.find(message =>
    message.role === "system" && message.content.includes("EMOTIONAL INTELLIGENCE:")
  );
  assert.ok(core, "the core assistant quality guidance should be sent");
  assert.match(core.content, /Read the full supplied conversation/);
  assert.match(core.content, /specific situation briefly/);
  assert.match(core.content, /Roman Hindi\/Hinglish/);
  assert.match(core.content, /pleasant and easy to scan/);
  assert.match(core.content, /Do not invent facts/);
  assert.match(core.content, /Keep responses age-appropriate/);
  assert.equal(input.max_completion_tokens, 900);
});

test("latest message controls language while recent conversation remains available", async () => {
  const input = await runChat([
    { role: "user", content: "Can you explain this topic?" },
    { role: "assistant", content: "Sure, which part is confusing?" },
    { role: "user", content: "मुझे आसान हिंदी में समझाओ।" }
  ]);
  const adaptive = input.messages.find(message =>
    message.role === "system" && message.content.includes("ADAPTIVE RESPONSE PROFILE")
  );
  assert.ok(adaptive);
  assert.match(adaptive.content, /Hindi in Devanagari/);
  assert.equal(input.messages.at(-1).content, "मुझे आसान हिंदी में समझाओ।");
});

test("simple responses receive a usable answer budget without enabling hidden reasoning", async () => {
  const input = await runChat([
    { role: "user", content: "What is the capital of Japan?" }
  ]);
  assert.equal(input.max_completion_tokens, 900);
  assert.equal(input.chat_template_kwargs.enable_thinking, false);
});
