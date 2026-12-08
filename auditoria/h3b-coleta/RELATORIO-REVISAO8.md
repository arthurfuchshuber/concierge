# H3-b · Pacote de coleta · Revisão 8 do motor de proteção

**Situação: NÃO aprovado.** Esta revisão foi preparada para nova auditoria independente. Nada foi executado em
produção, nenhum dado real foi acessado, nenhuma migration foi criada ou aplicada e nenhum código da aplicação mudou.

## 1. Método

1. **Congelamento antes da implementação**, em dois commits:
   - `fb3a9fc`: 114 casos novos (`casos-teste-r8.tsv`), `supersede-r8.tsv` e a fixture r8.
   - `a416930`: a revisão independente dos casos (`REVISAO-INDEPENDENTE-CASOS-R8.md`). Um revisor leu só os casos,
     sem ver o motor. Resultado: 30 casos novos (R01–R30), 6 casos de `column_default` (D01–D06) e cobrança mais estrita
     em 33 casos. Entre os ajustes: listar cada trecho do segredo segmentado; G22 deixou de ser limitação; L02 da r7
     passou ao esperado da r8.
2. **Linha de base:** o motor da r7, rodado contra os casos novos, reprovou 109 dos 150
   (`resultado-motor-r7-nos-casos-r8.csv`).
3. **Execução:** PostgreSQL 16.15 local descartável, UTF-8, sessão `default_transaction_read_only = on`, com
   `standard_conforming_strings` em ON e em OFF. As matrizes saem direto do CSV do `psql`, sem edição manual.
4. **Expectativas alteradas depois da 1ª execução: 3 casos da r7** (`supersede-r8-pos-execucao.tsv`). Os três estão
   marcados como tal na matriz e explicados em 4.2. Nenhuma outra expectativa congelada mudou.

## 2. O que mudou no motor

Os modos texto, SQL e ACL foram mantidos, e os indicadores também: `modo`, `motivo_do_modo_texto`,
`textos_nao_exibidos_integralmente`, `definicao_integral` e `situacao_da_definicao`.

**Regra geral nova:** todo literal depois de nome sensível é mascarado. A forma de chegar ao literal não importa:
atribuição, comparação (`= <> != ~~ LIKE IN IS DISTINCT FROM`), `DEFAULT`, `SET ... TO`, `CASE x WHEN`, função, cast,
parênteses, `||`, literal tipado, `U&''`, `E''`, forma invertida (`'x' = nome`, `INTO`, `AS`) ou par jsonb.

**A exceção genérica de enum saiu.** Ficam só estas exceções, cada uma com contexto verificável:

| Exceção | Por que é verificável |
|---|---|
| Literal vazio `''` que não é seguido de `\|\|` nem de outro literal | Não contém valor |
| `jsonb_typeof(...)` comparado a `object`, `array`, `string`, `number`, `boolean` ou `null` | É o resultado da função, um conjunto fixo. Qualquer outro valor é mascarado (S5t) |
| Par dentro de lista `IN (...)` / `IN` de linhas / `= ANY (ARRAY[...])`, quando a palavra sensível é parte de outra palavra (`authenticated`, `awaiting_authorization`) | Na lista, os literais são valores comparados, não nome/valor. Quando a palavra sensível é componente inteiro (`'auth_hint'`), o par é mascarado mesmo na lista. Nome forte nunca entra na exceção |
| 1º argumento de `current_setting(...)` | É o nome da configuração, não o valor |
| UUID canônico seguido de `::uuid`, fora de contexto sensível | Constante tipada de identificador. Sem o cast, ou depois de nome sensível, é mascarado (G12, G14, R29) |

**Literais sem nome sensível.** A regra S8 da r7 olhava só o maior trecho contínuo. Agora também são mascarados:

- **S8b:** literal segmentado de 16+ caracteres com 4+ passagens letra→dígito, inclusive através de `- _ . : ~ | , = + /`
  e espaço.
- **S8c:** literal de 24+ com dígito e maiúscula.
- **S8d:** 4+ passagens minúscula→maiúscula, mesmo sem dígito.
- **S8e:** literal de 20+ com 10+ dígitos seguidos e uma letra.
- **S8f:** literal curto de alta diversidade: 10+ caracteres, minúscula, maiúscula e 3 passagens letra→dígito.
- **S8u / TU:** os mesmos critérios em token sem aspas, por exemplo dentro de comentário.

Ficam de fora a URL com `://` e o UUID canônico.

**Concatenação e expressões:**

