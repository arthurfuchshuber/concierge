-- REPARO RETROATIVO DO GEOCODING DO DOSSIÊ (03/12/2026). Idempotente: rodar de novo não muda nada.
-- Caso: "Rua Ataláia, 312, Studio, CEP 85855-715" (imóvel 782d1ada…, "Apartamento em Foz do Iguaçu!") foi geocodificado
-- na Rua Jorge Sanwais e gravou bairro Maracanã e CEP 85852-150. Conferido em fonte pública de CEP: 85855-715 é a
-- Rua Atalaia, bairro Carimã, Foz do Iguaçu.

-- 1) O imóvel do caso: bairro e CEP corretos, marcado como já conferido.
insert into public.property_playbook_entries (property_id, field_key, value)
values
  ('782d1ada-f9dd-43f2-a417-3973db5f70a2', 'f:bairro', 'Carimã'),
  ('782d1ada-f9dd-43f2-a417-3973db5f70a2', 'f:cep', '85855-715'),
  ('782d1ada-f9dd-43f2-a417-3973db5f70a2', 'f:_geo', '1')
on conflict (property_id, field_key) do update set value = excluded.value, updated_at = now()
where public.property_playbook_entries.value is distinct from excluded.value;

-- 2) Qualquer outro imóvel geocodificado automaticamente (f:_geo) cujo CEP gravado diverge do CEP escrito no próprio
--    endereço: bairro e CEP vieram de outra rua. Saem bairro, CEP e a marca f:_geo; ao abrir o Dossiê, o geocoding
--    novo (só rua + número, mesma via, até ~800 m, mesmo CEP) roda de novo.
with bad as (
  select p.id
  from public.properties p
  join public.property_playbook_entries g on g.property_id = p.id and g.field_key = 'f:_geo'
  join public.property_playbook_entries c on c.property_id = p.id and c.field_key = 'f:cep'
  where p.id <> '782d1ada-f9dd-43f2-a417-3973db5f70a2'
    and substring(p.address from '(\d{5})-?\d{3}') is not null
    and regexp_replace(coalesce(c.value, ''), '\D', '', 'g')
        <> regexp_replace(substring(p.address from '(\d{5}-?\d{3})'), '\D', '', 'g')
)
delete from public.property_playbook_entries e
using bad
where e.property_id = bad.id and e.field_key in ('f:bairro', 'f:cep', 'f:_geo');
