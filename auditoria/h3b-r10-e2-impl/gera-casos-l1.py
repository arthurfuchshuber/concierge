# L1.0 (congelamento ANTES do código): casos NOVOS da implementação da E2, com o esperado gerado AGORA pelo modelo de
# referência versionado (pc1r_l1_ref.py) e, para a saída FINAL, pela emulação da integração I2 já usada no desenho
# (../h3b-r10-e2-revisao3/emula_pc1r3.py: motor R9 EXATO, metadados do original, cadeia sobre o texto sem comentários,
# reinserção). Nada aqui é código da implementação. Grupos:
#   T6  TA-6: campos with_check e indexdef (faltavam nos PA)
#   T7  TA-7: neutralidade do marcador (PK2.8: comentário de linha seguido de || ou de vírgula na linha seguinte)
#   NG  negativos da regra textual do verificador C3 (o motor NÃO pode depender de 'a'/'b'), e entradas inválidas
#   VT  \v: resultado depende da versão do servidor (16.16 x 17.6)
#   LG  limite do lexer E1 (262.144 octetos): decisão D-L1-8, esperado escrito à mão (o modelo não tem o limite)
# Uso: AUD=... E4DIR=... python3 -I -B gera-casos-l1.py casos-l1.tsv   (precisa do 16.16 local e do 17.6 em /tmp:5437)
import os, sys, csv
AQUI = os.path.dirname(os.path.abspath(__file__)); R3 = os.path.join(AQUI, '..', 'h3b-r10-e2-revisao3')
sys.path.insert(0, AQUI); import pc1r_l1_ref as P
sys.path.insert(1, R3); import emula_pc1r3 as E
esc = lambda s: s.replace('\r', '{{CR}}').replace('\n', '{{NL}}').replace('\x0b', '{{VT}}').replace('\t', '{{TAB}}')
FN = 'CREATE OR REPLACE FUNCTION public.f() RETURNS void LANGUAGE plpgsql AS $function$'
C = [  # id, grupo, campo, texto, segredo, deve_aparecer, justificativa
 ('T6-01', 'T6', 'with_check', "(auth.uid() = owner_id) -- token antigo abc123", 'abc123', 'auth.uid() = owner_id', 'with_check com comentário de linha: mascarado'),
 ('T6-02', 'T6', 'with_check', "((x = 'a--b'::text) AND (y > 0))", '', "'a--b'", 'with_check com -- só dentro de literal: R7'),
 ('T6-03', 'T6', 'with_check', "(a = 1) /* abc123", 'abc123', '', 'with_check com bloco aberto: R3'),
 ('T6-04', 'T6', 'indexdef', "CREATE INDEX i1 ON public.t USING btree (c) /* abc123 */", 'abc123', 'USING btree (c)', 'indexdef com comentário de bloco: mascarado'),
 ('T6-05', 'T6', 'indexdef', "CREATE INDEX i2 ON public.t USING btree (c) WHERE (d <> '/*x'::text)", '', "'/*x'", 'indexdef com /* só dentro de literal: R7'),
 ('T6-06', 'T6', 'indexdef', "CREATE INDEX i3 ON public.t USING btree (c) -- abc123\nWHERE (d > 0)", 'abc123', 'WHERE (d > 0)', 'indexdef com comentário de linha no meio'),
 ('T7-01', 'T7', 'qual', "(a = f(1) -- nota\n|| 'publico')", '', "'publico'", 'PK2.8: marcador de linha seguido de || na linha seguinte não pode mascarar o literal'),
 ('T7-02', 'T7', 'qual', "(f(1, -- nota\n'publico') = b)", '', "'publico'", 'PK2.8: marcador de linha seguido de vírgula de argumentos'),
 ('T7-03', 'T7', 'definicao', FN + "begin v := g(1) -- nota\n|| 'publico'; end;$function$", '', "'publico'", 'PK2.8 em corpo de função'),
 ('T7-04', 'T7', 'qual', "(password = 'abc123' -- nota\n|| 'publico')", 'abc123', '', 'segredo antes do comentário: a cadeia mascara como faria sem o comentário'),
 ('T7-05', 'T7', 'qual', "(a = f(1) /* nota */ || 'publico')", '', "'publico'", 'PK2.8 com comentário de bloco'),
 ('NG-01', 'NG', 'qual', "(x = 'p' -- c\n'q')", '', '', "continuação com literais 'p'/'q' (não 'a'/'b'): R4d pela regra geral"),
 ('NG-02', 'NG', 'qual', "(x = E'p'\n-- c\n'q')", '', '', 'continuação de literal E com comentário em linha própria: R4d'),
 ('NG-03', 'NG', 'qual', "(x = 'a' || 'b') -- c", '', "'a' || 'b'", "texto com 'a' e 'b' SEM continuação: mascarado (a regra textual daria outra coisa)"),
 ('NG-04', 'NG', 'qual', "(x = 'a') -- c\n", '', "'a'", 'comentário no fim com quebra: sem continuação, mascarado'),
 ('NG-05', 'NG', 'qual', "(a = 'x) -- c", '', '', 'literal aberto: R3'),
 ('NG-06', 'NG', 'qual', "(a = 1) /* x /* y */ z */", '', '', 'comentário aninhado: R4'),
 ('NG-07', 'NG', 'definicao', "CREATE OR REPLACE FUNCTION public.f() RETURNS integer LANGUAGE sql AS $f$select 1 -- x$f$", '', '', 'corpo dólar sem $function$ com --: R5'),
 ('NG-08', 'NG', 'qual', "(a = 1) -- $function$", '', '', 'comentário com forma $...$: R4b'),
 ('NG-09', 'NG', 'qual', "(a = 1_000$1) -- c", '', '', 'lixo depois de número: R4e'),
 ('NG-10', 'NG', 'comentario', "-- abc123", '', '-- abc123', 'campo não SQL: FORA_PC1 (R1), intacto'),
 ('NG-11', 'NG', 'qual', "(a = U&'x') -- c", '', '', "U&'' (on aceita, off é erro do lexer): R3 pelas leituras da E1 ou R4e"),
 ('NG-12', 'NG', 'qual', "(a = 1)", '', '(a = 1)', 'sem -- nem /*: R2, intacto'),
 ('VT-01', 'VT', 'qual', "(x = 1)\x0b-- c", '', '', '\\v fora de literal: 16 R4e; 17 espaço, mascarado'),
 ('VT-02', 'VT', 'qual', "(x = 'a'\x0b\n-- c\n'b')", '', '', '\\v no separador da continuação: 16 R4e; 17 continuação com comentário, R4d'),
 ('VT-03', 'VT', 'qual', "(x = 'a\x0bb') -- c", '', "'a\x0bb'", '\\v dentro de literal: igual nas duas versões, mascarado'),
 ('VT-04', 'VT', 'definicao', FN + "begin\x0bperform 1; -- c\nend;$function$", '', 'perform 1;', '\\v em corpo de função: 16 R4e; 17 mascarado'),
]
def caso_grande():
    corpo = "begin perform 1; end; " * 12000                          # > 262.144 octetos
    return ('LG-01', 'LG', 'definicao', FN + corpo + "-- c\n$function$", '', '', 'acima do limite do lexer E1 (262.144 octetos) com --: OMITIDO_PC1/R3 (D-L1-8)')
