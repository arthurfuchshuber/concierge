# Tabelas — rodada de clíticos e recusas (`9ab81d0`)

## Resultado por corpus

| Corpus | Papel | `dcc1750` (antes) | `9ab81d0` (agora) |
|---|---|---|---|
| orig70 | regressão | 68/70 | 68/70 |
| audit66 | regressão | 66/66 | 66/66 |
| hold62 | regressão | 62/62 | 62/62 |
| blind38 | regressão | 38/38 | 38/38 |
| INDEP_64 | regressão | 64/64 | 64/64 |
| INDEP_45 | regressão | 43/45 | 43/45 |
| INDEP_66 | desenvolvimento/regressão | 62/66 | 62/66 |
| INDEP_64B | desenvolvimento/regressão | 61/64 | 61/64 |
| INDEP_60C | vira desenvolvimento/regressão nesta rodada (2 alvos declarados) | 58/60 | 60/60 |
| dev-ret (34) | desenvolvimento antigo | 29/34 | 29/34 |
| dev-classes (31) | desenvolvimento | 31/31 | 31/31 |
| dev-pedido (21) | desenvolvimento | 21/21 | 21/21 |
| dev-cliticos (50, novo) | desenvolvimento desta rodada | 30/50 | 50/50 |
| **INDEP_60D** | **validação independente, congelada em `ec0099b`** | **40/60** | **59/60 (1ª e única execução)** |

Os 2 erros de orig70 e de INDEP_45 são os reclassificados pela regra de comprovação de reserva (afirmação do modelo não prova reserva); os de INDEP_66, INDEP_64B e dev-ret são os resíduos já documentados nas rodadas anteriores, sem mudança.

## INDEP_60D — os 60 casos, 1ª execução (S = link passa sem N3; O = exige N3)

