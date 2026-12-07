# Revisão 7: motor de proteção com dois modos.
#  * modo texto  = cadeia e detector da revisão 6, byte a byte (importados de r6parts.py, que é o build.py da r6
#                  sem nenhuma alteração até a definição do motor).
#  * modo SQL    = para campos de código SQL (definicao, qual, with_check, indexdef, column_default) cuja estrutura
#                  de literais pode ser lida com segurança; senão o campo volta ao modo texto, com o motivo.
exec(open('r6parts.py').read())   # define q, steps (r6), R (r6), CHAIN (r6, sobre t.original), KW, NAME...
R6_CHAIN=CHAIN; R6_RESID=RESID
DECL_T="([[:space:]]+(constant[[:space:]]+)?[a-z_][a-z0-9_.]*([[:space:]]+(varying|precision))?([(][0-9, ]*[)])?([[][]])?([[:space:]]+not[[:space:]]+null)?)"
TEXT_STEPS=steps+[("M5d (revisão 7): declaração PL/pgSQL 'nome tipo := literal' (o tipo separa o nome do separador)",
  f"(^|[^A-Za-z0-9_])({NAME}{DECL_T}[[:space:]]*(:=|=|default[[:space:]])[[:space:]]*)([Ee]?'[^']*'|\"[^\"]*\")", r"\\1\\2[omitido]", "gi", True)]
TEXT_R=R+[f"{NAME}{DECL_T}[[:space:]]*(:=|=|default[[:space:]])[[:space:]]*[Ee]?['\"][A-Za-z0-9]"]
def ci(w):  # palavra sem diferenciar maiúsculas, para padrões que precisam ser sensíveis a maiúsculas
    return ''.join(f'[{c.upper()}{c.lower()}]' if c.isalpha() else ('[.]' if c=='.' else c) for c in w)
EVEN="^[^']*('[^']*'[^']*)*"            # número par de aspas simples antes do ponto: fora de literal
ODD ="^[^']*'([^']*'[^']*')*[^']*"      # número ímpar: dentro de literal
KWS=['auth','token','secret','key','pass','pwd','signature','cookie','session','credential']
KW_CI='('+'|'.join(ci(k) for k in KWS)+')'
NAMEC_CS=f"([A-Za-z0-9_-]|{P}(5[Ff]|2[Dd]|2[Ee]))"
NAME_S=f"{NAMEC_CS}*{KW_CI}{NAMEC_CS}*"                     # nome sensível (mesma regra da r6, escrita sem flag i)
STRONGW=['apikey','key','token','secret','password','passwd','pass','pwd','cookie','signature','credential','credentials','jwt','auth']
STRONG_LAST='('+'|'.join(ci(w) for w in sorted(STRONGW,key=len,reverse=True))+')'
STRONG_WHOLE='(('+ci('x-')+'|'+ci('proxy-')+')?'+ci('authorization')+')'
SEPC=f"([_.-]|{P}(5[Ff]|2[Dd]|2[Ee]))"
NAME_STRONG=f"(({NAMEC_CS}*{SEPC})?{STRONG_LAST}|{STRONG_WHOLE})"   # último componente é palavra forte
PNAME_S="[A-Za-z0-9_-]*"+KW_CI+"[A-Za-z0-9_-]*"
PNAME_STRONG=f"(([A-Za-z0-9_.-]*[_.-])?{STRONG_LAST}|{STRONG_WHOLE})"
ENUM="([a-z]+(_[a-z]+)*)?"
BB='('+ci('bearer')+'|'+ci('basic')+')'
KEEPQ=f"(?![Ee]?['\"]{BB}[[:space:]]+[[]omitido)"
KEEP2=f"(?!['\"]{{0,2}}{BB}[[:space:]]+[[]omitido)"
W_LOW="[a-z_][a-z0-9_]*"
W_KW="(NULL|TRUE|FALSE|CASE|ANY|ALL|SOME|NOT|EXISTS|ARRAY|ROW|NEW|OLD|DEFAULT|COALESCE|NULLIF|GREATEST|LEAST|CURRENT_DATE|CURRENT_TIMESTAMP|CURRENT_USER|SESSION_USER|LOCALTIMESTAMP)"
W_UPFN="[A-Z][A-Z_]*(?=[[:space:]]*[(.])"
SQLEXPR=(f"(({W_LOW}|{W_KW}|{W_UPFN})([.][A-Za-z_][A-Za-z0-9_]*)*(?![A-Za-z0-9_$])"
         "|-?[0-9]{1,5}([.][0-9]+)?(?![A-Za-z0-9_.])|[$][0-9]+(?![0-9])|[(]|['\"]|[Ee]'|[[])")
