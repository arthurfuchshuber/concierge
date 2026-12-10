# H3-b / R10 / E2 · Adendo ALIN · Revisão documental corretiva 1

Base: adendo consolidado `5548cdb` (não alterado; este documento o complementa e, onde diz, o substitui). Só desenho,
casos e evidências. Nenhum código da E2, E1, R9, R30, oráculo ou C2 foi alterado. Nada publicado.

**Situação: a E2 continua REPROVADA (parecer de 10/12 sobre a `9124ecb`). Nenhuma implementação está autorizada.**

Conflito de interesse: o autor do adendo, desta revisão, dos casos, do validador e da autoauditoria anterior é o
mesmo assistente. Nada aqui é revisão independente (§6).

| Commit | Conteúdo |
|---|---|
| `6ae7340` | 61 casos AL-R1-* congelados **antes** de qualquer execução sobre eles (sha256 `de0b3575…92fbbf`) |
| conteúdo | este documento, regras revisadas, validador, supersede, ferramentas |
| fase 1 / fase 2 | `MODO=gerar` no conteúdo; depois modo estrito no checkout da fase 1 (§5) |

## 1. Lacunas L1–L7

### 1.1 Regras revisadas (substituem R-ALIN-8 e R-ALIN-11; acrescentam R-ALIN-12 a 16)

- **R-ALIN-11' (não lexável, L2).** `candidata_nao_lexavel` quando a candidata tem mais de **262.144 octetos UTF-8**
  (limite incluído: 262.144 é lexável) **ou** quando o lexer da E1 produz nela qualquer token de erro:
  `erro_literal_aberto`, `erro_ident_aberto`, `erro_comentario`, `erro_tag`, `erro_dolar`, `erro_aspa`,
  `erro_aspas_duplas`. Aspa sem fechamento passa a ter **uma** classificação: `candidata_nao_lexavel` (AL-F05
  superado, §1.3). O texto original não é avaliado aqui (a E1 cuida dele).
- **R-ALIN-12 (comentários, L1).** Comentário (`--` e `/* */` como a E1 os lê, sem aninhamento) não é esqueleto nem
  unidade, mas **não é ignorado**. Cada comentário tem posição = (tokens de esqueleto antes dele, unidades da fenda
  corrente antes dele) e texto byte a byte.
  1. A sequência (posição, texto) dos comentários da candidata tem de ser idêntica à do texto. Senão:
     `comentario_divergente`. Isso cobre comentário acrescentado, alterado, removido e movido.
  2. Se os comentários são idênticos, o ALIN não certifica o conteúdo deles: quando o resultado seria `R9_COBRE` e há
     qualquer comentário, a classe é `INDETERMINADO comentario_nao_verificavel`. `R9_NAO_COBRE` continua
     `R9_NAO_COBRE` (não certifica nada).
  3. Segredo em comentário do **texto original** não é problema do ALIN: é requisito da E3/E4 (P-REV1-5, §6).
- **R-ALIN-13 (forma de marcador em literal, L4).** Literal de qualquer forma (`'…'`, `E'…'`, `U&'…'`, `N'…'`,
  `B'…'`, `X'…'`, `$$…$$`, `$tag$…$tag$`) cujo corpo, sem espaços iniciais, começa por `[` + espaços opcionais +
  `omitido` **sem distinguir caixa** tem forma de marcador. Só é marcador válido se o prefixo for vazio (aspas simples
  comuns) e o corpo for byte a byte um dos 6 da lista fechada. Senão: `marcador_invalido`. Escape que só decodifica
  para `[` (`E'\x5bomitido]'`) não tem forma de marcador: é literal, e diferente do original.
