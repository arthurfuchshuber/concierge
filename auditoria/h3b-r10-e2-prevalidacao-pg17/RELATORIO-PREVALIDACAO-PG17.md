# H3-b / R10 · E2 · Pré-validação do TA-13 no PostgreSQL 17.6 (alternativa C, passos 1 a 6)

Autor: Claude. Parecer do autor, NÃO independente. O escopo foi recomendado pelo avaliador (GPT) e executado sob a regra do titular de seguir direto as etapas sem código e sem produção.

Restrições respeitadas:
- Só ambiente isolado e a R9 ATUAL.
- Nenhum código da E2; nenhuma branch de implementação; PC-1r, PC1-I2 e R-ALIN-19 não integrados.
- R9, R9A, E1, E2, oráculos, fixtures e congelados intactos. O `verifica-prevalidacao-pg17.sh` confere pelo SHA256SUMS de cada pasta.
- Supersedes não aplicados.
- Sem E3, E4, TA-14, migration, produção, secrets, PR ou merge.
- **L1 continua NÃO autorizado.**

Esta pré-validação não é o TA-13 da implementação, que roda sobre o código congelado da E2 em L2, nem é L2.

Branch `auditoria/h3b-r10-e2-prevalidacao-pg17`, derivada de `865b740`. O congelamento `efe942b` (casos e expectativas) foi commitado antes de qualquer execução no 17.

## Resultados por passo

| Passo | O que foi feito | Resultado |
|---|---|---|
| 1 | PostgreSQL 17.6 compilado da tag oficial `REL_17_6` do espelho `github.com/postgres/postgres`, commit conferido `7885b94dd81b98bbab9ed878680d156df7bf857f`. Opções: `--with-icu --with-ssl=openssl --with-uuid=e2fs`. Instalado em `/opt/pg17`, `initdb` UTF8 C.UTF-8, porta 5437, socket em `/tmp`. Fixtures t3, t9, tpol e o banco do oráculo copiados do 16.16 (`pg_dump` → `pg_restore`, mesmo encoding e locale, papéis globais antes) | `170006`, UTF8, scs on. Restauração com 0 avisos nos 4 bancos. O 16.16 não foi tocado |
| 2 | Códigos de token do `gram.h` gerado do REL_17_6 contra os fixados no `oraculo-lexer/pgscan.c` (258–274). O oráculo foi compilado contra o 17.6 | Iguais. 268–275 também iguais. As palavras-chave (> 275) mudam de número, e nenhum código depende disso |
| 3 | Diferencial modelo (`pc1r3_ref.py`, intacto) × `core_yylex` do 17.6: mesmos corpora e sementes da revisão 3, on e off. Catálogos lidos dos bancos restaurados no 17 | 158.670 textos por sessão; 0 divergência; 0 "modelo aceita, real rejeita". Tabela idêntica à do 16.16 (`diff` vazio) |
| 3b | Lexer real 16.16 × 17.6 nos mesmos textos | 10.042 textos mudam de fronteira, todos com `\v`; 0 mudança sem `\v`. 15 textos só trocam a classe IDENT → palavra-chave (palavras novas no 17: `error`, `keep`, `path`, `plan`, `source`), com fronteiras iguais |
| 4–5 | 17 casos congelados (V01–V09 de `\v`, R01–R08 dos outros itens da R4e) no lexer real 16 e 17 e no modelo | 17/17. Um esperado congelado meu estava errado (R07), corrigido por sobreposição, ver abaixo |
| 6 | Linha de base P6 (`linha-de-base-r9-p6.sh` e comparador intactos) com tudo no 17.6: suíte, corpus, blocos 1–4 com oráculo de relógio e fixture tr, R9A e testes negativos | `LINHA_DE_BASE OK`. Mesmas linhas de resultado que no 16.16. Blocos 1 e 2 byte a byte iguais aos do 16.16. Testes negativos 40/40, iguais. 0/55 segredos |

## Achados

1. **`\v` no 17 (confirmado no `scan.l` e no lexer real).** Ele passa a ser espaço, inclusive na continuação de literal (V03/V04: `'a'\v\n'b'` vira `'ab'` no 17).
   - O modelo vigente recusa (R4e) todo `\v` fora de literal. Isso é falha fechada: nenhuma divergência e nenhum vazamento.
   - No 17 a recusa é desnecessária e omite campos que o servidor aceita. A R4e da implementação deve ser versionada, como já previsto no C2:
     - no 17, `\v` vira espaço;
     - a continuação com `\v` vai para a R4d, porque tem comentário em continuação.
   - Decisão de implementação. Não alterei o modelo.
2. **Demais itens da R4e no 17:** lixo depois de número ou parâmetro, `""`, `U&` com scs off e escape Unicode inválido em `E''` dão o MESMO erro no 16 e no 17. O UESCAPE válido tem os mesmos tokens. Ficam como estão.
3. **R07, esperado congelado errado (meu).** O escape Unicode inválido em `U&''` é tratado no `base_yylex` do parser (`str_udeescape`), não no `core_yylex`. Por isso o lexer real aceita nas duas versões.
   - O modelo recusa: sentido seguro.
   - Corrigido em `correcao-congelamento-pg17.tsv`, sem editar o congelado.
4. **Palavras-chave novas do 17** (`error`, `keep`, `path`, `plan`, `source`): a fronteira é a mesma, só a classe gramatical muda.
   - Não afeta o modelo nem o oráculo: o oráculo só usa os códigos fixos e o teste `> 274` com o valor `as`.
   - A comparação 3b separa esse caso. O refinamento foi declarado depois da 1ª execução: na estrita, eram 30 mudanças "sem `\v`", todas por esse motivo.
5. **R9 atual no 17.6:** a saída é idêntica à do 16.16 em tudo o que a linha de base cobre. Não há diferença 16 × 17 a relatar.

## Limitações

- O binário é x86_64; a produção é aarch64. O lexer não depende da arquitetura, mas isso não foi testado em aarch64.
- As fixtures vieram do 16.16 por dump. O esquema real de produção não foi usado (TA-14, fora da E2).
- A reprodução independente segue pendente. A receita A (container oficial `postgres:17.6@sha256:00bc8661…`) e a B (CI) estão no `PREPARACAO-L1-E2.md`. Neste ambiente nenhuma das duas roda: não há daemon Docker e o registro responde 429.
- Não mede desempenho no 17 (TA-12 é de L2).

## Parecer do autor (não independente)

O ambiente 17.6 isolado é viável e reproduzível. O lexer do 17.6 difere do 16 só pelo `\v`, e o modelo atual já falha fechado nesse ponto. A R9 atual se comporta igual no 17.6. Não encontrei bloqueador de ambiente para L1.

Pendências para L1/L2:
- R4e versionada (C2);
- TA-13 sobre o código;
- TA-12;
- reprodução independente.

L1 continua dependendo de autorização expressa do titular.