- **Propagação** (PK1/PK2, até 8 passos): o literal seguinte também é mascarado depois de `||`, de vírgula de
  argumentos ou de adjacência. No modo texto, a adjacência só vale entre linhas. Um literal ainda aberto depois disso
  faz o detector residual omitir o campo inteiro (C14).
- **`CASE ... END`** depois de nome sensível: a expressão inteira é mascarada.
- **Argumentos literais** de `format()`/`RAISE` com formato sensível e de funções de chave
  (`vault.create_secret`/`update_secret`, pgcrypto, `sign`/`verify`).
- **Literal terminado em `nome=`, `password ` ou `Bearer `** seguido de `||`, e `PASSWORD 'x'`.
- **`INSERT` posicional:** o literal na mesma posição de uma coluna sensível, com até 24 colunas antes dela.
- **Contexto que não aparece no texto:** quando o nome da função termina em palavra forte (`get_api_key`) ou quando é o
  `column_default` de uma coluna com nome sensível (pelo `column_name` ao lado), todos os literais do campo são
  mascarados.

**Fallback:**

- **Barra invertida e `$tag$`:** o modo texto ganhou os passos TE (`E''` com escapes, o valor inteiro) e TD
  (`$tag$...$tag$`, o valor inteiro).
- **Comparações e prefixo:** o passo TC (comparações e prefixo de expressão) foi movido para antes do M5.
- **Detector residual mais estrito:**
  - omite o campo quando `[omitido]` vem colado em letra ou dígito;
  - omite o campo quando um literal continua depois de uma máscara;
  - com `todos_literais`, quando o modo é texto e há aspas, o campo inteiro é omitido.
- **Motivo novo de fallback:** `texto já contém a marca [omitido`.
- **Identificador entre aspas duplas com apóstrofo:** agora exige o par de aspas duplas. Na r7, a aspa de fechamento de
  `"api_key" := 'x'` mandava o campo ao modo texto à toa.

**Execução:** os passos viraram uma tabela (`passos`), aplicada por CTE recursiva, um passo por iteração para todos os
textos. O detector residual virou a tabela `residuos`, aplicada do mesmo jeito.

- **Motivo:** o PostgreSQL guarda só 32 expressões regulares compiladas. Com cerca de 100 padrões aplicados linha a
  linha, cada linha recompilava todos, e o teste passou de 3 minutos.
- **Resultado:** o teste leva cerca de 5 s e cada bloco menos de 1 s.

## 3. Resultados (execução real)

| Verificação | ON | OFF | Diferença ON × OFF |
|---|---|---|---|
| Casos (`teste-mascara-resultado.md`) | 573/573 | 573/573 | CSV idêntico byte a byte |
| — 423 da r7 (157 texto, 157 SQL, 94, 11, 4) | 423/423 | 423/423 | — |
| — 150 novos (114 + 36) | 150/150 | 150/150 | — |
| Inspeção do repositório: 440 itens | 438 intactos, 2 mascarados | igual | CSV idêntico byte a byte |
| Blocos 1–3 | sem erro, stderr vazio | sem erro | idênticos byte a byte |
| Bloco 4 | sem erro, stderr vazio | sem erro | só o valor `standard_conforming_strings` (on/off) na Q15c e o `tamanho_caracteres` (1215/1216) |
| Segredos semeados (r6 + r7 + r8 = 49) | 0 em qualquer saída | 0 | — |
| Trechos legítimos que devem aparecer na Q6 | 10/10 | 10/10 | — |
| Motor idêntico nos 4 blocos | SHA-256 `d75bb1092b4734bd93654e850fbb95f29d325e25824a3e00d99cec15b52ceb80` | | |
| Somente leitura | `scan.py` e sqlparse sem comando de escrita | | |
| Reprodução | regenerar com `build8.py`, `assemble8.py`, `mktest8.py` e `mkinspecao8.py` dá os mesmos SHA-256 | | |

A diferença do bloco 4 é legítima: a Q15c informa o próprio valor de `standard_conforming_strings` da sessão. O
`verifica8.py` normaliza esse valor e confirma que não há nenhuma outra diferença.

Q6 (bloco 2): toda definição alterada sai com `definicao_integral = false` e
`situacao_da_definicao = "mascarada em N trecho(s): não é a definição integral"`. A comparação é byte a byte com o
original. As 12 funções estão em `verificacao-blocos.md`, seção 5.

## 4. Classificação

### 4.1 Corrigido e comprovado (casos congelados antes, aprovados em ON e OFF)

