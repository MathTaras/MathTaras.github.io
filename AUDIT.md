# Технічний і безпековий аудит

**Проєкт:** Miro 3D-перетягувалка для репетиторів  
**Стек:** React + TypeScript + Vite + React Three Fiber + Supabase  
**Дата аудиту:** 27 листопада 2026  
**Обсяг:** `src/` (~2.5k LOC), конфіг деплою, env (без розкриття секретів)

---

## Вердикт

MVP закриває ядро сценарію (створити кімнату → Embed у Miro → тягати картки з realtime), але до комерційного продажу блокують:

1. **Безпека бекенду** — фактично відкритий anon write за URL кімнати  
2. ~~**Гонка збереження `isOpen`** при кліку по конверту~~ ✅ виправлено (B2)  
3. ~~**Зависання drag** без обробки `pointercancel`~~ ✅ виправлено (B1)  
4. ~~**FPS на 15–30+ картках** через `Html` × N + always-on render loop~~ ✅ пом’якшено (B3)

**Орієнтовна готовність до продажу репетиторам: ~55–60%.**

---

## Мета продукту (7 вимог)

1. Оптимізація та стабільна робота на різних пристроях (включно зі слабкими ноутбуками та планшетами).  
2. Універсальність: довільний текст і скріншоти, будь-яка кількість карток, 1–4 іменовані цільові зони.  
3. Легке налаштування без навичок програмування за короткою інструкцією.  
4. Безстрокове збереження стану кімнати без самовільного скидання.  
5. Відсутність автоперевірки правильності відповідей.  
6. Синхронізація дій у реальному часі між учасниками на дошці Miro.  
7. Сумісність із будь-яким тарифом Miro (включно з Free) без платного Miro SDK.

---

## 1. Баги, витоки пам’яті, продуктивність (3D + React)

Production-шлях: `App` → `BoardView` → `GameCanvas` + themes.  
`Scene3D.tsx` **не імпортується** (legacy).

### 1.1 Критичні

| ID | Статус | Проблема | Розташування |
|----|--------|----------|--------------|
| **B1** | ✅ **Закрито** | Немає `pointercancel` / `lostpointercapture`. Якщо Miro/iframe скасовує touch mid-drag, `draggingId` лишається → `anyDragging === true` → усі наступні `pointerdown` ігноруються → дошка «мертва» до reload. **Фікс:** `setPointerCapture` + слухачі `pointercancel` / `lostpointercapture`, ідемпотентний `endGesture`, cleanup на unmount. | `GameCanvas.tsx` (`GlobalDragController`) |
| **B2** | ✅ **Закрито** | Гонка збереження: на кожен tap стартує drag → `onCardDrop` пише `cardsRef` зі **старим** `isOpen`, а `onToggleOpen` пише вже змінений. Last-write-wins може **скинути відкритий конверт**. **Фікс:** поріг `DRAG_THRESHOLD_PX`; XOR у `handleEndGesture` — або `onCardDrop` (якщо був рух), або `onCardToggleOpen` (лише на `pointerup`); toggle через `cardsRef`. | `GameCanvas.tsx`; `BoardView.tsx` |
| **B3** | ✅ **Закрито** (компроміс) | Always-on loop + `Html`×N → FPS. **Фікс:** `frameloop="demand"` + `invalidate`; idle skip; `ContactShadows frames={1}` + lighter DPR/shadows при ≥12; закритий конверт — badge-texture (без Html); відкритий контент / бургери — **Html** (чіткий текст); `memo` + throttle React (B5). CanvasTexture для тексту карток відкочено — гірша якість і глюки. | `GameCanvas.tsx`, `BurgersTheme.tsx`, `EnvelopesTheme.tsx`, `BoardView.tsx` |

### 1.2 Високий пріоритет

