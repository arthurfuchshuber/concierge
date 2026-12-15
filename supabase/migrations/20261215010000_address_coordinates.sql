-- Todo cadastro que tem endereço passa a ter também coordenadas (lat/lng).
-- properties e city_references / sigma_city_recommendations já tinham.
-- Aqui entram Prestadores, Proprietários e a empresa da conta. O servidor
-- preenche ao salvar e completa os antigos sozinho (sem backfill manual).
ALTER TABLE public.service_providers
  ADD COLUMN IF NOT EXISTS lat double precision,
  ADD COLUMN IF NOT EXISTS lng double precision;
ALTER TABLE public.property_owners
  ADD COLUMN IF NOT EXISTS lat double precision,
  ADD COLUMN IF NOT EXISTS lng double precision;
ALTER TABLE public.account_companies
  ADD COLUMN IF NOT EXISTS lat double precision,
  ADD COLUMN IF NOT EXISTS lng double precision;

ALTER TABLE public.service_providers
  ADD CONSTRAINT service_providers_coords_range CHECK (
    (lat IS NULL OR lat BETWEEN -90 AND 90) AND (lng IS NULL OR lng BETWEEN -180 AND 180));
ALTER TABLE public.property_owners
  ADD CONSTRAINT property_owners_coords_range CHECK (
    (lat IS NULL OR lat BETWEEN -90 AND 90) AND (lng IS NULL OR lng BETWEEN -180 AND 180));
ALTER TABLE public.account_companies
  ADD CONSTRAINT account_companies_coords_range CHECK (
    (lat IS NULL OR lat BETWEEN -90 AND 90) AND (lng IS NULL OR lng BETWEEN -180 AND 180));
