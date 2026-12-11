# Revisão 8: motor de proteção. Mantém os dois modos da revisão 7 (texto e SQL) e fecha os caminhos de vazamento
# apontados pela auditoria da revisão 7 (E05, E06, concatenação, expressões e fallback).
# Regra geral nova: valor depois de nome sensível é mascarado por padrão; as únicas exceções são contextos
# verificáveis e explícitos (literal vazio; resultado de jsonb_typeof; lista IN/ANY quando a palavra sensível não é
# um componente inteiro do "nome"; UUID canônico com ::uuid fora de contexto sensível).
exec(open('r6parts.py').read())   # q, steps (r6), R (r6), NAME, TAIL, SEP_RAW, KEEP, P, ...
import re
# ---------------------------------------------------------------- utilidades
BSL="\x01"   # uma barra invertida LITERAL no regex (vira chr(92) || chr(92) no SQL)
BREF="\x02"  # barra invertida de referência de grupo (vira chr(92) no SQL)
NLC="\x00"   # classe de quebra de linha (vira chr(10) || chr(13) no SQL), herdado da revisão 7
def sqlpat(p):
    assert '\\' not in p
    r=("'"+q(p).replace(BSL,"' || repeat(chr(92), 2) || '").replace(BREF,"' || chr(92) || '")
            .replace(NLC,"' || chr(10) || chr(13) || '")+"'")
    return r if ' || ' not in r.replace(q(p),'') and (BSL not in p and BREF not in p and NLC not in p) else '('+r+')'  # ~ e || têm a mesma precedência
def nc(p):
    """troca grupos de captura por (?: ) fora de expressões entre colchetes"""
    o=[];i=0;n=len(p);br=False
    while i<n:
        c=p[i]
        if br:
            if c=='[' and i+1<n and p[i+1] in ':.=':
                j=p.index(p[i+1]+']',i+2); o.append(p[i:j+2]); i=j+2; continue
            o.append(c)
            if c==']' and not first: br=False
            first=False; i+=1; continue
        if c=='[':
            br=True; o.append(c); i+=1
            if i<n and p[i]=='^': o.append('^'); i+=1
            first=True
            if i<n and p[i]==']': o.append(']'); i+=1; first=False
            continue
        if c=='(' and not (i+1<n and p[i+1]=='?'):
            o.append('(?:'); i+=1; continue
        o.append(c); i+=1
    return ''.join(o)
def ngroups(p): return len(re.findall(r'\(', p))-len(re.findall(r'\(\?', p))-p.count('[(]')-p.count('[]()[,]')
def ci(w):
    return ''.join(f'[{c.upper()}{c.lower()}]' if c.isalpha() else ('[.]' if c=='.' else c) for c in w)
def cis(*ws): return '(?:'+'|'.join(ci(w) for w in sorted(ws,key=len,reverse=True))+')'
S="[[:space:]]"
# ---------------------------------------------------------------- peças da revisão 7 (iguais)
EVEN="^[^']*(?:'[^']*'[^']*)*"
ODD ="^[^']*'(?:[^']*'[^']*')*[^']*"
KWS=['auth','token','secret','key','pass','pwd','signature','cookie','session','credential']
KW_CI='(?:'+'|'.join(ci(k) for k in KWS)+')'
NAMEC_CS=f"(?:[A-Za-z0-9_-]|{nc(P)}(?:5[Ff]|2[Dd]|2[Ee]))"
NAME_S=f"{NAMEC_CS}*{KW_CI}{NAMEC_CS}*"
STRONGW=['apikey','key','token','secret','password','passwd','pass','pwd','cookie','signature','credential','credentials','jwt','auth']
STRONG_LAST=cis(*STRONGW)
STRONG_WHOLE='(?:(?:'+ci('x-')+'|'+ci('proxy-')+')?'+ci('authorization')+')'
SEPC=f"(?:[_.-]|{nc(P)}(?:5[Ff]|2[Dd]|2[Ee]))"
NAME_STRONG=f"(?:(?:{NAMEC_CS}*{SEPC})?{STRONG_LAST}|{STRONG_WHOLE})"
BB=cis('bearer','basic')
KEEPQ=f"(?![Ee]?['\"]{BB}{S}+[[]omitido)"
KEEP2=f"(?!['\"]{{0,2}}{BB}{S}+[[]omitido)"
W_LOW="[a-z_][a-z0-9_]*"
W_KW="(?:NULL|TRUE|FALSE|CASE|ANY|ALL|SOME|NOT|EXISTS|ARRAY|ROW|NEW|OLD|DEFAULT|COALESCE|NULLIF|GREATEST|LEAST|CURRENT_DATE|CURRENT_TIMESTAMP|CURRENT_USER|SESSION_USER|LOCALTIMESTAMP)"
W_UPFN=f"[A-Z][A-Z_]*(?={S}*[(.])"
SQLEXPR=(f"(?:(?:{W_LOW}|{W_KW}|{W_UPFN})(?:[.][A-Za-z_][A-Za-z0-9_]*)*(?![A-Za-z0-9_$])"
         "|-?[0-9]{1,5}(?:[.][0-9]+)?(?![A-Za-z0-9_.])|[$][0-9]+(?![0-9])|[(]|['\"]|[Ee]'|[[])")
OPACO="[A-Za-z0-9_+/=.-]"
SEP_SQL="(?::=|=>|=(?!>)|:(?![:=])|"+ci('default')+f"(?={S}))"
TAILR7=nc(TAIL)
DECL=(f"(?:{S}+(?:"+ci('constant')+f"{S}+)?[A-Za-z_][A-Za-z0-9_.]*"
      f"(?:{S}+(?:"+ci('varying')+"|"+ci('precision')+f"))?(?:[(][0-9, ]*[)])?(?:[[][]])?"
      f"(?:{S}+"+ci('not')+f"{S}+"+ci('null')+")?)?")