- **R-ALIN-14 (marcador solto, L5).** Na candidata, fora de literal/comentário/identificador entre aspas:
  1. **Início:** token `[` cujo próximo token significativo é identificador que começa por `omitido` (sem
     distinguir caixa).
  2. **Fim:** o primeiro `]` depois do início. A sequência **para sem `]`** antes de literal, token de erro,
     comentário, `;`, outro `[` ou espaço com quebra de linha. Sem `]`: inválido.
  3. **Válido** só se, ao mesmo tempo: fechado; o texto da sequência (espaços incluídos) é byte a byte um dos 6 da
     lista; o token **imediatamente antes** do `[` não é identificador, identificador entre aspas, número, literal,
     parâmetro, `$function$`, `)` ou `]`; o token **imediatamente depois** do `]` não é identificador, identificador
     entre aspas, número, literal, parâmetro, erro, `$function$`, `[` ou `.`.
  4. Não herda a detecção da `9124ecb` (que juntava tokens sem espaço e aceitava `[ omitido ]`).
- **R-ALIN-8' (precedência).** Primeiro que se aplica: `candidata_nula` > `candidata_nao_lexavel` >
  `texto_com_marcador` > `esqueleto_diferente` > `comentario_divergente` > `marcador_invalido` >
  (`fenda_incompativel` | `literal_divergente`, o primeiro no texto) > classe; `comentario_nao_verificavel` só
  substitui um `R9_COBRE`.
- **R-ALIN-15.** A contagem de literais (R-ALIN-1, §2.4 da E2) não muda.
- **R-ALIN-16.** R-ALIN-10 ganha duas condições para `R9_COBRE`: nenhum token de erro na candidata e nenhum
  comentário em nenhum dos lados.

Medido nos dados (pares com anotação ALIN: 298 casos, 7 complementares, 106 da E1, regressão 1.949, 4 blocos reais;
2 sessões × 2 leituras = 734 linhas): **a revisão não muda nenhuma classe**. Há comentário no texto em 1 caso da E1 e
12 entradas da regressão (26 linhas por sessão), e nenhuma delas era `R9_COBRE`; 0 nos blocos reais. Nenhum par passa
a `R9_COBRE`.
Observação: a R9 rebaixa ao modo texto o campo SQL com comentário (D-E4-5), então em produção esse campo nem chega à
E3; a R-ALIN-12 é defesa em profundidade.

### 1.2 Casos novos (61, `casos-alin-revisao1.tsv`, congelados em `6ae7340`)

| Lacuna | Casos | O que provam |
|---|---|---|
| L1 | C01–C15 | acrescentado, de linha, alterado, removido, idêntico com segredo, idêntico com literal visível, dentro da fenda, movido, `--` dentro de literal, byte a byte, precedências com esqueleto e marcador, sem fechamento, aninhado |
| L2 | X01–X08 | aspa, identificador, dólar, `$` solto e `E''` sem fechamento; precedência sobre `texto_com_marcador`; X08 depende da leitura (on: `marcador_invalido`; off: `candidata_nao_lexavel`) |
| L3 | F01–F04 | 262.144 e 262.145 octetos, em ASCII e com multibyte (F04: 262.145 octetos e ~132 mil caracteres) |
| L4 | P01–P15 | `E''`, `U&''`, `$$`, `$x$`, `N''`, `B''`, `X''`, escape `\x5b`, maiúsculas, espaço interno e inicial, prefixado entre válidos, `$function$`, `$$def$$` ≠ `'def'`, controle válido |
| L5 | B01–B19 | válidos (solto, com sufixo da lista, colado a operador, entre parênteses, em subscrito, dois ligados por `\|\|`); inválidos (sem `]`, colado antes e depois, espaço interno, caixa, sufixo fora da lista, `omitidox`, `[` depois, ponto dentro); `]` a mais vira esqueleto |

Resultado: **61/61** iguais ao esperado escrito antes da execução, nas 2 sessões × 2 leituras. A `9124ecb` dá
`R9_COBRE` indevido em 23 deles (B05, B08, B10, B12, B13, B15, B18, C01–C09, C12, C15, P01, P05, P12, P14, X08).

### 1.3 Casos anteriores e supersede

