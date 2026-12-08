# Revisão 9 · casos congelados ANTES da correção (camelCase em IN/ANY)

Publicado antes de qualquer alteração no motor da revisão 8 (commit `cfaa756`, `engine.sql` SHA-256
`d75bb109…`, `bloco4.sql` `16d764c3…`). A correção vem em commit posterior.

## Ordem dos fatos

1. **Reprodução com o motor r8 intacto** (PostgreSQL 16.15, campo `definicao`, modo SQL): `reproducao-r8.txt`.
   - Os 5 comandos da auditoria, sem e com cast, **não vazaram**. Mas a proteção veio da regra S8 (literal opaco:
     24+ caracteres com letra e dígito, `[omitido:literal]`), não da regra do par.
   - Com valor de baixa entropia (só minúsculas, sem dígito), o caminho **vaza**:
     `(('clientSecret', 'opensesame'))` e `(('refreshToken', 'sunsetriver'))` saem inalterados.
   - `apiKey` não vaza porque `apikey` inteiro está na lista de palavras. Fora de IN/ANY, o mesmo par é
     mascarado (S5p2a).
   - **Conclusão: P0 reproduzido** para nomes camelCase cuja palavra sensível não é o nome inteiro.
2. `casos-teste-r9.tsv` escrito (`gen_casos9.py`, 67 casos: K01–K40 vazamento, P01–P27 preservação e coerência).
3. **Revisão independente sem o motor:** o revisor leu só o TSV (`REVISAO-INDEPENDENTE-CASOS-R9.md`) e propôs 60
   casos novos (`casos-novos-r9.tsv`, copiado sem edição para `casos-teste-r9-complemento.tsv`).
4. Achados do revisor incorporados **antes de rodar os casos**:
   - `deve_permanecer` de K28–K40 e P25/P26 passa a exigir o trecho antes **e depois** do valor.
   - Todo caso MASCARADO exige o marcador `[omitido` na saída.
   - P11: a descrição passa a bater com a entrada (`passportCountry`).
   - P26 ganha segredo próprio.
   - **P19 corrigido (achado A1).** O caso inventado (`ARRAY['credentials_released_pending', …]`) contradizia a
     regra: `credentials` é componente inteiro. P19 passa a ser o uso real do repositório (`credentials_released_*`
     como nome de coluna, INALTERADO). O caso antigo virou P27, com esperado `MASCARADO|INALTERADO` e exigência
     de que o 1º literal permaneça, como o revisor propôs.
5. **Motor r8 nos 700 casos** (573 antigos + 67 + 60), ON e OFF:
   - CSVs idênticos: `resultado-motor-r8-nos-casos-r9-{on,off}.csv`.
   - Os 573 antigos e todas as 25 preservações P passam.
   - **62 casos novos falham**, todos por vazamento (INALTERADO onde se espera MASCARADO): K11–K17, K19–K40,
     P26 e 33 casos V.
6. Este commit congela os casos, a revisão e o resultado r8.

## Sondas do revisor que esperam MASCARADO

Ficam com o esperado do revisor; se a correção não as cobrir, serão relatadas como limitação, sem afrouxar o
esperado:

- V12 `CLIENTSECRET`: maiúsculas sem fronteira.
- V17 e V18: plurais `secrets` e `passwords`.
- V36: par invertido, com o valor antes do nome.
- V43 `cast(... as text)` e V44 `::"text"`: formas de cast.

## Critérios definidos antes da correção

1. Os 573 casos da r8 com o esperado congelado, em ON e OFF.
2. Os 127 casos novos, em ON e OFF.
3. Inspeção do repositório:
   - os mesmos 438 de 440 itens intactos;
   - os 2 falsos positivos documentados preservados, salvo correção estritamente localizada que não reabra N35,
     C08 e C09.
4. Os quatro blocos com fixtures r6+r7+r8 em ON e OFF:
   - nenhum segredo semeado na saída;
   - os trechos obrigatórios presentes;
   - sem erro.
5. Q6: definição alterada nunca `integral = true`.
6. Motor byte a byte idêntico nos quatro blocos e no teste.
