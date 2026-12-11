# H3-b / R10 · E2 · Consolidação dos pareceres P1–P7 e preparação do encerramento do desenho

Autor: Claude. Documento só documental. O parecer do autor NÃO é independente.

Avaliação independente: GPT, no chat de arquitetura (25), em 11/12/2026:
- 1ª avaliação da revisão 3: P1–P5 e P7 aprovados com ressalvas, P6 reprovado.
- 2ª avaliação, da correção P6: P6 aprovado com ressalvas.

O GPT declarou não ter executado pessoalmente o PostgreSQL. A avaliação dele é de desenho e de artefatos.

Branch `auditoria/h3b-r10-e2-consolidacao`, derivada de `930402d` (correção P6). Nesta tarefa:
- nada implementado;
- R9, R9A, E1, E2, oráculos e todos os congelados intactos;
- branches anteriores preservadas;
- sem PR, merge, migration, produção ou segredo.

**A implementação NÃO está autorizada.** Este documento não substitui autorização expressa do titular.

## 1. Legenda de estados

| Estado | Significado |
|---|---|
| APROVADO_DESENHO | Desenho aprovado (com ressalvas) pela avaliação independente |
| EXECUTADO | Executado por Claude no PG 16.16 local, com log e reprodução em clone limpo. Não reproduzido pelo avaliador |
| ESPECIFICADO | Critério escrito, nada executado |
| EMULADO | Executado sobre emulação do motor; não existe R9 corrigida |
| DEPENDE_AUTORIZACAO | Exige decisão do titular (oráculo, produção, implementação) |
| NA | Não aplicável nesta etapa |

Regra: nenhuma pendência de execução é contada como aprovação.

## 2. Matriz P1–P7

### P1 — Fidelidade lexical
- **Autor:** corrigido.
- **Avaliação independente:** aprovado com ressalvas.
- **Artefatos e evidências** (revisão 3, de `cc9221c` a `20d4e7b`):
  - `pc1r3_ref.py` (scan_pg3, R4d e R4e);
  - `oraculo-lexer/` (função C sobre o `core_yylex`);
  - `diferencial-lexer.py`, com resultado em `resultado-diferencial-lexer.tsv`: 158.670 textos por sessão e 0 divergência;
  - casos LX e CX3 38/38.
- **Ressalvas:**
  - só PG 16.16;
  - `\v` muda no PG 17;
  - R4e é conservadora (UESCAPE e escape Unicode em `E''` omitem o campo).
- **Pendente:** o diferencial no PG 17.6 (TA-13).

### P2 — Reinserção PC1-I2
- **Autor:** corrigido.
- **Avaliação independente:** aprovado com ressalvas.
- **Artefatos e evidências:**
  - `fuzz-estrutura-pc1r3.py`, com resultado em `resultado-fuzz-estrutura-pc1r3.txt`: 651.465 textos, 0 violação no modelo e no lexer real, 1 omissão residual fechada;
  - no oráculo e nos blocos, 0 omissão.
- **Ressalvas:**
  - a omissão residual é falha fechada (o campo é omitido inteiro);
  - o avaliador recomendou não enfraquecer a verificação para eliminá-la.
- **Pendente:** reinserção no motor real, que depende da implementação.

### P3 — Integração com a R9
- **Autor:** corrigido.
- **Avaliação independente:** aprovado com ressalvas.
- **Artefatos e evidências:**
  - `emula_pc1r3.py`, em duas passadas, com metadados do original;
  - IN 12/12; o mutante EM1 morreu;
  - 13/13 metadados iguais.
- **Ressalvas:**
  - é só emulação; não substitui a execução nas CTEs reais;
  - 4 esperados IN foram corrigidos por sobreposição justificada.
- **Pendente:** a integração real PC-1r/R9, que depende da implementação.

### P4 — R-ALIN-19
- **Autor:** corrigido.
- **Avaliação independente:** aprovado com ressalvas.
- **Artefatos e evidências:**
  - `alin_ref3.py`; AL3 12/12; o mutante MR40 morreu;
  - `resultado-valida-ref-alin3.json`: 734 pares reais, 0 mudança, 0 R9_COBRE novo.
  - O TSV correspondente só tem cabeçalho porque registra divergências e não houve nenhuma.
- **Ressalvas:** a regra está no avaliador de referência, não no motor.
- **Pendente:** a integração efetiva no motor.

### P5 — Supersedes e controles negativos
- **Autor:** corrigido.
- **Avaliação independente:** aprovado com ressalvas.
- **Artefatos e evidências:**
  - `revisa-supersedes-revisao3.py`;
  - S-PC1-1..7 necessários e suficientes; NC 8/8;
  - 0 segredo de deve_sumir;
  - oráculo não editado.
- **Ressalvas:** a aprovação técnica não autoriza alterar o oráculo.
- **Pendente:** aplicar os supersedes (DEPENDE_AUTORIZACAO).

