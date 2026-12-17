-- H5.2 Onda 0 — contagem agregada das referências de imagem (SÓ LEITURA: um SELECT; não altera nada).
-- Devolve só CONTAGENS por família/forma/classe de prefixo. Nenhum caminho, URL, id ou nome sai na resposta.
WITH refs AS (
  SELECT p.id AS property_id, p.owner_id, 'hero' AS familia, p.hero_image_url AS ref
    FROM public.properties p WHERE coalesce(p.hero_image_url, '') <> ''
  UNION ALL
  SELECT p.id, p.owner_id, 'gallery', g
    FROM public.properties p, unnest(coalesce(p.gallery_images, '{}'::text[])) g WHERE coalesce(g, '') <> ''
  UNION ALL
  SELECT p.id, p.owner_id, 'theme', t.value
    FROM public.properties p, jsonb_each_text(CASE WHEN jsonb_typeof(p.theme_images) = 'object' THEN p.theme_images ELSE '{}'::jsonb END) t
   WHERE coalesce(t.value, '') <> ''
  UNION ALL
  SELECT m.property_id, p.owner_id, 'manual_items', i
    FROM public.property_manual_items m JOIN public.properties p ON p.id = m.property_id,
         unnest(coalesce(m.images, '{}'::text[])) i WHERE coalesce(i, '') <> ''
  UNION ALL
  SELECT d.property_id, p.owner_id, 'property_details', e.value
    FROM public.property_details d JOIN public.properties p ON p.id = d.property_id,
         jsonb_array_elements_text(CASE WHEN jsonb_typeof(d.images) = 'array' THEN d.images ELSE '[]'::jsonb END) e
   WHERE coalesce(e.value, '') <> ''
), cls AS (
  SELECT familia, owner_id,
    CASE
      WHEN ref LIKE 'storage://%' THEN 'storage_canonica'
      WHEN ref ~ '/storage/v1/object/public/property-images/' THEN 'url_publica_bucket'
      WHEN ref ~ '/storage/v1/object/sign/property-images/' THEN 'url_assinada_bucket'
      WHEN ref ~ '/storage/v1/object/authenticated/property-images/' THEN 'url_autenticada_bucket'
      WHEN ref ~ '/storage/v1/object/' THEN 'url_outro_bucket'
      WHEN ref LIKE '/api/public/place-photo%' OR ref ~ '^https?://[^/]+/api/public/place-photo' THEN 'rota_foto_google'
      WHEN ref ~ '^https://' THEN 'externa_https'
      WHEN ref !~ '^[a-z]+:' AND ref ~ '^[0-9a-f-]{36}/' THEN 'caminho_puro'
      ELSE 'outra'
    END AS forma,
    CASE
      WHEN ref LIKE 'storage://property-images/%' THEN split_part(substr(ref, length('storage://property-images/') + 1), '/', 1)
      WHEN ref ~ '/storage/v1/object/(public|sign|authenticated)/property-images/' THEN
        split_part(regexp_replace(ref, '^.*/storage/v1/object/(public|sign|authenticated)/property-images/', ''), '/', 1)
      WHEN ref !~ '^[a-z]+:' AND ref ~ '^[0-9a-f-]{36}/' THEN split_part(ref, '/', 1)
    END AS prefixo
  FROM refs
)
SELECT familia, forma,
  CASE
    WHEN prefixo IS NULL THEN 'sem_prefixo (não é do bucket)'
    WHEN prefixo = owner_id::text THEN 'prefixo_dono'
    WHEN EXISTS (SELECT 1 FROM public.account_members a
                  WHERE a.owner_id = cls.owner_id AND a.member_user_id::text = prefixo AND a.status = 'active')
      THEN 'prefixo_membro_ativo'
    WHEN EXISTS (SELECT 1 FROM public.account_members a
                  WHERE a.owner_id = cls.owner_id AND a.member_user_id::text = prefixo)
      THEN 'prefixo_membro_nao_ativo'
    ELSE 'prefixo_outro'
  END AS classe_prefixo,
  count(*) AS referencias
FROM cls
GROUP BY 1, 2, 3
ORDER BY 1, 2, 3;
