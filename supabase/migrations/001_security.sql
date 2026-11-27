-- Чернетка безпеки для production (застосувати в Supabase SQL Editor).
-- Модель: публічний play (читання + оновлення карток) + editor_token для контенту;
-- access_codes лише через RPC (без bulk SELECT з anon).
-- Після застосування перевірте Policies у Dashboard.

-- ---------------------------------------------------------------------------
-- rooms: колонка editor_token (опційно для майбутніх RPC)
-- ---------------------------------------------------------------------------
ALTER TABLE public.rooms
  ADD COLUMN IF NOT EXISTS editor_token text;

-- ---------------------------------------------------------------------------
-- access_codes: не віддавати рядки anon-клієнту
-- ---------------------------------------------------------------------------
ALTER TABLE public.access_codes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS access_codes_no_direct_select ON public.access_codes;
-- Немає SELECT/INSERT/UPDATE/DELETE для anon/authenticated → deny by default.

CREATE OR REPLACE FUNCTION public.verify_access_code(p_code text, p_theme_id text)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.access_codes
    WHERE code = p_code
      AND theme_id = p_theme_id
      AND is_active = true
  );
$$;

REVOKE ALL ON FUNCTION public.verify_access_code(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_access_code(text, text) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- rooms RLS
-- ---------------------------------------------------------------------------
ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rooms_select_public ON public.rooms;
CREATE POLICY rooms_select_public ON public.rooms
  FOR SELECT TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS rooms_insert_public ON public.rooms;
CREATE POLICY rooms_insert_public ON public.rooms
  FOR INSERT TO anon, authenticated
  WITH CHECK (true);

-- УВАГА: відкритий UPDATE лишає play (move/toggle) робочим з anon-ключа.
-- Для продажу замініть на RPC:
--   play_patch_cards(room_id, cards) — лише x/y/isOpen
--   editor_update_room(room_id, editor_token, zones, cards)
DROP POLICY IF EXISTS rooms_update_public ON public.rooms;
CREATE POLICY rooms_update_public ON public.rooms
  FOR UPDATE TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Приклад RPC редактора (увімкніть, коли клієнт писатиме token у insert):
/*
CREATE OR REPLACE FUNCTION public.editor_update_room(
  p_room_id text,
  p_token text,
  p_zones jsonb,
  p_cards jsonb
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.rooms
  SET zones = p_zones,
      cards = p_cards,
      updated_at = now()
  WHERE id = p_room_id
    AND editor_token IS NOT NULL
    AND editor_token = p_token;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'forbidden';
  END IF;
END;
$$;
*/

-- ---------------------------------------------------------------------------
-- Storage bucket card-images (імена політик залежать від UI Dashboard)
-- Рекомендації: max 5MB, MIME image/jpeg|png|webp|gif, публічний read.
-- Приклад (перевірте id bucket):
/*
INSERT INTO storage.buckets (id, name, public)
VALUES ('card-images', 'card-images', true)
ON CONFLICT (id) DO UPDATE SET public = true;

CREATE POLICY card_images_public_read ON storage.objects
  FOR SELECT TO anon, authenticated
  USING (bucket_id = 'card-images');

CREATE POLICY card_images_anon_insert ON storage.objects
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    bucket_id = 'card-images'
    AND COALESCE((metadata->>'size')::bigint, 0) <= 5242880
    AND (storage.extension(name) IN ('jpg', 'jpeg', 'png', 'webp', 'gif'))
  );
*/