### P6 — Linha de base
- **Autor:** corrigido na revisão 3 e de novo na correção P6.
- **Avaliação independente:** reprovado na revisão 3; aprovado com ressalvas após a correção P6.
- **Artefatos e evidências** (pasta `../h3b-r10-e2-p6/`, de `466f83f` a `930402d`):
  - catálogo fechado: R1–R7, D1–D4, V1–V3;
  - oráculo de relógio;
  - fixture com deslocamento medido;
  - comparador célula a célula;
  - `LINHA_DE_BASE OK`;
  - 40/40 variantes de testes;
  - clone limpo 7/7.
- **Ressalvas:**
  - V1: o t9 falha fechado por volta de 06/01/2027;
  - V2: virada de dia durante a execução faz falhar;
  - V3: fixture uniforme;
  - o oráculo é do mesmo autor;
  - o avaliador não reproduziu a execução.
- **Pendente:** revisão independente da equivalência semântica entre o oráculo e a Q15/Q13c; repetir no servidor de destino (TA-13).

### P7 — Protocolo TA-1 a TA-14
- **Autor:** revisado.
- **Avaliação independente:** aprovado com ressalvas.
- **Artefatos e evidências:**
  - seção P7 da revisão 3;
  - TA-11 com um mutante por regra e o matador declarado;
  - TA-8 = linha de base v2, substituída pelo comparador P6.
- **Ressalvas:** R4b, R4c, R4d, R4e e R6v são camadas redundantes; os mutantes individuais sobrevivem porque outra camada absorve.
- **Pendente:** TA-12, TA-13 e TA-14 não executados.

## 3. Estado por requisito de validação

| Requisito | Estado | Observação |
|---|---|---|
| TA-1 casos vigentes (congelados + corretivos) | EXECUTADO (modelo) | Revisão 3 |
| TA-2 estrutura independente: VR-1/VR-2 no lexer real e diferencial | EXECUTADO (modelo, PG 16.16) | PG 17.6 pendente |
| TA-3 segredo ausente na saída final | EMULADO | Precisa do motor real |
| TA-4 oráculo C2 v5 com S-PC1-1..7 | EMULADO + DEPENDE_AUTORIZACAO | Supersedes não aplicados |
| TA-5 blocos reais: só mudam campos com comentário | EMULADO | |
| TA-6 um caso aprovado por tipo de campo | EXECUTADO (modelo) | |
| TA-7 zero máscara adicional | EMULADO | Revisão 2 |
| TA-8 linha de base | EXECUTADO (PG 16.16) | Comparador P6; repetir no destino |
| TA-9 roteador e metadados iguais aos da R9 | EMULADO | |
| TA-10 situação, integridade, comentarios_mascarados | ESPECIFICADO | Precisa de código |
| TA-11 mutantes por regra | EXECUTADO (modelo) | |
| TA-12 desempenho (razão ≤ 1,15, +2 s por bloco, CE13 ≤ 2) | ESPECIFICADO | Precisa de código |
| TA-13 versão exata do PostgreSQL de destino (e, se for 17.x, diferencial lexical e `\v` no 17) | ESPECIFICADO | Ver §4.1. PG 16.16 NÃO é evidência de compatibilidade com o 17. Ambiente 17 indisponível aqui (apt.postgresql.org bloqueado) |
| TA-14 produção | DEPENDE_AUTORIZACAO | |
| Integração real PC-1r/R9 | EMULADO | Implementação não autorizada |
| R-ALIN-19 no motor | APROVADO_DESENHO | Implementação não autorizada |
| Aplicação dos supersedes S-PC1-1..7 | DEPENDE_AUTORIZACAO | |
| Revisão independente da semântica do oráculo de relógio | ESPECIFICADO | Ressalva do P6 |
| Reprodução independente das execuções pelo avaliador | ESPECIFICADO | Pendência para L2 (ver §4.2). O clone limpo do autor não substitui esta reprodução |

## 4. Critérios objetivos de liberação

**L0 — encerramento formal do desenho da E2.** O avaliador aceitou L0 condicionado aos ajustes §4.1 e §4.2, já feitos nesta versão. L0 encerra SOMENTE o desenho da E2. Registro:
- P1–P7: desenho aprovado com ressalvas;
- E2: desenho formalmente encerrado;
- implementação: não autorizada;
- integração real: pendente;
- TA-12: pendente;
- TA-13: pendente conforme a versão-alvo;
- TA-14: fora da E2 e dependente de autorização expressa;
- supersedes: não aplicados, dependentes de decisão do titular.

Condições:
- 7/7 pareceres favoráveis (já atendido: todos com ressalvas);
- este documento aceito pelo avaliador;
- registro do titular.

Não libera código.

