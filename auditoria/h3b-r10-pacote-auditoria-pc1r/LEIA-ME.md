# Pacote para auditoria independente: PC-1r, PC1-I2 e integração na R9 (H3-b / R10 / E2)

Destinatário: revisor que **não** participou da elaboração. Tudo neste pacote foi escrito e conferido pelo mesmo
assistente (autor do desenho, dos casos e das medições). Nada aqui é implementação. A solução **não está aprovada**,
a E2 continua **REPROVADA** e nenhuma implementação está autorizada.

Sua tarefa é dar sete pareceres separados (`ROTEIRO-PARECER.md`). Você pode reprovar qualquer componente e deve
apresentar contraexemplos próprios. Não se limite aos casos do autor.

## 1. O que ler, nesta ordem

1. `codigo/ADENDO-DECISOES-F1F2.md`: decisões do titular, limites, F1-17 corretivo, TA-1 vigente.
2. `codigo/REVISAO2-CORRECAO-F1F2.md`: especificação da PC-1r revisada (R4b, R4c, R6v, VE-1, VE-2), PC1-I2,
   integração na R9, resultados, plano de linha de base e protocolo TA-1..TA-14.
3. `codigo/REVISAO2-CONSOLIDADA.md` e `codigo/ADENDO-E2-ALIN-REV2.md`: contexto anterior (D-R9-COM-1, regras ALIN).
4. `STATUS-EVIDENCIAS.tsv`: cada afirmação classificada como executado, emulado, especificado ou não testado.

## 2. Conteúdo

| pasta / arquivo | o que é |
|---|---|
| `codigo/` | cópia fiel da pasta `auditoria/h3b-r10-e2-adendo` da branch no commit do pacote (cada arquivo é conferido contra a branch por `verifica-decisoes-e2.sh`): documentos, casos congelados, modelos de desenho (`pc1r2_ref.py`, `alin_ref2.py`), emulação (`emula_pc1r2.py`), medições, resultados e logs |
| `codigo/casos-correcao-f1f2.tsv` | casos ORIGINAIS congelados (2917232, 59), sem edição |
| `codigo/correcao-congelamento-f1-17.tsv` | correção de F1-17 (860fa4f), com referência ao hash do original |
| `codigo/casos-correcao-f1f2-ap2.tsv` | AP2, ALIN com literal contado (d5a23e9) |
| `codigo/supersede-pc1-proposto.tsv` | os 7 supersedes propostos (S-PC1-1..7); oráculo NÃO editado |
| `referencia/auditoria/h3b-coleta/` | R9 atual, **sem modificação**: os 4 blocos (motor SHA 43502ea5), suíte de 747 casos, corpus de 440 itens, fixture com 55 segredos, ferramentas |
| `referencia/auditoria/h3b-coleta-r9a/` | R9A: 529 expressões (307 políticas) e 217 funções |
| `referencia/auditoria/h3b-r10-desenho-v4/oraculo-r10-v4.tsv` | oráculo v4 (sha256 a7458558…), sem edição |
| `referencia/auditoria/h3b-r10-desenho-v5/oraculo_c2_v5.py` | avaliador C2 v5 |
| `referencia/auditoria/h3b-r10-e4-desenho/motor_r9_e4.py`, `h3b-r10-e1/sombra_comum.py` | harness que recorta o motor EXATO dos blocos e roda no PostgreSQL |
| `referencia/bancos/` | dumps dos bancos locais t3 (UTF8), t9 (UTF8, fixture) e tpol (SQL_ASCII, políticas e funções reproduzidas), mais os papéis |
| `reproduz-pacote.sh` | reprodução autocontida, sem git |
| `MANIFESTO.sha256` | hash de todos os arquivos do pacote |

## 3. Commits

A branch `auditoria/h3b-r10-e2-adendo-alin` está **publicada no GitHub** (repositório `arthurfuchshuber/concierge`),
com todos os commits preservados:
<https://github.com/arthurfuchshuber/concierge/tree/auditoria/h3b-r10-e2-adendo-alin>

HEAD original publicado em 11/12/2026: `9fb12987180e4c5ae3f05e1375fcdd94797f2b8d`. Nenhum PR foi aberto e nada
foi integrado à `main`.

Sequência real desta etapa, conferida com `git log --oneline 4c24a72..9fb1298` (mais antigo primeiro):

