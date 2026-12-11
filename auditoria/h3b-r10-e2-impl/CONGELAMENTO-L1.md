# H3-b / R10 · E2 · L1.0 · Congelamento antes do código

Data: 11/12/2026. Autor: Claude (mesmo assistente do desenho; **esta etapa NÃO é independente**).
Autorização: o titular autorizou L1 em 11/12/2026 19:14 UTC, só para C1–C7 (PREPARACAO-L1-E2.md, commit 865b740,
sha256 153c164b…). Fora do escopo: E3, E4, PR, merge, migration, produção, secrets, TA-14.
Branch `h3b-r10-e2-impl`, criada de 420e7c2. Nenhuma linha de código do motor existe neste commit.

## 1. Bases imutáveis (condição B e C)

Nenhum destes arquivos é editado em L1. Toda alteração vai para arquivo NOVO nesta pasta; os originais são
conferidos por sha256 no início de cada execução (falha de hash = execução inválida).

| arquivo | sha256 |
|---|---|
| `h3b-r10-pacote-auditoria-pc1r/referencia/auditoria/h3b-coleta/engine.sql` (motor R9) | 43502ea50762efe7560f3cb013195e0549498f5c523a55b5db935d5fd75fda40 |
| `…/h3b-coleta/build9.py` | 22bdc05a95b70940161d8feafbf458561011c01092eb9ad963606bd06d69854b |
| `…/h3b-coleta/assemble9.py` | a5d951aadd8be0b7c504a814acaedb9c9926a19c88030fd55f198efecb1f6a38 |
| `…/h3b-coleta/casos-teste.tsv` (oráculo R9) | 6275bf58f16648484f0e816c60e51ea88ff30bece60521c0826a240297e1e561 |
| `…/h3b-r10-desenho-v4/oraculo-r10-v4.tsv` | a74585581f4a49154e749d1771abb07a32cf9410378b48f391a23c9751e107eb |
| `h3b-r10-e1/sombra-e1.sql` (lexer E1) | 6771ac7d0195f650f053dfcace22e48c359e4117b4d92d0a067bd1476a50cb7f |
| `h3b-r10-e2/sombra-e2.base.sql` | 3d00d5465d2e53b27e79e13699b9cbd70c6c4f436eed21e66b80736d2fb79735 |
| `h3b-r10-e2-revisao3/pc1r3_ref.py` (modelo PC-1r) | 932ca5bf3f66b2ea579840ec7715a8ae0427420580c04aec4aba157e9927f4bf |
| `h3b-r10-e2-revisao3/alin_ref3.py` (modelo ALIN) | b46eb9b9e74a9a730281af86dd1038e8dab7d2af347e4a2b0ab1dfdcdfef43c9 |
| `h3b-r10-e2-revisao3/correcao-congelamento-revisao3.tsv` | ee294c6a11becbeb561e81ffa0a484c2f2606acedd55c4b1f2949af8fed90b68 |
| `h3b-r10-e2-adendo/supersede-pc1-proposto.tsv` (S-PC1-1..7) | 1f9db0c212d103cc3790766283137b4afed3662ef9b81585e41477cf6c5b8d65 |
| `h3b-r10-e2-adendo/casos-aceitacao-pc1.tsv` (PA01–PA30) | 75948a28553b6020d386398b7a75aadb0089e1f7d4a0e578c95b25c6c12944f4 |
| `h3b-r10-e2-adendo/casos-correcao-f1f2.tsv` | 20a320f44df5ea4118c0d63bd44e86c3aabd3a1cc200d324553fd7b712ccb67d |
| `h3b-r10-e2-adendo/casos-correcao-f1f2-ap2.tsv` | e6082527dbc76d65b6906cfff835ec6d809b65da60d84960f5e889cb9c9bcf64 |
| `h3b-r10-e2-adendo/correcao-congelamento-f1-17.tsv` | 63b55e328466aa929d40532bce8c8c40696c73e17529a115473d12f64edbbbcf |
| `h3b-r10-e2-p6/catalogo-relogio-p6.tsv` | 631f658eba4d2f1b810827247339d79a8a05bb0af20bcf257cef35ffa77bb768 |
| `h3b-r10-e2-p6/testes-negativos-p6.tsv` | 2a0fa9f1674a2ddb5f8c66045fcb5c34c1a724ea3e19f72f65ab94d242b934e3 |

