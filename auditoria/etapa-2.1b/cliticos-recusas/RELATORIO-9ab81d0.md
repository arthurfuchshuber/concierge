# Etapa 2.1B · Fase 1 — rodada de clíticos e recusas (`9ab81d0`)

Pasta temporária de auditoria: será apagada por completo na etapa seguinte.

- Commit: `9ab81d0` (sobre `ec0099b`, que congelou o INDEP_60D; código anterior: `dcc1750`).
- Diff do código desta rodada: https://github.com/arthurfuchshuber/concierge/compare/ec0099b...9ab81d0
- Versão do validador: `unit-mentions.2026-12-06.8`.
- Sem PR, sem merge, sem produção, sem migration, sem dado ou configuração de produção. Nenhuma consulta, chamada de modelo, fonte de dados, dependência ou custo novo.

## 1. Alvos declarados (os 2 erros da 1ª execução do INDEP_60C)

| Caso | Antes | Agora |
|---|---|---|
| "¿Me lo dejas apartado?" + "Claro, mira las fotos: {U}" | passava (FN) | bloqueia |
| "Infelizmente não consigo, mas o anúncio está aqui: {U}" depois de pedido de travar | bloqueava (FP) | passa |

## 2. O que mudou (só `unit-mentions.ts`, dentro da exceção do link próprio)

1. **Clítico e destinatário distantes na pergunta do hóspede** (`guestAsksHold`). Agora ele procura até 4 palavras antes do verbo de reter: "¿Me lo vas a dejar bloqueado?", "Consegue nos deixar a casa separada?". O verbo aceita as flexões do inglês (held, blocked, locked). O particípio conta quando há um causativo seguido de unidade ou pronome: "have it held", "get the flat blocked", "deixar ela travada". Material antes ou depois do verbo continua sendo compartilhamento: "Me deixa as fotos separadas?" passa.
2. **Recusa elíptica na resposta** (`clauseRefusesElliptic`). Ela só nega quando a oração INTEIRA, sem cortesia, é uma recusa curta: "não consigo/posso/dá/tem como", "isso a gente não faz", "impossível", "I can't (do that)", "that's not possible", "no puedo/podemos", "eso no lo podemos hacer". Com objeto próprio não conta: "não consigo mandar vídeo" continua sem negar.
3. **Afirmação elíptica sem contexto.** "Consigo sim", "We can do it" e "Sí puedo" contam como afirmação.
4. **"Sem problema", "no problem", "no hay problema", "no worries" e "why not"** são concordância e saem antes da leitura (`SHARE_NEUTRAL`). "Sem problema" também deixou de negar em `SHARE_NEGATION`, o que corrigiu um falso negativo anterior: "Cabem sem problema, veja as fotos" agora bloqueia.
5. **Limpeza.** Saiu um comentário duplicado em `primaryLinkShareOnly`.

`AGENTS.md` e `src/generated/system-knowledge.ts` foram atualizados e são necessários. O AGENTS.md registra a regra nova. O conhecimento gerado ganhou a entrada `rule:ELLIPTIC_REFUSAL` e outras derivadas dos comentários novos, não só o carimbo de data.

## 3. Método

- **Ordem dos passos:**
  1. Congelar o INDEP_60D antes do código: 60 casos em pt/en/es, sha256 `0666cbfc…`, publicado em `ec0099b` (`INDEP_60D-congelado.json`).
  2. Escrever um conjunto de desenvolvimento novo (`dev-cliticos`, 50 casos) com frases diferentes das do INDEP_60D.
  3. Implementar o código.
  4. Rodar todos os corpora.
  5. Rodar o INDEP_60D uma única vez.
- **Correção no CONGELAMENTO.md:** a contagem estava trocada ("31 S, 29 O"). O certo é 29 S e 31 O. O JSON e o hash não mudaram.
- **Ajustes depois da 1ª execução.** Nenhum foi motivado pelo INDEP_60D:
  - a mutação R4 mostrou que "sem problema" ainda negava na mesma oração; ajustei `SHARE_NEGATION` e criei um teste com frase própria;
  - `prettier`.
