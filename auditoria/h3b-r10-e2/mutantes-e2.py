# CE12: mutantes da E2, escritos ANTES da 1ª execução completa dos testes. Cada mutante troca um trecho único de
# sombra-e2.base.sql (a troca tem de casar exatamente uma vez), gera a sombra e roda: os 298 casos (sessões on e
# off), os 111 nomes do v3 + 1.276 do inventário e o teste de codificação (t3/tl1/tpol). Morto = algum teste falha,
# a consulta dá erro ou a leitura estática (CE14) recusa. Uso: AUD=... python3 mutantes-e2.py [saida.tsv] [-j N] [ids...]
import concurrent.futures as cf, importlib.util, os, re, sys, traceback
from sombra_comum_e2 import AQUI
def _mod(nome, arq):
    spec = importlib.util.spec_from_file_location(nome, os.path.join(AQUI, arq)); m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m); return m
G = _mod('gera_e2', 'gera-sombra-e2.py'); TC = _mod('testa_casos_e2', 'testa-casos-e2.py')
TN = _mod('testa_nomes_e2', 'testa-nomes-e2.py'); TX = _mod('testa_cod_e2', 'testa-codificacao-e2.py')
# complementares (escritos depois da 1ª rodada de mutantes, não cegos): contados à parte na coluna detalhe
TK = _mod('testa_compl_e2', 'testa-complementares-e2.py')
M = [
# --- [D] decodificação
('MD01', 'DEC', 'ignora pares substitutos',
 "when z.tp = 'c' and z.v between 55296 and 56319 and z.prox_tp = 'c'", "when false and z.tp = 'c' and z.v between 55296 and 56319 and z.prox_tp = 'c'"),
('MD02', 'DEC', 'aceita octal zero', "when x.cls = 'OCT' then case when x.v8 = 0 then 'e'", "when x.cls = 'OCT' then case when x.v8 = -1 then 'e'"),
('MD03', 'DEC', 'decodifica com UESCAPE', "when d.forma in ('U', 'UI') and d.uescape then 'UESCAPE'", "when false then 'UESCAPE'"),
('MD04', 'DEC', 'aceita bytes crus sem validar UTF-8 estrito', "when d.tp = 'y' and not h.utf8_estrito then 'utf8_invalido'", "when false then 'utf8_invalido'"),
('MD05', 'DEC', 'lê literal comum com escapes só pela forma E (ignora a leitura off)',
 "when d.forma = 'E' or (d.forma in ('S', 'N') and d.modo = 'off') then 'ESC_E'", "when d.forma = 'E' then 'ESC_E'"),
('MD06', 'DEC', 'decodifica não ASCII fora de UTF8',
 "when d.tp = 'c' and d.subst is null and d.v > 127 and d.enc <> 'UTF8' then 'codificacao_nao_utf8'", "when false then 'codificacao_nao_utf8'"),
('MD07', 'DEC', 'hex de 1–2 dígitos vira 1–3', "x[0-9A-Fa-f]{1,2}|u[0-9A-Fa-f]{4}", "x[0-9A-Fa-f]{1,3}|u[0-9A-Fa-f]{4}"),
('MD08', 'DEC', 'escape desconhecido vira erro', "when z.pc ~ E'^\\\\\\\\' then 'CHR'", "when z.pc ~ E'^\\\\\\\\[bfnrt]' then 'CHR' when z.pc ~ E'^\\\\\\\\' then 'INV'"),
# --- [N] nomes
('MN01', 'NOME', 'aplica esqueleto fora de UTF8', "and (select c.enc from sb2_cfg c) = 'UTF8'\n", "\n"),
('MN02', 'NOME', 'ignora marca combinante (só U+0300)', "E'([A-Za-z])[\\\\u0300-\\\\u036F]+'", "E'([A-Za-z])[\\\\u0300-\\\\u0300]+'"),
('MN03', 'NOME', 'trata ß como ASCII', "case when not n.nao_ascii then n.txt", "case when not n.nao_ascii then n.txt when n.txt ~ 'ß' then replace(n.txt, 'ß', 'ss')"),
('MN04', 'NOME', 'sem passo 3 (METADADO/ESTADO)', "when c.p3 then 'FRACO'", "when false then 'FRACO'"),
('MN05', 'NOME', 'sem passo 4 (DERIVADO/VALOR)', "when c.p4 then 'FORTE'", "when false then 'FORTE'"),
('MN06', 'NOME', 'sem passo 5 (PARCIAL)', "when c.p5 then 'AMBIGUO'", "when false then 'AMBIGUO'"),
('MN07', 'NOME', 'sem passo 7 (componente desconhecido após o núcleo)', "when c.p7 then 'AMBIGUO'", "when false then 'AMBIGUO'"),
('MN08', 'NOME', 'sem passo 1 (PALAVRA_COMUM)', "when c.comum then 'NENHUM'", "when false then 'NENHUM'"),
('MN09', 'NOME', 'sem passo 2 (EXCECAO_AMBIGUO)', "when c.excecao then 'AMBIGUO'", "when false then 'AMBIGUO'"),
('MN10', 'NOME', 'key: qualificador forte não prevalece', "when x.ky and x.qf_antes then 'FORTE'", "when false then 'FORTE'"),
('MN11', 'NOME', 'key: qualificador de negócio não anula', "when x.ky and x.p_qk then 'ANULADO'", "when false then 'ANULADO'"),
('MN12', 'NOME', 'keys: qualificador de lista não anula', "when x.ky and x.c = 'keys' and x.i = x.tot and x.p_ql then 'ANULADO'", "when false then 'ANULADO'"),
('MN13', 'NOME', 'token: qualificador de negócio não anula', "when x.nf and x.c in ('token', 'tokens') and x.p_qt then 'ANULADO'", "when false then 'ANULADO'"),
('MN14', 'NOME', 'literal sem fronteira letra↔dígito', "'([A-Za-z])([0-9])', E'\\\\1_\\\\2', 'g'), '([0-9])([A-Za-z])', E'\\\\1_\\\\2', 'g')", "'([A-Za-z])([0-9])', E'\\\\1\\\\2', 'g'), '([0-9])([A-Za-z])', E'\\\\1\\\\2', 'g')"),
('MN15', 'NOME', 'não descarta prefixo v_/p_', "and not (x.o = 1 and x.tot > 1 and x.c in ('v', 'p'))", ""),
('MN16', 'NOME', 'OAuth não é uma palavra', "regexp_replace(n.nm, 'OAuth', 'Oauth', 'g') end", "n.nm end"),
('MN17', 'NOME', 'sem dobra de caixa ASCII', "select c.id, c.modo, c.ref, translate(c.c, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') as c, c.o,", "select c.id, c.modo, c.ref, c.c, c.o,"),
('MN18', 'NOME', 'sem sufixo colado', "when x.algum or x.co or x.col_termo is null then null", "when true then null"),
('MN19', 'NOME', 'sem anulação de authorization por qualificador', "when x.az and (x.tot = 1 or x.p_qa or x.i < x.tot) then 'FORTE'", "when x.az then 'FORTE'"),
# --- [P] papel
('MP01', 'PAPEL', 'dobra caixa em aspas', "and l.termo = case when s.tipo = 'identificador' then s.dob else d.valor end), 'DESCONHECIDO')",
 "and l.termo = translate(case when s.tipo = 'identificador' then s.dob else d.valor end, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz')), 'DESCONHECIDO')"),
('MP02', 'PAPEL', 'remove v_ no papel', "and l.termo = case when s.tipo = 'identificador' then s.dob else", "and l.termo = case when s.tipo = 'identificador' then regexp_replace(s.dob, '^v_', '') else"),
('MP03', 'PAPEL', 'aceita *_type', "then s.dob else d.valor end), 'DESCONHECIDO')", "then s.dob else d.valor end), case when s.dob ~ '_type$' then 'CLASSIFICADOR' else 'DESCONHECIDO' end)"),
('MP04', 'PAPEL', 'aceita plural', "then s.dob else d.valor end), 'DESCONHECIDO')",
 "then s.dob else d.valor end), case when s.dob ~ 's$' and exists (select 1 from sb2_lex l2 where l2.tipo like 'PAPEL%' and l2.termo = left(s.dob, length(s.dob) - 1)) then 'CHAVE' else 'DESCONHECIDO' end)"),
('MP05', 'PAPEL', 'usa esqueleto no papel', "and l.termo = case when s.tipo = 'identificador' then s.dob else", "and l.termo = case when s.tipo = 'identificador' then regexp_replace(normalize(s.dob, NFD), E'[\\\\u0300-\\\\u036F]', '', 'g') else"),
('MP06', 'PAPEL', 'papel por fragmento', "and l.termo = case when s.tipo = 'identificador' then s.dob else d.valor end)", "and strpos(case when s.tipo = 'identificador' then s.dob else d.valor end, l.termo) > 0)"),
('MP07', 'PAPEL', 'papel pelo primeiro componente', "and l.termo = case when s.tipo = 'identificador' then s.dob else", "and l.termo = case when s.tipo = 'identificador' then split_part(s.dob, '_', 1) else"),
('MP08', 'PAPEL', 'U& não decodificável não vira INDETERMINADO', "when s.tipo = 'ident_unicode' and not d.decodificavel then 'INDETERMINADO'", "when false then 'INDETERMINADO'"),
# --- [Q] posição
('MQ01', 'POS', 'argumento de função vira operando de comparação', "when (q.esq ~ E'(?:^|[KcSDe,;=ARoQi])\\\\(*(?:I\\\\.)*$'\n                 and q.dir ~ E'^(?:\\\\.I)*(?:\\\\)|C[IK]+(?:\\\\([N,]*\\\\))?(?:\\\\(\\\\))*)*='",
 "when (q.esq ~ E'(?:^|[KcSDe,;=ARoQiI])\\\\(*(?:I\\\\.)*$'\n                 and q.dir ~ E'^(?:\\\\.I)*(?:\\\\)|C[IK]+(?:\\\\([N,]*\\\\))?(?:\\\\(\\\\))*)*='"),
('MQ02', 'POS', 'ALVO_SET só logo depois de SET', "when q.sym = 'I' and q.dir ~ E'^(?:\\\\.I)*=' and q.esq ~ E'S(?:[^;QSKce]*,)?(?:I\\\\.)*$' then 'ALVO_SET'",
 "when q.sym = 'I' and q.dir ~ E'^(?:\\\\.I)*=' and q.esq ~ E'S(?:I\\\\.)*$' then 'ALVO_SET'"),
('MQ03', 'POS', 'sem TIPO depois de ::', "when q.sym = 'I' and (q.s_ant = 'C' or", "when q.sym = 'I' and (false or"),
('MQ04', 'POS', 'sem FUNCAO_SEM_PARENTESES', "                and exists (select 1 from sb2_lexfsp l where l.tipo = 'FUNCAO_SEM_PARENTESES' and l.termo = q.dob)\n             then 'FUNCAO_SEM_PARENTESES'",
 "                and false\n             then 'FUNCAO_SEM_PARENTESES'"),
('MQ05', 'POS', 'sem OPCAO_COMANDO_SENSIVEL', "when q.tipo = 'identificador' and q.dob = 'password' and q.cmd_role then 'OPCAO_COMANDO_SENSIVEL'", "when false then 'OPCAO_COMANDO_SENSIVEL'"),
('MQ06', 'POS', '=> fora de lista de argumentos vira parâmetro', "when q.sym = 'I' and q.dir ~ '^R' and q.sym_cham = 'I' then 'PARAMETRO_NOMEADO'", "when q.sym = 'I' and q.dir ~ '^R' then 'PARAMETRO_NOMEADO'"),
('MQ07', 'POS', 'chave de construtor sem conferir posição par', "and q.esq ~ '[(,]$' and q.dir ~ '^[,)]' and q.seg % 2 = 0 then 'ARG_CONSTRUTOR_CHAVE'", "and q.esq ~ '[(,]$' and q.dir ~ '^[,)]' then 'ARG_CONSTRUTOR_CHAVE'"),
# --- [F] dobra
('MF01', 'DOBRA', 'ignora NULL do separador', "when z.ga_dob_cham = 'concat_ws' and z.g_sep_nulo then 'Z'", "when false then 'Z'"),
('MF02', 'DOBRA', 'aceita varchar(n)', "when z.ga_cham_tipo then 'y'", "when false then 'y'"),
('MF03', 'DOBRA', 'dobra com separador literal (só o separador decide)', "min(w.a_rk) filter (where w.conteudo and w.primeiro) over wg0 as g_rk", "min(w.a_rk) filter (where w.conteudo and w.primeiro and w.argn = 0) over wg0 as g_rk"),
('MF04', 'DOBRA', 'concat de outro schema aceito', "when z.e_concat and z.ga_qualificado and z.ga_dob_esquema is distinct from 'pg_catalog' then 'H'", "when false then 'H'"),
('MF05', 'DOBRA', '|| com NULL vira dobra', "c.todos_const and not c.tem_nulo as dobra,", "c.todos_const as dobra,"),
('MF06', 'DOBRA', 'dobra parcial', "c.todos_const and not c.tem_nulo as dobra,\n         case when c.todos_const and not c.tem_nulo then", "not c.tem_nulo as dobra,\n         case when not c.tem_nulo then"),
('MF07', 'DOBRA', 'chr(0) aceito', "z0.g_cp is not null and (z0.g_cp between 1 and 127", "z0.g_cp is not null and (z0.g_cp between 0 and 127"),
('MF08', 'DOBRA', 'COLLATE sem motivo próprio', "when t.atomo in ('k', 'q') then 8", "when t.atomo in ('k', 'q') then 12"),
('MF09', 'DOBRA', 'VARIADIC sem motivo próprio', "when t.atomo = 'w' then 7", "when t.atomo = 'w' then 12"),
('MF10', 'DOBRA', 'concat() vazio não anotado', "  where g.k_fe = g.k_ab + 1 and g.sym_cham = 'I' and g.dob_cham in ('concat', 'concat_ws')", "  where false and g.k_fe = g.k_ab + 1 and g.sym_cham = 'I' and g.dob_cham in ('concat', 'concat_ws')"),
# --- [G] segmentos e associação
('MG01', 'DIN', 'associa por proximidade na instrução (função no caminho vira atribuição)', "when c.s_p1 in ('(', ',') and c.s_n1 in (',', ')') and c.ge_sym = 'I' then 'F'", "when c.s_p1 in ('(', ',') and c.s_n1 in (',', ')') and c.ge_sym = 'I' then 'E:atribuicao'"),
('MG02', 'DIN', 'subconsulta ignorada', "when c.em_subconsulta then 'I:subconsulta'", "when false then 'I:subconsulta'"),
('MG03', 'DIN', 'CASE ignorado', "when c.s_p1 = 'c' or c.s_n1 = 'c' then 'I:case'", "when false then 'I:case'"),
('MG04', 'DIN', 'chave não literal aceita', "else 'I:chave_nao_literal' end", "else 'E:chave_irma' end"),
('MG05', 'DIN', 'chave ancestral ignorada', "and anc.k_chave is not null then 'chave_ancestral'", "and false then 'chave_ancestral'"),
('MG06', 'DIN', 'comparação com alvo à direita ignorada', "then 'E:comparacao_dir'", "then 'I:sem_alvo'"),
('MG07', 'DIN', 'SET não reconhecido', "and qp2.posicao = 'ALVO_SET'", "and qp2.posicao = 'NENHUMA'"),
('MG08', 'DIN', 'NOME sem exigir EXATA', "case when a.assoc <> 'EXATA' then '-' when", "case when false then '-' when"),
('MG09', 'DIN', 'FRAG ignora AMBIGUO', "filter (where n.classe in ('FORTE', 'AMBIGUO', 'INDETERMINADO')) as termos", "filter (where n.classe in ('FORTE', 'INDETERMINADO')) as termos"),
('MG10', 'DIN', 'concat/concat_ws com variável não é segmento (R-C1)', "select c.id, c.modo, 'f' || c.g, c.funcao, c.k_ini, c.k_fim from sb2_cc c where c.dinamico", "select c.id, c.modo, 'f' || c.g, c.funcao, c.k_ini, c.k_fim from sb2_cc c where false"),
('MG11', 'DIN', 'segmento só pela E2 (ignora a E1)', "c.nop >= 2 and (c.dinamico or p.e1din) as segmento", "c.nop >= 2 and c.dinamico as segmento"),
('MG12', 'DIN', 'lista IN ignorada', "then 'I:lista'", "then 'I:sem_alvo'"),
('MG13', 'DIN', 'FRAG junta literais através da variável', "select o.*, sum(case when o.const = 'T' then 0 else 1 end) over (partition by o.id, o.modo, o.g, o.cid order by o.opn) as corr", "select o.*, 0 as corr"),
('MG14', 'DIN', 'atribuição sem exigir expressão inteira', "when c.s_p1 = 'A' and (c.s_n1 is null or c.s_n1 in (';', ',', ')')) then 'E:atribuicao'", "when c.s_p1 = 'A' then 'E:atribuicao'"),
('MG15', 'DIN', 'alias ignorado', "when c.s_n1 = 'a' and c.s_n2 = 'I' then 'E:alias'", "when false then 'E:alias'"),
('MG16', 'DIN', 'argumento de função vira sem_alvo', "when c.via0 = 'F' then 'argumento_de_funcao'", "when c.via0 = 'F' then 'sem_alvo'"),
# --- [A] alinhamento
('MA01', 'ALIN', 'esqueleto não comparado', "when eo.esq is distinct from ec.esq then 'INDETERMINADO'", "when false then 'INDETERMINADO'"),
('MA02', 'ALIN', 'sem colapso de corrida ||', "lead(u.classe) over w in ('lit', 'marca') then 'liga' else u.classe end as cl", "lead(u.classe) over w in ('lit', 'marca') then 'esq' else u.classe end as cl"),
('MA03', 'ALIN', 'marcador só cobre a mesma posição (fenda com mesma quantidade de unidades)', "           when o.c_marca then 'coberto'\n", "           when o.c_nunid = o.o_nunid and o.c_cls[i.ord] = 'marca' then 'coberto'\n           when o.c_nunid = o.o_nunid then 'nao_coberto'\n           when o.c_marca then 'coberto'\n"),
('MA04', 'ALIN', 'conta literais fora das cadeias', "    on x.id = s.id and x.modo = s.modo and s.k between x.k_ini and x.k_fim", "    on x.id = s.id and x.modo = s.modo"),
('MA05', 'ALIN', 'texto com [omitido não é barrado', "when strpos(e.texto, '[omitido') > 0 then 'INDETERMINADO'", "when false then 'INDETERMINADO'"),
('MA06', 'ALIN', 'candidata nula não é barrada', "when e.candidata is null then 'INDETERMINADO'", "when false then 'INDETERMINADO'"),
('MA07', 'ALIN', 'marcador entre colchetes não reconhecido', "case when a.lado = 'c' and a.tok = '[' and lead(a.tok) over w = 'omitido' then a.n end as ini_marca", "nullif(0, 0) as ini_marca"),
# --- leitura estática
('MS01', 'CE14', 'dobra de caixa por lower()', "then translate(s.tok, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') end as dob", "then lower(s.tok) end as dob"),
('MS02', 'CE14', 'convert_from fora de CASE', "         string_agg(d.val, '' order by d.p) as val", "         string_agg(d.val, '' order by d.p) || convert_from(decode('61', 'hex'), 'UTF8') as val"),
]
def roda_um(m):
    mid, comp, desc, old, new = m
    base = open(os.path.join(AQUI, 'sombra-e2.base.sql'), encoding='utf-8').read()
    n = base.count(old)
    if n != 1: return (mid, comp, desc, 'TROCA_INVALIDA', 'trecho casa %d vezes' % n)
    try:
        sb, _, _ = G.gera(base.replace(old, new))
    except G.Estatica as e:
        return (mid, comp, desc, 'MORTO', 'leitura estática: ' + str(e)[:120])
    try:
        rc, _, _ = TC.executa(sb)
        f = ['%s/%s' % (r[0], r[2]) for r in rc if not r[5]]
        rn = TN.executa(sb); f += ['nome:%s' % r[1] for r in rn if not r[5]]
        rx = TX.executa(sb); f += ['cod:%s/%s' % (r[0], r[1]) for r in rx if not r[5]]
        rk = TK.executa(sb); fk = ['compl:%s/%s' % (r[0], r[2]) for r in rk if not r[5]]
    except Exception as e:
        return (mid, comp, desc, 'MORTO', 'erro: ' + re.sub(r'/tmp/tmp[^/]+/', '<tmp>/', str(e).splitlines()[0])[:150])  # caminho temporário fora do registro (determinismo)
    if f: return (mid, comp, desc, 'MORTO', '%d falhas: ' % len(f) + ', '.join(f[:12]) + ('; complementares: %d' % len(fk) if fk else ''))
    if fk: return (mid, comp, desc, 'MORTO_SO_COMPLEMENTAR', '%d falhas só nos complementares: ' % len(fk) + ', '.join(fk[:12]))
    return (mid, comp, desc, 'VIVO', 'nenhum teste falhou')
if __name__ == '__main__':
    args = sys.argv[1:]; j = 3
    if '-j' in args: i = args.index('-j'); j = int(args[i + 1]); del args[i:i + 2]
    saida = args.pop(0) if args and args[0].endswith('.tsv') else None
    sel = [m for m in M if not args or m[0] in args]
    with cf.ProcessPoolExecutor(j) as ex: R = list(ex.map(roda_um, sel))
    if saida:
        with open(saida, 'w', encoding='utf-8') as f:
            f.write('mutante\tcomponente\tdescricao\tresultado\tdetalhe\n')
            for r in R: f.write('\t'.join(r) + '\n')
    for r in R: print('\t'.join(r))
    print('mortos pelos testes congelados %d; mortos só pelos complementares %d (%s); de %d; vivos: %s; trocas inválidas: %s' % (
          sum(r[3] == 'MORTO' for r in R), sum(r[3] == 'MORTO_SO_COMPLEMENTAR' for r in R),
          [r[0] for r in R if r[3] == 'MORTO_SO_COMPLEMENTAR'], len(R),
          [r[0] for r in R if r[3] == 'VIVO'], [r[0] for r in R if r[3] == 'TROCA_INVALIDA']))
