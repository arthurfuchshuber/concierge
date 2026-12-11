# Pacote para revisão independente dirigida · pré-validação PG 17.6 · R07, C2, C3 e reconstituição

Autor: Claude. Este pacote NÃO é parecer independente, e nada aqui declara aprovação. Ele existe para que o revisor
(GPT) avalie os quatro pontos SEM depender de links: todo o código relevante vai transcrito. Branch
`auditoria/h3b-r10-e2-prevalidacao-pg17`. Nenhum arquivo anterior foi alterado: congelado, verificadores,
resultados históricos, oráculos, R9, R9A, E1 e E2 ficaram como estavam. Os arquivos novos são este pacote,
`evidencias-revisao-dirigida.py` e `resultado-evidencias-revisao-dirigida.tsv`. Essa evidência é uma execução
NOVA, de hoje; não é a 1ª execução, que se perdeu. L1 continua NÃO autorizado.

## Commits de origem

| Commit | Conteúdo |
|---|---|
| `efe942b` | Congelamento: CONGELAMENTO-PG17.md e casos-pg17.tsv, ANTES de qualquer execução no 17 |
| `be7e9fe` | Verificadores, correção do R07 e resultados. É o primeiro commit com código; a 1ª execução e as correções C2/C3 aconteceram antes dele, sem commit intermediário |
| `53aa328` | Relatório |
| `ba9f302` | Fase 1 |
| `a2b8f65` | Fase 2 |
| `b9fbeea` | Adendo e reconstituição |
| `34ad451` | Log do adendo |
| este commit | Pacote e evidência bruta |

## Hashes (sha256, 16 primeiros caracteres)

| Arquivo | Hash |
|---|---|
| casos-pg17.tsv | cdf7f196c8949b01 |
| correcao-congelamento-pg17.tsv | e11b73d464be58fe |
| verifica-casos-pg17.py | 2ddcedc72b288c7a |
| compara-lexer-16-17.py | 446027517064e6d0 |
| reconstroi-primeira-execucao.py | c33d94d7dae8a854 |
| resultado-casos-pg17.tsv | b7d32da505d7bbf5 |
| resultado-lexer-16-17.tsv | e82546e0b6102378 |
| resultado-reconstrucao-primeira-execucao.tsv | 61fba0e55fcf3aa3 |
| evidencias-revisao-dirigida.py | 39a1153d62cf4791 |
| resultado-evidencias-revisao-dirigida.tsv | 07dcfb3ed5a91a9a |

Oráculo do lexer: `../h3b-r10-e2-revisao3/oraculo_real.py` e a extensão C `pgscan` da revisão 3, intactos e conferidos
pelo SHA256SUMS daquela pasta. `O.tokens([texto], scs)` devolve, por texto, a lista
`(início, fim, código, valor, ...)` do `core_yylex`, ou `('erro', mensagem)`.

## Comandos de reprodução

Pré-requisitos:
- 16.16 no socket padrão e 17.6 em `/tmp:5437`, montados por `instala-pg17.sh`;
- as pastas irmãs da revisão 3, P6, adendo ALIN e consolidação.

Reproduzir tudo, em modo estrito (falha se qualquer resultado commitado mudar):

    AUD=... E4DIR=... REPO=... bash verifica-prevalidacao-pg17.sh

Só os quatro pontos:

    python3 -I -B verifica-casos-pg17.py /tmp/c.tsv
    AUD=... E4DIR=... python3 -I -B reconstroi-primeira-execucao.py /tmp/r.tsv
    python3 -I -B evidencias-revisao-dirigida.py /tmp/e.tsv

## Ponto 1 · R07

Entrada congelada (`casos-pg17.tsv`, efe942b):

`R07|"""select U&'\\00'"""|on|ERRO|ERRO|RECUSA_R4E|escape Unicode inválido em U&''`

Colunas: id | texto (repr Python) | scs | esperado_real_16 | esperado_real_17 | esperado_modelo | nota.

Sobreposição corretiva (`correcao-congelamento-pg17.tsv`, be7e9fe), na íntegra:

