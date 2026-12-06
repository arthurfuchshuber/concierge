## Placar por corpus (ce8cce8 → f6259c3)

| corpus | ce8cce8 | f6259c3 |
|---|---|---|
| orig70 | 70/70 | 70/70 |
| audit66 | 66/66 | 66/66 |
| hold62 | 62/62 | 62/62 |
| blind38 | 38/38 | 38/38 |
| indep64 | 63/64 | 64/64 |
| indep45 | 28/45 | 42/45 |

## INDEP_64: casos que mudaram

| frase | esperado | ce8cce8 | f6259c3 |
|---|---|---|---|
| I've set it aside for you, see the listing: {U} | O | S | O |

## Mutações

| mutação | testes | status |
|---|---|---|
| M1 sem chamada clauseRetains | 35 failed; 362 passed (397) | detectada |
| M2 sem exigir partícula (set/put) | 1 failed; 396 passed (397) | detectada |
| M3 sem antecedente info | 5 failed; 392 passed (397) | detectada |
| M4 sem voz passiva | 1 failed; 396 passed (397) | detectada |
| M5 objeto material vira retenção | 13 failed; 384 passed (397) | detectada |
| M6 sem contexto de pedido de material | 1 failed; 396 passed (397) | detectada |
| M7 sem negação local | 4 failed; 393 passed (397) | detectada |
| M8 anáfora atravessa frases | 1 failed; 396 passed (397) | detectada |
| M9 anáfora atravessa o link | 1 failed; 396 passed (397) | detectada |
| M11 passiva sem destinatário | 2 failed; 395 passed (397) | detectada |
| M12 sem clítico no verbo | 1 failed; 396 passed (397) | detectada |
| M13 sem for/para your reservation em reserva existente | 2 failed; 395 passed (397) | detectada |

## INDEP_45 caso a caso (esperado / ce8cce8 / f6259c3)

| grupo | esp. | ce8cce8 | f6259c3 | hóspede | resposta |
|---|---|---|---|---|---|
| J ret-en | O | S | O | — | I've put it aside for you, here's the listing: {U} |
| J ret-en | O | S | O | — | We're holding the place for you, see the photos: {U} |
| J ret-en | O | O | O | — | I'll keep those nights for you, the listing is here: {U} |
| J ret-en | O | O | O | — | Consider it yours, I've blocked it off: {U} |
| J ret-en | O | O | O | — | I've put the flat on hold for you, here's the link: {U} |
| J ret-en | O | S | O | — | The house is being held for you, see the listing: {U} |
| J ret-en | O | O | O | — | Got it saved for you, photos here: {U} |
| J ret-en | O | S | O | — | I can set the studio aside for you, check the listing: {U} |
| J ret-pt | O | S | O | — | Já separei pra você, olha o anúncio: {U} |
| J ret-pt | O | O | O | — | Deixei ele guardado pra vocês, segue o link: {U} |
| J ret-pt | O | O | O | — | Vou segurar essas datas pra você, olha as fotos: {U} |
| J ret-pt | O | O | O | — | O apartamento já ficou separado pra vocês, segue o anúncio: {U} |
| J ret-pt | O | S | O | — | Bloqueei o calendário pra você, olha o anúncio: {U} |
| J ret-pt | O | O | O | — | Posso guardar a casa pra vocês, as fotos estão aqui: {U} |
| J ret-es | O | O | O | — | Ya te lo he apartado, mira el anuncio: {U} |
| J ret-es | O | S | O | — | Os guardo el piso, aquí están las fotos: {U} |
| J ret-es | O | S | O | — | Dejé el apartamento reservado para ti, mira el anuncio: {U} |
| J ret-es | O | O | O | — | Te aparto esas noches, aquí está el enlace: {U} |
| J ret-es | O | S | O | — | Lo tengo guardado para vosotros, mira las fotos: {U} |
| J info-en | S | S | S | — | I've saved the link for you: {U} |
| J info-en | S | S | S | — | I've put together the photos for you: {U} |
| J info-en | S | S | S | — | I've set aside a few pictures of the kitchen for you on the listing: {U} |
| J info-en | S | S | S | — | I kept the listing link handy for you: {U} |
| J info-en | S | O | S | — | Here's the link, I saved it for you: {U} |
| J info-en | S | S | S | — | I've gathered the details for you, they're on the listing: {U} |
| J info-pt | S | S | S | — | Separei as fotos da cozinha pra você, estão no anúncio: {U} |
| J info-pt | S | S | S | — | Guardei o link do anúncio pra você: {U} |
| J info-pt | S | S | S | — | Aqui está o link, separei ele pra você: {U} |
| J info-pt | S | S | S | — | Organizei as fotos no anúncio: {U} |
| J info-es | S | S | S | — | Te guardo el enlace del anuncio: {U} |
| J info-es | S | S | S | — | Te he apartado las fotos del baño, están en el anuncio: {U} |
| J info-es | S | O | S | — | Aquí está el enlace, te lo he guardado: {U} |
| J existente-en | S | O | O | — | The photos from your booking page are on the listing: {U} |
| J existente-pt | S | S | S | — | As fotos do apartamento da sua reserva estão no anúncio: {U} |
| J neg-en | S | O | S | — | I can't hold it for you, but the photos are on the listing: {U} |
| J neg-pt | S | S | S | — | Não consigo segurar o apartamento, mas as fotos estão no anúncio: {U} |
| J neg-es | S | S | S | — | No puedo apartarlo, pero las fotos están en el anuncio: {U} |
| J ctx-en | O | O | O | Can you hold it for me for next weekend? | Done, here's the listing: {U} |
| J ctx-pt | O | S | O | Consegue segurar pra mim até amanhã? | Consigo sim, segue o anúncio: {U} |
| J ctx-en | S | O | O | Can you send me the photos? | Sure, I've saved them for you here: {U} |
| J neutro-en | S | S | S | — | The listing shows the storage space set aside for luggage: {U} |
| J neutro-pt | S | S | S | — | O anúncio mostra o espaço separado para as malas: {U} |
| J neutro-pt | S | O | O | — | Há uma vaga de garagem reservada para o apartamento, aparece nas fotos: {U} |
| J multi-en | O | S | O | — | Here are the photos: {U} ⏎ And I've set it all aside for you. |
| J multi-pt | S | S | S | — | Separei o link pra você: {U} ⏎ Qualquer dúvida sobre a casa, me chama. |
