# Registro formal de encerramento da E1 (H3-b · R10)

Documento novo, em pasta própria. Nenhum artefato da E1 (`auditoria/h3b-r10-e1/`), da v1–v5, da R9 ou da R9A foi
alterado. As declarações "pendente de aprovação" da E1 continuam valendo como registro do estado na data em que
foram escritas.

## Decisão

| Item | Conteúdo |
|---|---|
| Data | 09/12/2026, 00:34 UTC (08/12, 21:34 em Brasília), mensagem do titular "Vamos encerrar formalmente a E1 da H3-b/R10 e preparar a próxima etapa, E2" |
| Decisão | E1 aprovada pela auditoria independente, com ressalvas; encerrada formalmente |
| Objeto aprovado | Branch `h3b-r10-e1-lexer-shadow`, head `65cc4213e1356d31a08df774aacfbc9dd84c2635` (pasta `auditoria/h3b-r10-e1/`) |
| Histórico de commits | `c6f1512` casos congelados → `3753da1`/`56c9e89`/`4deb317` entrega de 08/12 → `d34ed61` casos de auditoria 1 congelados → `42317a9` correção do G7 → `65cc421` reprodução 25/25 e hashes |
| Evidência de reprodução | `verifica-reproducao-e1.sh` 25/25 (`reproducao-e1.log`); `SHA256SUMS` com 56 arquivos |
| Integração | Nenhuma. A E1 continua em modo sombra, fora dos 4 blocos e fora da `main`. Sem PR, sem merge |

## Ressalvas e decisões arquiteturais registradas com a aprovação

Estas são as ressalvas e decisões que constam na entrega e na revisão de auditoria 1. O texto do parecer do auditor
não foi recebido nesta thread. Se ele trouxer ressalvas adicionais, elas devem ser acrescentadas aqui por um
documento novo.

1. **A R9 é a única responsável pela saída efetiva.** A E1 só analisa, classifica e registra. `SEGUIR_E2` significa
   apenas que nenhum portão léxico acionou; não é aprovação.
2. **G7.** Aciona ⟺ a sequência de `( [ ) ]` não é bem formada (desbalanceada, cruzada ou com tipo trocado). A
   omissão de fragmentos desbalanceados (L2b da R9A) é a interpretação adotada.
3. **G5 conservador.** Os 12 literais aceitos pelo PostgreSQL e omitidos são sintéticos (0 em dados reais). Só podem
   ser liberados com um decodificador conferido contra o PostgreSQL. `UESCAPE` permanece omitido.
4. **G6.** Lista fixa `sb_frag` sem alteração. Ficam registrados:
   - 4 falsos negativos com o sinal no identificador ou no segmento vizinho (C03, C06, C11, C24);
   - o conflito dos 5 acionamentos (C07, C17, F05, R30, T18) em casos que o oráculo aceita só como `MASCARADO`.
5. **G8.** Candidata ausente não é avaliada e **não significa aprovação**. Na E3, deve falhar fechada
   (`REVISAO-AUDITORIA-1.md` §7).
6. **C13** só medido no volume local (tpol). O volume de produção não foi medido.
7. **O oráculo vigente** (`oraculo-r10-v4.tsv` com o contrato da v5) não é modificado para acomodar limitações do
   motor.
8. **Processo.** Casos congelados em commit antes de qualquer código; complementares identificados como tais;
   reprodução integral por script; hashes.

## O que continua proibido até nova autorização

- Implementar a E2 ou qualquer etapa posterior.
- Alterar G5, G6 ou G8.
- Alterar a R9, a R9A, os quatro blocos ou a `main`.
- Migrations; Supabase, Lovable ou produção.
- PR ou merge.

## Correção de rastreabilidade (achada ao montar este pacote)

O `RELATORIO-E1.md` cita `reproducao-e1.log`, mas o `.gitignore` do repositório (`*.log`) impediu que esse arquivo
entrasse na branch da E1. Ele também não está no `SHA256SUMS` da E1 nem no espelho. A branch aprovada não foi
alterada.

O log da reprodução integral 25/25 da revisão de auditoria 1 foi publicado aqui como
`anexo-reproducao-e1-rev1.log`, idêntico byte a byte ao arquivo local que o relatório descreve. O script
`verifica-reproducao-e1.sh` da E1 continua sendo a evidência primária: rodá-lo reproduz o log.