DECL_T=f"(?:{S}+(?:constant{S}+)?[a-z_][a-z0-9_.]*(?:{S}+(?:varying|precision))?(?:[(][0-9, ]*[)])?(?:[[][]])?(?:{S}+not{S}+null)?)"
# ---------------------------------------------------------------- peças novas da revisão 8
IDENT="[A-Za-z_][A-Za-z0-9_$]*"
TIDENT=f"(?:{IDENT}|\"[A-Za-z_][A-Za-z0-9_ ]*\")"   # revisão 9: tipo entre aspas duplas (::"text")
TYPE=f"{TIDENT}(?:[.]{TIDENT})*(?:{S}+(?:{cis('varying','precision')}))?(?:[(][0-9, ]*[)])?(?:[[][]])*"
CAST=f"::{TYPE}"
ASCAST=f"{S}+{ci('as')}{S}+{TYPE}{S}*[)]"   # revisão 9: CAST('nome' AS tipo)
KWSTOP=cis('and','or','not','then','else','when','end','is','in','from','where','select','into','as','loop',
           'case','return','returning','like','ilike','between','using','on','by','order','group','having',
           'limit','values','set','perform','execute','raise','if','elsif','begin','declare','to')
IDENTP=f"(?<![[])(?!{KWSTOP}(?![A-Za-z0-9_$])){IDENT}(?:[.]{IDENT})*(?={S}*(?:[]()[,]|[|][|]|::)|{S}+')"
NUMBER="-?[0-9]+(?:[.][0-9]+)?(?![A-Za-z_])"
TOK  =f"(?:[(]|[[](?!omitido)|[)]|[]]|,|[|][|]|{CAST}|{IDENTP}|[$][0-9]+|{NUMBER})"
TOKNC=f"(?:[(]|[[](?!omitido)|[)]|[]]|[|][|]|{CAST}|{IDENTP}|[$][0-9]+|{NUMBER})"
PREFIX=f"(?:{TOK}{S}*)*"
PREFIX_NC=f"(?:{TOKNC}{S}*)*"
PREFIX_PAIR=f"(?:{TOKNC}{S}*)*(?:{IDENTP}{S}*[(]{S}*(?:{TOK}{S}*)*)?"
LITP="(?:[Uu]&|[EeBbXxNn])?"
LIT=f"(?!{LITP}'[[]omitido){LITP}'(?:[^']|'')*'"
LIT_OPEN=f"{LITP}'[^'[]"            # literal ainda não mascarado (o mascarado começa com [)
EMPTYOK=f"''(?!{S}*(?:[|][|]|'))"
SEP8=(f"(?::=|=>|=(?![>~])|:(?![:=])|<>|!=|!?~~?[*]?|{ci('default')}(?={S})|{ci('to')}(?={S})|{ci('when')}(?={S})"
      f"|(?:{ci('not')}{S}+)?{cis('ilike','like','in')}(?={S}|[(])|{ci('similar')}{S}+{ci('to')}(?={S})"
      f"|{ci('is')}{S}+(?:{ci('not')}{S}+)?{ci('distinct')}{S}+{ci('from')}(?={S}))")
TAIL8=f"(?:[\"']|{CAST}|[)]|,{S}*{cis('true','false')}|{S})*"
JT=f"{ci('json')}(?:{ci('b')})?_{ci('typeof')}[(][^()]*"
JTYPES="(?:object|array|string|number|boolean|null)"
REVOP=f"(?:=|<>|!=|{ci('into')}(?:{S}+{ci('strict')})?(?={S})|{ci('as')}(?={S}))"
KWX=f"(?:{KW_CI}|{BB})"
CRY=cis('create_secret','update_secret','pgp_sym_encrypt','pgp_sym_encrypt_bytea','pgp_sym_decrypt','pgp_sym_decrypt_bytea',
        'pgp_pub_encrypt','pgp_pub_encrypt_bytea','pgp_pub_decrypt','pgp_pub_decrypt_bytea','hmac','crypt','encrypt',
        'encrypt_iv','decrypt','decrypt_iv','sign','verify')
CRYF=f"(?<![A-Za-z0-9_])(?:{cis('vault','extensions','pgcrypto','public')}[.])?{CRY}(?![A-Za-z0-9_]){S}*[(]{S}*"
FMT=f"(?:{ci('format')}{S}*[(]|{ci('raise')}{S}+(?:[A-Za-z]+{S}+)?){S}*{LITP}'(?:[^']|'')*{KWX}(?:[^']|'')*'{S}*,{S}*"
ENDNAME=f"(?:{NAME_S}\"?{S}*[=:]{S}*\"?|{cis('password','bearer','basic')}{S}+)'"
PWD=f"(?<![A-Za-z0-9_]){ci('password')}{S}+"
WHOLEW=['auth','token','tokens','secret','secrets','key','keys','apikey','apikeys','pass','password','passwords','passwd',
        'pwd','signature','signatures','cookie','cookies','session','sessions','credential','credentials','jwt']
PN="[A-Za-z0-9_.,/-]"; PSEP="[_.,/{-]"
PNAMEX=f"[{{]?{PN}*{KW_CI}{PN}*[}}]?"
PNAME_STRONG=f"(?:[{{]?(?:{PN}*{PSEP})?{STRONG_LAST}[}}]?|{STRONG_WHOLE})"
# revisão 9: componente inteiro também pela fronteira camelCase (minúscula/dígito→Maiúscula; SIGLA→Maiúscula+minúscula)
CBEG=f"(?:{PSEP}|(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z]))"
CEND=f"(?:{PSEP}|(?<=[a-z])(?=[A-Z])|(?=[A-Z][a-z])|(?=[0-9]))"
# revisão 9 (V12): nome sem separador nem fronteira (CLIENTSECRET, clientsecret) que TERMINA em palavra forte longa;
# key/pass/auth/session/cookie ficam fora porque terminam palavras comuns (monkey, bypass, oauth...).
SUFW=['secret','secrets','password','passwords','passwd','token','tokens','apikey','apikeys','credential','credentials']
PNAME_WHOLE=f"(?:[{{]?(?:{PN}*{CBEG})?{cis(*WHOLEW)}(?:{CEND}{PN}*)?[}}]?|[{{]?{PN}*{cis(*SUFW)}[}}]?)"
LITC=f"'(?:[^']|'')*'(?:{CAST})?"
INCTX=(f"(?:(?:^|[^A-Za-z0-9_]){ci('in')}{S}*[(]{S}*(?:(?:{LITC}|[(]{S}*{LITC}(?:{S}*,{S}*{LITC})*{S}*[)]){S}*,{S}*)*"
       f"(?:[(]{S}*(?:{LITC}{S}*,{S}*)*)?|{cis('any','all')}{S}*[(]{S}*{ci('array')}{S}*[[]{S}*(?:{LITC}{S}*,{S}*)*)")