| commit | conteúdo |
|---|---|
| 4c24a72 | revisão consolidada (base preservada) |
| 2917232 | congelamento dos 59 casos F-1/F-2, antes de qualquer modelo ou medição |
| d5a23e9 | congelamento AP2, antes de rodar |
| 7ba62f3 | conteúdo da correção F-1/F-2 |
| 69c8762 | fase 1 (MODO=gerar no conteúdo 7ba62f3), 24/24 |
| 8dd08ed | fase 2 (estrito, clone limpo de 69c8762), 24/24, e SHA256SUMS |
| 860fa4f | congelamento corretivo de F1-17, antes de qualquer nova execução; original preservado |
| 1c8270b | adendo de decisões, TA-1 vigente, casos vigentes 61/61 |
| 7475f8b | este pacote e o verificador da etapa (`verifica-decisoes-e2.sh`); reprodução do pacote em cluster novo 19/19 |
| f6da320 | fase 1 (MODO=gerar em 7475f8b), 14/14 |
| b1580ab | inclui os 11 logs de `codigo/` que o `.gitignore` (`*.log`) deixara fora; registra a fase 2 que falhou em f6da320 (12/15) |
| fcadf7a | fase 1 refeita em b1580ab (MODO=gerar), 14/14 |
| 9fb1298 | fase 2 (estrito, clone limpo de fcadf7a), 15/15, e SHA256SUMS: **HEAD original publicado** |

Depois de 9fb1298 entrou só uma correção documental deste `LEIA-ME.md` (esta seção) e do `MANIFESTO.sha256`. Nenhum
caso, oráculo, modelo, script, resultado, log ou evidência mudou. Confira com
`git diff --stat 9fb1298 HEAD`, que deve listar apenas esses dois arquivos.

## 4. Reprodução

**Sem git** (este pacote): Linux, root, usuário de sistema `postgres`, PostgreSQL 16 num cluster **descartável**,
Python 3.11 ou mais novo.

```
PGPORT=<porta do cluster descartável> bash reproduz-pacote.sh --criar-bancos   # 1ª vez
PGPORT=<porta> bash reproduz-pacote.sh                                         # depois
```

O script:
- confere o manifesto;
- cria os bancos a partir dos dumps;
- roda os modelos, a emulação e a linha de base;
- compara cada saída byte a byte com os resultados versionados em `codigo/`.

Leva cerca de 10 minutos.

**Com o repositório:** `codigo/verifica-correcao-f1f2-e2.sh` e `codigo/verifica-decisoes-e2.sh` também conferem as
garantias de git, por exemplo que os casos foram congelados antes do modelo e que nada anterior mudou.

**Limites da reprodução:**
- PostgreSQL 17.6 (produção) não foi testado;
- não há medição em produção;
- a linha de base dos blocos 3 e 4 depende da data: a janela de 24 horas da Q13c hoje não traz linhas, então parte da
  fixture não é exercitada.

## 5. O que verificar com prioridade

1. Validade independente de R4b, R4c, R6v, VE-1 e VE-2 (`codigo/pc1r2_ref.py`, `codigo/fuzz-estrutura-pc1r2.py`).
   Exemplo: a varredura independente reproduz mesmo o `scan.l`? Procure textos em que ela e a E1 concordem e ambas
   errem.
2. Segurança e correção do alinhamento e da reinserção da PC1-I2 (`reinsere` em `pc1r2_ref.py`): quebras de linha,
   CRLF, recuo, comentários no fim, várias marcas no mesmo intervalo, unidades `[omitido…]`.
3. Ausência de máscara adicional e de perda de proteção (`codigo/mede-f2-r9.py`, critérios EXTRA, FALTA e PERDA).
4. Integração com o roteador, o PK2.8, a cadeia, os resíduos e a E4 (`REVISAO2-CORRECAO-F1F2.md` §5). Atenção: a
   emulação troca só o modo do campo (`emula_pc1r2.py`).
5. Os 7 supersedes e os controles negativos NC-01..08.
6. R-ALIN-19 e `comentarios_mascarados`.
7. Integridade da linha de base e suficiência do protocolo TA-1..TA-14.
8. Riscos de desempenho, do PostgreSQL 17.6 e das diferenças entre a emulação e uma implementação real.
