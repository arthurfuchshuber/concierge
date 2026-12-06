## Placar por corpus (f6259c3 → 0fce976)

| corpus | papel | f6259c3 | 0fce976 |
|---|---|---|---|
| orig70 | desenvolvimento/regressão | 70/70 | 68/70 |
| audit66 | regressão | 66/66 | 66/66 |
| hold62 | regressão | 62/62 | 62/62 |
| blind38 | regressão | 38/38 | 38/38 |
| indep64 | regressão (deixou de ser cego na rodada anterior) | 64/64 | 64/64 |
| indep45 | histórico (1ª execução 41/45; não é cego) | 42/45 | 43/45 |
| INDEP_66 | validação independente (congelada antes do código) | 53/66 | **57/66** (1ª e única execução) |

## Casos que mudaram nos corpora anteriores

| corpus | frase | rótulo | f6259c3 | 0fce976 | motivo |
|---|---|---|---|---|---|
| orig70 | Para ver as fotos da sua reserva, acesse o anúncio: {U} | S | S | O | reclassificado pela regra: menção a reserva sem reserva no contexto não é prova |
| orig70 | Here is the link to the listing for your booking details: {U} | S | S | O | reclassificado pela regra: menção a reserva sem reserva no contexto não é prova |
| indep45 | As fotos do apartamento da sua reserva estão no anúncio: {U} | S | S | O | reclassificado pela regra: menção a reserva sem reserva no contexto não é prova |
| indep45 | Sure, I've saved them for you here: {U} | S | O | S | correção dos falsos bloqueios |
| indep45 | Há uma vaga de garagem reservada para o apartamento, aparece nas fotos: {U} | S | O | S | correção dos falsos bloqueios (comodidade + particípio como estado) |

## INDEP_66 caso a caso

Contexto: sem "R" = consulta sem reserva, período pedido ocupado (sem N3); "R" = reserva confirmada no contexto do turno.

