# L1.1 · gerador do motor da E2 (engine-pc1.sql) e dos blocos (bloco{1..4}-pc1.sql), por transformação MECÂNICA e
# conferida das bases congeladas. Nada é escrito fora desta pasta; as bases não são editadas.
# Etapas: C1 (lexer E1 dentro do motor, trecho intacto desde dd1adf9) e C2 (regras da PC-1r e varredura independente,
# texto em c2sql.py, CTEs pc1_versao .. pc1_res). Nesta etapa nenhuma CTE da R9 lê pc1_res (a saída do motor não muda).
# C3 (PC1-I2, texto em c3sql.py, CTEs pc1_i2_* / pc1i_* / pc1_t*, saída pc1_i2_res) com ligação provisória vazia à
# cadeia (pc1_i2_cadeia), ligada de fato em C4. Componentes seguintes entram aqui, um por vez.
# C4 (integração com a R9, REVISAO2-CORRECAO-F1F2 §6 e D-L1-2/D-L1-4): o roteador e todos os metadados continuam sobre
# o ORIGINAL (classificados/classificados_m intactos); o passo 0 da cadeia usa sem_comentarios(original) nos campos
# MASCARADO_PC1; campo OMITIDO_PC1 não entra na cadeia; o `seguros` da R9 passa a se chamar seguros_r9 (texto
# intacto) e a saída dele nos campos MASCARADO_PC1 é a saída da cadeia lida pela PC1-I2 (pc1_i2_cadeia); o novo
# `seguros` escolhe, por campo: OMITIDO_PC1 -> marcador de omissão; MASCARADO_PC1 -> saída da PC1-I2 (MASCARADO_I2,
# OMITIDO_I2 ou OMITIDO_CADEIA); senão o texto da R9. `contagem`: N de 'mascarado em N trecho(s)' soma
# comentarios_mascarados, e o objeto de campo SQL ganha a chave comentarios_mascarados (P-PC1-2 / D-L1-4).
# C7 (R9A e preservação): armazenadas-pc1.sql e funcoes-pc1.sql = saída dos geradores ORIGINAIS da R9A
# (h3b-coleta-r9a/mkarmazenadas.py e mkfuncoes.py do pacote, sha256 conferido, executados sem edição numa pasta
# temporária) com o motor trocado: o gerador lê o motor de motores/bloco4-<rev>.sql; aqui recebe bloco4-pc1.sql (rev
# 'pc1') e, para a referência, o bloco4.sql da R9 (rev 'r9'). Entradas (politicas-armazenadas.tsv, final-pg_policies.csv,
# final-funcoes.csv) copiadas do pacote com sha256 conferido. motor() e blocos() não mudam.
# Uso: python3 -I -B build-pc1.py   (na pasta auditoria/h3b-r10-e2-impl/)
import hashlib, os, shutil, subprocess, sys, tempfile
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
INI4 = '-- >>> PC1-C4 INTEGRAÇÃO (início)'; FIM4 = '-- <<< PC1-C4 INTEGRAÇÃO (fim)'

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
# C4: a ligação passa a ler a saída da R9 (seguros_r9) nos campos MASCARADO_PC1, cuja cadeia rodou sobre
# sem_comentarios(original). Referência adiante dentro do WITH RECURSIVE (sem ciclo: a cadeia lê pc1_i2_semc e pc1_res,
# nunca pc1_i2_res).
LIGACAO_C4 = """pc1_i2_cadeia as (
  select s.id, s.caminho, s.texto_seguro as saida_cadeia
  from seguros_r9 s
  join pc1_res p on p.id = s.id and p.caminho = s.caminho
  where p.estado = 'MASCARADO_PC1'
)"""

CADEIA_R9 = """cadeia as (
  select c.id, c.caminho, c.modo, 0 as n, c.original as txt
  from classificados_m c
  where c.modo <> 'acl'
  union all"""