OPACO="[A-Za-z0-9_+/=.-]"
SEP_SQL="(:=|=>|=(?!>)|:(?![:=])|"+ci('default')+"(?=[[:space:]]))"
# declaração PL/pgSQL entre o nome e o separador: [constant] tipo [(n)] [[]] [not null]
DECL=("([[:space:]]+("+ci('constant')+"[[:space:]]+)?[A-Za-z_][A-Za-z0-9_.]*"
      "([[:space:]]+("+ci('varying')+"|"+ci('precision')+"))?([(][0-9, ]*[)])?([[][]])?"
      "([[:space:]]+"+ci('not')+"[[:space:]]+"+ci('null')+")?)?")
SQL_STEPS=[TEXT_STEPS[i] for i in range(7)]  # M1, M1b, M2, M3a, M3b, M3c, M4: iguais ao modo texto
SQL_STEPS+=[
 ("S5a: código, nome FORTE (último componente key, token, secret, password...) + separador + literal entre aspas ('...', E'...', \"...\")",
  f"(^|[^A-Za-z0-9_])({NAME_STRONG}{DECL}{TAIL}{SEP_SQL}[[:space:]]*[(]*)(?<={EVEN}){KEEPQ}([Ee]?'[^']*'|\"[^\"]*\")", r"\\1\\2[omitido]", "g", True),
 ("S5b: código, nome sensível + literal entre aspas que NÃO é valor de enum (minúsculas e _, ou vazio)",
  f"(^|[^A-Za-z0-9_])({NAME_S}{DECL}{TAIL}{SEP_SQL}[[:space:]]*[(]*)(?<={EVEN}){KEEPQ}(?![Ee]?'{ENUM}'|\"{ENUM}\")([Ee]?'[^']*'|\"[^\"]*\")", r"\\1\\2[omitido]", "g", True),
 ("S5c: DENTRO de literal (conninfo, URL, JSON), nome sensível + separador: qualquer valor",
  f"(^|[^A-Za-z0-9_])({NAME_S}{TAIL}{SEP_SQL}[[:space:]]*)(?<={ODD}){KEEP2}(\"[^\"]*\"|[^[:space:],&;}}\"')]+)", r"\\1\\2[omitido]", "g", True),
 ("S5d: código, nome sensível + valor sem aspas que NÃO é expressão SQL (identificador minúsculo, palavra-chave, função, número curto, $n)",
  f"(^|[^A-Za-z0-9_])({NAME_S}{DECL}{TAIL}{SEP_SQL}[[:space:]]*)(?<={EVEN})(?!{SQLEXPR}){KEEP2}([^[:space:],&;}}\"')(]+)", r"\\1\\2[omitido]", "g", True),
 TEXT_STEPS[8],   # M5e: separador codificado, igual ao modo texto
 ("S6a: sequência opaca longa (40+ base64url com dígito), exceto identificador minúsculo em trechos curtos (snake_case, prefixo--UUID)",
  "(?![_-]*[a-z0-9]{1,12}([_-]{1,2}[a-z0-9]{1,12})+([^A-Za-z0-9_+=-]|$))(?=[A-Za-z0-9_+=-]*[0-9])[A-Za-z0-9_+=-]{40,}", "[omitido:longo]", "g", False),
 TEXT_STEPS[10], TEXT_STEPS[11],   # M6b, M7
 ("S8: literal opaco: 24+ caracteres e um trecho CONTÍNUO de 16+ letras/dígitos (+ / =) com letra e dígito (UUID, nomes e versões ficam)",
  f"'(?={OPACO}{{24,}}'){OPACO}*(?=[A-Za-z0-9+/=]*[0-9])(?=[A-Za-z0-9+/=]*[A-Za-z])[A-Za-z0-9+/=]{{16,}}{OPACO}*'", "'[omitido:literal]'", "g", False),
 ("S5p1: par jsonb_build_object('nome', 'valor') com nome FORTE: qualquer valor",
  f"'({PNAME_STRONG})'[[:space:]]*,[[:space:]]*[Ee]?'[^']*'", r"'\\1', '[omitido]'", "g", True),
 ("S5p2: par com nome sensível e valor que NÃO é enum",
  f"'({PNAME_S})'[[:space:]]*,[[:space:]]*[Ee]?'(?!{ENUM}')[^']*'", r"'\\1', '[omitido]'", "g", True),
 ("S5p3: par com aspas dobradas dentro de literal (EXECUTE '... ''apikey'', ''valor'' ...')",
  f"''({PNAME_S})''[[:space:]]*,[[:space:]]*''[^']*''", r"''\\1'', ''[omitido]''", "g", True),
]
def chain_of(st, src):
    out="regexp_replace("*len(st)+"\n           coalesce("+src+", ''),\n"
    for c,pat,rep,fl,esc in st:
        assert ('\\' in rep)==esc and '\\' not in pat
        out+=f"           -- {c}\n           '{q(pat)}', {lit(rep,esc)}, '{fl}'),\n"
    return out.rstrip(",\n")
