import { test, expect } from "@playwright/test";

test("Assistant UI sends coding prompts and safely renders a mocked AI answer", async ({ page }) => {
  const prompt = "Create a simple HTML, CSS and JavaScript calculator.";
  let requestPayload = null;
  let chatRequestCount = 0;

  const mockedAnswer = [
    "Calculator ready.",
    "",
    "```html",
    "<main><h1>Calculator</h1><button type=\"button\">Add</button></main>",
    "```",
    "",
    '<img src="x" onerror="window.__nexoraXss = true">'
  ].join("\n");

  await page.route("**/api/chat", async route => {
    chatRequestCount += 1;
    requestPayload = route.request().postDataJSON();
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ answer: mockedAnswer })
    });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Open papriva Assistant" }).click();

  const assistantPanel = page.locator("#pmAssistantPanel");
  await expect(assistantPanel).toHaveClass(/is-open/);

  const input = page.getByRole("textbox", { name: "Type your question" });
  await input.fill(prompt);
  await page.getByRole("button", { name: "Send message" }).click();

  const assistantReply = page.locator(".pm-assistant-message.assistant").last();
  await expect(assistantReply).toContainText("Calculator ready.");

  expect(chatRequestCount).toBe(1);
  expect(requestPayload).toBeTruthy();
  expect(requestPayload.messages).toContainEqual({ role: "user", content: prompt });

  // Sanitizers may retain a harmless image tag, but must remove its event handler.
  await expect(assistantReply.locator("img[onerror]")).toHaveCount(0);
  expect(await page.evaluate(() => window.__nexoraXss === true)).toBe(false);
});
