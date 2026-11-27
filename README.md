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

Міграції в **`supabase/migrations/`** (застосувати вручну в SQL Editor):

1. `001_security.sql` — RLS, `verify_access_code`, колонка `editor_token`  
2. `002_play_editor_rpc.sql` — `play_patch_cards` + `editor_update_room`, без прямого UPDATE  

Живі політики Dashboard з репо не підтягуються автоматично.

Технічний аудит: **[AUDIT.md](./AUDIT.md)**.
