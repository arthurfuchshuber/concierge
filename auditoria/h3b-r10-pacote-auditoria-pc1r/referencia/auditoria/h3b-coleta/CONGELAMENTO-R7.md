# Revisão 7 · casos e resultados esperados congelados ANTES da implementação

Publicado antes de qualquer alteração no motor de proteção. A implementação da revisão 7 vem em commit posterior.

## Arquivos congelados

- `casos-teste.tsv`: os 157 casos anteriores, **inalterados** (122 de `3c52b52` + 35 de `20f12b9`).
- `esperado-157-modo-sql.tsv`: resultado esperado dos mesmos 157 casos quando o texto chega num campo de código SQL
  (`definicao`). Só 6 mudam em relação ao modo texto (D03, D20, D22, F02, F03, F06), todos falsos positivos antes
  aceitos; nenhum caso com segredo muda de classe.
- `casos-teste-r7.tsv`: 94 casos novos com campo, resultado esperado, trechos que devem permanecer e modo esperado.
  - S01–S36: falsos positivos encontrados na inspeção do repositório (funções e políticas, inclusive `authenticated`,
    `service_role`, `anon`, `credentials_released_*`, `city_key`), mais variações. Esperado: INALTERADO no modo SQL.
  - T01–T30: segredos fictícios em contextos SQL e PL/pgSQL (atribuição, comparação, pares jsonb, literal dentro de
    literal, aspas dobradas, E'', número, JSON em literal, definição completa no formato `pg_get_functiondef`,
    política, gatilho, valor padrão). Esperado: MASCARADO (T13: OMITIDO).
  - X01–X10: estruturas que o modo SQL não classifica com segurança (comentários, `$tag$` interna, apóstrofo em
    comentário ou identificador, barra invertida, aspas ímpares) e campos de texto livre. Esperado: modo texto.
  - L01–L14: literais legítimos longos (UUID, identificadores, enum, nomes de objeto e de configuração, versões,
    máscara de data) e dois falsos positivos aceitos. Esperado: INALTERADO no modo SQL, salvo os marcados.
  - E05–E08: limitações conhecidas do modo SQL, com o comportamento real pretendido.
- `fixture-local-r7.sql`, `segredos-semeados-r7.txt`, `devem-aparecer-r7.txt`: complemento da fixture local
  (3 funções da Q6 com o corpo real do repositório, funções e políticas com segredos fictícios em contexto SQL).
- `gen_casos.py`: script que gerou os dois TSV.

## Critérios definidos antes da execução

1. Modo texto: os 157 casos com o resultado de `casos-teste.tsv`, em ON e em OFF.
2. Modo SQL: os 157 casos com `esperado-157-modo-sql.tsv`, em ON e em OFF.
3. Os 94 casos novos com `casos-teste-r7.tsv` (classe, segredo ausente, trechos preservados e modo), em ON e em OFF.
4. Inspeção do repositório (main `4e55162`): toda função e toda política lida no modo SQL sai **INALTERADA**
   (o código do repositório não tem segredo). Qualquer divergência é relatada, não corrigida na expectativa.
5. Os quatro blocos completos com as duas fixtures, em ON e em OFF: nenhum dos 27 + 5 segredos semeados aparece;
   os trechos de `devem-aparecer-r7.txt` aparecem na Q6; sem erro e sem aviso.

## Complemento congelado antes da correção correspondente (segundo commit de congelamento)

A primeira execução dos quatro blocos com a fixture r7 (antes de qualquer publicação do motor) mostrou dois
problemas que os casos congelados não cobriam:

1. **Vazamento**: o literal de uma declaração PL/pgSQL no formato `nome tipo := 'valor'` (por exemplo
   `v_api_key text := 'FAKEfixR7a';`) não é reconhecido, nem no modo texto da revisão 6. O nome e o separador
   ficam separados pelo tipo.
2. **Falso positivo preexistente** (já na revisão 6 e não relatado): na Q4, o texto de ACL
   `authenticated=w/postgres` sai como `authenticated=[omitido]`.

`casos-teste-r7-complemento.tsv` (11 casos: A01–A04, T31–T35, S37, S38) foi publicado antes de corrigir os dois.

## Segundo complemento (comentários de linha), congelado antes de rodar os testes com o ajuste

A inspeção do repositório mostrou 5 funções mandadas ao modo texto porque a regra de comentário pegava prosa
("passa", "authorized"); uma delas (`ai_cost_open_attempt`) perdia `'object'`. A regra foi restrita a
comentário com aspas simples em número ímpar ou com nome sensível seguido de separador.
`casos-teste-r7-complemento2.tsv` (X11–X14) foi publicado antes de rodar os testes com esse ajuste.