CSET=f"(?<!{ci('current_setting')}{S}*[(]{S}*)"   # 1º argumento de current_setting é nome de configuração
LITV=f"(?:{CSET}{LIT}|\"[^\"]*\")"                  # valor: literal SQL, ou "..." de JSON escrito no código
LITV_OPEN=f"(?:{CSET}{LIT_OPEN}|\"[^\"[])"
# ---------------------------------------------------------------- revisão 9: grupos AND/OR (IN de linha reescrito)
# O PostgreSQL grava (k, v) IN (('nome', 'valor')) em políticas/CHECK/índices como ((k = 'nome'::text) AND (v = 'valor'::text))
# e NOT IN como ((k <> 'nome') OR (v <> 'valor')). Regra: literal no MESMO grupo (conjuntos ligados por AND/OR no mesmo
# nível de parênteses) de uma comparação com um literal que é nome sensível inteiro (PNAME_WHOLE) é mascarado.
LITQ="'(?:[^']|'')*'"
GB1=f"[(](?:[^()']|{LITQ})*[)]"
GB2=f"[(](?:[^()']|{LITQ}|{GB1})*[)]"
GB3=f"[(](?:[^()']|{LITQ}|{GB2})*[)]"                       # um conjunto (até 3 níveis de parênteses)
GCONN=f"{S}+(?:{ci('and')}|{ci('or')}){S}+"
GCMP=f"(?:=|<>|!=|{ci('distinct')}{S}+{ci('from')})"
def gname(ev):   # conjunto que compara algo com 'nome sensível'; fecha exatamente o próprio parêntese
    return (f"(?:[(](?:[^()']|{GB1})*{GCMP}{S}*(?:[(]{ev}'{PNAME_WHOLE}'(?:{CAST})*[)]|{ev}'{PNAME_WHOLE}')(?:{CAST})*[)]"
            f"|[(]{ci('not')}{S}*[(](?:[^()']|{GB1})*{GCMP}{S}*{ev}'{PNAME_WHOLE}'(?:{CAST})*[)][)])")
GTGT=f"[(](?:[^()']|{LITQ}|{GB2})*(?:[(](?:[^()']|{LITQ}|{GB1})*)*"   # início do conjunto-alvo (pode descer em parênteses)
def gfwd(ev): return f"({gname(ev)}(?:{GCONN}{GB3})*{GCONN}{GTGT})"
def gfwd2(ev): return f"({GCMP}{S}*{ev}'{PNAME_WHOLE}'(?:{CAST})*{GCONN}[^()';]*)"      # sem parênteses (código escrito à mão)
GBWD=(f"(?=(?:{CAST})*(?:[)](?:{CAST})+)?[)](?:{GCONN}{GB3})*{GCONN}[(](?:[^()']|{GB1})*{GCMP}{S}*[(]*'{PNAME_WHOLE}')")
GBWD2=f"(?=(?:{CAST})*{GCONN}[^()';]*{GCMP}{S}*'{PNAME_WHOLE}')"
CASEX=f"{ci('case')}(?![A-Za-z0-9_$])(?=[^;]*')(?:[^;']|'(?:[^']|'')*')*{ci('end')}(?![A-Za-z0-9_$])"
CASET=f"case(?![A-Za-z0-9_$])(?=[^;]*')(?:[^;']|'[^']*')*end(?![A-Za-z0-9_$])"
KMAX=24
COLI=f"{S}*\"?[A-Za-z_][A-Za-z0-9_$]*\"?{S}*"
VALI=f"{S}*(?:[^,()']|'(?:[^']|'')*'|[(](?:[^()']|'(?:[^']|'')*'|[(][^()]*[)])*[)])+"
def insal(sens, ins, into, values, ev):   # INSERT posicional: literal na MESMA posição da coluna sensível (até KMAX)
    alts=[f"{ins}{S}+{into}{S}+[^;(]*[(](?:{COLI},){{{k}}}{S}*\"?{sens}\"?{S}*(?:,[^)]*)?[)]{S}*{values}{S}*[(](?:{VALI},){{{k}}}{S}*" for k in range(KMAX)]
    return f"(?<={'|'.join(alts)}){ev}"
INS=f"{ci('insert')}{S}+{ci('into')}{S}+[^;(]*[(][^()]*{NAME_S}[^()]*[)]{S}*{ci('values')}{S}*[(]{S}*{PREFIX}"
INST=f"insert{S}+into{S}+[^;(]*[(][^()]*{nc(NAME)}[^()]*[)]{S}*values{S}*[(]{S}*{PREFIX}"
TOKC="[A-Za-z0-9_+/=.:~-]"
S8U=(f"(?<!{TOKC})(?!{TOKC}*://)(?![0-9A-Fa-f]{{8}}-[0-9A-Fa-f]{{4}}-[0-9A-Fa-f]{{4}}-[0-9A-Fa-f]{{4}}-[0-9A-Fa-f]{{12}}(?!{TOKC}))"
     f"(?={TOKC}{{16,}}(?!{TOKC}))(?=(?:{TOKC}*[A-Za-z][_+/=.:~-]*[0-9]){{4}}){TOKC}+")
