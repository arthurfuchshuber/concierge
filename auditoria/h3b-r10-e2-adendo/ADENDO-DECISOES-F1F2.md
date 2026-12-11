# Adendo de decisões à correção F-1/F-2 (H3-b / R10 / E2, adendo ALIN)

Este documento complementa `REVISAO2-CORRECAO-F1F2.md` (7ba62f3, evidência até 8dd08ed). Aquele documento não muda e
continua valendo como histórico. Aqui ficam registradas as decisões do titular de 11/12/2026, tomadas **no desenho**.
Nada foi implementado. R9, R9A, E1, E2, E4 e o oráculo não mudaram. **A E2 continua REPROVADA**, nenhuma
implementação está autorizada, e a solução **não** está aprovada: ela aguarda parecer independente.

Autor de tudo o que está aqui, inclusive das conferências: o mesmo assistente. Não é revisão independente.

## 1. Decisões registradas e seus limites

| id | decisão do titular | limite |
|---|---|---|
| D-F1F2-1 | Adotar a **PC1-I2** como arquitetura proposta: a cadeia processa o texto sem comentários, e os marcadores são reinseridos depois, por alinhamento, com verificações estruturais em falha fechada (§4.3 e §5 da revisão) | arquitetura proposta; sem código e sem autorização de implementação |
| D-F1F2-2 | Marcadores finais: linha `-- comentário omitido`, bloco `/* comentário omitido */` | vale para o desenho e para os casos; entra no código só com autorização |
| D-F1F2-3 | `comentarios_mascarados` aprovado: número de comentários efetivamente substituídos; 0 quando a regra se aplica sem substituição; nulo quando o campo é omitido | semântica do §7.1 da revisão |
| D-F1F2-4 | **R-ALIN-19** aprovada: se o comentário da candidata é exatamente o marcador do mesmo tipo (linha ou bloco), na posição de um comentário do original, o resultado é `comentario_nao_verificavel`, nunca `R9_COBRE`. Qualquer outro conteúdo divergente continua `comentario_divergente` | a regra fica no desenho da ALIN; os validadores `alin_ref*.py` não foram alterados (a regra está modelada em `verifica-vigente-f1f2.py`) |
| D-F1F2-5 | Os 7 supersedes S-PC1-1..7 estão **aprovados tecnicamente** | continuam como PROPOSTA de alteração do oráculo; não há autorização para editar o oráculo nem para aplicar a sobreposição |
| D-F1F2-6 | F1-17 passa a esperar `OMITIDO_PC1` (R4c) | por artefato corretivo; o arquivo congelado original fica intacto (§2) |

Consequência das decisões D-F1F2-1 e D-F1F2-2: a P-ALIN-PC1 deixa de estar aberta, porque o marcador final está
definido. O tratamento do marcador é a R-ALIN-19.

## 2. Congelamento corretivo de F1-17

| | |
|---|---|
| original (preservado) | `casos-correcao-f1f2.tsv`, commit 2917232, sha256 `20a320f44df5ea4118c0d63bd44e86c3aabd3a1cc200d324553fd7b712ccb67d` |
| corretivo (novo) | `correcao-congelamento-f1-17.tsv`, commit **860fa4f**, sha256 `63b55e328466aa929d40532bce8c8c40696c73e17529a115473d12f64edbbbcf` |
| registro | `CONGELAMENTO-CORRETIVO-F1-17.md` (mesmo commit) |
| esperado anterior | INALTERADO_PC1 / R7 / texto idêntico / comentarios_mascarados 0 |
| esperado vigente | OMITIDO_PC1 / R4c / `[omitido: comentário sem delimitação segura]` / comentarios_mascarados nulo |

**Justificativa técnica.** Pelo PostgreSQL, o corpo iniciado em `$function$` termina no primeiro `$function$` seguinte,
e esse `$function$` está dentro do literal `'-- $function$'`. A E1 lê o `$function$` externo como delimitador e o
literal como inteiro. As duas leituras divergem: a varredura independente acusa literal aberto no corpo, e a R4c omite
o campo. O esperado anterior aceitava como seguro um texto cuja estrutura real é outra, ou seja, estava errado no
sentido inseguro.

**Ordem dos commits.** 860fa4f (corretivo) vem antes do commit que cria `verifica-vigente-f1f2.py` e antes de qualquer
nova execução. O verificador desta etapa confere essa ordem.

**Resultado executado sobre a versão vigente** (`verifica-vigente-f1f2.py`): 61 casos avaliáveis, 61 conferem e 0
falham. Os 5 AP sem literal contado continuam sem exercitar a ALIN e foram substituídos pelos AP2.

## 3. TA-1 atualizado (substitui a linha TA-1 do §9 da revisão; as demais TA ficam como estão)

| TA | o que | critério |
|---|---|---|
| TA-1 | **CASOS-VIGENTES**, definidos em `CONGELAMENTO-CORRETIVO-F1-17.md`: `casos-correcao-f1f2.tsv` (2917232) com `correcao-congelamento-f1-17.tsv` (860fa4f) sobreposto por `id`, mais `casos-correcao-f1f2-ap2.tsv` (d5a23e9) e os PA01–PA30 (46115ce) com os marcadores finais | estado, regra, texto e `comentarios_mascarados` exatos; a implementação é conferida só contra a versão vigente, e qualquer correção futura entra por um novo artefato corretivo, com hash, antes de qualquer execução |

## 4. O que continua aberto

Dependências e riscos que continuam abertos (sem mudança em relação ao §11 da revisão):
- PostgreSQL 17.6 (TA-13): indisponível no ambiente;
- medição em produção (TA-14): exige autorização;
- fixture com datas relativas para a Q13c e a Q15;
- desempenho (TA-12): só medível com código;
- diferenças entre a emulação e uma implementação real, porque o lexer e a reinserção em SQL serão código novo;
- R4c pode omitir funções válidas;
- a R4b omite `$1$` e formas parecidas, de propósito;
- H-E3-1..3 e S1 × S4.

Itens que ainda precisam de autorização própria:
- implementar a PC-1r e a PC1-I2;
- alterar a R9 (nova linha de base E1/E4, porque o SHA 43502ea5 muda);
- editar o oráculo ou aplicar os 7 supersedes.

## 5. Pacote para auditoria independente

Pasta `auditoria/h3b-r10-pacote-auditoria-pc1r/`, autocontida: tem código, referência da R9 sem modificação, bancos
locais em dump, resultados, roteiro de pareceres e reprodução. Instruções em `LEIA-ME.md`.