```
id	campo	congelado	corrigido	justificativa
R07	esperado_real_16;;esperado_real_17	ERRO;;ERRO	ACEITA;;ACEITA	Erro meu no congelamento: o escape Unicode de U&'' é decodificado no base_yylex do parser (parser.c, str_udeescape), não no core_yylex; o lexer real aceita nas duas versões. O modelo recusa (R4e): falha fechada, sentido seguro. Em E'' (R06) o escape é tratado no scan.l e o erro é do lexer.
```

Evidência bruta nova (`resultado-evidencias-revisao-dirigida.tsv`). Os tokens crus e a resposta do SERVIDOR
COMPLETO, com `VERBOSITY=verbose`, que mostra a função de origem do erro:

```
TOKENS_CRUS	R06	16	('erro', 'invalid Unicode escape')
TOKENS_CRUS	R06	17	('erro', 'invalid Unicode escape')
TOKENS_CRUS	R07	16	[(0, 6, 633, 'select'), (7, 14, 262, '\\00')]
TOKENS_CRUS	R07	17	[(0, 6, 649, 'select'), (7, 14, 262, '\\00')]
SERVIDOR	R06	16	ERROR:  22025: invalid Unicode escape | LINE 1: select E'\u12' | ^ | HINT:  Unicode escapes must be \uXXXX or \UXXXXXXXX. | LOCATION:  core_yylex, scan.l:714
SERVIDOR	R06	17	ERROR:  22025: invalid Unicode escape | LINE 1: select E'\u12' | ^ | HINT:  Unicode escapes must be \uXXXX or \UXXXXXXXX. | LOCATION:  core_yylex, scan.l:714
SERVIDOR	R07	16	ERROR:  42601: invalid Unicode escape | LINE 1: select U&'\00' | ^ | HINT:  Unicode escapes must be \XXXX or \+XXXXXX. | LOCATION:  str_udeescape, parser.c:492
SERVIDOR	R07	17	ERROR:  42601: invalid Unicode escape | LINE 1: select U&'\00' | ^ | HINT:  Unicode escapes must be \XXXX or \+XXXXXX. | LOCATION:  str_udeescape, parser.c:492
```

Leitura:
- R06 (`E''`) falha DENTRO do `core_yylex` (`scan.l:714`). O oráculo vê o erro.
- R07 (`U&''`) passa pelo `core_yylex` como token 262 (USCONST) e falha depois, em `str_udeescape`
  (`parser.c:492`), chamado por `base_yylex`. O oráculo chama só o `core_yylex` e por isso vê ACEITA.
- Fonte REL_17_6 (7885b94): `parser.c` linhas 152–153 e 253–254 (`case UIDENT: case USCONST:`) e 286
  (`str_udeescape(...)`).
- O erro existe no servidor, então o comando inteiro falharia. Para a R9 isso é irrelevante: o modelo recusa
  (RECUSA_R4E) e o campo é omitido, falha fechada.
- Resultado com a sobreposição: `R07|on|ACEITA|ACEITA|ACEITA|ACEITA|RECUSA_R4E|RECUSA_R4E|SIM (corretivo)|[(0, 6, 649), (7, 14, 262)]`

Limitação: a 1ª execução do R07 não está preservada. A variante C1 da reconstituição mostra o que o verificador
vigente dá sem a sobreposição: `C1 R07 on esperado 16/17/modelo=ERRO/ERRO/RECUSA_R4E obtido=ACEITA/ACEITA/RECUSA_R4E`.

## Ponto 2 · C2 (redução dos códigos > 275 a 'KW')

Código vigente (`verifica-casos-pg17.py`, be7e9fe), íntegra das linhas relevantes:

```python
19:kw = lambda tk: [(a, b, c if c <= 275 else 'KW') for a, b, c, *_ in tk]
20-COR = {r['id']: r for r in csv.DictReader(open(os.path.join(AQUI, 'correcao-congelamento-pg17.tsv'), encoding='utf-8'), delimiter='\t')}
21-L = ['id\tscs\tesperado_16\tobtido_16\tesperado_17\tobtido_17\tesperado_modelo\tobtido_modelo\tconfere\ttokens_17']; ok = True
22-for r in csv.DictReader(open(os.path.join(AQUI, 'casos-pg17.tsv'), encoding='utf-8'), delimiter='\t'):
--
29:    if r['esperado_real_16'] == 'MESMOS_TOKENS' or r['esperado_real_17'] == 'MESMOS_TOKENS':
30-        same = not isinstance(t16, tuple) and not isinstance(t17, tuple) and kw(t16) == kw(t17)
31-        c16 = c17 = 'MESMOS_TOKENS' if same else f'DIFERENTES({c16}/{c17})'
32-    if r['esperado_real_17'] == 'ACEITA_VT_ESPACO' and c17 == 'ACEITA': c17 = 'ACEITA_VT_ESPACO'
```

Casos afetados: os de expectativa `MESMOS_TOKENS` (V05–V08, R08). Tokens crus SEM redução nenhuma:

```
TOKENS_CRUS	V05	16	[(0, 6, 633, 'select'), (7, 14, 261, 'xvy')]
TOKENS_CRUS	V05	17	[(0, 6, 649, 'select'), (7, 14, 261, 'x\x0by')]
TOKENS_CRUS	V06	16	[(0, 6, 633, 'select'), (7, 12, 261, 'x\x0by')]
TOKENS_CRUS	V06	17	[(0, 6, 649, 'select'), (7, 12, 261, 'x\x0by')]
TOKENS_CRUS	V07	16	[(0, 6, 633, 'select'), (7, 8, 266, '1')]
TOKENS_CRUS	V07	17	[(0, 6, 649, 'select'), (7, 8, 266, '1')]
TOKENS_CRUS	V08	16	[(0, 6, 633, 'select'), (7, 13, 261, 'a\x0b')]
TOKENS_CRUS	V08	17	[(0, 6, 649, 'select'), (7, 13, 261, 'a\x0b')]
TOKENS_CRUS	R08	16	[(0, 6, 633, 'select'), (7, 17, 262, 'd!0061'), (18, 25, 694, 'uescape'), (26, 29, 261, '!')]
TOKENS_CRUS	R08	17	[(0, 6, 649, 'select'), (7, 17, 262, 'd!0061'), (18, 25, 713, 'uescape'), (26, 29, 261, '!')]
```

Leitura:
- Em todos, início, fim e código < 276 são iguais entre 16 e 17.
- Só mudam os números das palavras-chave: `select` 633 → 649 e `uescape` 694 → 713, por renumeração do
  `gram.h`.
- A comparação `kw()` usa só `(início, fim, código reduzido)`. Ela NÃO compara valores. V05 tem valor diferente
  (`'xvy'` no 16, porque `\v` não é escape lá, e `'x\x0by'` no 17) e mesmo assim conta como MESMOS_TOKENS. Isso
  está de acordo com a nota congelada de V05: "só o VALOR muda no 17 (0x0B), fronteiras iguais".
- A redução não altera fronteiras: ela só troca o terceiro campo de números > 275 por 'KW'.
- Sem a redução (variante C2), o verificador dá `DIFERENTES` em V05–V08 e R08.

Ponto para o revisor: na leitura do autor, o critério "fronteiras + classe" é o que a expectativa congelada
expressa. O código < 276 inclui IDENT 258, SCONST 261, USCONST 262 e ICONST 266. Valores ficam fora de propósito.

## Ponto 3 · C3 (precedência da continuação)

Código vigente (`verifica-casos-pg17.py`), função `classe` na íntegra:

```python
def classe(tk, texto):
    if isinstance(tk, tuple): return 'ERRO'
    if "'a'" in texto and "'b'" in texto:                     # casos de continuação: a continuação decide a classe
        return 'CONTINUACAO' if any(x[2] == 261 and x[3] == 'ab' for x in tk) else 'SEM_CONTINUACAO'
    if '\v' in [x[3] for x in tk]: return 'ACEITA_COM_SIMBOLO_VT'
    return 'ACEITA'
```