MQ="'[[]omitido[^]']*[]]'"
MU="(?<!')[[]omitido[^]']*[]]"
UUIDX="(?!'[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}'::uuid)"
OPX="[A-Za-z0-9_+/=.:~|, -]"      # literal segmentado (modo SQL: separadores amplos, com paridade conferida)
OPY="[A-Za-z0-9_+/=.:~|-]"        # sem espaço e vírgula
NOURL="(?![^']*://)"
def s8(op, ev):  # família S8 (literais opacos/segmentados); ev = lookbehind de paridade (modo SQL) ou ''
    return [
 ("S8b: literal segmentado (16+, só letras/dígitos/separadores) com 4+ passagens letra→dígito, mesmo atravessando separadores",
  f"{ev}{UUIDX}'{NOURL}(?={op}{{16,}}')(?=(?:[^']*[A-Za-z][^A-Za-z0-9']*[0-9]){{4}}){op}*'", "'[omitido:literal]'", "g", False),
 ("S8c: literal 24+ com dígito E maiúscula (não é identificador nem versão em minúsculas)",
  f"{ev}{UUIDX}'{NOURL}(?=[A-Za-z0-9_+/=.:~|-]{{24,}}')(?=[^']*[0-9])(?=[^']*[A-Z])[A-Za-z0-9_+/=.:~|-]*'", "'[omitido:literal]'", "g", False),
 ("S8d: literal 16+ com 4+ passagens minúscula→maiúscula (aBcDeF...), mesmo sem dígito",
  f"{ev}'{NOURL}(?={op}{{16,}}')(?=(?:[^']*[a-z][A-Z]){{4}}){op}*'", "'[omitido:literal]'", "g", False),
 ("S8e: literal 20+ com sequência de 10+ dígitos e alguma letra",
  f"{ev}{UUIDX}'{NOURL}(?=[A-Za-z0-9_+/=.:~|-]{{20,}}')(?=[^']*[0-9]{{10}})(?=[^']*[A-Za-z])[A-Za-z0-9_+/=.:~|-]*'", "'[omitido:literal]'", "g", False),
 ("S8f: literal curto de alta diversidade (10+, minúscula, maiúscula e 3+ passagens letra→dígito)",
  f"{ev}{UUIDX}'{NOURL}(?=[A-Za-z0-9_+/=.:~|-]{{10,}}')(?=[^']*[a-z])(?=[^']*[A-Z])(?=(?:[^']*[A-Za-z][0-9]){{3}})[A-Za-z0-9_+/=.:~|-]*'", "'[omitido:literal]'", "g", False),
    ]
def grp(ev, lit, n=6):   # revisão 9: grupos AND/OR e chave JSON (ver GB*/G* acima)
    out=[("S5g1 (revisão 9): literal ANTES, no mesmo grupo, de comparação com nome sensível: (v = 'x') AND (k = 'apiKey')",
          f"{ev}{CSET}(?!{EMPTYOK}){lit}{GBWD}", "'[omitido]'", "g", False),
         ("S5g2 (revisão 9): o mesmo sem parênteses: v = 'x' and k = 'apiKey'",
          f"{ev}{CSET}(?!{EMPTYOK}){lit}{GBWD2}", "'[omitido]'", "g", False)]
    for k in range(n):
        out.append((f"S5g3.{k+1} (revisão 9): literal DEPOIS, no mesmo grupo, de comparação com nome sensível: (k = 'apiKey') AND (v = 'x')",
          f"{gfwd(ev)}{ev}{CSET}(?!{EMPTYOK}){lit}", r"\\1'[omitido]'", "g", True))
        out.append((f"S5g4.{k+1} (revisão 9): o mesmo sem parênteses: k = 'apiKey' and v = 'x'",
          f"{gfwd2(ev)}{ev}{CSET}(?!{EMPTYOK}){lit}", r"\\1'[omitido]'", "g", True))
    return out
def pk(ev, lit, n=8, adj=True):  # propagação por concatenação, vírgula de argumentos e literais adjacentes
    out=[]
    o1=f"(?:[|][|]{S}*{PREFIX_NC})?" if adj else f"(?:[|][|]{S}*{PREFIX_NC}|[ \t]*[{NLC}]{S}*)"
    o2=f"(?:(?:,|[|][|]){S}*{PREFIX})?" if adj else f"(?:(?:,|[|][|]){S}*{PREFIX}|[ \t]*[{NLC}]{S}*)"
    for k in range(n):
        out.append((f"PK1.{k+1}: literal depois de máscara entre aspas, por || ou adjacência",
          f"({MQ}(?:{CAST}|[])])*{S}*{o1}){ev}(?!{EMPTYOK}){lit}", r"\\1'[omitido]'", "g", True))
        out.append((f"PK2.{k+1}: literal depois de máscara sem aspas, por ||, vírgula de argumentos ou adjacência",
          f"({MU}(?:{CAST}|[])])*{S}*{o2}){ev}(?!{EMPTYOK}){lit}", r"\\1[omitido]", "g", True))
    return out
EV=f"(?<={EVEN})"; OD=f"(?<={ODD})"
# ---------------------------------------------------------------- modo texto
LITT=f"(?!{LITP}'[[]omitido){LITP}'[^']*'"
TE=(f"(^|[^A-Za-z0-9_])({nc(NAME)}{TAILR7}{nc(SEP_RAW)}{S}*)[Ee]'(?:[^'{BSL}]|{BSL}.|'')*'")
TD_PRE=f"(^|[^A-Za-z0-9_])({nc(NAME)}{TAILR7}{nc(SEP_RAW)}{S}*)"
TD=TD_PRE+f"[$]([A-Za-z_0-9]*)[$].*[$]{BREF}3[$]"
TEXT_STEPS=steps[:7]+[
 ("TE (revisão 8): nome sensível + separador + E'...' com barra invertida (o valor inteiro, inclusive escapes)", TE, r"\\1\\2[omitido]", "gi", True),
 ("TD (revisão 8): nome sensível + separador + $tag$...$tag$ (o valor inteiro, com espaços e cifrões)", TD, r"\\1\\2[omitido]", "gi", True),
 ("TK (revisão 8): nome sensível + separador + CASE ... END com literal: a expressão inteira",
  f"(^|[^A-Za-z0-9_])({nc(NAME)}{TAIL8}{SEP8}{S}*[(]*)({CASET})", r"\\1\\2[omitido]", "gi", True),
 ("TC (revisão 8): nome sensível + separador ou comparação + expressão (função, ||, cast, U&, tipo) + literal",
  f"(^|[^A-Za-z0-9_])({nc(NAME)}{TAIL8}{SEP8}{S}*{PREFIX}){CSET}{LITT}(?![A-Za-z0-9$])", r"\\1\\2[omitido]", "gi", True),
]+steps[7:]+[
 ("M5d (revisão 7): declaração PL/pgSQL 'nome tipo := literal' (o tipo separa o nome do separador)",
  f"(^|[^A-Za-z0-9_])({nc(NAME)}{DECL_T}{S}*(?::=|=|default{S}){S}*)(?:[Ee]?'[^']*'|\"[^\"]*\")", r"\\1\\2[omitido]", "gi", True),
 ("TI (revisão 8): INSERT com coluna sensível: o literal na mesma posição em VALUES (até 24 colunas antes)",
  insal(nc(NAME),'insert','into','values','')+LITT, "'[omitido]'", "gi", False),
 ("TR (revisão 8): literal + (= <> INTO AS) + nome sensível (forma invertida)",
  f"{LITT}((?:{CAST})?{S}*{REVOP}{S}*[(]*\"?{nc(NAME)}\"?(?![A-Za-z0-9_(.]))", r"[omitido]\\1", "gi", True),
 ("TF (revisão 8): format()/RAISE com texto de formato sensível: argumento literal",
  f"({FMT}{PREFIX}){LITT}", r"\\1[omitido]", "g", True),
 ("TX (revisão 8): argumentos literais de funções de chave/segredo (vault, pgcrypto, sign)",
  f"({CRYF}{PREFIX}){LITT}", r"\\1[omitido]", "g", True),
 ("TL (revisão 8): literal que termina em 'nome=' / 'password ' / 'Bearer ' concatenado com literal",
  f"('[^']*{ENDNAME}{S}*[|][|]{S}*{PREFIX}){LITT}", r"\\1[omitido]", "g", True),
 ("TW (revisão 8): PASSWORD 'literal'", f"({PWD}){LITT}", r"\\1[omitido]", "g", True),
 ("TP (revisão 9): par ('nome', valor) com nome sensível e cast depois do nome (::tipo, ::\"tipo\", CAST(... AS tipo))",
  f"'({nc(NAME_S)})'((?:{CAST}|{ASCAST}){S}*,{S}*{PREFIX_PAIR}){LITT}", r"'\\1'\\2'[omitido]'", "g", True),
]+grp("",LITT)+s8("[A-Za-z0-9_+/=.:~-]","")+[
 ("TU (revisão 8): token sem aspas, 16+ caracteres, 4+ passagens letra→dígito (exceto UUID canônico e URL)",
  S8U, "[omitido:longo]", "g", False)]+pk("",LITT,adj=False)
