const ACTIONS = {
  OPEN_CHAT: "OPEN_CHAT",
  USER_MESSAGE: "USER_MESSAGE",
  STREAM_CHUNK: "STREAM_CHUNK",
  STREAM_DONE: "STREAM_DONE",
  STREAM_ERROR: "STREAM_ERROR",
  STOP_STREAM: "STOP_STREAM",
  GET_PAGE_CONTEXT: "GET_PAGE_CONTEXT"
};

const CONTEXT_MODE = {
  EXPLAIN: "explain",
  TLDR: "tldr",
  CHAT: "chat"
};

const uiState = {
  host: null,
  shadowRoot: null,
  panel: null,
  launcher: null,
  messageList: null,
  input: null,
  sendButton: null,
  stopButton: null,
  status: null,
  conversationId: null,
  pendingRequestId: null,
  activeAssistantBubble: null,
  isStreaming: false
};

function makeId(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function currentSelectionText() {
  return (window.getSelection()?.toString() || "").trim();
}

function setStatus(text) {
  if (!uiState.status) {
    return;
  }
  uiState.status.textContent = text || "";
}

function scrollMessagesToBottom() {
  if (!uiState.messageList) {
    return;
  }
  uiState.messageList.scrollTop = uiState.messageList.scrollHeight;
}

function appendMessage(role, text) {
  if (!uiState.messageList) {
    return null;
  }

  const item = document.createElement("div");
  item.className = `bllm-msg bllm-msg-${role}`;

  const body = document.createElement("div");
  body.className = "bllm-msg-body";
  body.textContent = text || "";

  item.appendChild(body);
  uiState.messageList.appendChild(item);
  scrollMessagesToBottom();
  return body;
}

function setStreamingState(isStreaming) {
  uiState.isStreaming = isStreaming;
  if (uiState.sendButton) {
    uiState.sendButton.disabled = isStreaming;
  }
  if (uiState.stopButton) {
    uiState.stopButton.disabled = !isStreaming;
  }
}

function openPanel() {
  ensureWidget().then(() => {
    uiState.panel?.classList.remove("bllm-hidden");
    uiState.launcher?.classList.add("bllm-hidden");
    uiState.input?.focus();
  });
}

function closePanel() {
  if (!uiState.panel || !uiState.launcher) {
    return;
  }
  uiState.panel.classList.add("bllm-hidden");
  uiState.launcher.classList.remove("bllm-hidden");
}

function toggleMinimize() {
  if (!uiState.panel) {
    return;
  }
  uiState.panel.classList.toggle("bllm-minimized");
}

async function ensureWidget() {
  if (uiState.host) {
    return;
  }

  const host = document.createElement("div");
  host.id = "browser-llm-host";
  document.documentElement.appendChild(host);

  const shadowRoot = host.attachShadow({ mode: "open" });
  const cssText = await fetch(chrome.runtime.getURL("src/ui/floating-chat.css"))
    .then((res) => res.text())
    .catch(() => "");

  shadowRoot.innerHTML = `
    <style>${cssText}</style>
    <button class="bllm-launcher" title="Open Browser LLM">AI</button>
    <section class="bllm-panel bllm-hidden">
      <header class="bllm-header">
        <div class="bllm-title">Browser LLM</div>
        <div class="bllm-header-actions">
          <button class="bllm-icon-btn" data-action="minimize" title="最小化">_</button>
          <button class="bllm-icon-btn" data-action="close" title="关闭">x</button>
        </div>
      </header>
      <div class="bllm-status"></div>
      <div class="bllm-messages"></div>
      <footer class="bllm-composer">
        <textarea class="bllm-input" rows="2" placeholder="输入你的问题，Enter 发送"></textarea>
        <div class="bllm-composer-actions">
          <button class="bllm-btn bllm-btn-ghost" data-action="stop" disabled>停止</button>
          <button class="bllm-btn bllm-btn-primary" data-action="send">发送</button>
        </div>
      </footer>
    </section>
  `;

  uiState.host = host;
  uiState.shadowRoot = shadowRoot;
  uiState.panel = shadowRoot.querySelector(".bllm-panel");
  uiState.launcher = shadowRoot.querySelector(".bllm-launcher");
  uiState.messageList = shadowRoot.querySelector(".bllm-messages");
  uiState.input = shadowRoot.querySelector(".bllm-input");
  uiState.sendButton = shadowRoot.querySelector('[data-action="send"]');
  uiState.stopButton = shadowRoot.querySelector('[data-action="stop"]');
  uiState.status = shadowRoot.querySelector(".bllm-status");

  uiState.launcher.addEventListener("click", () => openPanel());
  shadowRoot.querySelector('[data-action="close"]').addEventListener("click", () => closePanel());
  shadowRoot.querySelector('[data-action="minimize"]').addEventListener("click", () => toggleMinimize());

  uiState.sendButton.addEventListener("click", () => {
    void submitUserInput({ mode: CONTEXT_MODE.CHAT });
  });

  uiState.stopButton.addEventListener("click", () => {
    if (!uiState.pendingRequestId) {
      return;
    }

    chrome.runtime.sendMessage({
      action: ACTIONS.STOP_STREAM,
      requestId: uiState.pendingRequestId
    });

    setStatus("已停止生成");
    setStreamingState(false);
  });

  uiState.input.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void submitUserInput({ mode: CONTEXT_MODE.CHAT });
    }
  });
}

