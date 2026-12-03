-- Catálogo de preços de IA 2026-12-03.1: modelo de imagem do Copiloto (gerar_imagem).
-- Só acrescenta linhas; nenhuma versão existente é alterada (a tabela é somente de acréscimo).
begin;
-- catalog:begin
insert into public.ai_price_versions (version_key, route, upstream_provider, model_id, upstream_model_id, modality, rate_category, price, valid_from, valid_to, revision, supersedes_key, source_url, source_checked_at, catalog_version, origin, note) values
  ('lovable-gateway|openai/gpt-image-2.5-sunburst|openai-api:standard:image-tokens|input|2026-11-29T00:00:00Z|r1', 'lovable-gateway', 'openai', 'openai/gpt-image-2.5-sunburst', 'gpt-image-2.5-sunburst', 'openai-api:standard:image-tokens', 'input', 8, '2026-11-29T00:00:00Z', null, 1, null, 'https://developers.openai.com/api/docs/models/gpt-image-2.5-sunburst.md', '2026-12-03T00:00:00Z', '2026-12-03.1', 'manual', 'Tabela Image tokens; o pedido só com texto custa menos (US$ 5), então a conta pende para cima.'),
  ('lovable-gateway|openai/gpt-image-2.5-sunburst|openai-api:standard:image-tokens|output|2026-11-29T00:00:00Z|r1', 'lovable-gateway', 'openai', 'openai/gpt-image-2.5-sunburst', 'gpt-image-2.5-sunburst', 'openai-api:standard:image-tokens', 'output', 30, '2026-11-29T00:00:00Z', null, 1, null, 'https://developers.openai.com/api/docs/models/gpt-image-2.5-sunburst.md', '2026-12-03T00:00:00Z', '2026-12-03.1', 'manual', 'Tokens de saída: a imagem gerada.'),
  ('lovable-gateway|openai/gpt-image-2.5-sunburst|openai-api:standard:image-tokens|cache_read|2026-11-29T00:00:00Z|r1', 'lovable-gateway', 'openai', 'openai/gpt-image-2.5-sunburst', 'gpt-image-2.5-sunburst', 'openai-api:standard:image-tokens', 'cache_read', 2, '2026-11-29T00:00:00Z', null, 1, null, 'https://developers.openai.com/api/docs/models/gpt-image-2.5-sunburst.md', '2026-12-03T00:00:00Z', '2026-12-03.1', 'manual', null)
on conflict (version_key) do nothing;
-- catalog:end

commit;