RES_TEXT_EXTRA=[
 f"{gfwd('')}{CSET}(?!{EMPTYOK}){LIT_OPEN}", f"{gfwd2('')}{CSET}(?!{EMPTYOK}){LIT_OPEN}",
 f"{CSET}(?!{EMPTYOK}){LIT_OPEN}[^']*'{GBWD}", f"{CSET}(?!{EMPTYOK}){LIT_OPEN}[^']*'{GBWD2}",   # revisão 9 (grupos)
 f"'{nc(NAME_S)}'(?:{CAST}|{ASCAST}){S}*,{S}*{PREFIX_PAIR}{LIT_OPEN}",   # revisão 9 (TP)
 f"{TD_PRE}[$][A-Za-z_0-9]*[$][^$[]",
 f"{nc(NAME)}{TAIL8}{SEP8}{S}*{PREFIX}{LIT_OPEN}",
 f"{LIT_OPEN}[^']*'(?:{CAST})?{S}*{REVOP}{S}*[(]*\"?{nc(NAME)}\"?(?![A-Za-z0-9_(.])",
 f"{FMT}{PREFIX}{LIT_OPEN}", f"{CRYF}{PREFIX}{LIT_OPEN}", f"'[^']*{ENDNAME}{S}*[|][|]{S}*{PREFIX}{LIT_OPEN}", f"{PWD}{LIT_OPEN}",
 f"{MQ}(?:{CAST}|[])])*{S}*(?:[|][|]{S}*{PREFIX_NC}|[ \t]*[{NLC}]{S}*){LIT_OPEN}",
 f"{MU}(?:{CAST}|[])])*{S}*(?:(?:,|[|][|]){S}*{PREFIX}|[ \t]*[{NLC}]{S}*){LIT_OPEN}",
 f"{MU}[A-Za-z0-9$]",
 f"{nc(NAME)}{TAIL8}{SEP8}{S}*[(]*case(?![A-Za-z0-9_$])[^;]*{LIT_OPEN}",
]
RES_TEXT_R7_LAST=f"{NAME}{DECL_T}[[:space:]]*(:=|=|default[[:space:]])[[:space:]]*[Ee]?['\"][A-Za-z0-9]"
# ---------------------------------------------------------------- modo SQL
def ts(pfx):
    r=[x for x in steps if x[0].startswith(pfx)]; assert len(r)==1, pfx; return r[0]
