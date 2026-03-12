import { ACTIONS, DEFAULT_SETTINGS } from "../shared/constants.js";

const nodes = {
  baseUrl: document.getElementById("baseUrl"),
  model: document.getElementById("model"),
  apiKey: document.getElementById("apiKey"),
  temperature: document.getElementById("temperature"),
  maxTokens: document.getElementById("maxTokens"),
  contextTokenBudget: document.getElementById("contextTokenBudget"),
  saveBtn: document.getElementById("saveBtn"),
  testBtn: document.getElementById("testBtn"),
  status: document.getElementById("status")
};

function setStatus(text, isError = false) {
  nodes.status.textContent = text;
  nodes.status.style.color = isError ? "#b91c1c" : "#334155";
}

function getSettingsFromForm() {
  return {
    baseUrl: nodes.baseUrl.value.trim(),
    model: nodes.model.value.trim(),
    apiKey: nodes.apiKey.value.trim(),
    temperature: Number(nodes.temperature.value || DEFAULT_SETTINGS.temperature),
    maxTokens: Number(nodes.maxTokens.value || DEFAULT_SETTINGS.maxTokens),
    contextTokenBudget: Number(nodes.contextTokenBudget.value || DEFAULT_SETTINGS.contextTokenBudget)
  };
}

function fillForm(settings) {
  nodes.baseUrl.value = settings.baseUrl ?? DEFAULT_SETTINGS.baseUrl;
  nodes.model.value = settings.model ?? DEFAULT_SETTINGS.model;
  nodes.apiKey.value = settings.apiKey ?? DEFAULT_SETTINGS.apiKey;
  nodes.temperature.value = String(settings.temperature ?? DEFAULT_SETTINGS.temperature);
  nodes.maxTokens.value = String(settings.maxTokens ?? DEFAULT_SETTINGS.maxTokens);
  nodes.contextTokenBudget.value = String(
    settings.contextTokenBudget ?? DEFAULT_SETTINGS.contextTokenBudget
  );
}

function sendRuntimeMessage(payload) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage(payload, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message || "Runtime message failed."));
        return;
      }
      resolve(response);
    });
  });
}

async function loadSettings() {
  const res = await sendRuntimeMessage({ action: ACTIONS.LOAD_SETTINGS });
  if (!res?.ok) {
    throw new Error(res?.error || "Load settings failed.");
  }

  fillForm(res.settings || DEFAULT_SETTINGS);
}

async function saveSettings() {
  const settings = getSettingsFromForm();
  setStatus("保存中...");

  const res = await sendRuntimeMessage({
    action: ACTIONS.SAVE_SETTINGS,
    settings
  });

  if (!res?.ok) {
    throw new Error(res?.error || "Save failed.");
  }

  setStatus("设置已保存");
}

async function testConnection() {
  const settings = getSettingsFromForm();
  setStatus("测试连接中...");

  const res = await sendRuntimeMessage({
    action: ACTIONS.TEST_CONNECTION,
    settings
  });

  if (!res?.ok) {
    throw new Error(res?.error || "Connection test failed.");
  }

  setStatus(res?.result?.message || "连接成功");
}

nodes.saveBtn.addEventListener("click", async () => {
  try {
    await saveSettings();
  } catch (error) {
    setStatus(error?.message || "保存失败", true);
  }
});

nodes.testBtn.addEventListener("click", async () => {
  try {
    await testConnection();
  } catch (error) {
    setStatus(error?.message || "连接失败", true);
  }
});

loadSettings().catch((error) => {
  setStatus(error?.message || "初始化失败", true);
});
