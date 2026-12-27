# Справочник: подробности устройства

Как устроена каждая часть проекта: для тех, кто меняет код. Держать в актуальном виде вместе с кодом.

## Стек
- Монорепо на npm workspaces: `server/`, `web/`, `shared/` (общие типы событий).
- TypeScript strict везде.
- Node.js 26 LTS (через nvm, версия в .nvmrc).
- server: Node.js + Socket.IO; он же отдаёт собранный фронтенд (web/dist). Порт 3000.
  Один Socket.IO-сервер на платформу и один namespace на все игры — `/rooms`: комнату определяет только код.
  `GET /health` — для healthcheck Docker и Uptime Kuma: `{"ok","db"}`, 503 если база не отвечает.
  Внутренний порт 9300 (`INTERNAL_PORT`, server/src/internal.ts, не публикуется через Cloudflare):
  `GET /status` → `{"rooms","roundsInProgress","playersOnline"}` для скриптов деплоя, `GET /metrics` — для
  Prometheus (см. «Метрики»).
- Логи: pino (server/src/logger.ts), JSON-строки в stdout (`docker logs party`); в dev (без
  `NODE_ENV=production`) — читаемые строки. `LOG_FORMAT=json|pretty`, `LOG_LEVEL` (по умолчанию info).
  Пишем старт/остановку, комнаты и раунды (код комнаты, числа, исход), ошибки. Никогда — имена, токены,
  локации, догадки, тексты игроков: logger.test.ts проводит раунд и проверяет это; ключи `name`, `token`,
  `sessionToken`, `ownerToken`, `text`, `question`, `answer` и др. ещё и скрываются (`[hidden]`).
  Логгер передаётся в createApp/registerRooms (`log`), в тестах по умолчанию молчит. console.* в server не используем.
- web: Vite + React, mobile-first (играют с телефонов).
- Телефон: в комнате экран не гаснет (Screen Wake Lock), есть манифест для «На экран Домой».
- «Как играть»: 5 карточек правил (web/src/games/spy/rules.ts `spyRules(mode, difficulty, online)`, экран web/src/room/HowToPlay.tsx):
  шпион (локации или слова), карточка, ход (вживую или онлайн), голосование, «Сложность «…»» (что видит шпион и
  как угадывает). В комнате под заголовком — её выбор («В этой комнате: Слова · Хардкор · Онлайн», `rulesLabel`). Сами не
  открываются никогда, только кнопкой «?» в углу любого экрана (работает и без связи). Текст — под режим и сложность комнаты (вне комнаты — «Локации», «Обычный»).
- Языки: русский, украинский, английский. Выбор — в «⚙️», хранится в `party:settings` (`lang`; null — не
  выбирали, тогда первый подходящий из языков телефона, иначе русский; `detectLang`). Словари: web/src/i18n/{ru,uk,en}.tsx
  (игра, настройки, ошибки), web/src/packs/texts и web/src/stats/texts (грузятся со своими страницами). `ru` задаёт
  набор строк (тип `Texts`), без какой-то строки другой язык не соберётся. В компонентах — `useT()`, `usePackTexts()`,
  `useStatsTexts()`; вне отрисовки — `getT()`. Числа — `count`/`plural` (ru, uk) и `countEn` (en) в i18n/plural.ts.
  Новый текст: добавить в три словаря. Тест texts.test.tsx: одинаковые ключи, нет кириллицы в экранах и английском.
  E2E идут на русском (`locale` в playwright.config.ts), языки — e2e/i18n.spec.ts.
- Перевод встроенных паков: каждый видит локации, роли, слова, категории и названия наборов на своём языке,
  свои паки — как написал автор. Телефон шлёт `lang` в room:create / join / resume, при смене языка в комнате —
  `player:setLang` (в ответ — названия наборов, комната приходит через `room:state`); нет языка или он неизвестен → русский.
  На сервере текст — `LocalText`: строка (одна на все языки) или `{ ru, uk, en }` (server/src/localText.ts: `textIn`,
  `canonical`, `allTexts`). Раунд и результат хранят `LocalText`, строкой он становится в `viewOf` (core/game.ts) — в браузер
  уходит только язык этого игрока. Догадка сверяется со всеми языками (`guessSecret`; вписанная — только буквы и
  цифры: «нью йорк» = «Нью-Йорк», `guessKey`). В базе — `canonical` (русское имя); страница статистики просит перевод: `/stats?lang=en`
  (`itemTranslator`). Локация из своего пака с именем встроенной считается той же и тоже переводится, её роли — нет.
- Личные настройки сайта: кнопка «⚙️» в углу каждой страницы (web/src/settings/SettingsButton.tsx), хранятся в
  браузере — localStorage `party:settings` = `{ theme, scheme, font, size, sound, vibration, lang }`. Темы: violet (обычная), newyear, ocean, sunset, neon;
  фон: auto (как на телефоне), light, dark. На `<html>` стоят `data-theme` и `data-scheme`, цвета — CSS-переменные в
  settings/themes.css; в остальных стилях цвета брать только из них. `web/public/theme-boot.js` ставит тему до первой
  отрисовки, чтобы не мелькала обычная (отдельный файл: встроенные скрипты запрещает CSP). Новая тема: id в `THEMES`
  (settings.ts), название в словарях (`site.themes`), цвета в themes.css — контраст проверит themes.test.ts. У новогодней ещё
  ёлка и снег на фоне (стоит на месте при prefers-reduced-motion).
- Шрифт и размер текста: `data-font` и `data-size` на `<html>`, стили — settings/fonts.css. Обычный и с засечками — шрифты
  телефона; Nunito (округлый), Caveat (рукописный), Handjet (пиксельный) лежат в settings/fonts (кириллица и латиница отдельно,
  лицензия OFL рядом и в public/font-licenses.txt), браузер качает их, только когда шрифт выбран. Новый шрифт: проверить, что в
  файле есть і, ї, є, ґ и все заглавные (у Pixelify Sans нет «П», «О», «І»). `assetsInlineLimit: 0` в vite.config.ts: иначе
  мелкий шрифт попал бы в CSS как `data:`, а его запрещает CSP. Размер (115 %, 130 %) меняет корневой размер, поэтому
  размеры текста писать только в rem, а ряды кнопок делать с переносом. Проверяет e2e/settings.spec.ts.
- Звуки и вибрация: web/src/sound. `cues.ts` — когда: `roomCue` (раунд начался, твой ход, итоги) сравнивает комнату до и после,
  `timerCue` — осталась минута, время вышло. Карточку эти функции не получают: звук у шпиона такой же, как у всех.
  `play.ts` — как: тоны Web Audio прямо в коде, без файлов. Браузер молчит до первого касания (`wakeSound` на каждом
  касании), до него сигнал просто пропускается. Переключатели `sound` (сначала выключен), `vibration` (включён) в «⚙️»; где вибрации нет (iPhone), нет и
  переключателя. Новый звук в другом файле уронит cues.test.ts: сначала подумать, не выдаст ли он шпиона. E2E — e2e/sounds.spec.ts.