SQL_STEPS=steps[:7]+[   # M1..M4 iguais ao modo texto
 ("S5t: jsonb_typeof(...nome sensível...) comparado a valor FORA do conjunto fixo de tipos",
  f"({JT}{NAME_S}[^()]*[)]{S}*(?:=|<>|!=){S}*){EV}(?!'{JTYPES}'(?!')){LIT}", r"\\1[omitido]", "g", True),
 ("S5v: código, nome sensível (forte ou não) + separador/comparação + expressão (parênteses, cast, função, ||) + literal: sempre mascarado; exceções só literal vazio e jsonb_typeof",
  f"(^|[^A-Za-z0-9_])(?<!{JT})({NAME_S}{DECL}{TAIL8}{SEP8}{S}*{PREFIX}){EV}{KEEPQ}(?!{EMPTYOK}){LITV}", r"\\1\\2[omitido]", "g", True),
 ("S5k: nome sensível + separador + CASE ... END com literal: a expressão inteira",
  f"(^|[^A-Za-z0-9_])({NAME_S}{DECL}{TAIL8}{SEP8}{S}*[(]*){EV}({CASEX})", r"\\1\\2[omitido]", "g", True),
 ("S5i: INSERT com coluna sensível: o literal na mesma posição em VALUES (até 24 colunas antes)",
  insal(NAME_S,ci('insert'),ci('into'),ci('values'),EV)+LIT, "'[omitido]'", "g", False),
 ("S5r: forma invertida: literal + (= <> INTO [STRICT] AS) + nome sensível",
  f"{EV}{LIT}((?:{CAST})?{S}*{REVOP}{S}*[(]*\"?{NAME_S}\"?(?![A-Za-z0-9_(.]))", r"[omitido]\\1", "g", True),
 ("S5f: format()/RAISE cujo texto de formato tem palavra sensível ou Bearer/Basic: argumento literal",
  f"({FMT}{PREFIX}){EV}{LIT}", r"\\1[omitido]", "g", True),
 ("S5x: argumentos literais de funções de chave/segredo (vault.create_secret/update_secret, pgcrypto, sign/verify)",
  f"({CRYF}{PREFIX}){EV}{LIT}", r"\\1[omitido]", "g", True),
 ("S5e: literal que termina em 'nome=' / 'password ' / 'Bearer ' concatenado com outro literal",
  f"({EV}'(?:[^']|'')*{ENDNAME}{S}*[|][|]{S}*{PREFIX}){EV}{LIT}", r"\\1[omitido]", "g", True),
 ("S5w: PASSWORD 'literal' (ALTER/CREATE ROLE)", f"({PWD}){EV}{LIT}", r"\\1[omitido]", "g", True),
 ("S5c: DENTRO de literal (conninfo, URL, JSON), nome sensível + separador: qualquer valor",
  f"(^|[^A-Za-z0-9_])({NAME_S}{TAILR7}{SEP_SQL}{S}*){OD}{KEEP2}(\"[^\"]*\"|[^[:space:],&;}}\"')]+)", r"\\1\\2[omitido]", "g", True),
 ("S5c2: dentro de literal de array/lista '{nome, valor}': o valor depois do nome sensível",
  f"([{{,]{S}*\"?{NAME_S}\"?{S}*,{S}*){OD}\"?[^,}}\"'[:space:]]+", r"\\1[omitido]", "g", True),
 ("S5d: código, nome sensível + valor sem aspas que NÃO é expressão SQL",
  f"(^|[^A-Za-z0-9_])({NAME_S}{DECL}{TAILR7}{SEP_SQL}{S}*){EV}(?!{SQLEXPR}){KEEP2}([^[:space:],&;}}\"')(]+)", r"\\1\\2[omitido]", "g", True),
 ts('M5e:'),   # M5e: separador codificado (igual ao modo texto)
 ("S6a: sequência opaca longa (40+ base64url com dígito), exceto identificador minúsculo em trechos curtos",
  "(?![_-]*[a-z0-9]{1,12}(?:[_-]{1,2}[a-z0-9]{1,12})+(?:[^A-Za-z0-9_+=-]|$))(?=[A-Za-z0-9_+=-]*[0-9])[A-Za-z0-9_+=-]{40,}", "[omitido:longo]", "g", False),
 ts('M6b:'), ts('M7:'),   # M6b, M7
 ("S8: literal opaco: 24+ caracteres e um trecho CONTÍNUO de 16+ letras/dígitos com letra e dígito",
  f"'(?={OPACO}{{24,}}'){OPACO}*(?=[A-Za-z0-9+/=]*[0-9])(?=[A-Za-z0-9+/=]*[A-Za-z])[A-Za-z0-9+/=]{{16,}}{OPACO}*'", "'[omitido:literal]'", "g", False),
]+s8(OPX,EV)+[
 ("S8u: token sem aspas, 16+ caracteres, 4+ passagens letra→dígito (exceto UUID canônico e URL)", S8U, "[omitido:longo]", "g", False),
 ("S5p1: par ('nome', valor) com nome FORTE (inclui caminho '{a,api_key}' e 'app.api_key'): qualquer valor, inclusive expressão",
  f"{EV}'({PNAME_STRONG})'((?:{CAST}|{ASCAST})?{S}*,{S}*{PREFIX_PAIR}){EV}{LIT}", r"'\\1'\\2'[omitido]'", "g", True),
 ("S5p2a: par com nome sensível fora de lista IN/ANY: valor mascarado (exceto literal vazio)",
  f"{EV}(?<!{INCTX})'({PNAMEX})'((?:{CAST}|{ASCAST})?{S}*,{S}*{PREFIX_PAIR}){EV}(?!{EMPTYOK}){LIT}", r"'\\1'\\2'[omitido]'", "g", True),
 ("S5p2b: par DENTRO de lista IN/ANY: só fica visível se a palavra sensível não for um componente inteiro do nome ('authenticated', 'awaiting_authorization' ficam; 'auth_hint' não)",
  f"{EV}(?<={INCTX})'({PNAME_WHOLE})'((?:{CAST}|{ASCAST})?{S}*,{S}*{PREFIX_PAIR}){EV}(?!{EMPTYOK}){LIT}", r"'\\1'\\2'[omitido]'", "g", True),
 ("S5p2c (revisão 9): par invertido numa linha de IN: (('valor', 'nomeSensível')) com nome sensível inteiro",
  f"{EV}(?<={INCTX})(?<=[(]{S}*)(?!{EMPTYOK}){LIT}(?=(?:{CAST})?{S}*,{S}*'{PNAME_WHOLE}'(?:{CAST})?{S}*[)])", "'[omitido]'", "g", False),
 ("S5p3: par com aspas dobradas dentro de literal (EXECUTE '... ''apikey'', ''valor'' ...')",
  f"''({nc(PNAMEX)})''{S}*,{S}*''[^']*''", r"''\\1'', ''[omitido]''", "g", True),
]+grp(EV,LIT)+pk(EV,LIT)
RS=[  # detector residual do modo SQL (operador ~, sensível a maiúsculas)
 f"{EV}(?<={INCTX})(?<=[(]{S}*)(?!{EMPTYOK}){LIT_OPEN}[^']*'(?=(?:{CAST})?{S}*,{S}*'{PNAME_WHOLE}'(?:{CAST})?{S}*[)])",   # revisão 9 (S5p2c)
 f"{gfwd(EV)}{EV}{CSET}(?!{EMPTYOK}){LIT_OPEN}", f"{gfwd2(EV)}{EV}{CSET}(?!{EMPTYOK}){LIT_OPEN}",
 f"{EV}{CSET}(?!{EMPTYOK}){LIT_OPEN}[^']*'{GBWD}", f"{EV}{CSET}(?!{EMPTYOK}){LIT_OPEN}[^']*'{GBWD2}",   # revisão 9 (grupos)
 f"(?<!{JT}){NAME_S}{DECL}{TAIL8}{SEP8}{S}*{PREFIX}{EV}{KEEPQ}(?!{EMPTYOK}){LITV_OPEN}",
 f"{NAME_S}{DECL}{TAIL8}{SEP8}{S}*[(]*{ci('case')}(?![A-Za-z0-9_$])[^;]*{EV}{LIT_OPEN}",
 f"{JT}{NAME_S}[^()]*[)]{S}*(?:=|<>|!=){S}*{EV}(?!'{JTYPES}'(?!')){LIT_OPEN}",
 f"{EV}{LIT_OPEN}(?:[^']|'')*'(?:{CAST})?{S}*{REVOP}{S}*[(]*\"?{NAME_S}\"?(?![A-Za-z0-9_(.])",
 f"{FMT}{PREFIX}{EV}{LIT_OPEN}", f"{CRYF}{PREFIX}{EV}{LIT_OPEN}",
 f"{EV}'(?:[^']|'')*{ENDNAME}{S}*[|][|]{S}*{PREFIX}{EV}{LIT_OPEN}", f"{PWD}{EV}{LIT_OPEN}",
 f"{NAME_S}{TAILR7}{SEP_SQL}{S}*{OD}{KEEP2}['\"]{{0,2}}[A-Za-z0-9]",
 f"[{{,]{S}*\"?{NAME_S}\"?{S}*,{S}*{OD}\"?[^,}}\"'[[:space:]]",
 f"{NAME_S}{DECL}{TAILR7}{SEP_SQL}{S}*{EV}(?!{SQLEXPR}){KEEP2}[A-Za-z0-9]",
 f"{EV}'{PNAME_STRONG}'(?:{CAST}|{ASCAST})?{S}*,{S}*{PREFIX_PAIR}{EV}{LIT_OPEN}",
 f"{EV}(?<!{INCTX})'{PNAMEX}'(?:{CAST}|{ASCAST})?{S}*,{S}*{PREFIX_PAIR}{EV}(?!{EMPTYOK}){LIT_OPEN}",
 f"{EV}(?<={INCTX})'{PNAME_WHOLE}'(?:{CAST}|{ASCAST})?{S}*,{S}*{PREFIX_PAIR}{EV}(?!{EMPTYOK}){LIT_OPEN}",
 f"''{nc(PNAMEX)}''{S}*,{S}*''[^'[]",
 f"{MQ}(?:{CAST}|[])])*{S}*(?:[|][|]{S}*{PREFIX_NC})?{EV}{LIT_OPEN}",
 f"{MU}(?:{CAST}|[])])*{S}*(?:(?:,|[|][|]){S}*{PREFIX})?{EV}{LIT_OPEN}",
 f"{MU}[A-Za-z0-9$]",
]
TAIL_ENC=nc(TAIL); SEP_ENC_=nc(SEP_ENC); SP_ENC_=nc(SP_ENC)
RSI=[R[0],R[1],R[2],R[3],R[4], f"{nc(NAME)}{TAIL_ENC}{SEP_ENC_}{SP_ENC_}(?:{nc(P)}22|[\"'])?{nc(KEEP)}[A-Za-z0-9]", R[6],R[7],R[8],R[9]]
# ---------------------------------------------------------------- montagem
def chain_of(st, src):
    out="regexp_replace("*len(st)+"\n           coalesce("+src+", ''),\n"
    for c,pat,rep,fl,esc in st:
        assert ('\\' in rep)==esc and '\\' not in pat, c
        out+=f"           -- {c}\n           {sqlpat(pat)}, {lit(rep,esc)}, '{fl}'),\n"
    return out.rstrip(",\n")
