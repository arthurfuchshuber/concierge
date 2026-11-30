# Memória do hóspede — ativação operacional

**Nada aqui é aplicado automaticamente.** A estrutura está em
`supabase/migrations/20261130210000_guest_ai_guest_memory.sql` e não agenda, não ativa e não executa nenhum
processamento. Os arquivos desta pasta ficam fora de `supabase/migrations/` de propósito. Cada passo abaixo exige
autorização específica do titular.

## O que a funcionalidade faz

Depois do check-out confirmado, um processo de fundo resume a conversa da estadia e atualiza o perfil do titular:
notas de hospitalidade (lidas pela IA de atendimento na próxima estadia) e avaliação interna (só equipe; nunca vai
para a IA de atendimento).

Regras do titular que o código e o banco cumprem:

- **Só com a IA ligada.** A estadia precisa estar dentro de um período em que a IA do imóvel esteve ligada, e a IA
  precisa estar ligada no momento do processamento. Só entram no resumo as mensagens desses períodos.
- **Sem retroativo.** A elegibilidade parte da ativação da IA do imóvel. O banco só conhece a data da ÚLTIMA
  alternância de cada anúncio; daí para a frente o histórico é mantido por gatilho. Anúncio ligado sem data de
  alternância registrada começa a contar no momento em que a migration é aplicada: nada antes disso é presumido.
- **Só reservas da Channex** (`source = 'channex'`). Bloqueio manual e reserva histórica de outra origem ficam fora.
- **Nenhum limite financeiro próprio.** O custo de cada chamada vai só para o livro financeiro
  (`ai_cost_ledger`, origem `guest_memory.stay_summary`), sob o orçamento existente da IA de atendimento (por
  anúncio e por conta). Orçamento do dia esgotado ⇒ a estadia é adiada, sem consumir tentativa.
- **Uma chamada por ciclo, nenhuma estadia descartada.** Chamada que saiu e não gerou resumo conta tentativa e a
  estadia volta na próxima hora; a partir da 3ª tentativa, uma vez por dia, sem esgotamento.

Variável: `GUEST_MEMORY_WORKER=on` (exatamente). Qualquer outro valor, ou ausência, mantém o processo desligado. Não
existe variável de valor em dólar.

## Ordem de ativação

1. **Pré-requisito:** as migrations do catálogo de preços e do livro financeiro já aplicadas (Etapa Financeira 1).
2. **Se a proposta v1 tiver sido aplicada** (existe a tabela `guest_ai_stay_memory_activation`), aplicar antes
   `00-remover-proposta-v1.sql`. Ele só remove se todas as tabelas estiverem vazias. A migration recusa rodar por
   cima da v1 e indica este arquivo.
3. **Aplicar a migration** `20261130210000_guest_ai_guest_memory.sql`. Ela roda em uma transação e se desfaz inteira
   se a conferência final de privilégios falhar. Conferir depois:
   `select count(*) from public.guest_ai_listing_ai_periods;` (um período aberto por anúncio com a IA ligada).
4. **Publicar o código** desta versão. O destino do agendamento (`project--c6a061b9-…lovable.app`) serve a versão
   publicada: a rota `/api/public/cron/guest-memory` só passa a usar as funções novas depois da publicação.
5. **Secret** `GUEST_MEMORY_WORKER=on`.
6. **Agendamento:** `01-schedule-guest-memory-cron.sql` (a cada hora, minuto 41, até 10 estadias por ciclo, espera de
   150 s). Antes, conferir os agendamentos existentes: `select jobname, schedule from cron.job order by 1;`.

Aprendizado pós-estadia: depois de gravar o resumo, o processo aciona o extrator de aprendizado, que só roda com
`GUEST_AI_LEARNING_EXTRACTOR=on` e segue as regras do módulo de aprendizado (`src/lib/guest-ai-learning/`). O custo
dele é registrado em origem própria e não se mistura com o da memória.

## Acompanhamento

- Resposta de cada ciclo (em `net._http_response`): estadias processadas, gravadas, adiadas, com falha, não iniciadas
  por tempo, custo técnico calculado e a situação da fila (`backlog`).
- Fila e alertas (só `service_role`): `select * from public.guest_ai_stay_memory_backlog();`. A coluna `alert`
  marca `falhas_repetidas` (3 ou mais tentativas), `adiada_repetidamente` (24 ou mais adiamentos) e
  `posse_abandonada` (processo interrompido no meio; recuperada no ciclo seguinte).
- Log do servidor: `[ALERTA][guest-memory]` com o código (`repeated_failures`, `repeated_deferrals`,
  `abandoned_leases`) e contagens, ao fim de cada ciclo em que houver pendência nessas condições.
- Histórico de cada ciclo por estadia: `public.guest_ai_stay_memory_attempts` (se a chamada saiu e o desfecho).
- Custo: `ai_cost_ledger` com `origin = 'guest_memory.stay_summary'`. É custo técnico calculado, não cobrança.

## Desligar e voltar atrás

- Parar na hora, sem mexer no banco: `GUEST_MEMORY_WORKER=off` (ou remover o secret).
- Remover o agendamento: `02-unschedule-guest-memory-cron.sql`.
- Com o processo desligado, o que já foi gravado continua sendo lido pela IA de atendimento (notas de
  hospitalidade). Para a IA deixar de ler, é preciso publicar uma versão sem essa leitura ou retirar a estrutura.
- Retirar a estrutura (apaga perfis e resumos gravados; exige autorização específica do titular): remover o
  agendamento, desligar o secret e só então remover as cinco tabelas `guest_ai_guest_profiles`,
  `guest_ai_guest_identities`, `guest_ai_stay_memory_runs`, `guest_ai_stay_memory_attempts`,
  `guest_ai_listing_ai_periods`, o gatilho `guest_ai_listing_ai_periods_track` em `property_listing_raw_data` e as
  funções `guest_ai_*` criadas pela migration. O livro financeiro não é tocado.

## Riscos conhecidos

- **Resultado desconhecido:** se a chamada sai e a resposta não chega, o provedor pode cobrar e o sistema registra o
  pior caso reservado. A chamada não é repetida no mesmo ciclo; a estadia volta no ciclo seguinte, e cada nova
  chamada é uma linha própria no livro. Não há garantia de limite global de cobranças repetidas: o provedor não
  oferece chave de idempotência.
- **Folga de US$ 0,15 do orçamento existente:** o livro admite a chamada quando sobram US$ 0,15 no anúncio; uma
  chamada com pior caso maior que isso pode deixar o anúncio momentaneamente acima do teto enquanto está aberta.
  É a regra do orçamento em vigor e não foi alterada aqui.
- **Janela de contexto:** o código usa 128.000 tokens como limite conservador (o provedor documenta mais), além do
  limite de 200.000 caracteres do Gateway. Se não couber, saem as mensagens mais antigas.
- **Papéis administrativos da plataforma** (os que ignoram RLS no banco) enxergam as tabelas, inclusive a avaliação
  interna. A migration não tem como restringi-los.
