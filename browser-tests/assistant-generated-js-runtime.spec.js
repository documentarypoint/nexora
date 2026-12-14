import { test, expect } from "@playwright/test";

test("Assistant UI displays a generated JavaScript answer that works in an isolated browser page", async ({ page }) => {
  const prompt = "Write a JavaScript calculator function for +, -, *, and /.";
  const generatedCode = [
    "function calculate(a, operator, b) {",
    "  const left = Number(a);",
    "  const right = Number(b);",
    "  if (!Number.isFinite(left) || !Number.isFinite(right)) throw new Error('Enter valid numbers');",
    "  switch (operator) {",
    "    case '+': return left + right;",
    "    case '-': return left - right;",
    "    case '*': return left * right;",
    "    case '/':",
    "      if (right === 0) throw new Error('Cannot divide by zero');",
    "      return left / right;",
    "    default: throw new Error('Unsupported operator');",
    "  }",
    "}"
  ].join("\n");
  let requestCount = 0;

  await page.route("**/api/chat", async route => {
    requestCount += 1;
    const payload = route.request().postDataJSON();
    expect(payload.messages).toContainEqual({ role: "user", content: prompt });
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ answer: "```javascript\n" + generatedCode + "\n```", codeValidation: "syntax_passed" })
    });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Open papriva Assistant" }).click();
  const input = page.getByRole("textbox", { name: "Type your question" });
  await input.fill(prompt);
  await page.getByRole("button", { name: "Send message" }).click();

  const reply = page.locator(".pm-assistant-message.assistant").last();
  await expect(reply.locator("pre code")).toContainText("function calculate");
  expect(requestCount).toBe(1);

  // Execute only this deterministic, test-owned mock response in a fresh blank page.
  // All network requests from the isolated page are blocked; production code is not executed.
  const displayedCode = await reply.locator("pre code").innerText();
  const runtimePage = await page.context().newPage();
  await runtimePage.route("**/*", route => route.abort());
  await runtimePage.goto("about:blank");
  await runtimePage.addScriptTag({ content: displayedCode });

  const results = await runtimePage.evaluate(() => ({
    add: window.calculate(2, "+", 3),
    subtract: window.calculate(9, "-", 4),
    multiply: window.calculate(6, "*", 7),
    divide: window.calculate(8, "/", 2),
    zeroDivision: (() => {
      try { window.calculate(1, "/", 0); return "did not throw"; }
      catch (error) { return error.message; }
    })(),
    invalidOperator: (() => {
      try { window.calculate(1, "%", 2); return "did not throw"; }
      catch (error) { return error.message; }
    })()
  }));

  expect(results).toEqual({
    add: 5,
    subtract: 5,
    multiply: 42,
    divide: 4,
    zeroDivision: "Cannot divide by zero",
    invalidOperator: "Unsupported operator"
  });
  await runtimePage.close();
});
