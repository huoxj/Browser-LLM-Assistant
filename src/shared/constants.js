export const MENU_IDS = {
  EXPLAIN_SELECTION: "browser-llm-explain-selection",
  TLDR_PAGE: "browser-llm-tldr-page"
};

export const ACTIONS = {
  OPEN_CHAT: "OPEN_CHAT",
  USER_MESSAGE: "USER_MESSAGE",
  STREAM_CHUNK: "STREAM_CHUNK",
  STREAM_DONE: "STREAM_DONE",
  STREAM_ERROR: "STREAM_ERROR",
  STOP_STREAM: "STOP_STREAM",
  GET_PAGE_CONTEXT: "GET_PAGE_CONTEXT",
  PAGE_CONTEXT: "PAGE_CONTEXT",
  SAVE_SETTINGS: "SAVE_SETTINGS",
  LOAD_SETTINGS: "LOAD_SETTINGS",
  TEST_CONNECTION: "TEST_CONNECTION"
};

export const DEFAULT_SETTINGS = {
  baseUrl: "http://127.0.0.1:8000/v1",
  apiKey: "",
  model: "gpt-4o-mini",
  temperature: 0.2,
  maxTokens: 700,
  contextTokenBudget: 2400
};

export const STORAGE_KEYS = {
  SETTINGS: "browserLlm.settings",
  CONVERSATIONS: "browserLlm.conversations"
};

export const CONTEXT_MODE = {
  EXPLAIN: "explain",
  TLDR: "tldr",
  CHAT: "chat"
};