Entradas e expectativas congeladas:

```
V03	"""select 'a'\x0b\n'b'"""	on	SEM_CONTINUACAO	CONTINUACAO	RECUSA_R4E	\v entre literal e quebra: no 17 vira continuação (non_newline_space)
V04	"""select 'a'\n\x0b'b'"""	on	SEM_CONTINUACAO	CONTINUACAO	RECUSA_R4E	\v depois da quebra (special_whitespace)
```

Tokens crus:

```
TOKENS_CRUS	V03	16	[(0, 6, 633, 'select'), (7, 10, 261, 'a'), (10, 11, 11, '\x0b'), (12, 15, 261, 'b')]
TOKENS_CRUS	V03	17	[(0, 6, 649, 'select'), (7, 15, 261, 'ab')]
TOKENS_CRUS	V04	16	[(0, 6, 633, 'select'), (7, 10, 261, 'a'), (11, 12, 11, '\x0b'), (12, 15, 261, 'b')]
TOKENS_CRUS	V04	17	[(0, 6, 649, 'select'), (7, 15, 261, 'ab')]
```

Leitura:
- No 16 há dois literais (`'a'` e `'b'`) e um token de símbolo `\v` (código 11) entre eles. Ali não há
  continuação, e o `\v` é símbolo.
- No 17 há um literal só, `'ab'` (7–15): o `\v` virou espaço e houve continuação.
- No 16, os DOIS rótulos são verdadeiros. A expectativa congelada escolheu SEM_CONTINUACAO, porque o objeto do
  caso é a continuação.
- O verificador antigo testava o símbolo primeiro e devolvia ACEITA_COM_SIMBOLO_VT. O vigente testa a
  continuação primeiro, mas só quando o texto tem `'a'` e `'b'`, o que só acontece em V03 e V04.

Ponto para o revisor: a regra de continuação é textual, com `'a'` e `'b'` no texto. Isso serve para esses
casos e não é geral.

Efeito da precedência antiga (variante C3):

```
C3	V03	on	esperado 16/17/modelo=SEM_CONTINUACAO/CONTINUACAO/RECUSA_R4E obtido=ACEITA_COM_SIMBOLO_VT/CONTINUACAO/RECUSA_R4E
C3	V04	on	esperado 16/17/modelo=SEM_CONTINUACAO/CONTINUACAO/RECUSA_R4E obtido=ACEITA_COM_SIMBOLO_VT/CONTINUACAO/RECUSA_R4E
```

## Ponto 4 · Reconstituição da 1ª execução

Script integral (`reconstroi-primeira-execucao.py`, b9fbeea):