**L1 — autorizar a implementação da E2** (PC-1r + PC1-I2 + R-ALIN-19 no motor). Exige:
- L0;
- autorização expressa do titular, com escopo (E2 só; E3 e E4 fora) e base de código;
- decisão sobre os supersedes (tomada: sobreposição, §4.3). Opções: aplicar S-PC1-1..7 por sobreposição autorizada, ou manter o oráculo e aceitar 7 reprovações documentadas;
- versão EXATA do PostgreSQL de produção informada, que vira a versão-alvo do TA-13 (§4.1). Obtida: 17.6 (§4.3).

**L2 — aceite da implementação.** Exige L1 e o código congelado antes da 1ª execução completa. Depois disso:
- TA-1 a TA-11 re-executados contra o motor real, e não mais emulados;
- TA-12 dentro do limite;
- TA-13 na versão exata de destino, conforme §4.1;
- linha de base com o comparador P6 OK no servidor de destino;
- 0/55 segredos;
- reprodução estrita em clone limpo;
- reprodução independente pelo avaliador (§4.2);
- nova avaliação independente da implementação.

### 4.1 Versão do PostgreSQL e TA-13 (ajuste 1 pedido pelo avaliador)

- O TA-13 é executado na versão EXATA do PostgreSQL de destino da implementação, informada pelo titular em L1.
- Se o destino for 17.x:
  - a validação na versão exata inclui o diferencial lexical modelo × servidor, com o oráculo `core_yylex` compilado para essa versão;
  - inclui o comportamento de `\v`, que é símbolo no 16 e espaço no 17, e a regra R4e revista para essa versão.
- Se o destino for 16.x:
  - valida-se a versão exata de destino;
  - a compatibilidade com o PostgreSQL 17 vira uma matriz adicional separada, só se for necessária (por exemplo, numa migração planejada).
- As execuções em PG 16.16 desta etapa NÃO são evidência de compatibilidade com o 17. Também não substituem a validação na versão exata de destino, se ela for outra versão 16.x.

### 4.3 Entradas de L1 já obtidas (11/12/2026, ~15:20 em São Paulo)

1. **Versão de destino.** Consultei a produção só para leitura, pelo conector do Lovable, por delegação do titular no chat do projeto. O resultado:
   - `select version()` devolve PostgreSQL 17.6 em aarch64, com server_version_num 170006;
   - server_encoding é UTF8;
   - standard_conforming_strings está on.

   Por isso, o TA-13 obrigatório é no PostgreSQL 17.6 e segue o ramo 17.x do §4.1:
   - diferencial lexical com o `core_yylex` do 17.6;
   - `\v` tratado como espaço no 17;
   - R4e revista para o 17.

   As execuções em 16.16 não servem de prova para o 17. O ambiente desta nuvem não instala o 17 (apt.postgresql.org bloqueado), então o TA-13 exige outro ambiente.
2. **Supersedes.** O titular delegou a decisão ao Claude ("essas respostas você mesmo pode conceder"). A escolha foi aplicar S-PC1-1..7 como SOBREPOSIÇÃO autorizada, sem editar o oráculo congelado:
   - o mesmo mecanismo do corretivo F1-17;
   - aplicação só dentro da implementação, depois da autorização L1;
   - continua valendo a conferência do P5 (necessários e suficientes, 0 segredo de deve_sumir).
3. **Ainda falta para L1:** a autorização expressa do titular para escrever código da E2, com escopo só E2 (E3 e E4 fora) e base de código definida. Nada disso foi concedido até agora.

### 4.2 Reprodução pelo autor × reprodução independente (ajuste 2 pedido pelo avaliador)

- As verificações em clone limpo continuam com status EXECUTADO e não mudam:
  - revisão 3: 13/13;
  - correção P6: 7/7;
  - consolidação: 17/17.
- Elas foram feitas pelo autor e provam só a reprodutibilidade do pacote pelo autor.
- A reprodução independente, isto é, a re-execução pelo avaliador ou por terceiro dos testes executados, segue PENDENTE. Ela é condição para L2 e não se confunde com o clone limpo do autor.

**L3 — produção (TA-14).** Exige L2, autorização expressa e coleta só leitura conforme o pacote H3-b. Fora do escopo da E2.

Sem L0 nada avança. Sem L1 nenhum código é escrito.

## 5. Parecer do autor (não independente) e registro de L0

L0 ACEITO pelo avaliador independente (GPT) na versão `420e7c2`, em 11/12/2026, depois dos ajustes §4.1 e §4.2.
- O desenho da E2 está formalmente encerrado: P1–P7 aprovados com ressalvas.
- L0 encerra SOMENTE o desenho.
- A implementação NÃO está autorizada. L1 depende de autorização expressa do titular.
- Integração real, TA-12, TA-13 (PostgreSQL 17.6) e reprodução independente seguem pendentes.
- TA-14 fica fora da E2.
- Os supersedes estão decididos (sobreposição) e não aplicados.

A preparação de L1, ainda sem código, está em `PREPARACAO-L1-E2.md`.
