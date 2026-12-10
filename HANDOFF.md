# HANDOFF — состояние работы над ZooBrooAdmin

> Живой документ для передачи контекста между чатами и сессиями.
> **Новый чат:** прочитай этот файл целиком перед началом работы.
> **В конце сессии:** обнови разделы «Текущая задача», «Следующие шаги», «Журнал сессий».

Последнее обновление: 2026-12-10

---

## 0. Рабочие репозитории: только эти два

| Репозиторий | Путь | Роль |
|---|---|---|
| ZooBrooAdmin | `C:\Users\ssbor\Documents\GitHub\ZooBrooAdmin` | админка, редактор карты (этот репозиторий) |
| ZoobrooClient | `C:\Users\ssbor\Documents\GitHub\ZoobrooClient` | клиент для посетителей, только просмотр |

**Вся работа ведётся только в этих двух репозиториях.** Код, данные и контекст берутся только из них, и изменения вносятся только в них. Любые другие папки и проекты, как бы они ни назывались, считаются **устаревшими**. С ними не работаем и проект с ними не связываем.

---

## 1. Цели проекта

### Видение продукта (подтверждено владельцем 2026-12-02)
- **ZooBroo — один продукт интерактивных карт, который продаём многим зоопаркам.** Для каждого зоопарка меняется только наполнение: карта, иконки, тексты, фото, языки, цвета и т. д. Особых функций под отдельный зоопарк не делаем: всё, чем зоопарки отличаются, задаётся данными и настройками, а не кодом.
- **Позиционирование:** продукт работает как приложение зоопарка, но доступнее для посетителя. Ничего не нужно скачивать из магазина: сканируешь QR-код и видишь карту и себя на ней (GPS).
- **Пилот: Zoo Osnabrück.** Первый зоопарк, который согласился работать с нами. План: доделать продукт, наполнить Firebase данными Оснабрюка, тестировать вместе с зоопарком и собирать их фидбек.
- **После пилота** предлагаем другим зоопаркам тот же готовый продукт с их наполнением.

Этот репозиторий — **админка** (редактор карты).

### Связанный репозиторий: клиент для посетителей
**`C:\Users\ssbor\Documents\GitHub\ZoobrooClient`** — клиентская версия карты, только просмотр, для посетителей зоопарка. Карту для неё готовит эта админка.
- Стек: React, TS, Leaflet, PWA (офлайн), статический сайт без редактора и авторизации. Dev-сервер на порту 5174.
- Данные из админки забирает командой `npm run sync:admin`, запускаемой **в клиенте**. Скрипт читает `ZooBrooAdmin/public/startup-template.json` и через Vite SSR загружает из админки `src/domain/models.ts` (`MapProjectSchema`) и `src/application/publishing.ts` (`buildPublishedSnapshot`). Затем он строит опубликованный снимок, выносит ассеты в отдельные файлы, режет тайлы и пишет указатель версии. Саму админку скрипт не меняет, но ему нужны установленные `node_modules` админки.
- **Следствие:** изменения в `MapProjectSchema`, `buildPublishedSnapshot`, `src/public-contract/` и формате `startup-template.json` влияют на клиент. Правки, которые видны только в IndexedDB браузера, в клиент не попадают: сначала нажми «Als Startvorlage» в админке (кнопка есть только в dev-режиме).
- **Цепочка админка → клиент:** админка (dev) → «Als Startvorlage» → `public/startup-template.json` → в клиенте `npm run sync:admin` → `public/data/manifest.json` + `public/data/versions/<sha>/map.json`. Проверено 2026-12-03.
- Если `sync:admin` падает с `EPERM ... rename manifest.json.tmp`, файл держит запущенный dev-сервер клиента (5174): останови его и повтори.
- В клиенте `src/public-contract/` — копия `src/public-contract/` админки. Менять контракт нужно согласованно в обоих репозиториях.
- У клиента свои `HANDOFF.md` и `CLAUDE.md`. Когда задача затрагивает контракт или публикацию, прочитай и их.
- Dev-серверы: админка на http://127.0.0.1:5173, клиент на http://127.0.0.1:5174. В `.claude/launch.json` админки есть конфиги `dev` и `client`.

### Долгосрочная цель
Перевести админку с локального IndexedDB-бэкенда на Firebase (Auth, Firestore, Storage, Callable Function для публикации, Hosting), с изоляцией по `zooId` и подписками (Stripe/Paddle).
Подробно: [docs/PUBLISHING_ARCHITECTURE.md](docs/PUBLISHING_ARCHITECTURE.md), [FIREBASE_MIGRATION.md](FIREBASE_MIGRATION.md).

### Ближайшие цели
- [ ] Доделать продукт до пилотного состояния (план в разделе 3).
- [ ] GPS: показывать посетителя на карте.
- [ ] Поднять Firebase и перевести на него админку и клиент.
- [ ] Наполнить Firebase данными Zoo Osnabrück.
- [ ] Пилотное тестирование с Zoo Osnabrück и сбор фидбека.

---

## 2. Текущая задача

**Проверено владельцем вживую (2026-12-07):** создание зоопарка (вариант Б), загрузка подложки, публикация, карта на `zoobros-dev.web.app/{slug}`, установка PWA на компьютер и на телефон — работает (первая неудачная установка на телефоне была из-за плохого интернета). По его замечанию добавлен индикатор публикации: кнопка в верхней панели показывает «Wird veröffentlicht …» с вращающимся значком и не нажимается повторно, пока работает `publishMap` (`App.tsx` `publishing`, `.spin` в `app-shell.css`); админка перевыложена.

**GitHub Secret Scanning (2026-12-07):** после коммита `cc082e2` пришло письмо «Secrets detected: Google API Key in `.env.hosting`». Это публичный ключ Web-App Firebase (он и так в JS выложенной админки), не секрет. Рекомендация владельцу: ограничить ключ «Browser key (auto created by Firebase)» в Google Cloud (сайты `zoobros-dev-admin.web.app`, `zoobros-dev-admin.firebaseapp.com`, `zoobros-dev.firebaseapp.com`; API: Identity Toolkit, Token Service, Cloud Firestore, Cloud Storage for Firebase, Firebase Installations), затем закрыть алерт как «False positive». Ключ в git оставлен. **Сделано владельцем:** ключ ограничен 5 API (Cloud Firestore, Cloud Storage for Firebase, Firebase Installations, Identity Toolkit, Token Service; было 25, в т. ч. Firebase AI Logic) и сайтами; админка после этого работает. Служебные аккаунты (App Engine, Compute, firebase-adminsdk) не трогать — от их имени работают функции. При ошибке `API_KEY_SERVICE_BLOCKED` добавить названный API; свой домен добавить в сайты ключа. Шаг записан в `docs/DEPLOYMENT.md`. Алерт GitHub закрыть как «False positive».

**Наполнение зоопарка через ИИ (решение владельца 2026-12-07):** строим слоями: 1) ядро — «пакет наполнения» + CLI — **сделано 2026-12-07, закоммичено**; 2) инструменты координат: совмещение статичной карты с подложкой по контрольным точкам, поиск иконок на растре по шаблону, картинка-наложение для самопроверки ИИ; для Оснабрюка в первую очередь — экспорт координат объектов из `.ai` (`scripts/illustrator/zoobroo-export-map.jsx`); 3) MCP-сервер поверх ядра (локальный stdio: list/get/upsert/upload/locate/render_preview/diff); 4) skill с порядком работы. Публикует всегда человек.
- **Ядро (2026-12-07):** `src/application/content-pack.ts` — `ContentPackSchema` (format `zoobroo-content-pack`, version 1, `.strict()`), `applyContentPack` (сопоставление по `key` = id, только присланные поля, позиции в пикселях `reference`/подложки или `normalized`, файлы — путь или `asset:<id>`, переводы сливаются, `remove` явно; чистые команды из `commands.ts`; «unchanged» не трогает `updatedAt`), `exportContentPack` (черновик → пакет, пиксели подложки, повторное применение без изменений), `contentPackFiles`, `describeContentPackChanges`. `src/infrastructure/image-size.ts` (размеры PNG/JPEG/WebP/GIF/SVG без браузера). CLI `scripts/zoo-content.ts` через `vite-node` (`npm run zoo -- export|plan|apply <json> --zoo <id> [--target emulators|hosting|<.env>] [--project <id>]`, вход `ZOOBROO_EMAIL`/`ZOOBROO_PASSWORD`, те же Firebase-репозитории и правила доступа, одна ревизия черновика, повторная загрузка файла с тем же именем/размером/видом не делается; если у зоопарка нет карты — создаётся пустая). Документация `docs/CONTENT_PACKS.md` (по-немецки, для людей и ИИ), раздел в README. Проверено: 266 тестов (новые: `content-pack.test.ts` 7, `image-size.test.ts` 3), tsc, lint 0 ошибок; на эмуляторах `plan` → `apply` (подложка 2000×1000, 2 категории, 2 точки, иконка) → повторный `apply` «Keine Änderungen» → `export`. В браузере результат не открывали. Не сделано в пакете: группы, зоны, события, профиль, настройки карты.

