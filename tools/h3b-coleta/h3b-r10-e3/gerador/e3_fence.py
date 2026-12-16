# Barreira de otimização: "offset 0" em toda subconsulta derivada (após FROM/JOIN/LATERAL), para o planejador não
# achatar a subconsulta e duplicar as expressões caras a cada referência das colunas.
import re
def _skip_str(s, i):
    """s[i] == "'": devolve índice após o literal"""
    esc = i > 0 and s[i - 1] in 'Ee' and (i < 2 or not (s[i - 2].isalnum() or s[i - 2] == '_'))
    j = i + 1
    while j < len(s):
        c = s[j]
        if esc and c == '\\': j += 2; continue
        if c == "'":
            if j + 1 < len(s) and s[j + 1] == "'": j += 2; continue
            return j + 1
        j += 1
    raise ValueError('literal aberto')
def e3_fence(s):
    # 1ª passada: pares de parênteses (fora de literais e comentários)
    match = {}; st = []; i = 0; n = len(s)
    while i < n:
        c = s[i]
        if c == "'": i = _skip_str(s, i); continue
        if c == '-' and s.startswith('--', i): i = s.index('\n', i); continue
        if c == '(': st.append(i)
        elif c == ')': match[st.pop()] = i
        i += 1
    assert not st
    ins = []
    for o, c in match.items():
        if not re.match(r'\((select|with)\b', s[o:o + 8]): continue
        pre = s[max(0, o - 12):o]
        if not re.search(r'\b(from|join|lateral)\s*$', pre): continue
        inner = s[o + 1:c]
        if re.search(r'\boffset\s+0\s*$', inner): continue
        ins.append(c)
    for c in sorted(ins, reverse=True):
        s = s[:c] + ' offset 0' + s[c:]
    return s