- Иконки: исходник web/public/icon.svg; PNG (192, 512, maskable-512, apple-touch 180) отрисованы из него
  headless Chrome — при смене иконки перерисовать их.
- Тесты: Vitest. Логика игры — чистые функции (state, action) → state, без сокета внутри, покрыта тестами.
- Никакого HTML из текста игроков: его показывает React (экранирует сам). web/src/noRawHtml.test.ts падает, если в
  коде сайта есть `dangerouslySetInnerHTML`, `.innerHTML`, `insertAdjacentHTML`, `document.write`, `eval(` и т.п.
- Заголовки безопасности (server/src/securityHeaders.ts) — на каждом ответе, кроме самого Socket.IO:
  `Content-Security-Policy` (всё только со своего адреса, без `unsafe-inline`/`unsafe-eval`, `frame-ancestors 'none'`),
  `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` (в адресе — код комнаты). В dev страницу отдаёт
  Vite, там их нет. zod работает с `jitless` (shared/src/packs.ts): иначе он пробует `new Function`, и браузер пишет
  о нарушении. E2E берут `test` из e2e/phones.ts, а не из Playwright: он падает при любом нарушении CSP.
- Состояние комнат хранится в памяти процесса. SQLite (server/src/db) — для того, что должно жить дольше
  (паки, компании, статистика — этапы 5–7).
- Общее для всех игр: shared/src/room.ts (комната, игроки, вход, компания, общие события) и games.ts (список игр: id, адрес,
  число игроков; отсюда же маршруты сервера и сайта). Они ничего не берут из файлов игр: это проверяет server/src/sharedBoundaries.test.ts.
- Комната на сервере — server/src/core/rooms.ts: игроки, хост, связь, коды, компания. Правил игр ядро не знает и ничего не
  берёт из их папок (проверяет core/rooms.test.ts). Всё игровое — в одном поле `room.game`: `settings` (выбор хоста, у компании
  хранится в базе), `memory` (пока открыта комната; у «Шпиона» — номер раунда и копии своих паков), `state` (партия или её итоги,
  null — лобби).
- Игра для сервера — `GameDefinition` (server/src/core/game.ts): настройки, `canStart`, `start`, `reduce` (ход игрока, уход, время
  вышло), `deadline`, `lobbyView` и `view` (личная копия; `playerId = null` — зритель, без секретов). Игра получает только своё
  состояние и `GameContext`: игроки без токенов, хост, время, случайность. Ядро само проверяет хоста (`asHost`), впускает
  (`entryOf`: во время партии входа нет), убирает ушедшего и спрашивает игру, что дальше (`leaveRoom`), собирает копию для
  телефона (`viewOf`). «Шпион» — games/spy/definition.ts; правила — game.ts и settings.ts, состояние — state.ts, что видно
  игроку — view.ts. Тесты правил ходят через модуль (room.fixture.ts), как сокет.
- Соединения, рассылка и таймер — server/src/core/socket.ts (`registerRooms`), общие для всех игр. Статистика, логи и метрики раундов — `onChange` игры (games/spy/journal.ts).
  - Протокол: ход в любой игре — `game:action { type, … }`, разбирает его `parseMove` игры (у «Шпиона» — games/spy/moves.ts);
    не ход — `INVALID_ACTION`. `room:create` получает id игры (`UNKNOWN_GAME`, если такой нет). Состояние — общее сверху, игра с её
    `id` в `room.game`; общие экраны читают его как есть, экраны «Шпиона» — развёрнутым (`spyRoom` в shared/src/spy.ts).
  - Комнаты компаний открываются одной игрой («Шпион»): база хранит настройки одной игры (до задачи 29).
  - Таймер: после каждого изменения ядро берёт `deadline` игры, на комнату — один таймер. На один дедлайн приходит один `timeout`;
    сменился или исчез — старый таймер отменяется. У «Шпиона» дедлайна нет.
  - Связь: игра получает `playerOffline`, `playerReturned`, `playerLeft`, а в `GameContext` — `offlineSince` каждого игрока.
  - Пропавший держит место `RECONNECT_GRACE_MS` (5 минут). Если игра просит (`keepsPlaces`), место остаётся до конца партии, пока
    хоть кто-то на связи или пропал меньше 5 минут назад; нет никого — комната закрывается. «Шпион» не просит.
  - Проверяет это core/socket.test.ts на маленькой тестовой игре.
- Сайт: web/src/room/ — общее для всех игр: вход и возвращение в комнату (RoomApp.tsx), первый экран, лобби (код, QR, игроки,
  «Начать»), компания, соединение, часы сервера, сессия. Игра для него — `GameScreens` (web/src/room/game.ts): настройки в
  лобби, экраны партии и итогов, правила под «?», чего ждёт
  кнопка «Начать» (`startHint`), слова для отказов сервера (`errorText`), когда звучать (`cue`: только по тому, что видят все). «Шпион» —
  web/src/games/spy/screens.tsx. Общие файлы не знают ни одной игры: проверяет web/src/room/boundary.test.ts.
  - Список игр — web/src/games/index.ts: новая игра — своя папка и строка в нём (паспорт, имя, откуда грузить экраны). В комнате игру
    определяет `room.game.id`, а не адрес.
  - Экраны игры, «Мои паки» и статистика — отдельные файлы (web/src/part.ts), грузятся, когда нужны; экраны игры — сразу при открытии
    её страницы. Не загрузилось: сервер не отвечает (`/health`) — ждём и пробуем снова; отвечает, а файла нет (вышла новая версия) —
    страница перезагружается один раз (метка в sessionStorage, своя у каждой части), потом — сообщение и кнопка «Обновить».
    E2E — e2e/lazy-files.spec.ts.
- Код игры: shared/src/<игра>.ts (константы, типы и события самой игры), server/src/games/<игра>/ (чистая логика),
  web/src/games/<игра>/ (экраны).
