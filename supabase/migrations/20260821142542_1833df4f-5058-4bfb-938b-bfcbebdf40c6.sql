CREATE TABLE public.post_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  position smallint NOT NULL CHECK (position >= 0 AND position < 10),
  path text NOT NULL CHECK (path ~ '^post-media/[0-9a-f-]{36}/'),
  kind text NOT NULL CHECK (kind IN ('image', 'video', 'gif')),
  width integer CHECK (width IS NULL OR width > 0),
  height integer CHECK (height IS NULL OR height > 0),
  duration_ms integer CHECK (duration_ms IS NULL OR (duration_ms >= 0 AND duration_ms <= 60000)),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id, position),
  UNIQUE (post_id, path)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.post_media TO authenticated;
GRANT ALL ON public.post_media TO service_role;

ALTER TABLE public.post_media ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Post media follows post visibility"
ON public.post_media FOR SELECT TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.posts p
    WHERE p.id = post_media.post_id
      AND public.can_view_user_content(p.user_id)
  )
);

CREATE POLICY "Owners add post media"
ON public.post_media FOR INSERT TO authenticated
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.posts p
    WHERE p.id = post_media.post_id
      AND p.user_id = auth.uid()
  )
  AND split_part(path, '/', 2) = auth.uid()::text
);

CREATE POLICY "Owners update post media"
ON public.post_media FOR UPDATE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.posts p
    WHERE p.id = post_media.post_id
      AND p.user_id = auth.uid()
  )
)
WITH CHECK (
  EXISTS (
    SELECT 1 FROM public.posts p
    WHERE p.id = post_media.post_id
      AND p.user_id = auth.uid()
  )
  AND split_part(path, '/', 2) = auth.uid()::text
);

CREATE POLICY "Owners delete post media"
ON public.post_media FOR DELETE TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.posts p
    WHERE p.id = post_media.post_id
      AND p.user_id = auth.uid()
  )
);

CREATE INDEX post_media_post_position_idx ON public.post_media(post_id, position);