Os 55 casos (41 de `9d1e54d`, 14 de `af6f3f8`) foram reavaliados pela regra revisada: 54 inalterados.
`supersede-revisao1.tsv` (sobreposição; o arquivo congelado não muda): **AL-F05** `INDETERMINADO esqueleto_diferente`
→ `INDETERMINADO candidata_nao_lexavel` (L2). Continua falha fechada.

### 1.4 L3, L6, L7

- **L3:** F01 (262.144) mata o mutante `<` por `<=` no sentido "262.144 deixa de ser lexável" (MR01); F02 mata o
  limite 262.145 (MR02); F04 mata a contagem em caracteres (MR03).
- **L6:** §5.
- **L7:** `analisa-c01-oraculo.py` confere o SHA-256 do arquivo inteiro antes de ler:
  `a74585581f4a49154e749d1771abb07a32cf9410378b48f391a23c9751e107eb`. Origem: `SHA256SUMS` do desenho v4 (`c34e9c4`,
  igual em `2e59ed3`) e `referencias-e2.sha256` (congelamento da E2 `145e5a2`). Conferência negativa na reprodução:
  cópia com 1 octeto a mais tem de falhar.

## 2. S1 × S4 para o C01#157-sql

Fatos medidos (`resultado-simula-s4-familia.tsv`; harness da E4 rc1 `042cb04`, motor r9 exato, C2 v5, oráculo
inalterado):

- A saída da R9 para o C01 mascara **dentro** do literal da URL (`https://[omitido]@x.example.com/f?token=[omitido]`):
  M1 tira a senha, **S5c** tira o token. S5c não tem equivalente R1–R8 e fica na camada [9] (E4, D-E4-1).
- Pela variante A, esse literal é `literal_divergente` → INDETERMINADO → E3 §7 INVALIDA → OMITIDO `G8` → C2 reprova.
- Se a E3 mascarar **só** os valores de `Authorization` e `apikey` (associação exata, hipótese **H-E3-1**) e entregar
  a URL intacta à camada [9], a saída final é MASCARADO e **aprova** o C2 (on e off).
- Se a E3 mascarar o literal da URL inteiro (projeção sintética da E4 rc1), a saída final **reprova** o C2
  (`deve_permanecer_ausente`: `x.example.com/f`) com qualquer S. É o R-E4-12 / D-E4-10 da E4.
- Saída OMITIDO: reprova contra o oráculo vigente; aprova contra a sobreposição S1.

**S4, definição restrita.** Muda só a E3 §7: `literal_divergente` e `comentario_nao_verificavel` deixam de tornar a
candidata INVALIDA; viram estado `NAO_CERTIFICADA`. Valem juntas estas condições, e na falta de qualquer uma o
comportamento volta a ser INVALIDA:
1. só no modo `sql` decidido sobre o original (D-E4-8), no fluxo E3 → camada [9] → residual → contrato final da E4;
2. a candidata R9 não é usada como saída, nem copiada, nem usada para ceder o G6 (cessão continua exigindo `R9_COBRE`);
3. a saída é a projeção própria da E3 (montada do texto original) e passa obrigatoriamente pela camada [9];
4. os demais motivos (nao_lexavel, texto_com_marcador, esqueleto, comentario_divergente, marcador_invalido,
   fenda_incompativel) continuam INVALIDA.

Rotas de saída (E4 §2, "não existe saída antecipada"): (a) texto/ACL/SQL rebaixado → caminho da R9 inalterado (a
candidata R9 é a saída, mas o campo não passa pela E3 nem pelo ALIN); (b) sql → OMITIDO por portão/G8/G9/G6 → marcador;
(c) sql → MASCARADO/INALTERADO → [9] → residual → C-F. Nenhuma rota do modo sql entrega a candidata R9. A prova é a
conferência estática da E4 (MU-E4-1) mais os testes TS4-1 a TS4-6 abaixo; **sem o código da E3/E4 ela não pode ser
feita agora**.