Bancos de prova: dumps t3, t9 e tpol do pacote (`referencia/bancos/*.sql`, hashes no MANIFESTO do pacote, 4c7a380).
Servidores: PostgreSQL 16.16 local e PostgreSQL 17.6 compilado de REL_17_6 (7885b94), UTF8.

## 2. Arquivos deste congelamento

| arquivo | papel |
|---|---|
| `pc1r_l1_ref.py` | modelo de referência VERSIONADO: cópia de `pc1r3_ref.py` com `VERSAO` (160000 ou 170000); só muda o tratamento de `\v` (espaço no 17). Diferencial: `diferencia-modelo-l1.py` |
| `alin_ref3.py` | cópia byte a byte do modelo ALIN da revisão 3 (necessária para importação; mesmo sha256 do original) |
| `diferencia-modelo-l1.py`, `resultado-diferencia-modelo-l1.txt` | 36.724 textos × 2 campos: VERSAO=160000 idêntico ao `pc1r3_ref.py` (0 diferença); VERSAO=170000 difere só em textos com `\v` (622) e em 0 textos sem `\v` |
| `gera-casos-l1.py`, `casos-l1.tsv` | 28 casos NOVOS (T6 6, T7 5, NG 12, VT 4, LG 1), esperado gerado AGORA pelo modelo versionado e pela emulação I2 do desenho, nos dois servidores e nas leituras on/off |

## 3. Lista fechada de arquivos permitidos em L1 (condição G)

Só estes arquivos novos podem ser criados nesta pasta durante L1.1/L1.2. Qualquer outro = pendência registrada, não
código.

- `engine-pc1.sql` (derivado de `engine.sql`: C1, C2, C3, C4)
- `bloco1-pc1.sql` … `bloco4-pc1.sql` (gerados por cópia adaptada de build9/assemble9: C4)
- `build-pc1.py` (gerador dos blocos e da R9A-PC1)
- `sombra-e2-impl.base.sql` (derivado de `sombra-e2.base.sql`: C5)
- `supersede-pc1.tsv` (sobreposição; cópia de `supersede-pc1-proposto.tsv`: C6)
- `armazenadas-pc1.sql`, `funcoes-pc1.sql` (gerados: C7)
- `testa-c1.py` … `testa-c7.py`, `testa-integrado.py`, `mutantes-l1.tsv`, `aplica-mutante.py` (testes)
- `brutos/` (saídas brutas, uma subpasta por execução: condição F)
- `MATRIZ-TA-L1.tsv`, `RELATORIO-L1.md`, `SHA256SUMS`, `verifica-l1.sh`, logs `*.log`

## 4. Decisões de implementação congeladas