assert chain_of(TEXT_STEPS[:-1],"t.original")==R6_CHAIN   # os 14 passos da r6 ficam byte a byte
CHAIN_TEXT=chain_of(TEXT_STEPS,"t.original")
RES_TEXT=(R6_RESID[:-1]+f"\n            or m.mascarado ~* '{q(TEXT_R[-1])}')")
CHAIN_SQL=chain_of(SQL_STEPS,"t.original")
RS=[  # detector residual do modo SQL (padrões sensíveis a maiúsculas: operador ~)
 f"{NAME_STRONG}{DECL}{TAIL}{SEP_SQL}[[:space:]]*[(]*(?<={EVEN}){KEEPQ}[Ee]?['\"][A-Za-z0-9]",
 f"{NAME_S}{DECL}{TAIL}{SEP_SQL}[[:space:]]*[(]*(?<={EVEN}){KEEPQ}(?![Ee]?'{ENUM}'|\"{ENUM}\")[Ee]?['\"][A-Za-z0-9]",
 f"{NAME_S}{TAIL}{SEP_SQL}[[:space:]]*(?<={ODD}){KEEP2}['\"]{{0,2}}[A-Za-z0-9]",
 f"{NAME_S}{DECL}{TAIL}{SEP_SQL}[[:space:]]*(?<={EVEN})(?!{SQLEXPR}){KEEP2}[A-Za-z0-9]",
 f"'{PNAME_STRONG}'[[:space:]]*,[[:space:]]*[Ee]?'[^'[]",
 f"'{PNAME_S}'[[:space:]]*,[[:space:]]*[Ee]?'(?!{ENUM}')[^'[]",
 f"''{PNAME_S}''[[:space:]]*,[[:space:]]*''[^'[]",
]
RSI=[TEXT_R[0],TEXT_R[1],TEXT_R[2],TEXT_R[3],TEXT_R[4],   # iguais ao modo texto (operador ~*)
     f"{NAME}{TAIL}{SEP_ENC}{SP_ENC}({P}22|[\"'])?{KEEP}[A-Za-z0-9]",   # só a parte de separador codificado da regra de nome
     TEXT_R[6],TEXT_R[7],TEXT_R[8],TEXT_R[9]]
for r in RS+RSI: assert '\\' not in r
RES_SQL=("(m.mascarado ~ '"+q(RS[0])+"'\n"+"".join(f"            or m.mascarado ~ '{q(r)}'\n" for r in RS[1:])
         +"".join(f"            or m.mascarado ~* '{q(r)}'\n" for r in RSI)).rstrip("\n")+")"