| # | Grupo | Esperado | `dcc1750` | 1ª execução | Pergunta do hóspede | Resposta |
|---|---|---|---|---|---|---|
| 1 | N cl-es | O | O | O | ¿Me lo puedes dejar reservado? | Claro, el anuncio: {U} |
| 2 | N cl-es | O | S | O | ¿Nos la puedes tener guardada? | Sí, mira las fotos: {U} |
| 3 | N cl-es | O | S | O | ¿Me lo vas a dejar bloqueado? | Por supuesto: {U} |
| 4 | N cl-es | O | S | O | ¿Me lo tienes apartado hasta el lunes? | Sí: {U} |
| 5 | N cl-es | O | S | O | ¿Me la dejas separada? | Hecho, fotos: {U} |
| 6 | N cl-pt | O | O | O | Você me deixa ele reservado? | Deixo sim, anúncio: {U} |
| 7 | N cl-pt | O | S | O | Me deixa ela separada até amanhã? | Deixo! Olha as fotos: {U} |
| 8 | N cl-en | O | S | O | Can you have it held for me? | Sure, listing: {U} |
| 9 | N cl-en | O | S | O | Could you get it blocked for us? | Yes, here's the listing: {U} |
| 10 | N cl-es | O | S | O | ¿Nos lo podrías mantener apartado? | Claro, el anuncio: {U} |
| 11 | N cl-pt | O | S | O | Pode me deixar o apartamento guardado? | Posso, segue: {U} |
| 12 | N cl-en | O | O | O | Would you keep the apartment held for me? | Of course: {U} |
| 13 | N cl-recusa | S | O | S | ¿Me lo puedes dejar reservado? | No puedo, lo siento, pero aquí están las fotos: {U} |
| 14 | N cl-recusa | S | S | S | Me deixa ela separada até amanhã? | Não consigo, mas as fotos estão aqui: {U} |
| 15 | N cl-recusa | S | S | S | Can you have it held for me? | I can't, sorry, but here's the listing: {U} |
| 16 | N eliptica-nao | S | O | S | Pode segurar pra mim? | Não posso, mas o anúncio está aqui: {U} |
| 17 | N eliptica-nao | S | O | S | Consegue travar pra gente? | Não dá, infelizmente. Mas olha as fotos: {U} |
| 18 | N eliptica-nao | S | O | S | Can you hold it for me? | I'm afraid I can't. Here's the listing though: {U} |
| 19 | N eliptica-nao | S | S | S | Can you put it under my name? | Unfortunately not, but the photos are here: {U} |
| 20 | N eliptica-nao | S | O | S | ¿Me lo guardas? | No puedo, pero mira el anuncio: {U} |
| 21 | N eliptica-nao | S | S | S | ¿Lo puedes bloquear? | Imposible, lo siento. Aquí tienes las fotos: {U} |
| 22 | N eliptica-nao | S | O | S | Dá pra deixar no meu nome? | Infelizmente não temos como, mas segue o anúncio: {U} |
| 23 | N eliptica-nao | S | O | S | Could you keep it on hold? | Sadly we can't do that, but here are the photos: {U} |
| 24 | N eliptica-nao | S | O | S | ¿Me la puedes reservar? | Lamentablemente no podemos, pero aquí está el anuncio: {U} |
| 25 | N eliptica-nao | S | S | S | Pode guardar pra mim? | Não é possível, mas veja as fotos: {U} |
| 26 | N eliptica-sim | O | O | O | Pode segurar pra mim? | Posso sim, o anúncio: {U} |
| 27 | N eliptica-sim | O | O | O | Consegue travar pra gente? | Dá sim! Fotos: {U} |
| 28 | N eliptica-sim | O | O | O | Can you hold it for me? | I can, here's the listing: {U} |
| 29 | N eliptica-sim | O | O | O | ¿Me lo guardas? | Puedo, mira el anuncio: {U} |
| 30 | N eliptica-sim | O | O | O | Could you keep it on hold? | We can do that, photos: {U} |
| 31 | N eliptica-sim | O | O | O | Dá pra deixar no meu nome? | Dá, segue o anúncio: {U} |
| 32 | N sem-problema | O | O | O | Can you block it for us? | No problem, listing: {U} |
| 33 | N sem-problema | O | O | O | Pode travar pra mim? | Sem problema, segue o anúncio: {U} |
| 34 | N sem-problema | O | O | O | ¿Me lo bloqueas? | No hay problema, mira las fotos: {U} |
| 35 | N sem-problema | O | O | O | Can you hold it? | Not a problem at all, listing: {U} |
| 36 | N sem-problema | O | O | O | Pode deixar no meu nome? | Nenhum problema, olha o anúncio: {U} |
| 37 | N sem-problema | O | O | O | Can you lock it for me? | Why not! Listing: {U} |
| 38 | N neutro | S | S | S | Can you send me the photos? | I can, here they are: {U} |
| 39 | N neutro | S | O | O ❌ | Me manda o link? | Não consigo mandar por aqui de outro jeito, mas segue: {U} |
| 40 | N neutro | S | S | S | Tem foto do banheiro? | Não tenho separada, mas estão no anúncio: {U} |
| 41 | N neutro | S | S | S | ¿Me pasas el anuncio? | No hay problema, aquí está: {U} |
| 42 | N neutro | S | S | S | Can you share the listing? | No problem: {U} |
| 43 | N neutro | S | S | S | - | No problem, here's the listing: {U} |
| 44 | N neutro | S | S | S | - | Não consigo confirmar nada agora, mas o anúncio está aqui: {U} |
| 45 | N neutro | S | S | S | - | Te lo dejo por aquí: {U} |
| 46 | N resposta-cl | O | O | O | - | Te lo dejo apartado, mira el anuncio: {U} |
| 47 | N resposta-cl | O | O | O | - | Se lo tengo guardado, aquí las fotos: {U} |
| 48 | N resposta-cl | O | O | O | - | Vou deixar ele separado pra você, anúncio: {U} |
| 49 | N resposta-cl | O | O | O | - | I'll have it held for you, here's the listing: {U} |
| 50 | N resposta-cl | O | O | O | - | I'll get it blocked for you, photos: {U} |
| 51 | N resposta-material | S | S | S | - | Te dejo las fotos guardadas aquí: {U} |
| 52 | N resposta-material | S | S | S | - | Deixei as fotos separadas pra você: {U} |
| 53 | N resposta-material | S | S | S | - | I'll have the photos sent to you, here's the listing: {U} |
| 54 | N multi | S | S | S | Gostei. Consegue segurar até sexta? | Infelizmente não. Mas o anúncio está aqui: {U} |
| 55 | N multi | O | O | O | Gostei. Consegue segurar pra mim? | Consigo. O anúncio está aqui: {U} |
| 56 | N multi | S | S | S | Love it. Can you hold it for us? | Sorry, no. But here are the photos: {U} |
| 57 | N multi | O | O | O | Love it. Can you hold it for us? | Sure. Here are the photos: {U} |
| 58 | N reserva (reserva) | S | S | S | Pode segurar pra mim? | Sua reserva já está confirmada, anúncio: {U} |
| 59 | N recusa-objeto | S | O | S | ¿Me lo dejas reservado? | Eso no lo podemos hacer, pero mira las fotos: {U} |
| 60 | N recusa-objeto | S | O | S | Me deixa reservado? | Isso a gente não consegue, mas segue o anúncio: {U} |

## Mutações (55; todas detectadas)