- **P0 E05:** N01–N40, R01, R02, R10–R18, R29, D01, D03 e o E05 da r7.
- **P0 E06:** G01–G22, R07–R09, D05 e o E06/E08 da r7. G22 era limitação e foi corrigido.
- **P1 concatenação:** C01–C24, R06, R18, R30 e Q26.
- **P1 estruturas e fallback:**
  - Q01–Q26 e R19–R28;
  - comentários, `E''` com escapes, `$tag$` com espaço e com `$`, `$$`, aspas dobradas dentro do valor,
    identificadores delimitados, `U&''`, `RAISE`/`format`, `ALTER ROLE ... PASSWORD`, conninfo, `INSERT`, JSON em
    literal, `json_object`, `jsonb_set`, `vault`, `pgcrypto`.
- **Preservados** (r7 e casos novos):
  - `authenticated`, `service_role`, `anon`, `credentials_released_*`, `city_key`, `lease_token`, `*_tokens`,
    `price_keys`, `project--<UUID>`;
  - ACL da Q4;
  - UUID com `::uuid`, versões, ids de modelo, datas, `Content-Type`.

### 4.2 Testado, mas com ressalvas

- **Dois falsos positivos voltaram no código do repositório.** Dos 30 que a r7 corrigiu, 28 continuam corrigidos. Os dois
  que voltaram foram mantidos de propósito:
  - `fiscal_authorization_issue`: `values (..., 'authorization_issue', '[omitido]', ...)`. Liberar par de nome sensível
    em `VALUES` deixaria passar o N35 (`insert ... (name, value) values ('auth_hint', 'sunshinepass')`).
  - `replace_permission_assignment`: `_lock_key := hashtextextended(concat_ws(':', ...), coalesce(..., 'NULL'))`.
    `_lock_key` é nome forte, e liberar literais dentro de funções depois de nome forte reabriria o C08/C09
    (`api_key := concat('a', 'b')`). Uma isenção explícita para `hashtext`/`hashtextextended` é possível, mas fica
    para decisão da auditoria.
- **Três expectativas da r7 mudaram DEPOIS da 1ª execução** (`supersede-r8-pos-execucao.tsv`):
  - **S22:** é o mesmo caso do `fiscal_authorization_issue` acima.
  - **S25 e S26:** são fragmentos sem o `in (` que os cerca na função real. Sem esse contexto, `('authorized', valor)` é
    exatamente o E05. As funções completas do repositório continuam intactas.
- **Literal vazio, `jsonb_typeof`, lista `IN`, `current_setting` e UUID com `::uuid`** são as únicas saídas visíveis
  depois de nome sensível ou sem nome. Cada uma está testada, mas é uma decisão de projeto, não uma prova.
- **Tamanho:** cada bloco tem cerca de 200 KB (na r7, de 37 a 41 KB). Não verifiquei se o editor SQL do Lovable aceita
  colar isso. Se o texto chegar truncado, o PostgreSQL dá erro de sintaxe e nada roda, porque é um único SELECT.

### 4.3 Limitação conhecida

- **E01:** segredo curto ou de baixa diversidade sem nome sensível nem contexto, como `perform login('sunshinepass')`, sai
  visível.
- **E02:** sequência longa só de letras e sem passagens de caixa sai visível.
- **E03:** literal antes de uma expressão que só no fim chega ao nome
  (`('x'::text = ((current_setting(...))::json ->> 'apikey'))`) sai visível. Isso vale para literal curto; o longo é
  pego pela S8.
- **E07:** valor sem aspas só de minúsculas depois de nome, no código, é identificador pela gramática do SQL e fica.
- **INSERT posicional:**
  - fica de fora quando há mais de 24 colunas antes da coluna sensível;
  - fica de fora quando o valor naquela posição é uma expressão com o literal dentro;
  - `INSERT ... SELECT`, `UPDATE ... FROM` e argumentos posicionais de funções fora da lista S5x não são cobertos.
- **Modo texto:** a adjacência entre literais só é tratada quando há quebra de linha entre eles.
- **Lista IN:** `status in ('valor')` com coluna não sensível fica visível por desenho.
- **Mais de 8 operandos encadeados:** o campo é omitido (é conservador, mas perde visibilidade).
- **UUID sem aspas em texto livre** (caso N05 da r6) continua visível.
- **Método:** a leitura é por expressões regulares e paridade de aspas, não por um analisador SQL completo.

### 4.4 Risco não eliminado