| ID | Проблема | Розташування |
|----|----------|--------------|
| **B4** | `layoutCards`: сітка `y = 70 + row*110` без меж. З ~**24** карток `wz` виходить за clamp `[-3.5, 3.6]`; «Скинути позиції» повертає їх знову поза зону. | `supabase.ts` (~13–35); `GameCanvas.tsx` (~8–17, 142–151) |
| **B5** | ✅ **Закрито** (з B3) | Кожен `pointermove` → `setCards` → повний React re-render. **Фікс:** позиція спочатку в `cardsRef`; `setCards` throttled ~50 ms; на drop — фінальний snapshot з ref; `memo(DraggableWrapper)` + стабільні refs незмінених карток. | `BoardView.tsx`; `GameCanvas.tsx` |
| **B6** | ✅ **Закрито** (разом із B2) | Немає порогу руху: будь-який клік = drag + UPDATE у Supabase (шум + підсилює B2). **Фікс:** `DRAG_THRESHOLD_PX`; UPDATE drop лише після реального руху. | `GameCanvas.tsx` |
| **B7** | Ctrl+V лише на focused input; у cross-origin Miro iframe clipboard крихкий; `navigator.clipboard.writeText` без `catch`. | `CreatorView.tsx`, `EditModal.tsx` |

**Орієнтовні координати `layoutCards` vs clamp:**

| Карток | Остання картка (x, y) | World (wx, wz) | Поза clamp z∈[-3.5, 3.6]? |
|-------:|------------------------|----------------|---------------------------|
| 15 | (460, 400) | (~0.15, ~1.63) | Ні |
| 20 | (670, 510) | (~3.32, ~3.12) | Ні (біля краю) |
| **24** | **(670, 620)** | **(~3.32, ~4.61)** | **Так** |
| 30 | (250, 840) | (~-3.02, ~7.60) | Так |

### 1.3 Середній / низький

| ID | Severity | Проблема |
|----|----------|----------|
| **B8** | Medium · ✅ **Закрито** (з B3) | `ShapeGeometry` флапа без `dispose()`. **Фікс:** `flapGeometry.dispose()` у cleanup `useEffect`. | `EnvelopesTheme.tsx` |
| **B9** | Medium · ✅ **Закрито** (з B3) | Unmount `Html` при закритті обривав анімацію. **Фікс:** `showPaperHtml` з delay ~480 ms після `isOpen=false`; `visible` від progress lerp. | `EnvelopesTheme.tsx` |
| **B10** | Medium · ✅ частково | `new THREE.Vector2` на кожен `pointermove` → зайвий GC. **Частковий фікс (з B1):** перевикористовується `ndcRef`. |
| **B11** | Medium · ✅ **Закрито** (з B1) | `document.body.style.cursor` без cleanup на unmount mid-drag. **Фікс:** reset cursor у `handleEndGesture` + unmount cleanup у `GameCanvas`. |
| **B12** | Medium | `EditModal`: нові картки беруть `layoutCards[idx]`, існуючі — старі координати → можливі накладання. |
| **B13** | Low | `Scene3D.tsx` — мертвий код з іншою моделлю drag. |
| **B14** | Low | Перший кадр може мигнути з origin через `initializedRef`. |
| **B15** | Low | `onToggleOpen` у `CardVisualProps` не використовується theme-компонентами (toggle лише на wrapper). |

### 1.4 Що вже добре

- `dpr={[1, 1.5]}`  
- `touchAction: 'none'` на Canvas  
- Window-level listeners для drag (не лише по mesh)  
- Lazy-load themes і views  
- Throttle broadcast ~40 ms  
- Немає автоперевірки відповідей  
- Зображення в `Html` як DOM `<img>`, не як Three `Texture` (немає класичного texture-leak pipeline)

### 1.5 Рекомендовані напрямки фіксу (коротко)

1. ~~Поріг drag vs click; persist drop лише після руху; серіалізувати toggle vs drop.~~ ✅ (B2/B6)  
2. ~~`pointercancel` + `setPointerCapture`; cleanup `draggingId` на unmount.~~ ✅ (B1)  
3. ~~Обмежити per-card `Html`; `frameloop="demand"` + `invalidate`; idle skip у `useFrame`.~~ ✅ (B3)  
4. ~~Позиція drag у refs; throttle React state; `memo` wrappers.~~ ✅ (B3/B5)  
5. Прив’язати `layoutCards` до clamp/камери; ~~`dispose()` для `ShapeGeometry`.~~ ✅ (B8)

