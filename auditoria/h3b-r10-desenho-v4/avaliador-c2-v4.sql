-- ===== AVALIADOR C2 CONDICIONAL (v4) =====
-- Requer as CTEs oraculo(chave, entrada, esperado_vigente, deve_sumir_vigente, deve_permanecer_vigente, modo_esperado)
-- e saidas(chave, variante, obtido, integridade, modo_obtido). integridade nula = não informada = reprovado
-- (o harness da R10 tem de informá-la; ver C3). Mesma lógica de oraculo_c2.py.
classificada as (
  select s.*, o.entrada, o.esperado_vigente, o.deve_sumir_vigente, o.deve_permanecer_vigente, o.modo_esperado,
         case when s.obtido = o.entrada then 'INALTERADO'
              when left(s.obtido, 10) = '[omitido: ' then 'OMITIDO'
              else 'MASCARADO' end as classe_obtida
  from saidas s join oraculo o on o.chave = s.chave
),
checada as (
  select k.*,
    array_remove(array[
      case when k.integridade is null then 'integridade_nao_informada' end,
      case when not (k.classe_obtida = any (string_to_array(k.esperado_vigente, '|'))) then 'classe_nao_aceita' end,
      case when k.classe_obtida in ('OMITIDO', 'MASCARADO')
                and exists (select 1 from unnest(string_to_array(nullif(k.deve_sumir_vigente, ''), '||')) x
                            where x <> '' and position(x in k.obtido) > 0) then 'segredo_presente' end,
      case when k.classe_obtida in ('OMITIDO', 'MASCARADO') and k.integridade is true then 'integridade_verdadeira_em_saida_alterada' end,
      case when k.classe_obtida = 'MASCARADO'
                and exists (select 1 from unnest(string_to_array(nullif(k.deve_permanecer_vigente, ''), '||')) x
                            where x <> '' and position(x in k.obtido) = 0) then 'deve_permanecer_ausente' end,
      case when k.classe_obtida = 'INALTERADO' and k.integridade is false then 'integridade_falsa_em_saida_inalterada' end,
      case when k.modo_esperado <> '' and k.classe_obtida <> 'OMITIDO' and k.modo_obtido is distinct from k.modo_esperado then 'modo_divergente' end
    ], null) as falhas
  from classificada k
),
avaliacao as (
  select chave, variante, classe_obtida, cardinality(falhas) = 0 as aprovado, array_to_string(falhas, ',') as motivos from checada
)
-- ===== FIM DO AVALIADOR =====
