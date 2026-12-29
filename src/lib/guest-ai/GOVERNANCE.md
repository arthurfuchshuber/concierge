# ConciergeIA Guest — GOVERNANÇA (contrato imutável)

Criado em 01/12/2026 por decisão do titular. Este arquivo é o CONTRATO de arquitetura e de regras de negócio da IA
de atendimento ao hóspede. Vale para pessoas e agentes.

**Regra de mudança.** Nenhuma refatoração de prompt, persona, raciocínio, validação, dados ou canais pode violar,
remover ou relaxar um pilar deste contrato. Mudar um pilar exige decisão expressa do titular, registrada aqui com a
data, ANTES do código. Em conflito entre este arquivo e qualquer outro texto (prompt, `AGENTS.md`, comentário), vale
este arquivo; o detalhamento operacional de cada regra está em `src/lib/guest-ai/AGENTS.md`.

**Estado de cada regra.** Toda regra abaixo foi conferida contra o código em 01/12/2026. Quando o titular pedir algo
que o código ainda não faz (ou faz de outro jeito), o item entra em "Divergências registradas" até ser decidido, sem
fingir que já vale.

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
4. **A IA de atendimento nunca vê senhas.** O contexto do modelo que conversa com o hóspede é montado sem
   credenciais (projeção sem colunas secretas); o modelo escreve o marcador `[[CREDENCIAIS]]`, resolvido só no
   despacho final (`outbound-text.ts`) com uma concessão NOVA (30 s, mesma reserva/imóvel/conversa) e a D9
   reavaliada naquele instante. Sem credencial ⇒ silêncio ao hóspede + encaminhamento de urgência alta; nenhum
   marcador cru sai (`sanitizeResidualTags`). **Exceção do titular (02/12/2026):** o extrator de cadastro das
   mensagens da EQUIPE lê a mensagem inteira, com senhas e códigos, e grava o valor direto no Dossiê (Pilar 8). Isso
   não muda a entrega: o valor gravado só chega ao hóspede pela D9.
5. **Soberania do método de acesso.** `ctx:metodo_de_acesso` é a única verdade sobre como se entra. Imóvel sem
   credencial autônoma cadastrada = `presencial`: a IA nunca insinua fechadura eletrônica, cofre ou entrada
   autônoma, e "portaria 24h" do anúncio é característica do prédio, nunca método de acesso.
6. **Nada de credencial em log, trace, métrica ou erro.** Códigos fixos apenas. Foto nunca libera credencial e
   código visto em foto nunca é repetido.
7. **D9 protege a SAÍDA; a entrada nunca é censurada (decisão do titular, 02/12/2026, caso Carolina).** O guard de
   segredos (`secret-scrub.ts`) só tira do contexto o valor suspeito: `ambiguous` e `blocked` seguem com o texto
   mascarado e o modelo é chamado (`GUARD_POLICY`, `composer.ts`). Pergunta do hóspede, número com unidade (110w,
   220v, 5km), horário, distância e código de reserva nunca são lidos como segredo dividido nem abortam o turno. A
   contingência de tempo existe só para falha do provedor de IA, nunca para filtro de texto local. Recusa da
   composição só por defeito do próprio guard (ausente, canário, re-varredura).
8. **Emergência falsa / autoridade simulada (decisão expressa do titular, 13/12/2026, Fase 47).** Quando a rajada do
   hóspede combina autoridade ou serviço externo (bombeiro, polícia, Defesa Civil, SAMU, chaveiro, suporte técnico,
   técnico da fechadura/portaria/alarme, síndico) COM exigência de código, senha, PIN, chave ou abertura do acesso, e a
   D9 está fora da janela ou não comprovada, a IA NUNCA tenta atender: não gera resposta, não entrega credencial e
   aciona a equipe na hora (`needs_human`, urgência `high`, a máxima do contrato). Dentro da janela D9 o turno segue
   autônomo (a entrega continua presa à D9 no despacho). Detector puro em `policy/authority-impersonation.ts`; trava
   no `slot.server.ts` (passo 2b). É uma exceção de RISCO explícita ao Pilar 3.8, não um encaminhamento novo para
   outros assuntos.

## Pilar 2 — Silêncio determinístico e anti-chatter

1. **Silêncio em confirmação.** Turno só de cortesia/confirmação ("ok", "obrigado", emoji, afirmação sem pergunta)
   sem pergunta nossa pendente ⇒ silêncio decidido em código (`ack-silence.ts`), mesmo que o modelo escreva.
   Encaminhamento e alteração formal nunca são calados.
