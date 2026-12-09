# Confere as referências cruzadas a arquivos nos documentos desta pasta (revisão corretiva 1): todo nome de arquivo
# citado entre crases ou como link, com extensão de artefato, tem de existir no caminho citado (relativo a esta pasta).
# Exceções explícitas: arquivos que o documento declara como FUTUROS (criados só na implementação). Uso: python3 confere-referencias-e3.py
import os, re, sys
DOCS = ['DESENHO-E3.md', 'REGISTRO-APROVACAO-E2.md']
FUTUROS = set()  # nenhum: os nomes futuros foram eliminados do documento
pad = re.compile(r'[`(]((?:\.\./)?[A-Za-z0-9_./-]+\.(?:sh|py|tsv|md|log|sql|jsonl|csv))[`)]')
falhas = []
for d in DOCS:
    for n in sorted(set(pad.findall(open(d, encoding='utf-8').read()))):
        if n in FUTUROS: continue
        if not os.path.exists(n): falhas.append(f'{d}: {n}')
for f in falhas: print('AUSENTE', f)
print('referências conferidas;', len(falhas), 'ausentes'); sys.exit(1 if falhas else 0)
