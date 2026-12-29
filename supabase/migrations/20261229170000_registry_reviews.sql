-- Revisión registral compartible por link privado (/review/$token).
--
-- Dos tablas a propósito: `registry_reviews` guarda SOLO lo que puede leer el
-- cliente; `registry_review_internal` guarda el catastro completo, las notas y
-- los archivos internos. El camino del link nunca consulta la segunda.
--
-- Aditiva: no toca tablas ni policies existentes. No carga datos.

CREATE TABLE IF NOT EXISTS public.registry_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  client_name text NOT NULL,
  content jsonb NOT NULL,          -- contenido apto para el cliente (ver content.ts)
  file_path text,                  -- PDF para el cliente, en client/<id>/
  file_name text,
  token_prefix text,               -- solo para mostrar
  token_hash text UNIQUE,          -- sha256; el token en claro no se guarda
  expires_at timestamptz,
  revoked_at timestamptz,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT registry_reviews_client_file CHECK (
    file_path IS NULL OR file_path LIKE 'client/' || id::text || '/%'
  ),
  CONSTRAINT registry_reviews_link_expires CHECK (
    token_hash IS NULL OR expires_at IS NOT NULL
  )
);

CREATE TABLE IF NOT EXISTS public.registry_review_internal (
  review_id uuid PRIMARY KEY REFERENCES public.registry_reviews(id) ON DELETE CASCADE,
  content jsonb NOT NULL,
  files jsonb NOT NULL DEFAULT '[]'::jsonb,   -- [{ path, name }] en internal/<id>/
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.registry_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.registry_review_internal ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.registry_reviews, public.registry_review_internal FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.registry_reviews, public.registry_review_internal TO authenticated;
GRANT ALL ON public.registry_reviews, public.registry_review_internal TO service_role;

DROP POLICY IF EXISTS "Super admins manage registry reviews" ON public.registry_reviews;
CREATE POLICY "Super admins manage registry reviews" ON public.registry_reviews
  FOR ALL TO authenticated
  USING (public.is_super_admin(auth.uid()))
  WITH CHECK (public.is_super_admin(auth.uid()));

DROP POLICY IF EXISTS "Super admins manage internal reviews" ON public.registry_review_internal;
CREATE POLICY "Super admins manage internal reviews" ON public.registry_review_internal
  FOR ALL TO authenticated
  USING (public.is_super_admin(auth.uid()))
  WITH CHECK (public.is_super_admin(auth.uid()));

DROP TRIGGER IF EXISTS trg_registry_reviews_updated ON public.registry_reviews;
CREATE TRIGGER trg_registry_reviews_updated BEFORE UPDATE ON public.registry_reviews
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
DROP TRIGGER IF EXISTS trg_registry_review_internal_updated ON public.registry_review_internal;
CREATE TRIGGER trg_registry_review_internal_updated BEFORE UPDATE ON public.registry_review_internal
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Bucket privado, sin policies: solo el servidor firma subidas y descargas.
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('registry-reviews', 'registry-reviews', false, 52428800)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit;
