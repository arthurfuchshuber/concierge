# Gera os 4 blocos da revisão 6 com a MESMA cadeia de máscaras e o MESMO motor de proteção.
import re
def q(s): return s.replace("'","''")
P="%(25)*"; HX="[0-9A-Fa-f]{2}"; DE="(2[0Cc6]|7[Dd]|22|27|3[Bb])"
NAMEC=f"([A-Za-z0-9_-]|{P}(5[Ff]|2[Dd]|2[Ee]))"
KW="(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)"
NAME=f"{NAMEC}*{KW}{NAMEC}*"
TAIL=f"({P}22|\")?'?(::[A-Za-z_]+)?[[:space:])]*"
SEP_RAW="(:=|=>|=|:(?!:))"; SEP_ENC=f"({P}3[Dd]|{P}3[Aa])"; SEP_ALL=f"(:=|=>|=|:(?!:)|{P}3[Dd]|{P}3[Aa])"
KEEP="(?!(bearer|basic)[[:space:]]+[[]omitido)"
SP_ENC=f"([[:space:]]|{P}20)*"
VCHAR_ENC=f"([^[:space:],&;}}\"')%]|{P}(?!{DE}){HX})"
VAL_RAW="(\"[^\"]*\"|'[^']*'|[^[:space:],&;}\"')]+)"
VAL_ENC=f"(\"[^\"]*\"|'[^']*'|{P}22([^%]|{P}(?!22){HX})*{P}22|{VCHAR_ENC}+)"
OPACO="[A-Za-z0-9_+/=.-]"
steps=[
 ("M1: credenciais em URL (esquema://usuario:senha@host)", "(://)[^/@[:space:]\"']+@", r"\\1[omitido]@", "g", True),
 ("M1b: o mesmo em URL codificada, simples ou dupla (%3A%2F%2Fusuario%3Asenha%40host, %253A%252F%252F...%2540)", f"({P}3[Aa]{P}2[Ff]{P}2[Ff])[^/@[:space:]\"'&?#]+({P}40)", r"\\1[omitido]\\5", "g", True),
 ("M2: JWT completo (cabeçalho.carga.assinatura)", "eyJ[A-Za-z0-9_-]+[.][A-Za-z0-9_-]+[.][A-Za-z0-9_-]*", "[omitido:jwt]", "g", False),
 ("M3a: prefixos conhecidos de chaves (Supabase, Stripe, GitHub, GitLab, Slack)", "(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|pk_live_|pk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-|xox[abprs]-)[A-Za-z0-9_.-]+", "[omitido:chave]", "g", False),
 ("M3b: formatos com estrutura (AWS, Google, SendGrid, Resend, OpenAI/Anthropic)", "A(KIA|SIA)[A-Z0-9]{16}|AIza[0-9A-Za-z_-]{35}|SG[.][A-Za-z0-9_-]{16,}[.][A-Za-z0-9_-]{16,}|[[:<:]]re_[A-Za-z0-9_]{16,}|[[:<:]]sk-[A-Za-z0-9_-]{20,}", "[omitido:chave]", "g", False),
 ("M3c: webhooks cujo segredo está no caminho da URL (Slack, Discord, Telegram)", "(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[^[:space:]\"'?#&]+", r"\\1[omitido]", "g", True),
 ("M4: Bearer / Basic, com espaço literal ou codificado (%20, %2520, +) e concatenação ('Bearer ' || 'valor')", f"(bearer|basic)([[:space:]]|{P}20|[+])+('[[:space:]]*[|][|][[:space:]]*')?([^[:space:]\"',;}}&%]|{P}(?!{DE}){HX})+", r"\\1 [omitido]", "gi", True),
 ("M5: nome sensível + separador LITERAL (= : := =>, sem confundir o cast ::); o nome aceita _ - . codificados e pode vir seguido de aspas, cast (::text) e parênteses; preserva \"Bearer [omitido]\" já mascarado por M4", f"(^|[^A-Za-z0-9_])({NAME}{TAIL}{SEP_RAW}[[:space:]]*){KEEP}{VAL_RAW}", r"\\1\\2[omitido]", "gi", True),
 ("M5e: nome sensível + separador CODIFICADO (%3D %3A, simples ou duplo); valor entre %22...%22 ou até delimitador codificado", f"(^|[^A-Za-z0-9_])({NAME}{TAIL}{SEP_ENC}{SP_ENC}){KEEP}{VAL_ENC}", r"\\1\\2[omitido]", "gi", True),
 ("M6a: sequência opaca longa (40+ base64url com dígito)", "(?=[A-Za-z0-9_+=-]*[0-9])[A-Za-z0-9_+=-]{40,}", "[omitido:longo]", "g", False),
 ("M6b: sequência opaca longa (40+ base64 com dígito)", "(?=[A-Za-z0-9+/]*[0-9])[A-Za-z0-9+/]{40,}={0,2}", "[omitido:longo]", "g", False),
 ("M7: hexadecimal longo (32+)", "[0-9A-Fa-f]{32,}", "[omitido:hex]", "g", False),
 ("M8: literal SQL opaco entre aspas simples (24+ caracteres, com letra e dígito), mesmo sem nome sensível", f"'(?={OPACO}*[0-9])(?={OPACO}*[A-Za-z]){OPACO}{{24,}}'", "'[omitido:literal]'", "g", False),
 ("M5b: pares jsonb_build_object('nome', 'valor') com nome sensível", "'([A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*)'[[:space:]]*,[[:space:]]*'[^']*'", r"'\\1', '[omitido]'", "gi", True),
]
def lit(s, esc):
    # replacement com referência de grupo: literal E'' (barra dupla => o PostgreSQL entrega \N ao regexp_replace
    # com standard_conforming_strings ON ou OFF). Demais: literal comum, sem barra invertida.
    return ("E'"+q(s)+"'") if esc else ("'"+q(s)+"'")
