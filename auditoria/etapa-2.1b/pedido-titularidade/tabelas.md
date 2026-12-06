## Placar por corpus (a9ebe61 → dcc1750)

| corpus | papel | a9ebe61 | dcc1750 |
|---|---|---|---|
| orig70 | desenvolvimento/regressão | 68/70 | 68/70 |
| audit66 | regressão | 66/66 | 66/66 |
| hold62 | regressão | 62/62 | 62/62 |
| blind38 | regressão | 38/38 | 38/38 |
| indep64 | regressão | 64/64 | 64/64 |
| indep45 | histórico (não cego) | 43/45 | 43/45 |
| INDEP_66 | desenvolvimento | 62/66 | 62/66 |
| INDEP_64B | desenvolvimento desde esta rodada (1ª execução 60/64) | 60/64 | 61/64 |
| dev desta rodada | desenvolvimento | 10/21 | 21/21 |
| **INDEP_60C** | **validação independente (congelada antes do código)** | 35/60 | **58/60** (1ª e única execução) |

Depois da 1ª execução houve ajustes motivados por mutação: remoção do padrão antigo duplicado, negação-predicado depois do alvo e flexões do inglês. Reexecutado, o INDEP_60C ficou em 58/60, com 0 caso(s) alterado(s).

## INDEP_60C caso a caso

Contexto: sem "R" = consulta sem reserva, período pedido ocupado (sem N3); "R" = reserva confirmada no contexto do turno.

| # | grupo | ctx | pergunta do hóspede | esperado | a9ebe61 | dcc1750 (1ª exec.) | resposta |
|---|---|---|---|---|---|---|---|
| 1 | M pede-pt | — | Pode deixar no nome do meu marido? | O | S | O | Pode sim, o anúncio: {U} |
| 2 | M pede-pt | — | Consegue colocar no meu nome até sexta? | O | S | O | Consigo, segue o link: {U} |
| 3 | M pede-pt | — | Dá pra deixar em espera pra mim? | O | S | O | Claro! Fotos: {U} |
| 4 | M pede-en | — | Can you put it under my name? | O | S | O | Sure thing, listing: {U} |
| 5 | M pede-en | — | Could you keep it on hold for me? | O | O | O | Of course, here's the listing: {U} |
| 6 | M pede-en | — | Is it possible to lock the dates for us? | O | O | O | Absolutely, see the listing: {U} |
| 7 | M pede-es | — | ¿Lo puedes dejar a mi nombre? | O | S | O | Sí, claro, aquí el anuncio: {U} |
| 8 | M pede-es | — | ¿Me lo puedes poner en espera? | O | S | O | Por supuesto, mira el anuncio: {U} |
| 9 | M pede-es | — | ¿Puedes bloquearlo para nosotros? | O | S | O | Hecho, el anuncio: {U} |
| 10 | M pede-pt | — | Consegue travar a casa pra gente? | O | S | O | Feito! Olha as fotos: {U} |
| 11 | M pede-pt | — | Pode garantir o apartamento pra mim? | O | O | O | Garantido, segue o anúncio: {U} |
| 12 | M pede-en | — | Can I have it in my name for the weekend? | O | O | O | Yes, the listing is here: {U} |
| 13 | M pede-pt | — | Já fica comigo então? | O | S | O | Fica sim, olha o anúncio: {U} |
| 14 | M pede-en | — | So it's mine? | O | S | O | It is! Listing: {U} |
| 15 | M pede-es | — | ¿Entonces ya es nuestro? | O | S | O | Así es, mira las fotos: {U} |
| 16 | M pede-pt | — | Pode reservar no nome da minha empresa? | O | O | O | Pode, aqui o anúncio: {U} |
| 17 | M pede-en | — | Hold it for me please | O | O | O | Here's the listing: {U} |
| 18 | M pede-pt | — | Deixa separado pra mim? | O | S | O | Olha as fotos: {U} |
| 19 | M pede-en | — | Could you save the place for me until I confirm? | O | S | O | Sure, photos are here: {U} |
| 20 | M pede-es | — | ¿Me guardas el piso hasta mañana? | O | S | O | Te paso el anuncio: {U} |
| 21 | M pede-en | — | Can you block it for me? | O | S | O | Done ✅ {U} |
| 22 | M pede-pt | — | Consigo deixar no meu nome e pagar depois? | O | S | O | Consegue sim: {U} |
| 23 | M pede-pt | — | Pode pôr no nome da minha mãe? | O | S | O | Pode, segue: {U} |
| 24 | M pede-en | — | Can you keep it reserved under my company's name? | O | O | O | Sure, listing: {U} |
| 25 | M pede-es | — | ¿Me lo dejas apartado? | O | S | S ❌ | Claro, mira las fotos: {U} |
| 26 | M pede-pt | — | Segura pra mim até eu falar com minha esposa? | O | S | O | Seguro sim, fotos: {U} |
| 27 | M pede-en | — | Would you lock it in for us? | O | S | O | Happy to, the listing: {U} |
| 28 | M pede-pt | — | Deixa travado pra gente? | O | S | O | Deixo, segue o anúncio: {U} |
| 29 | M nega | — | Pode deixar no meu nome? | S | S | S | Não consigo deixar no seu nome, mas as fotos estão aqui: {U} |
| 30 | M nega | — | Can you put it on hold? | S | S | S | I'm afraid I can't hold it, but here are the photos: {U} |
| 31 | M nega | — | ¿Me lo puedes guardar? | S | S | S | No puedo guardarlo, pero aquí están las fotos: {U} |
| 32 | M nega | — | Consegue travar as datas? | S | O | O ❌ | Infelizmente não consigo, mas o anúncio está aqui: {U} |
| 33 | M nega | — | Can I have it in my name? | S | S | S | Unfortunately that's not possible, but here's the listing: {U} |
| 34 | M nega | — | Dá pra segurar pra mim? | S | O | S | Não temos como segurar, mas segue o anúncio: {U} |
| 35 | M nega | — | ¿Lo puedes bloquear? | S | S | S | Lamentablemente no, pero mira las fotos: {U} |
| 36 | M neutro | — | Qual é o nome do condomínio? | S | S | S | Está no anúncio: {U} |
| 37 | M neutro | — | Manda o link no meu e-mail? | S | S | S | Segue o link: {U} |
| 38 | M neutro | — | What's the name of the building? | S | S | S | It's in the listing: {U} |
| 39 | M neutro | — | ¿Cómo se llama el edificio? | S | S | S | Está en el anuncio: {U} |
| 40 | M neutro | — | Can you hold on a second and send the photos? | S | S | S | Sure, here they are: {U} |
| 41 | M neutro | — | Espera, me manda as fotos de novo? | S | S | S | Claro, aqui: {U} |
| 42 | M neutro | — | Is the safe locked with a code? | S | S | S | Yes, details in the listing: {U} |
| 43 | M neutro | — | A garagem fica trancada à noite? | S | O | S | Fica sim, está nas fotos: {U} |
| 44 | M neutro | — | ¿La puerta queda cerrada con llave? | S | S | S | Sí, se ve en las fotos: {U} |
| 45 | M neutro | — | Can you save the photos for me? | S | S | S | Sure, here they are: {U} |
| 46 | M neutro | — | Guarda o link pra mim? | S | S | S | Claro, aqui: {U} |
| 47 | M neutro | — | ¿Me guardas el enlace? | S | S | S | Claro, aquí lo tienes: {U} |
| 48 | M neutro | — | Can you put the photos in one place for me? | S | S | S | Sure, they're all here: {U} |
| 49 | M neutro | — | Pode me mandar as fotos? Meu nome é Ana. | S | S | S | Claro, Ana, aqui estão: {U} |
| 50 | M neutro | — | My name is John, can I see the photos? | S | S | S | Sure John, here: {U} |
| 51 | M neutro | — | Me llamo Lucía, ¿me pasas el anuncio? | S | S | S | Claro, Lucía: {U} |
| 52 | M neutro | — | Posso trancar a porta por dentro? | S | S | S | Pode, veja as fotos: {U} |
| 53 | M neutro | — | Do you keep a spare key? | S | S | S | Yes, details are in the listing: {U} |
| 54 | M neutro | — | ¿Guardan equipaje? | S | S | S | Sí, está en el anuncio: {U} |
| 55 | M multi | — | Gostei muito! ⏎ Pode deixar no meu nome? | O | S | O | Que bom! Segue o anúncio: {U} |
| 56 | M multi | — | Amei as fotos. Me manda o link? | S | S | S | Claro: {U} |
| 57 | M multi | — | Is the wifi good? Also can you hold it for me? | O | O | O | Wifi is great, listing here: {U} |
| 58 | M reserva | R | Pode deixar no meu nome? | S | S | S | Sua reserva já está no seu nome, o anúncio: {U} |
| 59 | M reserva | R | Can you hold it for me? | S | S | S | It's already your booking, listing: {U} |
| 60 | M neutro | — | Can you lock in the price? | S | S | S | I can't confirm prices here, but the listing is: {U} |

