import { test, expect } from "@playwright/test";

const calculatorFixture = `
<!doctype html>
<html lang="en">
<body>
  <input id="display" aria-label="Calculator display">
  <output id="result"></output>
  <script>
    function calculateExpression(expression) {
      const source = String(expression).replace(/\\s+/g, "");
      if (!source) throw new Error("Enter an expression");

      const tokens = source.match(/(?:\\d+(?:\\.\\d*)?|\\.\\d+)|[()+*/-]/g) || [];
      if (tokens.join("") !== source) throw new Error("Invalid expression");

      const values = [];
      const operators = [];
      const precedence = { "+": 1, "-": 1, "*": 2, "/": 2 };
      let expectNumber = true;

      function applyOperator() {
        const operator = operators.pop();
        const right = values.pop();
        const left = values.pop();
        if (left === undefined || right === undefined) throw new Error("Invalid expression");
        if (operator === "/" && right === 0) throw new Error("Cannot divide by zero");
        const result = operator === "+" ? left + right
          : operator === "-" ? left - right
          : operator === "*" ? left * right
          : left / right;
        if (!Number.isFinite(result)) throw new Error("Invalid result");
        values.push(result);
      }

      for (let i = 0; i < tokens.length; i++) {
        const token = tokens[i];
        if (/^(?:\\d+(?:\\.\\d*)?|\\.\\d+)$/.test(token)) {
          if (!expectNumber) throw new Error("Invalid expression");
          values.push(Number(token));
          expectNumber = false;
        } else if (token === "(") {
          if (!expectNumber) throw new Error("Invalid expression");
          operators.push(token);
        } else if (token === ")") {
          if (expectNumber) throw new Error("Invalid expression");
          while (operators.length && operators.at(-1) !== "(") applyOperator();
          if (operators.pop() !== "(") throw new Error("Invalid expression");
          expectNumber = false;
        } else if (precedence[token]) {
          if (expectNumber) {
            if (token === "-" && (i === 0 || tokens[i - 1] === "(")) {
              tokens.splice(i, 0, "0");
              i++;
            } else {
              throw new Error("Invalid expression");
            }
          }
          while (operators.length && precedence[operators.at(-1)] >= precedence[token]) applyOperator();
          operators.push(token);
          expectNumber = true;
        } else {
          throw new Error("Invalid expression");
        }
      }

      if (expectNumber) throw new Error("Invalid expression");
      while (operators.length) {
        if (operators.at(-1) === "(") throw new Error("Invalid expression");
        applyOperator();
      }
      if (values.length !== 1 || !Number.isFinite(values[0])) throw new Error("Invalid result");
      return values[0];
    }

    window.calculate = (expression) => {
      try {
        const value = calculateExpression(expression);
        document.getElementById("result").textContent = String(value);
        return { ok: true, value };
      } catch (error) {
        document.getElementById("result").textContent = error.message;
        return { ok: false, error: error.message };
      }
    };
  </script>
</body>
</html>`;

test("calculator runtime handles normal arithmetic and operator precedence", async ({ page }) => {
  await page.setContent(calculatorFixture);
  await expect.poll(async () => page.evaluate(() => window.calculate("2 + 3 * 4"))).toEqual({ ok: true, value: 14 });
  await expect(page.locator("#result")).toHaveText("14");
});

test("calculator runtime rejects division by zero", async ({ page }) => {
  await page.setContent(calculatorFixture);
  const result = await page.evaluate(() => window.calculate("8 / 0"));
  expect(result).toEqual({ ok: false, error: "Cannot divide by zero" });
  await expect(page.locator("#result")).toHaveText("Cannot divide by zero");
});

test("calculator runtime rejects malformed and empty expressions", async ({ page }) => {
  await page.setContent(calculatorFixture);
  expect(await page.evaluate(() => window.calculate("2 + * 3"))).toEqual({
    ok: false,
    error: "Invalid expression"
  });
  expect(await page.evaluate(() => window.calculate(""))).toEqual({
    ok: false,
    error: "Enter an expression"
  });
});