| id | decisão |
|---|---|
| D-L1-1 | R4e versionada por `current_setting('server_version_num')::int >= 170000`: no 17, `\v` é espaço e não dispara R4e. Nenhuma outra regra depende da versão |
| D-L1-2 | Ordem PC1-I2 (REVISAO2-CONSOLIDADA §5): roteador e metadados (modo, todos_literais, motivo, aspas) sobre o ORIGINAL → cadeia sobre `sem_comentarios(original)` com os metadados forçados → verificação residual sobre a saída da cadeia → reinserção dos marcadores por alinhamento; falha de alinhamento = OMITIDO |
| D-L1-3 | Marcadores finais `-- comentário omitido` e `/* comentário omitido */`; omissão `[omitido: comentário sem delimitação segura]` |
| D-L1-4 | `comentarios_mascarados` = nº de comentários substituídos; 0 sem comentário; nulo se omitido. `situacao` de mascarado: N = contagem de `[omitido` + `comentarios_mascarados` |
| D-L1-5 | Varredura independente da R4c (scan_pg) escrita em SQL, sem usar o lexer E1 (segundo passe para corpos `AS $tag$` em `definicao`) |
| D-L1-6 | A regra textual de continuação do verificador C3 (literais `'a'`/`'b'`) NÃO entra no motor. O motor só usa a regra geral R4d. Casos negativos NG-01 e NG-02 matam qualquer heurística textual |
| D-L1-7 | As CTEs da PC-1r só processam campos SQL que contêm `--` ou `/*`; os demais seguem o caminho da R9 atual sem mudança de byte |
| D-L1-8 | Texto acima do limite do lexer E1 (262.144 octetos ou 50.000 tokens) = OMITIDO_PC1 com regra R3 (caso LG-01, esperado escrito à mão porque o modelo não tem limite) |

## 5. Rastreabilidade C → critério → teste → evidência (condição A)

| C | critério (PREPARACAO §2) | TA | testes | evidência bruta |
|---|---|---|---|---|
| C1 lexer E1 no motor | tokens iguais à E1 aprovada, on e off | TA-2, TA-8, TA-13 | 1.949 textos de regressão + 298 casos da E2, byte a byte contra `sombra-e1.sql` | `brutos/<exec>/c1-tokens-{16,17}.tsv` |
| C2 PC-1r | estado, regra e texto = `pc1r_l1_ref.py` | TA-1, TA-6, TA-11, TA-13 | PA01–PA30, F1/F2/AP2 (vigente 61), casos-revisao3 LX/CX3/AL3, `casos-l1.tsv` T6/NG/VT/LG; diferencial contra o modelo nos 36.724 textos; fuzz | `brutos/<exec>/c2-*.tsv` |
| C3 PC1-I2 | 0 violação estrutural; omissão só fechada | TA-2, TA-7 | `casos-l1.tsv` T7, fuzz com VR-1/VR-2 no lexer real (core_yylex), NG-01/02 | `brutos/<exec>/c3-*.tsv` |
| C4 integração R9 | roteador inalterado; ramo OMITIDO_PC1; situação/integridade/`comentarios_mascarados` | TA-3, TA-5, TA-9, TA-10 | IN 12/12, CM01–CM17, oráculo 935 com remedição, blocos t3/t9/tpol, linha de base P6 (40 variantes) e 55 segredos | `brutos/<exec>/c4-*.tsv` |
| C5 ALIN na sb2_anot | igual a `alin_ref3.py`; 0 R9_COBRE falso | TA-11 (mutantes MR) | 41 AL, AL-R1 61, rev2, AL3, 734 pares reais | `brutos/<exec>/c5-*.tsv` |
| C6 supersedes | só os 7 mudam e aprovam; oráculo intacto | TA-4 | C2 v5 nos 935 registros com sobreposição; sha256 do oráculo antes e depois | `brutos/<exec>/c6-*.tsv` |
| C7 R9A e preservação | R9A original preservada; diferenças só em campos com comentário | TA-5 | 529 + 217 linhas, diferença classificada uma a uma | `brutos/<exec>/c7-*.tsv` |
| integrada | tudo acima junto | TA-1..TA-13 | `testa-integrado.py` no 16.16 e no 17.6 | `brutos/<exec>/integrado-*.tsv` |

TA-12 (desempenho: razão ≤ 1,15 e +2 s por bloco, mediana de 7, jit off; CE13 ≤ 2) e TA-13 (TA-1..TA-7 e
diferencial no 17.6) entram na execução integrada. TA-14 (produção) fica NÃO EXECUTADO por restrição.

## 6. Etapas incrementais (condição E)

