# Registro da aprovação independente da E0 e da autorização da E1

Documento separado, criado na branch `h3b-r10-e1-lexer-shadow`. Os artefatos da v5
(`auditoria/h3b-r10-desenho-v5`, commit `2e59ed365ae8903511dedf1c12f0c7e789bd721d`)
não foram alterados: a declaração histórica "E0 não aprovada" que consta neles
continua valendo como registro do estado na data em que foram publicados.

## Decisão registrada

| Item | Conteúdo |
|---|---|
| Data | 08/12/2026, 17:11 UTC (14:11 em Brasília), mensagem do titular "ConciergeIA — H3-b / R10 — Autorização de implementação da E1" |
| Quem decidiu | Auditoria independente (GPT), repassada pelo titular |
| Objeto aprovado | E0 = desenho R10 até a v5 (contrato de entrada do avaliador C2), branch `auditoria/h3b-r10-desenho-v5`, commit `2e59ed3` |
| Escopo autorizado | Somente a E1: analisador léxico em SQL puro + portões G1–G8, em modo sombra, preservando o comportamento da R9 |

## O que a autorização cobre

- Analisador léxico em SQL puro, conforme a seção 5 do desenho v3 (cobertura contígua, concatenação igual ao texto original, comentários/espaços/literais preservados, sem extensões, funções temporárias ou DDL, sem dependência de locale, compatível com `standard_conforming_strings` ON e OFF).
- Portões G1–G8 conforme a seção 5.2 do v3, cada um com diagnóstico (motivo, localização, evidência). G9 não antecipado.
- Modo sombra: analisar, classificar e registrar diagnósticos sem interferir na saída do motor R9.
- Testes 1–10 e entregáveis 1–12 da mensagem de autorização.

## O que a autorização NÃO cobre

- Etapas E2–E6 (classificação de nomes, papéis de colunas, decodificação semântica, árvore sintática, regras R1–R8, G9).
- Conectar a E1 ao fluxo operacional dos quatro blocos; substituir etapas estruturais da R9; alterar os quatro blocos SQL.
- Integração na `main`, PR como se a implementação estivesse aprovada para integração, merge, publicação ou deploy.
- Migrations; SQL no Lovable, no Supabase ou em produção; permissões, segredos, agendamentos ou infraestrutura.
- Alterar artefatos congelados da R9, da R9A ou das versões anteriores da R10.

## Estado após a entrega

A E1 é entregue para auditoria independente. Nenhum critério da E1 é declarado
aprovado por este documento; a avaliação cabe ao auditor. A E2 não foi iniciada.
