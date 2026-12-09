# H3-b · R10 · E2: congelamento (antes de qualquer código)

Este commit congela as expectativas e as regras da E2. O código da E2 só entra em commits posteriores.
A reprodução confere, com `git diff <este commit> HEAD`, que nenhum arquivo daqui mudou.

- **Desenho aprovado:** `00b0d1b` (branch `auditoria/h3b-r10-e2-desenho`). O titular escolheu este head em 09/12/2026.
  O pedido citava `6c1da8f`, que é a revisão corretiva 1, anterior à aprovação.
- **E1 aprovada:** `65cc421`. A pasta `auditoria/h3b-r10-e1/` não muda.
- **Pacote de referência:** `auditoria/` do commit `2e59ed3` (v3, v4 e v5).
- **Branch:** `h3b-r10-e2-implementacao`, só local. Sem push, PR ou merge.

## 1. Ajustes de expectativa (decisão do titular, 09/12/2026)

O titular declarou que não houve outros ajustes do auditor na matriz. Os 298 casos foram preservados.

Ao montar o léxico, apareceram 4 expectativas incompatíveis com o passo 7 do v3, congelado na E0, e com a D-E2-1
aprovada. O passo 7 diz que um núcleo seguido de componente fora de todos os tipos é AMBIGUO.

- **Matriz:** `N46 session_user` passa de NENHUM para AMBIGUO. A D-E2-1 diz que este falso positivo se resolve pela
  posição (FUNCAO_SEM_PARENTESES, caso Q11), não pelo léxico.
- **Inventário:** `credentials_released_at`, `credentials_released_by` e `pgp_key_id_w` passam de FRACO para
  AMBIGUO. Têm a mesma forma de `password_policy_x`, que o v3 congelou como AMBIGUO. Nenhuma regra única dá FRACO a
  estes 3 e AMBIGUO a `password_policy_x`.

O titular escolheu AMBIGUO para os 4, no cartão de decisão. `verifica-congelamento-e2.py` prova que são as únicas
diferenças em relação à proposta e ao inventário do desenho. Nos dois arquivos, a classe e a justificativa são as
únicas colunas alteradas.

## 2. Arquivos congelados

| Arquivo | Conteúdo |
|---|---|
| `matriz-e2.tsv` | 298 casos, igual a `matriz-e2-proposta.tsv` exceto N46 |
| `inventario-e2.tsv` | 1.276 identificadores reais, 79 com classe congelada; igual ao inventário do desenho exceto 3 |
| `lexico-e2.tsv` | Léxico completo (tipo, termo, origem, nota). A origem é v3, v2, v1, D-E2-5 ou "completado E2" |
| `referencias-e2.sha256` | SHA-256 dos 111 nomes do v3 (`nomes-r10-v3.tsv`), do v3, do oráculo v4, da sombra E1 e dos arquivos do desenho |
| `gera-textos-e2.py` → `textos-e2.tsv` | Texto SQL que cada caso entrega à sombra (regra no cabeçalho do script) |
| `linha-de-base-e1-e2.py` → `linha-de-base-e1-e2-{on,off}.csv` | Saída da E1 aprovada nos 298 casos (decisão, portões, diagnósticos). CE8 exige igualdade byte a byte |
| `verifica-congelamento-e2.py` | Verificador deste congelamento (8 conferências) |

Os 111 nomes do v3 valem por referência ao SHA-256, sem cópia.

## 3. Completamentos do léxico (marcados "completado E2" ou com origem v1/v2)

O v3 deixa listas abertas, escritas com "…". Elas foram fechadas assim:

1. **Fornecedores:** só `stripe`, `openai` e `aws`, os exemplos escritos na v2. Um fornecedor fora da lista deixa
   `key` como AMBIGUO, que também aciona proteção.
2. **Palavra comum:** só os termos escritos no v3. Nenhum termo novo.
3. **`smtp` e `basic` como qualificador forte.** São prefixos conhecidos dos colados `smtppass` e `basicauth`, que são
   FORTE no v3.
4. **`access` como qualificador de `code`.** Vem do v1; `access_code` é FORTE no v3.
5. **`pass` isolado é AMBIGUO.** O v3 só define `pass` em composto. Foi escolhido o lado conservador, igual a `auth`
   isolado.
6. **`authorization` como último componente, com qualificador fora de x/proxy/http/basic/bearer, é FRACO.** É o
   caso de `awaiting_authorization` no v3.
