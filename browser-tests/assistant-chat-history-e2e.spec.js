import { test, expect } from "@playwright/test";

test("Assistant keeps multi-turn context and restores a saved conversation after reload", async ({ page }) => {
  const firstPrompt = "Remember that my project is Nexora.";
  const secondPrompt = "What project did I mention?";
  const replies = ["I will keep in mind that your project is Nexora.", "You mentioned Nexora."];
  const requests = [];

  await page.route("**/api/chat", async route => {
    const payload = route.request().postDataJSON();
    requests.push(payload);
    const answer = requests.length === 1 ? replies[0] : replies[1];
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ answer, codeValidation: "not_checked" })
    });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Open papriva Assistant" }).click();

  const input = page.getByRole("textbox", { name: "Type your question" });
  const send = page.getByRole("button", { name: "Send message" });

  await input.fill(firstPrompt);
  await send.click();
  await expect(page.locator(".pm-assistant-message.assistant").last()).toContainText(replies[0]);

  await input.fill(secondPrompt);
  await send.click();
  await expect(page.locator(".pm-assistant-message.assistant").last()).toContainText(replies[1]);

  expect(requests).toHaveLength(2);
  expect(requests[1].messages).toContainEqual({ role: "user", content: firstPrompt });
  expect(requests[1].messages).toContainEqual({ role: "assistant", content: replies[0] });
  expect(requests[1].messages).toContainEqual({ role: "user", content: secondPrompt });

  await page.reload();
  await page.getByRole("button", { name: "Open papriva Assistant" }).click();
  const savedChat = page.locator(".pm-chat-open").filter({ hasText: firstPrompt });
  await expect(savedChat).toBeVisible();
  await savedChat.click();

  const restoredMessages = page.locator("#pmAssistantMessages");
  await expect(restoredMessages).toContainText(firstPrompt);
  await expect(restoredMessages).toContainText(replies[0]);
  await expect(restoredMessages).toContainText(secondPrompt);
  await expect(restoredMessages).toContainText(replies[1]);
  expect(requests).toHaveLength(2);
});