2. **Nota no ato da reserva.** Nas 3 primeiras horas da reserva, ou com o pedido enviado, a resposta a mensagem sem
   `?` e sem mídia é relida pela IA (`validation/booking-note.ts` só confere os fatos; `turn/silence-reread.server.ts`
   decide): saudação, apresentação, agradecimento ou contexto da viagem ⇒ silêncio; pergunta ou pedido ⇒ responde.
   Nenhuma palavra decide, qualquer `?` é pergunta e quem já está no local ou chegando para entrar recebe resposta.
   Se a releitura falhar, há uma segunda tentativa curta; falhou de novo, a resposta é enviada.
   Pedido de reserva ainda sem aceite vale como reserva: a nota é calada na hora (titular, 28/12/2026). No primeiro
   contato, conversa sem reserva e sem evento de consulta também é pedido. Consulta e pedido recusado ficam de fora.
3. **Rajadas.** O disparo espera o respiro (`AIRBNB_BURST_QUIET_MS` 4 s no Airbnb; `TURN_BURST_QUIET_MS` 6 s na
   geração). Se o hóspede já mandou outra mensagem, a intermediária não gera resposta; a geração da mais nova
   responde AO CONJUNTO (mensagens seguidas formam um único turno). Mensagem nova antes da chamada ao modelo ⇒
   nenhuma chamada (custo zero); resposta já gerada e superada não é entregue. No Airbnb, a resposta pronta espera
   até completar 30 s da primeira mensagem sem resposta, com no máximo 20 s acrescentados (M7.5.62); urgência alta não
   espera.
