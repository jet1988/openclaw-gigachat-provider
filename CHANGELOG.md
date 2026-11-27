# Changelog

## 0.2.0 — 2026-11-27

**Один провайдер `gigachat` теперь закрывает и текст, и генерацию изображений.**

- Новый модуль `lib/image.js`: провайдер изображений через GigaChat 3.
- Зарегистрирован `api.registerImageGenerationProvider` с id `gigachat`.
- Модели изображений: `GigaChat-3-Ultra` (по умолчанию), `GigaChat-3-Pro`,
  `GigaChat-2-Max`, `GigaChat-2-Pro`.
- Рабочий протокол: один запрос с `function_call: "auto"` **без** блока `functions`.
  Модель сама вызывает `text2image` и возвращает `<img src="UUID" fuse="true"/>`.
  Двухшаговый протокол (`functions` → ручной `function_call` с `functions_state_id`)
  картинку не возвращает — проверено на живом API.
- Скачивание файла через `GET /files/{id}/content`.
- **Исправлено:** бинарные данные ответа читались через `.toString("utf8")`, из-за чего
  JPEG-заголовок `\xff\xd8\xff\xe0` превращался в символы замены `\xef\xbf\xbd`.
  Файл получался нужного размера, но невалидным. Добавлен `readBodyBuffer()`;
  `readBody()` остался обёрткой для текстовых ответов.
- 3 попытки с паузой 4 с: GigaChat троттлит частые запросы.
- `contracts.imageGenerationProviders: ["gigachat"]` в манифесте плагина.

## 0.1.1 — 2026-11-17

- Убрана незадействованная npm-публикация из метаданных и README.
- `clawhubSpec` указывает на владельца и имя пакета.
- Версия GitHub-тега синхронизирована с пакетом.

## 0.1.0 — 2026-11-17

Первый публичный релиз.

- Провайдер `gigachat` для OpenClaw с бесплатными моделями `GigaChat-3-Ultra`,
  `GigaChat-2-Max`, `GigaChat-2-Pro` и `GigaChat-2`.
- OAuth-токен GigaChat с автоматическим обновлением.
- TLS по сертификатам НУЦ Минцифры, bundled CA.
- Встроенный OpenAI-совместимый мост на `127.0.0.1:18080`.
- Поддержка tool calling: `tools` ⇄ `functions`, `tool_calls` ⇄ `function_call`, SSE.
- Нормализация JSON-схем инструментов под требования GigaChat.
- Очередь запросов для тарифа физлиц с одним потоком.