```python
# Adendo da pré-validação PG 17.6 (ressalvas do avaliador sobre R07 e a classificação 16 x 17).
# Os arquivos brutos da 1ª execução NÃO foram preservados: foram sobrescritos antes do commit be7e9fe. Este script
# reconstitui, de forma determinística e sem intervenção manual, o que a 1ª execução mostrava. Ele roda os verificadores
# COMMITADOS (intactos) com as mudanças posteriores à 1ª execução desligadas, uma de cada vez, por troca textual
# conferida (cada troca tem de casar exatamente uma vez). Não grava nada nos resultados vigentes.
# Variantes:
#   C0 verificador de casos vigente (controle: tem de reproduzir resultado-casos-pg17.tsv)
#   C1 sem a sobreposição correcao-congelamento-pg17.tsv (expectativas exatamente como congeladas em efe942b)
#   C2 C1 e sem a redução dos códigos de palavra-chave (> 275) a 'KW'
#   C3 C1 e com a precedência antiga (símbolo \v decidido antes da continuação de literal)
#   L0 comparação 16 x 17 vigente (controle) · L1 sem o refinamento 'so_palavra_chave_nova'
# C2 e C3 reconstituem os defeitos do verificador descritos nas notas da 1ª execução; o código exato daquela versão
# não foi guardado, então são reconstituições, não os bytes originais.
# Uso: python3 -I -B reconstroi-primeira-execucao.py <saida.tsv>   (exige 16.16 local e 17.6 em /tmp:5437)
import os, sys, io, contextlib, tempfile, collections, hashlib
AQUI = os.path.dirname(os.path.abspath(__file__)); SAI = os.path.abspath(sys.argv[1]); ARGV0 = list(sys.argv)
def troca(src, pares):
    for a, b in pares:
        assert src.count(a) == 1, f'troca não casa exatamente 1 vez: {a[:60]!r}'
        src = src.replace(a, b)
    return src
def roda(nome, pares, args):
    src = troca(open(os.path.join(AQUI, nome), encoding='utf-8').read(), pares)
    cwd = os.getcwd(); sys.argv = [nome] + args; g = {'__file__': os.path.join(AQUI, nome), '__name__': '__main__'}
    buf = io.StringIO(); rc = 0
    try:
        with contextlib.redirect_stdout(buf): exec(compile(src, nome, 'exec'), g)
    except SystemExit as e: rc = e.code or 0
    finally: os.chdir(cwd); sys.argv = ARGV0; sys.path[:] = [p for p in sys.path if 'h3b-r10-e2-revisao3' not in p]
    return rc, buf.getvalue()
SEM_COR = [("COR = {r['id']: r for r in csv.DictReader(open(os.path.join(AQUI, 'correcao-congelamento-pg17.tsv'), encoding='utf-8'), delimiter='\\t')}", 'COR = {}')]
SEM_KW = [("kw = lambda tk: [(a, b, c if c <= 275 else 'KW') for a, b, c, *_ in tk]", 'kw = lambda tk: [(a, b, c) for a, b, c, *_ in tk]')]
PREC = [("""    if "'a'" in texto and "'b'" in texto:                     # casos de continuação: a continuação decide a classe
        return 'CONTINUACAO' if any(x[2] == 261 and x[3] == 'ab' for x in tk) else 'SEM_CONTINUACAO'
    if '\\v' in [x[3] for x in tk]: return 'ACEITA_COM_SIMBOLO_VT'""",
         """    if '\\v' in [x[3] for x in tk]: return 'ACEITA_COM_SIMBOLO_VT'
    if "'a'" in texto and "'b'" in texto:
        return 'CONTINUACAO' if any(x[2] == 261 and x[3] == 'ab' for x in tk) else 'SEM_CONTINUACAO'""")]
SEM_REF = [('if not vt and pal(x) == pal(y):', 'if False:')]
T = tempfile.mkdtemp(); L = ['variante\tid_ou_classe\tsessao\tvalor']
vig = {l.split('\t')[0] + '|' + l.split('\t')[1]: l.split('\t') for l in open(os.path.join(AQUI, 'resultado-casos-pg17.tsv'), encoding='utf-8').read().splitlines()[1:]}
for v, pares in (('C0', []), ('C1', SEM_COR), ('C2', SEM_COR + SEM_KW), ('C3', SEM_COR + PREC)):
    f = os.path.join(T, v + '.tsv'); rc, _ = roda('verifica-casos-pg17.py', pares, [f])
    linhas = open(f, encoding='utf-8').read().splitlines()
    if v == 'C0':
        L.append(f'C0\tcontrole\t-\t' + ('IGUAL ao resultado-casos-pg17.tsv' if open(f, encoding='utf-8').read() == open(os.path.join(AQUI, 'resultado-casos-pg17.tsv'), encoding='utf-8').read() else 'DIFERENTE'))
        continue
    for l in linhas[1:]:
        c = l.split('\t')
        if c[0] == 'CASOS_PG17': L.append(f'{v}\tTOTAL\t-\t{c[8]} (rc={rc})'); continue
        if c[8].startswith('NAO'):
            L.append(f'{v}\t{c[0]}\t{c[1]}\tesperado 16/17/modelo={c[2]}/{c[4]}/{c[6]} obtido={c[3]}/{c[5]}/{c[7]}')
rc0, out0 = roda('compara-lexer-16-17.py', [], ['60000', os.path.join(T, 'L0.tsv')])
L.append('L0\tcontrole\t-\t' + ('IGUAL ao resultado-lexer-16-17.tsv' if open(os.path.join(T, 'L0.tsv'), encoding='utf-8').read() == open(os.path.join(AQUI, 'resultado-lexer-16-17.tsv'), encoding='utf-8').read() else 'DIFERENTE'))
ex1 = collections.defaultdict(list)
rc1, out1 = roda('compara-lexer-16-17.py', SEM_REF, ['60000', os.path.join(T, 'L1.tsv')])
for l in open(os.path.join(T, 'L1.tsv'), encoding='utf-8').read().splitlines()[1:]:
    c = l.split('\t')
    if len(c) == 4 and c[2] in ('MUDA_SEM_VT', 'so_palavra_chave_nova'): L.append(f'L1\t{c[0]}:{c[2]}\t{c[1]}\t{c[3]}')
    elif c[0] == 'TOTAL': L.append('L1\tTOTAL\t-\t' + ' | '.join(c[1:]))
    elif c[0] == 'EXEMPLO' and 'SEM' in c[3]: ex1[(c[2], c[1])].append(c[3][7:])
# os textos dos exemplos não são gravados (o corpus tem segredos FALSOS de teste); grava-se a contagem e um sha256 curto
for (ses, corp), xs in sorted(ex1.items()):
    L.append(f'L1\tREGISTROS_SEM_VT\t{ses}\t{corp}: {len(xs)} registros, {len(set(xs))} textos distintos (120 primeiros caracteres), sha256[:12] ' + ' '.join(sorted({hashlib.sha256(x.encode()).hexdigest()[:12] for x in xs})))
open(SAI, 'w', encoding='utf-8').write('\n'.join(L) + '\n'); print('\n'.join(L))
```

