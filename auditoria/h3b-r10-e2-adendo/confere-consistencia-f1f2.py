# Consistência documento × artefatos da correção F-1/F-2 (lê os arquivos versionados). Saída: lista de conferências.
import csv, hashlib, json, re, subprocess, sys
csv.field_size_limit(10**9)
D = open('REVISAO2-CORRECAO-F1F2.md', encoding='utf-8').read(); ok = True
h = lambda f: hashlib.sha256(open(f, 'rb').read()).hexdigest()
def c(nome, cond):
    global ok; ok &= bool(cond); print(('OK   ' if cond else 'FALHA'), nome)
import os
AUD = os.environ['AUD']
c('C1 oráculo v4 inalterado', h(f'{AUD}/h3b-r10-desenho-v4/oraculo-r10-v4.tsv') == 'a74585581f4a49154e749d1771abb07a32cf9410378b48f391a23c9751e107eb')
c('C2 casos = CONGELAMENTO', h('casos-correcao-f1f2.tsv') in open('CONGELAMENTO-F1F2.md').read() and h('casos-correcao-f1f2-ap2.tsv') in open('CONGELAMENTO-F1F2.md').read())
c('C3 plano embutido = plano gerado', open('plano-linha-de-base.md', encoding='utf-8').read().rstrip('\n') in D)
tab = re.findall(r'^\| `([^`]+)` \| ([0-9a-f]{64}) \|$', D, re.M)
c(f'C4 tabela de hashes ({len(tab)}) confere', len(tab) == 14 and all(h(f) == s for f, s in tab))
v = subprocess.run(['git', 'show', '4c24a72:auditoria/h3b-r10-e2-adendo/supersede-pc1-proposto.tsv'], capture_output=True, text=True).stdout
c('C5 supersede-pc1-proposto.tsv = 4c24a72', v == open('supersede-pc1-proposto.tsv', encoding='utf-8').read())
SUP = sorted(r['chave'] for r in csv.DictReader(open('supersede-pc1-proposto.tsv', encoding='utf-8'), delimiter='\t'))
J = json.load(open('resultado-pc1r2.json'))
c('C6 supersedes remedidos = os 7 (M2 e I2)', all(sorted(J['supersede_necessario'][n]) == SUP for n in ('M2', 'I2')) and len(SUP) == 7)
DS = list(csv.DictReader(open('resultado-pc1r2-deve-sumir.tsv', encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
c('C7 deve_sumir: 28 linhas, nenhum segredo, todas aprovam', len(DS) == 28 and all(r['segredo'] == 'nenhum segredo na saída' and r['c2_com_supersede'] == 'aprova' for r in DS) and '28 de 28' in D)
F = list(csv.DictReader(open('resultado-f2-r9.tsv', encoding='utf-8'), delimiter='\t', quoting=csv.QUOTE_NONE))
ms = [r for r in F if r['estado_pc1r'] == 'MASCARADO_PC1']
ex0 = sum(r['extra_4c24a72'] not in ('0', 'None') for r in F if r['sessao'] == 'on')
c('C8 F-2: EXTRA=0 em todo MASCARADO; antigo 12 de 43; I2 43 de 43; PERDA 0', len(F) == 86 and all(r['extra'] == '0' for r in ms)
  and ex0 == 12 and sum(r['confere_i2'] == 'OK' for r in F) == 86 and all(r['perda'] in ('0', 'None') for r in F)
  and sum(r['confere'] == 'OK' for r in F if r['sessao'] == 'on') == 41 and '12 de 43' in D and '41 de 43' in D)
R = open('resumo-correcao-f1f2.txt', encoding='utf-8').read()
c('C9 resumo do modelo citado', "confere 60, falha 1 ['F1-17']" in R and 'PA30 mesma decisão 30/30' in R and 'perde delimitador em 10 casos' in R and '60 conferem' in D)
Z = open('resultado-fuzz-estrutura.txt', encoding='utf-8').read()
c('C10 números do fuzz citados', all(x.replace('.', '') in Z.replace('.', '') and x in D for x in ('11.419', '4.691', '12.496', '7.716', '5.946')) and 'textos 168312' in Z and '168.312' in D)
L = open('resultado-linha-de-base-r9.tsv', encoding='utf-8').read()
c('C11 linha de base: suíte 747/747, 0 de 55 em 8 saídas, R9A e corpus SIM', L.count('aprovado=True 747/747') == 2 and L.count('presentes: 0 de 55') == 8
  and all(re.search(rf'^{re.escape(n)}\t(on|off)\t\d+\t[0-9a-f]+\t[0-9a-f]+\tSIM', L, re.M) for n in ('corpus-r9 (inspecao-repositorio.sql)', 'R9A armazenadas-r9', 'R9A funcoes-r9', 'bloco1 (t9, fixture)', 'bloco2 (t9, fixture)')))
c('C12 E2 declarada REPROVADA e não independente', 'continua REPROVADA' in D and '**não** é' in D)
sys.exit(0 if ok else 1)