| Critério | S1 (supersede MASCARADO\|OMITIDO, só C01#157-sql) | S4 (E3 §7 restrita + camada [9]) |
|---|---|---|
| Segurança | Falha fechada; saída OMITIDO sem segredo. Impacto nulo | Falha fechada se as 4 condições valerem; o segredo dentro do literal depende do S5c/M1 da [9], como hoje na R9 |
| Utilidade | Perde o campo `definicao` inteiro do C01 (comando, host, chaves de cabeçalho) | Preserva: MASCARADO com `net.http_post` e `x.example.com/f` (medido sob H-E3-1) |
| D-E2-ALIN-01 | Compatível: nada certificado | Compatível: o ALIN continua `literal_divergente`, nunca `R9_COBRE` |
| Desenho E3 | Sem mudança de regra; supersede como na família R30 | Muda o §7 (desenho aprovado): precisa de nova aprovação |
| Dependências da E4 | Avaliador da E4 tem de ler a sobreposição | S5c e M1 mantidos na [9]; D-E4-8; D-E4-10 resolvida; MU-E4-1 |
| Verificação pelo C2 | Perde: regressão que force OMITIDO no C01 fica invisível; deve_permanecer só se MASCARADO | Mantém: qualquer regressão (literal inteiro mascarado, S5c retirado, candidata reutilizada) reprova o C2 |
| Riscos residuais | Abrir precedente para generalizar a sobreposição | H-E3-1 falsa (E3 mascara a URL inteira → reprova; não vaza); exceção alargada para outros motivos ou rotas; dependência do S5c (sem equivalente) |
| Testes necessários | TS1-1 saída OMITIDO aprovada só pela sobreposição; TS1-2 lista fechada = só C01#157-sql (critério + sha256), mutante "sobreposição sem critério"; TS1-3 avaliador da E4 lê a sobreposição | TS4-1 C01 final MASCARADO e aprova (on/off); TS4-2 candidata R9 adulterada com segredo num literal divergente (`'https://u:VAZA@…'`) → saída final sem `VAZA`; TS4-3 mutante "saída = candidata quando NAO_CERTIFICADA" morto; TS4-4 cada motivo estrutural continua INVALIDA; TS4-5 rota rebaixada não muda; TS4-6 S5c desligado na [9] → C1 reprova |

Sobreposição S1 proposta (não materializada): chave `C01#157-sql`; esperado `MASCARADO|OMITIDO`; `deve_sumir` sempre;
`deve_permanecer` só se MASCARADO; critério = registro com ALIN `literal_divergente` cujo literal divergente contém
segredo e trecho de `deve_permanecer` (hoje só ele, `resultado-c01-oraculo.tsv`); avaliador da E4 lê a sobreposição
como na família R30.

**Recomendação técnica (decisão pendente do titular): S4**, porque preserva a utilidade e a capacidade de detecção do
C2 sem tocar o oráculo e sem certificar nada. Ela só pode ser adotada depois de: código da E3 confirmar H-E3-1; E4
aprovada com S5c/M1 na [9]; D-E4-10 resolvida no mesmo sentido; TS4-1 a TS4-6 passando. Se H-E3-1 falhar, nenhuma
das duas resolve sozinha (a E3 perderia `x.example.com/f` mesmo com S4) e a S1 vira a saída segura. Até a decisão, a
implementação segue bloqueada.

## 3. Família latente na E3

Base: oráculo v4 (sha256 acima), saídas publicadas da R9 (on = off nos 8), harness E4 rc1. "H-E3-1 → [9]" = projeção
que respeita H-E3-1 passada pela camada [9]; "inteiro" = literal composto trocado por marcador antes da [9].

| Registro | Segredo | Deve permanecer | Projeção E3 esperada | S5c / S5c2 | Exposição se | H-E3-1 → [9] | inteiro | Teste de aceitação |
|---|---|---|---|---|---|---|---|---|
| C01#157-texto | FAKEc1pw, FAKEc1tok, FAKEc1bear, FAKEc1sb000000 | net.http_post, x.example.com/f | não passa pela E3 (modo texto; caminho da R9 inalterado) | não (passos do modo texto) | o caminho de texto da R9 mudar | — | — | saída = R9 publicada, byte a byte, e C2 aprova |
| C01#157-sql | idem | idem | mascara só os valores de `Authorization` e `apikey`; URL intacta para a [9] | S5c (token) + M1 (senha) | URL chega à saída com senha/token; candidata R9 reutilizada | aprova | reprova | TS4-1, TS4-2 |
| D04#157-texto | FAKEd04 | host=db.example.com user=app | não passa pela E3 (modo texto) | não | idem C01-texto | — | — | idem C01-texto |
| D04#157-sql | FAKEd04 | host=db.example.com user=app | literal intacto (argumento de `dblink_connect`, sem nome sensível); sem ALIN | S5c | literal sai sem a [9]; S5c retirado | aprova | reprova | final MASCARADO e aprova; S5c desligado → C1 reprova |
| T05#r7 | fakelowerpw | host=db.example.com user=app | literal intacto | S5c | idem | aprova | reprova | idem |
| T06#r7 | fakelowertok | &a=1 | `url` sem nome sensível: literal intacto | S5c | idem | aprova | reprova | idem |
| T07#r7 | fakejsonkey | x-api-key | `headers` sem nome sensível: literal JSON intacto | S5c | idem | aprova | reprova | idem |
| R21#r8-complemento | rzjsonlit, rzjsonobjarr | auth_hint | `v_cfg` intacto; o par de `json_object` pode ser mascarado pela R1 (auth_hint AMBIGUO): as duas leituras aprovam | S5c (rzjsonlit); S5c2 (rzjsonobjarr, se a E3 não mascarar o par) | os dois literais mascarados inteiros; `v_cfg` sem a [9] | aprova (as 2 variantes) | reprova | as duas variantes aprovam; os dois inteiros → reprova (registrar) |

Só o C01#157-sql tem ALIN; nos outros 5 de modo sql o conflito não vem do ALIN, vem de a E3 mascarar ou não o literal
inteiro (R-E4-12). A E4 rc1 mediu 13 reprovações desse tipo; os 6 de modo sql acima estão entre elas. Os outros 7
(R09, D09, T12, T17, T28, W14, R10A02) são de outra natureza (deve_permanecer acoplado ao formato do marcador da R9, ou
OMITIDO já aceito) e ficam para a D-E4-10. A S1 não se aplica a nenhum deles.

## 4. Critérios atualizados

| # | Critério | Como se verifica |
|---|---|---|
| CA-1 | 116 casos (55 + 61) dão o esperado (com o supersede AL-F05) nas 2 sessões × 2 leituras | `verifica-casos-revisao1.py`, 464/464 |
| CA-2 | 27 nomes; v3 e inventário iguais à `9124ecb` (smtp/basic) | `lexico-smtp-basic.py` (inalterado) |
| CA-3 | 298 casos congelados iguais byte a byte à `9124ecb` | na implementação |
| CA-4 | Regressão, 106 da E1, blocos: só C01#157-sql e CX05 mudam; nenhum par vira `R9_COBRE`; a revisão 1 muda 0 | `valida-ref-alin.py` + `mede-pares-alin.py` |
| CA-5 | R30 preservado (A05, AL-C01–C05/C07–C09 `R9_COBRE`; R30 e AL-C06 `3/4`) | casos |
| CA-6 | E1 inalterada, on = off, fuzz, codificação 30/30 | na implementação |
| CA-7 | **Conjunto fechado MR01–MR30**, cada um com grupo de casos declarado antes; todos mortos pelo grupo. Equivalente declarado: troca nula ↔ não lexável. Na implementação, os mesmos 30 aplicados ao SQL | `mutantes-ref-alin.py`, 30/30 |
| CA-8 | CE13 reproduzível. Scripts: `h3b-r10-e2/mede-blocos-e2.py <AUD>` (4 blocos, banco `tpol`, 5 execuções por bloco, mediana, sessões on/off, `jit=off` e JIT padrão) e `h3b-r10-e2-adendo/ce13-parcela-alin.py` (parcela do ALIN no bloco 2, mediana de 7, `jit=off`). Ambiente: PostgreSQL 16.15 local, UTF8/SQL_ASCII como na E2, máquina e versão gravadas no log. Protocolo P-CE13: mediana ≤ 2×; total < 30 s por bloco; no máximo +5% sobre a `9124ecb` no bloco 2; alerta se mediana > 1,8 ou algum par > 2, e então mais 10 pares alternados (R9, R9+sombra) com o pior par registrado. **A mediana 1,89 já medida na E2 aciona o alerta** (pior par 1,98 em 10 pares, na autoauditoria). Medição no PG 17 obrigatória antes da E4 | na implementação |
| CA-9 | CE14 sem achado novo | na implementação |
| CA-10 | Comentários do código descrevem a regra revisada; MA03 no sentido original | na implementação |
| CA-11 | `sem_alvo` no §2.6; CX05 pelo supersede | documento + casos |
| CA-12 | **Reclassificado: condição de processo, não critério de resultado.** A correção não começa antes da decisão S1 × S4 e da autorização do titular | registro de autorização |

## 5. Reprodução, validação e revisão independente

| Nível | O que é | Situação |
|---|---|---|
| Reprodução | mesmos artefatos → mesmos resultados byte a byte (`verifica-revisao1-e2.sh`) | feita (fase 2) |
| Conferência cruzada (L6) | validador com **lexer e regra próprios** (`alin_ref.py`), escrito pela especificação da E1, sem unidades, fendas, esqueleto, marcas ou comentários da `9124ecb`; a única entrada da E2 é a contagem de literais (§2.4, aprovada e inalterada) | feita: na regra consolidada = modelo sobre as unidades da `9124ecb` em **734/734** linhas, 0 divergência de lexer |
| Validação de comportamento | testes do código da regra revisada | **impossível agora** (não há código) |
| Revisão independente | outra pessoa ou agente, sem o raciocínio do autor | **pendente** |

Limites da conferência cruzada: mesmo autor da regra, dos casos e do validador; a aproximação própria da contagem
difere da E2 em AL-C06, C07 e C09 (só informativo). Ela reduz a circularidade (não depende das unidades da
implementação reprovada), mas não a elimina.

## 6. Pendências para a auditoria independente

- P-REV1-1 Revisar R-ALIN-11' a 16 e tentar quebrá-las (casos próprios do auditor).
- P-REV1-2 Rodar `alin_ref.py` contra casos do auditor e comparar com a leitura dele da regra.
- P-REV1-3 Confirmar que os esperados dos 61 casos seguem a regra escrita, não o validador.
- P-REV1-4 Avaliar S1 × S4 e a hipótese H-E3-1.
- P-REV1-5 Decidir quem protege segredo em comentário do texto original na E3/E4 (hoje: R9 rebaixa ao modo texto).
- P-REV1-6 D-E4-10 (literal composto) junto com a decisão do C01.
- P-REV1-7 CE13 no PG 17 e o alerta da mediana 1,89.
- P-REV1-8 Lexer da E1 não aninha `/* */` (o PostgreSQL aninha): efeito no ALIN é falhar fechado (AL-R1-C14); conferir na E1.

## 7. Parecer de prontidão

Pronto para auditoria independente do **desenho**: L1–L7 tratadas com regra escrita, casos cegos e evidência
reproduzível; S1 × S4 analisadas com medição; família latente detalhada por registro. Não pronto para
implementação: depende da decisão S1 × S4 (com H-E3-1 e D-E4-10) e de nova autorização. **A E2 permanece reprovada.
Nenhuma implementação está autorizada.**
