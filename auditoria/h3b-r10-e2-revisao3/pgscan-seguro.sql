-- envoltório usado pelos testes (fora de oraculo-lexer/, que está congelado em cc9221c): erro léxico vira
-- {"erro": mensagem} em vez de abortar o lote. Só no banco de teste t_lexer.
CREATE FUNCTION pgscan_seguro(t text) RETURNS jsonb LANGUAGE plpgsql AS $f$
begin
  return coalesce((select jsonb_agg(jsonb_build_array(pos, fim, tok, valor) order by ord) from pgscan_tokens(t)), '[]'::jsonb);
exception when others then
  return jsonb_build_object('erro', sqlerrm);
end $f$;
