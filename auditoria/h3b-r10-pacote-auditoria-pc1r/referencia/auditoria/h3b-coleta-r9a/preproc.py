import re,sys
def pre(t):
    t=re.sub(r'(?i)create\s+extension\s+if\s+not\s+exists\s+(pg_cron|pg_net|vector)[^;]*;', r'-- [stub] extensão \1 indisponível localmente;', t)
    t=re.sub(r'(?i)\b(?:public\.|extensions\.)?vector\(\d+\)', 'public.vector', t)
    t=re.sub(r'(?i)\bextensions\.vector\b', 'public.vector', t)
    t=re.sub(r'(?i)create\s+index[^;]*using\s+hnsw[^;]*;', '-- [stub] índice hnsw removido;', t)
    return t
sys.stdout.write(pre(open(sys.argv[1]).read()))