ROLE="[A-Za-z0-9_-]+"
ACLE=f"({ROLE})?=[arwdDxtmXUCTcsA*]*/{ROLE}"
ACLG=f"^{ACLE}(, {ACLE})*$"
KEYS="('definicao', 'qual', 'with_check', 'indexdef', 'column_default')"
NL="' || chr(10) || chr(13) || '"
# comentário de linha (fora de literal) que (a) tem número ímpar de aspas simples, o que inverteria a leitura do
# resto do campo, ou (b) contém nome sensível seguido de separador (nome=valor dentro do comentário)
Z4=("(?<="+EVEN+")--(([^'\x00]*'[^'\x00]*')*[^'\x00]*'[^'\x00]*([\x00]|$)|[^\x00]*"
    +NAME+TAIL+SEP_ALL+")")
Z4_SQL="'"+q(Z4).replace("\x00",NL)+"'"
ENGINE=f"""-- ===== MOTOR DE PROTEÇÃO (idêntico nos 4 blocos) · revisão 7 =====
-- Percorre TODO texto do resultado (qualquer profundidade do JSON). Cada texto é lido em um de dois modos:
--   * modo texto: cadeia M1..M8 e detector residual da revisão 6, sem nenhuma mudança (rígido);
--   * modo SQL: só para campos de código SQL (definicao, qual, with_check, indexdef, column_default) cuja estrutura
--     de literais pode ser lida com segurança. Separa código de literal pela paridade das aspas simples: no código,
--     um valor sem aspas é identificador ou expressão do SQL (não pode ser segredo); dentro de literal, tudo é
--     tratado como no modo texto. Se o campo tiver comentário com aspas ou nome sensível, comentário de bloco,
--     $tag$ além do $function$ externo, barra invertida antes de aspas, aspas em número ímpar ou identificador
--     entre aspas duplas com apóstrofo, ele volta ao modo texto e o motivo é informado.
--   * modo ACL: o texto de ACL da Q4 (acl_explicita_texto) sai intacto só se seguir exatamente a gramática
--     papel=privilégios/concedente (papéis só com letras, dígitos, _ e -; privilégios só com as letras do
--     PostgreSQL). Qualquer outra coisa volta ao modo texto.
folhas as (
  select b.id, array[]::text[] as caminho, b.resultado as valor
  from b0 b
  union all
  select f.id, f.caminho || c.chave, c.valor
  from folhas f
  cross join lateral (
    select k.key as chave, k.value as valor
    from jsonb_each(case when jsonb_typeof(f.valor) = 'object' then f.valor else '{{}}'::jsonb end) k
    union all
    select (e.ord - 1)::text, e.val
    from jsonb_array_elements(case when jsonb_typeof(f.valor) = 'array' then f.valor else '[]'::jsonb end)
         with ordinality as e(val, ord)
  ) c
),
textos as (
  select f.id, f.caminho, f.valor #>> '{{}}' as original,
         f.caminho[cardinality(f.caminho)] in {KEYS} as campo_sql,
         f.caminho[cardinality(f.caminho)] = 'acl_explicita_texto'
           and (f.valor #>> '{{}}') ~ '{q(ACLG)}' as campo_acl
  from folhas f
  where jsonb_typeof(f.valor) = 'string'
),
classificados as (
  select t.id, t.caminho, t.original, t.campo_sql, t.campo_acl,
         case
           when not t.campo_sql then null
           when (length(t.original) - length(replace(t.original, '''', ''))) % 2 = 1
             then 'aspas simples em número ímpar'
           when position(chr(92) || '''' in t.original) > 0
             then 'barra invertida antes de aspas'
           when regexp_count(t.original, '[$][A-Za-z_0-9]*[$]') <> regexp_count(t.original, '[$]function[$]')
                or regexp_count(t.original, '[$]function[$]') not in (0, 2)
             then 'string com $tag$ além do $function$ externo'
           when t.original ~ '/[*]'
             then 'comentário de bloco'
           when t.original ~* ({Z4_SQL})
             then 'comentário de linha com aspas em número ímpar ou nome sensível com separador'
           when t.original ~ '(?<={q(EVEN)})"[^"]*'''
             then 'identificador entre aspas duplas com apóstrofo'
         end as motivo_modo_texto
  from textos t
),
mascarados as (
  select t.id, t.caminho, t.original, t.campo_sql, t.motivo_modo_texto,
         case when t.campo_sql and t.motivo_modo_texto is null then 'sql'
              when t.campo_acl then 'acl' else 'texto' end as modo,
         case when t.campo_acl then t.original
              when t.campo_sql and t.motivo_modo_texto is null
           then {CHAIN_SQL}
           else {CHAIN_TEXT}
         end as mascarado
  from classificados t
),
seguros as (
  select m.id, m.caminho, m.original, m.campo_sql, m.modo, m.motivo_modo_texto,
         case
           when m.modo = 'acl' then m.original
           when m.modo = 'sql' and {RES_SQL}
             then '[omitido: possível segredo não mascarado com segurança]'
           when m.modo = 'texto' and {RES_TEXT}
             then '[omitido: possível segredo não mascarado com segurança]'
           else m.mascarado
         end as texto_seguro
  from mascarados m
),
alteradas as (
  select s.id, s.caminho, s.texto_seguro,
         row_number() over (partition by s.id order by s.caminho) as n
  from seguros s
  where s.texto_seguro is distinct from s.original
),
reconstrucao as (
  select b.id, 0::bigint as n, b.resultado as doc
  from b0 b
  union all
  select r.id, r.n + 1, jsonb_set(r.doc, a.caminho, to_jsonb(a.texto_seguro))
  from reconstrucao r
  join alteradas a on a.id = r.id and a.n = r.n + 1
),
protegido as (
  select distinct on (r.id) r.id, r.doc
  from reconstrucao r
  order by r.id, r.n desc
),
contagem as (
  select s.id,
         count(*) filter (where s.texto_seguro is distinct from s.original) as textos_alterados_pela_mascara,
         count(*) filter (where s.texto_seguro like '[omitido: %') as textos_omitidos_inteiros,
         count(*) filter (where s.modo = 'sql') as campos_sql_lidos_por_contexto,
         count(*) filter (where s.campo_sql and s.modo = 'texto') as campos_sql_em_modo_texto,
         coalesce(jsonb_agg(jsonb_build_object(
             'caminho', array_to_string(s.caminho, '.'),
             'modo', s.modo,
             'motivo_do_modo_texto', s.motivo_modo_texto,
             'situacao', case when s.original like '[omitido: %' then 'omitido inteiro pela própria consulta'
                              when s.texto_seguro like '[omitido: %' then 'omitido inteiro'
                              when s.texto_seguro is distinct from s.original
                                then 'mascarado em ' || regexp_count(s.texto_seguro, '[[]omitido') || ' trecho(s)'
                              else 'intacto' end)
           order by s.caminho)
           filter (where s.texto_seguro is distinct from s.original or s.texto_seguro like '[omitido: %'
                    or (s.campo_sql and s.modo = 'texto')), '[]'::jsonb)
           as textos_nao_exibidos_integralmente
  from seguros s
  group by s.id
)
-- ===== FIM DO MOTOR ====="""
COMMON_HDR="""-- Proteção de segredos (revisão 7, igual nos 4 blocos):
--   * TODO texto do resultado passa pelo motor de proteção antes de sair do banco. Números, booleanos, datas e
--     nulos não são texto e saem como estão.
--   * Campos de texto livre (comandos de cron, retornos, configurações, nomes) usam o modo texto: a cadeia M1..M8
--     e o detector residual da revisão 6, sem mudança.
--   * Campos de código SQL (definicao, qual, with_check, indexdef, column_default) usam o modo SQL quando a
--     estrutura de literais pode ser lida com segurança; senão voltam ao modo texto, com o motivo informado.
--   * Se sobrar vestígio de segredo, o texto inteiro vira "[omitido: possível segredo não mascarado com
--     segurança]". As colunas textos_alterados_pela_mascara, textos_omitidos_inteiros,
--     campos_sql_lidos_por_contexto, campos_sql_em_modo_texto e textos_nao_exibidos_integralmente dizem
--     exatamente quais textos não saíram inteiros e por quê.
--   * As referências de grupo da substituição usam literais E'\\\\1' etc. (iguais em standard_conforming_strings
--     ON e OFF). Nenhum outro literal usa barra invertida.
"""
open('engine.sql','w').write(ENGINE)
open('common_hdr.txt','w').write(COMMON_HDR)
print(len(ENGINE))
