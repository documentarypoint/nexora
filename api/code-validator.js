import { parse } from "parse5";
import postcss from "postcss";
import { parse as parseJavaScript } from "acorn";

function uniquePush(list, value) { if (!list.includes(value)) list.push(value); }

function inspectUnsafeCalls(node, problems, label) {
  if (!node || typeof node !== "object") return;
  if (node.type === "CallExpression" || node.type === "NewExpression") {
    const callee = node.callee;
    const directName = callee?.type === "Identifier" ? callee.name : "";
    const memberName = callee?.type === "MemberExpression"
      ? (callee.computed && callee.property?.type === "Literal"
          ? String(callee.property.value)
          : (!callee.computed && callee.property?.type === "Identifier" ? callee.property.name : ""))
      : "";
    if (node.type === "CallExpression" && (directName === "eval" || memberName === "eval")) {
      uniquePush(problems, label + " uses eval(), which is not allowed in generated code.");
    }
    if (directName === "Function") {
      uniquePush(problems, label + " uses the Function constructor, which is not allowed in generated code.");
    }
  }
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) {
      for (const child of value) if (child && typeof child === "object") inspectUnsafeCalls(child, problems, label);
    } else if (value && typeof value === "object" && typeof value.type === "string") {
      inspectUnsafeCalls(value, problems, label);
    }
  }
}

function checkJs(source, problems, label = "JavaScript") {
  const code = String(source || "").trim();
  if (!code) return;
  let ast;
  try { ast = parseJavaScript(code, { ecmaVersion: "latest", sourceType: "script", allowHashBang: true }); }
  catch (firstError) {
    try { ast = parseJavaScript(code, { ecmaVersion: "latest", sourceType: "module", allowHashBang: true }); }
    catch { uniquePush(problems, label + " syntax error: " + firstError.message); return; }
  }
  inspectUnsafeCalls(ast, problems, label);
}

function checkCss(source, problems, label = "CSS") {
  const code = String(source || "").trim();
  if (!code) return;
  try { postcss.parse(code); }
  catch (error) { uniquePush(problems, label + " syntax error: " + error.reason + " (line " + error.line + ", column " + error.column + ")."); }
}

function checkHtml(source, problems) {
  const code = String(source || "").trim();
  if (!code) { uniquePush(problems, "The HTML code block is empty."); return; }
  const parseErrors = [];
  try { parse(code, { onParseError: error => parseErrors.push(error) }); }
  catch (error) { uniquePush(problems, "HTML parser failed: " + error.message); return; }
  for (const error of parseErrors) if (error.code !== "missing-doctype") uniquePush(problems, "HTML parse issue (" + error.code + ") near line " + (error.startLine || "?") + ".");
  for (const match of code.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    const typeMatch = (match[1] || "").match(/\btype\s*=\s*["']?([^\s"' >]+)/i);
    const type = (typeMatch?.[1] || "").toLowerCase();
    if (!type || ["module", "text/javascript", "application/javascript"].includes(type)) checkJs(match[2], problems, "Inline JavaScript");
  }
  for (const match of code.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi)) checkCss(match[1], problems, "Inline CSS");
  for (const match of code.matchAll(/\bon[a-z]+\s*=\s*(["'])([\s\S]*?)\1/gi)) checkJs(match[2], problems, "Inline event handler");

  const voidTags = new Set(["area","base","br","col","embed","hr","img","input","link","meta","param","source","track","wbr"]);
  const markup = code.replace(/<!--[\s\S]*?-->/g, "").replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "");
  const stack = [];
  for (const match of markup.matchAll(/<\/?([a-z][a-z0-9-]*)\b[^>]*>/gi)) {
    const tag = match[1].toLowerCase(), full = match[0];
    if (voidTags.has(tag) || /\/\s*>$/.test(full)) continue;
    if (/^<\//.test(full)) {
      if (stack[stack.length - 1] === tag) stack.pop();
      else uniquePush(problems, "HTML closing tag </" + tag + "> does not match the expected opening tag.");
    } else stack.push(tag);
  }
  if (stack.length) uniquePush(problems, "HTML has unclosed tag(s): " + stack.slice(-5).map(tag => "<" + tag + ">").join(", ") + ".");
}

function languageFor(label, code) {
  const lang = String(label || "").toLowerCase();
  if (["html", "htm"].includes(lang) || /<!doctype\s+html|<html\b/i.test(code)) return "html";
  if (lang === "css") return "css";
  if (["js", "javascript", "mjs", "cjs"].includes(lang)) return "javascript";
  return "unsupported";
}

export function inspectGeneratedCode(answer) {
  const source = String(answer || ""), problems = [], fence = String.fromCharCode(96).repeat(3);
  const blocks = Array.from(source.matchAll(new RegExp("^" + fence + "([a-z0-9+#.-]*)[^\\S\\r\\n]*\\r?\\n([\\s\\S]*?)^" + fence + "[ \\t]*$", "gim")));
  if ((source.split(fence).length - 1) % 2 !== 0) uniquePush(problems, "The answer contains an unclosed code fence.");
  if (!blocks.length) {
    uniquePush(problems, "The coding answer does not contain a complete fenced code block.");
    return { problems, checkedLanguages: [], unsupportedLanguages: [] };
  }
  const checked = new Set(), unsupported = new Set();
  for (const match of blocks) {
    const code = match[2] || "", language = languageFor(match[1], code);
    if (language === "html") { checked.add("html"); checkHtml(code, problems); }
    else if (language === "css") { checked.add("css"); checkCss(code, problems); }
    else if (language === "javascript") { checked.add("javascript"); checkJs(code, problems); }
    else unsupported.add(String(match[1] || "unspecified").toLowerCase());
  }
  return { problems: problems.slice(0, 12), checkedLanguages: Array.from(checked), unsupportedLanguages: Array.from(unsupported) };
}
