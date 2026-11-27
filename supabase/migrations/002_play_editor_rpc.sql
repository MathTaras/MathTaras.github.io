-- Play vs editor: anon більше не робить прямий UPDATE rooms.
-- Застосувати в SQL Editor ПІСЛЯ 001_security.sql.
--
-- play_patch_cards  — учні: лише x/y/isOpen (id/text/image/initial* незмінні)
-- editor_update_room — учитель: zones+cards лише з вірним editor_token
-- editor_token не віддається через SELECT (column privileges)

-- ---------------------------------------------------------------------------
-- Прибрати відкритий UPDATE
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS rooms_update_public ON public.rooms;

-- ---------------------------------------------------------------------------
-- Колонки: anon не читає editor_token; UPDATE таблиці напряму не потрібен
-- ---------------------------------------------------------------------------
REVOKE ALL ON TABLE public.rooms FROM anon, authenticated;

GRANT SELECT (id, theme, zones, cards, updated_at)
  ON public.rooms TO anon, authenticated;

GRANT INSERT (id, theme, zones, cards, updated_at, editor_token)
  ON public.rooms TO anon, authenticated;

-- RLS політики SELECT/INSERT з 001 лишаються чинними

-- ---------------------------------------------------------------------------
-- Play: патч позицій / isOpen
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.play_patch_cards(p_room_id text, p_cards jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  old_cards jsonb;
  new_cards jsonb := '[]'::jsonb;
  old_card jsonb;
  patch jsonb;
  cid text;
  found boolean;
BEGIN
  IF p_cards IS NULL OR jsonb_typeof(p_cards) <> 'array' THEN
    RAISE EXCEPTION 'invalid cards';
  END IF;

  SELECT cards INTO old_cards
  FROM public.rooms
  WHERE id = p_room_id
  FOR UPDATE;

  IF NOT FOUND OR old_cards IS NULL THEN
    RAISE EXCEPTION 'not found';
  END IF;

  IF jsonb_array_length(old_cards) <> jsonb_array_length(p_cards) THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  FOR old_card IN SELECT value FROM jsonb_array_elements(old_cards) AS t(value)
  LOOP
    cid := old_card->>'id';
    found := false;

    FOR patch IN SELECT value FROM jsonb_array_elements(p_cards) AS t(value)
    LOOP
      IF patch->>'id' = cid THEN
        found := true;

        IF COALESCE(patch->>'text', '') IS DISTINCT FROM COALESCE(old_card->>'text', '')
           OR COALESCE(patch->>'imageUrl', '') IS DISTINCT FROM COALESCE(old_card->>'imageUrl', '')
           OR COALESCE(patch->>'initialX', '') IS DISTINCT FROM COALESCE(old_card->>'initialX', '')
           OR COALESCE(patch->>'initialY', '') IS DISTINCT FROM COALESCE(old_card->>'initialY', '')
        THEN
          RAISE EXCEPTION 'forbidden';
        END IF;

        new_cards := new_cards || jsonb_build_array(
          old_card || jsonb_build_object(
            'x', (patch->>'x')::numeric,
            'y', (patch->>'y')::numeric,
            'isOpen', COALESCE((patch->>'isOpen')::boolean, false)
          )
        );
        EXIT;
      END IF;
    END LOOP;

    IF NOT found THEN
      RAISE EXCEPTION 'forbidden';
    END IF;
  END LOOP;

  UPDATE public.rooms
  SET cards = new_cards,
      updated_at = now()
  WHERE id = p_room_id;
END;
$$;

REVOKE ALL ON FUNCTION public.play_patch_cards(text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.play_patch_cards(text, jsonb) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- Editor: повний контент лише з token
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.editor_update_room(
  p_room_id text,
  p_token text,
  p_zones jsonb,
  p_cards jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_token IS NULL OR length(p_token) < 8 THEN
    RAISE EXCEPTION 'forbidden';
  END IF;

  IF p_zones IS NULL OR jsonb_typeof(p_zones) <> 'array'
     OR p_cards IS NULL OR jsonb_typeof(p_cards) <> 'array' THEN
    RAISE EXCEPTION 'invalid payload';
  END IF;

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

REVOKE ALL ON FUNCTION public.editor_update_room(text, text, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.editor_update_room(text, text, jsonb, jsonb) TO anon, authenticated;