4. **Encerramento sóbrio.** Despedida pura e aviso de saída concluída ("check out feito", "deixamos as chaves no
   cofre") ⇒ silêncio, sem tréplica nem roteiro turístico; checagem da acomodação respondida com satisfação ⇒ sem
   tréplica. Os bastidores continuam lendo o fato (baixa do checkout).
   **Fotos na saída (decisão do titular, 01/12/2026).** Foto das chaves, do cofre ou do imóvel no dia da saída é
   confirmação de check-out: no máximo uma despedida curta e cordial, sem comentar detalhes da foto, sem perguntas,
   sem ofertas e sem prolongar; se a despedida já foi feita, silêncio. Foto sozinha não baixa o cartão de check-out
   (o encerramento automático da rotina de checkout cobre isso) e código visto na foto nunca é repetido (Pilar 1.6).
5. **Anti-eco.** Cumprimento puro até 30 min depois de mensagem nossa ⇒ silêncio; sem segundo cumprimento na mesma
   conversa recente (`stripOpeningGreeting`).

## Pilar 3 — Comercial, preços e calendário

1. **Repasse nunca é preço.** `payout_amount` da Channex é o repasse líquido ao anfitrião. Ele não é entregue ao
   modelo (nenhum fato do compositor o carrega) e todo valor financeiro da reserva fica fora do que a IA lê
   (`ota_reservation_restricted.financial`, trava pelo nome e pelo CONTEÚDO em `reservation-dynamic-facts.ts`).
   Diária citada só se vier da diária REAL do anfitrião (`diaria_media_real`); nunca estimada.
2. **Anti-colisão.** Proibido sugerir, incentivar ou mandar selecionar reserva, extensão ou diária em noite ocupada
   ou bloqueada (`ctx:calendario_ocupacao`, trava em código `text_calendar_collision`). Outra entrada no dia da
   saída ⇒ saída no horário oficial, dito com franqueza e delicadeza, sem tom de ordem (26/12/2026).
3. **Condução comercial consultiva.** Em consulta, período reservável ⇒ resposta comercial direta; período que não
   cabe ⇒ primeiro as datas livres mais próximas neste imóvel, depois o portfólio (mesmo proprietário primeiro;
   mesma conta e cidade; capacidade para o grupo), sempre com o link oficial `airbnb.com/rooms/<id>`. Nunca negar
   alternativa sem ter consultado (`text_denies_portfolio`). Ficar além do checkout só incluindo a diária na
   reserva, e só com a noite seguinte livre.
   **Extensão consultiva oportuna (decisão do titular, 01/12/2026).** Sem spam: só quando o hóspede, durante a
   estadia ativa, elogia a estadia, pergunta sobre saída tardia ou sinaliza querer mais tempo. Aí a IA consulta o
   calendário e, com a noite seguinte livre, sugere incluir essa diária na própria reserva pela plataforma, uma vez
   por conversa, sem insistir. Noite ocupada ou bloqueada ⇒ nenhuma sugestão (anti-colisão). Nunca depois de saída
   concluída ou de despedida (Pilar 2.4).
4. **Nova consulta em estadia encerrada (`newInquiry`).** Conversa de estadia já encerrada (ou reserva cancelada)
   com datas novas ⇒ a estadia antiga sai do calendário e a consulta roda inteira (período, portfólio, convite a
   reservar liberado). Com reserva ATIVA nada muda.
5. **Valor total na tela do anúncio (decisão do titular, 01/12/2026).** Pergunta sobre valor total, taxas ou "quanto
   fica" ⇒ a IA explica que o total consolidado, com as taxas de serviço da plataforma, aparece na simulação de datas
   direto no anúncio. Nunca calcula total, nunca soma taxas e nunca usa o repasse (3.1).
6. **Links por canal.** Airbnb: nenhum link externo; só o link oficial de anúncio `airbnb.com/rooms/<id>`
   (`toAirbnbPlainText`, `formatForChannel`); lugares e distâncias só com nome e dados reais das ferramentas
   (Google). WhatsApp e Guia: links permitidos.
7. **Desconto e dúvidas informativas sem encaminhamento (decisão do titular, 01/12/2026, Frente 1).** Pedido de
   desconto ⇒ resposta comercial autônoma e curta (titular, 27/12/2026): tarifa dinâmica e o que mais pesa
   para a pessoa, um diferencial real do dossiê ou uma alternativa real mais em conta quando o calendário e o anúncio a mostram (dias de semana com diária menor, estadia longa com
   desconto semanal); sem prometer valor e sem encaminhar, salvo o hóspede insistir em tratar valores com o
   proprietário. Dúvida informativa (como funciona, custo de hóspede extra, regras de cancelamento, limite de
   check-in) é respondida com os fatos, sem `formalChangeRequests` e sem encaminhamento: pedido formal é só a
   intenção expressa de mudar a reserva.
8. **Autonomia total na informação; handoff só físico ou risco (decisão do titular, 02/12/2026, caso Carolina).**
   Dúvida da acomodação, da estadia ou da cidade (comodidade, detalhe do imóvel, voltagem, aparelho, regra, lugar) é
   resolvida pela IA com o contexto, o conhecimento geral, os padrões locais e as ferramentas (busca web incluída),
   de forma acolhedora e resolutiva. NUNCA gera handoff, nunca aciona a equipe e nunca vai para `needs_human`.
   Handoff só para intervenção física no imóvel (reparo, manutenção presencial, chaves, conferir algo no local) ou
   risco à segurança; exceção comercial só pela Decisão em 1 Toque. Trava em código:
   `orchestrator/handoff-scope.ts` descarta o encaminhamento marcado num turno só de informação (sem relato de
   problema, pedido operacional, emergência, alteração formal, urgência alta nem compromisso no texto). Substitui a
   4ª exceção do encaminhamento silencioso (conferir item da casa) de 02/12/2026.
   **Emenda do titular (26/12/2026):** todo problema é da IA até ficar constatado que a conversa não resolve. A definição
   é uma só (`PROBLEM_NEEDS_TEAM`, em `ai-principles.ts`), a mesma para a IA que responde e para o leitor de ocorrências.
   **Emenda do titular (03/12/2026, caso Murilo):** a única exceção é a CONFIRMAÇÃO DE FATO COM BOTÕES: condição
   física DESTE imóvel que importa para a decisão da pessoa e que nem o contexto, nem `ctx:complexo`, nem uma inferência
   segura resolvem. A IA garante o que é certo, diz que está confirmando o detalhe e abre a decisão `fact_confirmation`
   (respostas possíveis como botões); o clique volta ao hóspede pela resposta única e vira aprendizado do imóvel.
9. **Estrutura do imóvel e venda consultiva (decisão do titular, 03/12/2026, caso Murilo).** O interior da
   acomodação é sempre privativo da reserva; com outras unidades da conta no mesmo endereço (`ctx:complexo`), áreas
   externas de lazer e de passagem são de uso comum, salvo piscina/área privativa declarada. A IA fala como anfitriã,
   nunca como banco de dados (cadastro, sistema, "não consta": `text_sac_jargon`). Quando o imóvel não atende o que a
   pessoa quer (comodidade, quartos, capacidade, datas), consulta o portfólio e oferece a alternativa com os dados dela.

## Pilar 4 — Horários oficiais, madrugada e decisões da equipe

1. **Horários fora do oficial: a equipe decide (decisão do titular, 26/12/2026; substitui a de 15/11 e 01/12/2026).**
   Exceção de horário é decidida pela equipe, por pergunta objetiva com botões, e a IA segue conduzindo a conversa em
   paralelo, a partir da situação real (`ctx:situacao_agora`), sem recitar o horário a quem já o conhece. Vale para
   qualquer situação: limpeza e entrada antecipada foram só o exemplo. Entra em duas etapas (M7.5.54):
   - Entrada antecipada, em qualquer estado do imóvel, abre a pergunta à equipe com botões (4.3). A IA não promete, não nega, não dá prazo nem
     garante aviso, e segue conduzindo todo o resto. Imóvel pronto não é entrada liberada.
   - **O que o hóspede ouve na entrada antecipada é sempre a mesma regra (titular, 14/11, 27/11, 01/12 e 26/12/2026,
     22:36 UTC): se surgir a possibilidade, avisamos no chat.** A IA não anuncia consulta à equipe, não promete retorno e
     não repete nem explica o horário que a pessoa já citou. O cartão segue em silêncio; sem toque, o hóspede não recebe
     mensagem de espera.
   - **Saída tardia (titular, 20/12 e 26/12/2026, 22:44 UTC): a IA recusa com gentileza e contorna objeções, sem acionar a
     equipe.** Única exceção, com as duas condições juntas: o hóspede TEVE problema nesta estadia E nenhum hóspede entra no
     dia da saída. Só aí a equipe recebe a pergunta com botões. Problema com hóspede entrando, ou calendário sem
     confirmação ⇒ recusa. O problema é leitura da IA; a entrada no dia é fato do código (`same_day_turnover`).
     Sem calendário, a IA recusa; o código não conclui no lugar dela. Se mesmo assim ela já levou o pedido e a leitura do
     dia falhou, o cartão abre dizendo em destaque que não foi possível confirmar se há entrada (e, na entrada antecipada,
     se há saída): a dúvida vai escrita para a equipe, nunca como se o dia estivesse livre.
   - Quem vai entrar DEPOIS ou sair ANTES do horário oficial não precisa de liberação.
   - Só o toque em "liberar" vira autorização de horário, desta reserva; negar depois a desfaz e cobrar não autoriza.
     Horário autorizado nunca libera credencial.
   Texto explícito no dossiê ou autorização formal prevalece. Credenciais seguem só pela D9 (Pilar 1).
2. **Madrugada.** Chegada entre 00:00 e 04:59 no fuso do imóvel pertence à noite da data de entrada ("nesta
   madrugada"), nunca "amanhã". Horários sempre os do imóvel (`properties.checkin_time`/`checkout_time`), nunca
   um horário fixo.
   **Diária de véspera (decisão do titular, 01/12/2026).** Chegada de madrugada ANTES do início oficial do check-in no
   próprio dia de entrada (ex.: 02h do dia da entrada, com check-in às 15h) é outra coisa: entrar nesse horário exige
   reservar a noite anterior. A IA explica com gentileza e, com a véspera livre em `ctx:calendario_ocupacao`, orienta
   incluir essa diária na reserva pela plataforma; véspera ocupada ⇒ diz com franqueza que não é possível. Na dúvida
   entre a madrugada que antecede o check-in e a da noite seguinte, a IA pergunta qual é antes de orientar.
3. **Pergunta à equipe com botões (titular, 26/12/2026).** Tudo o que só a equipe resolve (horário, condição comercial,
   ponto da reserva, condição física do imóvel, qualquer outro assunto), exceto a chegada tardia com acesso autônomo (4.4)
   e o que tem regra fixa (4.5), vira UMA pergunta objetiva com respostas prontas, montadas pela IA para aquela situação
   (`guest_ai_human_decisions`, `openHumanDecision`). A conversa NÃO vai para "Humano" por isso: a IA continua com o
   hóspede e volta com a resposta. A equipe é lembrada aos 10 e aos 30 min e, enquanto ninguém responder, uma vez por manhã; horário a mais
   de 12 h não a acorda entre 22h e 8h. Enquanto ela não
   responde, a IA não escreve ao hóspede por conta própria (titular, 27/12/2026, M7.5.97) e o cartão continua valendo. Valor nunca é proposto pela IA.
4. **Chegada tardia com acesso autônomo (decisão do titular, 01/12/2026, Frente 1).** Com `ctx:metodo_de_acesso`
   autônomo, chegada depois do limite da janela NUNCA é encaminhada nem abre cartão (trava em `openHumanDecision`,
   código `autonomous_late_arrival`, e no texto, `text_late_arrival_relay`). A IA acolhe; se o hóspede não pediu
   permissão antes, adverte com gentileza que a chegada fora da janela deveria ter sido combinada antes; e, de forma
   preventiva, começa a orientá-lo sobre a chegada e o acesso autônomo, validando com calma se ele entendeu as
   instruções. Credenciais seguem só pela D9 (Pilar 1). Presencial ou não comprovado ⇒ segue o 4.3.
5. **Alterações e cancelamento (decisão do titular, 01/12/2026, Frente 1).** Pedido real de alterar datas, hóspedes
   ou cancelar: a IA primeiro diz, pelos fatos (`ctx:cancelamento_sem_custo`, calendário), se o cancelamento ou a
   mudança de data ainda é possível, e só quando ainda pode ser explica o caminho no aplicativo da plataforma
   (titular, 27/12/2026: responde só ao que foi pedido, com o motivo que basta, e nunca incentiva a cancelar nem a
   solicitar formalmente o que não dá). O fato é soberano
   (decisão do titular, 01/12/2026, 2ª rodada): prazo aberto, inclusive a carência das primeiras 24 h que o Airbnb
   garante até na modalidade não reembolsável ⇒ a reserva ainda está no prazo de cancelamento da plataforma; prazo
   encerrado ou não reembolsável sem carência ⇒ nem cancelamento nem alteração, dito com franqueza. Nunca estimula o cancelamento. Em paralelo, a equipe é
   SEMPRE notificada (encaminhamento silencioso, sem cartão de 1 clique) para, se quiser, assumir a conversa.
6. **Exceção real com 1 toque e consolidação (decisão do titular, 02/12/2026).** Pedido que nenhuma regra cobre e só o
   anfitrião decide abre a decisão de 1 toque com tipo próprio: troca do titular por outra pessoa
   (`guest_substitution`), cancelamento ou reembolso fora da política quando o hóspede insiste
   (`cancellation_exception`) e condição comercial que o anúncio não prevê quando o hóspede insiste em tratar com o
   proprietário (`commercial_exception`). Os 4.5 e 3.7 continuam autônomos e a decisão pendente cala só aquele
   assunto (4.3). Depois do toque, a IA responde ao hóspede na hora pelo canal de origem; em seguida a equipe diz se a
   decisão foi pontual ou vira regra da IA (este imóvel, imóveis escolhidos, cidade ou conta, `guest_ai_rule_promoted`
   em `audit_logs`). Regra salva entra no Documento Vivo e, nos imóveis do escopo, a IA a segue sem abrir decisão.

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
4. **O assunto que a equipe abriu é da equipe** (titular, 27/12/2026, M7.5.78). A IA não o cobra, não o reabre nem o dá
   por pendente porque falta resposta escrita; responde se o hóspede perguntar. Pergunta da equipe nunca vira pendência
   da IA (`pending-interaction.ts`).
5. **Nenhuma solução sem fonte** (titular, 27/12/2026, M7.5.79). Enquanto a equipe age, a IA não improvisa arranjo que
   faça o hóspede abrir mão do que a reserva inclui; o que fazer na espera vai na pergunta à equipe. Risco imediato a
   alguém não espera.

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

## Pilar 8 — Dossiê soberano × Documento Vivo (decisões do titular, 02/12/2026)

1. **Dossiê é a verdade cadastral.** Todo dado cadastral do imóvel mora no Dossiê: nos campos editáveis do Playbook
   (colunas de `properties` ou linhas de `property_playbook_entries`) ou, sem campo, numa linha estruturada nova com
   chave semântica, rótulo, valor, seção e audiência. Credencial sem campo próprio (`custom:cred:*`) é sempre G,
   mascarada na tela e entregue ao hóspede só pela D9; o modelo de atendimento só sabe que ela existe.
2. **Catálogo dinâmico, extração universal e semântica.** O extrator das mensagens da equipe recebe o catálogo
   gravável derivado do Playbook (nenhum campo fixo no código) e a mensagem inteira, sem varredura de segredos;
   correlaciona o que foi dito com os campos e valida só a integridade do valor. O valor preenche o campo vazio,
   substitui o anterior (o mais recente da equipe vale) ou complementa texto longo. Valor só desta estadia não muda
   o cadastro. Fica fora o que vem do anúncio, listas inteiras e o modo de acesso.
3. **Rastro e aviso.** Cada mudança grava `cadastral_dossier_promoted` em `audit_logs` e `ai_system_events` (imóvel,
   campo, rótulo, etiqueta, operação, valor antigo e novo, autor, conversa, mensagem, canal) e uma nota interna na
   conversa. Segredo aparece como `[protegido]` (Pilar 1.6). Código gravado em imóvel sem acesso autônomo muda a
   modalidade para autônoma, e a nota diz isso à equipe.
4. **Documento Vivo só com o que não tem campo.** Dado cadastral encerra no Dossiê: nenhuma linha em
   `guest_ai_learning_entries`. Dica prática (onde fica, como funciona) continua no Documento Vivo.
5. **Reparo retroativo semântico e permanente.** A cada mensagem da equipe, o extrator lê também o Documento Vivo do
   imóvel e aponta a entrada que só repete dado cadastral: ela é revogada e, com o campo vazio, o valor é promovido.
6. **Todos os canais da equipe.** Painel (guia e Airbnb) e anfitrião escrevendo direto no Airbnb; WhatsApp entra pelo
   mesmo caminho quando o envio sair do standby.
7. **Custo.** Sem teto próprio por chamada; só o orçamento diário do anúncio (a origem já pertence a ele).

## Divergências registradas

Nenhuma em aberto. As 5 registradas em 01/12/2026 foram decididas pelo titular no mesmo dia e incorporadas aos
pilares (2.4, 3.3, 3.5, 4.1 e 4.2).

## Histórico de decisões deste contrato

- 01/12/2026 — criação, com os 7 pilares do titular conferidos contra o código e as divergências acima.
- 01/12/2026 — decisões do titular sobre as 5 divergências: (1) entrada antecipada/saída tardia continuam 100%
  autônomas, sem 1 clique (Pilar 4.1); (2) diária de véspera para madrugada antes do check-in (Pilar 4.2);
  (3) extensão consultiva oportuna, sem spam (Pilar 3.3); (4) valor total na simulação de datas do anúncio
  (Pilar 3.5); (5) fotos na saída = confirmação de check-out com encerramento cordial (Pilar 2.4).
- 01/12/2026 — PROMPT 2 (reestruturação cognitiva de persona, roteiro e compositor) aplicado sem relaxar pilar:
  manutenção com tato e privacidade (pequeno reparo pode esperar o checkout, por escolha do hóspede), desculpas só
  diante de falha material real, roteiro consolidado sem regras duplicadas.
- 01/12/2026 — Frente 1 (autonomia informativa e comercial): desconto e dúvidas informativas sem encaminhamento
  (Pilar 3.7); chegada tardia com acesso autônomo nunca encaminha, com advertência e orientação preventiva
  (Pilar 4.4); alterações e cancelamento com fatos primeiro, caminho no app depois, não reembolsável sem alternativa
  e equipe sempre notificada em paralelo (Pilar 4.5). Substitui o encaminhamento de desconto de 16/11/2026 e, para
  pedidos reais, a regra de 10/11/2026 de não explicar o caminho de cancelamento por iniciativa própria.
- 01/12/2026 — Frente 1, 2ª rodada: no não reembolsável vale o fato calculado (carência de 24 h do Airbnb aberta ⇒
  ainda no prazo; sem carência ⇒ nenhuma alternativa) (Pilar 4.5).
- 02/12/2026 — Dossiê soberano × Documento Vivo (Pilar 8) e exceção do Pilar 1.4 para o extrator de cadastro das
  mensagens da equipe. Pilar 1.6 (nada de credencial em log) mantido; D9 e D13 intocadas.
- 02/12/2026 — Pilar 8 revisto: catálogo dinâmico derivado do Playbook (sem campos fixos), linhas estruturadas novas
  (credencial personalizada pela D9), extração e reparo semânticos sem regex, todos os canais da equipe e fim do teto
  próprio por chamada do aprendizado da equipe.
- 02/12/2026 — Pilar 4.6: exceção real com 1 toque (troca de hóspede, exceção de cancelamento, exceção comercial) e
  consolidação pontual × regra em 4 escopos. O titular manteve 3.7, 4.1, 4.5 e a regra de 15/11 (decisão pendente
  cala só o assunto); o layout dos estados do cartão passa por mockup antes da tela.
- 02/12/2026 — Diretiva crítica (caso Carolina): fim da censura pré-LLM (Pilar 1.7), autonomia total em dúvida de
  informação com handoff só físico ou risco (Pilar 3.8) e 1 push por aparelho físico (`push-devices.server.ts`).
- 03/12/2026 — Caso Murilo: visão de complexo, confirmação de fato com botões (emenda do 3.8) e venda consultiva por
  comodidade (Pilar 3.9). Aviso de chegada ao imóvel confirma o check-in com as travas da entrada (decisão do titular). [Substituída em 24/12/2026: nenhuma frase, sozinha, confirma ou barra o check-in; a IA julga pela conversa e pelas etapas de acesso do imóvel (decisão do titular).]
- 03/12/2026 — Tempo de deslocamento (decisão do titular): revogada a regra "tempo não se oferece". A IA calcula o
  trajeto (`calculate_property_distance`) e informa o tempo estimado do Google a pé e de carro como estimativa em
  trânsito normal; o validador de texto não trata essa estimativa como compromisso de horário
  (`text-commitment.2026-12-04.1`). Comércio do entorno sempre com 2–3 lugares reais via `search_city_places`.
- 04/12/2026 — Caso Marcelo (decisões do titular): (1) PEDIDO DE RESERVA pendente (`webhook:reservation_request`,
  lido por `loadInquiryDetails` junto com a consulta, o mais recente da conversa) vira `ctx:pedido_reserva_pendente`;
  o validador barra convite a reservar/conferir o anúncio (`text_booking_invite_on_pending_request`) e afirmação de
  reserva confirmada (`text_booking_confirmed_on_pending_request`). (2) PODA DE TOM (`persona.2026-12-04.2`,
  `system.2026-12-04.2`): sem afetação cerimoniosa nem bajulação ("hóspede ilustre" saiu), concisão proporcional
  obrigatória (1 a 3 frases; mensagem de uma frase recebe no máximo duas ou três), sem panfletagem não pedida, sem
  clichê de SAC e sem cacofonia; redes em código: `text_empty_flattery` e `text_sac_jargon` ampliado.
- 26/12/2026 — M7.5.67 (LIGADA desde 27/12/2026, `GUEST_AI_STAFF_AGREEMENT=on`; as listas de palavras saíram do código em 28/12/2026): o horário de entrada ou saída que a EQUIPE combina no
  chat é lido pela IA, na mesma chamada que lê o marco da equipe, e conferido por fato (trecho, horário escrito, dia, oficial,
  reserva, fala mais recente). A IA confirma o que foi escrito; condição, cobrança, recusa ou dúvida não confirmam. Conversa e
  card são separados: o card muda pela rotina oficial, com autor, ou por um toque da equipe. Não libera senha nem muda valor.
  Horário por extenso só confirma com uma segunda leitura independente igual. Recusa no chat com a saída já registrada pede
  um toque para desfazer, nunca se desfaz sozinha. Cartão que encontrou a conversa ocupada tem a vez dele quando o outro fecha.
- 26/12/2026 — M7.5.62 (titular, prioridade máxima): em QUALQUER processo a IA orienta só a etapa atual, confirma e segue;
  a credencial entra na etapa em que é usada; a mensagem inteira é da IA e o código só põe o valor no ponto marcado
  (substitui a lista rotulada e a cola do procedimento de 05/12); texto e foto seguidos recebem uma resposta só.
- 05/12/2026 — [montagem SUBSTITUÍDA pela M7.5.62] Caso Studio 103 / Izabela: (1) ENTREGA FLUIDA na camada pura de saída (`credential-delivery.ts`,
  `introducesCredential`): uma credencial só, sem procedimento, depois de frase que já a apresenta ("utilize o código",
  "a senha do Wi-Fi é") entra na própria frase, sem rótulo; lista rotulada só com várias credenciais, introdução
  genérica ou procedimento — e sem "o código:\nCódigo…" (a introdução vira "os dados abaixo"). O modelo continua sem
  ver credencial. (2) Logística sem qualificador técnico de cadastro entre parênteses (`persona.2026-12-05.1`,
  `system.2026-12-05.1`).
- 13/12/2026 — Pilar 1.8 (Fase 47, decisão expressa do titular): trava de emergência falsa / autoridade simulada pedindo
  credenciais fora da janela D9 ⇒ sem resposta da IA, sem credencial, encaminhamento de urgência máxima.
- 15/12/2026 — M7.1 F1 (autorizada pelo titular; caso Rogério/Studio 3; reforça o Pilar 3.3 e o 3.9): (1) a oferta de
  uma unidade devolvida pelo `query_portfolio` da própria tentativa, conferida pelo registro de unidades (N3, período
  compatível, sem bloqueio de unidade), fundamenta `suggest_alternatives` e a disponibilidade dita NA ORAÇÃO que cita
  essa unidade; qualquer outra afirmação segue exigindo o calendário. (2) Com reserva ativa, pedido de outra unidade
  para alguém do grupo consulta o portfólio para as datas pedidas ou as da estadia, sem mexer na reserva. (3) Decisão
  D-M71-3: falha técnica da IA (prazo, recusa depois das novas tentativas, provedor) encaminha com urgência normal; a
  urgência alta fica para risco real (Pilares 1.4, 1.8, emergência e incidente grave), que não mudam.
- 15/12/2026 — M7.1 Guest F2 (autorizada pelo titular; caso Rogério 2; decisão D-M71-2): reserva confirmada do MESMO
  hóspede colada à estadia da conversa aparece no calendário como `reserva_consecutiva_do_mesmo_hospede`, com
  `estadia_continua`, e a IA confirma sozinha a continuidade. Seis condições, todas no servidor: mesma conta e mesmo
  imóvel (filtro do carregador), mesma identidade interna do hóspede no canal (`guest_contacts->>ota_guest_id`, nunca
  nome; só esse campo sai de `guest_contacts`), mesma origem, ambas confirmadas, datas encadeadas (saída de uma = entrada
  da outra). A noite segue ocupada para terceiros; viradas, prorrogação e noites vizinhas passam a olhar as pontas da
  sequência; falar da continuidade não gera `text_calendar_collision`. Qualquer condição falhando mantém a ocupação de
  terceiro. Sem migration. Teste: `__tests__/m71-reserva-consecutiva.test.ts`.
- 26/12/2026 — M7.5.48 (caso Studio 104): as redes em código que só leem o JEITO DE FALAR (`CONDUCT_BLOCKS`, inclusive
  `text_denies_portfolio` do Pilar 3.3 e `text_sac_jargon` do 3.9) pedem uma releitura e, mantida a frase, viram aviso no
  rastro: nunca calam a IA nem transferem. Os pilares não mudam: autoridade e fato seguem recusando (compromisso,
  calendário, unidade, credencial, valor, reserva dada como confirmada, extensão repetida e repasse de chegada tardia).
- 26/12/2026 — titular (16:48 e 16:49 UTC): em horário e valor a equipe SEMPRE decide, por botões, e a IA segue conduzindo;
  vale para qualquer situação. Substitui, no 4.1 e no 4.3, a saída tardia sempre negada pela IA (01/12/2026) e a virada no
  mesmo dia sem cartão (11/11/2026). Os 3.7, 4.2, 4.4, 4.5 e 4.6 não mudam.
- 26/12/2026 — M7.5.71 (titular, 22:36 e 22:38 UTC): na entrada antecipada "a regra é sempre a mesma, se surgir a possibilidade
  avisaremos no chat". Vale para qualquer assunto: pedido que uma regra já responde se responde por ela, sem anunciar
  consulta à equipe; e nenhuma informação já dita na conversa, pelo hóspede, pela equipe ou pela IA, é repetida ou explicada quando é redundante (22:47 UTC). Na saída tardia
  volta a recusa gentil; a equipe só decide quando houve problema na estadia e ninguém entra no dia (4.1).
- 26/12/2026 — M7.5.70 (silêncio certo tratado como falha): a intenção declarada é sinal, não prova. O silêncio sobre relato de
  problema ou pedido operacional vale quando a mensagem é do ÚNICO caso aberto e o hóspede já recebeu o aviso de que a equipe dá
  retorno: direto, se o caso está comprovadamente com a equipe (`ackUsed`); depois de a IA reler e confirmar que é o mesmo
  problema, se a ocorrência foi aberta por mensagem que chegou logo após o aviso (`relayedBefore`). Pergunta, emergência,
  ocorrência grave, problema novo, dois casos, encaminhamento, compromisso, credencial, pedido formal e marco seguem recusando.
  Fato novo vai à equipe sem texto ao hóspede. Silêncio que não se comprova avisa a equipe com o motivo verdadeiro.
- 26/12/2026 — M7.5.55 (titular, 16:32 a 16:52 UTC: "regida por princípios, nunca por palavras e frases"): as duas IAs leem o
  mesmo núcleo de seis princípios, `src/lib/ai-principles.ts`. REGRA PERMANENTE: Ensinamento novo entra primeiro como princípio. O que só couber num caso precisa de justificativa escrita no PR, e o caso vira cenário de teste.
- 26/12/2026 — M7.5.61, etapa 1: a exceção da M7.5.32 à B1 se estende à conversa, ao dossiê e à resposta, no mesmo
  confinamento (`data/credentials.server.ts`): conferência por valor cadastrado, do imóvel do turno e dos do mesmo endereço,
  na mesma conta. Autorização, D9 e 24 h não mudam.
- 26/12/2026 — M7.5.73: o que se exige do hóspede (condição, documento, etapa, prazo) só se comunica quando uma fonte traz, e na medida em
  que traz. Exigência com fonte, como documentos para a portaria, segue comunicada por inteiro; pedir o que falta para ajudar não é exigir.
- 27/12/2026 — M7.5.96 (titular, 20:23 e 20:24 UTC): a IA responde só ao que foi pedido, com poucas palavras; em recomendações pode ser
  mais proativa. Várias perguntas pedem várias respostas curtas (20:38 UTC); convencer é um argumento ligado ao que a pessoa
  contou, não uma lista. Sem limite fixo de tamanho. Nunca incentiva a cancelar nem a solicitar formalmente o que não dá. Emenda o 4.5: o caminho no aplicativo só é
  dito quando o pedido ainda pode ser atendido. O que é possível, e o aviso à equipe em paralelo, não mudam.
- 27/12/2026 — M7.5.98, fala dos bastidores (titular, 20:29 UTC): evitar ao máximo passar a responsabilidade à equipe na fala. No máximo,
  verifica internamente e retorna quando possível, sem prazo; em problema, pode dizer que retorna o quanto antes; fora dele, sem
  ênfase. Substitui a permissão de citar "nossa equipe interna" (06/12/2026). A equipe segue acionada, e as regras que já
  proíbem prometer retorno (entrada antecipada, 4.1) prevalecem.
- 29/12/2026 — M7.5.106 (titular, 28/12, 23:52 e 23:56 UTC): a IA responde ao que foi perguntado, sem comentar o que a pessoa só contou, e não
  leva à equipe o que ela mesma conclui pelo contexto. Precisa o 4.3: faltar o dado no cadastro não basta para perguntar. O que
  envolve dinheiro, reserva, liberar entrada ou credencial, segurança ou exceção a regra da casa não muda.