async function submitUserInput({ mode, initialText = "", selectedText = "" }) {
  await ensureWidget();

  const inputText = (initialText || uiState.input.value || "").trim();
  if (!inputText || uiState.isStreaming) {
    return;
  }

  const finalSelectedText = (selectedText || currentSelectionText()).trim();
  const requestId = makeId("req");

  appendMessage("user", inputText);
  uiState.activeAssistantBubble = appendMessage("assistant", "");
  uiState.pendingRequestId = requestId;

  if (!initialText) {
    uiState.input.value = "";
  }

  setStatus("正在生成...");
  setStreamingState(true);

  chrome.runtime.sendMessage(
    {
      action: ACTIONS.USER_MESSAGE,
      requestId,
      conversationId: uiState.conversationId,
      userText: inputText,
      mode,
      selectedText: finalSelectedText
    },
    (response) => {
      if (chrome.runtime.lastError) {
        onStreamError(requestId, chrome.runtime.lastError.message || "扩展通信失败");
        return;
      }

      if (!response?.ok) {
        onStreamError(requestId, response?.error || "请求失败");
      }
    }
  );
}

function onStreamChunk(requestId, chunk) {
  if (!uiState.activeAssistantBubble || uiState.pendingRequestId !== requestId) {
    return;
  }

  uiState.activeAssistantBubble.textContent += chunk;
  scrollMessagesToBottom();
}

function onStreamDone(requestId) {
  if (uiState.pendingRequestId !== requestId) {
    return;
  }

  uiState.pendingRequestId = null;
  uiState.activeAssistantBubble = null;
  setStatus("");
  setStreamingState(false);
}

function onStreamError(requestId, error) {
  if (uiState.pendingRequestId !== requestId) {
    return;
  }

  if (uiState.activeAssistantBubble) {
    uiState.activeAssistantBubble.textContent = `[错误] ${error}`;
  }

  uiState.pendingRequestId = null;
  uiState.activeAssistantBubble = null;
  setStatus("请求失败");
  setStreamingState(false);
}

function normalizeText(text) {
  return (text || "").replace(/\s+/g, " ").trim();
}

function clampText(text, maxLen) {
  const normalized = normalizeText(text);
  if (normalized.length <= maxLen) {
    return normalized;
  }
  return `${normalized.slice(0, maxLen)}...`;
}

function extractMainText() {
  const candidates = [];
  const selectors = ["article", "main", "[role='main']", "section"];

  for (const selector of selectors) {
    document.querySelectorAll(selector).forEach((el) => {
      const text = normalizeText(el.innerText || "");
      if (text.length > 300) {
        candidates.push(text);
      }
    });
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => b.length - a.length);
    return candidates[0];
  }

  return normalizeText(document.body?.innerText || "");
}

function findNearbyText(selectedText) {
  const query = normalizeText(selectedText).toLowerCase();
  if (!query) {
    return "";
  }

  const blocks = Array.from(document.querySelectorAll("p, li, pre, blockquote, td"))
    .map((el) => normalizeText(el.innerText || ""))
    .filter((text) => text.length > 20 && text.length < 2000);

  if (blocks.length === 0) {
    return "";
  }

  const index = blocks.findIndex((item) => item.toLowerCase().includes(query.slice(0, 80)));
  if (index < 0) {
    return "";
  }

  const start = Math.max(0, index - 2);
  const end = Math.min(blocks.length, index + 3);
  return blocks.slice(start, end).join("\n\n");
}

function buildPageContext(payload) {
  const tokenBudget = Number(payload?.contextTokenBudget || 2400);
  const charBudget = Math.max(2000, tokenBudget * 4);
  const mode = payload?.mode || CONTEXT_MODE.CHAT;

  const selectedText = clampText(payload?.selectedText || currentSelectionText(), 1800);
  const description = clampText(
    document.querySelector('meta[name="description"]')?.content ||
      document.querySelector('meta[property="og:description"]')?.content ||
      "",
    600
  );

  const mainText = extractMainText();
  const nearbyText = selectedText ? clampText(findNearbyText(selectedText), 2200) : "";

  let mainSliceLength = Math.floor(charBudget * 0.85);
  if (mode === CONTEXT_MODE.EXPLAIN && selectedText) {
    mainSliceLength = Math.floor(charBudget * 0.55);
  }

  return {
    mode,
    url: location.href,
    title: document.title || "",
    description,
    selectedText,
    nearbyText,
    mainText: clampText(mainText, mainSliceLength),
    capturedAt: Date.now()
  };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  const action = message?.action;

  if (action === ACTIONS.OPEN_CHAT) {
    ensureWidget().then(() => {
      uiState.conversationId = message.conversationId || makeId("conv");
      openPanel();

      const mode = message.mode || CONTEXT_MODE.CHAT;
      const selectedText = (message.selectedText || "").trim();
      const initialPrompt = (message.initialPrompt || "").trim();

      if (initialPrompt) {
        void submitUserInput({
          mode,
          initialText: initialPrompt,
          selectedText
        });
      }
    });

    sendResponse({ ok: true });
    return false;
  }

  if (action === ACTIONS.STREAM_CHUNK) {
    onStreamChunk(message.requestId, message.chunk || "");
    sendResponse({ ok: true });
    return false;
  }

  if (action === ACTIONS.STREAM_DONE) {
    onStreamDone(message.requestId);
    sendResponse({ ok: true });
    return false;
  }

  if (action === ACTIONS.STREAM_ERROR) {
    onStreamError(message.requestId, message.error || "未知错误");
    sendResponse({ ok: true });
    return false;
  }

  if (action === ACTIONS.GET_PAGE_CONTEXT) {
    const context = buildPageContext(message || {});
    sendResponse({ ok: true, context });
    return false;
  }

  return false;
});
