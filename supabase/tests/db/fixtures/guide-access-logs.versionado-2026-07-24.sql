-- H3-c S2: `public.guide_access_logs` como as migrations versionadas a deixam (estado de 24/07/2026 em diante):
-- colunas de src/integrations/supabase/types.ts, RLS ligada, leitura "guide_access_logs member read"
-- (20260724173035), políticas de UPDATE "Owners can update..." e "Members can update..." (20260724231954) e
-- GRANT SELECT, UPDATE para authenticated / ALL para service_role (20260724233311). Não é fotografia de produção.
CREATE TABLE public.guide_access_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id uuid NOT NULL REFERENCES public.properties(id),
  guest_name text NOT NULL,
  guest_phone text,
  guest_phone_country text,
  guest_documents jsonb,
  guest_vehicles jsonb,
  reservation_code text,
  checkin_date date NOT NULL,
  checkout_date date,
  guest_arrival_time text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.guide_access_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "guide_access_logs member read" ON public.guide_access_logs FOR SELECT TO authenticated
  USING (public.user_can_access_property(auth.uid(), property_id));
CREATE POLICY "Owners can update their guide access logs" ON public.guide_access_logs
  FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.properties p WHERE p.id = guide_access_logs.property_id AND p.owner_id = auth.uid()))
  WITH CHECK (EXISTS (SELECT 1 FROM public.properties p WHERE p.id = guide_access_logs.property_id AND p.owner_id = auth.uid()));
CREATE POLICY "Members can update guide access logs" ON public.guide_access_logs
  FOR UPDATE TO authenticated
  USING (public.user_can_access_property(auth.uid(), property_id))
  WITH CHECK (public.user_can_access_property(auth.uid(), property_id));
REVOKE ALL ON public.guide_access_logs FROM anon;
GRANT SELECT, UPDATE ON public.guide_access_logs TO authenticated;
GRANT ALL ON public.guide_access_logs TO service_role;
