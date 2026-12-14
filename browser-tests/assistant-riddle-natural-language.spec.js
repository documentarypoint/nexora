import { test, expect } from "@playwright/test";

test("Assistant sends a riddle to AI and renders a natural-language answer, not an app", async ({ page }) => {
  const prompt = "Ek aadmi 10th floor par rehta hai. Sirf baarish ke din woh seedha 10th floor tak lift leta hai. Aisa kyun?";
  const answer = "Woh aadmi chhote kad ka hai. Aam dinon mein woh 7th floor ka button hi daba pata hai; baarish mein chhatri se 10th floor ka button daba leta hai.";
  let requestCount = 0;

  await page.route("**/api/chat", async route => {
    requestCount += 1;
    const payload = route.request().postDataJSON();
    expect(payload.messages).toContainEqual({ role: "user", content: prompt });
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ answer })
    });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Open papriva Assistant" }).click();
  const input = page.getByRole("textbox", { name: "Type your question" });
  await input.fill(prompt);
  await page.getByRole("button", { name: "Send message" }).click();

  const reply = page.locator(".pm-assistant-message.assistant").last();
  await expect(reply).toContainText("chhatri");
  await expect(reply.locator("pre, code, iframe")).toHaveCount(0);
  expect(requestCount).toBe(1);
});
