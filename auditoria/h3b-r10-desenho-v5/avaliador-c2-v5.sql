-- ===== AVALIADOR C2 CONDICIONAL (v5) =====
-- Requer as CTEs oraculo(chave, entrada, esperado_vigente, deve_sumir_vigente, deve_permanecer_vigente, modo_esperado)
-- e saidas(chave, variante, obtido, integridade, modo_obtido). Mesma lógica de oraculo_c2_v5.py.
-- v5: contrato de entrada conferido ANTES de qualquer regra. obtido nulo -> 'saida_nula'; obtido diferente da
-- entrada e vazio ou só com espaço em branco (os 29 caracteres de str.isspace do Python e os invisíveis U+200B-U+200D,
-- U+2060, U+FEFF; a mesma lista de ESPACOS em oraculo_c2_v5.py) -> 'saida_vazia'. Nesses casos a classe é
-- 'INVALIDA', a única falha é a do contrato e nenhuma comparação que possa dar NULL é usada para aprovar.
classificada as (
  select s.*, o.entrada, o.esperado_vigente, o.deve_sumir_vigente, o.deve_permanecer_vigente, o.modo_esperado,
         case when s.obtido is null then 'saida_nula'
              when s.obtido is distinct from o.entrada
                   and translate(s.obtido, E'\u0009\u000a\u000b\u000c\u000d\u001c\u001d\u001e\u001f\u0020\u0085\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\u200b\u200c\u200d\u2060\ufeff', '') = '' then 'saida_vazia'
         end as falha_contrato
  from saidas s join oraculo o on o.chave = s.chave
),
classificada2 as (
  select k.*,
         case when k.falha_contrato is not null then 'INVALIDA'
              when k.obtido = k.entrada then 'INALTERADO'
              when left(k.obtido, 10) = '[omitido: ' then 'OMITIDO'
              else 'MASCARADO' end as classe_obtida
  from classificada k
),
checada as (
  select k.*,
    case when k.falha_contrato is not null then array[k.falha_contrato] else
    array_remove(array[
      case when k.integridade is null then 'integridade_nao_informada' end,
      case when not coalesce(k.classe_obtida = any (string_to_array(k.esperado_vigente, '|')), false) then 'classe_nao_aceita' end,
      case when k.classe_obtida in ('OMITIDO', 'MASCARADO')
                and exists (select 1 from unnest(string_to_array(nullif(k.deve_sumir_vigente, ''), '||')) x
                            where x <> '' and position(x in k.obtido) > 0) then 'segredo_presente' end,
      case when k.classe_obtida in ('OMITIDO', 'MASCARADO') and k.integridade is true then 'integridade_verdadeira_em_saida_alterada' end,
      case when k.classe_obtida = 'MASCARADO'
                and exists (select 1 from unnest(string_to_array(nullif(k.deve_permanecer_vigente, ''), '||')) x
                            where x <> '' and position(x in k.obtido) = 0) then 'deve_permanecer_ausente' end,
      case when k.classe_obtida = 'INALTERADO' and k.integridade is false then 'integridade_falsa_em_saida_inalterada' end,
      case when k.modo_esperado <> '' and k.classe_obtida <> 'OMITIDO' and k.modo_obtido is distinct from k.modo_esperado then 'modo_divergente' end
    ], null) end as falhas
  from classificada2 k
),
avaliacao as (
  select chave, variante, classe_obtida, coalesce(cardinality(falhas) = 0, false) as aprovado,
         array_to_string(falhas, ',') as motivos from checada
)
-- ===== FIM DO AVALIADOR =====
