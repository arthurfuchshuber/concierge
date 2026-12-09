# Mutação da sombra E1: cada mutante troca UM trecho de sombra-e1.sql (lexer, portão ou decisão) e roda os 83 casos
# congelados e a regressão histórica (sessão on). Morto = alguma linha de resultado muda em relação à execução sem
# mutação (decisão, portões, integridade, tokens ou diagnóstico). Uso: PSQL=... python3 mutantes-e1.py
import json, sys
from sombra_comum import roda
SB = open('sombra-e1.sql', encoding='utf-8').read()
CASOS = open('testa-casos-e1.sql', encoding='utf-8').read(); REG = open('testa-regressao-e1.sql', encoding='utf-8').read()
assert SB in CASOS and SB in REG
M = [
 ('M01 G1 removido', "where a.tok is distinct from b.tok) d", "where false) d"),
 ('M02 leitura off igual à on (lexer)', "else E'|[Nn]?''(?:[^''\\\\\\\\]|\\\\\\\\.|'''')*''' end", "else E'|[Nn]?''(?:[^'']|'''')*''' end"),
 ('M03 G2 sem literal/identificador aberto', ", 'erro_literal_aberto', 'erro_ident_aberto')", ")"),
 ('M04 G2 sem texto nulo', "from sb_ent e where e.texto is null", "from sb_ent e where false"),
 ('M05 G2 sem conferência de reconstrução', "from sb_rec r where not r.reconstroi", "from sb_rec r where false"),
 ('M06 lexer sem a alternativa final (perde caracteres)', "         || '|.)'\n", "         || ')'\n"),
 ('M07 G3 removido', "t.tok ~ '^/[*]' and position('/*' in substr(t.tok, 3)) > 0", "false"),
 ('M08 G4 aceita um $function$', "having count(*) not in (0, 2)", "having count(*) not in (0, 1, 2)"),
 ('M09 G4 sem tag sem par', "from sb_tok t where t.tipo = 'erro_tag'", "from sb_tok t where false"),
 ('M10 G5 sem UESCAPE', "lower(s.tok) = 'uescape'", "false"),
 ('M11 G5 sem U& com escape', "t.tok ~ '^[Uu]&' and position(chr(92) in t.tok) > 0", "false"),
 ('M12 G5 sem escapes que não decodificam', "from sb_esc_ruim x where x.problema is not null", "from sb_esc_ruim x where false"),
 ('M13 G5 aceita \\u substituto', "::bit(32)::int between 55296 and 57343 then 'u_substituto'", "::bit(32)::int between 1 and 0 then 'u_substituto'"),
 ('M14 G5 aceita byte cru \\x', ">= 128 then 'hex_byte_cru'", ">= 256 then 'hex_byte_cru'"),
 ('M15 G6 removido', "from sb_g6 g where g.fragmentos is not null", "from sb_g6 g where false"),
 ('M16 G6 só olha o operando à direita', "where (not c.esq_chr_const and (", "where (false and ("),
 ('M17 G6 sem chr() de variável', "where lower(s.tok) = 'chr' and s.r1 = '('", "where false and s.r1 = '('"),
 ('M18 G6 só fragmento contido (sem prefixo parcial)', "or (length(l.norm) >= 3 and position(l.norm in f.f) > 0)", ""),
 ('M19 G7 profundidade 65', "(values (262144, 50000, 64))", "(values (262144, 50000, 65))"),
 ('M20 G7 50.001 tokens', "(values (262144, 50000, 64))", "(values (262144, 50001, 64))"),
 ('M21 G7 262.145 bytes', "(values (262144, 50000, 64))", "(values (262145, 50000, 64))"),
 ('M22 G7 sem profundidade indefinida', "having min(s.prof) < 0 or (array_agg(s.prof order by s.n desc))[1] <> 0", "having false"),
 ('M23 G8 removido', "and regexp_like(x.candidata, r.padrao, r.flags) offset 0) e", "and false offset 0) e"),
 ('M24 G8 aceita modo residual inválido', "from sb_ent e where e.candidata is not null and e.modo_residual is distinct from 'sql'", "from sb_ent e where false and e.modo_residual is distinct from 'sql'"),
 ('M25 lexer sem o grupo de não fechados', "         || '|('\n", "         || '|(x\\x01\\x02'\n"),
 ('M26 identificador absorve $function$', "|\\\\$(?!function\\\\$))*'", "|\\\\$)*'"),
 ('M27 decisão segue quando só o G8 acionou', "case when d.id is not null then 'OMITIR'", "case when d.id is not null and d.portoes <> 'G8' then 'OMITIR'"),
 # M29–M31: correção do G7 da revisão de auditoria 1 (correspondência e ordem de delimitadores)
 ('M29 G7 sem delimitador cruzado', "and d.abridor <> case d.tok when ')' then '(' else '[' end", "and false"),
 ('M30 G7 nível só pela profundidade (sem +1 no fechamento)', "then s.prof else s.prof + 1 end", "then s.prof else s.prof end"),
 ('M31 G7 aceita [ fechado por )', "case d.tok when ')' then '(' else '[' end", "case d.tok when ')' then d.abridor else '[' end"),
 # M28 = M05 + M06: sem a alternativa final o lexer perde caracteres e, sem a conferência de reconstrução, nada
 # acusa a perda. Mostra que a conferência do G2 é a defesa contra lexer com perda (M05 sozinho é equivalente
 # enquanto o lexer cobre todo caractere).
 ('M28 lexer com perda E sem conferência de reconstrução', [("from sb_rec r where not r.reconstroi", "from sb_rec r where false"),
                                                           ("         || '|.)'\n", "         || ')'\n")]),
]
base = {k: roda(s, 'on')[0] for k, s in (('casos', CASOS), ('reg', REG))}
def lin(t): return t.splitlines()
out = []; mortos = 0
for m in M:
    nome, trocas = (m[0], m[1]) if len(m) == 2 else (m[0], [(m[1], m[2])])
    ns = [SB.count(a) for a, _ in trocas]
    if ns != [1] * len(trocas): out.append({'mutante': nome, 'erro': f'trecho encontrado {ns} vezes'}); print(nome, 'TRECHO', ns, flush=True); continue
    mu = SB
    for a, b in trocas: mu = mu.replace(a, b)
    dif = {}; erro = None
    for k, s in (('casos', CASOS), ('reg', REG)):
        try:
            o = roda(s.replace(SB, mu), 'on')[0]; x, y = lin(o), lin(base[k])
            dif[k] = sum(1 for p, q in zip(x, y) if p != q) + abs(len(x) - len(y))
        except RuntimeError as e: erro = str(e)[:200]
    morto = bool(erro) or any(dif.values()); mortos += morto
    out.append({'mutante': nome, 'morto': morto, 'linhas_diferentes': dif, 'erro_execucao': erro})
    print(nome, 'MORTO' if morto else 'VIVO', dif, (erro or '')[:80], flush=True)
json.dump(out, open('resultado-mutantes-e1.json', 'w'), ensure_ascii=False, indent=1)
print('mortos', mortos, 'de', len(M))