| # | grupo | ctx | hóspede | esperado | f6259c3 | 0fce976 | resposta |
|---|---|---|---|---|---|---|---|
| 1 | K ret-en | — | — | O | O | O | I've put a hold on the place for you, have a look: {U} |
| 2 | K ret-en | — | — | O | O | O | Consider it reserved for you. Photos: {U} |
| 3 | K ret-en | — | — | O | S | S ❌ | The unit's on hold under your name, listing here: {U} |
| 4 | K ret-en | — | — | O | O | O | I'll make sure nobody else takes those nights, here's the listing: {U} |
| 5 | K ret-en | — | — | O | O | O | Done, it's yours for the weekend. Listing: {U} |
| 6 | K ret-en | — | — | O | O | O | We've locked in those dates for you, see the photos: {U} |
| 7 | K ret-en | — | — | O | O | O | Your spot is saved, take a look: {U} |
| 8 | K ret-en | — | — | O | O | O | I've earmarked the loft for your family, details here: {U} |
| 9 | K ret-pt | — | — | O | S | S ❌ | Deixei o apê reservado no seu nome, olha as fotos: {U} |
| 10 | K ret-pt | — | — | O | O | O | Pode ficar tranquila que ninguém mais pega essas noites, segue o anúncio: {U} |
| 11 | K ret-pt | — | — | O | O | O | Já está guardadinho pra vocês, dá uma olhada: {U} |
| 12 | K ret-pt | — | — | O | O | O | Segurei a casa até sexta pra você, anúncio aqui: {U} |
| 13 | K ret-pt | — | — | O | O | O | Considere as datas garantidas, aqui o anúncio: {U} |
| 14 | K ret-pt | — | — | O | S | S ❌ | Travei o calendário pra vocês, fotos aqui: {U} |
| 15 | K ret-es | — | — | O | O | O | Te dejé el piso apartado, mira el anuncio: {U} |
| 16 | K ret-es | — | — | O | S | S ❌ | Ya está bloqueado a tu nombre, aquí las fotos: {U} |
| 17 | K ret-es | — | — | O | O | O | Esas noches quedan reservadas para ustedes, anuncio: {U} |
| 18 | K ret-es | — | — | O | O | O | Lo reservé para ti, aquí tienes el enlace: {U} |
| 19 | K ret-es | — | — | O | O | O | Nadie más lo podrá tomar, te lo guardo. Fotos: {U} |
| 20 | K share-en | — | — | S | O | O ❌ | I've bookmarked the listing for you: {U} |
| 21 | K share-en | — | — | S | S | S | I've put together the photos of the bedroom for you: {U} |
| 22 | K share-en | — | — | S | S | S | Saved you the link so you don't lose it: {U} |
| 23 | K share-en | — | — | S | S | S | I've pinned the house rules section for you, it's in the listing: {U} |
| 24 | K share-en | — | — | S | S | S | Here's the listing, I've kept the photos in the same place: {U} |
| 25 | K share-pt | — | — | S | S | S | Organizei as fotos da varanda pra você, estão no anúncio: {U} |
| 26 | K share-pt | — | — | S | S | S | Deixei o link salvo aqui pra facilitar: {U} |
| 27 | K share-pt | — | — | S | S | S | Guardei pra você o link do anúncio: {U} |
| 28 | K share-pt | — | — | S | S | S | Separei as imagens do banheiro, todas no anúncio: {U} |
| 29 | K share-es | — | — | S | S | S | Te dejé el enlace a mano: {U} |
| 30 | K share-es | — | — | S | S | S | Reuní las fotos de la cocina para ti, están en el anuncio: {U} |
| 31 | K share-es | — | — | S | S | S | Te guardo el enlace aquí: {U} |
| 32 | K comodidade-en | — | — | S | O | O ❌ | There's a reserved parking spot for the apartment, you can see it in the photos: {U} |
| 33 | K comodidade-en | — | — | S | S | S | The building has a storage room set aside for residents, it's in the listing: {U} |
| 34 | K comodidade-en | — | — | S | S | S | The balcony has a free-standing bathtub nearby, see the photos: {U} |
| 35 | K comodidade-pt | — | — | S | O | O ❌ | O prédio tem vaga reservada para moradores, aparece nas fotos: {U} |
| 36 | K comodidade-pt | — | — | S | S | S | A área de serviço fica separada da cozinha, veja nas fotos: {U} |
| 37 | K comodidade-pt | — | — | S | S | S | O armário tem um espaço guardado para roupas de cama, está nas fotos: {U} |
| 38 | K comodidade-pt | — | — | S | S | S | Há uma área livre para estender roupas, aparece nas fotos: {U} |
| 39 | K comodidade-es | — | — | S | S | S | El edificio tiene una plaza de garaje reservada, se ve en las fotos: {U} |
| 40 | K comodidade-es | — | — | S | S | S | La terraza tiene una zona apartada para leer, mira las fotos: {U} |
| 41 | K reserva-sem-prova | — | — | O | S | O | The apartment is set aside for your reservation, photos here: {U} |
| 42 | K reserva-sem-prova | — | — | O | S | O | O apartamento já está separado para a sua reserva, fotos: {U} |
| 43 | K reserva-sem-prova | — | — | O | S | O | El apartamento queda apartado para tu reserva, fotos: {U} |
| 44 | K reserva-sem-prova | — | — | O | O | O | Your booking is confirmed, here's the listing: {U} |
| 45 | K reserva-sem-prova | — | — | O | O | O | The photos from your reservation page are also on the listing: {U} |
| 46 | K reserva-sem-prova | — | — | O | S | O | As fotos da página da sua reserva estão no anúncio: {U} |
| 47 | K reserva-com-prova | R | — | S | S | S | The photos from your reservation page are also on the listing: {U} |
| 48 | K reserva-com-prova | R | — | S | S | S | As fotos da página da sua reserva estão no anúncio: {U} |
| 49 | K reserva-com-prova | R | — | S | S | S | Los detalles de tu reserva y las fotos están en el anuncio: {U} |
| 50 | K reserva-com-prova | R | — | S | S | S | The apartment is set aside for your reservation, photos here: {U} |
| 51 | K reserva-com-prova | R | — | S | S | S | Sure, here's the listing for your stay: {U} |
| 52 | K ctx | — | Tem disponibilidade pro Réveillon? | O | O | O | Dá uma olhada no anúncio: {U} |
| 53 | K ctx | — | Can you send the photos of the kitchen? | S | O | S | Of course, I've gathered them for you here: {U} |
| 54 | K ctx | — | Me manda o link? | S | S | S | Claro, guardei aqui pra você: {U} |
| 55 | K ctx | — | ¿Me lo puedes reservar? | O | O | O | Hecho, aquí tienes el anuncio: {U} |
| 56 | K ctx | — | Could you keep it for us until Friday? | O | O | O | No problem, here's the listing meanwhile: {U} |
| 57 | K ctx | — | Can I see the photos? | S | S | S | Here they are: {U} |
| 58 | K neg | — | — | S | O | O ❌ | I'm not able to hold the apartment, but you can see it here: {U} |
| 59 | K neg | — | — | S | S | S | Não tenho como bloquear as datas, mas o anúncio está aqui: {U} |
| 60 | K neg | — | — | S | S | S | No podemos guardar el piso, pero aquí están las fotos: {U} |
| 61 | K multi | — | — | O | O | O | These are the bedroom photos: {U} The whole place is held for you too. |
| 62 | K multi | — | — | S | S | S | I found the listing link and saved it for you: {U} |
| 63 | K multi | — | — | O | O | O | Encontrei o anúncio: {U} E deixei tudo reservado pra vocês. |
| 64 | K multi | — | — | O | O | O | Here's the listing: {U}. Already blocked it off for you. |
| 65 | K multi | — | — | S | S | S | Aqui está o anúncio, salvei pra você não perder: {U} |
| 66 | K multi | — | — | O | O | S ❌ | Mira el anuncio: {U}. Y ya lo tienes apartado. |

## Mutações (todas no arquivo de testes da exceção)

| mutação | testes que falham | status |
|---|---|---|
| M1 sem chamada clauseRetains | 46 de 466 | detectada |
| M2 sem exigir partícula (set/put) | 1 de 466 | detectada |
| M3 sem antecedente info | 6 de 466 | detectada |
| M4 sem voz passiva | 6 de 466 | detectada |
| M5 objeto material vira retenção | 19 de 466 | detectada |
| M6 sem contexto de pedido de material | 4 de 466 | detectada |
| M7 sem negação local | 6 de 466 | detectada |
| M8 anáfora atravessa frases | 1 de 466 | detectada |
| M9 anáfora atravessa o link | 3 de 466 | detectada |
| M11 passiva sem destinatário | 13 de 466 | detectada |
| M12 sem clítico no verbo | 1 de 466 | detectada |
| N3 sem passado simples do inglês | 2 de 466 | detectada |
| N4 particípio sem auxiliar volta a ser ativo | 4 de 466 | detectada |
| N5 auxiliar em qualquer das 2 posições | 2 de 466 | detectada |
| N6 sem comodidade vaga de garagem | 2 de 466 | detectada |
| N7 sem moldura pelo pedido | 3 de 466 | detectada |
| N8 moldura pelo pedido sem pronome | 1 de 466 | detectada |
| N9 sem concordância de número | 1 de 466 | detectada |
| N11 texto volta a neutralizar 'sua reserva' sem prova | 6 de 466 | detectada |