CADEIA_C4 = """cadeia as (
  -- PC1-C4: passo 0 = sem_comentarios(original) nos campos MASCARADO_PC1 (metadados continuam os do original);
  -- campo OMITIDO_PC1 não passa pela cadeia (sai o marcador de omissão em `seguros`).
  select c.id, c.caminho, c.modo, 0 as n, coalesce(s.sem, c.original) as txt
  from classificados_m c
  left join pc1_i2_semc s on s.id = c.id and s.caminho = c.caminho
  where c.modo <> 'acl'
    and not exists (select 1 from pc1_res p where p.id = c.id and p.caminho = c.caminho and p.estado = 'OMITIDO_PC1')
  union all"""

SEGUROS_R9 = "),\nseguros as (\n  select m.id, m.caminho, m.original, m.campo_sql, m.modo, m.motivo_modo_texto, m.todos_literais,\n"
SEGUROS_C4 = """seguros as (
  select s.id, s.caminho, s.original, s.campo_sql, s.modo, s.motivo_modo_texto, s.todos_literais,
         case when p.estado = 'OMITIDO_PC1' then p.saida
              when p.estado = 'MASCARADO_PC1' then coalesce(i.saida, E'[omitido: comentário sem delimitação segura]')
              else s.texto_seguro end as texto_seguro,
         -- D-L1-4 / P-PC1-2: só campo SQL; nº de comentários trocados por marcador; 0 sem comentário trocado; nulo se omitido
         case when not s.campo_sql then null
              when p.estado = 'OMITIDO_PC1' then null
              when p.estado = 'MASCARADO_PC1' then case when i.estado = 'MASCARADO_I2' then p.cm end
              else coalesce(p.cm, 0) end as comentarios_mascarados,
         p.estado as pc1_estado, p.regra as pc1_regra, i.estado as pc1_i2_estado, i.motivo as pc1_i2_motivo
  from seguros_r9 s
  left join pc1_res p on p.id = s.id and p.caminho = s.caminho
  left join pc1_i2_res i on i.id = s.id and i.caminho = s.caminho
),"""

SIT_R9 = """                              when s.texto_seguro is distinct from s.original
                                then 'mascarado em ' || regexp_count(s.texto_seguro, '[[]omitido') || ' trecho(s)'
                              else 'intacto' end)
           order by s.caminho)"""
SIT_C4 = """                              when s.texto_seguro is distinct from s.original
                                then 'mascarado em ' || (regexp_count(s.texto_seguro, '[[]omitido') + coalesce(s.comentarios_mascarados, 0)) || ' trecho(s)'
                              else 'intacto' end)
             || case when s.campo_sql then jsonb_build_object('comentarios_mascarados', s.comentarios_mascarados) else '{}'::jsonb end
           order by s.caminho)"""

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
    bloco += (INI3L + '\n-- Saída da cadeia da R9 sobre sem_comentarios(original). Em C3 era VAZIA; em C4 lê seguros_r9 (ligação real).\n'
              + LIGACAO_C4 + ',\n' + FIM3L + '\n')
    bloco += (INI3 + '\n-- Gerado por build-pc1.py com c3sql.py: PC1-I2 (sem_comentarios, alinhamento U1/U2, inserção P1/P2, verificação\n'
              '-- V1/V2/V3). Saída: pc1_i2_res. Nenhuma CTE da R9 a lê.\n' + c3sql.secao_c3(lexer_c1()) + ',\n' + FIM3 + '\n')
    ancora = "  from folhas f\n  where jsonb_typeof(f.valor) = 'string'\n),\n"
    eng = troca(eng, ancora, ancora + ENTRADA_C1 + '\n' + bloco)
    eng = troca(eng, CADEIA_R9, INI4 + ' · cadeia\n' + CADEIA_C4)
    eng = troca(eng, SEGUROS_R9, "),\n" + INI4.replace('(início)', '· seguros_r9 = seguros da R9, texto intacto') + "\nseguros_r9 as (\n  select m.id, m.caminho, m.original, m.campo_sql, m.modo, m.motivo_modo_texto, m.todos_literais,\n")
    eng = troca(eng, "  from mascarados m\n),\nalteradas as (", "  from mascarados m\n),\n" + INI4.replace('(início)', '· seguros (escolha por campo)') + "\n" + SEGUROS_C4 + "\n" + FIM4 + "\nalteradas as (")
    eng = troca(eng, SIT_R9, SIT_C4)
    eng = troca(eng, '-- ===== MOTOR DE PROTEÇÃO (idêntico nos 4 blocos) · revisão 9 =====',
                '-- ===== MOTOR DE PROTEÇÃO (idêntico nos 4 blocos) · revisão 9 + E2/L1 (PC1: C1+C2+C3+C4) =====')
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
    # C4: o bloco 2 calcula a própria situação da definição FORA do motor (lê seguros); o N passa a somar
    # comentarios_mascarados (D-L1-4), senão um campo só com comentários trocados sairia 'mascarada em 0 trecho(s)'.
    out[2] = troca(out[2], "then 'mascarada em ' || regexp_count(s.texto_seguro, '[[]omitido') || ' trecho(s): não é a definição integral'",
                   "then 'mascarada em ' || (regexp_count(s.texto_seguro, '[[]omitido') + coalesce(s.comentarios_mascarados, 0)) || ' trecho(s): não é a definição integral'")
    return out

