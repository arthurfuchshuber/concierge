# L1.1 · gerador do motor da E2 (engine-pc1.sql) e dos blocos (bloco{1..4}-pc1.sql), por transformação MECÂNICA e
# conferida das bases congeladas. Nada é escrito fora desta pasta; as bases não são editadas.
# Etapas: C1 (lexer E1 dentro do motor, trecho intacto desde dd1adf9) e C2 (regras da PC-1r e varredura independente,
# texto em c2sql.py, CTEs pc1_versao .. pc1_res). Nesta etapa nenhuma CTE da R9 lê pc1_res (a saída do motor não muda).
# C3 (PC1-I2, texto em c3sql.py, CTEs pc1_i2_* / pc1i_* / pc1_t*, saída pc1_i2_res) com ligação provisória vazia à
# cadeia (pc1_i2_cadeia), ligada de fato em C4. Componentes seguintes entram aqui, um por vez.
# Uso: python3 -I -B build-pc1.py   (na pasta auditoria/h3b-r10-e2-impl/)
import hashlib, os, sys
AQUI = os.path.dirname(os.path.abspath(__file__))
REF = os.path.join(AQUI, '..', 'h3b-r10-pacote-auditoria-pc1r', 'referencia', 'auditoria', 'h3b-coleta')
E1 = os.path.join(AQUI, '..', 'h3b-r10-e1', 'sombra-e1.sql')
SHA = {'engine.sql': '43502ea50762efe7560f3cb013195e0549498f5c523a55b5db935d5fd75fda40',
       'sombra-e1.sql': '6771ac7d0195f650f053dfcace22e48c359e4117b4d92d0a067bd1476a50cb7f'}
A_ = '-- ===== MOTOR DE PROTEÇÃO'; Z_ = '-- ===== FIM DO MOTOR ====='
INI = '-- >>> PC1-C1 LEXER E1 (início)'; FIM = '-- <<< PC1-C1 LEXER E1 (fim)'
INI2 = '-- >>> PC1-C2 REGRAS PC-1r (início)'; FIM2 = '-- <<< PC1-C2 REGRAS PC-1r (fim)'
INI3L = '-- >>> PC1-C3 LIGAÇÃO PROVISÓRIA (início)'; FIM3L = '-- <<< PC1-C3 LIGAÇÃO PROVISÓRIA (fim)'
INI3 = '-- >>> PC1-C3 REINSERÇÃO PC1-I2 (início)'; FIM3 = '-- <<< PC1-C3 REINSERÇÃO PC1-I2 (fim)'

def le(p, nome):
    b = open(p, 'rb').read(); h = hashlib.sha256(b).hexdigest()
    if h != SHA[nome]: sys.exit(f'BASE ALTERADA: {nome} {h}')
    return b.decode('utf-8')

def troca(s, a, b, n=1):
    if s.count(a) != n: sys.exit(f'transformação não aplicável ({s.count(a)}x, esperado {n}x): {a[:80]!r}')
    return s.replace(a, b)

def lexer_c1():
    """CTEs [1] do lexer da E1 (sb_lim .. sb_rec), renomeadas para pc1_* e com a chave (id, caminho) do motor.
    A ENTRADA (pc1_entrada: id, caminho, texto) é definida FORA deste trecho, para que o mesmo trecho, byte a byte,
    seja testado sobre todas as populações (testa-c1.py) e usado no motor sobre os campos SQL com comentário."""
    s = le(E1, 'sombra-e1.sql')
    i = s.index('sb_lim(max_octetos'); j = s.index('-- tokens significativos')
    L = s[i:j].rstrip()
    assert L.endswith('),'), L[-40:]
    L = L[:-1]                                                                  # tira a vírgula final
    L = troca(L, """sb_ent as (
  select e.id, e.texto, e.candidata, e.modo_residual,
         e.texto is not null and octet_length(e.texto) <= (select l.max_octetos from sb_lim l) as lexavel
  from entradas_sombra e
),""", """sb_ent as (
  select e.id, e.caminho, e.texto,
         e.texto is not null and octet_length(e.texto) <= (select l.max_octetos from sb_lim l) as lexavel
  from pc1_entrada e
),""")
    L = troca(L, "  select e.id, e.texto,\n         coalesce((select string_agg(distinct", "  select e.id, e.caminho, e.texto,\n         coalesce((select string_agg(distinct")
    L = troca(L, "  select t.id, t.texto, v.modo,\n", "  select t.id, t.caminho, t.texto, v.modo,\n")
    L = troca(L, "  select p.id, p.modo, m.n::int as n,", "  select p.id, p.caminho, p.modo, m.n::int as n,")
    L = troca(L, "  select k.id, k.modo, k.n, k.tok,\n         (sum(length(k.tok)) over (partition by k.id, k.modo order by k.n)",
                 "  select k.id, k.caminho, k.modo, k.n, k.tok,\n         (sum(length(k.tok)) over (partition by k.id, k.caminho, k.modo order by k.n)")
    L = troca(L, "  select t.id, t.modo, string_agg(t.tok, '' order by t.n) as junta, count(*) as tokens\n  from sb_tok t group by t.id, t.modo",
                 "  select t.id, t.caminho, t.modo, string_agg(t.tok, '' order by t.n) as junta, count(*) as tokens\n  from sb_tok t group by t.id, t.caminho, t.modo")
    L = troca(L, "  select e.id, v.modo, coalesce(r.junta, '') = e.texto as reconstroi,", "  select e.id, e.caminho, v.modo, coalesce(r.junta, '') = e.texto as reconstroi,")
    L = troca(L, "  left join sb_rec0 r on r.id = e.id and r.modo = v.modo", "  left join sb_rec0 r on r.id = e.id and r.caminho = e.caminho and r.modo = v.modo")
    import re
    L = re.sub(r'\bsb_(lim|ent|tag|pad|tok0|tok|rec0|rec)\b', r'pc1_\1', L)
    assert 'sb_' not in L and 'entradas_sombra' not in L and 'candidata' not in L
    return L