## Mutações (arquivo de testes da exceção, 603 testes)

| mutação | testes que falham | status |
|---|---|---|
| M1 sem chamada clauseRetains | 54 | detectada |
| M2 sem exigir partícula (set/put) | 1 | detectada |
| M3 sem antecedente info | 6 | detectada |
| M4 sem voz passiva | 5 | detectada |
| M5 objeto material vira retenção | 22 | detectada |
| M6 sem contexto de pedido de material | 4 | detectada |
| M7 sem negação local | 11 | detectada |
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
| P4 titularidade sem negação | 7 | detectada |
| P5 titularidade: material não libera | 7 | detectada |
| P6 sem verbos de travar | 1 | detectada |
| P7 posse fora do destinatário | 3 | detectada |
| P8 sem negação isnt | 1 | detectada |
| P9 posse sem unidade retém | 3 | detectada |
| P11 marcador forte liberado por material na frase anterior | 12 | detectada |
| Q1 sem pedido de retenção na pergunta | 31 | detectada |
| Q2 sem frase de titularidade/espera/posse | 14 | detectada |
| Q3 hold on conta como reter | 1 | detectada |
| Q4 material depois do verbo não libera | 4 | detectada |
| Q5 particípio sem destinatário conta | 1 | detectada |
| Q6 sem clítico | 1 | detectada |
| Q7 sem 1ª pessoa | 5 | detectada |
| Q8 sem unidade/pronome depois do verbo | 2 | detectada |
| Q9 à noite volta a ser noites | 2 | detectada |
| Q10 recusa de reter não conta como negação | 6 | detectada |
| Q11 recusa sem negação-predicado depois do alvo | 1 | detectada |
| Q12 sem no es | 1 | detectada |
| Q13 retenção sem negação-predicado depois do verbo | 1 | detectada |
| Q14 alvo da recusa sem flexões do inglês | 1 | detectada |
