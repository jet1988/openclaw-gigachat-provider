# GigaChat Provider для OpenClaw

> **Форк.** Основа — [vadimau/openclaw-gigachat-provider](https://github.com/vadimau/openclaw-gigachat-provider)
> (автор Vadim Abrosimov, MIT).

Провайдер `gigachat` для OpenClaw: бесплатные модели GigaChat по тарифу `GIGACHAT_API_PERS`,
агентский режим с инструментами и **генерация изображений** — всё через один провайдер.

## Что добавлено в форке

Оригинал умеет только текст. Здесь добавлено рисование.

- Отдельный image-плагин не нужен: тот же `gigachat` рисует и общается.
- Модели изображений: `GigaChat-3-Ultra` (по умолчанию), `GigaChat-3-Pro`,
  `GigaChat-2-Max`, `GigaChat-2-Pro`.
- Один ключ авторизации, один OAuth-токен, один плагин в конфиге.
- Исправлено чтение бинарных ответов: раньше скачанный JPEG портился
  (подробности в [CHANGELOG](CHANGELOG.md)).

Новые файлы: `lib/image.js` (провайдер изображений). Изменены: `index.js`,
`openclaw.plugin.json`, `lib/credentials.js`.

## Модели

| Модель | ID | Контекст | Бесплатная квота |
| --- | --- | --- | --- |
| GigaChat 3 Ultra | `gigachat/GigaChat-3-Ultra` | 128 000 | 50 млн токенов |
| GigaChat 2 Max | `gigachat/GigaChat-2-Max` | 128 000 | 25 млн токенов |
| GigaChat 2 Pro | `gigachat/GigaChat-2-Pro` | 128 000 | 40 млн токенов |
| GigaChat 2 Lite | `gigachat/GigaChat-2` | 128 000 | 250 млн токенов |

Квоты действуют 12 месяцев с момента получения доступа (freemium для физлиц).

## Установка

Из ClawHub:

```bash
openclaw plugins install clawhub:jet1988/openclaw-gigachat-provider
```

Из GitHub:

```bash
openclaw plugins install git:github.com/jet1988/openclaw-gigachat-provider
```

Проверка после установки:

```bash
openclaw plugins inspect gigachat --runtime --json
curl http://127.0.0.1:18080/health
openclaw models list --provider gigachat --json
```

## Ключ доступа

Ключ берётся в личном кабинете [developers.sber.ru](https://developers.sber.ru/) после
создания приложения GigaChat API. Подходят оба варианта:

- готовая строка «Ключ авторизации» (Base64 от `Client ID:Client Secret`);
- пара `Client ID` и `Client Secret` — плагин сам закодирует их в Base64.

### В настройках плагина (рекомендуется)

`~/.openclaw/openclaw.json`:

```json
{
  "plugins": {
    "entries": {
      "gigachat": {
        "enabled": true,
        "config": {
          "port": 18080,
          "localToken": "gigachat-local",
          "scope": "GIGACHAT_API_PERS",
          "authKey": "ВАШ_КЛЮЧ_АВТОРИЗАЦИИ"
        }
      }
    }
  }
}
```

Вместо `authKey` можно указать `clientId` и `clientSecret`.

### Переменные окружения

Если удобнее хранить секрет вне конфига:

- `GIGACHAT_AUTH_KEY` — ключ авторизации;
- `GIGACHAT_CLIENT_ID` и `GIGACHAT_CLIENT_SECRET` — пара клиента;
- `GIGACHAT_SCOPE` — по умолчанию `GIGACHAT_API_PERS`;
- `GIGACHAT_BRIDGE_PORT` — порт моста;
- `GIGACHAT_CA_FILE` — дополнительный CA-bundle;
- `GIGACHAT_INSECURE_TLS=1` — отключить проверку TLS (только для отладки).

## Настройка моделей

Подключение провайдера к мосту плагина:

```json
{
  "models": {
    "providers": {
      "gigachat": {
        "baseUrl": "http://127.0.0.1:18080/v1",
        "api": "openai-completions",
        "apiKey": "ВАШ_КЛЮЧ_АВТОРИЗАЦИИ",
        "timeoutSeconds": 300,
        "models": [
          { "id": "GigaChat-3-Ultra", "name": "GigaChat 3 Ultra" }
        ]
      }
    }
  }
}
```

Если ключ уже в `plugins.entries.gigachat.config.authKey`, в `apiKey` можно поставить
любое непустое значение — мост возьмёт ключ из настроек плагина.

### Текст

Основная модель или fallback:

```json
{
  "agents": {
    "defaults": {
      "model": {
        "primary": "opencode-go/deepseek-v4.1-flash",
        "fallbacks": ["gigachat/GigaChat-3-Ultra"]
      }
    }
  }
}
```

Для отдельного агента:

```json
{
  "agents": {
    "list": [
      { "id": "ruslan", "name": "Ruslan", "model": "gigachat/GigaChat-2-Pro" }
    ]
  }
}
```

Или переключить основную модель:

```bash
openclaw models set gigachat/GigaChat-3-Ultra
```

### Изображения

```json
{
  "agents": {
    "defaults": {
      "mediaModels": {
        "image": {
          "primary": "gigachat/GigaChat-3-Ultra",
          "fallbacks": ["gigachat/GigaChat-2-Max"]
        }
      }
    }
  }
}
```

Генерация:

```js
await api.runTool("image_generate", {
  model: "gigachat/GigaChat-3-Ultra",
  prompt: "Флакон духов на мраморном постаменте, мягкий дневной свет",
});
```

Размер изображения — 1024×1024, формат JPEG.

## Проверка без OpenClaw

```bash
curl -s http://127.0.0.1:18080/v1/chat/completions \
  -H "Authorization: Bearer ВАШ_КЛЮЧ_АВТОРИЗАЦИИ" \
  -H "Content-Type: application/json" \
  -d '{"model":"GigaChat-2","messages":[{"role":"user","content":"Столица России?"}],"stream":false}'
```

Ожидаемый ответ — JSON в формате OpenAI с `choices[0].message.content = "Москва"`.

## Ограничения

- В GigaChat передаётся только текст: картинки и аудио **на вход** не поддерживаются.
  Генерация изображений — отдельная возможность, она работает.
- У физлиц доступен один поток, поэтому мост ставит запросы в очередь по ключу.
- Параллельные вызовы инструментов не поддерживаются: GigaChat v1 принимает один
  `function_call` за сообщение. При нескольких `tool_calls` мост разворачивает их в
  последовательные сообщения.
- История вызовов инструментов хранит `functions_state_id` в памяти процесса. После
  перезапуска Gateway старые tool-call сообщения могут потерять состояние; новые
  запросы продолжают работать.

## Диагностика

| Симптом | Причина и решение |
| --- | --- |
| `401 Unauthorized` | Неверный или просроченный ключ. Проверьте `authKey` / `apiKey`, scope `GIGACHAT_API_PERS`. |
| `402 Payment Required` | Бесплатная квота исчерпана. Нужен платный пакет или другой аккаунт. |
| `429 Too Many Requests` | Превышен лимит потоков (у физлиц — один). Мост уже сериализует запросы; проверьте другие процессы. |
| `422 Invalid params: system message must be the first message` | В истории несколько системных сообщений. Плагин склеивает их в одно; сообщите, если ошибка повторяется. |
| `EADDRINUSE` | Порт 18080 занят. Измените `plugins.entries.gigachat.config.port` и `models.providers.gigachat.baseUrl`. |
| `CERTIFICATE_VERIFY_FAILED` | Не загрузился CA Минцифры. Проверьте папку `certs/`, при необходимости задайте `caFile`. |
| Инструменты не вызываются | Проверьте `compat.supportsTools: true` у моделей и что модель поддерживает функции (все четыре поддерживают). |

Логи моста пишутся в лог плагина с префиксом `[gigachat]`.

## Структура

```
openclaw-gigachat-provider/
├── index.js                 # регистрация провайдеров текста и изображений
├── openclaw.plugin.json     # манифест, модели, схема настроек
├── package.json
├── lib/
│   ├── credentials.js       # OAuth-токен, TLS, HTTP-запросы
│   ├── gigachat.js          # клиент GigaChat
│   ├── image.js             # генерация изображений
│   ├── models.js            # список бесплатных моделей
│   ├── server.js            # локальный OpenAI-совместимый мост
│   ├── settings.js          # настройки плагина
│   └── transform.js         # tools ⇄ functions и SSE
└── certs/                   # Russian Trusted Root CA и Sub CA
```

## Как это работает

GigaChat отдаёт OpenAI-совместимый API, но с тремя отличиями:

1. Авторизация по OAuth-токену на 30 минут (`ngw.devices.sberbank.ru`), а не по статическому ключу.
2. TLS-цепочка подписана сертификатами НУЦ Минцифры, которых нет в стандартном хранилище Node.
3. Инструменты и стрим используют формат `functions` / `function_call`, а аргументы
   функции приходят объектом, а не JSON-строкой.

Плагин поднимает локальный мост на `127.0.0.1:18080` и переводит запросы туда и обратно:

```
OpenClaw ──OpenAI API──▶ 127.0.0.1:18080 ──GigaChat API──▶ api.giga.chat
                              ├─ OAuth-токен и его обновление
                              ├─ TLS по сертификатам Минцифры
                              ├─ tools ⇄ functions, tool_calls ⇄ function_call
                              └─ SSE-стрим в формате OpenAI
```

Мост работает только на loopback и не требует Python, gpt2giga или отдельных процессов.

## Лицензия

MIT — см. [LICENSE](LICENSE).
