import test from "node:test";
import assert from "node:assert/strict";
import { inspectGeneratedCode } from "../api/code-validator.js";
const F = String.fromCharCode(96).repeat(3);

test("accepts valid HTML with inline CSS and JavaScript", () => {
  const result = inspectGeneratedCode(F + "html\n<!doctype html><html><head><style>button { color: red; }</style></head><body><button>Add</button><script>const x = 1 + 2;</script></body></html>\n" + F);
  assert.deepEqual(result.problems, []);
  assert.deepEqual(result.checkedLanguages, ["html"]);
});
test("rejects invalid JavaScript syntax", () => {
  const result = inspectGeneratedCode(F + "javascript\nif (firstOperand === null || waitingFor secondOperand) {}\n" + F);
  assert.ok(result.problems.some(x => x.includes("JavaScript syntax error")));
});
test("rejects invalid CSS syntax", () => {
  const result = inspectGeneratedCode(F + "css\n.card { color red;\n" + F);
  assert.ok(result.problems.some(x => x.includes("CSS syntax error")));
});
test("checks JavaScript embedded in HTML", () => {
  const result = inspectGeneratedCode(F + "html\n<html><body><script>const = ;</script></body></html>\n" + F);
  assert.ok(result.problems.some(x => x.includes("Inline JavaScript syntax error")));
});
test("flags unclosed code fences", () => {
  const result = inspectGeneratedCode(F + "javascript\nconst x = 1;");
  assert.ok(result.problems.some(x => x.includes("unclosed code fence")));
});
test("reports unsupported languages without claiming they were checked", () => {
  const result = inspectGeneratedCode(F + "python\nprint('hello')\n" + F);
  assert.deepEqual(result.problems, []);
  assert.deepEqual(result.unsupportedLanguages, ["python"]);
});

test("rejects eval-based code execution", () => {
  const result = inspectGeneratedCode(F + "javascript\nconst value = eval(input);\n" + F);
  assert.ok(result.problems.some(x => x.includes("uses eval()")));
});
test("rejects Function-constructor code execution", () => {
  const result = inspectGeneratedCode(F + "javascript\nconst run = new Function(input);\n" + F);
  assert.ok(result.problems.some(x => x.includes("Function constructor")));
});

test("does not flag eval or Function words inside comments and strings", () => {
  const result = inspectGeneratedCode(F + "javascript\\n// eval(input) and new Function(input) are examples\\nconst note = \"eval() and Function() are blocked APIs\";\\n" + F);
  assert.deepEqual(result.problems, []);
});
test("detects eval accessed through a global object", () => {
  const result = inspectGeneratedCode(F + "javascript\\nwindow.eval(input);\\n" + F);
  assert.ok(result.problems.some(x => x.includes("uses eval()")));
});