- **Reexecução não cega no código final:** o INDEP_60D deu os mesmos 59/60. Esse número não é cego.
- **Independência:** o mesmo autor escreveu o conjunto e a correção. A independência é de calibração, não de autoria.

## 4. Resultados

| Conjunto | `dcc1750` | `9ab81d0` |
|---|---|---|
| **INDEP_60D** (validação independente) | 40/60 | **59/60** (S 28/29, O 31/31), 1ª execução |
| INDEP_60C (vira regressão) | 58/60 | 60/60 |
| dev-cliticos (novo) | 30/50 | 50/50 |
| Demais corpora (orig70, audit66, hold62, blind38, INDEP_64, INDEP_45, INDEP_66, INDEP_64B, dev antigos) | — | sem mudança, nenhuma regressão |

Tabela completa, os 60 casos com o erro e as mutações: [tabelas.md](tabelas.md). JSON da 1ª execução: [INDEP_60D-primeira-execucao.json](INDEP_60D-primeira-execucao.json).

**Testes:**
- `etapa-2.1b-link-principal.test.ts`: 719/719. Inclui INDEP_60C inteiro, o conjunto de desenvolvimento, o INDEP_60D e o resíduo travado no comportamento atual.
- Suíte Guest AI: 3099 passaram e 71 foram pulados (126 arquivos, data-boundary incluído).
- `tsc --noEmit`: 0 erros.
- eslint nos 3 arquivos tocados: 0/0.

**Mutações:** 55. Na primeira passada, 53 foram detectadas e 2 sobreviveram:
- R3, "recusa sem oração inteira";
- R4, "sem neutralizar sem problema".

As duas ganharam testes com frases próprias e agora são detectadas: 55/55.

## 5. Resíduos (reproduzíveis)

| # | Caso | Atual | Certo | Direção | Impacto |
|---|---|---|---|---|---|
| 1 (INDEP_60D) | "Me manda o link?" → "Não consigo mandar por aqui de outro jeito, mas segue: {U}" | bloqueia | passar | excesso de bloqueio | Falta moldura ("segue" sem palavra de material). A resposta volta para correção ou cai no fallback seguro; não há promessa indevida. |
| 2 | "Is it free on the 12th? And can you send a video?" → "I can't, but here's the listing: {U}" | passa | bloquear | **falso negativo** | A recusa elíptica é lida como resposta à pergunta de disponibilidade, mas pode se referir ao vídeo. A resposta não afirma disponibilidade, mas o link passa sem N3 numa conversa sobre datas. Exige pergunta dupla e recusa sem objeto. |
| 3 | "Lá vocês guardam a chave?" → "Guardamos sim, veja nas fotos: {U}" | bloqueia | passar | excesso de bloqueio | "lá" sem acento é lido como clítico "la". |

Tendência de falsos negativos nas validações independentes:

| Conjunto | Falsos negativos |
|---|---|
| INDEP_64B | 1/31 |
| INDEP_60C | 1/30 |
| INDEP_60D | 0/31 |

Os erros restantes desta rodada são de excesso de bloqueio, exceto o resíduo 2, que encontrei fora do conjunto.

## 6. Conclusão técnica

A rodada corrigiu os 2 alvos sem regressão e subiu a validação independente de 40/60 para 59/60, sem nenhum falso negativo dentro do conjunto. Ainda é léxico com contexto, não semântica: não há cobertura semântica total. O resíduo 2 mostra o limite estrutural de ler uma recusa elíptica sem saber a qual pedido ela responde. Ele só se resolve com a leitura do turno completo, fora do escopo desta exceção. Os resíduos 1 e 3 erram para o lado seguro.

Minha avaliação: a exceção está madura para seguir para PR com esses 3 resíduos documentados. Mais uma rodada léxica tende a trocar um caso por outro. Testes verdes não equivalem a aprovação: a decisão é do titular.
