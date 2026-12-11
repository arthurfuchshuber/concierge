# Congelamento da pré-validação do TA-13 no PostgreSQL 17.6 (antes de qualquer execução no 17)

Base `865b740`. Escopo autorizado pelo avaliador (GPT): passos 1 a 6 da alternativa C da `PREPARACAO-L1-E2.md`, só
ambiente isolado e R9 ATUAL; nenhum código da E2; nada congelado alterado; divergência = parar e documentar.

Leitura prévia (antes de rodar): `diff` de `src/backend/parser/scan.l` entre REL_16_16 e REL_17_6 mostra SÓ três mudanças
léxicas: (1) `\v` entra em `space` e `non_newline_space` (antes `horiz_space` = espaço, tab, form feed); (2) por isso
`\v` passa a valer como espaço também na continuação de literal (`whitespace_with_newline`, `special_whitespace`);
(3) o escape `\v` em `E''` passa a dar 0x0B (antes 'v'). Fora isso, só texto de mensagem de erro.

Expectativas congeladas:
- `casos-pg17.tsv`: 17 casos (V01–V09 sobre `\v`, R01–R08 sobre os demais itens da R4e) com o resultado esperado no
  lexer real 16.16, no lexer real 17.6 e no modelo vigente (`pc1r3_ref.py`, intacto).
- E-1: códigos de token 258–275 do `gram.h` gerado do REL_17_6 iguais aos fixados no `oraculo-lexer/pgscan.c` (16).
- E-2: diferencial modelo × `core_yylex` do 17.6, nos mesmos corpora e sementes da revisão 3: 0 divergência em texto
  aceito pelos dois lados e 0 "modelo aceita, real rejeita". Os textos com `\v` fora de literal caem em recusa do modelo
  (R4e), isto é, falha fechada, não divergência.
- E-3: comparação real 16.16 × real 17.6 nos mesmos textos: TODO texto cuja tokenização muda contém `\v`.
- E-4: R4e no 17: os itens lixo numérico/parâmetro, `""`, `U&` com scs off, escapes Unicode inválidos e UESCAPE ficam
  válidos (mesmo comportamento no 17); o item `\v` fica CONSERVADOR mas desnecessário no 17 (recusa o que o 17 aceita
  como espaço) — a versão 17 da R4e deve trocar a recusa por tratar `\v` como espaço, decisão de implementação (C2).
- E-5: linha de base P6 (comparador `compara-linha-de-base-p6.py`, intacto) com as fixtures t3, t9, tpol restauradas no
  17.6: suíte 747/747, corpus 440, R9A 529+217, blocos 1–4 e testes negativos iguais ao 16.16. Qualquer diferença é
  registrada como diferença 16 × 17 da R9 atual, sem correção.
