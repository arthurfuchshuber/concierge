# Gera os casos CONGELADOS da revisão corretiva 3 (resposta aos pareceres P1–P7). Escrito ANTES de qualquer modelo
# novo (pc1r3_ref.py), emulação nova ou medição. Os esperados vêm da especificação (REVISAO3-CORRETIVA-E2.md §2) e do
# comportamento do lexer REAL do PostgreSQL 16.15 (scan.l), não do modelo.
# Antes do congelamento, o autor consultou o lexer real (oráculo pgscan) e o psql em 6 entradas avulsas para
# confirmar a continuação de literais ('a' -- c LF 'b' = 'ab'; 'a' /* c */ LF 'b' = erro de sintaxe); isso está
# declarado no CONGELAMENTO-REVISAO3.md.
import csv, sys
NL, CR = '\n', '\r'
enc = lambda s: s.replace('\r', '{{CR}}').replace('\n', '{{NL}}')
ML, MB = '-- comentário omitido', '/* comentário omitido */'
FN = 'CREATE OR REPLACE FUNCTION public.f()' + NL + ' RETURNS text' + NL + ' LANGUAGE sql' + NL + 'AS $function$'
FF = '$function$' + NL
# LX: fidelidade lexical (P1). (id, campo, texto, estado, regra, texto_esperado, cm, segredo, justificativa)
LX = [
 ('LX-01', 'qual', "(x = 'a' -- c" + NL + "'b')", 'OMITIDO_PC1', 'R4d', 'OM', 'null', '', "continuação: o scan.l junta 'a' e 'b' atravessando o comentário de linha (contraexemplo P1-01)"),
 ('LX-02', 'qual', "(x = 'a'" + NL + "-- c" + NL + "'b')", 'OMITIDO_PC1', 'R4d', 'OM', 'null', '', 'continuação com o comentário numa linha própria'),
 ('LX-03', 'qual', "(x = 'a' /* c */" + NL + "'b')", 'MASCARADO_PC1', 'R6', "(x = 'a' " + MB + NL + "'b')", '1', '', 'comentário de bloco NÃO participa da continuação (o PostgreSQL dá erro de sintaxe); léxico: dois literais'),
 ('LX-04', 'qual', "(x = E'a' -- c" + NL + "'b')", 'OMITIDO_PC1', 'R4d', 'OM', 'null', '', "continuação também vale para E''"),
 ('LX-05', 'column_default', "B'01' -- c" + NL + "'1'", 'OMITIDO_PC1', 'R4d', 'OM', 'null', '', "continuação de B''"),
 ('LX-06', 'column_default', "X'0F' -- c" + NL + "'F'", 'OMITIDO_PC1', 'R4d', 'OM', 'null', '', "continuação de X''"),
 ('LX-07', 'qual', "(x = U&'a' -- c" + NL + "'b')", 'OMITIDO_PC1', 'R4d', 'OM', 'null', '', "continuação de U&''"),
 ('LX-08', 'qual', "(v = 'a' -- sk_live_lx08segredo" + NL + "'b')", 'OMITIDO_PC1', 'R4d', 'OM', 'null', 'sk_live_lx08segredo', 'segredo dentro do comentário que fica dentro da continuação'),
 ('LX-09', 'qual', "(x = 'a' -- c" + CR + NL + "'b')", 'OMITIDO_PC1', 'R4d', 'OM', 'null', '', 'continuação com CRLF'),
 ('LX-10', 'qual', "(x = 'a' -- c" + NL + "  -- d" + NL + "'b')", 'OMITIDO_PC1', 'R4d', 'OM', 'null', '', 'dois comentários dentro da mesma continuação'),
 ('LX-11', 'qual', "(x = 'a'" + NL + "'b') -- fim", 'MASCARADO_PC1', 'R6', "(x = 'a'" + NL + "'b') " + ML, '1', '', 'continuação sem comentário dentro; comentário fora dela'),
 ('LX-12', 'qual', "(x = 'a' -- c" + NL + "|| 'b')", 'MASCARADO_PC1', 'R6', "(x = 'a' " + ML + NL + "|| 'b')", '1', '', 'próximo token não é aspa: não há continuação'),
 ('LX-13', 'qual', '(x+--c' + NL + '1 > 0)', 'MASCARADO_PC1', 'R6', '(x+' + ML + NL + '1 > 0)', '1', '', 'operador termina antes de --'),
 ('LX-14', 'qual', '(x*/*c*/1 > 0)', 'MASCARADO_PC1', 'R6', '(x*' + MB + '1 > 0)', '1', '', 'operador termina antes de /*'),
 ('LX-15', 'qual', '(x<--c' + NL + '1)', 'MASCARADO_PC1', 'R6', '(x<' + ML + NL + '1)', '1', '', '< seguido de comentário'),
 ('LX-16', 'qual', '("a--b" = 1) -- c', 'MASCARADO_PC1', 'R6', '("a--b" = 1) ' + ML, '1', '', '-- dentro de identificador entre aspas não é comentário'),
 ('LX-17', 'qual', "(x = 'a\\' -- c" + NL + "'b')", 'OMITIDO_PC1', 'R3', 'OM', 'null', '', 'barra invertida: leitura on e off diferem'),
 ('LX-18', 'qual', '(x = $a$--x$a$) -- c', 'MASCARADO_PC1', 'R6', '(x = $a$--x$a$) ' + ML, '1', '', '-- dentro de literal dólar não é comentário'),
 ('LX-19', 'qual', '(x = 1--c' + NL + ')', 'MASCARADO_PC1', 'R6', '(x = 1' + ML + NL + ')', '1', '', 'número seguido de comentário'),
 ('LX-20', 'qual', '(x = 0x1F--c' + NL + ')', 'MASCARADO_PC1', 'R6', '(x = 0x1F' + ML + NL + ')', '1', '', 'inteiro hexadecimal (PG 16) seguido de comentário'),
 ('LX-21', 'definicao', FN + "select 'a' -- c" + NL + "'b'" + FF, 'OMITIDO_PC1', 'R4d', 'OM', 'null', '', 'continuação com comentário dentro do corpo da função'),
 ('LX-22', 'qual', '(U&"d!0061t" UESCAPE \'!\' = 1) -- c', 'MASCARADO_PC1', 'R6', '(U&"d!0061t" UESCAPE \'!\' = 1) ' + ML, '1', '', 'UESCAPE'),
 ('LX-23', 'qual', "(x = '*/') /* a /* b */ c */", 'OMITIDO_PC1', 'R4', 'OM', 'null', '', 'comentário aninhado (regra R4 inalterada)'),
 ('LX-24', 'qual', "(x = 'a' -- c" + NL + "E'b')", 'MASCARADO_PC1', 'R6', "(x = 'a' " + ML + NL + "E'b')", '1', '', "continuação exige aspa simples pura: E'b' começa outro token"),
 ('LX-25', 'qual', "(x = 'a'   -- c" + NL + NL + "'b')", 'OMITIDO_PC1', 'R4d', 'OM', 'null', '', 'continuação com linha em branco entre as partes'),
 ('LX-26', 'qual', "(x = 'a' -- c" + NL + "  'b' -- d" + NL + "'c')", 'OMITIDO_PC1', 'R4d', 'OM', 'null', '', 'continuação de três partes'),
]
# IN: integração com a R9 (P3). Propriedades do resultado da EMULAÇÃO com metadados do original preservados.
#   (id, campo, coluna, texto, metadados esperados do ORIGINAL (modo|todos_literais|motivo), segredo, deve_aparecer, justificativa)
IN = [
 ('IN-01', 'definicao', '', FN + '-- FUNCTION get_api_key(' + NL + "select 'tok_in01_valor'" + FF, 'sql|t|-', 'tok_in01_valor', ML,
  'contraexemplo P3 do auditor: o comentário dá todos_literais=true no original; sem ele, a cadeia não mascararia o literal'),
 ('IN-02', 'definicao', '', FN + "select 'tok_in02_valor' -- it's" + NL + FF, "texto|f|comentário de linha com aspas em número ímpar ou nome sensível com separador", 'tok_in02_valor', ML,
  'motivo do modo texto vem de aspas no comentário: o original vai ao modo texto, e a emulação tem de manter'),
 ('IN-03', 'definicao', '', FN + "select 'tok_in03_valor' -- [omitido x]" + NL + FF, "texto|f|texto já contém a marca [omitido", 'tok_in03_valor', ML,
  'motivo "texto já contém a marca" vem só do comentário'),
 ('IN-04', 'definicao', '', FN + "/* FUNCTION get_api_key( */ select 'tok_in04_valor'" + FF, 'texto|t|comentário de bloco', 'tok_in04_valor', MB,
  'comentário de bloco: original em modo texto com todos_literais; omitido inteiro pela regra de modo texto sensível'),
 ('IN-05', 'column_default', 'api_token', "'tok_in05_valor'::text -- c", 'sql|t|-', 'tok_in05_valor', ML,
  'todos_literais pela coluna irmã (não depende do texto): continua verdadeiro'),
 ('IN-06', 'qual', '', "(nome = 'publico') -- FUNCTION get_api_key(", 'sql|f|-', '', "'publico'",
  'controle: todos_literais só olha FUNCTION no código; aqui o campo é qual e o literal não é sensível; deve permanecer'),
]
# AL3: R-ALIN-19 integrada ao avaliador ALIN (P4). (id, texto, candidata, classe, motivo, justificativa)
AL = [
 ('AL3-01', "v := 'tok_al1x' || v_s; -- nota", "v := '[omitido]' || v_s; " + ML, 'INDETERMINADO', 'comentario_nao_verificavel', 'marcador exato, mesmo tipo e posição, literal coberto'),
 ('AL3-02', "v := 'tok_al2x' || v_s; -- nota", "v := '[omitido]' || v_s; " + MB, 'INDETERMINADO', 'comentario_divergente', 'marcador de bloco no lugar de comentário de linha'),
 ('AL3-03', "v := 'tok_al3x' -- nota" + NL + "|| v_s;", "v := '[omitido]'" + NL + "|| v_s; " + ML, 'INDETERMINADO', 'comentario_divergente', 'marcador movido para outro intervalo entre tokens'),
 ('AL3-04', "v := 'tok_al4x' || v_s; -- nota", "v := '[omitido]' || v_s; -- nota", 'INDETERMINADO', 'comentario_nao_verificavel', 'comentário original intacto na candidata (regra anterior)'),
 ('AL3-05', "v := 'tok_al5x' || v_s; -- nota", "v := '[omitido]' || v_s; " + ML + ' x', 'INDETERMINADO', 'comentario_divergente', 'marcador com texto a mais'),
 ('AL3-06', "v := 'tok_al6x' || v_s; -- nota", "v := 'tok_al6x' || v_s; " + ML, 'R9_NAO_COBRE', '-', 'marcador exato mas literal visível: nunca R9_COBRE'),
 ('AL3-07', "v := 1; -- nota", "v := 1; " + ML, 'SEM_ANOTACAO', '-', 'sem literal contado'),
 ('AL3-08', "v := 'tok_al8x' || v_s;", "v := '[omitido]' || v_s; " + ML, 'INDETERMINADO', 'comentario_divergente', 'marcador onde o original não tinha comentário'),
 ('AL3-09', "v := 'tok_al9x' || v_s; -- a" + NL + "/* b */", "v := '[omitido]' || v_s; " + ML + NL + MB, 'INDETERMINADO', 'comentario_nao_verificavel', 'dois comentários, ambos trocados pelo marcador do mesmo tipo'),
 ('AL3-10', "v := 'tok_a10x' || v_s; -- a" + NL + "/* b */", "v := '[omitido]' || v_s; " + ML + NL + "/* c */", 'INDETERMINADO', 'comentario_divergente', 'um trocado pelo marcador e outro alterado'),
 ('AL3-11', "v := 'tok_a11x' || v_s; -- nota", "v := '[omitido]' || v_s; " + ML.upper(), 'INDETERMINADO', 'comentario_divergente', 'marcador em maiúsculas não é o marcador'),
 ('AL3-12', "v := 'tok_a12x' || v_s; -- nota", "v := 'tok_a12y' || v_s; " + ML, 'INDETERMINADO', 'literal_divergente', 'marcador exato e literal diferente do original'),
]
class _W:
    def __init__(s, f): s.f = f
    def writerow(s, r):
        assert not any('\t' in x or '\n' in x or '\r' in x for x in r), r
        s.f.write('\t'.join(r) + '\n')
w = _W(open('casos-revisao3.tsv', 'w', encoding='utf-8', newline=''))
w.writerow(['id', 'grupo', 'campo', 'coluna', 'texto', 'candidata', 'esperado_estado', 'esperado_regra', 'esperado_texto', 'esperado_cm',
            'metadados_original', 'segredo', 'deve_aparecer', 'justificativa'])
for i, c, t, e, g, et, cm, seg, j in LX:
    w.writerow([i, 'LX', c, '', enc(t), '-', e, g, enc(et) if et != 'OM' else 'OM', cm, '-', seg, '', j])
for i, c, col, t, meta, seg, ap, j in IN:
    w.writerow([i, 'IN', c, col, enc(t), '-', '-', '-', '-', '-', meta, seg, enc(ap), j])
for i, t, cd, cl, mo, j in AL:
    w.writerow([i, 'AL3', '-', '', enc(t), enc(cd), cl, mo, '-', '-', '-', '', '', j])
print(len(LX), len(IN), len(AL))
