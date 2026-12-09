<!-- gerado por gera-tabela-e2.py a partir dos arquivos de resultado; não editar à mão -->

**A. Teste de comportamento: 298 casos congelados (matriz-e2.tsv), por componente e sessão**

| Componente | Casos | Sessão on | Sessão off | Aprovados em todas as sessões |
|---|---|---|---|---|
| DEC | 30 | 28/28 | 2/2 | 30/30 |
| NOME | 71 | 71/71 | 71/71 | 71/71 |
| PAPEL | 52 | 52/52 | 52/52 | 52/52 |
| POS | 35 | 35/35 | 35/35 | 35/35 |
| DOBRA | 52 | 52/52 | 52/52 | 52/52 |
| DIN | 42 | 42/42 | 42/42 | 42/42 |
| ALIN | 16 | 16/16 | 16/16 | 16/16 |
| Total | 298 | 296/296 | 270/270 | 298/298 |

1ª execução completa (antes de qualquer correção): 564 de 566 linhas OK; falhas: P28/off, P28/on.

**B. Casos complementares (escritos depois dos mutantes; não cegos): 14 de 14 linhas OK** (7 casos × 2 sessões)

**C. Nomes (CE2/CE9)**

| Fonte | Nomes | OK | Esperado por classe |
|---|---|---|---|
| v3 | 111 | 111 | AMBIGUO 13, FORTE 45, FRACO 37, NENHUM 16 |
| inventario | 1.276 | 1.276 | AMBIGUO 22, FORTE 12, FRACO 18, NENHUM 1.224 |

**D. Codificação (X01–X10 × t3/tl1/tpol): 30 de 30 OK**

**E. CE1/CE11: fuzz (semente 20261209), referência = PostgreSQL do mesmo banco e sessão, por token**

| Banco | Sessão | Entradas | Erro do PG na sombra | Token aceito pelo PG | DECODIFICAVEL = PG | Conservador (motivo) | NAO_TEXTO | Divergências | > 0x7F por escape fora de UTF8 | Esqueleto fora de UTF8 |
|---|---|---|---|---|---|---|---|---|---|---|
| t3 (UTF8) | on | 10.000 | 0 | 7.541 | 5.832 | uescape 460 | 1.371 | 0 | 0 | 0 |
| t3 (UTF8) | off | 10.000 | 0 | 5.618 | 4.190 | uescape 179 | 1.371 | 0 | 0 | 0 |
| tl1 (LATIN1) | on | 10.000 | 0 | 7.282 | 5.180 | codificacao_nao_utf8 440, uescape 457 | 1.325 | 0 | 0 | 0 |
| tl1 (LATIN1) | off | 10.000 | 0 | 5.682 | 3.707 | codificacao_nao_utf8 601, uescape 169 | 1.325 | 0 | 0 | 0 |
| tpol (SQL_ASCII) | on | 10.000 | 0 | 7.132 | 5.180 | codificacao_nao_utf8 290, uescape 457 | 1.325 | 0 | 0 | 0 |
| tpol (SQL_ASCII) | off | 10.000 | 0 | 5.554 | 3.707 | codificacao_nao_utf8 473, uescape 169 | 1.325 | 0 | 0 | 0 |

Resultado do fuzz: aprovado.

**F. CE8/CE10: saída da E1 com as CTEs da E2 na mesma consulta**

| Conjunto | Sessão | Linhas | Igual à E1 aprovada | Anotações da E2 |
|---|---|---|---|---|
| casos106_e1 | off | 106 | sim | 401.945 |
| casos106_e1 | on | 106 | sim | 401.945 |
| casos298 | off | 298 | sim | 7.586 |
| casos298 | on | 298 | sim | 7.586 |
| fuzz_t3 | off | 10.000 | sim | 137.026 |
| fuzz_t3 | on | 10.000 | sim | 137.026 |
| fuzz_tl1 | off | 10.000 | sim | 137.415 |
| fuzz_tl1 | on | 10.000 | sim | 137.415 |
| fuzz_tpol | off | 10.000 | sim | 137.415 |
| fuzz_tpol | on | 10.000 | sim | 137.415 |
| regressao1949 | off | 1.949 | sim | 342.132 |
| regressao1949 | on | 1.949 | sim | 342.132 |