- **Слой 2 «координаты» (2026-12-07, закоммичено и запушено; перед коммитом: tsc, lint 0/36, 270 тестов, build; `zoo:geo preview` и `sheet` повторно прогнаны на файлах Оснабрюка — 116 из 117 позиций на превью, лист из 32 значков):** `src/application/map-alignment.ts` (`fitAffine` по ≥3 контрольным точкам с ошибкой по каждой, `applyAffine`, `transformContentPack`) + тесты. `scripts/zoo-geometry.ts` (`npm run zoo:geo -- align|preview|sheet`, офлайн, sharp добавлен в devDependencies): `align` пересчитывает пиксели пакета с другого изображения; `preview` рисует точки пакета или `markers.json` поверх карты (`--crop`, `--width`, легенда по категориям/слоям); `sheet` — лист миниатюр с номерами объектов из `reference.png`. Illustrator-скрипт дополнен: `reference.png` (все слои, тот же кадр) и `markers.json` (каждый объект слоёв-позиций: слой, тип, имя, символ, текст, центр и bounds в пикселях `basemap.png`); режим без диалога через `$.global.ZOOBROO_EXPORT` — запуск из PowerShell через COM `Illustrator.Application.DoJavaScript` (открывает .ai, не сохраняет). **Прогнано на Оснабрюке:** 117 объектов (57 животных `Tiere`, 32 значка `Icons WC etc.`, подписи участков с текстом — будущие зоны), лист миниатюр значков читается однозначно (WC, кафе, ресторан, пеленальный, кормление, курение, «Toiletten für alle»), центры точно на объектах. Файлы — в `C:\Users\ssbor\Downloads\Telegram Desktop\Lageplan-261127-zoobroo\` (в репозиторий не кладём). Документация — `docs/CONTENT_PACKS.md`, раздел «Exakte Positionen». 270 тестов, tsc, lint 0 ошибок. Поиск иконок по шаблону на растре отложен (для Оснабрюка не нужен).

- **Пакет Оснабрюка (2026-12-07, собран и проверен на эмуляторах; в `zoobros-dev` НЕ применялся):** `osnabrueck-paket.json` в `C:\Users\ssbor\Downloads\Telegram Desktop\Lageplan-261127-zoobroo\` (данные зоопарка — не в репозитории), рядом генератор `make-osnabrueck-pack.mjs` (`node make-osnabrueck-pack.mjs <папка>`), `icons/` (5 стандартных иконок админки как файлы — пакет не зависит от того, открывали ли зоопарк в редакторе; при совпадении имени/размера CLI их переиспользует), `osnabrueck-paket-vorschau.png`, листы `bogen-tiere.png`/`bogen-icons.png`.
  - Содержимое: подложка `basemap.png`, 10 категорий (Tiere, Gastronomie, Kiosk & Snacks, Toiletten, Wickelraum, Stillmöglichkeit, Raucherbereich, Souvenirshops, Spielplätze, Ein- und Ausgänge; стиль как у демо: круг, окрашенная иконка, тень; `showAtZoom`: Tiere/Toiletten 1,4, Wickel/Still/Raucher 2), 91 точка: 54 животных (по листу миниатюр слоя `Tiere`; цветы/шмель/бабочка у Blühpfad не взяты), 32 значка сервиса (по легенде плана; #8 — кафе той же Backstube, отдельной точкой не взят) + Baumhausrestaurant, 2 спортплощадки, 3 входа. Названия еды и часы — из подписей на `reference.png`, часы только там, где читаются полностью. Подзаголовок сервисных точек «bei <участок>» — ближайшая подпись участка.
  - **Проверить с зоопарком (11 видов):** Zebramanguste, Meerkatze, Wasserbock, Lama, Makak, Watvogel, Geier, Elefant (азиатский/африканский), Schaf, Klammeraffe, Fuchs; плюс какой из двух кафе у Familienspielplatz «Pizzawagen», часы Zoo-Restaurant/Backstube/Brez'n/Zoo-Döner/Safari-Shop.
  - Нет в пакете: зоны (участки — 14 подписей слоя `Beschriftungen Areale`, пакет зон пока не умеет), фото и тексты животных, пиктограммы для Wickelraum/Still/Raucher/Spielplätze (сейчас заглушка; можно выгрузить символы из `.ai`), профиль, английские переводы точек (есть только у категорий).
  - Проверено на эмуляторах (`zoo-nord`): `plan` → `apply` (6 файлов, 10 категорий, 91 точка) → повторный `apply` «Keine Änderungen»; в редакторе маркеры на месте, в превью телефона на общем виде только еда/магазин/входы/площадки, при приближении появляются животные и сервис. Сначала пакет ссылался на `asset:zooweb-icon-*` — у зоопарка без открытия в редакторе их нет (`Unbekannte Datei`), поэтому иконки положены файлами.
  - **Доработка по замечаниям владельца (2026-12-08):** маркеры — собственные рисунки и пиктограммы зоопарка. Illustrator-скрипт выгружает `objects/<n>.png` (каждый объект слоёв `Icons WC etc.` и `Tiere` отдельно, соседи скрыты, прозрачный квадрат 256 px; `image` в `markers.json`; `objectImageLayers`/`objectImageSize`), запуск через COM — `illustrator-export.ps1` рядом с пакетом (только в открытом `Lageplan-261127.ai`, не сохраняет и не закрывает). `basemap.png` теперь **без слоя `Tiere`** (иначе животные дважды). Пакет: животные `markerStyle: image`, иконка = свой рисунок, `iconScale` 0,8 (~58 px), с зума 1,4; сервис — пиктограммы плана (`iconScale` 0,6, мелкие 0,5); входы и площадки — круг со встроенной иконкой (у площадок заглушка). Исправлены места: Baumhausrestaurant/-spielplatz стояли на подписи вне карты → коричневое здание и домик на дереве (по линиям-выноскам), Haupteingang → красная стрелка, Nebenausgang Süd → калитка, Nebenausgang West — внутрь у края. Значки у входа вне ограды (кассы) — так на плане. Причина «огромных» животных: маркер-картинка 73 px × `iconScale`; высокие рисунки вылезали за маркер (ширина вписывается, высота нет) — поэтому картинки квадратные. Проверено на эмуляторах в превью телефона (общий вид: еда/магазин/входы; приближение: рисунки животных и пиктограммы как на плане).
  - Код (скрипт экспорта, документация) закоммичен и запушен: `f79e2b1`, `286d141`.
  - **Где посмотреть результат:** файлы — папка `C:\Users\ssbor\Downloads\Telegram Desktop\Lageplan-261127-zoobroo\`: `osnabrueck-paket-vorschau.png` (все 91 точка на подложке), `bogen-objekte.png` (все выгруженные рисунки и пиктограммы), `objects/` (сами картинки), `basemap.png` (подложка без животных), `osnabrueck-paket.json` (пакет). Вживую в редакторе — только после применения пакета: либо в `zoobros-dev` (команды ниже, затем админка `zoobros-dev-admin.web.app` и после публикации карта `zoobros-dev.web.app/{slug}`), либо локально: `npm run emulators` → `npm run emulators:seed` → `npm run zoo -- apply <пакет> --zoo zoo-nord` (вход owner@zoo-nord.test, пароль в `scripts/seed-emulators.mjs`) → `npm run dev:firebase` (5175) → «Vorschau». Эмуляторы данные не сохраняют: после остановки всё заново.
  - **Блокер загрузки в `zoobros-dev` (2026-12-08):** CLI с `--target hosting` не может войти: веб-ключ ограничен сайтами, запрос из командной строки получает `403 PERMISSION_DENIED` от `identitytoolkit` (проверено пробным входом несуществующим аккаунтом; повторная проверка с заголовком Referer заблокирована и не выполнялась). Решение: отдельный API-ключ «ZooBroo CLI» (без ограничения сайтами, только Identity Toolkit, Token Service, Cloud Firestore, Cloud Storage for Firebase) — создаёт владелец — в `.env.cli` (шаблон создан, в git не попадает) и `--target .env.cli`. Пароль владельца Claude не вводит: `plan`/`apply` запускает владелец в своём терминале. Зоопарк Оснабрюка в `zoobros-dev`, видимо, ещё не создан (zooId неизвестен) — создать в админке «Neuen Zoo anlegen»; адрес (slug) после печати QR не меняется.
  - **Применить к реальному зоопарку (владелец):** `$env:ZOOBROO_EMAIL`/`ZOOBROO_PASSWORD` (аккаунт с ролью в зоопарке) → `npm run zoo -- plan <путь>\osnabrueck-paket.json --zoo <zooId> --target hosting` → `apply` → проверить и опубликовать в редакторе.

**Пакет Оснабрюка загружен в `zoobros-dev` (2026-12-08):** владелец запустил `upload-zoobros-dev.ps1` (зоопарк `zoo-osna-test`, ключ `.env.cli`): `plan` — подложка, 10 категорий, 91 точка, 88 файлов; `apply` — «Entwurf gespeichert». Владелец проверил в редакторе, внёс пару правок и опубликовал. Версия 1 доступна по **https://zoobros-dev.web.app/zoo-osna-test** (slug = zooId; проверено: `publicMaps/zoo-osna-test`, `maps/zoo-osna-test/manifest.json`, страница 200).

**Публичная ссылка в админке (2026-12-08):** раньше slug зоопарка в админке нигде не показывался (только в форме создания). Теперь в окне «Veröffentlichen» есть блок «Öffentliche Karte»: ссылка `{VITE_PUBLIC_MAP_URL}/{slug}`, «Link kopieren», «Öffnen» (новая вкладка), до первой публикации — «Erreichbar nach der ersten Veröffentlichung.». Slug читается вместе с членством из `zoos/{zooId}.slug` (`ZooMembership.slug`, необязательное), адрес — `publicMapUrl()` в `zoo-admin.ts` (нет адреса сайта / неверный slug → блока нет; в локальном режиме блока нет). `VITE_PUBLIC_MAP_URL`: `.env.hosting` → `https://zoobros-dev.web.app`, `.env.emulators` → `http://127.0.0.1:5176`, `.env.example`; при смене домена — поменять и перевыложить админку (`docs/DEPLOYMENT.md`). Файлы: `PublicMapLink.tsx` (+ тест), `app-sections.ts` (`usePublicMapUrl`), `App.tsx`, `app-shell.css`, `firebase-session.ts`, `vite-env.d.ts`. В `.claude/launch.json` конфиг `dev-firebase-alt` (5177) — на случай, если 5175 занят другим чатом. Проверено: 274 теста, tsc, lint 0/36; в браузере на эмуляторах (owner «Testzoo Nord») — ссылка `127.0.0.1:5176/testzoo-nord`, кнопки, пометка до публикации, ошибок нет. Закоммичено и запушено `b9d1154`; админка выложена в `zoobros-dev` (`npm run deploy:admin`), в живом бандле есть адрес карты и блок «Öffentliche Karte» (проверено загрузкой бандла; владелец проверил вживую — ссылка появилась и работает).

**Зоны в пакете наполнения (2026-12-08, не закоммичено):** `content-pack.ts`: `zoneSettings` (`enabled`, `threshold`), `zoneCategories[]` (`key`, `name`, `visible`, `hideAtZoom` / `null`, `appearance` / `null`), `zones[]` (`key`, `title`, `category` / `null`, `position` в пикселях или `normalized`, `visible`, `appearance` / `null`, `translations: { en: { title } }`), `remove.zones`/`remove.zoneCategories` (зоны удалённой категории остаются без категории, как в редакторе). Всё одним `updateMapSettings`; без изменений — черновик не трогается. `exportContentPack` выгружает зоны, `transformContentPack` (`zoo:geo align`) двигает и их. `appearance` заменяет своё оформление целиком; шрифт и общее оформление зон — только в редакторе. Тесты +4 (+1 в map-alignment), всего 278; tsc, lint 0/36. Документация — `docs/CONTENT_PACKS.md` (раздел «Zonen» и предупреждение: при наличии зон категории без `showAtZoom` появляются только после переключателя зон).
- Оснабрюк: генератор пишет 14 зон из `Beschriftungen Areale` (категория «Themenwelten», `hideAtZoom` 1,4, шрифт 11) в `osnabrueck-paket.json` и отдельный `osnabrueck-zonen.json` (только зоны + `showAtZoom` категорий точек — правки владельца в редакторе не затрагиваются). `showAtZoom`: Gastronomie/Kiosk/Souvenirs/Eingänge 0,1 (видны всегда), Spielplätze 1,4 (Familienspielplatz иначе под названием зоны). `upload-zoobros-dev.ps1 -Paket osnabrueck-zonen.json`. Позиции зон сверены с `reference.png` (превью совпадает с подписями плана).
- Проверено на эмуляторах (`zoo-nord`): старый пакет → `osnabrueck-zonen.json` (5 категорий изменены, 14 зон новые) → полный новый пакет — всё «unverändert». В превью телефона: до 1,4 названия зон и еда/входы, дальше животные и сервис. В общем виде карта на телефоне ~360 px шириной, и названия налезали друг на друга → решение владельца: вариант 1, скрывать налезающие названия.
- **Скрытие налезающих названий зон (2026-12-08, не закоммичено, оба репозитория):** `overlappingZoneLabels(boxes, gap = 4)` в `domain/zones.ts` (файл скопирован в клиент, идентичен): жадно по порядку зон — название, которое заденет уже показанное (с зазором 4 px), скрывается; порядок зон = приоритет. Клиент `MapCanvas.tsx`: `coveredZoneIdsRef` + `declutterZonesRef` меряют `getBoundingClientRect` названий на `zoomend`/`resize`, после создания маркеров и после загрузки шрифта; скрытые — `visibility: hidden`, `inert`, `aria-hidden` (как скрытые по зуму). Превью телефона в админке делает то же (только в превью; в редакторе зон видны все). Во время анимации зума состояние не меняется — пересчёт в конце. Генератор Оснабрюка: порядок зон — крупные миры первыми (Takamanda, Samburu, Manitoba, Angkor Wat, Kajanaland, Mapungubwe West, Wasserwelten …), мелкие (Löwen-Rondell, Sparkassen Auenlandschaft) последними. Тесты: админка 279, клиент 111; tsc и build в обоих, lint админки 0/36. Проверено в браузере на эмуляторах: превью админки и клиент (375 × 812, `/testzoo-nord` после публикации): в общем виде 6 названий без наложений, при приближении появляются другие (Angkor Wat), ошибок в консоли нет. Для `zoo-osna-test` порядок применится, только если зоны загружаются впервые (существующие сохраняют место).
- Замечено: `plan` для уже заполненного зоопарка показывает «geändert … (iconAssetId)» у точек с файлами — в режиме `plan` файлы не сопоставляются с загруженными; `apply` при этом пишет «unverändert». Не исправлялось.
- В `zoobros-dev` зоны не загружены.

**Закоммичено, запушено и выложено (2026-12-08):** админка `25e3569`, клиент `c6c30ca`; `deploy:admin` и `deploy:map` клиента выполнены, в живых бандлах обоих сайтов код скрытия есть (проверено загрузкой бандлов).

**Зоны Оснабрюка загружены владельцем (2026-12-10)** в `zoo-osna-test` (видны в редакторе текстовыми табличками). Замечание владельца: надписи должны быть в стиле плана из Illustrator → решение: **надпись зоны картинкой** (фирменный шрифт, плашки и логотипы спонсоров шрифтом не повторить).