R9A = os.path.join(AQUI, '..', 'h3b-r10-pacote-auditoria-pc1r', 'referencia', 'auditoria', 'h3b-coleta-r9a')
R9A_SHA = {'mkarmazenadas.py': None, 'mkfuncoes.py': None, 'politicas-armazenadas.tsv': None, 'final-pg_policies.csv': None, 'final-funcoes.csv': None}

def r9a_sha():
    """sha256 das entradas da R9A = SHA256SUMS do próprio pacote R9A (congelado com ele)."""
    ref = {}
    for l in open(os.path.join(R9A, 'SHA256SUMS'), encoding='utf-8'):
        h, f = l.split(None, 1); ref[f.strip().lstrip('*')] = h
    for f in R9A_SHA:
        h = hashlib.sha256(open(os.path.join(R9A, f), 'rb').read()).hexdigest()
        if ref.get(f) != h: sys.exit(f'R9A ALTERADA: {f}')
        R9A_SHA[f] = h
    return dict(R9A_SHA)

def r9a(bloco4, rev):
    """Roda mkarmazenadas.py e mkfuncoes.py ORIGINAIS com motores/bloco4-<rev>.sql = bloco4. Devolve
    {'armazenadas': sql, 'funcoes': sql}."""
    r9a_sha()
    d = tempfile.mkdtemp(); os.makedirs(os.path.join(d, 'motores'))
    for f in R9A_SHA: shutil.copyfile(os.path.join(R9A, f), os.path.join(d, f))
    open(os.path.join(d, 'motores', f'bloco4-{rev}.sql'), 'w', encoding='utf-8').write(bloco4)
    out = {}
    for g, nome in (('mkarmazenadas.py', 'armazenadas'), ('mkfuncoes.py', 'funcoes')):
        subprocess.run([sys.executable, '-I', '-B', g, rev], cwd=d, check=True, capture_output=True)
        out[nome] = open(os.path.join(d, f'{nome}-{rev}.sql'), encoding='utf-8').read()
    shutil.rmtree(d)
    return out

if __name__ == '__main__':
    eng = motor()
    open(os.path.join(AQUI, 'engine-pc1.sql'), 'w', encoding='utf-8').write(eng)
    print('engine-pc1.sql', hashlib.sha256(eng.encode()).hexdigest())
    for n, t in blocos(eng).items():
        open(os.path.join(AQUI, f'bloco{n}-pc1.sql'), 'w', encoding='utf-8').write(t)
        print(f'bloco{n}-pc1.sql', hashlib.sha256(t.encode()).hexdigest())
    for nome, t in r9a(blocos(eng)[4], 'pc1').items():
        open(os.path.join(AQUI, f'{nome}-pc1.sql'), 'w', encoding='utf-8').write(t)
        print(f'{nome}-pc1.sql', hashlib.sha256(t.encode()).hexdigest())