def balanced(p):
    x=re.sub(r"\[\^?\]?(\[:[a-z]+:\]|[^\]])*\]","",p)
    return x.count('(')==x.count(')')
for _c,_p,*_r in TEXT_STEPS+SQL_STEPS: assert balanced(_p), _c
for _p in RS+RES_TEXT_EXTRA: assert balanced(_p), _p[:80]
def rows_passos():
    out=[]
    for modo,st in (('texto',TEXT_STEPS),('sql',SQL_STEPS)):
        for n,(c,pat,rep,fl,esc) in enumerate(st,1):
            assert ('\\' in rep)==esc and '\\' not in pat, c
            out.append(f"  -- {c}\n  ('{modo}', {n}, '{q(c.split(':')[0])}', {sqlpat(pat)}, {lit(rep,esc)}, '{fl}')")
    return ",\n".join(out)
def rows_res():
    out=[]
    T=[(r,'i') for r in R]+[(RES_TEXT_R7_LAST,'i')]+[(r,'c') for r in RES_TEXT_EXTRA]
    Q=[(r,'c') for r in RS]+[(r,'i') for r in RSI]
    for modo,L in (('texto',T),('sql',Q)):
        for n,(r,f) in enumerate(L,1):
            out.append(f"  ('{modo}', {n}, {sqlpat(r)}, '{f}')")
    return ",\n".join(out)
PASSOS=rows_passos(); RESIDUOS=rows_res()
ROLE="[A-Za-z0-9_-]+"
ACLE=f"(?:{ROLE})?=[arwdDxtmXUCTcsA*]*/{ROLE}"
ACLG=f"^{ACLE}(?:, {ACLE})*$"
# revisão 9: identificador entre aspas duplas ABERTO fora de literal (literais e identificadores anteriores consumidos
# como unidades), cujo conteúdo tem apóstrofo. A r8 olhava só a paridade das aspas simples e tomava o " de FECHAMENTO
# de ::"text" como abertura (V44).
QIDAPOS="^(?:[^'\"]|'[^']*'|\"[^\"']*\")*\"[^\"]*'"
KEYS="('definicao', 'qual', 'with_check', 'indexdef', 'column_default')"
Z4=("(?<="+EVEN+")--(?:(?:[^'"+NLC+"]*'[^'"+NLC+"]*')*[^'"+NLC+"]*'[^'"+NLC+"]*(?:["+NLC+"]|$)|[^"+NLC+"]*"
    +nc(NAME)+TAILR7+nc(SEP_ALL)+")")
FNHDR=f"{ci('function')}{S}+(?:\"?{IDENT}\"?[.])?\"?{NAME_STRONG}\"?{S}*[(]"
ALL_LIT=f"{EV}(?!'[[]omitido)(?!''(?!')){LIT}"
open('patterns8.txt','w').write('\n'.join(f"{c}\n  {p}" for c,p,*_ in SQL_STEPS))

