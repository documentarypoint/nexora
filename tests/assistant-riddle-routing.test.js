import test from "node:test";
import assert from "node:assert/strict";
import worker from "../api/worker.js";

test("non-coding riddles receive natural-language-only guidance", async () => {
  const prompt = "Ek aadmi 10th floor par rehta hai. Subah woh lift se ground floor aata hai, shaam ko 7th floor tak lift leta hai aur baaki seedhiyon se jaata hai. Sirf baarish ke din seedha 10th floor tak lift leta hai. Aisa kyun?";
  let modelInput;

  const request = new Request("https://nexora.example/api/chat", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://documentarypoint.github.io"
    },
    body: JSON.stringify({ messages: [{ role: "user", content: prompt }] })
  });

  const response = await worker.fetch(request, {
    AI: {
      run: async (_model, input) => {
        modelInput = input;
        return { response: "Woh aadmi chhota hai; baarish mein chhatri se 10th floor ka button daba pata hai." };
      }
    }
  });

  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.match(payload.answer, /chhota hai/i);
  assert.ok(modelInput, "the mocked AI model should receive the request");
  const adaptivePrompt = modelInput.messages.find(message =>
    message.role === "system" && message.content.includes("ADAPTIVE RESPONSE PROFILE")
  );
  assert.ok(adaptivePrompt, "adaptive response guidance should be sent");
  assert.match(adaptivePrompt.content, /NON-CODING REQUEST GUARD/);
  assert.match(adaptivePrompt.content, /Never turn a riddle, puzzle, general question/);
  assert.equal(adaptivePrompt.content.includes("CODING TASK:"), false);
  assert.match(modelInput.messages.find(message => message.role === "system" && message.content.includes("RELIABLE REASONING PROTOCOL")).content, /do not invent an elevator schedule, malfunction, or floor restriction/i);
  assert.match(modelInput.messages.find(message => message.role === "system" && message.content.includes("RELIABLE REASONING PROTOCOL")).content, /umbrella.*upper-floor button/i);
  assert.equal(modelInput.chat_template_kwargs.enable_thinking, true);
});
