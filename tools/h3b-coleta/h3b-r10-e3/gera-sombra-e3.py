# Gera a sombra E3 do R10 (regras R1–R9 sobre a E1+E2, só observação) a partir do gerador em gerador/:
#   sombra-e3.base.sql  = só as CTEs da E3 (sb3_*), para leitura e revisão;
#   sombra-e3.sql       = sombra-e2-impl.sql (E1 + E2, byte a byte) + as CTEs da E3.
# A E1, a E2 e a R9 não mudam: o gerador confere o SHA-256 do sombra-e2-impl.sql aprovado e só acrescenta depois dele.
# O gerador da E3 também copia, com nomes trocados, o lexer da E1 (sb3c_*) e o alinhamento [A] da E2 (sb3a_*), para
# alinhar a projeção montada (§7.2 do desenho, DV-03); E1 e E2 continuam intactas.
#
# Uso: python3 -I -B gera-sombra-e3.py [saida-base] [saida-completa]
import hashlib, os, re, sys

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(AQUI, 'gerador'))
import e3_campo  # noqa: E402

E2SQL = os.path.join(os.path.dirname(AQUI), 'h3b-r10-e2', 'sombra-e2-impl.sql')
E2SHA = 'a82848db5553d1b46bd0e9472291e71bc49131760fecda352eaa93b8a8f6c47b'

CABECALHO = """
-- ===== SOMBRA R10 · E3: REGRAS R1–R9 SOBRE A E1+E2 (decisão por literal, cessão do G6/G6c, decisão combinada) =====
-- Acrescentada depois das CTEs da E1 e da E2 aprovadas, que não são alteradas. Lê sb_ent, sb_sig3, sb_resultado,
-- sb_lim, sb2_anot e, na cópia renomeada do alinhamento, as CTEs internas da E2 que o [A] já lia.
-- Produz sb3_l (decisão por literal e leitura) e sb3_campo (decisão combinada por campo). Só diagnóstico: nada aqui
-- altera a R9, sb_diag, sb_resultado nem sb2_anot.
-- Somente SELECT; sem DDL, extensão ou função criada; dobra de caixa só ASCII por translate; subconsultas derivadas
-- com "offset 0" (barreira do planejador).
"""


class Estatica(Exception):
    pass


def _sem_literais(s):
    """código sem literais e comentários (para a leitura estática)"""
    out, i, n = [], 0, len(s)
    while i < n:
        c = s[i]
        if c == "'":
            esc = i > 0 and s[i - 1] in 'Ee' and (i < 2 or not (s[i - 2].isalnum() or s[i - 2] == '_'))
            j = i + 1
            while True:
                if j >= n: raise Estatica('literal aberto')
                if esc and s[j] == '\\': j += 2; continue
                if s[j] == "'":
                    if j + 1 < n and s[j + 1] == "'": j += 2; continue
                    break
                j += 1
            out.append("''"); i = j + 1; continue
        if s.startswith('--', i):
            j = s.find('\n', i); i = n if j < 0 else j; continue
        out.append(c); i += 1
    return ''.join(out)


def estatica(sql):
    cod = _sem_literais(sql)
    for proib in (r'\blower\s*\(', r'\bupper\s*\(', r'\binitcap\s*\(', r'\bcreate\s', r'\bdrop\s', r'\balter\s',
                  r'\binsert\s+into\b', r'\bupdate\s+\w+\s+set\b', r'\bdelete\s+from\b', r'\bcopy\s', r'\bdo\s+\$',
                  r'\bpg_read', r'\bdblink', r'\blo_', r'\bpg_sleep', r'\bcurrent_setting\s*\('):
        if re.search(proib, cod, re.I): raise Estatica('proibido: ' + proib)
    # set_config só aparece como texto de nome de função comparado (e.fn[...] = 'set_config'), nunca chamado
    if re.search(r'\bset_config\s*\(', cod, re.I): raise Estatica('chamada de set_config')
    if '\\' in cod: raise Estatica('barra invertida fora de literal')


def gera():
    e2 = open(E2SQL, encoding='utf-8').read()
    if hashlib.sha256(e2.encode()).hexdigest() != E2SHA:
        raise SystemExit('sombra-e2-impl.sql não é o aprovado')
    e3 = e3_campo.E3().strip()
    estatica(e3)
    base = CABECALHO.lstrip('\n') + e3 + '\n'
    assert e2.endswith(')\n'), 'fim inesperado da E2'
    completo = e2.rstrip('\n') + ',\n' + CABECALHO + e3 + '\n'
    assert completo.startswith(e2.rstrip('\n'))
    return base, completo


if __name__ == '__main__':
    sb = sys.argv[1] if len(sys.argv) > 1 else os.path.join(AQUI, 'sombra-e3.base.sql')
    sc = sys.argv[2] if len(sys.argv) > 2 else os.path.join(AQUI, 'sombra-e3.sql')
    try:
        base, completo = gera()
    except Estatica as e:
        sys.exit('leitura estática: ' + str(e))
    open(sb, 'w', encoding='utf-8').write(base)
    open(sc, 'w', encoding='utf-8').write(completo)
    for p, t in ((sb, base), (sc, completo)):
        print(os.path.basename(p), hashlib.sha256(t.encode()).hexdigest(), len(t.encode()), 'bytes')