Resultado integral (`resultado-reconstrucao-primeira-execucao.tsv`):

```
variante	id_ou_classe	sessao	valor
C0	controle	-	IGUAL ao resultado-casos-pg17.tsv
C1	R07	on	esperado 16/17/modelo=ERRO/ERRO/RECUSA_R4E obtido=ACEITA/ACEITA/RECUSA_R4E
C1	TOTAL	-	DIVERGE (rc=1)
C2	V05	on	esperado 16/17/modelo=MESMOS_TOKENS/MESMOS_TOKENS/ACEITA obtido=DIFERENTES(ACEITA/ACEITA)/DIFERENTES(ACEITA/ACEITA)/ACEITA
C2	V06	on	esperado 16/17/modelo=MESMOS_TOKENS/MESMOS_TOKENS/ACEITA obtido=DIFERENTES(ACEITA/ACEITA)/DIFERENTES(ACEITA/ACEITA)/ACEITA
C2	V07	on	esperado 16/17/modelo=MESMOS_TOKENS/MESMOS_TOKENS/ACEITA obtido=DIFERENTES(ACEITA/ACEITA)/DIFERENTES(ACEITA/ACEITA)/ACEITA
C2	V08	on	esperado 16/17/modelo=MESMOS_TOKENS/MESMOS_TOKENS/ACEITA obtido=DIFERENTES(ACEITA/ACEITA)/DIFERENTES(ACEITA/ACEITA)/ACEITA
C2	R07	on	esperado 16/17/modelo=ERRO/ERRO/RECUSA_R4E obtido=ACEITA/ACEITA/RECUSA_R4E
C2	R08	on	esperado 16/17/modelo=MESMOS_TOKENS/MESMOS_TOKENS/RECUSA_R4E obtido=DIFERENTES(ACEITA/ACEITA)/DIFERENTES(ACEITA/ACEITA)/RECUSA_R4E
C2	TOTAL	-	DIVERGE (rc=1)
C3	V03	on	esperado 16/17/modelo=SEM_CONTINUACAO/CONTINUACAO/RECUSA_R4E obtido=ACEITA_COM_SIMBOLO_VT/CONTINUACAO/RECUSA_R4E
C3	V04	on	esperado 16/17/modelo=SEM_CONTINUACAO/CONTINUACAO/RECUSA_R4E obtido=ACEITA_COM_SIMBOLO_VT/CONTINUACAO/RECUSA_R4E
C3	R07	on	esperado 16/17/modelo=ERRO/ERRO/RECUSA_R4E obtido=ACEITA/ACEITA/RECUSA_R4E
C3	TOTAL	-	DIVERGE (rc=1)
L0	controle	-	IGUAL ao resultado-lexer-16-17.tsv
L1	catalogo:MUDA_SEM_VT	off	6
L1	catalogo:MUDA_SEM_VT	on	6
L1	oraculo_v4:MUDA_SEM_VT	off	9
L1	oraculo_v4:MUDA_SEM_VT	on	9
L1	TOTAL	-	158670 textos por sessão | mudam com \v: 10042 | mudam SEM \v: 30
L1	REGISTROS_SEM_VT	off	catalogo: 6 registros, 6 textos distintos (120 primeiros caracteres), sha256[:12] 48e62e21b711 7ddb95d7b286 a06a9ea1aec5 d5cea591a875 e131ebc6dadc f30592c17526
L1	REGISTROS_SEM_VT	off	oraculo_v4: 9 registros, 5 textos distintos (120 primeiros caracteres), sha256[:12] 014f26cc8231 1811da2ba0a0 c0b706c2ad41 d47f38ca85cc f38ad6630771
L1	REGISTROS_SEM_VT	on	catalogo: 6 registros, 6 textos distintos (120 primeiros caracteres), sha256[:12] 48e62e21b711 7ddb95d7b286 a06a9ea1aec5 d5cea591a875 e131ebc6dadc f30592c17526
L1	REGISTROS_SEM_VT	on	oraculo_v4: 9 registros, 5 textos distintos (120 primeiros caracteres), sha256[:12] 014f26cc8231 1811da2ba0a0 c0b706c2ad41 d47f38ca85cc f38ad6630771
```