ENGINE=f"""-- ===== MOTOR DE PROTEÇÃO (idêntico nos 4 blocos) · revisão 9 =====
-- Percorre TODO texto do resultado (qualquer profundidade do JSON). Cada texto é lido em um de três modos:
--   * modo texto: cadeia M1..M8 da revisão 6 mais os passos novos (E'' com escapes, $tag$, comparações,
--     forma invertida, format/RAISE, funções de chave, PASSWORD, literais segmentados, propagação por || e por
--     vírgula de argumentos) e o detector residual correspondente;
--   * modo SQL: só para campos de código SQL (definicao, qual, with_check, indexdef, column_default) cuja estrutura
--     de literais pode ser lida com segurança. Separa código de literal pela paridade das aspas simples. Todo
--     literal depois de nome sensível (atribuição, comparação, IN, LIKE, CASE, função, concatenação, forma
--     invertida, par jsonb) é mascarado; as únicas exceções são literal vazio, resultado de jsonb_typeof e lista
--     IN/ANY em que a palavra sensível não é componente inteiro do valor. Literais segmentados e de alta
--     diversidade são mascarados mesmo sem nome; UUID canônico com ::uuid fica. Concatenação, argumentos e
--     literais adjacentes herdam a máscara (até 8 passos; além disso o texto inteiro é omitido). Se o campo tiver comentário com aspas ou nome sensível, comentário de bloco,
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
         (select b.resultado #>> (f.caminho[1:cardinality(f.caminho) - 1] || array['column_name'])
            from b0 b where b.id = f.id) as coluna_irma,
         f.caminho[cardinality(f.caminho)] in {KEYS} as campo_sql,
         f.caminho[cardinality(f.caminho)] = 'acl_explicita_texto'
           and (f.valor #>> '{{}}') ~ '{q(ACLG)}' as campo_acl
  from folhas f
  where jsonb_typeof(f.valor) = 'string'
),
classificados as (
  select t.id, t.caminho, t.original, t.campo_sql, t.campo_acl,
         -- todos os literais do campo são mascarados quando o contexto sensível está fora do texto: função cujo
         -- nome termina em palavra forte (get_api_key) ou column_default de coluna com nome sensível
         t.campo_sql and (t.original ~ {sqlpat(FNHDR)}
                          or (t.caminho[cardinality(t.caminho)] = 'column_default' and t.coluna_irma ~* {sqlpat(nc(NAME))}))
           as todos_literais,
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
           when t.original ~* {sqlpat(Z4)}
             then 'comentário de linha com aspas em número ímpar ou nome sensível com separador'
           when t.original ~ '{q(QIDAPOS)}'
             then 'identificador entre aspas duplas com apóstrofo'
           when t.original ~ '[[]omitido'
             then 'texto já contém a marca [omitido'
         end as motivo_modo_texto
  from textos t
),
classificados_m as (
  select t.*,
         case when t.campo_sql and t.motivo_modo_texto is null then 'sql'
              when t.campo_acl then 'acl' else 'texto' end as modo
  from classificados t
),
-- Passos de máscara: uma linha por passo, aplicados em ordem por uma CTE recursiva (cada iteração aplica o MESMO
-- padrão a todos os textos do mesmo modo, o que mantém o padrão compilado em cache).
passos(modo, n, passo, padrao, substituicao, flags) as (values
{PASSOS}
),
cadeia as (
  select c.id, c.caminho, c.modo, 0 as n, c.original as txt
  from classificados_m c
  where c.modo <> 'acl'
  union all
  select k.id, k.caminho, k.modo, k.n + 1, regexp_replace(k.txt, p.padrao, p.substituicao, p.flags)
  from cadeia k
  join passos p on p.modo = k.modo and p.n = k.n + 1
),
mascarados as (
  select c.id, c.caminho, c.original, c.campo_sql, c.motivo_modo_texto, c.todos_literais, c.modo,
         case when c.modo = 'acl' then c.original
              when c.modo = 'sql' and c.todos_literais
                then regexp_replace(k.txt, {sqlpat(ALL_LIT)}, '''[omitido]''', 'g')
              else k.txt end as mascarado
  from classificados_m c
  left join lateral (
    select k.txt from cadeia k where k.id = c.id and k.caminho = c.caminho order by k.n desc limit 1
  ) k on true
),
-- Detector residual: uma linha por padrão, também aplicado em ordem por CTE recursiva.
residuos(modo, n, padrao, flags) as (values
{RESIDUOS}
),
verificacao as (
  select m.id, m.caminho, m.modo, 0 as n, false as vestigio
  from mascarados m
  where m.modo <> 'acl'
  union all
  select v.id, v.caminho, v.modo, v.n + 1, v.vestigio or regexp_like(m.mascarado, r.padrao, r.flags)
  from verificacao v
  join residuos r on r.modo = v.modo and r.n = v.n + 1
  join mascarados m on m.id = v.id and m.caminho = v.caminho
),
seguros as (
  select m.id, m.caminho, m.original, m.campo_sql, m.modo, m.motivo_modo_texto, m.todos_literais,
         case
           when m.modo = 'acl' then m.original
           when m.modo = 'texto' and m.todos_literais and position('''' in m.original) > 0
             then '[omitido: literal em contexto sensível sem leitura segura do SQL]'
           when (select v.vestigio from verificacao v where v.id = m.id and v.caminho = m.caminho
                 order by v.n desc limit 1)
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
COMMON_HDR="""-- Proteção de segredos (revisão 9, igual nos 4 blocos):
--   * TODO texto do resultado passa pelo motor de proteção antes de sair do banco. Números, booleanos, datas e
--     nulos não são texto e saem como estão.
--   * Campos de texto livre (comandos de cron, retornos, configurações, nomes) usam o modo texto: a cadeia M1..M8
--     da revisão 6 com os passos da revisão 8 (E'' com escapes, $tag$, comparações, forma invertida,
--     format/RAISE, funções de chave, PASSWORD, literais segmentados e propagação) e o detector residual.
--   * Campos de código SQL (definicao, qual, with_check, indexdef, column_default) usam o modo SQL quando a
--     estrutura de literais pode ser lida com segurança; senão voltam ao modo texto, com o motivo informado.
--   * Se sobrar vestígio de segredo, o texto inteiro vira "[omitido: possível segredo não mascarado com
--     segurança]". As colunas textos_alterados_pela_mascara, textos_omitidos_inteiros,
--     campos_sql_lidos_por_contexto, campos_sql_em_modo_texto e textos_nao_exibidos_integralmente dizem
--     exatamente quais textos não saíram inteiros e por quê.
--   * As referências de grupo da substituição usam literais E'\\\\1' etc. (iguais em standard_conforming_strings
--     ON e OFF). Nenhum outro literal usa barra invertida: onde o padrão precisa de uma barra, ela é montada com
--     chr(92), que também não depende de standard_conforming_strings.
"""
open('engine.sql','w').write(ENGINE)
open('common_hdr.txt','w').write(COMMON_HDR)
print(len(ENGINE))
