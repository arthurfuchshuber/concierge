# Verificador de CONSISTÊNCIA da matriz proposta da E2. NÃO testa comportamento da E2: o código da E2 não existe.
# Para cada caso, executa a conferência indicada na coluna `conferencia` (quando há uma executável hoje):
#   PG_VALOR           o valor esperado é o que o PostgreSQL local devolve para a expressão (DEC/DOBRA)
#   PG_REJEITA         o PostgreSQL recusa o literal
#   PG_TIPO_BIT        pg_typeof é bit (B''/X'' não são texto)
#   E1_G5_E_PG_ACEITA  o PostgreSQL aceita e a sombra E1 aprovada aciona G5 (a proteção continua)
#   E1_G5              a sombra E1 aprovada aciona G5 em "select <entrada>" (a anotação da E2 não libera nada)
#   V3_NOME            o nome está em nomes-r10-v3.tsv e a classe é a mesma (se não estiver: sem conferência)
#   PG_ESQUELETO       o PostgreSQL calcula o esqueleto da §2.3.1 (NFD + remoção de marcas após letra ASCII) e a classe
#                      esperada é coerente: AMBIGUO ⇔ esqueleto com caractere não ASCII; esqueleto no v3 ⇒ mesma classe
#   LISTA_V3           o papel esperado é o que a lista exata do v3 (§5.4 do DESENHO-R10-v3.md) dá ao último componente
#   E1_LEX             o alvo aparece (ou não, se NAO_IDENTIFICADOR) como token identificador/literal no lexer da E1
#   E1_SEGMENTO_DINAMICO  a E1 aprovada acha segmento com concatenação dinâmica na entrada (o caso exercita o G6)
#   E1_SEM_SEGMENTO    a E1 aprovada NÃO acha segmento dinâmico (registra a lacuna de concat/concat_ws; a E1 não muda)
#   PUBLICADO          PAR EXATO no MESMO registro publicado da R9 (resultado-execucao-on.csv) indicado pela origem
#                      id#grupo: a entrada do caso é exatamente uma instrução da entrada do registro e, no ALIN, a
#                      candidata é exatamente a instrução correspondente da saída do registro. Sem busca global.
#   PUBLICADO_DIVERGE  o par exato existe e a candidata NÃO é a saída do registro (saída de outra entrada não aprova)
#   FORMA              NAO_DOBRAVEL: predicado do motivo declarado no contexto (variavel, nulo, erro_pg, cast_restrito…)
#   NENHUMA            sem conferência executável antes da implementação
# Sem par inequívoco (registro ausente ou repetido, entrada que não é exatamente uma instrução dele, nº de instruções
# diferente entre entrada e saída): SEM_CONFERENCIA, nunca OK. Os AUTOTESTES do pareamento rodam em toda execução.
# Grava resultado-verificacao-e2.tsv e tabela-conferencias-e2.md; imprime o resumo por componente.
# Uso (na pasta auditoria/h3b-r10-e2-desenho): PSQL=... python3 verifica-matriz-e2.py <AUD = auditoria/ de 2e59ed3>
import collections, csv, json, os, re, shlex, subprocess, sys
sys.path.insert(0, '../h3b-r10-e1')
from sombra_comum import consulta, roda, linhas, q
AUD = sys.argv[1]
psql = shlex.split(os.environ.get('PSQL', 'psql'))
M = list(csv.DictReader(open('matriz-e2-proposta.tsv', encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
SB = open('../h3b-r10-e1/sombra-e1.sql', encoding='utf-8').read()
def pg(sql, scs='on'):
    env = dict(os.environ, PGOPTIONS=f'-c default_transaction_read_only=on -c standard_conforming_strings={scs}')
    r = subprocess.run(psql + ['-X', '-q', '-At', '-d', 't3', '-c', sql], capture_output=True, text=True, env=env)
    return (r.returncode == 0, r.stdout[:-1] if r.stdout.endswith('\n') else r.stdout, r.stderr)
V3 = {r['nome']: r['classe_esperada'] for r in csv.DictReader(open(f'{AUD}/h3b-r10-desenho-v3/nomes-r10-v3.tsv', encoding='utf-8'), delimiter='\t')}
REG = list(csv.DictReader(open(f'{AUD}/h3b-coleta/resultado-execucao-on.csv', encoding='utf-8')))
# ---------- pareamento exato com o registro publicado ----------
def instrucoes(t):
    """Divide em instruções no ';' fora de literal '...', identificador "..." e corpo $tag$; mantém o ';'."""
    out, cur, i, n = [], '', 0, len(t)
    while i < n:
        ch = t[i]
        if ch == "'":
            e = i > 0 and t[i - 1] in 'eE'; j = i + 1
            while j < n:
                if e and t[j] == '\\': j += 2; continue
                if t[j] == "'":
                    if j + 1 < n and t[j + 1] == "'": j += 2; continue
                    break
                j += 1
            cur += t[i:j + 1]; i = j + 1
        elif ch == '"':
            j = t.find('"', i + 1); j = n - 1 if j < 0 else j; cur += t[i:j + 1]; i = j + 1
        elif ch == '$' and re.match(r'\$[A-Za-z_]*\$', t[i:]):
            tag = re.match(r'\$[A-Za-z_]*\$', t[i:]).group(0); j = t.find(tag, i + len(tag))
            j = n - len(tag) if j < 0 else j; cur += t[i:j + len(tag)]; i = j + len(tag)
        elif ch == ';':
            out.append((cur + ';').strip()); cur = ''; i += 1
        else:
            cur += ch; i += 1
    if cur.strip(): out.append(cur.strip())
    return out
def ref_de(origem):
    m = re.search(r'\b([A-Z]+\d+)#(\S+)$', origem)
    return (m.group(1), m.group(2)) if m else None
def par_publicado(ref, entrada, registros):
    """(saida_correspondente, nota) se o par é inequívoco; (None, motivo) caso contrário."""
    if ref is None: return None, 'caso sem registro publicado de origem'
    regs = [r for r in registros if (r['id'], r['grupo']) == ref]
    if len(regs) != 1: return None, f'registro {ref[0]}#{ref[1]} ausente ou repetido ({len(regs)})'
    ie, io = instrucoes(regs[0]['entrada']), instrucoes(regs[0]['obtido'])
    if len(ie) != len(io): return None, f'registro {ref[0]}#{ref[1]}: {len(ie)} instruções na entrada e {len(io)} na saída'
    pos = [k for k, x in enumerate(ie) if x == entrada.strip()]
    if len(pos) != 1: return None, f'entrada não é exatamente uma instrução do registro {ref[0]}#{ref[1]} ({len(pos)} ocorrências)'
    return io[pos[0]], f'registro {ref[0]}#{ref[1]}, instrução {pos[0] + 1}/{len(ie)}'
def confere_publicado(tipo, comp, ref, entrada, cand, registros):
    """True/False/None (None = SEM_CONFERENCIA) e nota."""
    saida, nota = par_publicado(ref, entrada, registros)
    if saida is None: return None, nota
    if comp == 'DIN' and tipo == 'PUBLICADO': return True, nota + '; saída publicada: ' + saida
    if cand is None: return None, nota + '; candidata ausente'
    if tipo == 'PUBLICADO': return cand == saida, nota + ('' if cand == saida else '; candidata ≠ saída publicada do registro')
    return cand != saida, nota + ('; candidata ≠ saída publicada do registro' if cand != saida else '; candidata = saída publicada')
def regra_antiga_alin(entrada, cand, registros):  # revisão 1, só para medir o defeito; não decide nada
    pub = {x['entrada']: x['obtido'] for x in registros}
    return pub.get(entrada) == cand or any(cand in v for v in pub.values())
# ---------- autotestes do pareamento (registros sintéticos) ----------
_S = [dict(id='X1', grupo='g', entrada='a := 1;', obtido='a := [omitido];'),
      dict(id='X2', grupo='g', entrada='b := 2;', obtido='b := [omitido];'),
      dict(id='X3', grupo='g', entrada="a := 1; c := 'x;y';", obtido="a := [omitido]; c := [omitido];"),
      dict(id='X4', grupo='g', entrada='a := 1; a := 1;', obtido='a := [omitido]; a := [omitido];'),
      dict(id='X5', grupo='g', entrada='a := 1; b := 2;', obtido='[omitido: campo inteiro]'),
      dict(id='X6', grupo='g', entrada='d := 4;', obtido='d := [omitido];'),
      dict(id='X6', grupo='g', entrada='d := 4;', obtido='d := [omitido];')]
AUTOTESTES = [
  ('par correto aprova', ('PUBLICADO', 'ALIN', ('X1', 'g'), 'a := 1;', 'a := [omitido];'), True),
  ('saída de OUTRO registro não aprova', ('PUBLICADO', 'ALIN', ('X1', 'g'), 'a := 1;', 'b := [omitido];'), False),
  ('trecho da própria saída não aprova', ('PUBLICADO', 'ALIN', ('X1', 'g'), 'a := 1;', 'a := [omitido]'), False),
  ('candidata contida em outra saída não aprova', ('PUBLICADO', 'ALIN', ('X2', 'g'), 'b := 2;', '[omitido]'), False),
  ('registro inexistente → sem conferência', ('PUBLICADO', 'ALIN', ('X9', 'g'), 'a := 1;', 'a := [omitido];'), None),
  ('sem origem → sem conferência', ('PUBLICADO', 'ALIN', None, 'a := 1;', 'a := [omitido];'), None),
  ('entrada de outro registro → sem conferência', ('PUBLICADO', 'ALIN', ('X2', 'g'), 'a := 1;', 'a := [omitido];'), None),
  ('instrução de registro com várias, ; dentro de literal', ('PUBLICADO', 'ALIN', ('X3', 'g'), "c := 'x;y';", 'c := [omitido];'), True),
  ('outra instrução do mesmo registro não aprova', ('PUBLICADO', 'ALIN', ('X3', 'g'), "c := 'x;y';", 'a := [omitido];'), False),
  ('instrução repetida no registro → sem conferência', ('PUBLICADO', 'ALIN', ('X4', 'g'), 'a := 1;', 'a := [omitido];'), None),
  ('nº de instruções difere → sem conferência', ('PUBLICADO', 'ALIN', ('X5', 'g'), 'a := 1;', '[omitido: campo inteiro]'), None),
  ('registro repetido → sem conferência', ('PUBLICADO', 'ALIN', ('X6', 'g'), 'd := 4;', 'd := [omitido];'), None),
  ('DIN: par exato aprova', ('PUBLICADO', 'DIN', ('X1', 'g'), 'a := 1;', None), True),
  ('DIN: entrada só contida no registro → sem conferência', ('PUBLICADO', 'DIN', ('X3', 'g'), 'a := 1', None), None),
  ('DIVERGE: saída de outro registro confere como divergente', ('PUBLICADO_DIVERGE', 'ALIN', ('X1', 'g'), 'a := 1;', 'b := [omitido];'), True),
  ('DIVERGE: a própria saída não é divergente', ('PUBLICADO_DIVERGE', 'ALIN', ('X1', 'g'), 'a := 1;', 'a := [omitido];'), False),
  ('DIVERGE sem registro → sem conferência', ('PUBLICADO_DIVERGE', 'ALIN', ('X9', 'g'), 'a := 1;', 'b := [omitido];'), None),
]
AUTO = [(n, confere_publicado(*a, _S)[0] is esp) for n, a, esp in AUTOTESTES]
# a regra antiga aprovava a saída de outro registro (demonstração do defeito apontado pela auditoria)
AUTO.append(('regra antiga (revisão 1) aprovava saída de outro registro', regra_antiga_alin('a := 1;', 'b := [omitido];', _S) is True))
# ---------- listas exatas de papel do v3 (§5.4) e conferência de papel ----------
_v3 = open(f'{AUD}/h3b-r10-desenho-v3/DESENHO-R10-v3.md', encoding='utf-8').read().split('\n')
_k = next(i for i, x in enumerate(_v3) if x.startswith('| Papel | Lista exata'))
PAPEIS = {}
for x in _v3[_k + 2:_k + 5]:
    nome, lista = [y.strip() for y in x.strip('|').split('|')]
    for w in lista.split(','): PAPEIS[w.strip()] = nome
assert set(PAPEIS.values()) == {'CHAVE', 'VALOR', 'CLASSIFICADOR'}, PAPEIS
def componentes(t):
    """Componentes de um nome (qualificado ou não). None se houver U&"…" com escape (fica para o G5/E1_G5)."""
    out, i, n = [], 0, len(t)
    while True:
        if t.startswith('U&"', i) or t.startswith('"', i):
            u = t.startswith('U&', i); i += 2 if u else 0; j = i + 1; v = ''
            while j < n:
                if t[j] == '"':
                    if j + 1 < n and t[j + 1] == '"': v += '"'; j += 2; continue
                    break
                v += t[j]; j += 1
            if u and '\\' in v: return None
            out.append(v); i = j + 1
        else:
            j = t.find('.', i); j = n if j < 0 else j
            out.append(t[i:j].translate(str.maketrans('ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz'))); i = j
        if i >= n: return out
        if t[i] != '.': return None
        i += 1
def papel_v3(t):
    cs = componentes(t)
    return None if cs is None else PAPEIS.get(cs[-1], 'DESCONHECIDO')
# ---------- predicados de FORMA (NAO_DOBRAVEL) por motivo ----------
FUNC_SEM_PAR = r'\b(current_user|session_user|current_role|current_schema|current_catalog|user)\b'
def forma(motivo, e):
    a, v, err = pg(f'select {e}')
    if motivo == 'variavel': return (not a) and ('does not exist' in err or 'there is no parameter' in err)
    if motivo == 'erro_pg': return not a
    if motivo == 'nulo': return pg(f'select ({e}) is null')[1] == 't'
    if motivo == 'funcao_fora_da_lista':
        m = re.match(r'\s*([A-Za-z_][\w.]*)\s*\(', e); return bool(m) and m.group(1).lower() not in ('concat', 'concat_ws', 'pg_catalog.concat', 'pg_catalog.concat_ws', 'chr')
    if motivo == 'tipo_nao_texto': return bool(re.search(r'[(,]\s*(-?\d+(\.\d+)?|true|false)\s*[,)]', e, re.I))
    if motivo == 'cast_restrito':
        return any(not (t.lower() in ('text', 'varchar') and not tm) for t, tm in re.findall(r'::\s*([A-Za-z_]\w*)\s*(\(\s*\d+\s*\))?', e))
    if motivo == 'variadic': return bool(re.search(r'\bvariadic\b', e, re.I))
    if motivo == 'collate': return bool(re.search(r'\bcollate\b', e, re.I))
    if motivo == 'qualificado_fora':
        return any(sch.lower() != 'pg_catalog' for sch in re.findall(r'\b([A-Za-z_]\w*)\.concat(?:_ws)?\s*\(', e))
    if motivo == 'subconsulta': return bool(re.search(r'\(\s*select\b', e, re.I))
    if motivo == 'funcao_sem_parenteses': return bool(re.search(FUNC_SEM_PAR, e, re.I))
    return False
def esqueleto(nome):
    a, v, _ = pg("select regexp_replace(normalize(" + q(nome) + ", NFD), '([A-Za-z])[\\u0300-\\u036F]+', '\\1', 'g')")
    return v if a else None
# sombra E1 aprovada: tokens, G5 e segmentos dinâmicos, numa consulta só
ent = []
for m in M:
    e = m['entrada'] if m['componente'] in ('POS', 'DIN') else 'select ' + m['entrada']
    ent.append((m['id'], e, None, 'sql'))
fim = """select r.id, r.portoes,
  (select string_agg(t.tipo || chr(31) || t.tok, chr(30) order by t.n) from sb_tok t where t.id = r.id and t.modo = 'on'
     and t.tipo in ('identificador', 'ident_aspas', 'ident_unicode', 'literal')) as toks,
  exists (select 1 from sb_seg_din g where g.id = r.id and g.modo = 'on') as dinamico
from sb_resultado r order by r.id"""
E1 = {r['id']: r for r in linhas(roda(consulta(ent, SB, fim), 'on')[0])}
res = []
def regista(m, conf, ok, nota=''):
    res.append((m['id'], m['componente'], conf, 'OK' if ok is True else 'FALHA' if ok is False else 'SEM_CONFERENCIA', nota))
for m in M:
    comp, esp, e1 = m['componente'], m['esperado'], E1[m['id']]
    for conf in m['conferencia'].split('+'):
        if conf == 'PG_VALOR':
            scs = m['contexto'].split('=')[1] if m['contexto'].startswith('scs=') else 'on'
            a, v, _ = pg(f"select to_json(({m['entrada']})::text)", scs); regista(m, conf, a and json.loads(v) == json.loads(esp))
        elif conf == 'PG_REJEITA': regista(m, conf, not pg(f"select {m['entrada']}", m['contexto'].split('=')[1])[0])
        elif conf == 'PG_TIPO_BIT': regista(m, conf, pg(f"select pg_typeof({m['entrada']})")[1] == 'bit')
        elif conf == 'E1_G5_E_PG_ACEITA': regista(m, conf, pg(f"select {m['entrada']}")[0] and 'G5' in e1['portoes'].split(','))
        elif conf == 'E1_G5': regista(m, conf, 'G5' in e1['portoes'].split(','))
        elif conf == 'V3_NOME?':
            if m['entrada'] in V3: regista(m, 'V3_NOME', V3[m['entrada']] == esp)
            else: regista(m, 'NENHUMA', None, 'nome novo (não está no v3)')
        elif conf == 'PG_ESQUELETO':
            sk = esqueleto(m['entrada'])
            if sk is None: regista(m, conf, False, 'o PostgreSQL recusou normalize/regexp_replace')
            else:
                asc = all(ord(ch) < 128 for ch in sk)
                if esp == 'AMBIGUO': regista(m, conf, not asc, 'esqueleto com caractere fora do ASCII' if not asc else 'esqueleto ASCII: ' + sk)
                else:
                    ctx = m['contexto'][len('esqueleto='):] if m['contexto'].startswith('esqueleto=') else None
                    ok = asc and sk == ctx and (sk not in V3 or V3[sk] == esp)
                    regista(m, conf, ok, f'esqueleto {sk}' + (f'; no v3: {V3[sk]}' if sk in V3 else '; fora do v3 (classe não conferida, só o esqueleto)'))
        elif conf == 'LISTA_V3':
            pv = papel_v3(m['entrada']); pe = esp.split(';')[0].split(' (')[0].strip()
            if pv is None: regista(m, conf, None, 'nome não analisável sem decodificação')
            else: regista(m, conf, pv == pe, f'lista exata do v3: {pv}')
        elif conf == 'E1_LEX':
            toks = [x.split(chr(31), 1) for x in (e1['toks'] or '').split(chr(30)) if x]
            alvo = m['contexto']
            norm = lambda tp, tk: tk.lower() if tp == 'identificador' else tk
            achou = any(norm(tp, tk) == (alvo.lower() if not alvo.startswith(('"', "'", 'U&')) else alvo) for tp, tk in toks)
            regista(m, conf, (not achou) if esp == 'NAO_IDENTIFICADOR' else achou)
        elif conf == 'E1_SEGMENTO_DINAMICO': regista(m, conf, e1['dinamico'] == 't')
        elif conf == 'E1_SEM_SEGMENTO': regista(m, conf, e1['dinamico'] == 'f', 'a E1 aprovada não vê segmento dinâmico aqui')
        elif conf in ('PUBLICADO', 'PUBLICADO_DIVERGE'):
            cand = None
            if comp == 'ALIN':
                cand = m['contexto'][len('candidata='):]; cand = None if cand == 'NULL' else cand
            ok, nota = confere_publicado(conf, comp, ref_de(m['origem']), m['entrada'], cand, REG)
            regista(m, conf, ok, nota)
        elif conf == 'FORMA':
            mot = m['contexto'][len('motivo='):] if m['contexto'].startswith('motivo=') else None
            if mot is None: regista(m, conf, None, 'motivo não declarado')
            else: regista(m, conf, forma(mot, m['entrada']), 'motivo ' + mot)
        else: regista(m, 'NENHUMA', None)
# defeito da revisão 1, medido no material publicado: candidatas = saídas de OUTROS registros, para cada caso PUBLICADO do ALIN
cruz_total = cruz_ok_novo = cruz_ok_antigo = 0
for m in M:
    if m['componente'] == 'ALIN' and m['conferencia'] == 'PUBLICADO':
        ref = ref_de(m['origem'])
        for r in REG:
            if (r['id'], r['grupo']) == ref: continue
            for out in instrucoes(r['obtido']):
                if out == m['contexto'][len('candidata='):]: continue  # saída idêntica em outro registro não é "outra saída"
                cruz_total += 1
                cruz_ok_novo += confere_publicado('PUBLICADO', 'ALIN', ref, m['entrada'], out, REG)[0] is True
                cruz_ok_antigo += regra_antiga_alin(m['entrada'], out, REG)
# conferências globais
glob = [('ids únicos', len({m['id'] for m in M}) == len(M)), ('codificação do banco local = UTF8', pg('show server_encoding')[1] == 'UTF8'),
        ('4 FN da revisão E1 presentes (DIN)', all(any(('FN ' + k) in m['justificativa'] for m in M) for k in ('C03', 'C24', 'C06', 'C11'))),
        ('5 conflitos do G6 presentes (DIN)', all(any(('conflito G6 ' + k) in m['justificativa'] for m in M) for k in ('C07', 'C17', 'T18', 'F05', 'R30'))),
        ('PAPEL tem casos adversariais', any(m['componente'] == 'PAPEL' and m['natureza'] == 'adversarial' for m in M))]
glob += [('autoteste do pareamento: ' + n, ok) for n, ok in AUTO]
glob += [(f'cruzamento no material publicado: {cruz_total} saídas de outros registros como candidata; aprovadas pela regra nova: {cruz_ok_novo}', cruz_total > 0 and cruz_ok_novo == 0),
         (f'cruzamento: a regra antiga (revisão 1) aprovaria {cruz_ok_antigo} de {cruz_total} (defeito confirmado)', cruz_ok_antigo > 0)]
open('resultado-verificacao-e2.tsv', 'w', encoding='utf-8').write(
    'id\tcomponente\tconferencia\tresultado\tnota\n' + ''.join('\t'.join(r) + '\n' for r in res))
por = collections.defaultdict(collections.Counter); casos = collections.Counter(m['componente'] for m in M)
com_conf = collections.defaultdict(set)
for i, comp, conf, r, _ in res:
    por[comp][r] += 1
    if r != 'SEM_CONFERENCIA': com_conf[comp].add(i)
nat = collections.defaultdict(collections.Counter)
for m in M: nat[m['componente']][m['natureza']] += 1
# tabela-conferencias-e2.md: gerada só do resultado (o DESENHO-E2.md embute este arquivo sem edição manual)
tipos = collections.defaultdict(collections.Counter)
for i, comp, conf, r, _ in res: tipos[(conf, comp)][r] += 1
T = ['| Componente | Casos especificados | Positivos | Negativos | Adversariais | Casos com conferência executável | Conferências OK | Falhas | Casos sem conferência executável |',
     '|---|---|---|---|---|---|---|---|---|']
for comp in sorted(casos):
    T.append(f"| {comp} | {casos[comp]} | {nat[comp]['positivo']} | {nat[comp]['negativo']} | {nat[comp]['adversarial']} | {len(com_conf[comp])} | {por[comp]['OK']} | {por[comp]['FALHA']} | {casos[comp] - len(com_conf[comp])} |")
ncc = sum(len(v) for v in com_conf.values())
T.append(f"| **Total** | **{len(M)}** | **{sum(n['positivo'] for n in nat.values())}** | **{sum(n['negativo'] for n in nat.values())}** | **{sum(n['adversarial'] for n in nat.values())}** | **{ncc}** | **{sum(p['OK'] for p in por.values())}** | **{sum(p['FALHA'] for p in por.values())}** | **{len(M) - ncc}** |")
T += ['', '| Conferência | Componente | OK | FALHA | SEM_CONFERENCIA |', '|---|---|---|---|---|']
for (conf, comp) in sorted(tipos):
    t = tipos[(conf, comp)]; T.append(f"| `{conf}` | {comp} | {t['OK']} | {t['FALHA']} | {t['SEM_CONFERENCIA']} |")
T += ['', f'Testes de comportamento da E2 executados: **0** (código da E2 inexistente). Conferências globais: {len(glob)}, '
      f'das quais {len(AUTO)} autotestes do pareamento PUBLICADO e 2 de cruzamento no material publicado.']
open('tabela-conferencias-e2.md', 'w', encoding='utf-8').write('\n'.join(T) + '\n')
print('Testes de comportamento da E2 executados: 0 (código da E2 inexistente; todos pendentes).')
print('componente  casos_especificados  casos_com_conferencia_executavel  conferencias_OK  FALHA  casos_sem_conferencia')
for comp in sorted(casos):
    print(f"{comp:10s}  {casos[comp]:19d}  {len(com_conf[comp]):32d}  {por[comp]['OK']:15d}  {por[comp]['FALHA']:5d}  {casos[comp] - len(com_conf[comp]):21d}")
tot_ok = sum(p['OK'] for p in por.values()); tot_f = sum(p['FALHA'] for p in por.values())
print(f"TOTAL       {len(M):19d}  {ncc:32d}  {tot_ok:15d}  {tot_f:5d}  {len(M) - ncc:21d}")
for n, ok in glob: print(('OK    ' if ok else 'FALHA ') + n)
fal = [r for r in res if r[3] == 'FALHA'] + [n for n, ok in glob if not ok]
for f in fal: print('FALHA', f)
sys.exit(1 if fal else 0)
