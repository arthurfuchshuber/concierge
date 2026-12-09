# Sobreposição PROPOSTA do supersede da família R30 (D-E3-4, revisão corretiva 3). NÃO é supersede aprovado nem
# publicado: vale só como proposta para a auditoria independente. O oráculo v4 (oraculo-r10-v4.tsv) NÃO é alterado;
# a sobreposição é aplicada em memória, linha a linha, e só quando TODAS as condições abaixo valem.
#
# Condições cumulativas (falha fechada; qualquer uma falsa → a linha do oráculo vale como está e o conflito continua):
#   S1 a chave está na lista FECHADA da família em supersede-e3-proposto.tsv (R30#r8-complemento, Q12#r8, T12#r7);
#      nenhuma regra lexical acrescenta chave nova
#   S2 o SHA-256 da entrada é o registrado na lista (a linha é a mesma que foi analisada)
#   S3 o oráculo aceita só MASCARADO (o conflito existe) e deve_sumir não é vazio
#   S4 evidência lexical presente e igual nas 4 leituras (sessão scs on/off × leitura léxica on/off da E1 aprovada)
#   S5 critério lexical: instrução EXECUTE (não EXECUTE FUNCTION/PROCEDURE) cujo operando contém literal ou format(...),
#      e algum literal do operando contém fragmento sb_frag (o mesmo predicado OPQ da projeção real, §6.3)
#   S6 a evidência declarada na lista é idêntica à medida (tipo de operando e fragmentos)
#   S7 motivo da projeção da E3 declarado ⊆ {G6, G6c, U/G9}, contendo G6c (o OPQ medido em S5 é G6c) e classe
#      projetada OMITIDO
# Efeito: classes aceitas MASCARADO|OMITIDO; deve_sumir continua obrigatório nas duas; deve_permanecer só se a classe
# obtida for MASCARADO (o avaliador C2 da v5 já aplica deve_permanecer só ao MASCARADO). Contrato de entrada, integridade
# e modo seguem o avaliador da v5 sem mudança.
import hashlib, re
LIT = ('literal', 'literal_dolar')
MOTIVOS = {'G6', 'G6c', 'U/G9'}
CLASSES = 'MASCARADO|OMITIDO'
APLICA_DP = 'só se a classe obtida for MASCARADO'
def sha(t): return hashlib.sha256(t.encode('utf-8')).hexdigest()
def carrega_frag(sombra_sql):
    fr = re.search(r'sb_frag\(f\) as \(values(.*?)\)\),\s*sb_frag_comp\(f\) as \(values(.*?)\)\),\s*sb_lit', sombra_sql, re.S)
    f = re.findall(r"\('([a-z]+)'", fr.group(1) + fr.group(2)); assert len(f) == 30, len(f); return f
def norm(tok):
    m = re.match(r"^(?:[EeNnBbXx]|[Uu]&)?'(.*)'$", tok, re.S) or re.match(r'^\$[^$]*\$(.*)\$[^$]*\$$', tok, re.S)
    return re.sub('[^a-z0-9]', '', (m.group(1) if m else '').lower())
def frags(tok, FRAG):
    n = norm(tok); return sorted(f for f in FRAG if f in n or (len(n) >= 3 and n in f))
def execucoes(toks, FRAG):
    """toks: [(tipo, token)] significativos de UMA leitura. Devolve uma tupla por EXECUTE de SQL dinâmico:
    (tipo_operando, tem_literal, tem_format, fragmentos)."""
    out = []
    for k, (tp, t) in enumerate(toks):
        if tp != 'identificador' or t.lower() != 'execute': continue
        if k + 1 < len(toks) and toks[k + 1][1].lower() in ('function', 'procedure'): continue
        j = k + 1; op = []
        while j < len(toks) and toks[j][1] != ';': op.append(toks[j]); j += 1
        tem_lit = any(x[0] in LIT for x in op)
        tem_fmt = any(x[0] == 'identificador' and x[1].lower() == 'format' and i + 1 < len(op) and op[i + 1][1] == '(' for i, x in enumerate(op))
        fr = sorted({f for x in op if x[0] in LIT for f in frags(x[1], FRAG)})
        tipo = 'format' if tem_fmt else 'concatenacao' if any(x[1] == '||' for x in op) else 'literal' if tem_lit else 'outro'
        out.append((tipo, tem_lit, tem_fmt, tuple(fr)))
    return tuple(out)
def evidencia(leituras):
    """leituras: {(sessão, leitura): execucoes}. Devolve a evidência canônica (str) ou None se ausente/divergente."""
    if len(leituras) != 4: return None
    v = set(leituras.values())
    if len(v) != 1: return None
    ex = [e for e in v.pop() if (e[1] or e[2]) and e[3]]
    if not ex: return ''
    return ';'.join(f"operando={e[0]},fragmentos={'+'.join(e[3])}" for e in ex)
def criterio_lexico(ev): return bool(ev)
def sobreposicao(o, S, EV, pular=()):
    """o: linha do oráculo; S: {chave: linha da lista proposta}; EV: {chave: evidência canônica ou None}.
    Devolve (aplica, motivo). `pular` existe só para os mutantes do verificador."""
    s = S.get(o.get('chave'))
    if s is None: return False, 'S1:chave_fora_da_lista'
    if 'S2' not in pular and s.get('sha256_entrada') != sha(o.get('entrada') or ''): return False, 'S2:impressao_divergente'
    if 'S3' not in pular:
        if o.get('esperado_vigente') != 'MASCARADO': return False, 'S3:sem_conflito_so_mascarado'
        if not [x for x in (o.get('deve_sumir_vigente') or '').split('||') if x]: return False, 'S3:deve_sumir_vazio'
    ev = EV.get(o.get('chave'))
    if 'S4' not in pular and ev is None: return False, 'S4:sem_evidencia_ou_leituras_divergentes'
    if 'S5' not in pular and not criterio_lexico(ev): return False, 'S5:criterio_lexico_falso'
    if 'S6' not in pular and s.get('evidencia_lexica') != ev: return False, 'S6:evidencia_declarada_divergente'
    if 'S7' not in pular:
        mot = set(filter(None, (s.get('motivo_projecao_e3') or '').split('+')))
        if not mot or not mot <= MOTIVOS or 'G6c' not in mot: return False, 'S7:motivo_invalido'
        if s.get('classe_projetada_e3') != 'OMITIDO': return False, 'S7:projecao_nao_omitida'
    return True, 'sobreposicao_proposta'
def avalia(V5, o, obtido, integridade, modo, S, EV, pular=(), classes=CLASSES, aplica_dp=APLICA_DP):
    """Avaliação C2 (v5) com a sobreposição proposta. Devolve (aprovado, classe, motivos, aplica, motivo_sobreposicao)."""
    ap, mot = sobreposicao(o, S, EV, pular)
    if ap:
        o = dict(o); o['esperado_vigente'] = classes; o['aplica_deve_permanecer'] = aplica_dp
    a, c, m = V5.avalia(o, obtido, integridade, modo)
    return a, c, m, ap, mot