- O motor é heurístico. Um formato de segredo não previsto, curto, sem prefixo e sem nome sensível sai visível.
- A configuração externa do PostgREST (variáveis de ambiente, painel) continua invisível ao SQL (Q15c).
- A validação usou fixtures fictícias e o código do repositório, não o catálogo de produção.
- O desempenho foi medido só localmente. A expressão de paridade (`EVEN`/`ODD`) é quadrática no tamanho do texto. As
  maiores funções do repositório rodaram em menos de 1 s, mas uma definição muito maior em produção pode ser mais lenta.

### 4.5 Comportamento que exige inspeção separada

- Em produção, toda linha com `textos_omitidos_inteiros > 0`, `campos_sql_em_modo_texto > 0` ou
  `textos_nao_exibidos_integralmente` não vazio. Na Q6, toda função com `definicao_integral = false`. Esses textos não
  foram exibidos inteiros. Lê-los exige um pedido à parte.
- As duas isenções em aberto para decisão da auditoria:
  - `hashtext`/`hashtextextended` depois de nome forte;
  - par em `VALUES` quando nenhuma coluna do `INSERT` é sensível. Esta tem o risco do N35.

## 5. Condições para uma eventual coleta em produção

1. Aprovação da auditoria independente sobre o commit desta revisão, com os SHA-256 conferidos.
2. Autorização explícita do titular para rodar os quatro blocos (somente leitura) no editor SQL.
3. Conferir que o editor aceitou o bloco inteiro: a primeira linha do resultado tem de existir; se houver erro de
   sintaxe, nada rodou.
4. Antes de compartilhar qualquer saída, conferir os indicadores da seção 4.5.
5. Se o bloco 4 falhar por permissão no esquema `cron`, o texto do erro já é a resposta.

## 6. SHA-256 dos blocos

- `bloco1.sql`: `278aef77c7d79b82ed48b01780fd698d0e85d229948e59918dc9a4bf764871d2`
- `bloco2.sql`: `9df632ff5fbe3f674a561678084dcc62215d06e4f8a26ea9942862bc0b702573`
- `bloco3.sql`: `705b28b1fe113c1c689816876a825ba6d2b9d8c74a03106db1bf251316d6dc77`
- `bloco4.sql`: `16d764c302fe0c6c21ac49a0f48f7c37f0ddea2dbe1c17be5b6303b8aa5e8350`
- Motor (trecho entre os marcadores, igual nos 4): `d75bb1092b4734bd93654e850fbb95f29d325e25824a3e00d99cec15b52ceb80`

## 7. Arquivos

- **Blocos:** `bloco1.sql` … `bloco4.sql`.
- **Gerar:**
  - `build8.py` + `r6parts.py`: o motor;
  - `assemble8.py`: os blocos;
  - `mktest8.py`: o teste;
  - `mkinspecao8.py`: a inspeção;
  - `mkmatriz8.py`: a matriz;
  - `mkfp8.py`: os falsos positivos;
  - `verifica8.py`: a verificação dos blocos;
  - `gen_casos8.py`, `gen_complemento8.py`, `gen_revisao_independente.py`: os casos.
- **Rodar:** `runtests8.sh`, `runblocks8.sh`, `scan.py`.
- **Casos congelados:**
  - r6/r7: `casos-teste.tsv`, `esperado-157-modo-sql.tsv`, `casos-teste-r7*.tsv`;
  - r8: `casos-teste-r8.tsv`, `casos-teste-r8-complemento.tsv`, `casos-novos.tsv`;
  - expectativas trocadas: `supersede-r8.tsv` (antes) e `supersede-r8-pos-execucao.tsv` (depois da execução, marcado);
  - registro do congelamento: `CONGELAMENTO-R7.md`, `CONGELAMENTO-R8.md`, `REVISAO-INDEPENDENTE-CASOS-R8.md`.
- **Fixtures:**
  - `fixture-local.sql`, `fixture-local-r7.sql`, `fixture-local-r8.sql`;
  - `segredos-semeados*.txt` (49 segredos);
  - `devem-aparecer-r7.txt`, `devem-aparecer-r8.txt`.
- **Saídas reais:**
  - `resultado-execucao-{on,off}.csv/.err`;
  - `inspecao-repositorio-saida-{on,off}.csv/.err`, mais `.r6.csv` e `.r7.csv` como referência;
  - `saida-bloco{1..4}-{on,off}.csv/.err`;
  - `resultado-motor-r7-nos-casos-r8.csv`: a linha de base.
- **Gerados das saídas:** `teste-mascara-resultado.md` (matriz integral), `inspecao-falsos-positivos.md`,
  `verificacao-blocos.md`, `varredura-escrita.txt`.
- **Diff:** `diff-revisao7-para-revisao8.diff` (os quatro blocos).
- **Hashes:** `SHA256SUMS`.