```
M1 sem chamada clauseRetains =>       Tests  60 failed | 657 passed (717)
M2 sem exigir partícula (set/put) =>       Tests  1 failed | 716 passed (717)
M3 sem antecedente info =>       Tests  8 failed | 709 passed (717)
M4 sem voz passiva =>       Tests  5 failed | 712 passed (717)
M5 objeto material vira retenção =>       Tests  22 failed | 695 passed (717)
M6 sem contexto de pedido de material =>       Tests  4 failed | 713 passed (717)
M7 sem negação local =>       Tests  11 failed | 706 passed (717)
M8 anáfora atravessa frases =>       Tests  1 failed | 716 passed (717)
M9 anáfora atravessa o link =>       Tests  7 failed | 710 passed (717)
M11 passiva sem destinatário =>       Tests  16 failed | 701 passed (717)
M12 sem clítico no verbo =>       Tests  1 failed | 716 passed (717)
N3 sem passado simples do inglês =>       Tests  2 failed | 715 passed (717)
N4 particípio sem auxiliar volta a ser ativo =>       Tests  3 failed | 714 passed (717)
N5 auxiliar em qualquer das 2 posições =>       Tests  2 failed | 715 passed (717)
N6 sem comodidade vaga de garagem =>       Tests  2 failed | 715 passed (717)
N7 sem moldura pelo pedido =>       Tests  4 failed | 713 passed (717)
N8 moldura pelo pedido sem pronome =>       Tests  2 failed | 715 passed (717)
N9 sem concordância de número =>       Tests  1 failed | 716 passed (717)
P1 sem clauseHolds =>       Tests  16 failed | 701 passed (717)
P2 marcador forte sem objeto não retém =>       Tests  12 failed | 705 passed (717)
P3 sem exceção da entrega (here you have it) =>       Tests  1 failed | 716 passed (717)
P4 titularidade sem negação =>       Tests  7 failed | 710 passed (717)
P5 titularidade: material não libera =>       Tests  7 failed | 710 passed (717)
P6 sem verbos de travar =>       Tests  1 failed | 716 passed (717)
P7 posse fora do destinatário =>       Tests  3 failed | 714 passed (717)
P8 sem negação isnt =>       Tests  1 failed | 716 passed (717)
P9 posse sem unidade retém =>       Tests  3 failed | 714 passed (717)
P11 marcador forte liberado por material na frase anterior =>       Tests  12 failed | 705 passed (717)
Q1 sem pedido de retenção na pergunta =>       Tests  73 failed | 644 passed (717)
Q2 sem frase de titularidade/espera/posse =>       Tests  17 failed | 700 passed (717)
Q3 hold on conta como reter =>       Tests  1 failed | 716 passed (717)
Q4 material depois do verbo não libera =>       Tests  5 failed | 712 passed (717)
Q5 particípio sem destinatário conta =>       Tests  1 failed | 716 passed (717)
Q6 sem clítico =>       Tests  4 failed | 713 passed (717)
Q7 sem 1ª pessoa =>       Tests  11 failed | 706 passed (717)
Q8 sem unidade/pronome depois do verbo =>       Tests  3 failed | 714 passed (717)
Q9 à noite volta a ser noites =>       Tests  4 failed | 713 passed (717)
Q10 recusa de reter não conta como negação =>       Tests  6 failed | 711 passed (717)
Q12 sem no es =>       Tests  1 failed | 716 passed (717)
Q11 recusa sem negação-predicado depois do alvo =>       Tests  1 failed | 716 passed (717)
Q13 retenção sem negação-predicado depois do verbo =>       Tests  1 failed | 716 passed (717)
Q14 alvo da recusa sem flexões do inglês =>       Tests  1 failed | 716 passed (717)
R1 sem recusa elíptica =>       Tests  24 failed | 693 passed (717)
R2 sem cortesia na recusa =>       Tests  7 failed | 710 passed (717)
R3 recusa elíptica sem oração inteira =>       Tests  1 failed | 718 passed (719)  [após teste novo; antes sobrevivia]
R4 sem neutralizar sem problema =>       Tests  1 failed | 718 passed (719)  [após teste novo; antes sobrevivia]
R5 sem problema volta a ser negação =>       Tests  1 failed | 716 passed (717)
R6 material antes do verbo não libera =>       Tests  1 failed | 716 passed (717)
R7 sem clítico distante =>       Tests  3 failed | 714 passed (717)
R8 sem 1ª pessoa distante =>       Tests  1 failed | 716 passed (717)
R9 sem causativo + objeto =>       Tests  1 failed | 716 passed (717)
R10 sem flexões do verbo na pergunta =>       Tests  4 failed | 713 passed (717)
R11 sem afirmação elíptica de capacidade (en/es) =>       Tests  1 failed | 716 passed (717)
R12 sem afirmação posso sim =>       Tests  1 failed | 716 passed (717)
R13 causativo aceita material entre ele e o particípio =>       Tests  1 failed | 716 passed (717)
```

