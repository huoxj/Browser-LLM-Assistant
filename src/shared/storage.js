import { DEFAULT_SETTINGS, STORAGE_KEYS } from "./constants.js";

export async function loadSettings() {
  const result = await chrome.storage.local.get(STORAGE_KEYS.SETTINGS);
  return {
    ...DEFAULT_SETTINGS,
    ...(result[STORAGE_KEYS.SETTINGS] || {})
  };
}

export async function saveSettings(nextSettings) {
  const merged = {
    ...DEFAULT_SETTINGS,
    ...nextSettings
  };
  await chrome.storage.local.set({
    [STORAGE_KEYS.SETTINGS]: merged
  });
  return merged;
}

export async function loadConversations() {
  const result = await chrome.storage.local.get(STORAGE_KEYS.CONVERSATIONS);
  return result[STORAGE_KEYS.CONVERSATIONS] || {};
}

export async function saveConversations(conversations) {
  await chrome.storage.local.set({
    [STORAGE_KEYS.CONVERSATIONS]: conversations
  });
}
