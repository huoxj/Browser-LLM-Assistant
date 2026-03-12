function normalizeBaseUrl(baseUrl) {
  return (baseUrl || "").replace(/\/+$/, "");
}

function buildHeaders(apiKey) {
  const headers = {
    "Content-Type": "application/json"
  };

  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  return headers;
}

function getDeltaContent(payload) {
  const choice = payload?.choices?.[0];
  if (!choice) {
    return "";
  }

  if (typeof choice?.delta?.content === "string") {
    return choice.delta.content;
  }

  if (typeof choice?.message?.content === "string") {
    return choice.message.content;
  }

  if (typeof choice?.text === "string") {
    return choice.text;
  }

  return "";
}

export async function streamChatCompletion({
  settings,
  messages,
  onChunk,
  signal
}) {
  const baseUrl = normalizeBaseUrl(settings.baseUrl);
  if (!baseUrl) {
    throw new Error("Base URL is required. Please configure it in extension options.");
  }

  const endpoint = `${baseUrl}/chat/completions`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: buildHeaders(settings.apiKey),
    body: JSON.stringify({
      model: settings.model,
      messages,
      temperature: Number(settings.temperature ?? 0.2),
      max_tokens: Number(settings.maxTokens ?? 700),
      stream: true
    }),
    signal
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`LLM request failed (${response.status}): ${errText.slice(0, 400)}`);
  }

  if (!response.body) {
    throw new Error("LLM stream did not return a readable body.");
  }

  const decoder = new TextDecoder();
  const reader = response.body.getReader();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || line.startsWith(":")) {
        continue;
      }

      if (!line.startsWith("data:")) {
        continue;
      }

      const data = line.slice(5).trim();
      if (!data || data === "[DONE]") {
        continue;
      }

      let payload;
      try {
        payload = JSON.parse(data);
      } catch {
        continue;
      }

      const delta = getDeltaContent(payload);
      if (delta) {
        onChunk(delta);
      }
    }
  }
}

export async function testConnection(settings) {
  const baseUrl = normalizeBaseUrl(settings.baseUrl);
  if (!baseUrl) {
    throw new Error("Base URL is required.");
  }

  const headers = buildHeaders(settings.apiKey);

  try {
    const modelsResponse = await fetch(`${baseUrl}/models`, {
      method: "GET",
      headers
    });

    if (modelsResponse.ok) {
      return { ok: true, message: "Connected successfully." };
    }
  } catch {
    // Continue with fallback check below.
  }

  const fallback = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model: settings.model,
      messages: [{ role: "user", content: "ping" }],
      max_tokens: 1,
      temperature: 0,
      stream: false
    })
  });

  if (!fallback.ok) {
    const text = await fallback.text();
    throw new Error(`Connection failed (${fallback.status}): ${text.slice(0, 300)}`);
  }

  return { ok: true, message: "Connected successfully." };
}