Anotações idênticas nas sessões on e off (SHA-256 de todas as linhas): casos106_e1 sim, casos298 sim, fuzz_t3 sim, fuzz_tl1 sim, fuzz_tpol sim, regressao1949 sim.

Blocos reais (tpol): E1 byte a byte igual à aprovada em 8 de 8 execuções (bloco × sessão, jit off e padrão); saída da R9 inalterada na mesma transação em 8 de 8.
Anotações por bloco e sessão: bloco1/off 5.548; bloco1/on 5.548; bloco2/off 14.484; bloco2/on 14.484; bloco3/off 0; bloco3/on 0; bloco4/off 0; bloco4/on 0.

**G. CE12: mutantes, 1ª rodada (antes dos complementares e da correção do §2.7): MORTO 70; VIVO 7**

| Mutante | Componente | Descrição | Resultado |
|---|---|---|---|
| MN16 | NOME | OAuth não é uma palavra | VIVO |
| MQ07 | POS | chave de construtor sem conferir posição par | VIVO |
| MG13 | DIN | FRAG junta literais através da variável | VIVO |
| MG14 | DIN | atribuição sem exigir expressão inteira | VIVO |
| MA03 | ALIN | marcador em qualquer posição cobre | VIVO |
| MA05 | ALIN | texto com [omitido não é barrado | VIVO |
| MA06 | ALIN | candidata nula não é barrada | VIVO |

**G. CE12: mutantes, rodada final: MORTO 70; MORTO_SO_COMPLEMENTAR 6; VIVO 1**

| Mutante | Componente | Descrição | Resultado |
|---|---|---|---|
| MN16 | NOME | OAuth não é uma palavra | MORTO_SO_COMPLEMENTAR |
| MQ07 | POS | chave de construtor sem conferir posição par | MORTO_SO_COMPLEMENTAR |
| MG13 | DIN | FRAG junta literais através da variável | MORTO_SO_COMPLEMENTAR |
| MG14 | DIN | atribuição sem exigir expressão inteira | MORTO_SO_COMPLEMENTAR |
| MA03 | ALIN | marcador só cobre a mesma posição (fenda com mesma quantidade de unidades) | MORTO_SO_COMPLEMENTAR |
| MA05 | ALIN | texto com [omitido não é barrado | MORTO_SO_COMPLEMENTAR |
| MA06 | ALIN | candidata nula não é barrada | VIVO |

**H. CE13: desempenho nos blocos reais (tpol), execução publicada em resumo-blocos-e2.json** (razão = (t_r9 + t_E1+E2) / t_r9; meta ≤ 2 e total < 30 s)

| Bloco | Sessão | t_r9 (s) | E1+E2, jit off (s) | E1+E2, jit padrão (s) | Razão jit off | Razão jit padrão | Total jit off (s) |
|---|---|---|---|---|---|---|---|
| bloco1 | off | 3,88 | 0,39 | 0,36 | 1,10 | 1,09 | 4,27 |
| bloco1 | on | 3,91 | 0,38 | 0,40 | 1,10 | 1,10 | 4,29 |
| bloco2 | off | 1,11 | 0,90 | 0,90 | 1,81 | 1,81 | 2,00 |
| bloco2 | on | 1,03 | 0,91 | 0,92 | 1,88 | 1,89 | 1,94 |
| bloco3 | off | 0,31 | 0,15 | 0,15 | 1,48 | 1,50 | 0,46 |
| bloco3 | on | 0,32 | 0,15 | 0,15 | 1,47 | 1,48 | 0,47 |
| bloco4 | off | 0,34 | 0,14 | 0,15 | 1,42 | 1,44 | 0,49 |
| bloco4 | on | 0,37 | 0,15 | 0,14 | 1,42 | 1,39 | 0,53 |
