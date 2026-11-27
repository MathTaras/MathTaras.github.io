# 3D-пересувалки для Miro

React + TypeScript + Vite + React Three Fiber + Supabase.

Репетитор створює кімнату з картками й зонами, вставляє посилання в **Miro Embed** (працює на Free). Учні тягають картки; стан синхронізується в realtime.

## Для репетитора

Див. **[DOCS/TUTOR.md](./DOCS/TUTOR.md)** — створення гри й Embed на Free Miro за ~2 хвилини.

## Розробка

```bash
npm install
npm run dev
```

Потрібні змінні в `.env` (не комітити):

- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_KEY` — publishable/anon ключ

Білд і деплой на GitHub Pages: `npm run build` / workflow `.github/workflows/deploy.yml`.

## Безпека (Supabase)

Чернетка RLS, RPC кодів доступу й Storage: **`supabase/migrations/`**.  
Застосувати вручну в Supabase SQL Editor перед production. Живі політики Dashboard з репо не підтягуються автоматично.

Технічний аудит: **[AUDIT.md](./AUDIT.md)**.
