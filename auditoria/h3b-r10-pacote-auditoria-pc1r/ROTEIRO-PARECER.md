# Roteiro de pareceres (preencher um por componente)

Cada componente recebe um dos vereditos: **APROVADO**, **APROVADO COM RESSALVAS** ou **REPROVADO**. Um componente
reprovado não é compensado por outro aprovado.

Para cada parecer, informe:
- o que você verificou;
- o que reproduziu, com comando e resultado;
- os contraexemplos próprios, cada um com entrada, saída esperada, saída obtida e componente culpado;
- as ressalvas;
- o que não conseguiu verificar e por quê.

Não aceite um número do autor sem reproduzi-lo ou sem dizer que não o reproduziu.

## P1. PC-1r (regras R1–R7, R4b, R4c, R6v; VE-1; VE-2)
- A R4b cobre toda forma de delimitador dollar-quote dentro de comentário? Ela é ampla demais?
- A `scan_pg` é de fato independente da E1 e fiel ao PostgreSQL 16/17: comentários aninhados, `E''`, `U&`, `$tag$`,
  `$` dentro de identificador, corpo de função após `AS`?
- O argumento do §3.2 (VE-1) é válido? Existe saída MASCARADO com delimitador perdido ou desbalanceado?
- Os F1 (inclusive as 3 saídas reais de `pg_get_functiondef`) e o F1-17 corretivo estão certos?

## P2. PC1-I2 (texto sem comentários e reinserção)
- O alinhamento pode reinserir um marcador no lugar errado, colar tokens ou fazer um marcador de linha engolir código?
- As falhas são sempre fechadas (campo omitido)? As 75 omissões da varredura do §4.3 são aceitáveis?
- Existe perda de proteção quando o conteúdo do comentário deixa de influir na cadeia (por exemplo, comentário com nome
  sensível que hoje leva o campo ao modo texto)?

## P3. Integração na R9
- Ordem: roteador sobre o original → `comentarios_pc1` → cadeia sobre o texto sem comentários → resíduos →
  `reinsercao_pc1` → `seguros` → contagem. Ela está correta e completa?
- PK2.8 e os passos vizinhos: alguma propagação nova ou perdida (EXTRA, FALTA, PERDA)?
- E4: contrato final (C-F4, C-F6), integridade, situação "mascarado em N trecho(s)".
- A emulação (troca só do modo) representa a integração? O que ela não cobre?

## P4. ALIN
- A R-ALIN-19 pode produzir R9_COBRE indevido? O texto exato do marcador, o tipo e a posição bastam?
- Os AP-01..05 (não exercitam) e os AP2.

## P5. Supersedes e controles negativos
- S-PC1-1..7: justificativa, `deve_permanecer` proposto, nenhum `deve_sumir` afrouxado.
- NC-01..08: substituem adequadamente N06, S36, X12 e X14 como controles INALTERADO?

## P6. Linha de base
- Suíte de 747 casos, corpus de 440, R9A (529 + 217) e fixture com 55 segredos: a reprodução é íntegra?
- A dependência de data nos blocos 3 e 4 compromete a fixture? O que mais falta (v1–v5 só como histórico,
  `mede-pares-alin.py`, `ce13-parcela-alin.py`)?

## P7. Protocolo de aceitação TA-1..TA-14
- O TA-1 vigente é inequívoco? Os critérios são objetivos e suficientes para aceitar uma implementação?
- O TA-12 (≤ 1,15×, +2 s por bloco, CE13 ≤ 2) está bem justificado?
- TA-13 (PG 17.6) e TA-14 (produção): o tratamento como dependências está correto?

## Veredito geral
Só é possível com os sete pareceres. Liste os bloqueadores de implementação.
