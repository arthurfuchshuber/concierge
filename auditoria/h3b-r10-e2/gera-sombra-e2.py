# Gera sombra-e2.sql = sombra-e1.sql da E1 aprovada (byte a byte, conferida por SHA-256) + CTEs da E2
# (sombra-e2.base.sql), com o léxico de lexico-e2.tsv em VALUES e o lexer da candidata do alinhamento copiado do
# lexer da E1 (sombra-e1.base.sql, CTEs sb_tag..sb_tok) só com os nomes trocados para sb2c_*.
# Leitura estática (CE14), sobre o código da E2 sem comentários: nenhum literal comum ('...') com barra invertida;
# sem lower/upper/initcap, DDL, DML, COPY, DO, criação de função ou extensão; toda ocorrência de chr(, convert_from(,
# normalize( e de cast numérico (::int, ::bigint, ::bit) está dentro de uma expressão CASE (guarda sobre o dado).
# Uso: python3 gera-sombra-e2.py [base.sql] [saida.sql]
import csv, hashlib, os, re, sys
AQUI = os.path.dirname(os.path.abspath(__file__))
E1 = os.path.join(AQUI, '..', 'h3b-r10-e1')
class Estatica(Exception): pass
def _sem_literais(txt):
    """Remove comentários -- e o conteúdo dos literais (comuns e E''); devolve o código e confere barra invertida."""
    out, k, n = [], 0, len(txt)
    while k < n:
        if txt.startswith('--', k):
            j = txt.find('\n', k); k = n if j < 0 else j; continue
        if txt[k] == "'":
            e = k > 0 and txt[k - 1] in 'Ee' and (k < 2 or not (txt[k - 2].isalnum() or txt[k - 2] == '_'))
            j = k + 1
            while True:
                if txt[j] == '\\' and e: j += 2; continue
                if txt[j] == "'" and j + 1 < n and txt[j + 1] == "'": j += 2; continue
                if txt[j] == "'": break
                j += 1
            if not e and '\\' in txt[k:j]: raise Estatica('literal comum com barra invertida: ' + txt[k:j][:80])
            out.append("''"); k = j + 1; continue
        out.append(txt[k]); k += 1
    return ''.join(out)
def estatica(b2):
    cod = _sem_literais(b2)
    for proib in (r'\blower\s*\(', r'\bupper\s*\(', r'\binitcap\s*\(', r'\bcreate\s', r'\bdrop\s', r'\balter\s',
                  r'\binsert\s+into\b', r'\bupdate\s+\w+\s+set\b', r'\bdelete\s+from\b', r'\bcopy\s', r'\bdo\s+\$',
                  r'\bset_config\s*\(', r'\bpg_read', r'\bdblink', r'\blo_'):
        if re.search(proib, cod, re.I): raise Estatica('proibido: ' + proib)
    prof, achados = 0, []
    for m in re.finditer(r'\bcase\b|\bend\b|\bchr\s*\(|\bconvert_from\s*\(|\bnormalize\s*\(|::\s*(?:int|bigint|bit)\b', cod, re.I):
        t = m.group(0).lower()
        if t == 'case': prof += 1
        elif t == 'end': prof -= 1
        else:
            linha = cod.count('\n', 0, m.start()) + 1
            achados.append((t.replace(' ', ''), linha, prof > 0))
            if prof <= 0: raise Estatica('fora de CASE: %s (linha %d)' % (t, linha))
    return achados
def gera(b2):
    s1 = open(os.path.join(E1, 'sombra-e1.sql'), encoding='utf-8').read()
    assert hashlib.sha256(s1.encode()).hexdigest() == '6771ac7d0195f650f053dfcace22e48c359e4117b4d92d0a067bd1476a50cb7f', 'sombra-e1.sql não é a aprovada'
    b1 = open(os.path.join(E1, 'sombra-e1.base.sql'), encoding='utf-8').read()
    lx = b1[b1.index('sb_tag as ('):b1.index('sb_rec0 as (')]
    for a, b in (('sb_tok0', 'sb2c_tok0'), ('sb_tok ', 'sb2c_tok '), ('sb_tag', 'sb2c_tag'), ('sb_pad', 'sb2c_pad'),
                 ('from sb_ent e', 'from sb2c_ent e')):
        assert a in lx, a
        lx = lx.replace(a, b)
    assert 'sb_' not in lx.replace('sb2c_', ''), 'lexer da candidata ainda referencia CTE da E1'
    L = list(csv.DictReader(open(os.path.join(AQUI, 'lexico-e2.tsv'), encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
    for r in L: assert re.fullmatch(r'[a-z0-9_]+', r['termo']) and re.fullmatch(r'[A-Z_]+', r['tipo']), r
    lex = ',\n'.join(f"  ('{r['tipo']}', '{r['termo']}')" for r in L)
    assert b2.count('@@LEXICO@@') == 1 and b2.count('@@LEXER_CANDIDATA@@') == 1
    achados = estatica(b2)
    b2 = b2.replace('@@LEXICO@@', lex).replace('@@LEXER_CANDIDATA@@', '-- lexer da E1 copiado (só nomes trocados)\n' + lx.rstrip().rstrip(','))
    _sem_literais(b2)
    fim = '-- ===== FIM DA SOMBRA E1 ====='
    assert s1.rstrip().endswith(fim)
    out = s1.rstrip()[:-len(fim)].rstrip() + ',\n' + fim + '\n' + b2.rstrip().rstrip(',') + '\n'
    assert out.startswith(s1.rstrip()[:-len(fim)].rstrip())
    return out, len(L), achados
if __name__ == '__main__':
    base = sys.argv[1] if len(sys.argv) > 1 else os.path.join(AQUI, 'sombra-e2.base.sql')
    saida = sys.argv[2] if len(sys.argv) > 2 else os.path.join(AQUI, 'sombra-e2.sql')
    try:
        out, nl, achados = gera(open(base, encoding='utf-8').read())
    except Estatica as e:
        sys.exit('leitura estática: ' + str(e))
    open(saida, 'w', encoding='utf-8').write(out)
    print(os.path.basename(saida), hashlib.sha256(out.encode()).hexdigest(), 'léxico', nl,
          'funções guardadas:', ', '.join('%s@%d' % (t, l) for t, l, _ in achados))