- Скрипты из корня: `npm run dev` (сервер :3000 + Vite :5173, открывать http://localhost:5173/spy),
  `npm test`, `npm run typecheck`, `npm run build`, `npm run e2e`.
- E2E: Playwright, тесты в e2e/, конфиг playwright.config.ts. `npm run build && npm run e2e` — поднимает
  собранный сервер на :3200, четыре игрока в отдельных контекстах браузера проходят раунд и проверяют,
  что чужие карточки не приходят в браузер (spy-round), раунд в «Словах» (words-mode), хардкор (hardcore), «Чей ход» (turns), онлайн-раунд с лентой (online), компания (company), статистика компании (stats), на своём паке (lobby-packs),
  паки (packs), рестарт сервера (restart: поднимает СВОЙ сервер на :3210 с базой во временном файле, гасит его
  SIGTERM и поднимает снова), перезагрузка, обрыв связи и вторая вкладка посреди раунда (reconnect), уход хоста, обвинение мирного,
  «Ещё раунд» и «В лобби» (round-flow). Обрыв связи — `unreliableNetwork` в phones.ts: одного `setOffline` мало, открытый WebSocket он не рвёт. Локально — установленный Google Chrome, в CI — Chromium Playwright.

## CI
- .github/workflows/ci.yml — на каждый PR в main и push в main: `npm ci`, `npm audit --audit-level=high`, typecheck, тесты, сборка,
  затем E2E (при падении — отчёт Playwright в artifacts), затем Docker-образ + `scripts/smoke-test-image.sh` (запуск read-only, /health, внутренние /status и /metrics, /spy, Socket.IO, не root).
- В E2E браузер Playwright кэшируется (`actions/cache`, ~/.cache/ms-playwright, ключ — ОС + версия
  `@playwright/test`). Кэш есть — ставятся только системные библиотеки (`npx playwright install-deps chromium`),
  нет — `install --with-deps chromium`. На каждый из этих шагов 5 минут: зависшая загрузка падает сама, а не по
  лимиту job'а. Обновление Playwright = одна новая загрузка.
- На push в main проверенный образ публикуется в GHCR: `ghcr.io/mishaxok/party-games:latest` и `:sha-<7 символов>`.
- Смоук-тест можно гонять локально: `docker build -t party-games:ci . && scripts/smoke-test-image.sh party-games:ci`.
- Dependabot (.github/dependabot.yml): по понедельникам PR с обновлениями npm, GitHub Actions и базового образа;
  minor+patch — одним PR на экосистему, major — по одному; версии не моложе 3 дней. Мажорную версию Node
  (образ, `@types/node`, .nvmrc, engines) меняем вручную, вместе. Базовый образ в Dockerfile закреплён по
  хешу (`node:26-slim@sha256:…`) — Dependabot обновляет хеш. Major-обновления читать changelog перед слиянием.

## Защита от злоупотреблений
- server/src/guard.ts, лимиты — `LIMITS`. Считаем по адресу, только в памяти; сам адрес не попадает ни в лог, ни в базу.
  Адрес — `addressOf`: `CF-Connecting-IP` от Cloudflare, иначе адрес сокета; сеть IPv6 /64 считается одним адресом.
- Неверные коды: 30 за 10 минут, счёт общий для `room:join`, `room:resume` и страницы статистики. Дальше отказ и на
  верный код, иначе перебор можно продолжать. Игрок со своей сессией возвращается в комнату всегда.
- Новые комнаты: 20 за 10 минут с адреса и 1000 на весь сервер (`SERVER_FULL`). Компании: 20 в сутки. Паки: 100 новых
  в сутки (`PACK_LIMITS.newPacksPerDay`) плюс 30 изменений за 10 минут.
- Запросы к `/api/`: 300 в минуту. Соединения: 100 с адреса. Сообщения: 100 за 5 секунд с телефона, дальше отключаем.
  Сообщение Socket.IO — не больше 32 КБ.
- Отказы считает `party_blocked_total{kind}`; в логе — строка `too many requests, refused` не чаще раза в минуту на вид.
- Телефону — `TOO_MANY_TRIES`; сохранённую сессию он при этом не стирает.
- SQL: значения только через `?`. db/injection.test.ts падает, если вставить их в текст запроса.
- compose.yaml: 512 МБ памяти, 2 ядра, 200 процессов, лог до 30 МБ — чтобы атака на сайт не положила домашний сервер.
- E2E: каждый тест ходит со своего адреса (`homeHeaders` в e2e/phones.ts), иначе они упрутся в лимиты.

## Деплой
- Один образ: multi-stage Dockerfile, запуск не от root.
- compose.yaml: `container_name: party`, образ `ghcr.io/mishaxok/party-games:latest`, внешние сети `proxy` и
  `monitoring_default` (для Prometheus; без этой сети `docker compose up` упадёт), БЕЗ `ports` (cloudflared ходит на
  http://party:3000 внутри сети).
  Контейнер read-only; писать можно только в том `party-data` → /app/data (база).
- Сервер — это та же машина. Деплой pull-based: systemd-таймер (пользовательский, deploy/systemd/,
  ставится `deploy/install.sh`) каждые 5 минут запускает `scripts/deploy.sh`:
  pull из GHCR → если образ новый и комнат нет (`rooms` из внутреннего /status) → перезапуск и ожидание /health →
  не поднялся → откат на `party-games:last-good` (`LAST_GOOD_TAG`), этот образ больше не пробуется
  (~/.local/state/party-deploy/bad-image). Пока есть комнаты — деплой ждёт; `--force` — не ждать.
  Ждёт не дольше 3 часов (`FORCE_AFTER`, начало ожидания — в ~/.local/state/party-deploy/waiting-since),
  потом деплоит всё равно; в журнале и в Kuma будет «forced after N min».
- Остановка сервера (SIGTERM): всем телефонам в /spy уходит `server:restarting` (баннер «Сервер обновляется»),
  если кто-то онлайн — сервер ждёт 2 с (`SHUTDOWN_NOTICE_MS`) и только потом закрывается.
- Версии: после деплоя образ получает локальный тег `ghcr.io/mishaxok/party-games:sha-<7>`, порядок деплоев —
  в ~/.local/state/party-deploy/versions; хранятся 3 последние, остальные удаляются.
- Откат вручную (новая версия здорова по /health, но в игре что-то сломано): `scripts/rollback.sh`
  ставит версию, работавшую до текущей; `scripts/rollback.sh sha-abc1234` — конкретную (нет на машине —
  скачает из GHCR); `--list` — что хранится. Как restore.sh: без открытых комнат (`--force`), с подтверждением
  (`--yes`). Текущий образ попадает в bad-image с пометкой `rollback`: таймер его не вернёт (и Kuma не
  тревожит), следующий деплой — новый образ из main. Не поднялась старая версия — возвращает текущую.
- bad-image — список «образ причина» (`health-check` / `rollback`), последние 20.
- Всё, что скрипты трогают, переопределяется для тестов: `PARTY_CONTAINER`, `PARTY_SERVICE`, `PARTY_IMAGE`,
  `LAST_GOOD_TAG`, `XDG_STATE_HOME`, `COMPOSE_FILE`/`COMPOSE_PROJECT_NAME`, `KUMA_CONTAINER`. Тестовый
  прогон — только со своими значениями всех этих переменных, иначе он заденет боевой контейнер и теги.
- Логи деплоя: `journalctl --user -u party-deploy`. Таймер: `systemctl --user list-timers`.
- Таймеры запускают скрипты прямо из рабочей копии ~/projects/party-games (compose.yaml, scripts/*.sh):
  держать её на main; после изменения файлов из deploy/systemd — снова `deploy/install.sh`.
- scripts/lib.sh — общее для скриптов деплоя, отката, бэкапа и восстановления: `kuma_push` (отчёт в
  push-монитор Kuma), `take_lock`, `party_rooms` (число комнат из /status; для образов до внутреннего порта —
  из старого /health), настройки контейнера и образа, функции версий и bad-image.
- Разовая настройка сервера: `docker login ghcr.io` (токен GitHub только с read:packages),
  `sudo loginctl enable-linger $USER`, `deploy/install.sh` (ставит таймеры деплоя и бэкапа).
- Ручной деплой локального кода: `docker compose up -d --build` (таймер заменит его образом из main,
  как только в GHCR появится новый).
- Cloudflare Tunnel управляется из панели Zero Trust (токен): play.peresypkin.dev → http://party:3000.
- Никаких секретов в репозитории; .env всегда в .gitignore.

## Мониторинг
- Uptime Kuma (стек ~/homelab/monitoring, контейнер `uptime-kuma`, не в сети `proxy`), уведомления в Telegram.
- «Party: сайт» — HTTP(s) Keyword на https://play.peresypkin.dev/health, ключевое слово `"ok":true`:
  проверяет всю цепочку (Cloudflare → туннель → party).
- «Party: деплой» — Push-монитор. scripts/deploy.sh после каждого запуска шлёт ему up/down с причиной
  через `docker exec uptime-kuma curl …/api/push/<токен>`. Нет сигнала 15 минут или пришёл down
  (не скачался образ — истёк токен GHCR; откат) → уведомление.
- «Party: бэкап» — Push-монитор, отчёт от scripts/backup.sh (интервал 24 ч + повтор через час).
- Токены — в ~/.config/party-deploy/env (`KUMA_PUSH_TOKEN=...`, `KUMA_BACKUP_PUSH_TOKEN=...`), не в git.
- Prometheus и Grafana — в том же стеке ~/homelab/monitoring (свой локальный git-репозиторий ~/homelab, без remote;
  секреты — в monitoring/.env, он в .gitignore):
  - monitoring/prometheus/prometheus.yml — задание `party` → `party:9300` (каждые 15 с). Файл примонтирован
    отдельно: править на месте (не заменять файл), применить — `docker kill -s HUP prometheus`, проверить цели —
    `/api/v1/targets` у prometheus:9090 (из сети monitoring_default).
  - monitoring/grafana/provisioning/ — источник Prometheus (`uid: prometheus`) и провайдер дашбордов из файлов;
    alerting/ и plugins/ — пустые YAML, чтобы Grafana не писала ошибок. Применить — `docker restart grafana`.
  - monitoring/grafana/dashboards/party-games.json — дашборд «Party Games» (uid `party-games`): сервер up,
    комнаты, игроки, идущие раунды, начатые раунды по часам и режимам, победители и ошибки за период.
    В интерфейсе он не редактируется: правка — в JSON, коммит, Grafana перечитывает файл раз в минуту.

## Дальше: этапы 4–7 (docs/SPEC-v2.md)
Спецификация и уточнения к ней — docs/SPEC-v2.md; задачи — ROADMAP.md и issues (по milestone на этап).
Одна задача — одна ветка — один PR, закрывает свой issue.

### «Кто из нас?»: каркас поездки
Страница — /who, ссылок на неё на сайте пока нет. Правила — docs/SPEC-who.md, сейчас есть карточки `vote` и `hero` без очков.
- Сервер — server/src/games/who/: `definition.ts` (модуль), `trip.ts` (шаги, время, «Дальше», «Другой вопрос», обрывы связи),
  `plan.ts` (остановки, карточки, очередь героев), `settings.ts` (настройки и 18+), `view.ts` (что видит игрок), `moves.ts` (разбор
  ходов), `cards/` (по модулю на карточку: новая — файл и строка в `cards/index.ts`).
- Остановка: вступление → 3 `vote` → 2 `hero` → «остановка позади». У хода есть id шага: второе нажатие «Дальше» не листает два
  экрана (`STEP_OVER`, сайт молчит о нём).
- Время: `deadlineOf` — ближайшее из трёх: конец шага, 15 с ожидания пропавшего телефона, минута при меньше чем трёх на связи.
- Память комнаты (`memory`): показанные карточки и остановки, кто подтвердил 18+. Закрылась комната — забыта.
- «Другой вопрос»: герой тот же, прежний вопрос считается показанным, у каждого одна замена за поездку. Сколько подтвердили 18+
  и что вопрос заменили, видят все; кто — не уходит даже в трафик (protocol.test.ts).
- Компаний у игры пока нет (`companies` в паспорте, shared/src/games.ts): кнопки закрепления нет, сервер отвечает `NOT_IN_THIS_GAME`.
- Тесты: table.fixture.ts — стол с ручными часами, делает то же, что ядро; E2E — e2e/who-trip.spec.ts.
- Сайт — web/src/games/who/, тексты — в его `texts/`. Вопросы только на русском, остальное на трёх языках.

### Вопросы «Кто из нас?»
- Все тексты — content/who/content.ru.json, читает их только сервер (server/src/games/who/content.ts): при старте файл проверяется
  целиком, с ошибкой сервер не запускается и называет карточку и причину. На сайт тексты не попадают (e2e/content-secrets.spec.ts).
- docs/QUESTIONS.md — те же тексты для чтения, собирает скрипт. Поправил вопрос → `npm run content:questions` → коммит обоих файлов.
  `npm run content:check` (есть в CI) проверяет тексты по SPEC-who 10.3 и что QUESTIONS.md не устарел.
- Id карточки не меняем и не используем повторно, даже если карточку удалили. Формы, зависящие от пола, скрипт не ловит: читать глазами.

### Паки
- Сущность платформы, не только «Шпиона». Тип `locations` (у элемента 1–10 ролей) или `words`.
- Встроенные — content/packs/<id>.json (только чтение, id = имя файла, порядок — по имени файла), свои — в
  таблице `packs` (миграция 2; элементы — JSON, владелец — SHA-256 токена). Для игры выглядят одинаково:
  всё через `PackStore` (server/src/packs/store.ts: `builtIn`, `get`, `listOwned`, `create`, `update`,
  `remove`; менять/удалять может только владелец, встроенные — никто; ≤ 50 паков на владельца).
  У встроенных есть ещё `group` — заголовок в лобби (`PACK_GROUPS` в packLimits.ts, тексты — `settings.groups` в словарях) и
  `offByDefault`. Кнопки «Выбрать все / Снять все» — у всего списка и у каждой группы; если снять последние, остаётся первый набор.
  Встроенные проверяются той же схемой при старте, каждый язык отдельно: ошибка в файле, нет перевода или разное
  число ролей = сервер не запустится. `loadBuiltinPacks` даёт `{ ru, uk, en }`, в `PackStore` идёт русский.
- Без регистрации: владелец — браузер с секретным `ownerToken` (в базе только хэш). Галереи нет,
  делятся кодом (ниже). Текстовый формат (`# название`, `## категория`, `Элемент: роль, роль`) — для «Вставить списком».
- Схема и лимиты — zod в shared/src/packs.ts (`packInputSchema`, `checkPack`, `PACK_LIMITS`), проверяет сервер.
  Управление — HTTP API `/api/packs`, лимит по IP. Ошибки схемы — коды (`PackIssueCode`), слова к ним — на сайте (packs/texts, `problems`).
  Чтобы экспорт в текст и импорт давали тот же пак: в элементе и категории нет `:`, в роли нет `,`, элемент
  не начинается с `#`, без переносов строк; повторы (без учёта регистра, пробелов и ё/е — `textKey`) запрещены.
- Текст пака — shared/src/packText.ts: `parsePackText(text, { type?, lang? })` → `{ type, title, items (с номером
  строки), errors [{ line, code }], notes (убранные повторы), pack | null }`;
  `packToText(pack)` — обратно (название, элементы без категории, потом категории). Тип сам: есть роли →
  locations; вручную `words` — роли игнорируются, `locations` — строкам без ролей ошибка. Встроенные паки
  проходят «экспорт → разбор» без изменений (тест в server/src/packs/builtin.test.ts).
- HTTP API — server/src/packs/http.ts (типы ответов — в shared/src/packs.ts): `GET /api/packs` (свои),
  `GET|PUT|DELETE /api/packs/:id`, `POST /api/packs`. Владелец — заголовок `Authorization: Bearer <ownerToken>`
  (32 случайных байта base64url, 43 символа; другой формат → 401). Первый пак без токена → сервер выдаёт новый
  в ответе (`ownerToken`), браузер его хранит. Чужой/нет пака/встроенный → одинаково 404 `NOT_FOUND`.
  Ошибки: 400 `INVALID` + `issues`, 409 `TOO_MANY_PACKS`, 429 `RATE_LIMITED` (30 изменений за 10 мин с IP из
  `CF-Connecting-IP`, без него — адрес сокета; чтение не считается; сколько ждать — `Retry-After` и `retryAfter`
  в секундах, экран паков пишет «попробуй через N минут»), 413 > 256 КБ, 415 не `application/json`. В лог — только id пака и
  число элементов. В dev Vite проксирует `/api` на :3000. Смоук-тест образа создаёт пак через API.
- Код пака: колонка `packs.share_code` (миграция 6, уникальный индекс; NULL — не поделились). 4 буквы, как у
  комнат (server/src/codes.ts), но из crypto. `POST /api/packs/:id/share` — код (тот же, если уже есть), `DELETE` —
  отключить (потом будет новый); `GET /api/packs/shared/КОД` — только название, тип и размер, токен не нужен;
  `POST` туда же — своя копия (новый id, без кода; считается в 50 паков). Правка оригинала меняет то, что даёт код, но
  не готовые копии. От перебора: 20 неверных кодов за 10 минут с IP, дальше 429 даже на верный. Код в лог не пишется.
  Экран: SharePanel.tsx и AddByCode.tsx.
- Экран «Мои паки» — /packs (web/src/packs/, грузится лениво: zod и парсер не попадают в основной бандл).
  Токен — localStorage `packs:ownerToken` (web/src/packs/api.ts). Список своих; «Новый пак» и «Изменить»
  (на месте карточки) — один редактор PackEditor.tsx: форма по ячейкам — название, тип («Локации»/«Слова»),
  слова по одному или локации-карточки с ролями, категории по желанию (группы). Логика формы — чистые функции в
  draft.ts (`draftFromPack`, `draftToInput`, `checkDraft`, `addList`…): проверяет та же схема `checkPack`, её пути
  (`items.3.roles.0`) переводятся в ячейки, ошибки видны после первой попытки сохранить. Набранное, но не добавленное
  кнопкой, при сохранении добавляется само. При смене типа на «Слова» роли остаются в форме, но не сохраняются
  (предупреждение). «Вставить списком» — текстовый формат `parsePackText`, добавляет к тому, что есть, повторы
  пропускает. Выход без сохранения — с подтверждением. «Удалить пак» с подтверждением.
  Ссылка «Мои паки» — на главной «Шпиона». E2E — e2e/packs.spec.ts (все тесты с одного IP: помнить про
  лимит 30 изменений за 10 минут).
- Свои паки в лобби «Шпиона»: хост видит под встроенными наборами блок «Мои паки» (свои паки текущего режима из
  /api/packs, обновляется при возврате на вкладку; ссылка на /packs открывается в новой вкладке). Включение
  шлёт `room:addPack` `{ packId, ownerToken }`: сервер находит пак только по токену владельца (`listOwned`)
  и КОПИРУЕТ его в комнату (`room.game.memory`: `customSets` — локации, `customWordSets` — слова; вместе ≤
  `MAX_CUSTOM_SETS` = 10) — правки/удаление пака на раунд не влияют, повторное включение берёт свежую копию.
  Выключение — обычный `room:updateSettings`. Всем игрокам в `RoomView.customSets`/`customWordSets` — только id,
  название и размер. Раздача — из `roomCatalog(room, catalog)` (встроенные + свои); у шпиона повторы названий убраны.
  E2E — e2e/lobby-packs.spec.ts; общие помощники для игроков-телефонов — e2e/phones.ts.
- shared помечен `"sideEffects": false`: в сборку сайта попадает только то, что он импортирует (zod — только
  вместе с экранами паков). Не добавлять в shared код с побочными эффектами при импорте. Константы паков
  (`PACK_LIMITS`, `PACKS_API`, типы) — в shared/src/packLimits.ts без zod: их можно импортировать в
  основной бандл (лобби «Шпиона» импортирует web/src/packs/api.ts). Схемы — только в packs.ts.

### Режимы «Шпиона»
- «Локации» или «Слова» (`settings.mode`, переключатель в лобби). Выбор наборов у режимов свой
  (`locationSetIds`, `wordSetIds`): смена режима его не теряет; список текущего режима не бывает пустым.
  Каталог — `spyCatalog(packs)` (server/src/games/spy/content.ts): `sets` (локации) и `wordSets` (слова, у слова
  `category` = `## категория` или название пака). Встроенных паков слов 18, по 25 (Животные, Еда,
  Профессии, Предметы, Транспорт, Страны, Города мира, Виды спорта, Фильмы и мультфильмы, Супергерои и злодеи, Музыка, Бренды, Видеоигры;
  выключены в новой комнате, `offByDefault`: Clash Royale, Counter-Strike, Minecraft, Brawl Stars, Dota 2 — они для тех, кто играет);
  `also` у слова — другие имена, которые засчитываются, если шпион их впишет («Пудж» → Pudge, «калаш» → AK-47), игрокам не показываются; тест следит, чтобы слова и локации не повторялись между паками.
- «Слова»: у мирных на карточке слово (без ролей). В итогах `result.mode`, «Слово: …».
- Сложность (`settings.difficulty`: easy / normal / hard, по умолчанию normal). Что видит шпион — только
  `spyHint(mode, difficulty)` в shared/src/spy.ts (таблица SPEC 2.2): локации — лёгкий = список + категория,
  обычный = список, хардкор = ничего; слова — лёгкий = категория + список, обычный = категория, хардкор = ничего.
  У локаций и слов `category` = `## категория` или название пака. Раунд хранит всё (`category`, `choices` —
  все локации/слова выбранных наборов по алфавиту), а `cardFor` кладёт в карточку шпиона только разрешённое
  (`category`/`choices` или `null`). Есть список — догадка только из него; нет — шпион вписывает ответ
  (`game:action { type: 'guess', guess }`, ≤ `MAX_GUESS_LENGTH` = 60), сравнение через `textKey` (регистр, пробелы, ё/е).
  Попытка одна. Текст «что видит шпион» для лобби и правил — `spyHintText` (web/src/games/spy/rules.ts).
- «Чей ход» (всегда включён): в раунде `askerId` (кто спрашивает), `askedById` (кто спросил его) и `turns`
  [{ askerId, targetId, at }] — для статистики (этап 7; клиентам уходит только `turnCount`). Первым спрашивает
  `firstAskerId`. Спрашивающий шлёт `game:action { type: 'ask', targetId }` (`passTurn` в game.ts): только он
  (`NOT_YOUR_TURN`), не себе и не сразу в ответ (`INVALID_TARGET`). Ушёл спрашивающий — ход у следующего по
  списку; ушёл тот, кто спросил, — запрет снимается. Экран — web/src/games/spy/TurnPanel.tsx, E2E — e2e/turns.spec.ts.
- «Онлайн» (`settings.online`, по умолчанию false; в лобби — «Как играем: Вживую / Онлайн»). Спрашивающий шлёт
  ход `question { targetId, text }` (правила хода те же, что у `ask`; пока нет ответа — `AWAITING_ANSWER`),
  спрошенный — `answer { text }` (иначе `NOT_ASKED`); с ответом ход переходит к нему и пишется в `turns`.
  `ask` в онлайне и вопросы вживую → `NOT_IN_THIS_MODE`. Текст: 1…`MAX_MESSAGE_LENGTH` = 200 символов в одну
  строку (`cleanMessage`), не чаще раза в `MESSAGE_INTERVAL_MS` = 2 с от игрока (`TOO_FAST`), ≤ `MAX_FEED_ENTRIES`
  = 300 вопросов за раунд. Лента `round.feed` (кто, кого, вопрос, ответ; имена скопированы) уходит всем в
  `RoundInfo.feed` и `waitingForId`; живёт только в раунде — не в итогах, базе и логах (logger.test.ts проводит
  онлайн-раунд). Ушёл спрошенный — вопрос остаётся без ответа, спрашивающий спрашивает другого.
  Экран — web/src/games/spy/OnlinePanel.tsx (вместо TurnPanel): лента всем, спрашивающему — выбор игрока и поле вопроса,
  спрошенному — поле ответа (Enter — отправить). E2E — e2e/online.spec.ts.

### База
- SQLite через встроенный `node:sqlite` (server/src/db/database.ts): WAL, foreign_keys, busy_timeout 5 с.
  Файл — `DB_PATH`: по умолчанию data/party.db (в .gitignore), в Docker — /app/data/party.db на томе `party-data`.
  Тесты и E2E — `:memory:`.
- Схема — только миграциями: список в server/src/db/migrations.ts, версии 1, 2, 3… без пропусков,
  применённая версия — `PRAGMA user_version`. Каждая миграция в транзакции; упала — сервер не стартует.
  Миграции только ДОБАВЛЯЮТ (таблицы, колонки, индексы), уже выпущенные не меняем: тогда откат
  на старый образ работает со свежей базой (сервер лишь предупреждает в логе).
- `/health`: `{"ok","db"}`, 503 если база не отвечает.
- Бэкап: scripts/backup.sh по таймеру `party-backup.timer` (каждый день в 04:00, Persistent).
  В контейнере `VACUUM INTO` → /app/data/.backup-tmp.db → `PRAGMA integrity_check` → `docker cp` в
  ~/backups/party/party-ГГГГ-ММ-ДД_ЧЧММСС.db; хранятся 14 последних. Запуск вручную: `scripts/backup.sh`.
  Журнал: `journalctl --user -u party-backup`.
- Восстановление (вручную): `scripts/restore.sh ~/backups/party/party-….db`
  1. проверяет копию (integrity_check, есть схема) во временном контейнере из того же образа;
  2. отказывается, если есть открытые комнаты (`--force` — всё равно), спрашивает подтверждение (`--yes` — нет);
  3. останавливает party и сохраняет текущую базу в ~/backups/party/before-restore-….db (для отмены);
  4. подменяет файл на томе (старые -wal/-shm удаляет), запускает и ждёт `"db":true` в /health.
  Отменить: `scripts/restore.sh ~/backups/party/before-restore-….db`.
- deploy.sh, rollback.sh, backup.sh и restore.sh не работают с контейнером одновременно: общий замок (`flock`,
  ~/.local/state/party-deploy/lock). Деплой при занятом замке пропускает запуск, бэкап и восстановление ждут.
- Компания = постоянная комната с кодом и владельцем (`ownerToken`); игрок в ней — по имени без учёта регистра.

### Компании
- Хост в лобби закрепляет комнату (блок «Играете часто?», web/src/room/CompanyPanel.tsx): `room:pin { name, ownerToken? }`
  (`pinRoom` в core/rooms.ts: только хост, один раз, название 1…`MAX_COMPANY_NAME_LENGTH` = 30). Код компании = код
  комнаты (ссылки не меняются). Таблица `companies` (миграция 3: code, name, хэш токена, created_at; миграция 5:
  settings — JSON настроек комнаты или NULL), `CompanyStore` (server/src/companies/store.ts: `get`, `create`,
  `remove`, `saveSettings`; ≤ `MAX_COMPANIES_PER_OWNER` = 10 на владельца).
- Владелец — тот же токен, что у паков: server/src/owner.ts (`newOwnerToken`, `isOwnerToken`, `hashOwnerToken`),
  в браузере web/src/owner.ts (localStorage `packs:ownerToken` — старое имя ключа, не менять). Нет токена —
  сервер выдаёт новый в ответе на `room:pin`. Браузер шлёт токен в `room:join`, только нашему серверу.
- Комната компании живёт в памяти, пока в ней кто-то есть; закрылась — `room:join` по коду открывает её заново
  с сохранёнными настройками. Случайным комнатам коды компаний не выдаются. Хост — владелец, если он в комнате
  (`room.ownerId`; пришёл — становится хостом), иначе первый вошедший. Всем в `RoomView.company` — только название.
  В лог — только код комнаты (`room pinned as a company`), название — нет (logger.test.ts). E2E — e2e/company.spec.ts.
- Удаление: владелец в комнате (`RoomView.company.isOwner`) — «Удалить компанию» с подтверждением →
  `company:delete` (`unpinRoom`: только `room.ownerId`, иначе `NOT_OWNER`) → `CompanyStore.remove(code, хэш)`.
  Комната доигрывает как обычная; все вышли — код больше не работает (может достаться новой комнате).
  Статистика удаляется каскадом: ВСЕ таблицы компании ссылаются на `companies(code)` (или на таблицу, которая
  ссылается) с `ON DELETE CASCADE` — тест «the real schema» в server/src/companies/store.test.ts это проверяет.
- Настройки комнаты компании: `rememberSettings` в core/socket.ts пишет `room.game.settings` в `companies.settings`
  при каждом их изменении, при закреплении и при повторном открытии (не записалось — лог `settings not saved` и
  `party_errors_total{kind="settings_not_saved"}`, игра идёт дальше). При открытии — `restoreSettings` (games/spy/settings.ts,
  чистая функция): сохранённое не доверяем — неверное поле → по умолчанию, исчезнувшие наборы пропускаются, не
  осталось ни одного набора вида → наборы по умолчанию. Свои паки возвращаются только паки ВЛАДЕЛЬЦА компании
  (`PackStore.listOwnedByHash`), в свежей версии; пак, который принёс другой хост, не возвращается — та же граница,
  что у `room:addPack` (пак находит только токен его владельца). Удалённый пак просто выпадает.

### Статистика: таблицы (миграция 4, server/src/db/migrations.ts)
Пишутся только законченные раунды компаний (прерванные и раунды обычных комнат — нет). Всё висит на
`companies` через `ON DELETE CASCADE`: удалили компанию — удалилось всё (server/src/stats/schema.test.ts).
- `company_players` — игроки компании: `id`, `company_code`, `name` (как написал в последний раз), `name_key`
  (`playerKey(name)` в server/src/stats/players.ts: пробелы схлопнуты, без учёта регистра — в JS, потому что
  `lower()` в SQLite знает только латиницу). `UNIQUE (company_code, name_key)`: «Миша» и «миша» — один игрок.
- `rounds` — раунд: `mode`, `difficulty`, `online` (0/1), `item` (локация или слово), `category`, `spy_id` →
  company_players, `started_at`/`ended_at` (ISO, UTC), `duration_ms` (сколько шёл на самом деле), `winner`
  (spy/civilians), `outcome` (spy-caught, wrong-accusation, spy-guessed, spy-missed, no-decision), `spy_guess`
  (что назвал шпион; есть только при spy-guessed/spy-missed — следит CHECK).
- `round_packs` (`round_id`, `pack_id`, `title` — копия, пак могут изменить или удалить).
- `round_players` — кто играл (шпион тоже): `round_id`, `player_id`, `role` (роль мирного; у шпиона и в словах NULL).
- `votes` — итоговые голоса: `round_id`, `voter_id`, `suspect_id` (один голос на игрока, не за себя). Нет строки —
  не голосовал.
- `turns` — ходы по порядку: `round_id`, `seq` (1, 2, 3…), `asker_id`, `target_id`, `at_ms` (от начала раунда).
  Текстов вопросов и ответов нет и не будет.
- Индексы — под запросы статистики: раунды компании по времени, игрок → раунды, голоса против игрока, кого спрашивали.
- Новые таблицы статистики — тоже с `REFERENCES … ON DELETE CASCADE` (иначе упадёт тест «the real schema»).
- Запись: socket.ts `save()` сравнивает комнату до и после → `roundRecord(before, after, now)` (server/src/stats/record.ts,
  чистая: запись только если раунд компании закончился итогами; прерванный раунд, обычная комната — `null`) →
  `StatsStore.saveRound` (server/src/stats/store.ts) одной транзакцией (`transaction` в db/database.ts): игроки
  по имени (upsert, новое написание имени побеждает), раунд, паки, игроки, голоса, ходы. Ошибка — ничего не
  записано, игра идёт, в лог `round not saved`; успех — `round saved` с `roundId`.
  Для этого раунд хранит `startedAt`, `names` (имена всех, кому раздали: у ушедшего посреди раунда ходы с именем)
  и `packs`. Итоговые голоса — из `result.votes` (решающий голос есть только там).

- Запросы страницы статистики — server/src/stats/queries.ts (`createStatsQueries(db).companyStats(code)` →
  `CompanyStats` из shared/src/stats.ts): % побед шпиона (всего и `spies`), `detectives` (доля голосов мирного
  против настоящего шпиона), `suspects` (голосов против на раунд, LEFT JOIN), `items` (сложные/лёгкие: доля побед
  шпиона), `asked` (сколько раз спрашивали и доля, оконная функция). Рейтинги по доле — только при ≥ `MIN_SAMPLE` = 3
  случаях (HAVING). Каждый запрос объяснён по-русски в docs/STATS-SQL.md; тест следит, что SQL в документе совпадает
  с кодом. Тесты — на подготовленной «истории» из 5 раундов (queries.test.ts), цифры посчитаны в комментариях.

- API: `GET /api/companies/КОД/stats`, можно `?lang=uk|en` (server/src/stats/http.ts) → `{ company: { code, name }, stats }`; не компания или
  не код → 404 `NOT_FOUND`, не GET → 405. Видит любой, кто знает код (как и вход в комнату); неверные коды ограничены (см. «Защита от злоупотреблений»), 429 `RATE_LIMITED`.
  В лог — код и число раундов (`stats read`).
- Страница /spy/КОД/stats (web/src/stats/StatsPage.tsx, грузится лениво): итоги (раунды, % побед шпиона), «Лучшие
  шпионы», «Лучшие сыщики», «Под подозрением», «Сложные и лёгкие» (`hardestAndEasiest` в format.ts), «Кого
  спрашивают»; мало данных — «Пока мало данных: нужно хотя бы 3 …»; нет раундов — «Раундов пока нет» и «Играть».
  Ссылка «📊 Статистика компании» (StatsLink.tsx) — в лобби и на итогах комнаты-компании, в новой вкладке.
  E2E — e2e/stats.spec.ts.

### Метрики
- `GET /metrics` на внутреннем порту 9300 (не через Cloudflare), рядом с `/status`. Текстовый формат Prometheus
  0.0.4, написан вручную без prom-client (server/src/metrics.ts, отдаёт internal.ts):
  - `party_rooms`, `party_players_online`, `party_rounds_in_progress` — gauge, считаются в момент запроса;
  - `party_rounds_started_total{mode}`, `party_rounds_finished_total{mode,winner}` — counter, считаются там же, где
    логи «round started» / «round finished» (`spyJournal` в games/spy/journal.ts);
  - `party_errors_total{kind}`: `round_not_saved` (статистика не записалась), `settings_not_saved` (настройки
    компании не записались), `http_handler` (500 в app.ts).
- Метки — только из фиксированных списков (`mode`: locations/words, `winner`: spy/civilians, `kind`: см. выше),
  все сочетания сразу выводятся с нулями; чужое значение не считается. Коды комнат и имена в метки не попадают —
  это проверяет тест в internal.test.ts.
- Счётчики в памяти: после рестарта — с нуля (в PromQL — `increase()`/`rate()`).
- party подключён к сети monitoring_default: Prometheus ходит на http://party:9300/metrics. Цель Prometheus и
  дашборд Grafana — в ~/homelab (см. «Мониторинг»).

## Правила «Шпиона» (MVP)
- 3–10 игроков. Хост создаёт комнату: код из 4 букв, ссылка, QR. Вход по имени, без регистрации.
- Настройки хоста: длина раунда (6/8/10 мин), набор локаций.
- Мирные видят локацию + свою роль; шпион видит «Ты шпион» + то, что позволяет сложность (по умолчанию — список всех локаций).
  Карточка скрыта и видна, только пока палец держит её.
- Сервер выбирает, кто спрашивает первым, дальше ход передают нажатием («Чей ход»); таймер ведёт сервер
  (рассылает время окончания).
- Голосование за подозреваемого, решает большинство. Шпион в любой момент может угадать локацию.
- Экран итогов (кто шпион, локация, кто за кого голосовал) и кнопка «Ещё раунд».
- Переподключение: в localStorage (`party:session`) — код комнаты, playerId, секретный sessionToken и имя
  (`sessionToSave` в web/src/room/session.ts; у сессий, сохранённых раньше, имени нет). Старый ключ `spy:session` сайт ещё
  читает и сразу переносит на новый: обновление никого не выбрасывает (e2e/old-session.spec.ts).
  playerId публичный (его видят все), поэтому вернуться можно только с токеном; токен никогда не
  уходит другим игрокам. Обрыв связи ≠ выход: игрок остаётся (📵) 5 минут (RECONNECT_GRACE_MS),
  потом удаляется. «Выйти из комнаты» удаляет сразу и стирает сессию. Тот же игрок с другой
  вкладки/устройства забирает место, старая вкладка получает `session:ended`.
  Ссылка-приглашение в другую комнату важнее сохранённой сессии.
- Комната компании после рестарта: места больше нет (комнаты в памяти), но `room:resume` с кодом компании
  и именем впускает телефон заново, как `room:join` (общая `enterRoom` в core/socket.ts): комнаты нет — она
  открывается с сохранёнными настройками, есть — телефон добавляется новым игроком; телефон шлёт и
  `ownerToken`, так что владелец снова хост. Ответ — новые playerId и sessionToken, телефон их сохраняет.
  Так же — если игрока убрали после 5 минут без связи. Работает ВСЕГДА, без срока: старая сессия компании
  через неделю тоже вернёт в её комнату. Обычная комната — как раньше `ROOM_NOT_FOUND` («Комната закрылась»),
  сессия без имени — тоже. Имя уже занято — `NAME_TAKEN`. В лог — только код (`came back into a company room
  as a new player`).
- Локации свои (не из Spyfall): встроенные паки content/packs/*.json, 8 по 10: Город, Отдых, Необычное, Работа (включены
  в новой комнате) и Путешествия, Учёба, Спорт, Фантастика и сказки (`offByDefault`: хост включает сам).
  Почему не все сразу: на карточке шпиона без прокрутки помещается 40 локаций, и угадать из 80 намного труднее. Формат: `{ "type": "locations", "title": { ru, uk, en },
  "items": [{ "text": { ru, uk, en }, "roles": { "ru": [7 ролей], "uk": […], "en": […] } }] }`, роли — в одном порядке. Новые локации сверять со Spyfall (1 и 2).
  «Шпион» собирает из паков свой каталог (server/src/games/spy/content.ts, `spyCatalog`); набор = пак.
  Тест следит за 7 разными ролями у встроенных и уникальностью названий. Клиентам уходят только названия
  наборов и число локаций, без ролей. Хост может добавить свои паки (см. «Паки»).
- Длинный список на карточке шпиона (когда не помещается) листает тот же палец, что её держит (RevealCard.tsx): пол-экрана движения —
  весь список. Тест — e2e/long-list.spec.ts.
- Настройки по умолчанию: «Локации», сложность «Обычный», раунд 8 мин, включены все наборы без `offByDefault` (40 локаций, слова без паков отдельных игр). Менять может только хост (проверяет сервер).
- Раздача: локация — случайная из выбранных наборов, шпион — любой игрок (хост тоже). Роли мирных разные,
  повторяются только если мирных больше 7. Сервер шлёт каждому игроку личную копию состояния:
  чужие карточки и имя шпиона в браузер не попадают.
- Таймер: сервер при старте задаёт `endsAt` (время сервера), телефоны считают отсчёт сами.
  Часы телефона поправляются через `clock:sync` (по самому быстрому из 3 замеров).
  Первого спрашивающего сервер выбирает случайно среди всех игроков, шпион тоже возможен.
- Голосование: в любой момент раунда, против любого, кроме себя; голос можно сменить/забрать.
  Большинство = больше половины всех игроков (шпион тоже голосует). Набралось — раунд окончен:
  обвинили шпиона → мирные победили, мирного → шпион победил. До итогов видно только число голосов.
- Шпион угадывает локацию из своего списка, попытка одна: угадал → шпион победил, нет → мирные.
  Кнопку видят все (иначе подглядевший поймёт, кто шпион); мирному она отвечает «Ты не шпион».
- Время вышло — голосование продолжается. Хост может закончить раунд без решения → победа шпиона.
- Итоги: победитель и причина, шпион, локация, кто за кого голосовал. Хост: «Ещё раунд» (те же
  настройки) или «В лобби». Во время итогов в комнату можно войти.
- Во время раунда нельзя войти в комнату и менять настройки. Ушёл шпион или осталось <3 игроков — раунд
  прерывается без итогов (возврат в лобби). Ушёл игрок — его голос и голоса против него снимаются.