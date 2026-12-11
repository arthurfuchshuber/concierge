# Embute no REVISAO2-CORRECAO-F1F2.md a tabela do plano (plano-linha-de-base.md, gerada) e a tabela de hashes dos
# arquivos de entrada da correção (casos, modelos, ferramentas). Rodar antes do commit de conteúdo.
import hashlib, re
D = 'REVISAO2-CORRECAO-F1F2.md'
ARQ = ['casos-correcao-f1f2.tsv', 'casos-correcao-f1f2-ap2.tsv', 'CONGELAMENTO-F1F2.md', 'gera-casos-f1f2.py', 'gera-casos-ap2.py',
       'pc1r2_ref.py', 'emula_pc1r2.py', 'verifica-correcao-f1f2.py', 'fuzz-estrutura-pc1r2.py', 'mede-f2-r9.py', 'mede-pc1r2.py',
       'linha-de-base-r9.sh', 'gera-plano-linha-de-base.py', 'supersede-pc1-proposto.tsv']
h = lambda f: hashlib.sha256(open(f, 'rb').read()).hexdigest()
t = open(D, encoding='utf-8').read()
plano = open('plano-linha-de-base.md', encoding='utf-8').read().rstrip('\n')
t = re.sub(r'<!-- PLANO -->.*?<!-- /PLANO -->|<!-- PLANO -->', lambda m: '<!-- PLANO -->\n' + plano + '\n<!-- /PLANO -->', t, flags=re.S)
tab = '| arquivo | sha256 |\n|---|---|\n' + ''.join(f'| `{f}` | {h(f)} |\n' for f in ARQ)
t = re.sub(r'<!-- HASHES -->.*?<!-- /HASHES -->|<!-- HASHES -->', lambda m: '<!-- HASHES -->\n' + tab + '<!-- /HASHES -->', t, flags=re.S)
open(D, 'w', encoding='utf-8').write(t)