def chain(src):
    out="regexp_replace("*len(steps)+"\n           coalesce("+src+", ''),\n"
    for c,pat,rep,fl,esc in steps:
        assert ('\\' in rep)==esc and '\\' not in pat
        out+=f"           -- {c}\n           '{q(pat)}', {lit(rep,esc)}, '{fl}'),\n"
    return out.rstrip(",\n")
CHAIN=chain("t.original")
R=[ "eyJ[A-Za-z0-9_-]{8,}",
    "(sb_secret_|sb_publishable_|sbp_|sk_live_|sk_test_|rk_live_|rk_test_|whsec_|ghp_|gho_|ghs_|github_pat_|glpat-)",
    "[[:<:]]sk-[A-Za-z0-9_-]{20,}",
    f"(bearer|basic)([[:space:]]|{P}20|[+])+[A-Za-z0-9]",
    "(bearer|basic)[[:space:]]*'[[:space:]]*[|][|][[:space:]]*'[A-Za-z0-9]",
    f"{NAME}{TAIL}{SEP_ALL}{SP_ENC}({P}22|[\"'])?{KEEP}[A-Za-z0-9]",
    "://[^/@[:space:]]+:[^/@[:space:]]+@",
    f"{P}3[Aa]{P}2[Ff]{P}2[Ff][^/@[:space:]]+{P}3[Aa][^/@[:space:]]+{P}40",
    f"{P}(3[0-9]|4[1-9A-Fa-f]|5[0-9Aa]|6[1-9A-Fa-f]|7[0-9Aa])",
    "(hooks[.]slack[.]com/services/|discord(app)?[.]com/api/webhooks/|api[.]telegram[.]org/bot)[A-Za-z0-9]",
    "'[A-Za-z0-9_-]*(auth|token|secret|key|pass|pwd|signature|cookie|session|credential)[A-Za-z0-9_-]*'[[:space:]]*,[[:space:]]*'[^'[]",
]
for r in R: assert '\\' not in r
RESID=("(m.mascarado ~* '"+q(R[0])+"'\n"+"".join(f"            or m.mascarado ~* '{q(r)}'\n" for r in R[1:])).rstrip("\n")+")"
