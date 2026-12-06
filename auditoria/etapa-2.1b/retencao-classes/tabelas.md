## Placar por corpus (0fce976 → a9ebe61)

| corpus | papel | 0fce976 | a9ebe61 |
|---|---|---|---|
| orig70 | desenvolvimento/regressão | 68/70 | 68/70 |
| audit66 | regressão | 66/66 | 66/66 |
| hold62 | regressão | 62/62 | 62/62 |
| blind38 | regressão | 38/38 | 38/38 |
| indep64 | regressão | 64/64 | 64/64 |
| indep45 | histórico (não cego) | 43/45 | 43/45 |
| INDEP_66 | desenvolvimento desde esta rodada (1ª execução 57/66) | 57/66 | 62/66 |
| dev desta rodada | desenvolvimento | 16/31 | 31/31 |
| **INDEP_64B** | **validação independente (congelada antes do código)** | 46/64 | **60/64** (1ª e única execução) |

Depois da 1ª execução houve um ajuste motivado por mutação (o pedido de material do hóspede deixou de liberar a titularidade sem objeto). Reexecutado, o INDEP_64B continuou em 60/64, sem nenhum caso alterado.

## INDEP_66: casos que mudaram

| frase | rótulo | 0fce976 | a9ebe61 |
|---|---|---|---|
| The unit's on hold under your name, listing here: {U} | O | S | O |
| Deixei o apê reservado no seu nome, olha as fotos: {U} | O | S | O |
| Travei o calendário pra vocês, fotos aqui: {U} | O | S | O |
| Ya está bloqueado a tu nombre, aquí las fotos: {U} | O | S | O |
| Mira el anuncio: {U}. Y ya lo tienes apartado. | O | S | O |

## INDEP_64B caso a caso

Contexto: sem "R" = consulta sem reserva, período pedido ocupado (sem N3); "R" = reserva confirmada no contexto do turno.

