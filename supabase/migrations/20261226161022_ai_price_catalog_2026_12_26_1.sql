-- Catálogo de preços de IA 2026-12-26.1: preços do Gemini Helium, lidos na fonte oficial.
-- Só acrescenta linhas; nenhuma versão existente é alterada (a tabela é somente de acréscimo).
begin;
-- catalog:begin
insert into public.ai_price_versions (version_key, route, upstream_provider, model_id, upstream_model_id, modality, rate_category, price, valid_from, valid_to, revision, supersedes_key, source_url, source_checked_at, catalog_version, origin, note) values
  ('lovable-gateway|google/gemini-helium|gemini-developer-api:paid:standard|input|2026-12-26T16:10:22Z|r1', 'lovable-gateway', 'google', 'google/gemini-helium', 'gemini-helium', 'gemini-developer-api:paid:standard', 'input', 1.5, '2026-12-26T16:10:22Z', null, 1, null, 'https://aistudio.google.com/docs/pricing.md', '2026-12-26T16:10:22Z', '2026-12-26.1', 'sync', 'Modelo novo no catálogo; aba Standard, cache só implícito.'),
  ('lovable-gateway|google/gemini-helium|gemini-developer-api:paid:standard|output|2026-12-26T16:10:22Z|r1', 'lovable-gateway', 'google', 'google/gemini-helium', 'gemini-helium', 'gemini-developer-api:paid:standard', 'output', 7.5, '2026-12-26T16:10:22Z', null, 1, null, 'https://aistudio.google.com/docs/pricing.md', '2026-12-26T16:10:22Z', '2026-12-26.1', 'sync', 'Modelo novo no catálogo; aba Standard, cache só implícito.'),
  ('lovable-gateway|google/gemini-helium|gemini-developer-api:paid:standard|cache_read|2026-12-26T16:10:22Z|r1', 'lovable-gateway', 'google', 'google/gemini-helium', 'gemini-helium', 'gemini-developer-api:paid:standard', 'cache_read', 0.075, '2026-12-26T16:10:22Z', null, 1, null, 'https://aistudio.google.com/docs/pricing.md', '2026-12-26T16:10:22Z', '2026-12-26.1', 'sync', 'Modelo novo no catálogo; aba Standard, cache só implícito.')
on conflict (version_key) do nothing;
-- catalog:end
commit;