itens = [dict(chave=c[0], campo=c[2], coluna='', entrada=c[3]) for c in C]
def emula(scs, versao, porta):
    for k in ('PGHOST', 'PGPORT'): os.environ.pop(k, None)
    if porta: os.environ.update(PGHOST='/tmp', PGPORT=porta)
    P.VERSAO = versao
    base = E.roda(itens, scs)
    meta = {o['chave']: {cam.split('.')[-1] and cam: {'modo': r['modo'], 'todos_literais': E._bool(r['todos_literais']), 'motivo': r['motivo'],
            'aspas': 'true' if "'" in r['original'] else 'false'}} for (k, cam), r in base.items() for o in itens if o['chave'] == k}
    pc = {o['chave']: P.pc1r3(o['campo'], o['entrada']) for o in itens}
    msk = [o for o in itens if pc[o['chave']][0] == 'MASCARADO_PC1']
    ri2 = E.roda([dict(o, entrada=P.sem_comentarios(o['entrada'])) for o in msk], scs, meta) if msk else {}
    out = {}
    for o in itens:
        k = o['chave']; e, g, s, cm = pc[k]; cam = o['campo']; r = base[(k, cam)]
        if e == 'OMITIDO_PC1': fin, cmf = P.OM, None
        elif e == 'MASCARADO_PC1':
            ei2, fin = P.reinsere(o['entrada'], ri2[(k, cam)]['texto_seguro'], o['campo']); cmf = cm if ei2 == 'MASCARADO_I2' else None
        else: fin, cmf = r['texto_seguro'], cm
        out[k] = (e, g, cmf, fin, r['modo'])
    return out
R = {(v, s): emula(s, v, p) for v, p in ((160000, None), (170000, '5437')) for s in ('on', 'off')}
for k in ('PGHOST', 'PGPORT'): os.environ.pop(k, None)
L = ['id\tgrupo\tcampo\ttexto\testado_16\tregra_16\testado_17\tregra_17\tcm_16\tcm_17\tmodo_original\tfinal_16_on\tfinal_16_off\tfinal_17_on\tfinal_17_off\tsegredo\tdeve_aparecer\tjustificativa']
for c in C:
    k = c[0]; a, b = R[(160000, 'on')][k], R[(170000, 'on')][k]
    for v in (160000, 170000):
        assert R[(v, 'on')][k][:3] == R[(v, 'off')][k][:3], (k, v)            # estado/regra/cm independem da sessão
    L.append('\t'.join([k, c[1], c[2], esc(c[3]), a[0], a[1], b[0], b[1], str(a[2]), str(b[2]), a[4],
                        esc(R[(160000, 'on')][k][3]), esc(R[(160000, 'off')][k][3]), esc(R[(170000, 'on')][k][3]), esc(R[(170000, 'off')][k][3]),
                        c[4], esc(c[5]), c[6]]))
g = caso_grande()
L.append('\t'.join([g[0], g[1], g[2], 'GERADO:caso_grande()', 'OMITIDO_PC1', 'R3', 'OMITIDO_PC1', 'R3', 'None', 'None', '-', P.OM, P.OM, P.OM, P.OM, '', '', g[6]]))
open(sys.argv[1], 'w', encoding='utf-8').write('\n'.join(L) + '\n')
for l in L[1:]:
    x = l.split('\t'); print(x[0], x[4], x[5], x[6], x[7], x[8], x[10], '|', x[11][:90])