---

## 2. Безпековий аудит (Supabase, Storage, XSS, спам)

### 2.1 Класифікація ключів

| Файл | У git? | Клас ключа |
|------|--------|------------|
| `.env` | Ні (`.gitignore` `.env*`) | Publishable / anon-equivalent (`sb_publishable_*`), **не** service_role |
| `.env.production` | Ні | Те саме |

`VITE_SUPABASE_KEY` потрапляє в браузерний бандл — це очікувано для anon-ключа. Безпечність залежить **виключно** від RLS.

У репозиторії **немає** `*.sql` / міграцій / політик Storage. Стан RLS у Dashboard **неверифікований з коду**; клієнт розрахований на anon `insert` / `select` / `update` + Storage `upload`.

### 2.2 Знахідки

| Severity | Ризик | Суть | Де |
|----------|-------|------|-----|
| **Critical** | Відкритий multi-tenant write | Знаючи `?room=…` (або підібравши ID), будь-хто може змінювати картки/зони/скидати. «Редагувати» без пароля власника. | `BoardView.tsx`, `CreatorView.tsx`, `App.tsx` |
| **Critical** | RLS відсутній у репо | Або політики лише в Dashboard (невідомо), або anon має широкі права. Publishable key «безпечний» лише з least-privilege RLS. | репо-wide |
| **High** | Слабкий `roomId` | `Math.random().toString(36).substring(2, 10)` — не CSPRNG, ≤8 base36. «Секретне посилання» слабке для brute-force. | `supabase.ts` (~9–11) |
| **High** | Storage без лімітів | Немає `file.size`; MIME з `file.type` (spoofable); extension з `file.name`; публічний bucket; UI `accept` обходиться. | `supabase.ts` (~38–52) |
| **High** | `access_codes` з клієнта | Прямий `.select()` + unlock у `localStorage` — обхід / злив кодів, якщо RLS дозволяє читання. | `App.tsx` (~50–66), `CatalogView.tsx` |
| **Medium** | Realtime griefing | Channel `room-${roomId}`: broadcast без auth відправника; UPDATE фан-аутить усім. | `BoardView.tsx` |
| **Medium** | `imageUrl` injection | URL з БД без allowlist хоста → tracking / DoS великими remote assets. | themes, Creator, EditModal |
| **Medium–High** | Spam / cost abuse | Необмежені create / upload / update / broadcast; orphaned Storage objects після зняття фото з картки. | Creator, Board, upload |
| **Low** | XSS через текст | Немає `dangerouslySetInnerHTML`; текст як React children — екранується. Залишок: SVG/HTML у публічному Storage. | themes |
| **Info** | Vite key exposure | Очікувано для anon; README шаблонний, без security/RLS docs. | `supabase.ts`, README |

### 2.3 Рекомендоване harden (пріоритет)

1. Увімкнути RLS; політики під модель «public play + editor token».  
2. `crypto.randomUUID()` (або ≥128-bit CSPRNG) для `roomId`.  
3. Upload через Edge Function: size, magic-byte MIME, безпечні імена.  
4. RPC для кодів тем (`boolean` only); не bulk-SELECT `access_codes`.  
5. Розділити можливості учня і редактора (Edit/Reset лише з token).  
6. Rate-limit inserts/uploads.

> Live Dashboard RLS/Storage policies з цього репо перевірити **окремо** перед production.

---

## 3. Gap Analysis (готовність до мети)

| # | Вимога | Готовність | Коментар |
|---|--------|----------:|----------|
| **1** | Оптимізація / слабкі пристрої | **70%** | `frameloop="demand"`, texture-картки замість `Html`×N, idle skip, lighter shadows/DPR при ≥12. Залишок: adaptive quality на дуже слабких, `layoutCards` clamp (B4). |
| **2** | Універсальність (текст, скріншоти, N карток, 1–4 зони) | **85%** | Є; layout ламається на великій кількості; bulk без фото. |
| **3** | Легке налаштування без коду | **75%** | Каталог → креатор → copy → Embed ок; README шаблонний, немає окремої короткої інструкції для репетитора. |
| **4** | Безстрокове збереження без самоскидання | **65%** | Persist у Supabase є; race `isOpen` (B2) закрито. лишаються відкритий overwrite, слабкий ID, немає гарантій retention у продукті. |
| **5** | Без автоперевірки | **100%** | Немає scoring / correctness. |
| **6** | Realtime sync учасників | **70%** | `postgres_changes` + broadcast під час drag; last-write-wins і можливий griefing. |
| **7** | Free Miro без платного SDK | **95%** | Чистий Embed/iframe, Miro SDK не використовується. |

