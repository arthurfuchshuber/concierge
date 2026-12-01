# ConciergeIA Guest — GOVERNANÇA (contrato imutável)

Criado em 01/12/2026 por decisão do titular. Este arquivo é o CONTRATO de arquitetura e de regras de negócio da IA
de atendimento ao hóspede. Vale para pessoas e agentes.

**Regra de mudança.** Nenhuma refatoração de prompt, persona, raciocínio, validação, dados ou canais pode violar,
remover ou relaxar um pilar deste contrato. Mudar um pilar exige decisão expressa do titular, registrada aqui com a
data, ANTES do código. Em conflito entre este arquivo e qualquer outro texto (prompt, `AGENTS.md`, comentário), vale
este arquivo; o detalhamento operacional de cada regra está em `src/lib/guest-ai/AGENTS.md`.

**Estado de cada regra.** Toda regra abaixo foi conferida contra o código em 01/12/2026. As que o titular pediu mas
que o código ainda não faz (ou faz de outro jeito) estão na seção "Divergências registradas", sem fingir que já valem.

---

## Pilar 1 — Segurança de acesso e credenciais (políticas D9 e D13)

1. **Vetos absolutos.** Reserva inexistente ou cancelada, no-show (da reserva ou do cartão de check-in) e checkout
   já confirmado barram QUALQUER entrega de credencial. Nada os supera, nem liberação manual
   (`policy/credential-policy.ts`, ordem fixa).
2. **Janela estrita.** Senhas, códigos de portão, fechadura, cofre, PIN e Wi-Fi só são entregues de 24 h antes do
   check-in oficial até o corte de saída. Corte = checkout oficial, ou o late checkout com autorização FORMAL no
   cartão de saída (`late_checkout_time` + `late_checkout_approved_at` + `late_checkout_by`). Previsão de horário
   (do hóspede ou da equipe) nunca estende a janela. Exceção D13: liberação manual registrada pela equipe no cartão
   de check-in (`credentials_released_at` + `credentials_released_by`), gravada pelo gatilho do banco.
3. **Dados de tempo não comprovados ⇒ negar.** Sem fuso IANA comprovado do imóvel, sem horários oficiais ou sem o
   "agora", a D9 nega.
4. **A IA nunca vê senhas.** O contexto do modelo é montado sem credenciais (projeção sem colunas secretas); o
   modelo escreve o marcador `[[CREDENCIAIS]]`, resolvido só no despacho final (`outbound-text.ts`) com uma
   concessão NOVA (30 s, mesma reserva/imóvel/conversa) e a D9 reavaliada naquele instante. Sem credencial ⇒
   silêncio ao hóspede + encaminhamento de urgência alta; nenhum marcador cru sai (`sanitizeResidualTags`).
5. **Soberania do método de acesso.** `ctx:metodo_de_acesso` é a única verdade sobre como se entra. Imóvel sem
   credencial autônoma cadastrada = `presencial`: a IA nunca insinua fechadura eletrônica, cofre ou entrada
   autônoma, e "portaria 24h" do anúncio é característica do prédio, nunca método de acesso.
6. **Nada de credencial em log, trace, métrica ou erro.** Códigos fixos apenas. Foto nunca libera credencial e
   código visto em foto nunca é repetido.

## Pilar 2 — Silêncio determinístico e anti-chatter

1. **Silêncio em confirmação.** Turno só de cortesia/confirmação ("ok", "obrigado", emoji, afirmação sem pergunta)
   sem pergunta nossa pendente ⇒ silêncio decidido em código (`ack-silence.ts`), mesmo que o modelo escreva.
   Encaminhamento e alteração formal nunca são calados.
2. **Nota no ato da reserva.** Em `pre_stay`, nas 3 primeiras horas da reserva, mensagem sem nenhum `?` e sem mídia
   cuja decisão é só reconhecimento ⇒ silêncio (`validation/booking-note.ts`). Qualquer `?` é pergunta.
3. **Rajadas.** O disparo espera o respiro (`AIRBNB_BURST_QUIET_MS` 4 s no Airbnb; `TURN_BURST_QUIET_MS` 6 s na
   geração). Se o hóspede já mandou outra mensagem, a intermediária não gera resposta; a geração da mais nova
   responde AO CONJUNTO (mensagens seguidas formam um único turno). Mensagem nova antes da chamada ao modelo ⇒
   nenhuma chamada (custo zero); resposta já gerada e superada não é entregue.