Trecho do `compara-lexer-16-17.py` (be7e9fe) que a variante L1 desliga:

```python
17:norm = lambda x: ('erro',) if isinstance(x, tuple) else [(a, b, c if c <= 275 else 'KW') for a, b, c, *_ in x]
21:pal = lambda x: ('erro',) if isinstance(x, tuple) else [(a, b, 'PALAVRA' if (c == 258 or c > 275) else c) for a, b, c, *_ in x]
32:            if not vt and pal(x) == pal(y):
33:                cont[(k, scs, 'so_palavra_chave_nova')] += 1
37:            cont[(k, scs, 'muda_com_vt' if vt else 'MUDA_SEM_VT')] += 1
```

Garantias que o script dá, e as que não dá:
- Cada troca é verificada com `assert src.count(a) == 1`. Se o código commitado mudar, a troca falha em vez de
  passar em silêncio.
- Os controles C0 e L0, sem troca nenhuma, têm de ser IGUAIS byte a byte aos resultados commitados. Os dois são.
- As variantes trocam SÓ as linhas listadas (`SEM_COR`, `SEM_KW`, `PREC`, `SEM_REF`), executando o resto do
  código commitado tal como está.
- NÃO garante que o verificador da 1ª execução era igual ao vigente menos essas trocas. O código daquela versão não
  foi guardado: é uma reconstituição contrafactual, não a recuperação do registro.

## Limitações que o revisor precisa conhecer

1. A saída bruta e o código dos verificadores da 1ª execução foram perdidos. Não há commit entre o congelamento e
   `be7e9fe`.
2. Toda evidência aqui é do próprio autor. O ambiente 17.6 foi compilado pelo autor.
3. O revisor que não executar só pode conferir a coerência interna do que está transcrito.
4. O binário é x86_64; a produção é aarch64.
5. A afirmação "16 × 17 diferem só por `\v`" vale para os corpora testados (158.670 registros por sessão, on e
   off), não universalmente.