LIGACAO_C3 = "pc1_i2_cadeia as (\n  select e.id, e.caminho, null::text as saida_cadeia from pc1_entrada e where false\n)"

ENTRADA_C1 = """-- PC1 · entrada do lexer (D-L1-7): só campos SQL cujo texto tem '--' ou '/*'; os demais seguem a R9 sem mudança.
pc1_entrada as (
  select t.id, t.caminho, t.original as texto
  from textos t
  where t.campo_sql and (position('--' in t.original) > 0 or position('/*' in t.original) > 0)
),"""

def motor():
    eng = le(os.path.join(REF, 'engine.sql'), 'engine.sql')
    bloco = (INI + '\n-- Trecho gerado por build-pc1.py a partir de h3b-r10-e1/sombra-e1.sql §[1] (sha256 6771ac7d…): mesmas\n'
             '-- expressões, nomes sb_* -> pc1_* e chave (id, caminho). Nesta etapa (C1) nenhuma CTE do motor o referencia.\n'
             + lexer_c1() + ',\n' + FIM + '\n')
    sys.path.insert(0, AQUI); import c2sql
    bloco += (INI2 + '\n-- Gerado por build-pc1.py com c2sql.py: regras R3, R4, R4b, R5, R4e (versão do servidor), R4c, R4d, R7, R6v,\n'
              '-- R6 da PC-1r (modelo pc1r_l1_ref.py) e varredura independente (D-L1-5). Saída: pc1_res. Nenhuma CTE da R9 a lê.\n'
              + c2sql.secao_c2() + ',\n' + FIM2 + '\n')
    import c3sql
    bloco += (INI3L + '\n-- Saída da cadeia da R9 sobre sem_comentarios(original). Em C3 fica VAZIA (nenhuma linha): a ligação real é C4.\n'
              + LIGACAO_C3 + ',\n' + FIM3L + '\n')
    bloco += (INI3 + '\n-- Gerado por build-pc1.py com c3sql.py: PC1-I2 (sem_comentarios, alinhamento U1/U2, inserção P1/P2, verificação\n'
              '-- V1/V2/V3). Saída: pc1_i2_res. Nenhuma CTE da R9 a lê.\n' + c3sql.secao_c3(lexer_c1()) + ',\n' + FIM3 + '\n')
    ancora = "  from folhas f\n  where jsonb_typeof(f.valor) = 'string'\n),\n"
    eng = troca(eng, ancora, ancora + ENTRADA_C1 + '\n' + bloco)
    eng = troca(eng, '-- ===== MOTOR DE PROTEÇÃO (idêntico nos 4 blocos) · revisão 9 =====',
                '-- ===== MOTOR DE PROTEÇÃO (idêntico nos 4 blocos) · revisão 9 + E2/L1 (PC1: C1+C2+C3) =====')
    return eng

def trecho_lexer(eng):
    """o trecho entre os marcadores, como está no motor (usado pelos testes)."""
    return eng[eng.index(INI):eng.index(FIM) + len(FIM)]

def trecho_c3(eng):
    """o trecho C3 entre os marcadores, como está no motor (usado por testa-c3.py)."""
    return eng[eng.index(INI3):eng.index(FIM3) + len(FIM3)]

def trecho_c2(eng):
    """o trecho C2 entre os marcadores, como está no motor (usado por testa-c2.py)."""
    return eng[eng.index(INI2):eng.index(FIM2) + len(FIM2)]

def blocos(eng):
    """bloco{n}-pc1.sql = bloco{n}.sql da R9 (pacote, ba9ee85) com o trecho do motor trocado por engine-pc1.sql. O
    trecho trocado tem de ser byte a byte o engine.sql congelado (sha256 43502ea5…)."""
    out = {}
    for n in range(1, 5):
        t = open(os.path.join(REF, f'bloco{n}.sql'), encoding='utf-8').read()
        i, j = t.index(A_), t.index(Z_) + len(Z_)
        if hashlib.sha256(t[i:j].encode()).hexdigest() != SHA['engine.sql']: sys.exit(f'bloco{n}.sql: motor diferente do congelado')
        out[n] = t[:i] + eng + t[j:]
    return out

if __name__ == '__main__':
    eng = motor()
    open(os.path.join(AQUI, 'engine-pc1.sql'), 'w', encoding='utf-8').write(eng)
    print('engine-pc1.sql', hashlib.sha256(eng.encode()).hexdigest())
    for n, t in blocos(eng).items():
        open(os.path.join(AQUI, f'bloco{n}-pc1.sql'), 'w', encoding='utf-8').write(t)
        print(f'bloco{n}-pc1.sql', hashlib.sha256(t.encode()).hexdigest())
