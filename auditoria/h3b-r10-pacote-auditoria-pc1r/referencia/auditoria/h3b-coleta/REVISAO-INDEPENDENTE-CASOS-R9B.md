# Revisão independente: casos-teste-r9-complemento2.tsv (21 casos: X01–X11, Y01–Y10)

Escopo: só o TSV foi lido. Nenhum SQL foi executado. Os casos novos estão em `casos-novos-r9b.tsv` (24 casos, W01–W24, 8 colunas, gerados com o módulo csv: tab, `\n`).

## 1. Expectativas permissivas

1. **`deve_permanecer` não verifica onde o mascaramento ficou (X01–X11).** O separador `||` divide a saída esperada em dois pedaços, antes e depois do literal (ex.: `...(v = '` e `'::text))`), mais `[omitido`. O teste só checa se cada pedaço aparece em algum lugar. Ele não checa se os pedaços estão lado a lado com `'[omitido]'` entre eles. Uma saída como `...(v = 'outra coisa'::text)) [omitido` passaria. **Correção:** exigir a saída completa, com `'[omitido]'` no lugar, como nos casos W.
2. **`[omitido` sem o `]` final.** Isso aceita formatos de máscara truncados ou diferentes. Usar `'[omitido]'` completo, com as aspas.
3. **X10: o literal `'prod'` fica sem expectativa.** Ele não está em `segredos` nem em `deve_permanecer` (o pedaço termina em `(env = '`). Isso pode ser intencional, mas tem de estar documentado.
4. **A coluna `esperado` está correta.** Nenhum caso aceita várias classes (`A|B`). Os casos Y exigem a entrada inteira em `deve_permanecer`, o que é rigoroso.

## 2. Incoerências entre a regra e os casos

1. **X10 contradiz a regra.** A regra diz "conjunto **imediatamente** vizinho". Em `(k = 'clientSecret') AND (env = 'prod') AND (v = 'gullcrestx')`, o segredo está a dois conjuntos de distância e o caso exige que seja mascarado. Pela regra como está escrita, só `'prod'` seria mascarado, e X10 falharia de propósito. É preciso decidir uma das duas opções:
   - (a) estender a regra a todos os literais do mesmo grupo AND (a tupla da linha original do IN), sem atravessar os limites de OR ou de parênteses; ou
   - (b) manter "imediatamente vizinho" e transformar X10 em uma sonda que falha de propósito, marcada como limitação conhecida.

   Recomendo (a), porque é a única opção que protege as tuplas `(k, env, v) IN (...)`. W09 segue a opção (a).
2. **X02 (e W06/W10) depende de um limite entre grupos que a regra não menciona.** Ao achatar `((k='mode') AND (v='x')) OR ((k='refreshToken') AND (v=segredo))`, o conjunto `(v = 'x')` fica imediatamente **antes** de `(k = 'refreshToken')`, ligado por OR. A regra diz "antes ou depois, por AND/OR", e X06 usa o vizinho anterior. Logo, a regra literal mascararia `'x'`, mas X02 exige que `'x'` permaneça. **Correção:** reescrever a regra para "vizinho dentro do mesmo grupo entre parênteses (a linha do IN), sem atravessar o OR ou AND que separa os grupos".
3. **X04 e X05 não testam o que a condição descreve.** As condições falam do cast `::"text"` e de `CAST(... AS text)` antes da reescrita, mas a entrada já está na forma reescrita pelo PostgreSQL. Por isso X04/X05 repetem X01/X03. Esses casos só têm valor com uma fixture real (`CREATE POLICY` seguido da leitura de `pg_policies.qual`). Como tabela de entrada e saída, basta trocar o texto da condição.
4. **X02 usa `'x'` como valor.** Isso foge da convenção de valores fictícios únicos e longos, e `x` também é nome de coluna em X11. Sugiro trocar por `'serene'` ou outra palavra.
5. **X11 (`= ANY (ARRAY['refreshToken', segredo])`) segue outra regra** (elemento vizinho numa lista), mas aparece misturado com a regra de conjuntos. Nenhum caso de preservação acompanha essa regra, por exemplo `status = ANY (ARRAY['authenticated','anon'])` ou `kind = ANY (ARRAY['keyboard','mouse'])`. Sem isso, um falso positivo nessa regra passa sem ser detectado.

## 3. Lacunas de cobertura

- **Vocabulário:** os casos X só usam secret, token e key. Não há casos para auth, tokens, secrets, keys, apikey, pass, password, passwd, pwd, signature, cookie, session, credential(s) e jwt.
- **Separadores:** faltam `.`, `-` e siglas (`APIKey`, `dbPWD`). O sufixo sem separador só aparece em `CLIENTSECRET`. Os sufixos apikey, token, password e credential não têm caso.
- **Formas do deparser:** faltam `IS NOT DISTINCT FROM` (que o PostgreSQL deparseia como `NOT (... IS DISTINCT FROM ...)`), `(col)::text` para colunas varchar, `('x'::character varying)::text`, `::bpchar`, colunas qualificadas e funções no lado esquerdo, OR de três ou mais grupos, grupo dentro de OR dentro de AND, e ANY no conjunto vizinho.
- **NOT IN de várias linhas** (AND de ORs) não tem caso.
- **Corpos plpgsql** (`IF ... AND ... THEN`) não têm caso. X08 só cobre SQL simples.
- **Preservação:** faltam passport, cookiecutter, keynote e author, vizinhos sem literal de texto, `auth.jwt() ->> 'role' = 'service_role'` e o literal vazio com cast varchar.
- **Sonda de lacuna fora da regra:** uma chave JSON sensível comparada a um literal (`(claims ->> 'api_key') = 'valor'`). Esse padrão é realista em políticas Supabase e escapa da regra de conjuntos (W14).
- **Classe OMITIDO:** nenhum caso a exercita neste arquivo.

## 4. Casos novos (W01–W24)

| Faixa | O que cobre |
|---|---|
| W01–W05 | IS NOT DISTINCT FROM, coluna varchar, literal `::character varying`, `::bpchar`, coluna qualificada com `lower()` |
| W06–W08 | OR de três grupos (os grupos vizinhos devem ficar intactos), aninhamento AND/OR, ANY no conjunto vizinho |
| W09 | segredo a dois conjuntos de distância, em ordem invertida (depende da decisão 2.1) |
| W10, W16 | NOT IN de duas linhas; NOT IN com sigla `dbPWD` |
| W11–W13 | sufixo `stripeapikey`, `smtp.pass`, corpo plpgsql com `adminPasswd` |
| W14 | sonda: chave JSON `api_key` |
| W15 | `'authenticated'` antes do nome sensível na mesma cadeia AND (a perda é tolerada, sem exigência em nenhum sentido) |
| W17–W24 | preservações (8 casos) |

Os casos W exigem a saída completa com `'[omitido]'`. Se o motor usar outro formato de máscara, ajuste a constante no gerador (`/tmp/h3bq/rev9b/gen/gerar.py`). W06, W09, W10 e W14 dependem das decisões 2.1 e 2.2 e devem ser revisados junto com elas.
