// Генерация изображений GigaChat / Kandinsky.
//
// Особенность: GigaChat рисует не через /images/generations, а через
// function_call на инструмент text2image в обычном /chat/completions.
// Ответ второго запроса содержит ссылку на файл — в старом хосте это
// file_id в структуре, в новом (api.giga.chat) — тег <img src="FILE_ID" fuse="true"/>.
// Файл затем скачивается через GET /files/{id}/content.

import {
  getAccessToken,
  loadCaBundle,
  openRequest,
  readBodyBuffer,
  readJson,
} from "./credentials.js";
import { GigaChatError } from "./gigachat.js";

/** Модели, которые умеют рисовать через text2image. */
export const IMAGE_MODELS = [
  "GigaChat-3-Ultra",
  "GigaChat-3-Pro",
  "GigaChat-2-Max",
  "GigaChat-2-Pro",
];

const DEFAULT_IMAGE_MODEL = "GigaChat-3-Ultra";
const IMAGE_TIMEOUT_MS = 300_000;

function normalizeBaseUrl(baseUrl) {
  return String(baseUrl ?? "").replace(/\/+$/, "");
}

/**
 * Ищет id файла в ответе модели.
 * Порядок: структура (старый хост) → тег <img src="..."> (новый хост).
 */
function extractFileId(message) {
  // 1) старый формат: отдельное поле или вложенный объект
  const direct =
    message?.file_id ??
    message?.fileId ??
    message?.data?.file_id ??
    message?.attachments?.[0]?.file_id;
  if (typeof direct === "string" && direct.trim()) {
    return direct.trim();
  }

  // 2) новый формат: <img src="UUID" fuse="true"/>
  const text = typeof message?.content === "string" ? message.content : "";
  const match = text.match(/<img[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/i);
  if (match) {
    return match[1].trim();
  }

  // 3) на случай, если id пришёл как часть content без тега
  const bare = text.match(
    /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i,
  );
  return bare ? bare[0] : null;
}

/** Убирает служебные теги из текстa ответа, оставляя связный текст. */
function stripImageTags(text) {
  return String(text ?? "")
    .replace(/<img[^>]*>/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

async function chatOnce({ authKey, settings, model, messages, signal }) {
  const token = await getAccessToken(authKey, settings);
  const ca = loadCaBundle(settings);
  // Один запрос, как в рабочем образце: GigaChat 3 сама решает вызвать
  // text2image и сразу возвращает картинку тегом <img src="...">. Второй шаг
  // с ручной передачей function_call картинку НЕ возвращает — только текст.
  const payload = {
    model,
    messages,
    temperature: 0.7,
    function_call: "auto",
  };

  const response = await openRequest(
    `${normalizeBaseUrl(settings.apiBaseUrl)}/chat/completions`,
    {
      method: "POST",
      ca,
      insecureTls: settings.insecureTls,
      signal,
      timeoutMs: IMAGE_TIMEOUT_MS,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    },
  );

  if (response.statusCode !== 200) {
    const detail = await readJson(response, "GigaChat image").catch(() => undefined);
    throw new GigaChatError(
      detail?.message ??
        `GigaChat image request failed with HTTP ${response.statusCode}`,
      response.statusCode,
      detail,
    );
  }
  return await readJson(response, "GigaChat image");
}

/**
 * Рисует картинку и возвращает { buffer, mimeType, revisedPrompt }.
 */
export async function generateImage({
  authKey,
  settings,
  model,
  prompt,
  signal,
  onProgress,
}) {
  const resolvedModel = IMAGE_MODELS.includes(model) ? model : DEFAULT_IMAGE_MODEL;
  const userPrompt = String(prompt ?? "").trim();
  if (!userPrompt) {
    throw new GigaChatError("Пустой промпт для генерации изображения", 400);
  }

  onProgress?.("Запрашиваю изображение у GigaChat");

  const attempts = 3;
  let assistantMessage = {};
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    if (attempt > 1) {
      // GigaChat троттлит частые запросы — короткая пауза перед повтором.
      await new Promise((resolve) => setTimeout(resolve, 4000));
    }
    try {
      const response = await chatOnce({
        authKey,
        settings,
        model: resolvedModel,
        messages: [{ role: "user", content: userPrompt }],
        signal,
      });
      assistantMessage = response?.choices?.[0]?.message ?? {};
      if (extractFileId(assistantMessage)) {
        break;
      }
    } catch (error) {
      lastError = error;
    }
  }

  const fileId = extractFileId(assistantMessage);
  if (!fileId) {
    throw new GigaChatError(
      "GigaChat не вернул идентификатор изображения",
      502,
      { content: String(assistantMessage?.content ?? "").slice(0, 300) },
    );
  }

  onProgress?.("Скачиваю изображение");
  const token = await getAccessToken(authKey, settings);
  const ca = loadCaBundle(settings);
  const fileResponse = await openRequest(
    `${normalizeBaseUrl(settings.apiBaseUrl)}/files/${encodeURIComponent(fileId)}/content`,
    {
      method: "GET",
      ca,
      insecureTls: settings.insecureTls,
      signal,
      timeoutMs: IMAGE_TIMEOUT_MS,
      headers: { Authorization: `Bearer ${token}` },
    },
  );

  if (fileResponse.statusCode !== 200) {
    const detail = await readJson(fileResponse, "GigaChat file").catch(() => undefined);
    throw new GigaChatError(
      detail?.message ??
        `Не удалось скачать изображение (HTTP ${fileResponse.statusCode})`,
      fileResponse.statusCode,
      detail,
    );
  }

  const buffer = await readBodyBuffer(fileResponse, 32 * 1024 * 1024);
  if (buffer.length === 0) {
    throw new GigaChatError("GigaChat вернул пустой файл изображения", 502);
  }

  const contentType = String(
    fileResponse.headers?.["content-type"] ?? "image/jpeg",
  );
  return {
    images: [
      {
        buffer,
        mimeType: contentType.startsWith("image/") ? contentType : "image/jpeg",
        fileName: "image-1.jpg",
        revisedPrompt: stripImageTags(assistantMessage?.content) || userPrompt,
      },
    ],
    model: resolvedModel,
    fileId,
  };
}