4. **Encerramento sóbrio.** Despedida pura e aviso de saída concluída ("check out feito", "deixamos as chaves no
   cofre") ⇒ silêncio, sem tréplica nem roteiro turístico; checagem da acomodação respondida com satisfação ⇒ sem
   tréplica. Os bastidores continuam lendo o fato (baixa do checkout).
5. **Anti-eco.** Cumprimento puro até 30 min depois de mensagem nossa ⇒ silêncio; sem segundo cumprimento na mesma
   conversa recente (`stripOpeningGreeting`).

## Pilar 3 — Comercial, preços e calendário

1. **Repasse nunca é preço.** `payout_amount` da Channex é o repasse líquido ao anfitrião. Ele não é entregue ao
   modelo (nenhum fato do compositor o carrega) e todo valor financeiro da reserva fica fora do que a IA lê
   (`ota_reservation_restricted.financial`, trava pelo nome e pelo CONTEÚDO em `reservation-dynamic-facts.ts`).
   Diária citada só se vier da diária REAL do anfitrião (`diaria_media_real`); nunca estimada.
2. **Anti-colisão.** Proibido sugerir, incentivar ou mandar selecionar reserva, extensão ou diária em noite ocupada
   ou bloqueada (`ctx:calendario_ocupacao`, trava em código `text_calendar_collision`). Outra entrada no dia da
   saída ⇒ saída pontual no horário oficial, dito com franqueza.
3. **Condução comercial consultiva.** Em consulta, período reservável ⇒ resposta comercial direta; período que não
   cabe ⇒ primeiro as datas livres mais próximas neste imóvel, depois o portfólio (mesmo proprietário primeiro;
   mesma conta e cidade; capacidade para o grupo), sempre com o link oficial `airbnb.com/rooms/<id>`. Nunca negar
   alternativa sem ter consultado (`text_denies_portfolio`). Ficar além do checkout só incluindo a diária na
   reserva, e só com a noite seguinte livre.
4. **Nova consulta em estadia encerrada (`newInquiry`).** Conversa de estadia já encerrada (ou reserva cancelada)
   com datas novas ⇒ a estadia antiga sai do calendário e a consulta roda inteira (período, portfólio, convite a
   reservar liberado). Com reserva ATIVA nada muda.
5. **Links por canal.** Airbnb: nenhum link externo; só o link oficial de anúncio `airbnb.com/rooms/<id>`
   (`toAirbnbPlainText`, `formatForChannel`); lugares e distâncias só com nome e dados reais das ferramentas
   (Google). WhatsApp e Guia: links permitidos.

## Pilar 4 — Horários oficiais, madrugada e decisões da equipe

1. **Sem promessa autônoma de horário.** Entrada antecipada e saída tardia nunca são prometidas sem autorização
   formal no sistema. A IA trata o pedido com o horário oficial como padrão ("faremos o possível… a equipe entra
   em contato no próprio dia"), sem prometer e sem negar; com texto explícito no dossiê ou autorização formal, vale
   o dossiê.
2. **Madrugada.** Chegada entre 00:00 e 04:59 no fuso do imóvel pertence à noite da data de entrada ("nesta
   madrugada"), nunca "amanhã". Horários sempre os do imóvel (`properties.checkin_time`/`checkout_time`), nunca
   um horário fixo.
3. **Decisão humana com 1 clique.** Pedido formal que só a equipe pode conceder (chegada depois do limite da
   janela, outras condições, alteração formal) abre a decisão no painel (`guest_ai_human_decisions`, `openHumanDecision`)
   e avisa a equipe; a IA acolhe com base nos horários oficiais, sem prometer nem recusar o que está pendente.
   Decisão pendente não cala o resto da conversa.

## Pilar 5 — Bastidores operacionais (ações nos cartões)

1. **Desacoplados da conversa.** A IA conversa; os bastidores reconhecem entradas e saídas CONSUMADAS ("já
   chegamos e entramos", "já saí", "deixei as chaves") e avançam os cartões de check-in/check-out pelas rotinas
   oficiais (`ops/`, porta `apply`), sem travar nem atrasar o diálogo. Previsão é só previsão, nunca conclusão.
2. **Política determinística é a trava** (`ops/policy.ts`): check-in concluído só em `in_stay` (salvo entrada
   antecipada combinada por atendente humano); saída no dia da saída; toda leitura que não avança deixa o motivo
   auditado (`guest_ai_ops_actions`). Pausa humana não bloqueia os bastidores.

## Pilar 6 — Soberania da equipe humana

1. **Pausa imediata.** Fala humana recente na conversa ⇒ a IA fica em silêncio por 10 min desde a ÚLTIMA fala
   humana, renovados a cada nova fala (`PAUSE_MINUTES`, `HUMAN_PAUSE_WINDOW_MS`). Conversa assumida por um
   atendente (`assigned_to`) não é retomada pela IA.
2. **Barreira pré-envio** (`send-barrier.ts`): depois da geração e de novo colada na entrega, a IA só fala se nada
   mudou (sem mensagem nova do hóspede, de humano ou da IA; sem pausa vigente). Humano na conversa ⇒ a resposta é
   descartada sem mexer no status. Leitura incerta ⇒ não fala e encaminha.
3. Encaminhamento nunca rebaixa conversa já assumida; a fala humana recente prevalece sobre qualquer combinado da IA.

## Pilar 7 — Infraestrutura de envio (proxy da Channex)

1. **Proxy só para enviar mensagens.** `POST /channels/:id/action/api_proxy` é usado EXCLUSIVAMENTE com
   `request.endpoint = "messages"` (POST) em `airbnb-direct-sender.server.ts`, com o texto em `request.payload`,
   respeitando o remetente escolhido (`airbnb_sender_pref`). Leitura de reservas ou de qualquer outro endpoint da OTA
   pelo proxy é PROIBIDA (alerta oficial da Channex de 01/12/2026: risco de bloqueio da conta). O teste
   `src/lib/__tests__/channex-guest-identity-proxy.test.ts` varre o código e quebra o build se isso mudar.
2. **Entrega sem perda.** Até 3 tentativas no mesmo canal; prova de entrega = `data.id` devolvido. Resposta da IA não
   cai para outro remetente (modo estrito). Falha ou bloqueio ⇒ `reportDeliveryFailure`: encaminhamento forçado,
   `ai_alerts` e push à equipe e aos administradores. Nenhuma resposta bloqueada fica silenciosa.

---

## Divergências registradas (pedidas pelo titular em 01/12/2026, ainda NÃO são o comportamento do código)

Cada item abaixo precisa de decisão do titular antes de virar regra: ou o código passa a fazer, ou o item sai daqui.

1. **Decisão de 1 clique para entrada antecipada/saída tardia.** Pedido: abrir solicitação formal no painel.
   Código atual (decisão de 15/11/2026, "8ª rodada"): a IA trata esses dois pedidos sozinha, sem cartão de decisão;
   o cartão abre para os demais pedidos formais (Pilar 4.3).
2. **Madrugada antes do horário oficial exige diária de véspera.** Pedido: chegada de madrugada antes do início
   oficial obriga contratar a noite anterior. Código atual: não existe essa regra; o horário de referência é sempre
   o do imóvel (nunca um "15h" fixo).
3. **Sugerir extensão proativamente.** Pedido: sugerir extensão quando a noite seguinte estiver livre. Código atual:
   orienta incluir a diária só quando o hóspede pede para ficar além do checkout (Pilar 3.3).
4. **Orientar que o valor total aparece na tela do anúncio.** Pedido: a IA explica que o total com taxas é calculado
   no anúncio. Código atual: o repasse não chega ao modelo (Pilar 3.1), mas o roteiro não tem essa orientação.
5. **Fotos de vistoria encerram a conversa.** Pedido: foto de vistoria encerra sem insistência. Código atual: não há
   tratamento de foto de vistoria (registrado como etapa própria em `AGENTS.md`).

## Histórico de decisões deste contrato

- 01/12/2026 — criação, com os 7 pilares do titular conferidos contra o código e as divergências acima.