7. **Colado com prefixo de negócio** antes de `token(s)` ou `key(s)` é FRACO. Exemplo: `maxtokens`, caso G12/F10.
   É a analogia do passo 8.
8. **Palavra comum como componente** não é núcleo colado. Exemplo: `compass_heading`.

## 4. Leitura fixada da precedência 5.3

É a única leitura que atende ao mesmo tempo os 111 nomes do v3, os 71 casos NOME e os 79 nomes do inventário,
depois dos ajustes da §1.

- **Passo 3:** o último componente do nome (ou termo de várias palavras, como `created_at`) é METADADO ou ESTADO, e
  há núcleo antes.
- **Passo 4:** DERIVADO ou VALOR depois do núcleo, ou DERIVADO antes dele.
- **Passo 5:** PARCIAL depois do núcleo.
- **Passo 7:** qualquer componente fora de todos os tipos depois do núcleo.
- **Núcleo de referência:** o último núcleo do nome.
- **`key(s)`:**
  - FORTE se algum componente anterior é QUALIFICADOR_FORTE (`service_role_key`). Esta regra prevalece sobre a
    anulação, que é o lado conservador;
  - senão, anulado (FRACO) se o componente imediatamente anterior é de negócio;
  - `keys` final anulado se o componente imediatamente anterior é QUALIFICADOR_LISTA.
- **Literais:** além da quebra por não alfanumérico e camelCase, a fronteira entre letra e dígito também separa
  componentes. Sem isso, `'tailsecret9'` (G05, FRAG=SENSIVEL(secret)) não teria componente `secret`. Não é busca por
  continência. Identificadores seguem só a quebra da 5.3.

## 5. Contrato do teste de comportamento (fixado antes do código)

O teste compara `sb2_anot` com a coluna `esperado`, caso a caso. O relatório separa este teste das conferências de
consistência. Regras por componente:

**DEC** (alvo: o primeiro token literal do texto):

- `"x"` → decodificável, com valor `x` igual ao JSON da matriz;
- `NAO_DECODIFICAR` ou `REJEITADO` → não decodificável;
- `NAO_TEXTO` → classe NAO_TEXTO.

**NOME** (alvo: o primeiro identificador depois de `select`, que pode ser `U&"…"`): classe igual ao esperado.

**PAPEL** (alvo: a referência inteira, qualificada ou não): papel igual à primeira palavra do esperado. CHAVE e VALOR
"(anotação)" contam como CHAVE e VALOR.

**POS:** posição do primeiro token cujo texto é igual ao alvo (coluna `contexto`).

- `NAO_IDENTIFICADOR` → nenhuma anotação de posição com esse texto.
- Q09 e Q10 têm alvo literal (`'password'`, `'apikey'`).

**DOBRA:**

- `"x"` → dobra com valor `x`;
- `NAO_DOBRAVEL` → não dobra, com o motivo do contexto (`motivo=…`).

**DIN:** os três campos `ASSOC`, `NOME` e `FRAG` iguais ao esperado, ou `SEM_SEGMENTO (dobra: x)` para G42.

- `NOME=SENSIVEL` ⇔ classe FORTE, AMBIGUO ou INDETERMINADO; `NOME=NEUTRO` ⇔ FRACO ou NENHUM; `NOME=-` ⇔ ASSOC não
  EXATA.
- `FRAG=SENSIVEL(t,…)` lista os termos do léxico achados, em ordem alfabética, sem repetição.
- FRAG examina só os literais que são operandos diretos da cadeia `||` ou da chamada `concat`/`concat_ws`, com
  parênteses de agrupamento e casts. Ficam fora os literais em subconsulta (G08) e em argumento de outra função (G09).

**ALIN:** a primeira palavra (`R9_COBRE`, `R9_NAO_COBRE` ou `INDETERMINADO`) deve ser igual. Se o esperado traz
`n/m`, a contagem também deve ser igual.

- Uma corrida de literais constantes ligados por `||` no mesmo nível é uma fenda (colapso, A05).
- A candidata `NULL` do contexto é candidata nula (A11).

## 6. O que vem depois

Nesta ordem:

1. Código SQL da E2 (`sombra-e2.base.sql`, gerado como `sombra-e2.sql` = sombra E1 + CTEs da E2) e harness.
2. Mutantes, escritos antes da 1ª execução completa.
3. Testes, CE1–CE16, relatório e reprodução.

Casos escritos depois do código entram só como complementares, em arquivo próprio. Correção de expectativa, só por
`supersede-e2.tsv`.