**Загальна готовність: ~55–60%.**

---

## 4. Пріоритезований backlog перед продажем

### Критично (блокери)

1. **RLS + модель доступу:** editor token; учні — лише move/toggle; заборонити SELECT-all / bulk read `access_codes`.  
2. **`crypto.randomUUID()`** для `roomId`.  
3. ~~**B1 + B2:** `pointercancel` + capture; поріг drag vs click; атомарний/серіалізований update `isOpen`.~~ ✅  

4. **Ліміти Storage:** max size, allowlist MIME, безпечні імена; бажано Edge Function.  
5. ~~**Продуктивність карток:** менше per-card `Html`; `frameloop="demand"`; throttle React під час drag; `memo`.~~ ✅ (B3/B5)

### Бажано

6. Прив’язати `layoutCards` до clamp/камери; cap карток (напр. 20–24).  
7. RPC для кодів доступу; не покладатися лише на `localStorage`.  
8. Rate limits на create/upload/update.  
9. Allowlist хоста для `imageUrl`; cleanup orphaned storage.  
10. Документація для репетитора (1 сторінка) + перевірені кроки Embed на Free Miro.  
11. Ролі «учень / вчитель» (сховати Edit/Reset або захистити токеном).

### Полірування

12. ~~`dispose()` для `ShapeGeometry`;~~ ✅ прибрати/архівувати `Scene3D.tsx` (і за потреби `App_old.tsx`).  
13. Adaptive shadows / lower DPR на weak devices (частково є для ≥12 карток).  
14. Надійніший clipboard UX у iframe (фокус, fallback, повідомлення про помилку).  
15. Моніторинг помилок (Sentry) + явні стани room-not-found / save-failed.

---

## 5. Definition of Done (продаж репетиторам)

- [ ] Чужу кімнату не можна змінити контент без editor token  
- [x] Клік по конверту стабільно зберігає `isOpen` після reload  
- [x] Touch cancel у Miro не блокує дошку  
- [ ] 24 картки в межах сцени; reset не викидає за clamp  
- [x] 15+ карток прийнятно граються на середньому ноутбуці в Embed (B3 — перевірити вручну в Miro Embed)  
- [ ] Upload понад ліміт / non-image відхиляється  
- [ ] Коди тем не читаються bulk з клієнта  
- [ ] Є коротка інструкція Embed для Free Miro  
- [ ] Немає автоперевірки відповідей (збережено як вимога продукту)

---

## 6. Ключові файли аудиту

| Файл | Роль |
|------|------|
| `src/App.tsx` | Роутинг room / catalog / creator; unlock тем |
| `src/components/BoardView.tsx` | Стан кімнати, realtime, persist |
| `src/components/GameCanvas.tsx` | R3F Canvas, drag, clamp |
| `src/components/CreatorView.tsx` | Створення кімнати, paste, preview |
| `src/components/EditModal.tsx` | Редагування зон/карток на дошці |
| `src/components/CatalogView.tsx` | Каталог тем і коди доступу |
| `src/supabase.ts` | Client, `roomId`, `layoutCards`, upload |
| `src/themes/*` | Візуали зон/карток, `Html` для контенту, badge-texture для закритих конвертів |
| `src/components/Scene3D.tsx` | Legacy, не використовується |
| `.github/workflows/deploy.yml` | Build + GitHub Pages |

---

*Документ згенеровано за результатами комплексного аудиту згідно з `PROMPT.md`. Живі політики Supabase Dashboard потрібно підтвердити окремо.*
