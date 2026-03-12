import { ACTIONS, CONTEXT_MODE, MENU_IDS } from "../shared/constants.js";
import { buildSystemPrompt, buildUserPrompt } from "../llm/context-builder.js";
import { streamChatCompletion, testConnection } from "../llm/openai-compatible-client.js";
import { loadSettings, saveSettings } from "../shared/storage.js";

const conversationStore = new Map();
const activeStreams = new Map();
const MAX_HISTORY_MESSAGES = 10;

function createConversationKey(tabId, conversationId) {
  return `${tabId}:${conversationId}`;
}

function getConversation(conversationKey) {
  return conversationStore.get(conversationKey) || [];
}

function setConversation(conversationKey, messages) {
  const clipped = messages.slice(-MAX_HISTORY_MESSAGES);
  conversationStore.set(conversationKey, clipped);
}

function ensureMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_IDS.EXPLAIN_SELECTION,
      title: "用 LLM 解释选中内容",
      contexts: ["selection"]
    });

    chrome.contextMenus.create({
      id: MENU_IDS.TLDR_PAGE,
      title: "用 LLM 总结 TLDR",
      contexts: ["page", "selection"]
    });
  });
}

async function sendToTab(tabId, payload) {
  try {
    await chrome.tabs.sendMessage(tabId, payload);
  } catch {
    // Content script may not be available on some pages.
  }
}

async function getPageContext(tabId, payload) {
  try {
    const response = await chrome.tabs.sendMessage(tabId, {
      action: ACTIONS.GET_PAGE_CONTEXT,
      ...payload
    });

    return response?.context || {};
  } catch {
    return {
      title: "",
      url: "",
      description: "",
      selectedText: payload.selectedText || "",
      nearbyText: "",
      mainText: ""
    };
  }
}

function createConversationId() {
  return `conv-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function createRequestId() {
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

async function handleContextMenu(info, tab) {
  const tabId = tab?.id;
  if (!tabId) {
    return;
  }

  const conversationId = createConversationId();
  const selectedText = (info.selectionText || "").trim();

  let mode = CONTEXT_MODE.CHAT;
  let initialPrompt = "";

  if (info.menuItemId === MENU_IDS.EXPLAIN_SELECTION) {
    mode = CONTEXT_MODE.EXPLAIN;
    initialPrompt = selectedText
      ? `请解释这个概念，并结合当前页面上下文：\n\n${selectedText}`
      : "请解释我当前选中的概念。";
  } else if (info.menuItemId === MENU_IDS.TLDR_PAGE) {
    mode = CONTEXT_MODE.TLDR;
    initialPrompt = "请总结当前网页，给我一个 TLDR。";
  }

  await sendToTab(tabId, {
    action: ACTIONS.OPEN_CHAT,
    conversationId,
    mode,
    selectedText,
    initialPrompt
  });
}

async function handleUserMessage(message, sender) {
  const tabId = sender?.tab?.id ?? message?.tabId;
  if (!tabId) {
    throw new Error("No active tab found for this request.");
  }

  const requestId = message.requestId || createRequestId();
  const conversationId = message.conversationId || createConversationId();
  const mode = message.mode || CONTEXT_MODE.CHAT;
  const userText = (message.userText || "").trim();
  const selectedText = (message.selectedText || "").trim();

  if (!userText) {
    throw new Error("User message is empty.");
  }

  const settings = await loadSettings();
  const pageContext = await getPageContext(tabId, {
    mode,
    selectedText,
    userText,
    contextTokenBudget: settings.contextTokenBudget
  });

  if (selectedText && !pageContext.selectedText) {
    pageContext.selectedText = selectedText;
  }

  const conversationKey = createConversationKey(tabId, conversationId);
  const history = getConversation(conversationKey);

  const messages = [
    {
      role: "system",
      content: buildSystemPrompt(mode)
    },
    ...history,
    {
      role: "user",
      content: buildUserPrompt({
        userText,
        context: pageContext,
        mode
      })
    }
  ];

  const abortController = new AbortController();
  activeStreams.set(requestId, abortController);

  let assistantText = "";

  try {
    await streamChatCompletion({
      settings,
      messages,
      signal: abortController.signal,
      onChunk: async (chunk) => {
        assistantText += chunk;
        await sendToTab(tabId, {
          action: ACTIONS.STREAM_CHUNK,
          requestId,
          conversationId,
          chunk
        });
      }
    });

    const nextHistory = [
      ...history,
      { role: "user", content: userText },
      { role: "assistant", content: assistantText || "" }
    ];

    setConversation(conversationKey, nextHistory);

    await sendToTab(tabId, {
      action: ACTIONS.STREAM_DONE,
      requestId,
      conversationId
    });
  } catch (error) {
    const aborted = abortController.signal.aborted;
    await sendToTab(tabId, {
      action: ACTIONS.STREAM_ERROR,
      requestId,
      conversationId,
      error: aborted ? "生成已停止。" : (error?.message || "Request failed")
    });
  } finally {
    activeStreams.delete(requestId);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  ensureMenus();
});

chrome.runtime.onStartup.addListener(() => {
  ensureMenus();
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  handleContextMenu(info, tab);
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const action = message?.action;

  if (action === ACTIONS.USER_MESSAGE) {
    handleUserMessage(message, sender)
      .then(() => {
        sendResponse({ ok: true });
      })
      .catch((error) => {
        sendResponse({ ok: false, error: error?.message || "Failed to handle message." });
      });
    return true;
  }

  if (action === ACTIONS.STOP_STREAM) {
    const requestId = message?.requestId;
    const controller = activeStreams.get(requestId);
    if (controller) {
      controller.abort();
      activeStreams.delete(requestId);
    }
    sendResponse({ ok: true });
    return false;
  }

  if (action === ACTIONS.LOAD_SETTINGS) {
    loadSettings()
      .then((settings) => sendResponse({ ok: true, settings }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Load settings failed." }));
    return true;
  }

  if (action === ACTIONS.SAVE_SETTINGS) {
    saveSettings(message?.settings || {})
      .then((settings) => sendResponse({ ok: true, settings }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Save settings failed." }));
    return true;
  }

  if (action === ACTIONS.TEST_CONNECTION) {
    testConnection(message?.settings || {})
      .then((result) => sendResponse({ ok: true, result }))
      .catch((error) => sendResponse({ ok: false, error: error?.message || "Connection test failed." }));
    return true;
  }

  return false;
});