**Надпись зоны картинкой (2026-12-10, не закоммичено, оба репозитория, функции тоже):**
- Модель (`domain/zones.ts`, скопирован в клиент): у зоны редактора `imageAssetId`, у всех `imageHeight` (12–160 px на экране, по умолчанию 32); опубликованная зона получает `image: { assetId, url }` (необязательное — старые снимки валидны). `publishedZoneSettings(settings, resolveImage?)`: без резолвера картинка не попадает (превью, проверки видимости); `buildPublishedSnapshot` передаёт резолвер → картинка попадает в `publishedAssetIds`, функция `publishMap` копирует её в `published/media`. **Поэтому нужно перевыложить и функции.**
- Отрисовка: `components/zone-label.ts` (`showZoneImage`, одинаковый в обоих репозиториях) заменяет текстовую табличку на `<img>` фиксированной высоты, имя зоны — `alt`, title и aria-label маркера; после загрузки картинки названия перемеряются (скрытие налезающих). Клиент: `MapCanvas`, предзагрузка в `map-loader.ts`, предкэш комплектной карты в `pwa-config.ts`. Админка: редактор зон и превью телефона (URL из `editor.assetUrls`).
- Инспектор зоны: блок «Schriftzug als Bild» (превью, «Bild wählen/ändern» через медиатеку — `zoneImageAssetId` в `App.tsx`, «Text verwenden», ползунок «Bildhöhe»; для нескольких зон — «Gemischt»). Картинка зоны считается используемой (не удаляется из медиатеки, `usedAssetIds`).
- Пакет: `zones[].image` (файл или `asset:`, `null` — обратно к тексту), `imageHeight`; файлы зон загружаются как `image`; экспорт выгружает их. `docs/CONTENT_PACKS.md` дополнен.
- Illustrator-скрипт: слои с названиями участков (`letteringLayers` или по имени «Beschriftungen Areale»/«Areale»/«Zonen»/«Themenwelten») выгружаются в `lettering/<n>.png` — по контуру объекта + 4 px, в масштабе `basemap.png` (размеры сопоставимы). Для Оснабрюка экспорт выполнен 2026-12-10 через COM (`illustrator-export.ps1`, добавлен `letteringLayers`; `.ai` открыт Claude, закрыт без сохранения, дата файла не изменилась): 20 надписей, 14 нужных — с белыми плашками, Sparkasse и Philipps. Генератор: `image` + `imageHeight` = высота на плане × 24/111 (однострочные 24 px, двухстрочные/с логотипом до 48), «Löwen-Rondell» склеен с белым кругом (#51) в `lettering/loewen-rondell.png`.
- Тесты: админка 282 (+ публикация картинки, пакет, инспектор и карта в `Zones.test.tsx`), клиент 113 (`zone-label.test.ts`); tsc обоих, typecheck функций, lint 0/36, build обоих. Проверено на эмуляторах: полный пакет → редактор (надписи как на плане, инспектор) → публикация (`image.url` из `published/media`, 200) → клиент 375 × 812: фирменные надписи, налезающие скрыты, консоль чистая.

**Замечания владельца (2026-12-10), сделано:**
- **Все зоны появляются и пропадают одновременно** (включая спонсорские). Скрытие налезающих названий стало опцией `hideOverlapping` в настройках зон (публикуется; по умолчанию выключено — все зоны вместе): «Alle Zonen» → «Überlappende Namen ausblenden»; в пакете `zoneSettings.hideOverlapping`. Клиент и превью админки скрывают налезающие только при включённой опции.
- **Все точки появляются на одной дистанции — когда пропадают зоны:** в пакете Оснабрюка один общий порог `zoneSettings.threshold` 1,4, у категории зон `hideAtZoom: null`, у всех категорий точек `showAtZoom: null` (= «после переключателя зон»). Зоны видны при масштабе ≤ 1,4, точки — > 1,4.
- **Точки «Im Kreis»:** все категории `markerStyle: circle`, белый фон, тень, без перекраски; рисунки животных `iconScale` 0,8 / `iconContentScale` 1,1, пиктограммы 0,7 / 1,25, площадки и входы — встроенные значки с цветом. `osnabrueck-zonen.json` теперь несёт и стиль/зум категорий точек (`STYLE_FIELDS` в генераторе) — точки (позиции, тексты) не трогает.
- Проверено на эмуляторах: полный пакет → `osnabrueck-zonen.json` «unverändert»; превью: в общем виде 14 надписей, 0 точек; за порогом надписи пропадают, все точки в белых кругах; опубликовано (`threshold` 1,4, `hideOverlapping` false, все категории `circle`); клиент 375 × 812 — 14 надписей вместе. На телефоне в общем виде центральные надписи частично перекрываются (следствие «все вместе»; при желании — включить опцию или уменьшить `imageHeight`). Тесты: админка 282, клиент 113; tsc, typecheck функций, lint 0/36, build клиента.

**Закоммичено, запушено и выложено (2026-12-10):** админка `23681ab`, клиент `238c2ea`; `firebase deploy --only functions` (все 5 обновлены, в т. ч. `publishMap`), `deploy:admin`, `deploy:map`; код надписей-картинок в живых бандлах обоих сайтов есть.

**Проверка 2026-12-10 17:05:** владелец сообщил «загрузил и опубликовал», но на сервере новой версии нет: `publicMaps/zoo-osna-test` и оба манифеста — версия 3 от 2026-12-08 (без зон, категории `circle`, `showAtZoom` 2,8 — правки владельца от 08.12), в логах `publishMap` за 10.12 вызовов нет, других публикаций в `publicMaps` нет. Черновик без входа не проверить. Вероятно, публикация в редакторе не дошла до функции (ошибка/конфликт после загрузки пакета в открытую вкладку) — ждём от владельца текст сообщения. Внимание: запрос метаданных Storage через `firebasestorage.googleapis.com/v0/b/…/o/<path>` (без `?alt=media`) меняет `updated`/`metageneration` объекта — не путать с новой публикацией.

**Итог 2026-12-10 ~17:20:** со второй попытки (скрипт во вкладке терминала Claude) загрузка прошла (14 картинок, 10 категорий, зоны), владелец опубликовал **версию 4** (14 зон с `image`, порог 3,4 — владелец поменял в редакторе, категории `circle` без `showAtZoom`). На телефоне и во встроенном браузере всё равно были текстовые зоны: работал старый код карты из кэша PWA — новый сервис-воркер оставался `waiting`. Исправлено в клиенте (`keepAppUpToDate`, см. HANDOFF клиента): закоммичено `69019db`, выложено `deploy:map` 2026-12-10, в живой сборке проверено.

**Прозрачный фон вокруг карты (2026-12-10, закоммичено: админка `7e6394e`, клиент `968a129`; функции выложены — все 5 обновлены, в т. ч. `publishMap`):** белый прямоугольник вокруг карты — подложка Оснабрюка выгружалась непрозрачной, а превью растра при публикации было JPEG (теряет прозрачность). Сделано: `functions/src/raster.ts` пишет `preview.webp` с альфой (`RASTER_PREVIEW_FILE`), имя сохраняется в `raster.json`; старые растры без поля — `preview.jpg` (`LEGACY_RASTER_PREVIEW_FILE`, `publish.ts`); тест `tests/functions/raster.test.ts` (превью и тайлы прозрачны вне карты); клиент `scripts/sync-admin.mjs` — тоже `preview.webp`. Цвет вокруг карты — настройка «Hintergrundfarbe» (клиент уже заливает им контейнер). Подложка Оснабрюка перевыгружена прозрачной (`transparent: true` в `illustrator-export.ps1`; `.ai` открыт и закрыт Claude без сохранения, дата файла не изменилась; углы alpha 0, центр 255) и пакет `osnabrueck-hintergrund.json` — только подложка (правки владельца не трогает). Проверено: админка 282 теста, функции/правила 80, клиент 116, tsc, lint 0/36. **Выполнено владельцем 2026-12-10:** подложка загружена (`plan`: только «Hintergrund geändert», 1 файл) и опубликована **версия 5** (`publishedAt` 17:06 UTC); проверено: манифест `maps/zoo-osna-test/manifest.json` ссылается на `preview.webp`, превью 1254×749 прозрачно по углам (alpha 0) и непрозрачно в центре. Цвет вокруг карты владелец может задать в «Hintergrundfarbe». Попутно: скрипт `upload-zoobros-dev.ps1` после правки Claude сохранился с BOM, и PowerShell 5.1 принял немецкие кавычки „…“ за настоящие — заменены на обычные апострофы (оба скрипта в папке проходят проверку синтаксиса).

**Контур надписей-картинок (2026-12-10, решение владельца — вариант 1; закоммичено и выложено — см. ниже):**
- Модель `domain/zones.ts` (скопирован в клиент, идентичен): в оформлении зон необязательные `imageOutlineWidth` (0–6 px) и `imageOutlineColor` (`#RRGGBB`, по умолчанию `DEFAULT_ZONE_IMAGE_OUTLINE_COLOR` = белый); оба в `ZoneAppearanceOverrideSchema` → задаются для «Alle Zonen», категории зон и отдельной зоны и публикуются как остальное оформление. Без значения контура нет — старые карты и снимки не меняются (у Оснабрюка «Konturstärke» 1 от текстовых табличек на картинки не действует).
- Отрисовка `components/zone-label.ts` (идентичен в обоих): `zoneImageOutlineFilter()` — 4 жёстких `drop-shadow` (±x, ±y), контур по форме прозрачного PNG (буквы, плашки, логотипы); `showZoneImage(..., outline)`. Админка `MapCanvas` (редактор и превью) передаёт `effectiveZoneAppearance`, клиент — `publishedZoneAppearance`.
- Инспектор зон: блок «Bildkontur» (ползунок 0–6, «aus» при 0; цвет появляется при толщине > 0; «übernommen»/«Gemischt») в «Alle Zonen», категории и зоне. Пакет: поля работают в `appearance` категорий зон и зон (через схему переопределения), `docs/CONTENT_PACKS.md` дополнен.
- Тесты: админка 283 (+1 в `zones.test.ts`: наследование и публикация), клиент 118 (+2 в `zone-label.test.ts`); tsc обоих, typecheck функций, lint 0/36, build обоих. Проверено на эмуляторах: пакет Оснабрюка в `zoo-nord` → «Alle Zonen» → «Bildkontur» 3 px красным → в редакторе контур по форме плашек у 14 надписей → публикация (в снимке `appearance.imageOutlineWidth` 3, цвет) → клиент 375 × 812 `/testzoo-nord`: 14 надписей с контуром, консоль чистая.
- **Выложено 2026-12-10:** закоммичено админка `abe32f0`, клиент `b5fcce0`; `firebase deploy --only functions` (все 5), `deploy:admin`, `deploy:map`; код контура в живых бандлах обоих сайтов проверен (`index-C5MFGgiA.js` админки, `index-B46VCSPN.js` карты). Живая карта на момент выкладки — версия 6. Осталось владельцу: задать «Bildkontur» в редакторе и опубликовать; телефон подхватит новый код сам (при запуске или после переключения в другое приложение).
- **Доработка UI (2026-12-10, по замечанию владельца «нет кнопки для включения контура»):** выключенный контур выглядел как ползунок на «aus». Теперь в «Alle Zonen», категории и зоне — переключатель «Bildkontur»; при включении толщина 2 px, появляются «Stärke der Bildkontur» (0,5–6) и «Farbe der Bildkontur»; подсказка: белый на белых плашках почти незаметен — для видимой обводки тёмный цвет. Тест в `Zones.test.tsx`; админка 284 теста, tsc, lint 0/36; проверено в браузере (локальный режим). Модель и клиент не менялись. Закоммичено `8426d72`, админка выложена (`index-BNDqd_wz.js`).

**Следующий шаг:** владелец задаёт «Bildkontur» в «Alle Zonen» (после выкладки контура) и публикует; отправить зоопарку вопросы по 11 видам (выше); потом слой 3 (MCP) и 4 (skill). Позже рядом со ссылкой — генератор QR (только после выбора постоянного домена).

**Прежний следующий шаг:** применить пакет Оснабрюка в `zoobros-dev` (владелец, см. выше) и отправить зоопарку вопросы по видам; затем слой 3 (MCP) и 4 (skill) или поддержка зон в пакете (животные и сервис из `markers.json`, зоны из подписей участков; зоны в пакете пока не поддерживаются). Шаг 9 (экспорт/бэкап, демо-зоопарк) — после. Открытые вопросы: постоянный хостинг/домен (IONOS или Firebase Hosting со своим доменом — решить позже); контракт пакетом из админки вместо ручной копии; удаление участников из «Team» (нужно, чтобы ZooBroo мог убрать себя из зоопарка после настройки).

**Выкладка в `zoobros-dev`, 2026-12-07 (вместе с владельцем, по `docs/DEPLOYMENT.md`):** система живая.
- Владелец вошёл в Firebase CLI (`dev.zoobros@gmail.com`), создал Web-App «ZooBroo Admin» (`1:539372710867:web:73ac7d91514f2e0b035d26`) и сайт `zoobros-dev-admin`; `apiKey`/`appId` вписаны в `.env.hosting`. Firestore — `europe-west3` (проверено).
- Выложены правила Firestore/Storage и индексы (выдана роль IAM для cross-service rules Storage), 5 функций в `europe-west3` (`publishMap` 2 ГБ). Первая выкладка: `acceptInvite` упала в Cloud Build с «An unexpected error occurred» (разовый сбой первой выкладки 2-го поколения при только что включённых API), повтор прошёл. Очистка образов — 1 день. В `functions/package.json` добавлен пустой `gcp-build` (облачная сборка не запускает наш `build`, берёт готовый `lib/index.js`).
- CORS бакета применён в Cloud Shell. Аккаунт `dev.zoobros@gmail.com` создан в Authentication и получил claim `platformAdmin` (в firebase-admin 14 только модульный API — команда в `docs/DEPLOYMENT.md` исправлена).
- Выложены админка (24 файла) и карта (24 файла). Проверено `Invoke-WebRequest`: все адреса → `index.html` с `no-cache`, `/assets/**` — `max-age=31536000, immutable`, `sw.js`/`manifest.webmanifest` — `no-cache`, `nosniff` везде, `startup-template.json` не выложен, манифест неизвестного slug в Storage — 404 с CORS `*`. `/testzoo/` со слэшем не перенаправляется (отдаётся приложение) — карта это понимает.
- Найдено при первой проверке владельцем: администратор платформы без роли в зоопарке не может открыть новый зоопарк (первое открытие копирует иконки в Storage → «Hochladen von paw.png nicht erlaubt»). Решение владельца — **вариант Б**: `createZoo` в той же транзакции записывает создателя участником с ролью `admin` (`ZOO_CREATOR_ROLE` в `zoo-admin.ts`, результат `creatorRole`); виден в «Team», позже его можно убрать; принятие приглашения owner тем же e-mail повышает до «Inhaber». Редактор вместо ошибки загрузки иконки объясняет, что зоопарк не настроен и нужна роль (`loadErrorText` в `editorStore.ts`). Тесты: 256 юнит, 79 в эмуляторах (+1 `createZoo`, +2 `loadErrorText`). Функции и админка с этим выложены повторно. Тестовый зоопарк, созданный до правки, создателя в участниках не имеет — принять приглашение или создать новый. Закоммичено и запушено `cc082e2`.

**Шаг 8, подготовлен 2026-12-07 (закоммичено и запушено: админка `cca91e3`, клиент `9538c31`; в реальный проект не выкладывалось — CLI не залогинен, это делает владелец):** хостинг.
- Решение владельца: админка тоже на Firebase Hosting (Vercel `zoo-broo-admin` остаётся как есть, позже можно отключить). Firebase Hosting пока как тестовый; постоянный хостинг (возможно IONOS) решим отдельно — сборки от хостинга не зависят.
- Админка: `firebase.json` → `hosting` с целью `admin` (`.firebaserc`: `zoobros-dev-admin`, для эмулятора `demo-zoobros-admin`), `predeploy: npm run build:hosting`, rewrite `**` → `/index.html`, заголовки (всё `no-cache`, `/assets/**` на год `immutable`, `nosniff`, `Referrer-Policy`), из выкладки исключены `zoo-maps/`, `map-icons/`, `animal-photos/`, `exhibit-animals/`, `startup-template.json` и др. (~210 МБ, нужны только локальному режиму). `.env.hosting` (коммитится, `!.env.hosting` в `.gitignore`): `VITE_BACKEND=firebase`, проект/бакет `zoobros-dev`, пустые `API_KEY`/`APP_ID`. `scripts/check-hosting-env.mjs` останавливает `build:hosting`, если их нет. Скрипты `build:hosting`, `build:emulators`, `deploy:admin`. Эмулятор Hosting на 5002. `cors.json` (GET/HEAD с любого origin; доступ решают правила).
- Клиент: см. HANDOFF клиента (`firebase.json` с целью `map` → сайт `zoobros-dev`, rewrites, `.env.hosting`/`.env.emulators`, `build:hosting`, `deploy:map`, сборка со Storage без `public/data`).
- `docs/DEPLOYMENT.md` — пошаговая выкладка для владельца, проверки после деплоя, вариант своей домены/IONOS.
- Проверено: `build:hosting` без ключа останавливается с понятной ошибкой; сборки для эмуляторов; на эмуляторах Hosting: админка (5002) — вход, загрузка подложки, публикация; карта (5003) `/testzoo-nord` — production-сборка показывает опубликованную карту; rewrites отдают `index.html` на `/`, `/testzoo-nord`, глубоких путях. Тесты: админка 254, lint 0/36; клиент 110, `tsc`.
- **Не проверено локально:** заголовки кэша (эмулятор Hosting их не применяет — superstatic в режиме `strict`), `trailingSlash`, сервис-воркер (встроенный браузер Claude Desktop вообще не регистрирует воркеры: даже PNG и несуществующий файл дают «unknown error when fetching the script», сервер при этом отдаёт `sw.js` корректно). Проверить на реальном хостинге в обычном браузере.

**Шаг 7, сделан 2026-12-07 (закоммичено и запушено: админка `0e096c9`, клиент `49049ee`; CI после пуша не проверен):** карта посетителя по адресу `/{slug}`.
- Админка: `publishMap` дополнительно пишет `maps/{slug}/manifest.json` (тот же манифест; slug из `zoos/{zooId}`), правило Storage — публичное чтение только этого файла. `map.json` теперь `versions/{n}/map-{sha20}.json`: хеш в имени, чтобы URL никогда не получал другие байты (найдено при проверке: после сброса эмуляторов версия 1 совпала по URL, браузер отдал старый файл из кэша `immutable` → «Map checksum mismatch»; то же было бы при пересоздании зоопарка с тем же `zooId`). `RESERVED_SLUGS` в `zoo-admin.ts` (`data`, `assets`, `pwa`, `sw`, `admin`, …) — такие адреса нельзя занять при `createZoo`.
- Клиент (подробности — HANDOFF клиента): `src/data/map-source.ts` выбирает источник: `VITE_MAP_MANIFEST_URL` → он; `VITE_STORAGE_BUCKET` → `/{slug}` из адреса → `maps/{slug}/manifest.json` (один запрос, без Firebase SDK и Firestore); корень → последний открытый зоопарк, иначе «Scanne den QR-Code»; неверный/неизвестный адрес → «Karte nicht gefunden» (404/403 манифеста = `MapNotFoundError`). Без обоих — комплектный снимок (разработка).
- Тесты: публикация проверяет манифест по slug и его публичную загрузку; правило Storage для `maps/`; зарезервированный slug в `createZoo`. Итого `test:firebase` 78, юнит 254, lint 0/36, build. Клиент 110 тестов, build (в режиме Storage: база `/`, предзагрузка без комплектной карты — 22 записи вместо 81).
- Проверено в браузере на эмуляторах (конфиг `client-emulators` в `.claude/launch.json` теперь с `VITE_STORAGE_BUCKET`/`VITE_STORAGE_API`): `/` → подсказка про QR; `/testzoo-nord` до публикации → «Karte nicht gefunden»; после публикации → карта с тайлами, заголовок «Neue Zoo-Karte · Karte»; `/` → адрес сам сменился на `/testzoo-nord`, карта открылась; `/kein_zoo` и `/testzoo-sued` (нет публикации) → «Karte nicht gefunden».

**Шаг 6, сделан 2026-12-07 (закоммичено и запушено, `87155d0`):** публикация на сервере. Результат CI на GitHub после пуша не проверен.
- Функция `publishMap` (`functions/src/publish.ts`, callable, `europe-west3`, 2 GiB, 540 с): роль owner/admin/editor (platformAdmin и viewer — нет) → черновик в read-only транзакции, `draftRevision` должен совпасть с тем, что сохранило окно редактора (иначе `aborted` → в редакторе `DraftConflictError`) → копия используемых файлов `draft-assets/…` → `published/media/…` (только если ещё нет; путь загрузки неизменяем) → тайлы и превью через sharp (`functions/src/raster.ts`, тот же формат, что `sync:admin` клиента; уровень декодируется один раз в raw, тайлы режутся из него; `rasterId` = хеш пути загрузки + размера, повторно не режется) → резерв номера версии (`zoos/{zooId}.lastReservedVersion`) → `buildPublishedSnapshot` с абсолютными URL Storage API (`…/v0/b/{bucket}/o/{path}?alt=media`, в эмуляторе `http://127.0.0.1:9199`) → `published/versions/{n}/map.json` → в одной транзакции запись `zoos/{zooId}/publications/{n}`, указатель в `zoos/{zooId}` (`currentVersion`, `currentContractUrl`, `currentChecksum`, `publishedAt`) и `publicMaps/{zooId}` (манифест + `slug`; старая версия, закончившая позже, не перезаписывает новую) → `published/manifest.json` (no-cache) — копия `publicMaps` в формате `ManifestSchema` клиента. Раскладка — `src/application/server-publishing.ts` и `docs/PUBLISHING_ARCHITECTURE.md`.
- Общий код: раскладка черновика в Firestore вынесена в `src/infrastructure/firebase/draft-document.ts` (без SDK; `assembleDraft`, `documentId`) — её используют редактор и функция. В функции собираются `publishing.ts`, `server-publishing.ts`, `draft-document.ts` (tsconfig функций: `lib` + `DOM` только ради типов домена). `sharp` — зависимость `functions/`, в esbuild `--external:sharp`.
- Порт: `PublishRepository.publish(snapshot)` заменён на `publishDraft(project, { publishedAt? })` → `PublicationSummary { projectId, version, publishedAt }`; `getLatest`/`list` возвращают сводки, `getVersion` — полный снимок. `publishProject()` удалён. Локально (`LocalPublishRepository`) снимок по-прежнему строится в браузере (`assets/{id}`). В Firebase — `FirebasePublishRepository` (вызывает функцию; `savedRevision()` берёт у `FirebaseContentRepository` после очереди сохранений; сводки — из `publications`, полный снимок — `getBytes` из Storage). Редактор перед публикацией дожидается автосохранения (`flushSave` в `editorStore`).
- Правила: `zoos/{zooId}/publications` теперь читают только члены зоопарка и platformAdmin (было публично; в записи uid автора). Storage `published/**` — публичное чтение, как было.
- Тесты: `tests/functions/publish.test.ts` (5: роли, конфликт ревизии, отсутствующий файл, полный прогон с проверкой тайлов/манифеста/публичной загрузки, вторая версия переиспользует медиа и растр) + правило для `publications`. Итого `test:firebase` 77, юнит 254, tsc, lint 0/36, build.
- Проверено в браузере на эмуляторах: owner «Testzoo Nord» загрузил подложку 5016 × 5016 px → «Version 1» (1,9 с, 4 уровня тайлов) → клиент `ZoobrooClient` **без правок кода** с `VITE_MAP_MANIFEST_URL` на `manifest.json` в эмуляторе показал карту, иконки и тайлы; точка «Löwenanlage» → «Version 2» (0,14 с, тайлы переиспользованы) → клиент после перезагрузки показывает точку. Для этого в `.claude/launch.json` конфиг `client-emulators` (порт 5176).
- **Не сделано:** роли в UI (viewer видит кнопку «Veröffentlichen», функция отказывает); App Check и проверка подписки; откат на старую версию (rollback); удаление старых версий/медиа; список версий в окне публикации. Предупреждения `MaxListenersExceededWarning` от параллельной записи в Storage (8 потоков) в логах функции — безвредны, не разбирались.
- **Для реального `zoobros-dev` (владелец):** `firebase deploy --only functions,firestore,storage`; CORS бакета нужен и для чтения медиа редактором, и для загрузки `manifest.json`/`map.json` клиентом с другого домена (тайлы — `<img>`, им CORS не нужен).

**Шаг 5, сделан 2026-12-06 (закоммичено и запушено, `46b3a03`):** черновик и медиа зоопарка в Firestore и Storage (режим `VITE_BACKEND=firebase`). Результат CI на GitHub после пуша не проверен.
- Структура: `zoos/{zooId}/maps/{projectId}` — поля проекта, `categoryOrder`/`itemOrder`/`eventOrder`, `draftRevision`; под ним `categories|items|events/{id}` — по документу на запись. Медиа: метаданные `zoos/{zooId}/assets/{assetId}` (+ `storagePath`), файл `zoos/{zooId}/draft-assets/{assetId}/{8 символов}-{имя}` в Storage. id в именах документов URI-кодируются (`firestore-paths.ts`), настоящий id — внутри данных.
- `src/infrastructure/firebase/`: `firebase-content-repository.ts` (сохраняет только изменённые записи — диф с последним прочитанным/записанным состоянием; транзакция проверяет `draftRevision`, иначе `DraftConflictError` из `application/repositories.ts`; сохранения в очереди; >450 записей — первая порция в транзакции, остальное батчами; записи вне `*Order` игнорируются), `firebase-asset-repository.ts`, `firebase-repositories.ts` (фабрика), `firestore-paths.ts` (немецкие ошибки «… nicht erlaubt: Ihre Rolle …»). Сессия Firebase отдаёт `repositories`; `sessionStore.repositories` → `App` → `editor.initialize(zooId, repositories)`.
- ~~Публикации в режиме Firebase пока в IndexedDB браузера~~ — с шага 6 публикует функция `publishMap`.
- Новый зоопарк: при первом открытии владельцем/редактором создаются 5 стандартных категорий и 9 встроенных иконок (копируются из `public/zooweb/` админки в Storage зоопарка). `initialize` больше не перезаписывает черновик при каждом открытии — только новый или дополненный (`seedProjectTranslations`), поэтому viewer может открыть зоопарк.
- Правила: `maps/{mapId}` — чтение членам, запись owner/admin/editor, `draftRevision` при создании 1, при изменении ровно +1; части только `categories|items|events`; `assets/{id}` — `storagePath` обязан лежать в `zoos/{свой zooId}/draft-assets/`. Старое правило «`categories|items|assets` прямо в зоопарке» удалено.
- Тесты: `tests/repositories/firebase-repositories.test.ts` — общий `describeRepositoryContract` (20) + 7 своих (конфликт двух окон, порядок/удаление записей, кодирование id, путь файла, отказ PDF, viewer только читает, чужой зоопарк). Контракт: тестовые файлы теперь `image/png` (Firebase не берёт файлы без типа), проверка `application/octet-stream` перенесена в `local-repositories.test.ts`. `tests/repositories` проверяется `tsconfig.app.json` (нужны DOM-типы), не `tsconfig.node.json`. Итого: 254 юнит-теста, 71 тест в эмуляторах (правила 28 + 5, хранилища 27, функции 11), tsc, lint 0/36, build (чанк Firebase ~198 КБ gzip).
- Проверено в браузере на эмуляторах: owner «Testzoo Nord» → стандартные категории и иконки в Firestore/Storage; переименование категории → ревизия 2, перезаписан только документ этой категории; перезагрузка — правка на месте, ревизия не растёт; viewer видит карту, сохранение отклонено немецким сообщением, Firestore не изменился. Локальный режим (5173) открывается с «Naturwelten Zoo», ошибок нет.
- **Не сделано:** ролевой UI (viewer может редактировать в браузере, сохранение отклоняется); загрузка файла через диалог выбора в UI в браузере не проверялась (путь загрузки проверен тестами и встроенными иконками); медиа грузятся в редактор целиком как blob (для больших зоопарков позже — download URL); перенос существующего локального проекта в Firebase (шаг 9, демо-зоопарк).
- **Для реального `zoobros-dev` (владелец):** задеплоить правила (`firebase deploy --only firestore,storage`); настроить CORS бакета для домена админки (без него `getBytes` в браузере не скачает медиа); Web-App конфиг в `.env.local`. Параллельно: редизайн интерфейса (см. «Следующие шаги → Редизайн интерфейса»): прототип согласован, этап 1 «каркас» перенесён в код 2026-12-06 (`11b7dac`), этап 2 «редактор точек» сделан, этап 3 «зоны с категориями» сделан; отложенная логика (оформление и зум по категориям для посетителей) сделана в обоих репозиториях, закоммичена и запушена 2026-12-06 — см. журнал «оформление и зум по категориям». Клиент с реальными диапазонами проверен в браузере (подробности — HANDOFF клиента, журнал 2026-12-06). Остаток: «Zoomstufen im Überblick».

**Шаг 4, сделан 2026-12-06:** Cloud Functions, создание зоопарков, приглашения.
- `functions/` (свой `package.json`, `npm install --prefix functions`): firebase-functions 7, firebase-admin 14, Node 22, регион `europe-west3`. Сборка `npm --prefix functions run build` = `tsc --noEmit` + esbuild-бандл в `functions/lib/index.js` (в git не попадает); общий код из `src/application/` (`zoo-id`, `session`, `zoo-admin`) встраивается в бандл — тот же путь для `buildPublishedSnapshot` на шаге 6. `firebase.json`: секция `functions` (predeploy build), эмулятор Functions на 5001; `npm run emulators` сначала собирает функции.
- Функции (callable): `createZoo` (только `platformAdmin`; транзакция: `zoos/{zooId}` + `slugs/{slug}` + приглашение owner; занятые id/slug → `already-exists`), `createInvite` (owner — любые роли, admin — все кроме owner, platformAdmin — все), `describeInvite` (по токену: зоопарк, e-mail, роль, статус), `acceptInvite` (новый аккаунт создаётся сервером с паролем из формы; существующий — только после входа и только для e-mail приглашения; одноразово, 7 дней; роль не понижается; в `members` пишется `email`). Токен 32 байта base64url, в Firestore только SHA-256. Общие схемы и правила ролей — `src/application/zoo-admin.ts`.
- Правила: `zoos/{zooId}/invites` — чтение и удаление (отзыв) для owner/admin/platformAdmin, создание/изменение только сервер; `slugs/{slug}` — публичное чтение, запись только сервер. Индекс collection group `invites.tokenHash`.
- Тесты: `tests/functions/zoo-admin.test.ts` (11, обработчики напрямую против эмуляторов Auth/Firestore) + правила (30) → `npm run test:firebase` (переименован из `test:rules`), CI ставит `functions` (`npm ci --prefix functions`) в обоих jobs.
- Клиент: `ZooAdminService` (адаптер в `firebase-session.ts`, `httpsCallable`, немецкие сообщения функций показываются как есть); `MembershipRepository.listAllZoos()` — администратор платформы видит все зоопарки как «Plattformzugriff» и всегда выбирает зоопарк. UI: экран приглашения по `?invite=` (создать аккаунт с паролем ≥ 10 символов или войти в существующий), «Neuen Zoo anlegen» у platformAdmin (id и адрес предлагаются из имени, `suggestSlug`), диалог «Team» (участники, открытые приглашения с отзывом, новое приглашение со ссылкой и «Kopieren») — через портал в `document.body`.
- Проверено: `tsc -b`, 32 файла / 239 тестов, 41 тест правил и функций, lint 0 ошибок, build. В браузере на эмуляторах: platformAdmin создал «Tierpark Görlitz» → ссылка → по ссылке создан аккаунт владельца → редактор с ролью «Inhaber» → «Team»: владелец в участниках, приглашение «Bearbeiter» создано и отозвано.
- **Не сделано:** письма с приглашениями (ссылка передаётся вручную), удаление участников и смена ролей, просмотр/правка данных зоопарка (имя, slug) после создания, ролевой UI (viewer/«Plattformzugriff» всё ещё может редактировать локальный контент). Функции в реальный `zoobros-dev` не деплоились.
- **Для реального проекта (владелец):** назначить себе `platformAdmin` можно только Admin SDK (скрипт с сервисным ключом или Cloud Shell) — сделаем при переходе на реальный проект.

**Шаг 3, сделан 2026-12-06 (закоммичено и запушено):** вход и выбор зоопарка.
- Правила: `firestore.rules` — `zoos/{zooId}` читают члены и `platformAdmin` (claim, через `token.get`), пишет только сервер; `members` читают члены зоопарка и сам пользователь, писать нельзя; collection group `members` — только запрос `uid == своя uid`; черновые коллекции `categories|items|assets` — чтение членами, запись owner/admin/editor (структуру уточнит шаг 5); `publications`, `publicMaps`, `domains` — публичное чтение, запись только сервер; прочее запрещено. `storage.rules` — `draft-assets` по ролям, загрузка только `image/*` ≤ 50 МБ и `font/woff2|ttf` ≤ 2 МБ; `published` публично, без записи. Индекс collection group `members.uid` в `firestore.indexes.json`.
- Тесты правил: `tests/rules/*.test.ts` (23 теста, два зоопарка, все роли, чужой зоопарк, аноним, подделка claim), `npm run test:rules` (с шага 4 — `npm run test:firebase`; эмуляторы через `emulators:exec`, отдельный `vitest.rules.config.ts`), отдельный job `security-rules` в CI (Java 21).
- Приложение: `src/application/session.ts` (`AuthService`, `MembershipRepository`, `ZooRole`, `ROLE_LABELS`); адаптеры `src/infrastructure/firebase/` (вход e-mail/пароль, сброс пароля без раскрытия наличия аккаунта, немецкие ошибки, список зоопарков через collection group); `composition-root`: `backendMode()` (`VITE_BACKEND`), `createSessionServices()` — Firebase SDK грузится динамически (отдельный чанк ~180 КБ gzip, в локальном режиме не загружается).
- UI: `SessionGate` (вход, сброс пароля, выбор зоопарка, «нет зоопарка», ошибка) оборачивает `App` в `main.tsx`; `SessionMenu` в topbar (зоопарк, роль, «Zoo wechseln», выход). `sessionStore` помнит выбранный зоопарк в `sessionStorage`; смена зоопарка и выход — перезагрузка страницы. `editorStore.initialize(zooId)`; сброс тестового релиза и стартовый шаблон — только для зоопарка `local`, другие зоопарки начинают с пустого проекта.
- **Контент пока локальный** (IndexedDB на зоопарк) до шага 5. Ролевой UI (viewer только читает) не сделан — права будут проверяться правилами при Firebase-репозиториях.
- Dev: `npm run emulators` → `npm run emulators:seed` (`scripts/seed-emulators.mjs`, REST эмуляторов: зоопарки `zoo-nord`, `zoo-sued`, 7 тестовых аккаунтов, пароль — в скрипте) → `npm run dev:firebase` (порт 5175, `.env.emulators`, в launch.json `dev-firebase`). `.env.example` — для реального проекта (`.env.local`). Запуск эмуляторов из Claude: в окружении Claude Desktop ещё старый PATH — задавать `JAVA_HOME` на JDK 21 перед `npm run emulators` (JDK: `C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot`). То же касается вкладок терминала внутри Claude Desktop: там `java` — старая 1.8, и `npm run emulators` падает с «no longer supports Java version before 21».
- Проверено: `tsc -b`, 32 файла / 233 теста, 23 теста правил, lint 0 ошибок, build. В браузере на эмуляторах: неверный пароль → немецкая ошибка; вход `multi@` → выбор из двух зоопарков; редактор «Testzoo Süd» с пустым проектом и своей IndexedDB; «Zoo wechseln» → снова выбор; выход → экран входа; сброс пароля → нейтральное сообщение. Локальный режим (5173) — без входа, данные «Naturwelten Zoo» на месте.
- **Для реального `zoobros-dev` (владелец, позже):** зарегистрировать Web-App в консоли и прописать конфиг в `.env.local`; включить провайдер Email/Password; задеплоить rules и индексы (`firebase deploy --only firestore,storage`). Пока не делали.

**Шаг 2, сделан 2026-12-06 (закоммичено и запушено):** репозитории привязаны к одному зоопарку.
- `src/application/zoo-id.ts`: `ZooIdSchema`/`parseZooId` — `a–z`, `0–9`, `-` внутри, до 63 символов (годится для путей Firestore/Storage). `zooId` ≠ slug.
- `src/application/repositories.ts`: у `ContentRepository`, `AssetRepository`, `PublishRepository` есть `readonly zooId`; методы не изменились. Новые `ZooRepositories` (три репозитория одного зоопарка) и `ZooRepositoryFactory.forZoo(zooId)`. Другого способа получить репозитории нет — зоопарк нельзя «забыть».
- `composition-root.ts`: `createLocalApplication()` возвращает `forZoo`, `prepareLocalData`, `close`. Локально — **отдельная IndexedDB на зоопарк**; `LOCAL_ZOO_ID = "local"` использует старое имя `zooweb-map-admin`, поэтому данные в браузерах сохраняются (проверено в браузере). Другие зоопарки — `zooweb-map-admin--zoo-{zooId}`. `createLocalZoo(name?, zooId?)` — удобство для тестов.
- `editorStore.ts` работает с `container.forZoo(LOCAL_ZOO_ID)` (до выбора зоопарка после входа).
- Контрактные тесты: `src/test/repository-contract.ts` → `describeRepositoryContract(name, backendFactory)`: валидация `zooId`, CRUD, копия при сохранении, сортировки, дубликаты, неизменяемые версии публикаций и **изоляция двух зоопарков с одинаковыми id**. Подключён для Dexie в `local-repositories.test.ts`; Firebase-адаптеры (шаг 5) подключить к тому же набору.
- Публичный контракт, `MapProjectSchema` и формат шаблона не менялись → клиент не затронут.
- Проверено: `tsc -b` чисто, 30 файлов / 218 тестов, lint 0 ошибок (36 старых предупреждений), админка в браузере открывается с прежними данными, ошибок в консоли нет.

**Firebase-проект (2026-12-06):** Project ID **`zoobros-dev`** (аккаунт владельца, Blaze), Storage `zoobros-dev.firebasestorage.app`, Firestore создан. Регион визуально не проверен — владелец выбирал `europe-west3`; сверить в консоли. Prod-проект — позже, перед пилотом. Старые проекты `zoo-test` (`zoo-test-fa283`, `zoo-test-2c6c3`) не используем и не трогаем.
- **Шаг 1, сделан 2026-12-06 (закоммичено и запушено):** `.firebaserc` (`default`/`dev` → `zoobros-dev`), `firebase.json` (Firestore, Storage, эмуляторы Auth 9099, Firestore 8080, Storage 9199, UI 4000), `firestore.rules` и `storage.rules` — deny all, `firestore.indexes.json` пустой; `firebase-tools` 15.38.1 в devDependencies; `npm run emulators` запускает эмуляторы с демо-проектом `demo-zoobros` (реальный проект не трогается); `.firebase/` и `.firebase-emulator-data/` в `.gitignore`.
- Проверено 2026-12-06: установлен JDK Temurin 21 (`C:\Program Files\Eclipse Adoptium\jdk-21.0.13.10002-hotspot`, через winget; Java 1.8 осталась). Все три эмулятора стартуют, запись в Firestore и Storage без авторизации отклоняется (403). Тесты 198/198, `tsc -b` чисто, lint 0 ошибок. Если `npm run emulators` ругается на Java < 21 — перезапустить терминал/Claude Desktop (PATH) или выставить `JAVA_HOME` на этот JDK. Эмулятор Functions не настроен — добавим вместе с `functions/` (шаг 4, `createZoo`).
- `npm install` сообщает 37 уязвимостей (в основном транзитивные от `firebase-tools`), не разбирались.

**Задача 2026-12-06: подложка Оснабрюка из Illustrator.** Зоопарк прислал вектор `Lageplan-261127.ai` (лежит у владельца в `C:\Users\ssbor\Downloads\Telegram Desktop\`, в репозиторий не кладём). Файл CMYK, 13 слоёв: `Legende`, `Öffnungszeiten`, `Icons WC etc.`, `Beschriftungen Areale`, `div. Beschriftungen` (текст и значки, у нас их рисует UI) + `Pfeile Weg`, `Tiere`, `Treppe`, `Holzplattform & Brücken`, `Gebäude etc.`, `Gehege`, `Wasser`, `Flächen`. Дорожки — один объект `Weg` в слое `Flächen` (залитая область, 25 контуров). Отсутствующие шрифты (Текст → Сопоставить отсутствующие шрифты): `CaesarDressing`, `Inter-Regular`, `Inter-SemiBold` — свободные (OFL, Google Fonts), качать самим; `SparkasseHead-Regular` — фирменный шрифт Sparkasse, не просить, вместо него логотип спонсора. Для подложки шрифты неважны (текст скрыт). Вопросы к зоопарку по файлам — в HANDOFF, раздел 5.
- Скрипт `scripts/illustrator/zoobroo-export-map.jsx` (Illustrator: Datei → Skripte → Anderes Skript, Ctrl+F12). Диалог с галочками слоёв (текстовые слои сняты по умолчанию), ширина, отступ, имя объекта дорожек. Пишет в `<имя>-zoobroo/` рядом с .ai: `basemap.png` (обрезано по рисунку), `wege.json` (контуры дорожек в координатах `0…1` относительно PNG, `fillRule`), `wege.svg` (превью контура поверх PNG), `zoobroo-export.json` (границы, слои). Видимость слоёв восстанавливается, .ai не сохраняется.
- Проверено 2026-12-06 на файле Оснабрюка: `basemap.png` 8000 × 4778, 2,7 МБ, текста нет; контур `Weg` совпадает с дорожками на наложении.
- **Не сделано:** PNG ещё не загружен в админку через «Karte»; точки на карте под новую подложку не переставлены. `wege.json` пока ничем не читается (задел для маршрутов и привязки GPS к дорожкам). Мосты и лестницы (`Holzplattform & Brücken`, `Treppe`) в `Weg` не входят: для графа маршрутов их надо добавить. Баннер «Makatanda» остаётся на подложке (он в одном из оставленных слоёв).
- Скрипт закоммичен (`0d050c3`).
- Дальше по решению владельца — Firebase (раздел 3, шаги 0–10). Шаг 0 сделан, кроме решения по URL/домену.

**Предыдущая задача:** пункты 1–2 плана: «профиль зоопарка» и чистка кода от привязки к конкретному зоопарку (выбрано владельцем 2026-12-02).
**Статус:** готово, проверено владельцем и закоммичено 2026-12-03 в `main`: админка `b3e8c32`, клиент `d54916b`; запушено в `origin/main` обоих репозиториев. Следующую задачу владелец ещё не выбрал (см. раздел 3).
Git: `C:\Users\ssbor\AppData\Local\GitHubDesktop\app-<версия>\resources\app\git\cmd\git.exe` (на 2026-12-06 вечером `app-3.7.2`; после обновления GitHub Desktop папка меняется — бери самую новую `app-*`), в PATH его нет. В PowerShell 5.1 сообщение коммита передавай файлом (`git commit -F файл`), here-string в аргументах ломается.

**Сделано в админке:**
- Удалены 10 мёртвых миграций с контентом Оснабрюка (`src/infrastructure/*-migration.ts`) и их тесты; `migrateMapMarkers` → `prepareLocalData` в `composition-root.ts`.
- `editorStore.ts`: убраны демо-проект Оснабрюка, `migrateLegacyBackground`, `builtin-zoo-map`; вместо них `buildDefaultProject()` (пустой проект с 5 общими категориями).
- Удалены демо-ассеты `public/zooweb/map.png`, `animal-preview.jpg`, `animals/`.
- Профиль зоопарка: `ZooProfileSchema`/`projectProfile()` в `models.ts`, `localizeProfile`, команда `updateProfile` (+ сброс главного входа при удалении точки/категории), операция в `history.ts`, `PublishedProfileSchema` в `public-contract`, публикация профиля, тесты `zoo-profile.test.ts`.
- UI: диалог `ZooProfileDialog.tsx` (кнопка «Zooprofil»), выбор логотипа через Medienverwaltung, логотип защищён от удаления; исправлены пустые плитки Medienverwaltung (`grid-auto-rows: max-content`).
- 2026-12-03: кнопка «Als Startvorlage» в topbar `App.tsx` (только `import.meta.env.DEV`), вызывает `saveStartupTemplate`.
- 2026-12-03: `public/startup-template.json` пересохранён с профилем: `name` «Naturwelten Zoo», `openingHours` «Täglich 9–18 Uhr», `mainEntranceItemId` `map128-entrance`. Остальное содержимое и все 109 ассетов не изменились (проверено сравнением). Тест `chrome-baseline.test.ts` теперь сравнивает шаблон с эталоном 24.09 без `profile` и `updatedAt` и отдельно проверяет профиль.

**Сделано в клиенте:** скопированы `models.ts`, `localization.ts`, `published-zoo-map.ts` (идентичны админке); `visitorStartPosition()` (главный вход из профиля → первая видимая точка `entrance` → `null`); `VISITOR_POSITION` удалена; `document.title` из имени профиля; `npm run sync:admin` выполнен, новые данные `public/data/versions/a3c8417a1f345e67e2ee/`.

**Проверено 2026-12-03:**
- Админка: `tsc -b` чисто, 30 файлов / 198 тестов, `npm run build` успешен. В браузере: профиль сохраняется, «Als Startvorlage» пишет файл.
- Клиент: `tsc -b` чисто, 11 файлов / 93 теста, `npm run build` успешен. В браузере: заголовок «Naturwelten Zoo · Karte», стрелка «вы здесь» и кнопка «Mein Standort» у главного входа, ошибок в консоли нет.

**Осталось:** —

**Сознательно не трогали:**
- механизм `test-release-reset` (`TEST_RELEASE_REVISION` не менялся: браузеры, уже загрузившие шаблон, профиль из него не получат);
- `scripts/`, `backups/`, `prepared-assets/`, `src/domain/*.json` (инструменты подготовки контента Оснабрюка). Их судьбу решает владелец: возможно, вынести из репозитория продукта.
- старая версия данных клиента `public/data/versions/<старый sha>/` осталась на месте (манифест на неё больше не указывает).

**Блокеры / вопросы к владельцу:** —

---

## 3. Следующие шаги

### Редизайн интерфейса (решение владельца 2026-12-06)
Кликабельный прототип (артефакт Claude, приватный): https://claude.ai/artifact/H4zzWmtBgdqsjinfcNHCMd — владелец одобрил («остальное нравится»). Только макет с тестовыми данными, в коде админки ничего не менялось.
- **Меню слева по умолчанию свёрнуто** до полосы иконок (64 px): названия — всплывающими подсказками при наведении на иконку, счётчики — значками на иконках, кнопка «Menü ausklappen/einklappen» внизу (выбор запоминать). Раскрытие всей панели по наведению отвергнуто: курсор постоянно пересекает полосу по пути к списку точек.
- **Каркас:** слева постоянное меню разделов (Karte: Kartenpunkte, Zonen · Inhalte: Veranstaltungen, Ressourcen · Zoo: Zooprofil, Team, Einstellungen); вверху меню — переключатель зоопарка (роль, «Neuen Zoo anlegen»), внизу — аккаунт и выход. Верхняя панель — одна строка: заголовок раздела, язык контента, Undo/Redo/Verlauf, «Gespeichert», «Vorschau», «Veröffentlichen» со счётчиком изменений и окном (live-версия, изменения черновика, «Versionen & Wiederherstellen»). Нижняя статус-строка убирается. Import/Export/«Als Startvorlage», фон карты, языки, зум — в «Einstellungen». Veranstaltungen, Zooprofil, Ressourcen, Team — отдельные экраны вместо диалогов.
- **Редактор точек:** слева поиск, блок «Kategorien» («Alle Kategorien» + каждая категория с цветом, счётчиком и глазком), список точек; в центре карта с плавающей панелью (выбор, поставить точку, зум); справа контекстный инспектор: одна точка (вкладки Inhalt / Darstellung / Fakten), несколько точек, категория, все категории.
- **Групповое редактирование (обязательно):** клик по категории или «Alle Kategorien» открывает настройки маркеров для всех её точек (стиль Nur Bild / Im Kreis / Pin, цвет, размер, значок, обводка, тень); разные значения показываются как «Gemischt». Несколько точек выбираются Shift/Ctrl+клик в списке и на карте, плюс «Alle N Punkte auswählen» в инспекторе категории; групповой инспектор: категория, видимость, стиль, размер, сброс к категории, дублировать/удалить. **Чекбоксов в списках нет** (владелец отказался).
- **Зоны — так же:** «Zonenkategorien» («Alle Zonen» + категории с глазком), список зон, Shift/Ctrl+клик для нескольких; инспектор категории зон (подложка, размер и шрифт названий), одной зоны (название, категория, своё оформление) и нескольких зон.
- **Отложенная логика (сейчас только UI, сделать позже):**
  1. *Категории зон* — в админке сделаны на этапе 3 (`mapSettings.zones.categories`: id, name, visible, `appearance` — переопределение цветов и размера шрифта, `hideAtZoom`; у зоны `categoryId` и `appearanceOverride`; схема `EditorZoneSettingsSchema`, публичная `ZoneSettingsSchema` не менялась). Осталось: публиковать оформление категорий/зон и показывать его в клиенте `ZoobrooClient` (сейчас посетители видят только общую `zones.appearance`; скрытая категория при публикации уже прячет свои зоны через `visible: false`).
  2. *Зум по категориям* вместо одного порога `zones.threshold`: у категории зон — «Ausblenden ab Zoom» (до какого зума видны), у категории точек — «Einblenden ab Zoom» (с какого зума видны). Затрагивает схему, публикацию (`buildPublishedSnapshot`, `public-contract`) и клиент `ZoobrooClient` (логика показа зон/точек по зуму); миграция: старый `threshold` → `hideAtZoom` всех зон и `showAtZoom` всех категорий точек.
  3. *Мультивыбор* — сделан на этапе 2 (точки) и этапе 3 (зоны).
  4. В прототипе также есть «Zoomstufen im Überblick» (полосы диапазонов зума всех категорий) — показать в «Alle Zonen».
- **Этап 1 «каркас» — сделан 2026-12-06 (`11b7dac`):** `AppSidebar.tsx` (меню, свёрнуто по умолчанию, `localStorage` `zoobroo.sidebarExpanded`; переключатель зоопарка, Team только для owner/admin/platformAdmin, выход; заменил `SessionMenu`), `app-sections.ts` (`AppSection`, `SECTION_LABELS`, `useTeamZoo`), `app-shell.css`; верхняя панель в одну строку с окном «Veröffentlichen» (live-версия, кнопка публикации; счётчика изменений нет — нужен учёт изменений с момента публикации); статус-строка удалена. Разделы-экраны: `DialogFrame.tsx` с `layout: 'dialog' | 'page'` у `AssetManager`, `ZooProfileDialog` (на странице «Verwerfen» вместо «Abbrechen»), `TeamDialog`, `EventManager` (свой вариант без DialogFrame, т.к. внутри ConfirmDialog). Выбор файла из инспектора по-прежнему модальный. `SettingsPage.tsx`: фон карты, Export/Import/«Als Startvorlage speichern» (только DEV); «Sprachen & Darstellung» пока только ссылка на «Globale Einstellungen» на карте. Кнопка «Vorschau» в верхней панели переключает превью телефона и в нём превращается в «Editor» (`MapCanvas`: `phonePreviewToggleRequest` + `onPhonePreviewChange`; старый `phonePreviewRequest` по-прежнему открывает превью сразу со списком событий — для «Vorschau» из раздела событий). Карта при уходе в другие разделы не размонтируется (`hidden`), чтобы не терять вид и не открывать заново превью телефона. Попутно: устаревшая сессия Firebase (аккаунт удалён/эмуляторы перезапущены) больше не вешает вход на «Anmeldung wird geprüft» (`firebase-session.ts`). Проверено: tsc, 243 теста, lint 0 ошибок / 36 старых предупреждений; в браузере все разделы локально и Team под owner на эмуляторах.
  - Не сделано на этапе 1: перенос «Globale Einstellungen» (языки, цвета, форма карты, зум) в «Einstellungen»; предупреждение о несохранённом черновике события при уходе из раздела «Veranstaltungen»; дублирующиеся заголовки внутри страниц (шапки бывших диалогов).
- **Этап 2 «редактор точек» — сделан 2026-12-06:** мультивыбор в `editorStore` (`selectedItemIds`; `selectedItemId` задан только при одной точке; `setSelectedItemIds`, `toggleItemSelection`; `updateItems(ids, patch | (item) => patch)`, `duplicateSelected`/`deleteSelected` для нескольких точек — каждая операция одна запись в Undo). Shift/Ctrl/Cmd+клик в списке и на карте (`MapCanvas`: `selectedItemIds`, `onSelect(id, { additive })`). `BulkItemInspector.tsx`: категория, видимость, стиль маркера (Wie Kategorie / Nur Bild / Im Kreis / Pin), размер символа, сброс к категории, дублировать/удалить; разные значения — «Gemischt». `CategoryInspector`: кнопка «Alle N Punkte auswählen» (и для «Alle Kategorien»). `LeftSidebar`: поиск наверху, «Alle Kategorien», заголовок списка «Alle Punkte / Punkte · Kategorie» со счётчиком, тёмная полоса «N Punkte ausgewählt · Aufheben» вместо «Punkt hinzufügen»; заголовок «Inhalt · Kartenpunkte» убран (он в верхней панели). Чекбоксов нет. Проверено: tsc, 246 тестов, lint 0 ошибок/36 старых; в браузере — выбор 29 точек категории, Pin для всех и одна отмена, Shift+клик по маркерам.
  - Не сделано на этапе 2: «Einblenden ab Zoom» у категорий (отложенная логика п. 2); перетаскивание нескольких точек сразу; рамка выделения мышью.
- **Этап 3 «зоны с категориями» — сделан 2026-12-06:** модель в `domain/zones.ts` (`ZoneCategorySchema`, `EditorZoneSchema`, `EditorZoneSettingsSchema` в `MapSettings`; хелперы `zoneCategory`, `effectiveZoneAppearance` = общая → категория → зона, `zoneShown`, `publishedZoneSettings` — убирает категории и поля зон из публикации, скрытая категория → `visible: false`). `ZoneEditor.tsx` переписан: `ZoneSidebar` (Zonenkategorien: «Alle Zonen» — глазок = `enabled`, категории с глазком; список зон с фильтром по категории; Shift/Ctrl+клик; полоса выбора), `ZoneInspector` (пусто / одна зона: имя, категория, видимость, своё оформление / несколько зон / категория: имя, видимость, «Ausblenden ab Zoom», оформление, «Alle N Zonen auswählen», удаление категории — зоны остаются без категории / «Alle Zonen»: зум-переключатель, общее оформление, шрифт — перенесено из левой панели). Новая зона попадает в открытую категорию. `MapCanvas`: оформление по категориям в редакторе и превью, скрытые категории приглушены в редакторе и скрыты в превью, мультивыбор зон. Проверено: tsc, 249 тестов, lint 0/36; в браузере — создание категории, перенос 2 зон, цвет категории на карте, отмена.
  - На этапе 3 не сделано (отложенная логика): оформление категорий/зон и `hideAtZoom` для посетителей; «Zoomstufen im Überblick»; удаление нескольких зон без подтверждения (есть Undo).
- **Порядок переноса (предложение):** каркас (меню, верхняя панель, Einstellungen, разделы-экраны) → редактор точек с категориями и мультивыбором → зоны с категориями (UI) → отложенная логика 1–4 вместе с клиентом.

### Решение владельца 2026-12-06: сначала Firebase и аккаунты, потом Оснабрюк
Данные Оснабрюка (и любого следующего зоопарка) загружаем **не в локальные файлы проекта**, а через админку в Firebase: новый зоопарк = данные в `zoos/{zooId}`, без правок кода и файлов репозитория. Подложку из Illustrator пока в продукт не грузим.

Предложенный порядок (2026-12-06, **ждёт согласования**). База — `docs/PUBLISHING_ARCHITECTURE.md` и `FIREBASE_MIGRATION.md`; ниже то, чего там нет или что надо решить заранее.
0. **Порядок в репозиториях** — сделано 2026-12-06, кроме решения по URL: закоммичены Zoo-Info (клиент `5501b5d`) и скрипт Illustrator (админка `0d050c3`); CI админки `.github/workflows/check.yml` (lint, test, build); `eslint.config.js`, `npm run lint` проходит (0 ошибок, 36 предупреждений: fast-refresh и зависимости хуков в `MapCanvas.tsx` и др., сознательно не трогали). **URL (решение владельца 2026-12-06):** тестируем на стандартном домене Firebase Hosting (`*.web.app`), свой домен позже. Схема — путь `/{slug}` (работает на любом домене, поддомены на `web.app` не настроить). QR-коды для печати делать только после выбора постоянного домена.
1. **Firebase-проекты и эмуляторы:** для пилота `zoobroo-dev` + `zoobroo-prod` (staging — когда появится второй платящий зоопарк). Регион EU (`europe-west3`) выбирается при создании и не меняется. Тариф Blaze + бюджетные алерты. AVV/DPA с Google.
2. **`zooId` в интерфейсах репозиториев** (`src/application/repositories.ts`, сейчас его нет) + общий набор контрактных тестов для локального и Firebase-адаптеров.
3. **Аккаунты:** Firebase Auth (e-mail/пароль, сброс пароля), `members/{uid}` с ролями, выбор зоопарка после входа, rules «deny by default» и тесты в эмуляторе на двух зоопарках — сделано 2026-12-06. Приглашение по ссылке перенесено в шаг 4.
4. **Создание зоопарка как операция платформы:** `platformAdmin` вызывает функцию `createZoo` (zooId, slug, имя, приглашение owner); приглашения сотрудников по ссылке (`createInvite`/`acceptInvite`) и экран в админке для platformAdmin — сделано 2026-12-06 (стандартные категории и иконки нового зоопарка — на шаге 5, вместе с Firebase-контентом). Новый зоопарк сразу получает стандартные категории и иконки платформы (сейчас `builtinIcons` лежат в `public/` админки — их надо превратить в библиотеку платформы и копировать в зоопарк).
5. **Firebase-репозитории контента и медиа:** загрузка больших файлов (подложка 8000 px) с проверкой типа и размера, конфликт `draftRevision` вместо тихой перезаписи — сделано 2026-12-06 (раздел 2).
6. **Публикация на сервере** — сделано 2026-12-07 (раздел 2): Callable Function. Нарезку тайлов, превью и вынос ассетов, которые сейчас делает локальный `sync:admin` клиента, перенести в функцию (sharp). Иначе клиент остаётся привязан к локальным файлам. Функции живут в `functions/` админки и используют тот же `buildPublishedSnapshot`.
7. **Клиент по URL** — сделано 2026-12-07 через `maps/{slug}/manifest.json` в Storage (раздел 2); пакет контракта отложен. Было: `/{slug}` → `publicMaps/{zooId}` → версионный контракт; комплектный снимок и `sync:admin` остаются только для разработки. Контракт для клиента — пакет из репозитория админки вместо ручной копии (третий потребитель — функции).
8. **Хостинг** админки и карты, домен, кэш-заголовки — конфиги и инструкция готовы 2026-12-07 (раздел 2), выкладка и выбор постоянного хостинга/домена — за владельцем.
9. **Экспорт/бэкап зоопарка** (JSON + медиа) и **демо-зоопарк**: текущий «Naturwelten Zoo» импортировать как отдельный тенант — для продаж и как второй зоопарк в тестах изоляции.
10. Только после этого: создать Оснабрюк через админку, загрузить подложку из `zoobroo-export-map.jsx`, расставить точки.

Для пилота упростить: биллинг (Stripe/Paddle) не делать, статус `pilot` ставит `platformAdmin` вручную; App Check сначала в режиме наблюдения. Геопривязка, GPS и QR (пункты 3–5 плана ниже) — после Firebase, но поля геопривязки стоит заложить в модель до наполнения точками.

### Предложенный план до наполнения данными Оснабрюка (2026-12-02)
Предложен 2026-12-02. Пункты 1–2 (основа) сделаны 2026-12-03, порядок остальных **ждёт согласования с владельцем**.

1. ~~**Один продукт без кода под конкретный зоопарк.**~~ Сделано в основном. Правило: если для нового зоопарка приходится менять код, это баг. Остаток: `test-release-reset` и комплектный снимок клиента (до Firebase).
2. **Профиль зоопарка в модели и контракте.** Сделано: название, логотип, часы работы, контакты, ссылки (сайт, билеты, Impressum, Datenschutz), главный вход. Показ часов, контактов и ссылок в клиенте — панель «Zoo-Info» (2026-12-03, подробности в HANDOFF клиента). Не сделано: языки, стартовый вид карты.
3. **Геопривязка карты:**
   - опорные точки `x,y ↔ lat,lng`. Карта нарисованная и не в масштабе, поэтому нужно 4–8+ точек и кусочно-аффинное преобразование или TPS;
   - полигон территории зоопарка;
   - инструмент в админке: точка на карте сопоставляется с точкой на спутниковой подложке.
4. **GPS в клиенте:**
   - перед системным запросом разрешения показывать своё пояснение;
   - круг точности;
   - состояния «вы вне зоопарка» и «слабый сигнал»;
   - сглаживание прыжков позиции;
   - позиция не покидает устройство.

   Калибровку провести на месте в Оснабрюке.
5. **QR-сценарий:**
   - стабильная схема URL на зоопарк. Решить до печати QR, потом её менять нельзя;
   - QR на вольерах открывают карточку животного;
   - QR на указателях задают позицию «вы здесь» без GPS. Это нужно для помещений (аквариум, террариум) и на случай, когда посетитель отказал в разрешении на геопозицию;
   - генератор QR в админке.
6. **Firebase для пилота:**
   - `zooId` с первого дня;
   - регион EU (Франкфурт);
   - публикация → manifest → клиент читает с сервера. `HttpMapRepository` в клиенте уже есть.
7. **Германия, юридическое:**
   - Impressum и Datenschutzerklärung;
   - никаких cookies и трекинга без согласия;
   - шрифты локальные;
   - AVV/DPA с Google и с зоопарком;
   - лицензии на все фото пилота.
8. **Пилотные метрики и фидбек:**
   - анонимная аналитика без cookies: сканы QR, сессии, популярные точки, доля включивших GPS, языки. Это цифры для продаж другим зоопаркам;
   - кнопка «Отзыв» в клиенте;
   - отчёты об ошибках без персональных данных.
9. **Оперативный контент:**
   - кормления и мероприятия (уже есть);
   - баннер-объявления вроде «сегодня вольер X закрыт»;
   - роли, чтобы сотрудники зоопарка сами меняли такое без нас.
10. **Скорость на мобильной сети в зоопарке:**
    - бюджет первой загрузки;
    - WebP/AVIF для фото;
    - превью карты, затем тайлы.

После пилота: маршруты до точки (граф дорожек, безбарьерные пути), push о кормлениях, нидерландский язык (уточнить у зоопарка), онбординг нового зоопарка (шаблон и чек-лист контента), биллинг.

### Техдолг (из анализа кода 2026-12-02)
1. ~~Добавить `eslint.config.js`~~ Сделано 2026-12-06. Остались 36 предупреждений (`react-refresh/only-export-components`, `react-hooks/exhaustive-deps`).
2. Перед продом убрать принудительный сброс `TEST_RELEASE_REVISION` (`src/infrastructure/test-release-reset.ts`).
3. Firebase-миграция: порядок в `docs/PUBLISHING_ARCHITECTURE.md`, раздел «Implementierungsreihenfolge». Для пилота его, вероятно, стоит сократить: биллинг и онбординг многих зоопарков отложить.
4. README (раздел «Startvorlage für neue Browser») ещё упоминает «bisherige Demo» для шаблона `null`: демо удалено, теперь стартует пустой проект.

---

## 4. Ключевые решения

| Дата | Решение | Почему |
|---|---|---|
| — | Координаты точек нормализованы `0…1` | Независимость от разрешения подложки |
| — | Черновик и публикация разделены; публикация — неизменяемый версионированный снимок | См. PUBLISHING_ARCHITECTURE |
| — | Один Firebase-проект на окружение, не на зоопарк | Мультитенантность через `zooId` |
| — | Тестовая фаза: смена `TEST_RELEASE_REVISION` стирает локальные данные всех браузеров | Синхронизация утверждённого baseline |
| 2026-12-02 | Всё, чем отличаются зоопарки, — данные (`MapProject.profile` и т. д.), не код | Один продукт для многих зоопарков |
| 2026-12-03 | Стартовый шаблон = эталон 24.09 + профиль; тест `chrome-baseline` сравнивает без `profile`/`updatedAt` | Профиль добавлен поверх утверждённых данных, остальное не менялось |
| 2026-12-06 | Зоопарки (начиная с Оснабрюка) заводятся только через админку в Firebase, без локальных файлов в репозитории. Сначала Firebase и аккаунты, потом наполнение | Новый клиент не должен требовать правок кода или файлов |
| 2026-12-06 | Адрес карты зоопарка — путь `/{slug}`; на этапе тестов домен Firebase Hosting (`*.web.app`) | Путь работает на любом домене; домен можно сменить до печати QR, slug — нельзя |
| 2026-12-06 | Репозитории получаются только через `forZoo(zooId)` и привязаны к одному зоопарку; сигнатуры методов без `zooId`. Локальный бэкенд — отдельная IndexedDB на зоопарк | Зоопарк нельзя забыть передать; меньше правок в store и хелперах; изоляция проверяется общими контрактными тестами для Dexie и Firebase |
| 2026-12-06 | Режим бэкенда через `VITE_BACKEND` (`local` по умолчанию / `firebase`); Firebase SDK грузится динамически. Выбранный зоопарк — в `sessionStorage`, смена зоопарка = перезагрузка | Локальная разработка и тесты без Firebase; editor store — синглтон, перезагрузка надёжнее сброса состояния |
| 2026-12-06 | Приглашения перенесены в шаг 4 (вместе с `createZoo`): членства пишет только серверный код | Правила запрещают клиенту писать `members`; нужен Functions |
| 2026-12-06 | Функции собираются esbuild-бандлом и импортируют общий код из `src/application/` напрямую | Одна схема валидации для админки и сервера без отдельного npm-пакета; тот же путь для публикации (шаг 6) |
| 2026-12-06 | Приглашение = одноразовая ссылка (7 дней, SHA-256 в Firestore); аккаунт для нового человека создаёт сервер при принятии | Без открытой регистрации; ссылку пока передаём вручную |
| 2026-12-06 | Черновик в Firestore: документ карты + отдельные документы категорий/точек/событий, порядок — массивами в документе карты; `draftRevision` проверяется транзакцией и правилами (+1) | Перемещение точки пишет один документ, большой зоопарк не упирается в 1 МиБ, параллельная правка не теряется молча |
| 2026-12-06 | Стандартные категории и иконки копирует в новый зоопарк сам редактор при первом открытии (не `createZoo`) | Иконки лежат в админке; функции они не нужны; копия у каждого зоопарка — изоляция |
| 2026-12-07 | Публикует только функция `publishMap` из сохранённого черновика; публиковать могут owner/admin/editor; редактор передаёт свою `draftRevision` | Админка не собирает публичные данные сама; посетители видят ровно то, что сохранено и проверено |
| 2026-12-07 | Опубликованные медиа и тайлы — неизменяемые пути вне номера версии (по пути загрузки / хешу растра), новая версия пишет только `map.json`; манифест — и `publicMaps/{zooId}`, и `published/manifest.json` | Повторная публикация за доли секунды без копирования; клиент читает тот же формат манифеста, что и сейчас |
| 2026-12-07 | Создатель зоопарка (команда ZooBroo) сразу становится его участником с ролью `admin`; у platformAdmin нет скрытого права править любой зоопарк | Первичная настройка без лишних шагов; доступ ZooBroo виден зоопарку в «Team» и снимается удалением участника (для AVV лучше, чем бессрочный скрытый доступ) |
| 2026-12-07 | Админка и карта — отдельные сайты Firebase Hosting в одном проекте (`zoobros-dev-admin`, `zoobros-dev`), каждый выкладывается из своего репозитория; Firebase Hosting пока тестовый, постоянный хостинг (возможно IONOS) решим позже | Сборки — статические сайты, хостинг меняется без правок кода; данные в любом случае в Firebase |
| 2026-12-07 | Web-конфиг Firebase для хостинга коммитится (`.env.hosting`) | Он публичен по устройству; доступ решают Auth и правила |
| 2026-12-07 | Карта посетителя находит зоопарк по адресу через `maps/{slug}/manifest.json` в Storage (один публичный файл), не через Firestore | Один запрос, без Firebase SDK в PWA; манифест того же формата, что уже читает клиент |
| 2026-12-07 | Имя опубликованного `map.json` содержит его хеш | Кэш `immutable` безопасен, даже если номера версий начнутся заново |
| 2026-12-06 | Посетителям отдаём растровую подложку (PNG → тайлы), вектор зоопарка — исходник. Подложка без текста и значков; дорожки выгружаются отдельно (`wege.json`) | Тайлы быстрые и одинаковые на всех телефонах; текст и значки рисует наш UI на нужном языке; контур дорожек нужен для маршрутов и GPS |

---

## 5. Известные проблемы / техдолг

- `git` не в PATH в PowerShell на машине разработчика (путь к `git.exe` из GitHub Desktop — в разделе 2).
- `src/components/MapCanvas.tsx` — ~1700 строк, кандидат на разбиение.
- Язык UI и документации — немецкий; этот файл — на русском.

### Домен и постоянный хостинг (открыто, обсуждено 2026-12-07)
- Владелец склоняется к IONOS как основному хостингу; Firebase Hosting пока тестовый. Решение отложено.
- Рекомендация Claude: домен купить/держать в IONOS и направить через DNS на Firebase Hosting (Firebase: «Benutzerdefinierte Domain hinzufügen» → TXT для подтверждения + A-записи в DNS IONOS → Firebase сам выпускает HTTPS-сертификат). Плюсы: свой адрес в QR-кодах (например `karte.zoobroo.de/{slug}`), CDN и выкладка одной командой; хостинг потом можно сменить, поменяв DNS, а QR-коды останутся. Полностью на IONOS — `dist/` + `.htaccess` с теми же правилами, что в `firebase.json`.
- Для Datenschutz важно: данные карты, тайлы и фото в любом случае грузятся из Firebase Storage (Google), независимо от хостинга оболочки.
- Домен выбрать **до печати QR-кодов**; после этого меняется только хостинг за ним.

### Вопросы к Zoo Osnabrück (предложены 2026-12-06, ещё не отправлены)
Сейчас: права на рисунок карты для цифрового использования (автор, подпись «Karte: …»); обязательства перед спонсорами на карте (Tetra, Q1, noz, Sparkasse и др.) и их логотипы в векторе с разрешением; логотип зоопарка (SVG) и фирменные цвета; есть ли точный план в масштабе (CAD/DWG, кадастр, GPS входов) для геопривязки; кто в зоопарке будет вести карту и как часто меняется файл.
Позже (к наполнению): список точек с часами работы, кормления и мероприятия, тексты и фото животных с правами, языки, безбарьерные пути, Impressum/Datenschutz, где будут висеть QR-коды.

---

## 6. Как работать с проектом (шпаргалка)

```powershell
npm install
npm run dev      # http://127.0.0.1:5173
npm test         # vitest, на 2026-12-07: 34 файла / 254 теста — все зелёные (+78 в test:firebase)
npx tsc -b       # проверка типов
npm run lint     # ESLint 9, eslint.config.js; ошибок быть не должно
npm run test:firebase  # правила + функции в эмуляторах (нужны Java 21 и npm install --prefix functions)
npm run build
npm run build:emulators  # сборка против эмуляторов; npm run emulators отдаёт её на http://127.0.0.1:5002
npm run build:hosting    # сборка для Firebase Hosting (.env.hosting; без apiKey/appId останавливается)
npm run deploy:admin     # выкладка админки (сайт zoobros-dev-admin), пошагово — docs/DEPLOYMENT.md
```

- Запуск из Claude Desktop: конфиги в `.claude/launch.json`: `dev` (админка, локальный режим, 5173), `dev-firebase` (админка против эмуляторов, 5175), `client` (комплектная карта, 5174), `client-emulators` (карта по `/{slug}` из эмуляторов, 5176).
- Встроенный браузер Claude Desktop не регистрирует сервис-воркеры (PWA там не проверить) и, когда скрыт, тормозит загрузку картинок как фоновая вкладка.
- Архитектура слоёв: `domain → application → infrastructure`, UI в `components`, состояние в `store/editorStore.ts`. Единственная точка сборки репозиториев: `src/infrastructure/composition-root.ts`.
- Стартовые данные: `public/startup-template.json` (~19 МБ, ассеты в base64).

---

## 7. Журнал сессий

Новые записи — сверху. Кратко: что сделано, что осталось.

### 2026-12-10 (надписи зон картинками)
- Зона может показываться фирменной надписью-картинкой (модель, публикация, клиент, редактор, инспектор, пакет). Illustrator-скрипт выгружает надписи участков в `lettering/`; пакет Оснабрюка использует их. Проверено на эмуляторах вплоть до клиента. По замечаниям владельца: все зоны вместе (скрытие налезающих — опция, по умолчанию выкл.), все точки появляются на одном пороге с исчезновением зон, все точки «Im Kreis».

### 2026-12-08 (зоны в пакете наполнения)
- Пакет умеет зоны и категории зон (применение, экспорт, удаление, выравнивание). Пакет Оснабрюка: 14 зон + отдельный `osnabrueck-zonen.json`. Налезающие названия зон скрываются (клиент и превью админки, приоритет = порядок зон). Тесты 279 / 111, проверено в браузере на эмуляторах. Закоммичено (`25e3569` / `c6c30ca`) и выложено; в `zoo-osna-test` зоны загружает владелец.

### 2026-12-08 (Оснабрюк в zoobros-dev, публичная ссылка)
- Пакет Оснабрюка загружен владельцем в `zoo-osna-test` и опубликован: https://zoobros-dev.web.app/zoo-osna-test. В окне «Veröffentlichen» админки добавлен блок «Öffentliche Karte» (ссылка, копировать, открыть). 274 теста, tsc, lint; проверено в браузере на эмуляторах. Закоммичено и запушено `b9d1154`, админка выложена в `zoobros-dev`.

### 2026-12-08 (пакет Оснабрюка: рисунки зоопарка как маркеры)
- Illustrator-скрипт: `objects/<n>.png` (объекты по одному, квадратные, прозрачные). Пакет пересобран: животные и сервис — картинки с плана, подложка без слоя `Tiere`, исправлены места Baumhaus и входов. Проверено на эмуляторах. В `zoobros-dev` не применялся.

### 2026-12-07 (пакет Оснабрюка)
- Собран `osnabrueck-paket.json` (10 категорий, 91 точка, подложка) из `markers.json` и листов миниатюр, проверен на эмуляторах (apply, повтор без изменений, редактор, превью телефона). В `zoobros-dev` не применялся; 11 видов — проверить с зоопарком. Подробности — раздел 2.

### 2026-12-07 (пакеты наполнения, слой 2 — координаты)
- Совмещение карт по контрольным точкам, `npm run zoo:geo -- align|preview|sheet`, Illustrator-экспорт `markers.json` + `reference.png` с запуском без диалога через COM. На Оснабрюке: 117 объектов, лист миниатюр и наложение проверены глазами, координаты точные. 270 тестов. Закоммичено и запушено (проверки перед коммитом — раздел 2).

### 2026-12-07 (пакеты наполнения для ИИ, ядро)
- `content-pack.ts` (формат, применение, экспорт), `image-size.ts`, CLI `npm run zoo -- export|plan|apply`, `docs/CONTENT_PACKS.md`. 266 тестов, tsc, lint; проверено на эмуляторах (plan → apply → повторный apply без изменений → export). Закоммичено и запушено. Дальше — инструменты координат, затем MCP и skill (план в разделе 2).

### 2026-12-07 (выкладка в zoobros-dev)
- Вместе с владельцем выложены правила, функции, админка и карта; CORS и platformAdmin. Заголовки кэша проверены вживую. Вариант Б: создатель зоопарка — его `admin`; понятная ошибка для platformAdmin без роли; функции и админка перевыложены. Владелец проверил вживую: всё работает, PWA на компьютере ставится; добавлен индикатор публикации. Закоммичено и запушено `cc082e2`. PWA на телефоне тоже ставится (первая попытка сорвалась из-за интернета). GitHub Secret Scanning сработал на публичный Firebase-ключ: владелец ограничил ключ 5 API и сайтами, шаг описан в `docs/DEPLOYMENT.md`; алерт закрыть как «False positive».

### 2026-12-07 (Firebase, шаг 8)
- Конфиги Firebase Hosting для админки и карты, `.env.hosting`, проверка конфигурации перед сборкой, `cors.json`, `docs/DEPLOYMENT.md`. Проверено на эмуляторах Hosting (кроме заголовков и сервис-воркера). Выкладка — за владельцем. Закоммичено и запушено (админка `cca91e3`, клиент `9538c31`).

### 2026-12-07 (Firebase, шаг 7)
- Карта посетителя по адресу `/{slug}`: `maps/{slug}/manifest.json`, экраны «нет зоопарка» и «не найдено», последний зоопарк для установленного приложения; хеш в имени `map.json`; зарезервированные slug. Тесты зелёные в обоих репозиториях, проверено в браузере на эмуляторах. Закоммичено и запушено (админка `0e096c9`, клиент `49049ee`). Пакет контракта отложен.

### 2026-12-07 (Firebase, шаг 6)
- Функция `publishMap`: снимок из сохранённого черновика, копия медиа, тайлы через sharp, манифест в `publicMaps` и `manifest.json`. Порт `publishDraft`, редактор ждёт автосохранения. Тесты в эмуляторах (77), проверено в браузере вместе с клиентом без правок его кода. Подробности — раздел 2. Закоммичено и запушено `87155d0`.

### 2026-12-06 (Firebase, шаг 5)
- Черновик и медиа в Firestore/Storage, конфликт ревизий, правила под новую структуру, контрактные тесты для Firebase в эмуляторах (71 тест), проверено в браузере (owner, viewer, локальный режим). Публикации пока в браузере до шага 6. Подробности — раздел 2. Закоммичено и запушено `46b3a03`.

### 2026-12-06 (оформление и зум по категориям для посетителей) — закоммичено и запушено, оба репозитория
- Перед коммитом проверено: админка `tsc -b`, lint 0 ошибок/36, 34 файла / 253 теста, build; клиент `tsc -b`, 101 тест, build. `zones.ts` и `published-zoo-map.ts` в клиенте совпадают с админкой; `models.ts` отличается намеренно (`zones`: в клиенте публичная `ZoneSettingsSchema`, в админке `EditorZoneSettingsSchema`). Мелочь: ползунок «Ausblenden ab Zoom» у категории зон начинается со 100 %, хотя схема допускает от 10 %.
- **Сделано (админка):** контракт расширен необязательными полями (старые снимки валидны): у опубликованной зоны `appearanceOverride` (категория + зона) и `hideAtZoom` (из категории зон); у опубликованной категории точек `showAtZoom`. `domain/zones.ts`: `PublishedZoneSchema`, `publishedZoneSettings` (идемпотентна), `publishedZoneAppearance`, `zoneHideAt`, `zoneVisibleAt`, `showZones`, `pointsVisibleAt` (без `showAtZoom` — как раньше: точки после общего порога), `zoomBreakpoints`. `MapCategorySchema.showAtZoom`; `CategoryInspector`: блок «Einblenden ab Zoom» (переключатель «Eigene Zoomstufe» + ползунок, иначе «Automatisch … ab X %»); в инспекторе категории зон — кнопка «Gemeinsamen Umschaltpunkt verwenden», убраны пометки «только в редакторе». Превью телефона в `MapCanvas` показывает зоны/точки по их диапазонам (ключи `previewZoneKey`/`previewPointKey`, маркеры не пересоздаются на каждом кадре). Тесты: 251 + новые в `zones.test.ts` (все зелёные), tsc, lint 0/36.
- **Сделано (клиент `ZoobrooClient`):** скопированы `src/domain/zones.ts` и `src/public-contract/published-zoo-map.ts` из админки; `models.ts`: `showAtZoom`. `zone-visibility.ts`: `observeZoomBands` (сообщает масштаб только при пересечении границы) вместо `observeZoneVisibility`. `MapCanvas.tsx`: панели больше не переключаются целиком — видимость каждого маркера зоны/точки ставится по `zoneVisibleAt`/`pointsVisibleAt` (`applyZoomVisibilityRef`), оформление зоны `publishedZoneAppearance`, клик по зоне приближает за `max(порог, hideAt зоны)`, фокус точки — до `showAtZoom` её категории. `npm test` 101 зелёный, `npm run build` ок.
- **Проверено в браузере:** админка — «Tiere» с «Sichtbar ab 300 %»: после порога зон видны 12 прочих точек, 29 животных появляются позже (изменение откатили Undo). Клиент со старым снимком (без диапазонов) — поведение прежнее: 6 зон → при приближении 41 точка, при отдалении снова зоны.
- Клиент с реальными диапазонами проверен в браузере на временном снимке (все пороги в обе стороны, оформление зоны, клик по зоне); данные клиента возвращены. **Не сделано:** «Zoomstufen im Überblick».

### 2026-12-06 (переключатель зоопарков)
- Меню зоопарков в левой панели только у тех, у кого больше одного зоопарка, и у platformAdmin (решение: владельцу хотелось только для себя; оставили и людям с несколькими зоопарками, иначе им пришлось бы выходить из аккаунта). У остальных блок зоопарка — просто подпись. Меню: сразу список зоопарков с ролью и галочкой у текущего, клик открывает зоопарк (`sessionStore.openZoo`, перезагрузка); у platformAdmin внизу «Neuen Zoo anlegen» (→ экран выбора с формой). Меню открывается справа от полосы. Проверено: 251 тест, tsc, lint; в браузере на эмуляторах — platformAdmin переключился Nord → Süd. Закоммичено и запушено.

### 2026-12-06 (редизайн UI, этап 3 — зоны с категориями)
- Категории зон в модели админки, новая левая панель и инспекторы зон (одна/несколько/категория/все), оформление по категориям в редакторе, скрытая категория прячет зоны при публикации; публичный контракт не менялся. Проверено тестами и в браузере, закоммичено и запушено.

### 2026-12-06 (редизайн UI, этап 2 — редактор точек)
- Мультивыбор точек (Shift/Ctrl+клик, «Alle N Punkte auswählen» из категории), групповой инспектор, групповые операции одной записью Undo, левая панель по прототипу. Проверено тестами и в браузере, закоммичено и запушено. Дальше — этап 3: зоны (категории зон — пока только UI).

### 2026-12-06 (сборка на Vercel)
- Production-деплой `zoo-broo-admin` на Vercel падал с шага 4 (`5f6ef56`): корневой `tsc -b` проверял `tests/functions`, а они импортируют `functions/src` с зависимостями из `functions/node_modules`, которые Vercel не ставит. Исправлено: `tsconfig.node.json` исключает `tests/functions`, их типы проверяет `functions/tsconfig.json` (`npm --prefix functions run typecheck`, в CI уже есть). Ошибка воспроизведена локально (`tsc -b` без `functions/node_modules`); после правки корневой `tsc` не видит ни одного файла из `functions/`, `npm run build` проходит. Закоммичено `af2276b`; результат деплоя на Vercel после пуша не проверен.

### 2026-12-06 (редизайн UI, этап 1 — каркас)
- Новое меню слева (свёрнуто по умолчанию), верхняя панель в одну строку, разделы вместо диалогов, экран «Einstellungen», удалена статус-строка; исправлено зависание входа при устаревшей сессии Firebase. tsc, 243 теста, lint зелёные, проверено в браузере. Закоммичено `11b7dac`.

### 2026-12-06 (редизайн UI, прототип)
- Шаг 4 Firebase закоммичен и запушен (`5f6ef56`). Эмуляторы из вкладок терминала Claude Desktop запускаются только с `JAVA_HOME` на JDK 21 (см. шпаргалку).
- Сделан и согласован прототип нового интерфейса (ссылка и решения — «Следующие шаги → Редизайн интерфейса»): меню слева, верхняя панель в одну строку, групповое редактирование через категории и Shift+клик, без чекбоксов, категории зон, зум появления/исчезновения по категориям. Код админки не менялся; логика категорий зон и зума по категориям записана как отложенная.

### 2026-12-06 (Firebase, шаг 4)
- `functions/` (createZoo, createInvite, describeInvite, acceptInvite), правила для `invites`/`slugs`, 11 тестов функций; клиент: экран приглашения, создание зоопарка у platformAdmin, диалог «Team». Проверено в браузере на эмуляторах. Не закоммичено.

### 2026-12-06 (Firebase, шаг 3)
- Правила Firestore/Storage по зоопаркам и ролям + 23 теста в эмуляторе (CI job). Вход, сброс пароля, выбор зоопарка, меню сессии; режим `VITE_BACKEND`; сид эмуляторов; `dev:firebase`. Проверено в браузере. Приглашения → шаг 4. Закоммичено и запушено.

### 2026-12-06 (Firebase, шаг 2)
- `zooId` в репозиториях: `forZoo(zooId)`, `ZooIdSchema`, IndexedDB на зоопарк, общий набор контрактных тестов (+20 тестов, всего 218). Данные в браузере сохраняются. Закоммичено и запушено (`9fec5c4`).

### 2026-12-06 (Firebase, шаг 1)
- Владелец создал проект `zoobros-dev` (Blaze, Firestore + Storage). В репозиторий добавлены конфиги Firebase, rules deny all, `firebase-tools`, `npm run emulators`. Поставлен JDK 21, все эмуляторы (Auth, Firestore, Storage) проверены, deny-all работает. Закоммичено и запушено.

### 2026-12-06
- Разобран `Lageplan-261127.ai` Оснабрюка (слои — в разделе 2). Написан и проверен `scripts/illustrator/zoobroo-export-map.jsx`: PNG 8000 px без текста + контур дорожек `wege.json`/`wege.svg`. Не закоммичено, в админку подложка не загружена.
- Владелец решил: сначала Firebase и аккаунты, Оснабрюк загружать уже через Firebase. Порядок из 10 шагов (раздел 3) согласован.
- Шаг 0: коммиты `5501b5d` (клиент) и `0d050c3` (админка), CI и ESLint в админке. Lint 0 ошибок, 198 тестов, build зелёные. Запушено в `origin/main` обоих репозиториев. URL: путь `/{slug}`, тесты на `*.web.app`, свой домен позже.

### 2026-12-03 (вторая задача)
- В клиенте сделана панель «Zoo-Info» (часы, билеты, сайт, контакты, вход, Impressum/Datenschutz). Админку не меняли. Клиент не закоммичен.

### 2026-12-03
- Добавлена кнопка «Als Startvorlage» (dev-only) в topbar.
- Стартовый шаблон пересохранён с профилем «Naturwelten Zoo»; тест `chrome-baseline` адаптирован.
- Клиент: `sync:admin` выполнен (пришлось остановить dev-сервер клиента, державший `manifest.json`), проверен в браузере: профиль, заголовок, стрелка у главного входа.
- Тесты и сборка обоих репозиториев зелёные. Владелец проверил в браузере; закоммичено: админка `b3e8c32`, клиент `d54916b`.

### 2026-12-02
- Изучен проект, составлен обзор архитектуры (см. разделы выше).
- Добавлен `.claude/launch.json` (dev-сервер на 5173).
- Созданы `HANDOFF.md` и `CLAUDE.md` для передачи контекста между чатами.
- Записана связь с клиентом `ZoobrooClient` (через `sync:admin`).
- Зафиксировано: вся работа ведётся только в двух репозиториях (ZooBrooAdmin и ZoobrooClient), любые другие папки считаются устаревшими.
- Записано видение продукта и пилот Zoo Osnabrück (подтверждено владельцем), ближайшие цели и предложенный план до наполнения данными.
- Начаты пункты 1–2 плана: удалены миграции и демо Оснабрюка, сделан профиль зоопарка (модель, публикация, контракт, UI, клиент).
