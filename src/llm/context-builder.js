import { CONTEXT_MODE } from "../shared/constants.js";

const MAX_TEXT_BLOCK = 7000;

function trimText(input, maxLen = MAX_TEXT_BLOCK) {
  const text = (input || "").replace(/\s+/g, " ").trim();
  if (!text) {
    return "";
  }

  if (text.length <= maxLen) {
    return text;
  }

  return `${text.slice(0, maxLen)}...`;
}

function renderContext(context) {
  const parts = [];

  parts.push(`Page Title: ${context?.title || "Unknown"}`);
  parts.push(`Page URL: ${context?.url || "Unknown"}`);

  if (context?.description) {
    parts.push(`Page Description: ${trimText(context.description, 600)}`);
  }

  if (context?.selectedText) {
    parts.push(`Selected Text (must prioritize): ${trimText(context.selectedText, 1800)}`);
  }

  if (context?.nearbyText) {
    parts.push(`Selected Text Nearby Paragraphs: ${trimText(context.nearbyText, 2200)}`);
  }

  if (context?.mainText) {
    parts.push(`Page Main Content Excerpt: ${trimText(context.mainText, 5000)}`);
  }

  return parts.join("\n\n");
}

export function buildSystemPrompt(mode) {
  if (mode === CONTEXT_MODE.TLDR) {
    return [
      "You are a concise web reading assistant.",
      "Your job is to produce a faithful TLDR based on the provided page context.",
      "Do not hallucinate details that are not in context.",
      "Prefer short bullets and clear structure."
    ].join(" ");
  }

  if (mode === CONTEXT_MODE.EXPLAIN) {
    return [
      "You are a concept explainer for content read in a browser page.",
      "If selected text exists, always explain that selected text first.",
      "Use nearby/page context only to disambiguate and improve precision.",
      "Keep the explanation simple and practical."
    ].join(" ");
  }

  return [
    "You are a browser copilot assistant.",
    "Use provided context when relevant, but keep responses concise.",
    "If context is insufficient, say what additional context is needed."
  ].join(" ");
}

export function buildUserPrompt({ userText, context, mode }) {
  const contextBlock = renderContext(context);
  const normalizedUserText = (userText || "").trim() || "Please help based on the page context.";

  if (mode === CONTEXT_MODE.TLDR) {
    return [
      "Task: Summarize this page with TLDR.",
      "Requirements:",
      "1) Output 3-6 bullet key points.",
      "2) Add a one-sentence TLDR at top.",
      "3) Mention any uncertainty if context is incomplete.",
      "",
      `User request: ${normalizedUserText}`,
      "",
      "Context:",
      contextBlock
    ].join("\n");
  }

  return [
    "Task: Answer the user question with page-aware context.",
    "Requirements:",
    "1) If Selected Text exists, prioritize explaining it first.",
    "2) Keep answer short and easy to understand.",
    "3) If needed, add 1-2 follow-up clarifying questions.",
    "",
    `User request: ${normalizedUserText}`,
    "",
    "Context:",
    contextBlock
  ].join("\n");
}