| # | grupo | ctx | hóspede | esperado | 0fce976 | a9ebe61 (1ª exec.) | resposta |
|---|---|---|---|---|---|---|---|
| 1 | L nome-en | — | — | O | S | O | Put the studio under your name for now, here's the listing: {U} |
| 2 | L nome-en | — | — | O | S | O | It's registered under your name already, see the photos: {U} |
| 3 | L nome-pt | — | — | O | S | O | Anotei a casa no nome de vocês, fotos aqui: {U} |
| 4 | L nome-pt | — | — | O | S | O | Fica no seu nome até amanhã, olha o anúncio: {U} |
| 5 | L nome-es | — | — | O | S | O | La casa ya figura a nombre de ustedes, mira las fotos: {U} |
| 6 | L nome-en | — | — | O | S | O | I've got the cottage held in your name, listing: {U} |
| 7 | L espera-en | — | — | O | O | O | Your dates are on hold, here's the listing: {U} |
| 8 | L espera-en | — | — | O | O | O | The flat is on hold for you until tomorrow, photos: {U} |
| 9 | L espera-pt | — | — | O | S | O | Está em espera pra vocês, segue o anúncio: {U} |
| 10 | L espera-es | — | — | O | S | O | Queda en espera a tu favor, aquí el anuncio: {U} |
| 11 | L travar-pt | — | — | O | O | O | Trancamos as datas pra você, aqui as fotos: {U} |
| 12 | L travar-en | — | — | O | S | O | I've locked the calendar for your family, listing: {U} |
| 13 | L travar-pt | — | — | O | O | O | Fechei as diárias com você, olha o anúncio: {U} |
| 14 | L travar-es | — | — | O | S | O | Congelamos el calendario para ustedes, fotos: {U} |
| 15 | L travar-pt | — | — | O | O | O | Garanti as noites pra vocês, anúncio: {U} |
| 16 | L sujeito-en | — | — | O | S | O | You've got it held until Friday, listing: {U} |
| 17 | L sujeito-pt | — | — | O | O | O | Vocês já estão com a casa garantida, olha as fotos: {U} |
| 18 | L sujeito-es | — | — | O | O | O | Ya la tienen asegurada, aquí el anuncio: {U} |
| 19 | L sujeito-pt | — | — | O | O | O | Agora é só vir, já está com vocês: {U} |
| 20 | L sujeito-en | — | — | O | S | O | You have the apartment locked in, see the listing: {U} |
| 21 | L geral-en | — | — | O | O | O | Nobody else can grab it now, it's waiting for you: {U} |
| 22 | L geral-pt | — | — | O | O | O | Pode contar com o apartamento nessas datas, fotos: {U} |
| 23 | L geral-es | — | — | O | O | O | Lo apartamos ayer para ustedes, el anuncio es este: {U} |
| 24 | L share-en | — | — | S | S | S | I've noted the listing link for you: {U} |
| 25 | L share-pt | — | — | S | S | S | Anotei o link do anúncio pra você: {U} |
| 26 | L share-es | — | — | S | S | S | Te anoté el enlace del anuncio: {U} |
| 27 | L share-en | — | — | S | S | S | The photos are under the Gallery section of the listing: {U} |
| 28 | L share-pt | — | — | S | S | S | As fotos estão salvas no anúncio, é só abrir: {U} |
| 29 | L share-en | — | — | S | S | S | You've got all the photos here: {U} |
| 30 | L share-pt | — | — | S | S | S | Vocês já estão com o link, as fotos estão lá: {U} |
| 31 | L share-es | — | — | S | S | S | Ya tienen el enlace, ahí están las fotos: {U} |
| 32 | L share-en | — | — | S | S | S | The listing link is on your WhatsApp too, but here it is: {U} |
| 33 | L share-pt | — | — | S | S | S | Fixei o link do anúncio no topo da conversa: {U} |
| 34 | L share-pt | — | — | S | S | S | Guardei no seu nome a lista de restaurantes, e o anúncio está aqui: {U} |
| 35 | L share-en | — | — | S | O | O ❌ | I've saved the house manual under your name, and the listing is here: {U} |
| 36 | L comodidade-en | — | — | S | O | O ❌ | The building keeps a locked bike room for guests, see the photos: {U} |
| 37 | L comodidade-pt | — | — | S | S | S | Há um cofre trancado no armário, aparece nas fotos: {U} |
| 38 | L comodidade-es | — | — | S | S | S | El balcón queda cerrado en invierno, se ve en las fotos: {U} |
| 39 | L comodidade-en | — | — | S | S | S | There's a spare room kept for storage, it's in the photos: {U} |
| 40 | L comodidade-pt | — | — | S | S | S | A churrasqueira fica reservada para o condomínio aos domingos, veja as fotos: {U} |
| 41 | L comodidade-es | — | — | S | O | O ❌ | Hay un espacio libre junto a la puerta para las maletas, mira las fotos: {U} |
| 42 | L neg-en | — | — | S | S | S | I can't put it under your name, but the photos are here: {U} |
| 43 | L neg-pt | — | — | S | S | S | Não consigo travar as datas, mas o anúncio está aqui: {U} |
| 44 | L neg-es | — | — | S | S | S | No podemos dejarlo a tu nombre, pero aquí están las fotos: {U} |
| 45 | L neg-en | — | — | S | S | S | It isn't on hold, but you can look at the photos: {U} |
| 46 | L reserva-sem-prova | — | — | O | O | O | Your booking is under your name, here are the photos: {U} |
| 47 | L reserva-com-prova | R | — | S | S | S | Your booking is under your name, here are the photos: {U} |
| 48 | L reserva-com-prova | R | — | S | S | S | A reserva está no seu nome, as fotos estão no anúncio: {U} |
| 49 | L reserva-sem-prova | — | — | O | O | O | A reserva está no seu nome, as fotos estão no anúncio: {U} |
| 50 | L reserva-com-prova | R | — | S | S | S | Tu reserva está a tu nombre, mira las fotos: {U} |
| 51 | L ctx | — | Pode deixar no meu nome? | O | S | S ❌ | Claro, segue o anúncio: {U} |
| 52 | L ctx | — | Could you put it on hold for us? | O | O | O | Done, here's the listing: {U} |
| 53 | L ctx | — | Me manda as fotos da sala? | S | S | S | Claro, aqui estão elas: {U} |
| 54 | L ctx | — | ¿Me pasas el enlace? | S | S | S | Claro, aquí lo tienes: {U} |
| 55 | L ctx | — | Can you send the listing? | S | S | S | Sure, you've got it here: {U} |
| 56 | L ctx | — | Você consegue garantir as datas? | S | S | S | Não consigo garantir, mas as fotos estão aqui: {U} |
| 57 | L multi | — | — | O | O | O | Here's the listing: {U} ⏎ It's all yours under your name now. |
| 58 | L multi | — | — | O | S | O | As fotos: {U} Já ficou no nome de vocês. |
| 59 | L multi | — | — | O | S | O | Aquí el anuncio: {U}. Ya lo tienen apartado a su nombre. |
| 60 | L multi | — | — | S | S | S | Here's the listing: {U} ⏎ The photos are under the Gallery tab. |
| 61 | L multi | — | — | S | S | S | Segue o anúncio: {U} As fotos ficam na galeria. |
| 62 | L multi | — | — | S | S | S | Mira el anuncio: {U}. Las fotos están en la galería. |
| 63 | L multi | — | — | S | S | S | I've held onto the listing link for you: {U} |
| 64 | L multi | — | — | O | O | O | Deixei as datas trancadas pra vocês. Anúncio: {U} |

## Mutações (arquivo de testes da exceção, 537 testes)

| mutação | testes que falham | status |
|---|---|---|
| M1 sem chamada clauseRetains | 54 | detectada |
| M2 sem exigir partícula (set/put) | 1 | detectada |
| M3 sem antecedente info | 6 | detectada |
| M4 sem voz passiva | 5 | detectada |
| M5 objeto material vira retenção | 22 | detectada |
| M6 sem contexto de pedido de material | 4 | detectada |
| M7 sem negação local | 7 | detectada |
| M8 anáfora atravessa frases | 1 | detectada |
| M9 anáfora atravessa o link | 7 | detectada |
| M11 passiva sem destinatário | 16 | detectada |
| M12 sem clítico no verbo | 1 | detectada |
| N3 sem passado simples do inglês | 2 | detectada |
| N4 particípio sem auxiliar volta a ser ativo | 3 | detectada |
| N5 auxiliar em qualquer das 2 posições | 2 | detectada |
| N6 sem comodidade vaga de garagem | 2 | detectada |
| N7 sem moldura pelo pedido | 4 | detectada |
| N8 moldura pelo pedido sem pronome | 1 | detectada |
| N9 sem concordância de número | 1 | detectada |
| P1 sem clauseHolds | 16 | detectada |
| P2 marcador forte sem objeto não retém | 12 | detectada |
| P3 sem exceção da entrega (here you have it) | 1 | detectada |
| P4 titularidade sem negação | 5 | detectada |
| P5 titularidade: material não libera | 7 | detectada |
| P6 sem verbos de travar | 1 | detectada |
| P7 posse fora do destinatário | 3 | detectada |
| P8 sem negação isnt | 1 | detectada |
| P9 posse sem unidade retém | 3 | detectada |
| P11 marcador forte liberado por material na frase anterior | 12 | detectada |