L1.1 roda uma etapa por vez, cada uma com commit próprio do código e commit próprio das saídas brutas:
C1 → C1+C2 → C1+C2+C3 → … → C1..C7 → integrada. Uma etapa só começa com a anterior passando nos dois servidores.
L1.2 = commit EXCLUSIVO do código congelado (só arquivos de código, com SHA256SUMS). Depois dele, a execução completa
(L2) é imutável: qualquer mudança de código ou de base invalida a execução inteira, que é repetida do zero.

## 7. Protocolo de evidência (condição F)

1. Cada execução cria `brutos/AAAAMMDD-HHMM-<etapa>-<servidor>/` com as saídas cruas (sem segredo em texto: segredos
   de teste aparecem só como contagem e sha12) e o `sha256` das bases conferido.
2. As saídas brutas são commitadas ANTES de qualquer correção. Falha = commit dos brutos + registro da falha; a
   correção vem em commit separado e a etapa roda de novo.
3. Nenhuma saída bruta é apagada ou reescrita.

## 8. Mutantes da implementação (TA-11), matador declarado antes

| id | mutação | matador |
|---|---|---|
| ML01 | R4e sem versão, sempre como 16 | VT-01 e VT-04 no 17.6 |
| ML02 | R4e sem versão, sempre como 17 | VT-01 e VT-04 no 16.16 |
| ML03 | heurística textual de continuação (só `'a'`/`'b'`) no lugar da R4d | NG-01, NG-02 |
| ML04 | sem R4d | NG-01 |
| ML05 | sem R4b | NG-08 |
| ML06 | sem R4c | F1-17 (vigente) |
| ML07 | sem R5 | NG-07, PA24 |
| ML08 | sem R6v | casos F2 com VE-1/VE-2; fuzz |
| ML09 | sem PC1-R4 (aninhado) | NG-06, PA07 |
| ML10 | sem a leitura off | PA10 |
| ML11 | sem PC1-R2 | PA11, NG-12 |
| ML12 | cadeia sobre o texto com marcador (sem I2) | T7-01, T7-02, T7-03, T7-05 |
| ML13 | roteador sobre o texto sem comentários (PC-1r antes do roteador) | TA-9 (modo e motivo de todo campo) |
| ML14 | falha de reinserção aceita (sem omitir) | fuzz VR-1/VR-2 |
| ML15 | `comentarios_mascarados` = 0 em omitido | T6-03, NG-05 (esperado nulo) |
| ML16 | `situacao` sem somar os comentários | T6-01, T6-04 |
| ML17 | sem limite de tamanho | LG-01 |
| ML18 | PC-1r em campo não SQL | NG-10 |
| ML19 | mascarar `--` dentro de literal | PA03, PA04, T6-02, T6-05 |
| ML20 | omissão ausente em `seguros` | PA08, T6-03 |
| ML21 | ALIN dá R9_COBRE sem conferir conteúdo | AL (41) e AL-R1 |
| ML22 | supersede aplicado editando o oráculo | sha256 do oráculo (a7458558…) |
| ML23 | marcador antigo `[omitido: comentário]` | T6-01, PA |

Um mutante vivo reprova o TA-11.

## 8a. Matriz TA (formato)

`MATRIZ-TA-L1.tsv`: colunas `ta`, `servidor`, `estado` (APROVADO / REPROVADO / NÃO EXECUTADO), `evidencia` (caminho
em `brutos/`), `commit_codigo`, `observacao`. Nenhum estado é inferido: sem evidência bruta = NÃO EXECUTADO.

## 9. Limites declarados

- Os 28 casos novos foram gerados pelo mesmo autor do modelo e da implementação; o esperado vem do modelo, não de
  inspeção independente. A reprodução independente exigida para L2 não é feita por mim.
- LG-01 tem esperado escrito à mão (D-L1-8).
- Nada aqui declara a E2 aprovada.
