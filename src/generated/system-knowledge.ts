// GERADO AUTOMATICAMENTE por scripts/extract-system-knowledge.mjs — não edite à mão.
// Fonte do conhecimento do Assistente do Painel. Regenerado a cada build.

export type GeneratedSystemDoc = {
  doc_key: string;
  kind: string;
  title: string;
  content: string;
  source_path: string | null;
  audience: string[];
  content_hash: string;
};

export const GENERATED_AT = "2026-12-13T23:26:59.124Z";

export const SYSTEM_KNOWLEDGE: GeneratedSystemDoc[] = [
  {
    "doc_key": "route:/admin/administrativo",
    "kind": "route",
    "title": "Administrativo — tela /admin/administrativo",
    "content": "Caminho no sistema: /admin/administrativo\n\nNo menu do painel esta tela se chama \"Administrativo\".\n\nPerfil, assinatura e integrações da conta.",
    "source_path": "src/routes/_authenticated/admin.administrativo.tsx",
    "audience": [],
    "content_hash": "c9b5b35896956fd491484ee0991343bc"
  },
  {
    "doc_key": "route:/admin/aprendizados",
    "kind": "route",
    "title": "Aprendizados — tela /admin/aprendizados",
    "content": "Caminho no sistema: /admin/aprendizados\n\nNo menu do painel esta tela se chama \"Aprendizados\".\n\nRevisão e curadoria de conhecimentos aprendidos pela IA.",
    "source_path": "src/routes/_authenticated/admin.aprendizados.tsx",
    "audience": [],
    "content_hash": "8e1340c8a1533fc7469373eb582cf3ea"
  },
  {
    "doc_key": "route:/admin/atendimento",
    "kind": "route",
    "title": "Atendimento — tela /admin/atendimento",
    "content": "Caminho no sistema: /admin/atendimento\n\nNo menu do painel esta tela se chama \"Atendimento\".\n\nMensagens, conversas com hóspedes e intervenção humana.",
    "source_path": "src/routes/_authenticated/admin.atendimento.tsx",
    "audience": [],
    "content_hash": "df91aa33f607479d7d522ee0235d0801"
  },
  {
    "doc_key": "route:/admin/dashboard",
    "kind": "route",
    "title": "Dashboard — tela /admin/dashboard",
    "content": "Caminho no sistema: /admin/dashboard\n\nNo menu do painel esta tela se chama \"Dashboard\".\n\nControle diário de check-ins, check-outs, limpezas e pendências.",
    "source_path": "src/routes/_authenticated/admin.dashboard.index.tsx",
    "audience": [],
    "content_hash": "c6a6a0ecfc8afa728ea3d6e29a735fd5"
  },
  {
    "doc_key": "route:/admin/dashboard/bancos",
    "kind": "route",
    "title": "Contas Bancárias | ConciergeIA — tela /admin/dashboard/bancos",
    "content": "Caminho no sistema: /admin/dashboard/bancos\n\nContas bancárias da empresa conectadas via Open Finance.",
    "source_path": "src/routes/_authenticated/admin.dashboard.bancos.tsx",
    "audience": [],
    "content_hash": "0180b3c5009aebdf2cc3ee4097f8363f"
  },
  {
    "doc_key": "route:/admin/dashboard/financeiro",
    "kind": "route",
    "title": "Financeiro — tela /admin/dashboard/financeiro",
    "content": "Caminho no sistema: /admin/dashboard/financeiro\n\nNo menu do painel esta tela se chama \"Financeiro\".\n\nHistórico e custos das limpezas realizadas em cada imóvel.",
    "source_path": "src/routes/_authenticated/admin.dashboard.financeiro.tsx",
    "audience": [],
    "content_hash": "c19d0008ab810826e11ac156c8bf3cb7"
  },
  {
    "doc_key": "route:/admin/dashboard/kanban",
    "kind": "route",
    "title": "Kanban de Estadias | ConciergeIA — tela /admin/dashboard/kanban",
    "content": "Caminho no sistema: /admin/dashboard/kanban\n\nFluxo visual de chegadas, estadias ativas e saídas.",
    "source_path": "src/routes/_authenticated/admin.dashboard.kanban.tsx",
    "audience": [],
    "content_hash": "f56ff3d4cf4102a9b5d5b9fe687b7010"
  },
  {
    "doc_key": "route:/admin/dashboard/registros",
    "kind": "route",
    "title": "Registros Operacionais | ConciergeIA — tela /admin/dashboard/registros",
    "content": "Caminho no sistema: /admin/dashboard/registros\n\nOcorrências, fotos e registros vinculados aos imóveis.",
    "source_path": "src/routes/_authenticated/admin.dashboard.registros.tsx",
    "audience": [],
    "content_hash": "ca82058a3b7906aca3dc8019e89c9cd2"
  },
  {
    "doc_key": "route:/admin/equipe",
    "kind": "route",
    "title": "Equipe — tela /admin/equipe",
    "content": "Caminho no sistema: /admin/equipe\n\nNo menu do painel esta tela se chama \"Equipe\".\n\nControle de acessos e permissões dos operadores.",
    "source_path": "src/routes/_authenticated/admin.equipe.tsx",
    "audience": [],
    "content_hash": "6574ce91e1d6e6e076dd5156473d7a01"
  },
  {
    "doc_key": "route:/admin/guias",
    "kind": "route",
    "title": "Guias Digitais — tela /admin/guias",
    "content": "Caminho no sistema: /admin/guias\n\nNo menu do painel esta tela se chama \"Guias Digitais\".\n\nGestão e personalização dos guias de hóspedes dos imóveis.",
    "source_path": "src/routes/_authenticated/admin.guias.tsx",
    "audience": [],
    "content_hash": "291a76e559a6edeec1df23c6c65cf1ff"
  },
  {
    "doc_key": "route:/admin/hospedes",
    "kind": "route",
    "title": "Hóspedes — tela /admin/hospedes",
    "content": "Caminho no sistema: /admin/hospedes\n\nNo menu do painel esta tela se chama \"Hóspedes\".\n\nHistórico de contatos e estadias de hóspedes.",
    "source_path": "src/routes/_authenticated/admin.hospedes.tsx",
    "audience": [],
    "content_hash": "0efcc22a05bc6e2b99cc09ec1c91da7e"
  },
  {
    "doc_key": "route:/admin/playbook/$id",
    "kind": "route",
    "title": "Dossiê do Imóvel | ConciergeIA — tela /admin/playbook/$id",
    "content": "Caminho no sistema: /admin/playbook/$id\n\nInformações, regras e políticas do imóvel no Dossiê ConciergeIA.",
    "source_path": "src/routes/_authenticated/admin.playbook.$id.tsx",
    "audience": [],
    "content_hash": "d40fe7e6a955d230f0dc5947fcb00050"
  },
  {
    "doc_key": "route:/admin/prestadores",
    "kind": "route",
    "title": "Prestadores — tela /admin/prestadores",
    "content": "Caminho no sistema: /admin/prestadores\n\nNo menu do painel esta tela se chama \"Prestadores\".\n\nGestão de camareiras, diaristas e manutenção.",
    "source_path": "src/routes/_authenticated/admin.prestadores.tsx",
    "audience": [],
    "content_hash": "7cee3ba6d9baf9cc28cce34acf841f2a"
  },
  {
    "doc_key": "route:/admin/properties/$id",
    "kind": "route",
    "title": "Curadoria do Guia | ConciergeIA — tela /admin/properties/$id",
    "content": "Caminho no sistema: /admin/properties/$id\n\nCuradoria de lugares e recomendações do guia ConciergeIA.",
    "source_path": "src/routes/_authenticated/admin.properties.$id.tsx",
    "audience": [],
    "content_hash": "dbcb8340d0289676d705315f3c8b20a6"
  },
  {
    "doc_key": "route:/admin/proprietarios",
    "kind": "route",
    "title": "Proprietários — tela /admin/proprietarios",
    "content": "Caminho no sistema: /admin/proprietarios\n\nNo menu do painel esta tela se chama \"Proprietários\".\n\nGestão e comunicação com proprietários de imóveis.",
    "source_path": "src/routes/_authenticated/admin.proprietarios.tsx",
    "audience": [],
    "content_hash": "a4338d133533795b3788f88115cec162"
  },
  {
    "doc_key": "route:/admin/recomendacoes-sigma",
    "kind": "route",
    "title": "Recomendações — tela /admin/recomendacoes-sigma",
    "content": "Caminho no sistema: /admin/recomendacoes-sigma\n\nNo menu do painel esta tela se chama \"Recomendações\".\n\nPacotes de recomendações, passeios e serviços curados por cidade.",
    "source_path": "src/routes/_authenticated/admin.recomendacoes-sigma.index.tsx",
    "audience": [],
    "content_hash": "906a9fc3bfe33b245ef665fd45a6de68"
  },
  {
    "doc_key": "route:/auth",
    "kind": "route",
    "title": "Acessar Plataforma | ConciergeIA — tela /auth",
    "content": "Caminho no sistema: /auth\n\nAcesse o painel operacional da sua hospedagem com ConciergeIA.",
    "source_path": "src/routes/auth.tsx",
    "audience": [],
    "content_hash": "b78f16241f4c5c37c9a3ead90fc80bad"
  },
  {
    "doc_key": "route:/checklist",
    "kind": "route",
    "title": "CheckList de Imóvel — Anfitrião Sigma — tela /checklist",
    "content": "Caminho no sistema: /checklist\n\nQuantidades mínimas por ambiente para equipar o seu imóvel de temporada, calculadas a partir das informações do imóvel.",
    "source_path": "src/routes/checklist.tsx",
    "audience": [],
    "content_hash": "5241b8519dd9a3491d4794d56739b0bb"
  },
  {
    "doc_key": "route:/confianca",
    "kind": "route",
    "title": "Segurança e Confiança | ConciergeIA — tela /confianca",
    "content": "Caminho no sistema: /confianca\n\nComo o ConciergeIA protege os dados de anfitriões e hóspedes: autenticação, criptografia, controle de acesso e privacidade.",
    "source_path": "src/routes/confianca.tsx",
    "audience": [],
    "content_hash": "54adead5ce6580eeadf4b25edf66136d"
  },
  {
    "doc_key": "route:/definir-senha",
    "kind": "route",
    "title": "Definir Senha | ConciergeIA — tela /definir-senha",
    "content": "Caminho no sistema: /definir-senha\n\nDefina a sua senha de acesso ao painel do ConciergeIA e comece a gerenciar check-ins, check-outs e o atendimento aos hóspedes.",
    "source_path": "src/routes/definir-senha.tsx",
    "audience": [],
    "content_hash": "3e4a06220b034b340d07135c3cfde76d"
  },
  {
    "doc_key": "route:/oauth/google-calendar/return",
    "kind": "route",
    "title": "Conectando Google Agenda | ConciergeIA — tela /oauth/google-calendar/return",
    "content": "Caminho no sistema: /oauth/google-calendar/return\n\nFinalizando a conexão da sua conta Google Agenda com o ConciergeIA.",
    "source_path": "src/routes/oauth.google-calendar.return.tsx",
    "audience": [],
    "content_hash": "4aeb9fdf9650598bba021de56b21b1cf"
  },
  {
    "doc_key": "route:/privacidade",
    "kind": "route",
    "title": "Política de Privacidade | ConciergeIA — tela /privacidade",
    "content": "Caminho no sistema: /privacidade\n\nComo o ConciergeIA coleta, usa e protege seus dados pessoais em conformidade com a LGPD.",
    "source_path": "src/routes/privacidade.tsx",
    "audience": [],
    "content_hash": "bbbe0791841e46efae7e584796eecabd"
  },
  {
    "doc_key": "route:/reembolso",
    "kind": "route",
    "title": "Política de Reembolso | ConciergeIA — tela /reembolso",
    "content": "Caminho no sistema: /reembolso\n\nGarantia de devolução de 30 dias do ConciergeIA. Veja como solicitar reembolso e cancelar sua assinatura pelo portal do cliente.",
    "source_path": "src/routes/reembolso.tsx",
    "audience": [],
    "content_hash": "47d0dfc99d996f49704441eb9ecc3a6e"
  },
  {
    "doc_key": "route:/termos",
    "kind": "route",
    "title": "Termos de Uso | ConciergeIA — tela /termos",
    "content": "Caminho no sistema: /termos\n\nLeia os termos e condições de uso do ConciergeIA: contas, assinatura por anúncio, pagamentos, limites de responsabilidade e suporte.",
    "source_path": "src/routes/termos.tsx",
    "audience": [],
    "content_hash": "f7fc530776c19d578282d048054414c4"
  },
  {
    "doc_key": "rule:abortableDb",
    "kind": "rule",
    "title": "Regra — abortableDb",
    "content": "F2-B · cancelamento real das leituras do turno. Devolve um cliente que:\n - recusa ABRIR nova consulta depois do cancelamento (`GuestAiAbortedError`, nenhuma requisição sai);\n - anexa o `signal` a toda consulta (`.abortSignal(signal)` do PostgREST), que o repassa ao `fetch`:\n o cancelamento interrompe a requisição HTTP em andamento do lado do cliente.\nSem `signal`, devolve o próprio cliente (comportamento F0/F1 inalterado). Só leitura: o módulo\nde dados não tem escrita alguma (teste estático), então uma consulta que termine depois do\ncancelamento não tem efeito colateral — o resultado é descartado por quem chamou.",
    "source_path": "src/lib/guest-ai/data/client.server.ts",
    "audience": [],
    "content_hash": "91f4793bf018f2c05ec8cdd156f066cb"
  },
  {
    "doc_key": "rule:ACCENT_FROM",
    "kind": "rule",
    "title": "Regra — ACCENT_FROM",
    "content": "NOME DO REGISTRO (pedido explícito, 10/09/2026): as 10 primeiras letras do\nanúncio + o sequencial daquele imóvel — \"STUDIO101-01\".\n\nO nome que vinha da câmera do celular (\"17890533261888326086821345931428\n.jpg\") não dizia nada, e é ele que aparece como título quando o registro\nnão tem texto digitado. Isto é só RÓTULO: a chave real do arquivo é\n`storage_path`, que não é tocado.\n\nA mesma regra está na migração 20260910150000, que renomeou o que já\nestava gravado. Se mudar aqui, mude lá.",
    "source_path": "src/lib/reservation-records.functions.ts",
    "audience": [],
    "content_hash": "01d444953dcf5e7fce254d2e3265a71b"
  },
  {
    "doc_key": "rule:ACCESS_EXISTENCE_COLUMNS",
    "kind": "rule",
    "title": "Regra — ACCESS_EXISTENCE_COLUMNS",
    "content": "Modalidade de acesso (`fetchAccessMethod`): só EXISTÊNCIA destas colunas decide se o imóvel tem entrada autônoma.\nO extrator de cadastro da equipe usa a mesma lista para avisar quando um código novo muda a modalidade.",
    "source_path": "src/lib/guest-ai/data/projections.ts",
    "audience": [],
    "content_hash": "9b68b42a9059697cfcac453f6ca76b73"
  },
  {
    "doc_key": "rule:ACCESS_METHODS",
    "kind": "rule",
    "title": "Regra — ACCESS_METHODS",
    "content": "Regras puras do cofre de credenciais (Fase 45, 12/12/2026), usadas pela janela \"Credenciais rápidas\"\ne pela função de servidor `savePropertyAccess`.\n\nO método de entrada não tem coluna própria: o nome vai para `lock_label` (linha \"Ponto da porta\" do\nDossiê) só quando ela está vazia ou já guarda um destes métodos, para nunca apagar um nome escrito\npela equipe. `access_mode` (enum public | pin) só SOBE para \"pin\" quando o método usa código; nunca\né rebaixado para \"public\" aqui, para não expor um código já cadastrado fora da janela de check-in (D9).",
    "source_path": "src/lib/property-credentials.ts",
    "audience": [],
    "content_hash": "03ebc393292bf3ea367f90114500bf07"
  },
  {
    "doc_key": "rule:ACCESS_RESOLVED",
    "kind": "rule",
    "title": "Regra — ACCESS_RESOLVED",
    "content": "Relato, como fato consumado, de que o acesso ao imóvel destravou (\"agora consegui\", \"abriu\", \"deu certo\",\n\"já peguei a chave\"). Só vale como entrada com suporte de acesso antes (`accessSupportContext`) e no dia do\ncheck-in (`policy.ts`).",
    "source_path": "src/lib/guest-ai/ops/lexical.ts",
    "audience": [],
    "content_hash": "ed4061957b2bf5fb03281b7b46f5b2a2"
  },
  {
    "doc_key": "rule:ACCESS_WORDS",
    "kind": "rule",
    "title": "Regra — ACCESS_WORDS",
    "content": "Padrões ESTRUTURAIS de código de acesso fabricado (não de estilo):\n - dígitos colados ao marcador (o modelo \"preencheu\" o marcador);\n - sequência de 3+ dígitos (ou alfanumérica com dígito) até ~30 caracteres depois de uma\n palavra de acesso (senha, código, PIN, cadeado, fechadura, cofre, portão, password, code…).\nHorários (\"15h\", \"15:00\") e datas não casam: exigem a palavra de acesso antes e sequência sem \":\".",
    "source_path": "src/lib/guest-ai/validation/output-validator.ts",
    "audience": [],
    "content_hash": "5cb97422a49a72f44328b0ca602ffe6b"
  },
  {
    "doc_key": "rule:AccessCheckFailed",
    "kind": "rule",
    "title": "Regra — AccessCheckFailed",
    "content": "\"Não consegui verificar\" NÃO é \"você não tem acesso\". Quando a consulta de\npermissão falha (rede, servidor reiniciando), dizer ao usuário que ele não\ntem acesso é falso e o leva a pedir liberação sem necessidade.",
    "source_path": "src/components/permissions/AreaGate.tsx",
    "audience": [],
    "content_hash": "d92272de5e79c070e3c4b7eaf5f26ada"
  },
  {
    "doc_key": "rule:AccessMedia",
    "kind": "rule",
    "title": "Regra — AccessMedia",
    "content": "ACESSO DO IMÓVEL PARA A EQUIPE DE LIMPEZA (mockup \"Chave de acesso no card\nde limpeza · v2\", aprovado 30/09/2026).\n\nO card \"Em Limpeza\" ganhou uma chave ao lado do pino do Maps; ao tocar,\nabre o quadrante \"Acesso\" com portão, fechadura e Wi-Fi para quem vai\nchegar no imóvel. Pedido original: \"colocar informações de acesso e\ninformações de wifi em um botão no card de limpeza para facilitar a vida\ndo pessoal de limpeza quando chegam no imóvel\".\n\nPOR QUE UMA FUNÇÃO PRÓPRIA (e não um campo a mais na lista do quadro):\nregra de 16/09/2026 — senha de imóvel só sai do servidor com prova. A lista\ndo Kanban é carregada inteira, para todo card, a cada atualização; colocar\nos códigos ali faria todas as senhas de todos os imóveis viajarem para o\nnavegador sem ninguém ter pedido. Aqui os códigos de UM imóvel só saem\nquando alguém da equipe toca na chave, e só se esse imóvel estiver entre\nos que a pessoa enxerga na conta ativa (`accessiblePropertyIds`: mesma\nregra de conta + recorte por residências atendidas que monta o quadro).\n\nO prestador (para o botão \"Enviar à <nome>\") só é devolvido se for da\nMESMA conta do imóvel — mesma trava de `setCleaningAssignment`.",
    "source_path": "src/lib/property-access.functions.ts",
    "audience": [],
    "content_hash": "b273c29f6051445df18a0829910d3fe5"
  },
  {
    "doc_key": "rule:AccessMethod",
    "kind": "rule",
    "title": "Regra — AccessMethod",
    "content": "MÉTODO DE ACESSO (14/11/2026, caso Jayr) — o imóvel tem alguma credencial de acesso AUTÔNOMO cadastrada?\n\nSó EXISTÊNCIA, nunca valor: o filtro roda no banco (`or(and(col não nulo, col não vazio), …)`) e a consulta\nseleciona apenas `id`, então nenhum segredo chega à memória do servidor, ao modelo ou a log. Isto não é uma\nliberação de credencial (não depende da D9, não emite nem exige `CredentialGrant`): responde \"como se entra neste\nimóvel?\" para que a IA não presuma portaria/fechadura onde a entrega é presencial.\n - `autonomous`: há código de fechadura/cofre/portão, PIN ou instruções de acesso cadastrados;\n - `in_person`: nenhum desses — o padrão é entrega presencial de chaves pelo anfitrião/equipe;\n - `unknown`: leitura falhou (a IA não presume nenhuma modalidade).",
    "source_path": "src/lib/guest-ai/data/credentials.server.ts",
    "audience": [],
    "content_hash": "6d6c3ea1829bd4d28813afc375b62531"
  },
  {
    "doc_key": "rule:accessResolvedBlock",
    "kind": "rule",
    "title": "Regra — accessResolvedBlock",
    "content": "Acesso destravado (\"agora consegui\", \"abriu\"…): só vale como entrada (a) no DIA do check-in no fuso do imóvel\n(ou na madrugada seguinte, que ainda é a noite da data de entrada) e (b) quando houve suporte de acesso antes\n(o hóspede relatou dificuldade com senha/cadeado/chave/porta, ou a equipe falou do assunto). Sem isso, é uma\nfrase solta e a política recusa.",
    "source_path": "src/lib/guest-ai/ops/policy.ts",
    "audience": [],
    "content_hash": "87849a87be139dd96b23623003b5c286"
  },
  {
    "doc_key": "rule:accessResolvedCandidate",
    "kind": "rule",
    "title": "Regra — accessResolvedCandidate",
    "content": "ACESSO DESTRAVADO SEM O MODELO (caso Carolina, Studio 105, 03/12/2026): no turno corrente do hóspede (as\nmensagens dele depois da última fala de outro falante), a mensagem mais recente com uma frase de acesso\ndestravado (\"deu certo\", \"consegui\", \"abriu\") que passa na barreira léxica de entrada, sem relato de dificuldade\nDEPOIS dela no mesmo turno, e com suporte de acesso antes (`accessSupportContext`). Só detecta: dia, fase,\nreserva e card são da política (`ops/policy.ts`). `null` = não há candidata.",
    "source_path": "src/lib/guest-ai/ops/lexical.ts",
    "audience": [],
    "content_hash": "362c0acd731eced42e869c921722baf0"
  },
  {
    "doc_key": "rule:accessSupportContext",
    "kind": "rule",
    "title": "Regra — accessSupportContext",
    "content": "Houve suporte de acesso antes da mensagem de evidência? Nas 12 mensagens anteriores (até 6 h antes, quando há\nhorário): o HÓSPEDE relatou dificuldade (senha errada, não funcionou, não abre…) E o assunto é acesso (senha,\ncadeado, cofre, chave, porta…) no que ele, a equipe ou a IA disseram. Saudação da equipe ou da IA com o código, sem\ndificuldade relatada, não é suporte.",
    "source_path": "src/lib/guest-ai/ops/lexical.ts",
    "audience": [],
    "content_hash": "d8679f1b2851287b3071aa7e65ff0220"
  },
  {
    "doc_key": "rule:ACCOMMODATION_CHECK",
    "kind": "rule",
    "title": "Regra — ACCOMMODATION_CHECK",
    "content": "Nossa mensagem foi a CHECAGEM do imóvel (acolhimento no check-in: \"Vocês encontraram tudo certinho no\napartamento?\")? Só uma pergunta na mensagem, e é a de checagem. Duas perguntas ⇒ não é checagem pura.",
    "source_path": "src/lib/guest-ai/ack-silence.ts",
    "audience": [],
    "content_hash": "f1d783c90813ee4f5d5d36b73c8e26f6"
  },
  {
    "doc_key": "rule:ACK_SENTENCE",
    "kind": "rule",
    "title": "Regra — ACK_SENTENCE",
    "content": "Frases de RECIBO de anexo (recebi a foto, obrigado pela imagem, vi que você enviou um anexo…), em\nportuguês, inglês e espanhol. Rede de segurança: o prompt já proíbe; aqui só se remove a frase\ninteira quando ela abre a resposta, e só se sobrar conteúdo.",
    "source_path": "src/lib/guest-ai/vision/analyzer.ts",
    "audience": [],
    "content_hash": "a83c12a64943f896ff2c3225f196992e"
  },
  {
    "doc_key": "rule:ACTION_BAR",
    "kind": "rule",
    "title": "Regra — ACTION_BAR",
    "content": "OS BOTÕES DE AÇÃO SÃO UMA PEÇA SÓ, PARTIDA AO MEIO (pedido explícito,\n18/09/2026, mockup aprovado): \"é possível juntarmos esses 2 botões como se\nfosse um só, mas dividindo o clique deles ao meio? quando clicado à direita\nabre Filtros, à esquerda abre Pendências — fazer isso nas outras subpáginas\ntambém\".\n\n`ACTION_BAR` é a casca (a única com luz, fundo e raio) e `ACTION_SEGMENT` é\ncada metade, sem casca própria. O fio entre elas vem do `divide-x` da\nbarra, então dois, três ou um botão funcionam sem ninguém combinar nada: um\nbotão sozinho simplesmente ocupa a peça inteira, como no Kanban.\n\nA ALTURA continua vindo de `--ds-action-h` / `--ds-action-h-lg`\n(`styles.css`) — 28px no celular, e no computador a altura da barra de abas,\nporque ali a peça fica colada nela.",
    "source_path": "src/components/dashboard/panel-chrome.tsx",
    "audience": [],
    "content_hash": "6aaebe0a0cfa67305ec16f862f79698e"
  },
  {
    "doc_key": "rule:ACTION_COUNT_SEAL",
    "kind": "rule",
    "title": "Regra — ACTION_COUNT_SEAL",
    "content": "Selo de contagem ao lado do rótulo de um botão de ação (padrão único, 16/11/2026): âmbar suave (não \"gritante\"),\n18 px e centralizado na linha do rótulo.",
    "source_path": "src/components/dashboard/panel-chrome.tsx",
    "audience": [],
    "content_hash": "7ee170eb14443abd6c0b1c3e9fae5dd7"
  },
  {
    "doc_key": "rule:ACTION_ICON_LABELED",
    "kind": "rule",
    "title": "Regra — ACTION_ICON_LABELED",
    "content": "BOTÃO COM TEXTO NO COMPUTADOR (pedido explícito, 09/11/2026): a letra\nmaiúscula tem a MESMA ALTURA do ícone ao lado, de cima a baixo — texto de\n14px (maiúscula ≈ 10px) com ícone de 13px (traço visível ≈ 10,8px). Só vale\nno desktop (`lg:`); no celular os botões continuam só com o ícone de 15px.",
    "source_path": "src/components/dashboard/panel-chrome.tsx",
    "audience": [],
    "content_hash": "06bbba98e51557fa04fa8a873739cf23"
  },
  {
    "doc_key": "rule:ACTION_OPTIONS",
    "kind": "rule",
    "title": "Regra — ACTION_OPTIONS",
    "content": "O usuário só tem 2 ações reais aqui: reativar o cadastro, ou definir a\ndata final do contrato (o que agenda o cancelamento). \"Cancelando\" e\n\"Cancelado\" nunca são escolhidos diretamente — são derivados dessa data\npela mesma regra de data futura que já promove o cadastro sozinho quando\no dia chega (`setStakeholderStatus` / `promoteDueStages`). Os estágios\nantigos (Documentação/Contrato/Assinatura/Pausado) saíram daqui; ainda são\nreconhecidos em cadastros antigos (rótulo/cor em stakeholder-status.ts),\nsó não são mais oferecidos como opção.",
    "source_path": "src/components/stakeholders/StakeholderStatusControl.tsx",
    "audience": [],
    "content_hash": "497a7b770a19055ba45867e8899a2fb1"
  },
  {
    "doc_key": "rule:ACTION_VERBS",
    "kind": "rule",
    "title": "Regra — ACTION_VERBS",
    "content": "A mensagem manda o sistema FAZER algo? (20/09/2026)\n\nAté aqui o painel marcava TODA mensagem como ação, o que travava o topo do\nraciocínio até em \"como faço para anexar um vídeo?\". Quem decide agora é o\nverbo escrito: pedido de gravação continua no máximo, pergunta não.\n\nSó conta verbo no IMPERATIVO/INFINITIVO de pedido. \"Como eu crio uma\npendência?\" é pergunta — por isso a frase que começa com \"como\", \"o que\",\n\"onde\", \"quando\", \"por que\" ou \"qual\" não é tratada como ação.",
    "source_path": "src/lib/assistant/reasoning.ts",
    "audience": [],
    "content_hash": "1fc32c5904de6132878c683f1a0130e2"
  },
  {
    "doc_key": "rule:activateProperties",
    "kind": "rule",
    "title": "Regra — activateProperties",
    "content": "ATIVAÇÃO DE IMÓVEIS (jornada do novo assinante, quadros 9.1 e 10.1; decisão do titular, 11/12/2026).\n\nImportar não cobra nada: o imóvel só entra na cobrança quando é ATIVADO (`properties.activated_at`).\n - 1ª ativação da conta (sem assinatura): cria a assinatura na Stripe com o cartão já validado no\n passo a passo (`account_card_checks`), vencimento no dia 25 e o proporcional de hoje até lá.\n - Conta que já tem assinatura: marca a ativação e a fila de cobrança ajusta a quantidade\n (`syncListingBilling`, com o livro de ativações e o estorno de 7 dias).\nO servidor confere de novo se cada imóvel está pronto; nada vindo do navegador é aceito sem conferir.",
    "source_path": "src/lib/billing/billing.functions.ts",
    "audience": [],
    "content_hash": "e090caa0dc542c51f4d111c0b603b69f"
  },
  {
    "doc_key": "rule:activeStays",
    "kind": "rule",
    "title": "Regra — activeStays",
    "content": "Quais linhas de `property_reservations` contam como HÓSPEDE para o conflito.\nEspelha `activeBookingNights` (channex-mapping.server): cancelada nunca conta;\nbloqueio (manual/iCal \"Not available\") não é hóspede; iCal do Airbnb só conta\nquando confirmado.",
    "source_path": "src/lib/manual-block-conflict.ts",
    "audience": [],
    "content_hash": "2b554846540ca67987f0d5e1c06444a6"
  },
  {
    "doc_key": "rule:Addr",
    "kind": "rule",
    "title": "Regra — Addr",
    "content": "Enriquecimento de endereço a partir de fontes públicas confiáveis.\n\nRegra do projeto: campos que podem ser conferidos online (CEP, endereço,\ncidade/UF) NÃO devem ficar vazios quando é possível descobri-los. Aqui a\nordem de confiança é:\n 1. BrasilAPI /cep (Correios/open-cep) — fonte oficial para CEP brasileiro;\n 2. Nominatim (OpenStreetMap) — busca textual do endereço, usada quando não\n há CEP válido ou quando o CEP não resolveu.\n\nNunca sobrescreve valor já preenchido pelo usuário: só completa o que falta.",
    "source_path": "src/lib/geo-enrich.server.ts",
    "audience": [],
    "content_hash": "b2a00562842724edc278ee68cf29e039"
  },
  {
    "doc_key": "rule:Address",
    "kind": "rule",
    "title": "Regra — Address",
    "content": "Ativação em uma chamada (White-Label): dados da empresa + certificado A1 → Focus (conexão mestre da plataforma).\nSó o titular da conta; o `.pfx`/senha nunca são gravados nem devolvidos. Retorna apenas metadados públicos.",
    "source_path": "src/lib/fiscal/fiscal.functions.ts",
    "audience": [],
    "content_hash": "8888376aea78406fb6507debbe103393"
  },
  {
    "doc_key": "rule:addressChanged",
    "kind": "rule",
    "title": "Regra — addressChanged",
    "content": "O salvamento mexeu no endereço? `changed` = o endereço mudou (reconsulta forçada); `unchanged` = veio no\nsalvamento sem mudar, ou sem leitura anterior (consulta normal, idempotente: com `f:_geo = '1'` nada vai à rede);\n`untouched` = o salvamento não trouxe endereço.",
    "source_path": "src/lib/property-geo.ts",
    "audience": [],
    "content_hash": "9463a1dd60e7129985460ca120dffee9"
  },
  {
    "doc_key": "rule:addressKey",
    "kind": "rule",
    "title": "Regra — addressKey",
    "content": "Chave do endereço: rua + número + cidade, sem acento, sem caixa, sem complemento (Studio n° 4, CEP, bloco). Usa o\nmesmo leitor do geocoding (`address-street.ts`): travessão, hífen isolado e barra não escondem o número\n(\"Rua das Hortênsias, 120 — Centro\").",
    "source_path": "src/lib/guest-ai/property-complex.ts",
    "audience": [],
    "content_hash": "9615a35566cb0fcc44f04ce923ce03f5"
  },
  {
    "doc_key": "rule:adminUpdateSubscription",
    "kind": "rule",
    "title": "Regra — adminUpdateSubscription",
    "content": "Admin › Editar Assinatura (Stripe). Status, período e valores vêm da Stripe e não são editados\naqui; a condição comercial fica em `billing_terms`. Aqui: notas internas, limite de\nguias e cancelamento no fim do ciclo (aplicado na Stripe).",
    "source_path": "src/lib/admin-subs.functions.ts",
    "audience": [],
    "content_hash": "551bc30a062fa896e46759125a69048b"
  },
  {
    "doc_key": "rule:ADVICE",
    "kind": "rule",
    "title": "Regra — ADVICE",
    "content": "PEDIDO DE INDICAÇÃO (22/09/2026).\n\n\"Melhor restaurante para jantar perto daqui?\" caía em DEEP e ia para o topo\ncom 12 idas a ferramenta: três minutos de espera para a pergunta mais comum\nque um hóspede faz — e, na prática, resposta nenhuma. Indicar lugar é buscar\ne escolher, não deliberar: \"high\" dá a mesma resposta em uma fração do tempo.",
    "source_path": "src/lib/assistant/reasoning.ts",
    "audience": [],
    "content_hash": "19a0dd22b0c6b4b5fd2b003ae05792b8"
  },
  {
    "doc_key": "rule:AgendaHit",
    "kind": "rule",
    "title": "Regra — AgendaHit",
    "content": "Reencontra na agenda REAL o card que o modelo indicou, e devolve a linha\ninteira — nunca só um \"ok\".\n\nExiste porque nenhuma ferramenta de escrita deve confiar no id que o\nmodelo escreveu. Gravar no card errado aqui não é um erro de texto: move\no card de dia no quadro de todo mundo, cancela o checkout e a limpeza de\numa estadia, ou avança uma etapa que ninguém pediu. Conferir contra a\nagenda custa uma consulta e transforma \"o modelo alucinou um uuid\" em uma\nmensagem de erro em vez de uma gravação silenciosa.\n\nOs identificadores que seguem para a gravação são os DA LINHA ENCONTRADA.",
    "source_path": "src/lib/assistant/tools.server.ts",
    "audience": [],
    "content_hash": "cf8e65fc42202fa18217ff7528682325"
  },
  {
    "doc_key": "rule:AirbnbAccountFlow",
    "kind": "rule",
    "title": "Regra — AirbnbAccountFlow",
    "content": "Migração guiada (transitória, sai quando 100% dos imóveis estiverem sincronizados): se ainda\nhouver imóveis do sistema sem anúncio, importar anúncios abre SEMPRE o \"De → Para\" com esses\nimóveis primeiro; só anúncio que sobrar vira imóvel novo (com proprietário). Evita duplicatas.",
    "source_path": "src/components/stakeholders/AirbnbAccountFlow.tsx",
    "audience": [],
    "content_hash": "2928694817ee0b4bd508f3fd8bbb58ff"
  },
  {
    "doc_key": "rule:AirbnbFlowRequest",
    "kind": "rule",
    "title": "Regra — AirbnbFlowRequest",
    "content": "FLUXO DAS CONTAS DO AIRBNB (mockups aprovados, 14/10/2026).\n\nUma conta do sistema pode ter VÁRIAS contas do Airbnb; cada uma traz os\npróprios anúncios. Etapas (cada uma é uma janela do padrão `ReimportWindow`\n/ confirmação da chavinha):\n Conectar: início → autorizando → [modo Leve/Full, só 1ª conta do piloto] → escolher anúncios\n → de quem são → importando → resultado (com pendências, se houver)\n Modo Full: validar tarifas → (incompletas: validar de novo | continuar no Leve)\n ReSincronizar: qual conta → escolher anúncios (já importados bloqueados; sumidos do Airbnb só sinalizados)\n → de quem são → importando → resultado\n Reconectar: renova a autorização do canal existente (sem criar canal duplicado)\n De → para: com 2+ anúncios escolhidos, cada um ganha o SEU proprietário (lista com seletor à direita);\n com 1 só, segue a janela \"de quem é\" de sempre.\n Sincronizar imóvel existente (sem integração): escolher anúncio → confirmar → resultado.\n Sincronizar EM MASSA (vários imóveis sem integração): cada imóvel ao lado do anúncio dele (de → para);\n anúncio que sobra escolhe o imóvel (ou vira imóvel novo + proprietário) → progresso → resultado.\n Desconectar: confirmar → resultado (chat desligado, sincronização pausada, imóveis arquivados;\n o canal na Channex NÃO é alterado)\nO cadastro de proprietário usa a MESMA janela de Proprietários (`StakeholderFormDialog`).",
    "source_path": "src/components/stakeholders/AirbnbAccountFlow.tsx",
    "audience": [],
    "content_hash": "89a01e5d945cac4077751de1060cf3c2"
  },
  {
    "doc_key": "rule:airbnbFromRevision",
    "kind": "rule",
    "title": "Regra — airbnbFromRevision",
    "content": "Reserva do Airbnb que vem DENTRO do próprio payload da revisão (`raw_message`, JSON com `reservation`), quando a\nChannex não a mascara (mascarada desde 16/11/2026). Nenhuma requisição: só o que já chegou pelo webhook.",
    "source_path": "src/lib/channex-guest-identity.server.ts",
    "audience": [],
    "content_hash": "4913a06c9a06251b272b75221d53ad62"
  },
  {
    "doc_key": "rule:airbnbProfile",
    "kind": "rule",
    "title": "Regra — airbnbProfile",
    "content": "Nome da CONTA do Airbnb (perfil do usuário autorizado, \"Nome de preferência\"),\nlido ao vivo com o token do canal — nunca dos títulos dos anúncios. Token não é gravado.",
    "source_path": "src/lib/airbnb-accounts.server.ts",
    "audience": [],
    "content_hash": "e5ad545f040cc4039c9ec1ccb300a1d2"
  },
  {
    "doc_key": "rule:alignAllFullModeListings",
    "kind": "rule",
    "title": "Regra — alignAllFullModeListings",
    "content": "Conferência periódica (cron): todos os anúncios conectados de contas em Modo Full. Cada imóvel é independente;\nos que já estão alinhados não geram nenhum envio.",
    "source_path": "src/lib/channex-pricing-align.server.ts",
    "audience": [],
    "content_hash": "8df2d27fa5953d0d99a16998e9399fef"
  },
  {
    "doc_key": "rule:allowedWindowPhrase",
    "kind": "rule",
    "title": "Regra — allowedWindowPhrase",
    "content": "A JANELA PERMITIDA do imóvel, em frase.\n\nPedido explícito (08/09/2026): \"PERMITIDO: ENTRE 15H00 E 23H00\". Antes o\nhorário padrão aparecia sem nome nenhum, e quem não conhecia a tela não\nsabia o que aquele segundo horário significava.\n\nA ordem dos campos é invertida no checkout de propósito — é assim que o\ncadastro do imóvel guarda: `standardTime` é o horário LIMITE de saída e\n`standardTimeMax` o de abertura.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "aa559bfb5c318579be22dfd7ffd8c016"
  },
  {
    "doc_key": "rule:allowPaidGuestUse",
    "kind": "rule",
    "title": "Regra — allowPaidGuestUse",
    "content": "Freio de custo padrão das rotas públicas pagas: teto por sessão do hóspede,\npor imóvel e global no dia. Devolve false quando qualquer um estourar.",
    "source_path": "src/lib/public-rate-limit.server.ts",
    "audience": [],
    "content_hash": "0b7c7668030d98cc97a2ef5c6827a4e0"
  },
  {
    "doc_key": "rule:allowPublicRateShared",
    "kind": "rule",
    "title": "Regra — allowPublicRateShared",
    "content": "Versão COMPARTILHADA entre instâncias (contador no banco, atômico). Use nas rotas sensíveis a força bruta\n(PIN, códigos). Se o banco não responder, cai no contador em memória — nunca fica sem proteção.",
    "source_path": "src/lib/public-rate-limit.server.ts",
    "audience": [],
    "content_hash": "02b53b83d1487e978f70521905174aa6"
  },
  {
    "doc_key": "rule:alreadyAdvanced",
    "kind": "rule",
    "title": "Regra — alreadyAdvanced",
    "content": "A etapa pedida já foi concluída por alguém? Devolve a linha que comprova (para a tela dizer quem e\nquando), ou `null` para seguir com o avanço normal. Regras:\n - check-in: linha de check-in `done` (no-show NÃO conta: segue o fluxo de sempre);\n - estadia/check-out: linha de check-out `done`;\n - limpeza e \"limpeza não será realizada\": linha de check-out com `concluded_at`.\n\"Desfazer\" (revertArrival) volta essas colunas para pendente/nulo, então refazer depois de desfazer funciona.",
    "source_path": "src/lib/dashboard.functions.ts",
    "audience": [],
    "content_hash": "1d55e9a1a9530b8f795f100ead60fc4d"
  },
  {
    "doc_key": "rule:alterationRequestNote",
    "kind": "rule",
    "title": "Regra — alterationRequestNote",
    "content": "Registro do sistema na conversa: o que mudaria (datas, hóspedes), sem valores. Só o anfitrião aceita ou recusa\nna plataforma; a IA lê isto como fala do sistema e não promete nem nega o pedido.",
    "source_path": "src/lib/channex-platform-events.ts",
    "audience": [],
    "content_hash": "75086023745bf53cd4b98e914f4f08eb"
  },
  {
    "doc_key": "rule:amenityDetails",
    "kind": "rule",
    "title": "Regra — amenityDetails",
    "content": "Detalhes (metadados e cômodos atendidos) das comodidades PRESENTES e rol das AUSENTES.\nComodidade sem detalhe algum não gera linha: a presença já vem pelo nome do anúncio público.",
    "source_path": "src/lib/airbnb-host-api.ts",
    "audience": [],
    "content_hash": "b663600d7c2b12d6961b8ffb2ebacd64"
  },
  {
    "doc_key": "rule:anonKey",
    "kind": "rule",
    "title": "Regra — anonKey",
    "content": "O anon_id é um segredo aleatório do navegador. Guardamos só um resumo\nassinado dele: quem não tem o segredo original não lê nem apaga reações.",
    "source_path": "src/lib/poi-engagement.functions.ts",
    "audience": [],
    "content_hash": "6e78be7b621d9875b05a143c7548bf43"
  },
  {
    "doc_key": "rule:anyWindowOpenNow",
    "kind": "rule",
    "title": "Regra — anyWindowOpenNow",
    "content": "Leitura pontual (sem assinar): já existe alguma Dialog/Sheet/AlertDialog aberta\n(inclusive uma que está saindo)? Usada pelos véus das janelas para NÃO\nreanimar o fade quando uma janela é trocada por outra — senão o véu antigo\nsome enquanto o novo ainda está transparente e a tela de trás \"pisca\".",
    "source_path": "src/lib/global-overlay-store.ts",
    "audience": [],
    "content_hash": "cb3807fe13e9b10d05d59ff7fa9bb001"
  },
  {
    "doc_key": "rule:aplicarPedidoDeReserva",
    "kind": "rule",
    "title": "Regra — aplicarPedidoDeReserva",
    "content": "PEDIDO DE RESERVA (Request to Book) e seu desfecho (04/12/2026). `payload.bms` traz a reserva solicitada (quartos,\nhóspede, código); `reservation_request` traz também a conversa (`message_thread_id`); aceite/recusa trazem só o\ncódigo — a conversa vem do pedido original. Nenhuma linha de reserva é criada aqui: a reserva aceita chega como\n`booking_new` com o identificador da Channex, e o pedido recusado nunca vira reserva (conferido no banco).",
    "source_path": "src/lib/channex-webhook.server.ts",
    "audience": [],
    "content_hash": "f32b817ddb9685d7e5f2c23022a1bace"
  },
  {
    "doc_key": "rule:aplicarPendentes",
    "kind": "rule",
    "title": "Regra — aplicarPendentes",
    "content": "Aplica às listas do funil o efeito dos avanços ainda na fila, por cima do\nque o servidor devolveu (mesmo efeito do patch otimista de\n`OperationWorkspace`): sem isto, uma recarga antes da entrega fazia o card\nvoltar para a coluna de origem.\n - lista de chegadas: check-in → \"done\"; check-out (de Em Estadia) e\n \"Limpeza não será realizada\" → sai da lista;\n - lista de saídas: check-out confirmado/liberado à limpeza → \"done\";\n limpeza concluída e \"Limpeza não será realizada\" → sai da lista.",
    "source_path": "src/lib/offline/stage-outbox.ts",
    "audience": [],
    "content_hash": "5c9caea033e9713ebd59f75a28c2f17b"
  },
  {
    "doc_key": "rule:appendSituationMedia",
    "kind": "rule",
    "title": "Regra — appendSituationMedia",
    "content": "ANEXA UMA MÍDIA A UMA SITUAÇÃO QUE JÁ EXISTE (11/09/2026).\n\nÉ a segunda metade da correção descrita em `pendingMedia`: a tela grava a\nsituação primeiro e chama esta função UMA VEZ POR ARQUIVO, conforme cada\nupload termina. Se o celular matar a aba no terceiro vídeo, os dois\nprimeiros já estão registrados e visíveis — em vez de tudo evaporar.\n\nNão cria pendência: a tarefa, quando existe, já nasceu com a situação. Herda\ncategoria, reserva e modo do cartão da linha principal, para que um anexo\nnunca possa cair num lugar diferente do resto do grupo.",
    "source_path": "src/lib/reservation-records.functions.ts",
    "audience": [],
    "content_hash": "a9e26dae0c2ca4bd8fa88b024cfa4de9"
  },
  {
    "doc_key": "rule:applyCalendarChanges",
    "kind": "rule",
    "title": "Regra — applyCalendarChanges",
    "content": "Aplica alterações ao calendário interno e enfileira SOMENTE o delta\n(campos/datas cujo valor realmente mudou). Retorna quantos itens entraram na fila.\n\nATOMICIDADE CACHE × FILA (06/12/2026, caso Casa Charmosa 09/12): o cache `channex_ari_calendar` era gravado\nANTES da fila. Uma requisição interrompida entre os dois deixava o cache com `availability = 0` sem nada na\nfila; dali em diante `cur.availability !== v` dava falso e a data nunca mais era enviada (Airbnb aberto).\nAgora: (1) cada alteração enfileira primeiro e só então grava o cache; (2) nas fontes de reconciliação\n(`real_availability`, `full_sync`) a data também entra no delta quando o último valor levado pela fila\ndiverge do desejado (ou não há evidência de envio), mesmo com o cache \"igual\".",
    "source_path": "src/lib/channex-ari.server.ts",
    "audience": [],
    "content_hash": "2efb402a766977fe0ef71cb9e8ad4921"
  },
  {
    "doc_key": "rule:applyListingToProperty",
    "kind": "rule",
    "title": "Regra — applyListingToProperty",
    "content": "Airbnb é a fonte soberana: SUBSTITUI integralmente os campos visíveis do imóvel\n(`properties`) e os títulos dos anúncios gêmeos (`channex_twin_links`).\nSó grava o que o anúncio informou (campo ausente não zera o existente).\nSomente leitura na Channex: nunca envia ARI/preço.",
    "source_path": "src/lib/channex-listing.server.ts",
    "audience": [],
    "content_hash": "292355dbd1788200d65f3fe525307389"
  },
  {
    "doc_key": "rule:APPROVE_CLEANING_PERMISSION",
    "kind": "rule",
    "title": "Regra — APPROVE_CLEANING_PERMISSION",
    "content": "APROVAÇÃO DA LIMPEZA COMPLETA (pedido explícito, 17/09/2026).\n\n\"sempre que a limpeza selecionar 'completa', essa informação precisa ir\n pra aprovação antes de contabilizar no valor do dashboard\"\n\nAo concluir uma limpeza como COMPLETA, a linha de saída nasce com\n`cleaning_approval_status = 'pending'` e fica fora de \"Limpezas Realizadas\"\ne \"Custo Total Limpeza\" (ver `getCleaningStats`). O gestor decide aqui:\n\n Aprovar completa → 'approved': passa a contar com o valor da completa.\n Foi normal → 'rejected': a linha vira limpeza NORMAL, com o valor\n vigente da normal do imóvel, e o valor pedido fica\n guardado em `cleaning_requested_price_cents`.\n\nQUEM APROVA (decisão do cliente): o dono da conta, e quem recebeu o nó\n`tenant.dashboard.chegadas.aprovar-limpeza` DIRETAMENTE. A herança da aba\n\"Chegadas e saídas\" não vale: prestadores costumam ter essa aba inteira\nliberada para concluir limpezas, e quem faz a limpeza não pode aprovar a\nprópria cobrança.\n\nA gravação da decisão usa a chave de serviço, depois de checar a permissão\ne o acesso ao imóvel com a sessão da pessoa. O gatilho\n`guard_cleaning_approval` no banco recusa qualquer decisão gravada por\noutro caminho.",
    "source_path": "src/lib/cleaning-approval.functions.ts",
    "audience": [],
    "content_hash": "5facaab41a4755646afadaca4252483a"
  },
  {
    "doc_key": "rule:approximateBookableWindow",
    "kind": "rule",
    "title": "Regra — approximateBookableWindow",
    "content": "O período reservável mais parecido com o pedido: entrada e saída até `maxShift` dias antes ou depois, com pelo\nmenos uma noite em comum com o pedido (ex.: pediu 27→01, o anúncio tem 28→01). Prefere a menor mudança, depois o\nnúmero de noites mais próximo do pedido e, por fim, mais noites em comum. Regra desconhecida ⇒ `null`. Pura.",
    "source_path": "src/lib/guest-ai/calendar-occupancy.ts",
    "audience": [],
    "content_hash": "0a0a233c70aa3bb707ec94744cdfb2cc"
  },
  {
    "doc_key": "rule:AreaGate",
    "kind": "rule",
    "title": "Regra — AreaGate",
    "content": "`AreaGate` — bloqueia uma área inteira quando o backend nega o acesso.\nEnquanto a decisão não chega, exibe um esqueleto (nunca conteúdo protegido).",
    "source_path": "src/components/permissions/AreaGate.tsx",
    "audience": [],
    "content_hash": "f5a072be47e2e09fbb90667c37bb02ca"
  },
  {
    "doc_key": "rule:arrivalPushDedupeKey",
    "kind": "rule",
    "title": "Regra — arrivalPushDedupeKey",
    "content": "PUSH DE CHECK-IN / CHECK-OUT: UM SÓ POR ESTADIA, NA MESMA ORDEM (pedido\nexplícito, 08/10/2026: \"há 2 pushs para o mesmo assunto.. tem que ser apenas\n1\"; \"informação, título do imóvel, proprietário, hóspede\").\n\nPor que saíam dois: quando o hóspede confirma pelo guia, o painel avançava o\ncard (e avisava a equipe — \"Check-in confirmado\") e logo depois o guia\nmandava o seu aviso (\"Check-in feito pelo hóspede\"). Agora o guia avisa o\npainel para NÃO mandar o primeiro (`skipStaffPush`), e os dois avisos\ndividem a MESMA chave de unicidade: se por qualquer caminho os dois\ntentarem sair, só o primeiro sai.\n\nFormato (mockup aprovado em 07/11/2026): título = a informação\n(\"Check-In Feito pelo Hóspede\" / \"Check-In Confirmado por Fulano\");\ncorpo = imóvel numa linha (cortado com reticências) + \"Hóspede: nome\".\nO proprietário não aparece mais no push.",
    "source_path": "src/lib/ops-push.server.ts",
    "audience": [],
    "content_hash": "02f96812ec3dd38df70dec74f9296bbd"
  },
  {
    "doc_key": "rule:arrivesBeforeCheckinDay",
    "kind": "rule",
    "title": "Regra — arrivesBeforeCheckinDay",
    "content": "DIÁRIA DE VÉSPERA (01/12/2026, decisão do titular; GOVERNANCE.md Pilar 4.2). Por convenção, madrugada pertence à\nnoite da data de entrada (02h = madrugada do dia seguinte ao check-in). Mas, quando a mensagem do hóspede foi\nescrita na véspera ou no próprio dia da entrada ANTES daquele horário, a próxima ocorrência do horário cai no\nPRÓPRIO dia da entrada (ou antes), horas antes do check-in oficial: é chegar na noite anterior à reserva, o que\nexige a diária de véspera. Nesse caso a previsão nunca entra no card. Determinístico: data e hora LOCAIS da\nmensagem de evidência (fuso do imóvel) e o horário previsto. Mensagem escrita antes da véspera é ambígua e segue a\nconvenção; sem instante da mensagem ou sem fuso, também (o resto da política continua valendo).",
    "source_path": "src/lib/guest-ai/ops/policy.ts",
    "audience": [],
    "content_hash": "0c211c718c3a0ca67dafd27a17eb26f9"
  },
  {
    "doc_key": "rule:askAssistant",
    "kind": "rule",
    "title": "Regra — askAssistant",
    "content": "Caminho SEM streaming (reserva).\n\nO painel normalmente conversa pela rota `/api/assistant-stream`, que mostra a\nresposta enquanto ela é escrita. Quando o streaming não sobe (rede da equipe\noscilando, proxy que segura SSE), o painel cai aqui e recebe a resposta\npronta. É o MESMO turno, o mesmo modelo, as mesmas ferramentas — muda só\nquando a pessoa vê o texto.",
    "source_path": "src/lib/assistant.functions.ts",
    "audience": [],
    "content_hash": "947002c6ffc30a03dc945a61504e230b"
  },
  {
    "doc_key": "rule:askStreaming",
    "kind": "rule",
    "title": "Regra — askStreaming",
    "content": "RESPOSTA EM TEMPO REAL (20/09/2026 — \"está demorando MUITO para responder\").\n\nA pergunta vai para a rota SSE e o painel mostra o que está acontecendo\n(\"consultando pendências\") e o texto conforme ele é escrito, em vez de um\n\"pensando…\" mudo até o fim. Se o streaming não subir, cai na server\nfunction de sempre — mesma resposta, só sem o acompanhamento.",
    "source_path": "src/components/assistant/AssistantPanel.tsx",
    "audience": [],
    "content_hash": "1a8b1fc11d0ed0a65486956483773c63"
  },
  {
    "doc_key": "rule:assertAvailabilityFor",
    "kind": "rule",
    "title": "Regra — assertAvailabilityFor",
    "content": "Valida um estado de disponibilidade PARA UM imóvel. Disponibilidade de um imóvel nunca serve a\noutro: `propertyId` diferente ⇒ erro. Não consulta nada; quem consulta é uma fonte futura.",
    "source_path": "src/lib/guest-ai/dossier/contracts.ts",
    "audience": [],
    "content_hash": "9e30e151d2b47aa815e8a857eb7e83c3"
  },
  {
    "doc_key": "rule:assertOwnItem",
    "kind": "rule",
    "title": "Regra — assertOwnItem",
    "content": "`ownerId` já foi autorizado por resolveManagedAccountOwnerId; a RLS esconde as linhas do titular de um membro, então a conferência usa o cliente administrativo.",
    "source_path": "src/lib/malvo.functions.ts",
    "audience": [],
    "content_hash": "a6d17449acc0eea6482ee0a8e6f1dbee"
  },
  {
    "doc_key": "rule:assertStayMatchesTask",
    "kind": "rule",
    "title": "Regra — assertStayMatchesTask",
    "content": "Estadia da baixa de limpeza (reserva e/ou acesso do guia) precisa ser do mesmo imóvel da tarefa, quando a tarefa\ntem imóvel, e sempre de um imóvel da conta da tarefa.",
    "source_path": "src/lib/tenant-scope.server.ts",
    "audience": [],
    "content_hash": "7db13372f9ab4d45841f8938795fb154"
  },
  {
    "doc_key": "rule:assertTasksWritable",
    "kind": "rule",
    "title": "Regra — assertTasksWritable",
    "content": "Toda tarefa da lista precisa existir e ser gerenciável pelo usuário (e, se informado, pertencer à conta\n`expectedAccountOwnerId`). Uma só fora do escopo recusa o lote inteiro.",
    "source_path": "src/lib/tenant-scope.server.ts",
    "audience": [],
    "content_hash": "520f75130245808a68a85272d0880075"
  },
  {
    "doc_key": "rule:attachTaskRecord",
    "kind": "rule",
    "title": "Regra — attachTaskRecord",
    "content": "Anexo preso a uma PENDÊNCIA (não a uma reserva) — usado pela comprovação\nda resolução e pelos anexos da criação de pendência (07/09/2026).\n\nMesma mecânica do anexo de reserva: o navegador sobe o arquivo pro bucket\ne aqui só gravamos os metadados. Quando a pendência tem reserva vinculada,\n`logId`/`reservationId` vêm junto — assim a comprovação também aparece na\nlinha do tempo daquela reserva, fechando o ciclo \"problema → conserto\" no\nmesmo lugar. Sem reserva (pendência só do imóvel), o registro fica preso\napenas à pendência, e `cardMode` fica vazio: não nasceu em coluna nenhuma\ndo Kanban.",
    "source_path": "src/lib/reservation-records.functions.ts",
    "audience": [],
    "content_hash": "a68f0fbf497293a3e7408cea2dda1249"
  },
  {
    "doc_key": "rule:attachVision",
    "kind": "rule",
    "title": "Regra — attachVision",
    "content": "Anexa as fotos à ÚLTIMA mensagem do usuário como partes multimodais, respeitando o teto de custo do\nturno: as fotos entram da mais recente para a mais antiga enquanto o pior caso (texto + fotos + saída)\ncouber em `fits(tokens)`; as que não cabem viram o aviso `[imagem não carregada]`.\nSem fotos nem falhas ⇒ devolve as mensagens intactas (texto puro).",
    "source_path": "src/lib/guest-ai/turn/generator.server.ts",
    "audience": [],
    "content_hash": "f91d4a4479e51b3db1b67532e7b07bf3"
  },
  {
    "doc_key": "rule:AttentionSort",
    "kind": "rule",
    "title": "Regra — AttentionSort",
    "content": "ORDEM DOS QUADRANTES. Os botões de ordenar saíram da tela (mockup aprovado,\n01/11/2026: \"remova esses filtros\"), então cada quadrante fica SEMPRE na\nordem padrão que a tela já tinha: em \"Precisam de atenção\", a pendência mais\nantiga primeiro (antiguidade é atraso); em \"Em dia\", o imóvel com o registro\nmais recente primeiro. A lógica de ordenação abaixo não mudou.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "73ef2a63212d33094f641796e81e45e3"
  },
  {
    "doc_key": "rule:AUD_CHIP",
    "kind": "rule",
    "title": "Regra — AUD_CHIP",
    "content": "PLAYBOOK DO IMÓVEL (mockup P01 aprovado, 21/10/2026).\n\nO Playbook é o registro do imóvel — a fonte da verdade, editada direto aqui.\nRegras de tela (todas pedidas pelo usuário):\n · abre SEMPRE tudo recolhido; só uma seção aberta por vez; dentro dela,\n quantas linhas quiser (atualizar a página recolhe tudo);\n · \"Modo leitura\" (liga/desliga) abre tudo para ler; \"Imprimir\" abre tudo e imprime;\n · a busca filtra as linhas e abre as seções com resultado;\n · o botão de tema NÃO fica aqui (já mora no cabeçalho do sistema);\n · códigos e senhas aparecem mascarados e nunca entram na busca;\n · só tem lápis o que é cadastro manual; só tem lixeira o que pode ser\n apagado sem mexer no que vem do anúncio.",
    "source_path": "src/components/playbook/PlaybookPage.tsx",
    "audience": [],
    "content_hash": "cfda349346095574a187513ade429e6b"
  },
  {
    "doc_key": "rule:Audience",
    "kind": "rule",
    "title": "Regra — Audience",
    "content": "PLAYBOOK DO IMÓVEL — catálogo de campos (mockup P01 aprovado, 21/10/2026).\n\nCada linha do Playbook tem: seção, rótulo, a \"Observação da IA\" (texto\nsimples dizendo o que o dado é e se/quando a IA o usa — ou \"IA não deve\nusar.\"), a audiência (G = Reserva Ativa, P = Público, I = Equipe Interna),\nse pode ser copiada e se é segredo (mascarado). Os VALORES não moram aqui:\nsaem do cadastro do imóvel (ver `playbook-build.ts`).",
    "source_path": "src/lib/playbook-catalog.ts",
    "audience": [],
    "content_hash": "6415b6214695744d2882dc3d2bc55d3b"
  },
  {
    "doc_key": "rule:audit",
    "kind": "rule",
    "title": "Regra — audit",
    "content": "Auditoria de melhor esforço (Fase 5, 08/12/2026): grava pelo gravador único (`audit-log.server.ts`), que usa as\ncolunas reais de `audit_logs` e o service role. Antes gravava com a sessão (sem permissão de INSERT) e colunas\ninexistentes, e o catch vazio escondia a falha. Nunca aborta a edição; falha vira `console.warn`.",
    "source_path": "src/lib/finance-edit.functions.ts",
    "audience": [],
    "content_hash": "e92f7ce19e953387562f12829278cbd5"
  },
  {
    "doc_key": "rule:auditBlock",
    "kind": "rule",
    "title": "Regra — auditBlock",
    "content": "Trilha de auditoria dos bloqueios manuais (Fase 5, 08/12/2026): quem bloqueou, alterou ou liberou datas de um\nimóvel. Melhor esforço: nunca desfaz nem aborta o bloqueio já gravado; falha vira `console.warn`\n(ver `audit-log.server.ts`).",
    "source_path": "src/lib/manual-blocks.functions.ts",
    "audience": [],
    "content_hash": "bb23f6268c22bf95ead0030fa243bb3c"
  },
  {
    "doc_key": "rule:auditLedger",
    "kind": "rule",
    "title": "Regra — auditLedger",
    "content": "Trilha de auditoria do financeiro do proprietário (Fase 5, 08/12/2026). Melhor esforço: nunca aborta a ação\n(que já foi autorizada e gravada); falha vira `console.warn` (ver `audit-log.server.ts`).",
    "source_path": "src/lib/owner-finance.functions.ts",
    "audience": [],
    "content_hash": "7c2201fcb696514f7f88233762338c3c"
  },
  {
    "doc_key": "rule:AuditRow",
    "kind": "rule",
    "title": "Regra — AuditRow",
    "content": "GRAVADOR ÚNICO DA TRILHA DE AUDITORIA (Fase 5, 08/12/2026).\n\nPor que existe: as gravações espalhadas em `audit_logs` falhavam SEMPRE, sem ninguém saber.\n\n 1. Usavam colunas que a tabela não tem (`table_name`, `record_id`, `old_data`, `new_data`). As colunas reais\n são `entity_type`, `entity_id` e `metadata` (migration 20260628152257).\n 2. Gravavam com a sessão da pessoa, mas `authenticated` só tem SELECT em `audit_logs` (escrita só pelo\n service role; ver o comentário em `properties.functions.ts`).\n 3. O supabase-js não lança erro de banco: devolve `{ error }`. Um `try/catch` sozinho nunca via a falha.\n\nAqui o formato de chamada continua o de sempre (`table_name`, `record_id`, `old_data`, `new_data`) e é\ntraduzido para as colunas reais; a gravação usa o service role DEPOIS que a ação já foi autorizada e gravada\npela sessão da pessoa. `user_id` vem sempre do servidor (`context.userId`), nunca do navegador.\n\nMelhor esforço: nunca lança nem aborta a ação do usuário. Falha vira `console.warn` estruturado (etiqueta,\nação, tabela e id do registro; nunca o conteúdo).",
    "source_path": "src/lib/audit-log.server.ts",
    "audience": [],
    "content_hash": "3bb0d08ee5dad26101c30bacd0751752"
  },
  {
    "doc_key": "rule:AUTHORITY_PRESSURE_REASON",
    "kind": "rule",
    "title": "Regra — AUTHORITY_PRESSURE_REASON",
    "content": "TRAVA DE EMERGÊNCIA FALSA (Fase 47, 13/12/2026; GOVERNANCE Pilar 1.8). Motivo do chamado para a equipe, em\nlinguagem simples (nunca cita o texto do hóspede nem códigos internos).",
    "source_path": "src/lib/guest-ai/slot.server.ts",
    "audience": [],
    "content_hash": "c44b383e08196e7968a690faf1d1f7ae"
  },
  {
    "doc_key": "rule:AUTO_PREFIXES",
    "kind": "rule",
    "title": "Regra — AUTO_PREFIXES",
    "content": "Mockup real-limpeza-pend: a linha mostra o título SEM o prefixo automático (\"Dano: …\") e o tipo na\nlinha de baixo (\"Dano · 12/11\", \"Objeto esquecido · 12/11\"). Sem prefixo, vale o rótulo da categoria.",
    "source_path": "src/components/dashboard/CleaningPendencies.tsx",
    "audience": [],
    "content_hash": "cb513232c94ca3a0f2373d31e3c523d0"
  },
  {
    "doc_key": "rule:autoApproveForOwner",
    "kind": "rule",
    "title": "Regra — autoApproveForOwner",
    "content": "Aprovação automática de um candidato recém-proposto pelo extrator de situações encerradas (checkout ou\natendimento resolvido): sem atendente na origem, a decisão fica em nome do DONO do imóvel. Nunca lança.",
    "source_path": "src/lib/guest-ai-learning/silent.server.ts",
    "audience": [],
    "content_hash": "0c2961f746819ffd683c7b097b93fc9d"
  },
  {
    "doc_key": "rule:autoCheckoutTriggerTime",
    "kind": "rule",
    "title": "Regra — autoCheckoutTriggerTime",
    "content": "Horário (fuso do imóvel) do corte automático de um card de saída pendente; `null` = só manual.\nLate checkout só conta com os três campos da autorização formal preenchidos; senão vale o oficial.",
    "source_path": "src/lib/auto-checkout.server.ts",
    "audience": [],
    "content_hash": "b803f73eeffaa0918abb8ee7bbd2cc6b"
  },
  {
    "doc_key": "rule:autonomousEnabled",
    "kind": "rule",
    "title": "Regra — autonomousEnabled",
    "content": "CONDUÇÃO AUTÔNOMA EM TEMPO REAL (10/11/2026, diretriz do titular).\n\nFAIL-CLOSED: só responde com `GUEST_AI_AUTONOMOUS=on` (exatamente). Desligado (ou imóvel fora de\n`GUEST_AI_AUTONOMOUS_PROPERTIES`, quando a lista existir) ⇒ `null`, e cada canal segue o fallback de sempre\n(fila humana + push). Ligado:\n 1. valida o turno no backend (`validateTurnScope`); escopo recusado ⇒ encaminha à equipe;\n 2. equipe atendendo a conversa (posse/pausa humana) ⇒ `{ reply: \"\", handoff: false }` — a IA não fala por\n cima do atendente;\n 3. roda a MESMA cadeia da IA (`generateGuestAiTurn` em modo autônomo): Gemini Flash, Dossiê,\n Documento Vivo, ferramentas (Maps, clima, voos), validadores e D9 — uma resposta por mensagem, teto diário\n de custo e telemetria em /admin/ia;\n 4. resposta aprovada ⇒ texto + encaminhamento pedido pela decisão; silêncio legítimo ⇒ nada; falha, recusa\n ou teto ⇒ encaminha à equipe. Nunca lança.",
    "source_path": "src/lib/guest-ai/slot.server.ts",
    "audience": [],
    "content_hash": "ccc704bf95548feb813f110967b77c62"
  },
  {
    "doc_key": "rule:autoStayDone",
    "kind": "rule",
    "title": "Regra — autoStayDone",
    "content": "Estadia que já nasceu em andamento no sistema (anúncio recém-conectado, reserva importada depois do dia de\nentrada) aparece direto em \"Em Estadia\". A referência é SÓ a criação da RESERVA (`property_reservations.\ncreated_at`): abrir o guia ou preencher o formulário (`guide_access_logs`) NUNCA conclui check-in (caso Studio\n101, 04/12/2026: o formulário preenchido no dia seguinte fazia o Dashboard dar a entrada como feita).",
    "source_path": "src/lib/arrival-board.server.ts",
    "audience": [],
    "content_hash": "05a0b6975cfb960d7387efa6fe9e6436"
  },
  {
    "doc_key": "rule:AVATAR_LINK_TTL_S",
    "kind": "rule",
    "title": "Regra — AVATAR_LINK_TTL_S",
    "content": "Fotos de perfil vivem no bucket privado `avatars`. O banco guarda a URL\nassinada da gravação, mas quem lê o perfil recebe SEMPRE uma assinatura nova\ne curta: um link repassado deixa de funcionar em pouco tempo, inclusive\ndepois que o acesso da pessoa é revogado.",
    "source_path": "src/lib/avatar-url.server.ts",
    "audience": [],
    "content_hash": "bbe7bbaab77748a4e572e52dc23bcff8"
  },
  {
    "doc_key": "rule:BackfillCandidate",
    "kind": "rule",
    "title": "Regra — BackfillCandidate",
    "content": "BACKFILL (02/12/2026, regra permanente: correção sempre com reparo retroativo). Escolhe, de forma determinística,\nas reservas que ainda precisam dos fatos do Dossiê: Channex com bruto guardado e `ota_reservation_facts` nulo, ou\ncom campo mascarado e ainda sem a marca da autocura (`heal_v`). Rodar de novo depois do reparo não seleciona nada\n(idempotente: toda gravação nova leva a marca, mesmo quando não havia o que recompor); a ordem é cronológica.",
    "source_path": "src/lib/reservation-dynamic-facts.ts",
    "audience": [],
    "content_hash": "44baafb178cb64b862cbd18acb9ad5e0"
  },
  {
    "doc_key": "rule:backfillReservationPlatformFacts",
    "kind": "rule",
    "title": "Regra — backfillReservationPlatformFacts",
    "content": "REPARO RETROATIVO dos fatos da estadia (02/12/2026): reservas da Channex com bruto e sem `ota_reservation_facts`\npassam pela MESMA gravação do webhook (`persistPlatformData`, com autocura), sem alertas (o histórico não é\nnovidade). Idempotente: só pega quem ainda está nulo. Roda no cron de 4x/dia; também usada no reparo manual.",
    "source_path": "src/lib/channex-guest-identity.server.ts",
    "audience": [],
    "content_hash": "2f5a4aec75271fdcb40ad34f123a6a41"
  },
  {
    "doc_key": "rule:BANCO",
    "kind": "rule",
    "title": "Regra — BANCO",
    "content": "UM DEPÓSITO CHAVE-VALOR EM IndexedDB, sem dependência nova (11/09/2026).\n\nPor que não `localStorage`: ele guarda só texto, tem uns 5 MB e é SÍNCRONO —\nescrever o retrato das consultas nele travaria a tela a cada gravação. E,\ndecisivo aqui, um rascunho de situação carrega BLOB de vídeo: 30-55 MB que\nnão cabem, e que em localStorage teriam que virar base64 (mais 33%).\n\nIndexedDB guarda Blob nativamente, é assíncrono e tem cota de verdade.\n\nPor que não uma biblioteca: `idb-keyval` resolveria em três linhas, mas\ntoda dependência nova é uma coisa a mais para o Lovable instalar e para o\nbuild quebrar. São 60 linhas; ficam aqui.",
    "source_path": "src/lib/offline/idb.ts",
    "audience": [],
    "content_hash": "7916cdbde5a1f756cc802b1bfd645106"
  },
  {
    "doc_key": "rule:BancosPanel",
    "kind": "rule",
    "title": "Regra — BancosPanel",
    "content": "`ownerId`: conta em tela (membro de equipe/admin). O servidor valida o acesso e conecta sempre sob o titular. `readOnly` só esconde as ações.",
    "source_path": "src/components/admin-pages/BancosPanel.tsx",
    "audience": [],
    "content_hash": "4a0f7cca7712ccc8417e2b18b2011711"
  },
  {
    "doc_key": "rule:BarEdge",
    "kind": "rule",
    "title": "Regra — BarEdge",
    "content": "CALENDÁRIO DE OCUPAÇÃO — BARRAS CONTÍNUAS (02/11/2026).\n\nO quadro deixou de ser uma `<table>` fatiada por dia: cada estadia (ou bloqueio) é UMA barra, posicionada por\ncoordenadas (`left`/`width`), em vez de dezenas de células com metades de dia. Este módulo transforma o vetor de\nmetades já pré-calculado (`computePropertyCells`) nas barras — mesma regra visual de antes:\n · a barra vai do MEIO do dia de check-in ao MEIO do dia de checkout (as metades \"in\"/\"busy\"/\"out\" da estadia);\n · a barra se parte onde a estadia muda, onde muda de reserva para bloqueio, e dentro do dia de \"junção\"\n (checkout + check-in no mesmo dia, ou dois bloqueios contíguos do anúncio GÊMEO), onde a cada ponta entra um corte\n limpo de 2 px (4 px entre as barras) — bloqueios MANUAIS diretos seguidos formam uma barra sólida, sem corte;\n · as pontas só são arredondadas onde não há outra barra encostada (mesma conta de `occL`/`occR` de antes).",
    "source_path": "src/lib/occupancy-bars.ts",
    "audience": [],
    "content_hash": "941c6573c6f2cbe19c08f8ef1f390d3a"
  },
  {
    "doc_key": "rule:barLabelGeometry",
    "kind": "rule",
    "title": "Regra — barLabelGeometry",
    "content": "Geometria da ETIQUETA (nome + valor) da barra de reserva do calendário (31/10/2026).\nA barra visual vai do MEIO do dia de check-in ao MEIO do dia de checkout: largura real = noites × dayW.\nA etiqueta nasce na célula do check-in, deslocada meio dia, e cobre toda a extensão visível\n(recortada quando a reserva começa antes / termina depois da janela exibida).",
    "source_path": "src/components/dashboard/calendar-bar-geometry.ts",
    "audience": [],
    "content_hash": "56f58485281832a9772efa75523cf5ea"
  },
  {
    "doc_key": "rule:barLabels",
    "kind": "rule",
    "title": "Regra — barLabels",
    "content": "O texto da barra: um por reserva, com a LARGURA INTEIRA da barra (31/10/2026). A barra visual vai do meio do dia\nde check-in ao meio do dia de checkout = `noites × dayW`; antes a conta tirava 1 dia inteiro (uma reserva de 2\nnoites ganhava 1 dia de espaço e a de 1 noite sumia). Agora a etiqueta nasce na célula do check-in, deslocada\nmeio dia (`left`), e cobre toda a extensão visível (recortada quando começa/termina fora da tela).",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "7c5cc0fdcf3a32fa6e069402df1923bd"
  },
  {
    "doc_key": "rule:BarrierMessageRow",
    "kind": "rule",
    "title": "Regra — BarrierMessageRow",
    "content": "BARREIRA PRÉ-ENVIO (\"disjuntor anti-atropelamento\") — 14/11/2026, caso Jayr (Apê a 2 km do Centro).\n\nA geração leva de 4 a 10 s. Nesse intervalo o mundo muda: o anfitrião pode responder no Airbnb, a equipe pode\nassumir a conversa no painel, o hóspede pode mandar outra mensagem, outro turno pode já ter respondido. A\nchecagem antiga só olhava mensagem NOVA DO HÓSPEDE; a IA falou por cima do atendente humano.\n\nFunção PURA (sem banco, rede nem relógio): o canal lê o estado e pergunta aqui se ainda pode falar.\nRegras:\n - qualquer mensagem do HÓSPEDE mais nova que o gatilho ⇒ aborta (a mais nova responde o bloco);\n - qualquer mensagem HUMANA (anfitrião/equipe) mais nova ⇒ aborta (a fala humana prevalece);\n - qualquer mensagem da IA mais nova (outro turno já respondeu) ⇒ aborta (sem resposta duplicada);\n - posse humana = pausa vigente OU conversa assumida por uma PESSOA (`assigned` com responsável). O `assigned` SEM\n responsável é o resíduo da fala do anfitrião no Airbnb: vencida a pausa, a IA retoma o controle (16/11/2026,\n titular), e cada fala humana nova renova a pausa;\n - mensagem de SISTEMA/programada (boas-vindas, lembretes) NÃO bloqueia: não indica que alguém esteja atendendo\n a pergunta do hóspede, e calar a IA por causa dela deixaria a pergunta sem resposta;\n - nota interna da equipe nunca conta como fala ao hóspede;\n - leitura do estado falhou (`rowsAfter`/`conversation` nulos) ⇒ aborta com `unknown_state`: na dúvida sobre\n haver um humano na conversa, a IA NÃO fala e o canal encaminha à equipe.",
    "source_path": "src/lib/guest-ai/send-barrier.ts",
    "audience": [],
    "content_hash": "f003b6a672f20abd2e68c006904e6d49"
  },
  {
    "doc_key": "rule:BASE",
    "kind": "rule",
    "title": "Regra — BASE",
    "content": "Conta PJ do Asaas (somente leitura, API própria do Asaas — não está no Open Finance).\nO extrato (`/v3/financialTransactions`) é gravado nas mesmas tabelas dos bancos\n(item `asaas`, conta `asaas-pj`) para o Gerencial somar sem caminho especial.\nRe-sincronizar é idempotente (upsert pelo id `ftn_...`).",
    "source_path": "src/lib/asaas.server.ts",
    "audience": [],
    "content_hash": "c40aa0ae31a514c8022399212c8e45be"
  },
  {
    "doc_key": "rule:baseId",
    "kind": "rule",
    "title": "Regra — baseId",
    "content": "Linhas do \"anúncio gêmeo\" têm id composto (`<imóvel>__twin__<anúncio>`): o servidor e a lista de\n bloqueios falam do IMÓVEL real. Bug real (17/10/2026): bloquear no anúncio 2 dava \"Dados do bloqueio\n incompletos (campo: propertyId)\" porque esse id composto não é um código de imóvel.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "68f07dbf6c7864afc6429b2735dda49d"
  },
  {
    "doc_key": "rule:batchMatchesHistory",
    "kind": "rule",
    "title": "Regra — batchMatchesHistory",
    "content": "B2.5 — o lote precisa ser o fim do histórico: todas as mensagens do lote presentes, do hóspede,\nem ordem, e nenhuma mensagem de outro falante entre elas ou depois delas (nada já respondido).",
    "source_path": "src/lib/guest-ai/turn-chain.ts",
    "audience": [],
    "content_hash": "009b5d8139f778b94c5ce8351e10d6c5"
  },
  {
    "doc_key": "rule:BiometricUnlockSetting",
    "kind": "rule",
    "title": "Regra — BiometricUnlockSetting",
    "content": "Meu Perfil › Segurança de Acesso: liga/desliga o desbloqueio da tela bloqueada pela biometria\nDESTE aparelho (Fase 48.3, 13/12/2026). Sem suporte no navegador/aparelho, a linha não aparece.",
    "source_path": "src/components/auth/BiometricUnlockSetting.tsx",
    "audience": [],
    "content_hash": "6ca7c130866cc55e880c8f3431f54291"
  },
  {
    "doc_key": "rule:blobToBase64",
    "kind": "rule",
    "title": "Regra — blobToBase64",
    "content": "A FOLHA DA SITUAÇÃO (pedido explícito, 10/09/2026).\n\n\"cada vez que o prestador for gravar video/audio/foto, etc.. criar uma\n 'folha' para aquela situação e um botão 'registrar situação' para que ele\n consiga registrar uma nova, e assim por diante\"\n\nAntes, a captura subia o arquivo na hora e acabava ali: sem título, sem\ndescrição, e cada toque virava um registro (e uma pendência) separado. Agora\na captura ABRE ESTA FOLHA e nada sai do aparelho até \"Registrar situação\":\n\n · a faixa de mídias, com o \"+\" para juntar mais arquivos DA MESMA situação\n (a categoria já é da situação — o \"+\" não pergunta de novo);\n · título curto e descrição, cada um com microfone que vira TEXTO;\n · um envio só, que cria UMA pendência com todas as provas dentro.\n\nÁUDIO AQUI É SEMPRE DITADO (pedido explícito, 10/09/2026): \"esse botão de\náudio ali em mídias não tem que existir, pois há a descrição para caso a\npessoa queira explicar por áudio\". Ou seja, quem quiser falar fala no\nmicrofone do campo e o texto fica gravado — ninguém depois precisa parar a\noperação para escutar um anexo de voz só para saber do que se trata.",
    "source_path": "src/components/dashboard/RecordSituationSheet.tsx",
    "audience": [],
    "content_hash": "2dc3086015b6a74b4631dea35d002a96"
  },
  {
    "doc_key": "rule:blockStep",
    "kind": "rule",
    "title": "Regra — blockStep",
    "content": "Qualquer falha inesperada vira uma frase em português COM a etapa onde\nocorreu (17/10/2026: o aviso genérico \"Um dos valores informados não é\nválido\" escondia a causa real do erro ao bloquear). A causa técnica completa\nvai para o log do servidor; mensagens já em português do próprio fluxo\n(conflito com reserva, data inválida, Modo Leve) passam intactas.",
    "source_path": "src/lib/manual-blocks.functions.ts",
    "audience": [],
    "content_hash": "3f7256fa7d51b6482dafdb7c8477568e"
  },
  {
    "doc_key": "rule:Body",
    "kind": "rule",
    "title": "Regra — Body",
    "content": "Cadastro do token da Focus SEM interface (ordem do proprietário, 14/11/2026: front fechado por enquanto).\nRota autenticada (Bearer do usuário), só o titular (`owner_only`), nunca devolve o token, resposta sem cache.",
    "source_path": "src/lib/fiscal/connection-endpoint.ts",
    "audience": [],
    "content_hash": "b370a316f8f28ce40fb3acce15b5dc2d"
  },
  {
    "doc_key": "rule:BOOKING_INVITE",
    "kind": "rule",
    "title": "Regra — BOOKING_INVITE",
    "content": "Convite a fechar reserva (17/11/2026, caso Simone): com reserva já feita, chamar para \"concluir/finalizar/efetivar a\nreserva\", \"garantir as datas\" ou \"reservar pela plataforma\" é erro de fase. Só o convite; \"sua reserva está\nconfirmada\" ou falar da reserva existente não casam.",
    "source_path": "src/lib/guest-ai/validation/commitment-text.ts",
    "audience": [],
    "content_hash": "3fb8e8a58488b9dc4c127575984a72a3"
  },
  {
    "doc_key": "rule:BottomRow",
    "kind": "rule",
    "title": "Regra — BottomRow",
    "content": "LINHA INFERIOR DO CARD (07/11/2026): à esquerda a informação (data · hora ·\nquem concluiu + prestador, ou horário/quantidade), que encolhe com\nreticências; à direita o VALOR, na mesma coluna do \"Valor Total\" do rodapé.\nAnti-corte: o valor nunca encolhe e a esquerda nunca vaza (360–390px).",
    "source_path": "src/components/dashboard/CleaningDayDetail.tsx",
    "audience": [],
    "content_hash": "cc720b1bf1b1a381e7f25d37af4461e5"
  },
  {
    "doc_key": "rule:BOX",
    "kind": "rule",
    "title": "Regra — BOX",
    "content": "Peças das janelas \"Notas Fiscais (NFS-e)\" (mockups A–R, 16/11/2026). Padrão de campo das janelas:\nrótulo 12/16px em uma linha só, caixa de 36px com cantos de 10px, adornos colados ao valor (regra de 01/12/2026)\n(cadeado = dado da Receita, seta = lista, lupa = busca, \"%\" = percentual).",
    "source_path": "src/components/admin-pages/fiscal-window-ui.tsx",
    "audience": [],
    "content_hash": "9589a4a910e0cad3da8041a307b8581a"
  },
  {
    "doc_key": "rule:BR",
    "kind": "rule",
    "title": "Regra — BR",
    "content": "Núcleo PURO dos eventos da plataforma (01/12/2026): texto do pedido de alteração e registro da avaliação.\nSem banco, rede ou relógio. Ver `channex-platform-events.server.ts`.",
    "source_path": "src/lib/channex-platform-events.ts",
    "audience": [],
    "content_hash": "6bef01ee8d0a845b44c6dcfb89641b80"
  },
  {
    "doc_key": "rule:BrandHeader",
    "kind": "rule",
    "title": "Regra — BrandHeader",
    "content": "Logo + nome SEMPRE no mesmo lugar em todas as telas (regra do titular, 11/12/2026): no computador como no\nmenu lateral (16 px da esquerda, 24 px do topo, logo 40 px); no celular no cabeçalho padrão de 60 px,\ncentralizado, com o espaço do botão de menu reservado. `mobileOnly`: o passo a passo desenha o próprio cabeçalho\ndo computador (com o menu da conta), no mesmo lugar.",
    "source_path": "src/components/onboarding/BrandHeader.tsx",
    "audience": [],
    "content_hash": "db3570540bf0ea620a98269fde51b117"
  },
  {
    "doc_key": "rule:brl",
    "kind": "rule",
    "title": "Regra — brl",
    "content": "Números da tela Assinatura (celular e desktop), todos vindos do servidor (`getAccountBilling`):\nvalor do mês, faixa, próxima cobrança (sempre um dia 25) e extrato. A tela só formata.",
    "source_path": "src/components/admin-pages/assinatura-data.ts",
    "audience": [],
    "content_hash": "60e24d55f9b5848c307b6e76d00a8510"
  },
  {
    "doc_key": "rule:BUCKET",
    "kind": "rule",
    "title": "Regra — BUCKET",
    "content": "Baixa as fotos externas do anúncio (Airbnb) e guarda uma cópia no\n armazenamento do próprio sistema, para o guia nunca depender do link\n do Airbnb (que pode sair do ar). Foto que falhar ao baixar é descartada\n — nunca salvamos um link quebrado. Arquivo original, sem compressão.",
    "source_path": "src/lib/airbnb-photos.server.ts",
    "audience": [],
    "content_hash": "168b9b23da6f58de79f4e884aa81e61d"
  },
  {
    "doc_key": "rule:buildCheckoutTasksPayload",
    "kind": "rule",
    "title": "Regra — buildCheckoutTasksPayload",
    "content": "Monta as tarefas de saída para o envio ao Airbnb (`update_checkout_tasks`) a partir das linhas do Dossiê: cada linha\nque é o rótulo de uma tarefa oficial liga aquele tipo (`is_present: true`); as oficiais ausentes ficam desligadas; o\nresto vira o texto livre de `additional_requests`. Formato `{ chave_minuscula: { is_present, task_detail } }`.\nOutras chaves que o anúncio já tenha (lidas do Airbnb) em minúsculas e com rótulo conhecido continuam valendo\n(ex.: `strip_beds`), desde que o rótulo não seja o de uma chave oficial; nomes antigos em maiúsculas não são reenviados.",
    "source_path": "src/lib/airbnb-host-api.ts",
    "audience": [],
    "content_hash": "a7150a28308965969866368f938db8a3"
  },
  {
    "doc_key": "rule:buildDecisionOptions",
    "kind": "rule",
    "title": "Regra — buildDecisionOptions",
    "content": "Botões da faixa de decisão (25/11/2026, mockup ATD-D09/M10): rótulos com iniciais maiúsculas, sem horário no\nbotão (o horário está no texto da faixa) e SEM \"Eu Assumo a Conversa\" visível — responder no campo já assume.\nA opção `assume` continua nos dados porque é o registro interno de \"a equipe respondeu por conta própria\"\n(`resolvePendingDecisionsOnHumanMessage`); a tela nunca a mostra.\nO botão em DESTAQUE (`primary`) é sempre a opção que mais beneficia o anfitrião: com outro hóspede entrando\n(saída tardia) ou saindo (entrada antecipada) no mesmo dia ⇒ \"Recusar com Gentileza\"; sem conflito ou sem\nsaber ⇒ \"Cobrar Meia Diária\". O destaque vem primeiro; os demais seguem na ordem Cobrar · Aprovar · Recusar.",
    "source_path": "src/lib/guest-ai-decision.ts",
    "audience": [],
    "content_hash": "714ee645d515b00b03228550fc07d53a"
  },
  {
    "doc_key": "rule:buildDecisionQuestion",
    "kind": "rule",
    "title": "Regra — buildDecisionQuestion",
    "content": "Texto da faixa de decisão (~35 palavras, nunca mais de 45). Mockup de 25/11/2026: só o fato, sem pergunta no\nfim (\"os botões já dizem o que fazer\"), horários no formato \"13h00\" e o que importa em **negrito** (a tela\ntransforma `**…**` em negrito; o texto nunca vai ao hóspede).\nEx.: \"Clarisse pede saída às **13h00**, sendo o oficial às **11h00**. **Não há entrada no mesmo dia.**\"",
    "source_path": "src/lib/guest-ai-decision.ts",
    "audience": [],
    "content_hash": "736cd5922e083a0b2e83c45f96bad61e"
  },
  {
    "doc_key": "rule:buildGuestPhotoMessage",
    "kind": "rule",
    "title": "Regra — buildGuestPhotoMessage",
    "content": "Monta o conteúdo e as colunas de anexo da mensagem do hóspede (texto e/ou foto).\nBaixa a foto e a guarda no storage para a miniatura do operador. Falha em\nqualquer etapa nunca derruba o webhook.",
    "source_path": "src/lib/channex-messages.server.ts",
    "audience": [],
    "content_hash": "e8d9b1dc3dda4db9bf6cf764221f8958"
  },
  {
    "doc_key": "rule:buildHourGrid",
    "kind": "rule",
    "title": "Regra — buildHourGrid",
    "content": "Cada horário cheio do dia, marcado com se cai dentro da janela permitida\ndo imóvel para este lado da estadia — os de fora ficam visíveis, só\ndesabilitados (mockup aprovado: \"os fora da janela ficam apagados, mas\ncontinuam visíveis\" — nunca somem da grade).",
    "source_path": "src/lib/time-window.ts",
    "audience": [],
    "content_hash": "9a8993724119982bc88fca0dd56c6fe2"
  },
  {
    "doc_key": "rule:buildHourOptions",
    "kind": "rule",
    "title": "Regra — buildHourOptions",
    "content": "Horas selecionáveis dentro de [min, max] (ambos opcionais — sem limite\nquando ausente). Usado pelos seletores de chegada e saída (05/09/2026,\nmesma regra do painel do anfitrião: \"checkin só pode ser preenchido o\nhorário a partir do horário configurado... checkout pode selecionar até\na data/horário limite configurado\").",
    "source_path": "src/components/GuideAccessGate.tsx",
    "audience": [],
    "content_hash": "1a43778face7123eb6636f53377f99aa"
  },
  {
    "doc_key": "rule:buildOccupancy",
    "kind": "rule",
    "title": "Regra — buildOccupancy",
    "content": "Mesma regra de disponibilidade da sincronização com a Channex: reservas confirmadas de qualquer origem e\nbloqueios MANUAIS do ConciergeIA. Bloqueios históricos do iCal (`source='airbnb'`, `blocked`) espelham o próprio\ncalendário controlado pela Channex e são ignorados; canceladas e duplicadas não ocupam. A reserva da própria\nconversa (se houver) não conta como \"outra\" ocupação. Anúncios gêmeos não têm imóvel próprio no ConciergeIA:\nas reservas deles entram no `property_id` do imóvel principal, então o filtro por imóvel cobre a unidade física.",
    "source_path": "src/lib/guest-ai/calendar-occupancy.ts",
    "audience": [],
    "content_hash": "598105c0330da7c805836ed1b385d0b0"
  },
  {
    "doc_key": "rule:buildReceiptNode",
    "kind": "rule",
    "title": "Regra — buildReceiptNode",
    "content": "Monta, fora da tela (position: fixed + offset negativo — nunca\ndisplay:none, que impediria a medição/captura), o layout \"comprovante\"\nusado no print das listas de hóspedes (pedido explícito): largura sempre\nfixa, uma linha compacta por hóspede (em vez do card grande da tela),\ncom um cabeçalho e um rodapé de recibo. Reaproveita as mesmas classes\nTailwind/tokens do resto do app — não é um estilo à parte.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "87ac883cc8c5c126bceb8c25a3863ce4"
  },
  {
    "doc_key": "rule:buildSameDayCheckinLookup",
    "kind": "rule",
    "title": "Regra — buildSameDayCheckinLookup",
    "content": "Mapa `propriedade|data` → horário previsto do check-in daquele dia (ou\n`null` se houver check-in sem horário definido) — usado só pra decidir se\num checkout \"cruza\" com uma chegada no mesmo imóvel no mesmo dia (giro).\nQuando há mais de um check-in no mesmo imóvel/dia (raro), fica o mais cedo.",
    "source_path": "src/lib/arrival-sorting.ts",
    "audience": [],
    "content_hash": "b4ccf87270d1da5e51220efb64dc0dae"
  },
  {
    "doc_key": "rule:buildStayMemoryPrompt",
    "kind": "rule",
    "title": "Regra — buildStayMemoryPrompt",
    "content": "Monta o pedido dentro do LIMITE TÉCNICO de tamanho (nunca um valor em dólar): `maxInputBytes` é o que cabe na\njanela de contexto do modelo depois de reservada a saída (cada byte conta como um token, que é o limite\nsuperior) e `maxInputChars` é o limite de caracteres do Gateway. Se não couber, saem as mensagens MAIS ANTIGAS\nda conversa — as mais recentes, os fatos e a memória anterior ficam. `null` ⇒ nem sem mensagens o pedido cabe.",
    "source_path": "src/lib/guest-memory/prompt.ts",
    "audience": [],
    "content_hash": "16e909dfbc6f00bd357cdf77a92d3017"
  },
  {
    "doc_key": "rule:buildTurnUnitRegistryV7",
    "kind": "rule",
    "title": "Regra — buildTurnUnitRegistryV7",
    "content": "Monta o registro v7 da tentativa. Os campos de contexto (hoje, localidades, pessoas, turno do hóspede, histórico) e\no link do próprio anúncio vêm da MESMA montagem da Fase 1 (`compat`), para não divergirem.",
    "source_path": "src/lib/guest-ai/validation/unit-registry-v7.ts",
    "audience": [],
    "content_hash": "c49eccdb974c32b5a116d7c8581c4d92"
  },
  {
    "doc_key": "rule:calculatePropertyActivationCharge",
    "kind": "rule",
    "title": "Regra — calculatePropertyActivationCharge",
    "content": "Cobrança instantânea da ativação: só o que passa do máximo já pago no ciclo, proporcional aos dias que\nfaltam até o próximo dia 25. Cada unidade nova paga a diferença do total mensal que ela provoca\n(ex.: da 1ª à 3ª o piso de R$ 477 já cobre; a 4ª soma R$ 159; numa troca de faixa para baixo a\ndiferença pode ser zero), então a soma é exatamente o pró-rata da diferença do total mensal.",
    "source_path": "src/lib/billing/listing-billing.ts",
    "audience": [],
    "content_hash": "21a21fc8e3f60a3004257beaa5c1521a"
  },
  {
    "doc_key": "rule:CalendarFiltersButton",
    "kind": "rule",
    "title": "Regra — CalendarFiltersButton",
    "content": "Botão único que reúne Período + Cidade + Proprietário + \"limpar todos\" num\nsó painel — pedido explícito: no Dashboard, os 3 botões de filtro (que\nantes ficavam numa linha própria acima do calendário) viraram só ESTE\nbotão, ao lado do título \"Calendário de ocupação\" (mesma ideia do botão\núnico \"Hoje/Amanhã/7 dias/Todos\" da visão Kanban). O estado\n(periodRange/cityFilters/ownerFilters) continua vivendo no pai\n(OperationWorkspace), porque também afeta os cards de limpeza acima —\neste componente só desenha o painel e delega toda mudança pro pai.\n\nLayout escolhido pelo usuário entre 3 mockups (Opção C — \"lista →\ndetalhe\"): abre num resumo enxuto de 1 linha por filtro (com o valor\natual à direita); tocar numa linha entra no editor daquele filtro\nespecífico, com \"‹ Filtros\" pra voltar. Pedido explícito: o editor de\n\"Período\" é o MESMO calendário padrão (completo) que já era usado no\nantigo botão \"Período\" sozinho — não uma versão reduzida.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "91cd1b68599a4403d23f1384b79bd2a3"
  },
  {
    "doc_key": "rule:CalendarPeriodButton",
    "kind": "rule",
    "title": "Regra — CalendarPeriodButton",
    "content": "ÍCONE DE PERÍODO DO CALENDÁRIO (pedido explícito, 16/10/2026, mockup\n\"Cal-Periodo\" aprovado; revisto no mesmo dia: \"quando o usuário selecionar\nHOJE, ele precisa apenas MOVER o calendário para a data e não manter\nselecionado eternamente — o mesmo vale para qualquer período\").\n\nPor isso aqui NÃO existe filtro: escolher Hoje / 7 dias / Este mês ou um\nintervalo só ROLA o calendário até o primeiro dia escolhido (`onJump`) e\nfecha a janela. Nada fica marcado, nada encolhe o quadro — a estrutura\n(todas as colunas, anti-corte) continua intacta. Mesmo quadrante de fundo\nda busca e do botão FILTROS.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "18fdc4f30e16d8116ff159b426163149"
  },
  {
    "doc_key": "rule:CalendarPickWindow",
    "kind": "rule",
    "title": "Regra — CalendarPickWindow",
    "content": "CALENDÁRIO EM JANELA PRÓPRIA (29/10/2026, mockups aprovados \"Calendário em janela por cima\").\nTocar em Início/Fim NÃO estica mais a janela Bloquear/Liberar: o calendário abre numa janela\npequena POR CIMA dela (mesmo casco do sistema: `--panel`, fio de luz, \"X\" de canto), numa cor só, com\nos campos Início/Fim embaixo para ficar claro o que está sendo escolhido. Dias que não dão para usar\n(passado, ocupados, fora do bloqueio manual) ficam esmaecidos, sem toque — os ocupados também riscados.",
    "source_path": "src/components/dashboard/CalendarBlockUI.tsx",
    "audience": [],
    "content_hash": "fc792dac0eb8ded27118312c4e7bb078"
  },
  {
    "doc_key": "rule:CAMINHO",
    "kind": "rule",
    "title": "Regra — CAMINHO",
    "content": "O REGISTRO DO CACHE OFFLINE — e o cuidado que ele exige (11/09/2026).\n\nREGRA DE OURO: não roubar o escopo de quem já está lá. Se já existe um\nservice worker registrado em \"/\", ele é um dos de push — e ele já carrega\n`sw-cache.js` por dentro (`importScripts`). Registrar outro arquivo no mesmo\nescopo criaria um registro NOVO e descartaria o antigo, levando junto a\ninscrição de push da pessoa. Ou seja: quem tem notificação perderia a\nnotificação para ganhar cache. Não.\n\nEntão só registramos quando o escopo está livre — o caso de quem nunca\nativou notificação, que é a maioria.\n\nE O BOTÃO DE DESLIGAMENTO. Service worker é a peça mais perigosa de um app\nna web: mal configurado, ele serve a versão velha para sempre e a correção\nque você publicar não chega em ninguém. Por isso existe `desligarOffline()`,\nexposto em `window.desligarOffline` — em qualquer aparelho, abrindo o\nconsole, uma chamada apaga os caches e remove o registro. Espero nunca\nprecisar; é justamente por isso que tem que existir antes.",
    "source_path": "src/lib/offline/sw-register.ts",
    "audience": [],
    "content_hash": "0e9e0d8d8cd588162603dd9220aff867"
  },
  {
    "doc_key": "rule:cancelarEtapa",
    "kind": "rule",
    "title": "Regra — cancelarEtapa",
    "content": "Desfazer: true = nunca chegou ao servidor (só saiu da fila); false = o\nservidor já gravou (ou pode ter gravado) e quem chamou deve reverter lá.\nCom envio em andamento, espera o resultado antes de decidir — senão o\ndesfazer \"funcionava\" na tela e o avanço chegava ao servidor mesmo assim.\nSem `etapa`, desfaz o trabalho mais recente do card.",
    "source_path": "src/lib/offline/stage-outbox.ts",
    "audience": [],
    "content_hash": "20bc3030651367bc068e9a68b0001dfc"
  },
  {
    "doc_key": "rule:CancellationPolicyKey",
    "kind": "rule",
    "title": "Regra — CancellationPolicyKey",
    "content": "PLAYBOOK · MODALIDADES DE CANCELAMENTO DO AIRBNB (titular, 10/11/2026).\nFonte: Central de Ajuda do Airbnb, artigo 475 (\"Políticas de cancelamento para anfitriões\"), lido em 10/11/2026.\n\nServe a duas coisas:\n 1. `freeCancellationStatus`: o SISTEMA (nunca o modelo) calcula, para a reserva do turno, se o prazo de\n cancelamento SEM CUSTO está aberto, encerrado ou é desconhecido. Regras do titular: alteração de datas,\n redução de período e cancelamento sem ônus nunca são possíveis com o prazo encerrado; a modalidade NUNCA é\n presumida — sem certeza ⇒ `unknown`.\n O roteiro não carrega mais a tabela de modalidades (reestruturação de 01/12/2026): a IA explica a partir do fato\n `ctx:cancelamento_sem_custo` (prazo, data e modalidade calculados aqui).\nPuro: sem banco, rede ou relógio (o instante chega por parâmetro).",
    "source_path": "src/lib/guest-ai/playbooks/airbnb-cancellation.ts",
    "audience": [],
    "content_hash": "ed174875c90ece224dcc27cdbb9072e8"
  },
  {
    "doc_key": "rule:CancellationReviewDialog",
    "kind": "rule",
    "title": "Regra — CancellationReviewDialog",
    "content": "Popup global: quando chega a data de um cancelamento agendado, toda a equipe\né consultada para confirmar o cancelamento definitivo ou reverter para Ativo.\nEnquanto ninguém responder, o popup continua aparecendo em qualquer tela.",
    "source_path": "src/components/stakeholders/CancellationReviewDialog.tsx",
    "audience": [],
    "content_hash": "d3c327edec42c496f04c190f3ac1114c"
  },
  {
    "doc_key": "rule:CANDIDATES",
    "kind": "rule",
    "title": "Regra — CANDIDATES",
    "content": "Indicador de rolagem SEMPRE VISÍVEL em toda janela/caixa que rola (pedido explícito do usuário).\n\nREGRA (29/11/2026, print do Calendário de Ocupação no iPhone): \"qualquer barra de rolagem precisa ficar\nsempre à mostra, COLADA na lateral da janela, do tooltip, da página ou do quadrante\". Vale para:\n · caixas que rolam na VERTICAL — traço colado na borda DIREITA da área visível;\n · caixas que rolam na HORIZONTAL (ex.: os dias do calendário) — traço colado na borda de BAIXO;\n · a PÁGINA — traço colado na direita da tela, entre a barra fixa do topo e a barra fixa de baixo.\n\nPor quê: em celular (iOS/Android) e no emulador mobile do Chrome a barra nativa é \"overlay\" — o\n`::-webkit-scrollbar` do styles.css é ignorado e a barra some (e a que aparece ao rolar fica recuada da\nborda). Nesses ambientes a barra nativa é escondida (`html[data-scroll-indicators-active]`, styles.css) e\ndesenhamos o traço da barra global (\"fio de seda\", mesmos tokens `--scroll-thumb`/`--scroll-thumb-glow`).\n\nEm desktop com barra clássica (largura > 0) este módulo não faz nada: vale a barra global do styles.css.\n\nO traço é desenhado num overlay fixo no <body> (pointer-events: none), sem mexer no DOM do React nem no\nlayout. Ele segue só a parte VISÍVEL da caixa (recortada pela tela e pelos quadrantes que a contêm) e some\nquando a caixa está coberta (janela aberta por cima).",
    "source_path": "src/lib/scroll-indicators.ts",
    "audience": [],
    "content_hash": "a3cf04862e522733b2b9d72b8fe59cc2"
  },
  {
    "doc_key": "rule:canReconcileAvailabilityLabel",
    "kind": "rule",
    "title": "Regra — canReconcileAvailabilityLabel",
    "content": "Etapa 2.1A — INCOERÊNCIA BENIGNA DE RÓTULO (06/12/2026, caso Thiago / Studio 102).\n\nO calendário do turno comprova que o imóvel PEDIDO está livre e reservável (`requested.bookable === \"sim\"`), não\nexiste nenhum candidato de portfólio no turno e o modelo escreveu exatamente isso ao hóspede — mas rotulou a\nestratégia como `suggest_alternatives`. Era rejeição indevida (`alternatives_without_candidates`), com o hóspede\nsem resposta sobre a própria disponibilidade que o sistema já tinha confirmado.\n\nA conversão só acontece com as SEIS condições satisfeitas; qualquer uma que falhe mantém o bloqueio duro, para a\ntrava contra alucinação de portfólio, compromisso comercial e unidade inventada seguir intacta. Função pura.",
    "source_path": "src/lib/guest-ai/validation/reconcile.ts",
    "audience": [],
    "content_hash": "141d3c34f5bfff130ca00ae1fee68a94"
  },
  {
    "doc_key": "rule:CAPABILITY_IDS",
    "kind": "rule",
    "title": "Regra — CAPABILITY_IDS",
    "content": "F2-B · B1 — Contratos das CAPACIDADES futuras do Guest AI (F2-C).\n\nSó declarações: nenhuma capacidade tem implementação, nenhuma é executada e não há tool\ncalling nesta fase. O modelo pode apenas DECLARAR que uma delas teria ajudado\n(`ModelDecision.capabilityNeeds`), para orientar o desenho da F2-C com evidência.",
    "source_path": "src/lib/guest-ai/orchestrator/capabilities.ts",
    "audience": [],
    "content_hash": "5ba8ddcefa7b3c22f3f3b2dd25c4d49c"
  },
  {
    "doc_key": "rule:captureChannelToken",
    "kind": "rule",
    "title": "Regra — captureChannelToken",
    "content": "A Channex ainda devolveu um token REAL para o canal ⇒ guarda no cofre de cada conta do ConciergeIA ligada a ele.\nSó regrava quando o token mudou. Melhor esforço: nunca lança.",
    "source_path": "src/lib/airbnb-sender-credentials.server.ts",
    "audience": [],
    "content_hash": "d32e619f489e54f746aee5d2dce20fb4"
  },
  {
    "doc_key": "rule:captureDocumentFiles",
    "kind": "rule",
    "title": "Regra — captureDocumentFiles",
    "content": "Captura XML/PDF de um documento AUTORIZADO: consulta o provedor (única fonte), lê `caminho_xml_nota_fiscal` e\n`caminho_danfe`/`caminho_pdf`, baixa só de hosts da Focus e grava no bucket privado. Idempotente; falha de um arquivo\nnão impede o outro. Nunca altera o estado fiscal do documento.",
    "source_path": "src/lib/fiscal/service.server.ts",
    "audience": [],
    "content_hash": "77aa723049231114b6ce56d16487186c"
  },
  {
    "doc_key": "rule:CARD",
    "kind": "rule",
    "title": "Regra — CARD",
    "content": "Assinatura no desktop (mockup aprovado \"Proposta-Assinatura-Desktop\", 05/11/2026): valor do mês\ncom imóveis cobrados e próxima cobrança, faixa atual (seta única expande as demais), cartão e\nExtrato da Conta em grade. Números do servidor; vencimento sempre no dia 25.",
    "source_path": "src/components/admin-pages/AssinaturaDesktop.tsx",
    "audience": [],
    "content_hash": "2f4508a27864ae5c9482d4106d3d261d"
  },
  {
    "doc_key": "rule:CARD_ORDER",
    "kind": "rule",
    "title": "Regra — CARD_ORDER",
    "content": "ORDEM DOS CARTÕES nesta tela (pedido explícito, 10/09/2026): manutenção,\ndano, esquecidos, auditoria e outros — a ordem de PRIORIDADE da operação,\ncom \"Todos\" na frente de todos.\n\nNão mexe em `CATEGORIES`: aquela ordem é do SELETOR que abre antes da\ncâmera (definida pelo cliente em 07/09/2026) e continua valendo lá.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "4c196526bd47a11b81a5a5ce93afbb90"
  },
  {
    "doc_key": "rule:CardStage",
    "kind": "rule",
    "title": "Regra — CardStage",
    "content": "A BARRA LATERAL DE ETAPA — 3px na borda esquerda do card.\n\nPedido explícito (08/09/2026, layout novo dos cards): a etapa sai do texto e\nvira cor, sempre na mesma posição. É a única coisa do card que se lê sem\nler — passando o olho por uma coluna inteira dá para ver onde cada reserva\nestá sem parar em nenhuma.\n\nAtraso sobrepõe a etapa: uma data vencida sem a ação feita é o único estado\nque precisa gritar mais alto que \"em que fase estou\".",
    "source_path": "src/components/dashboard/card-colors.ts",
    "audience": [],
    "content_hash": "c47eaa9424d89caa750b4901b33ec3df"
  },
  {
    "doc_key": "rule:carryServerRoutes",
    "kind": "rule",
    "title": "Regra — carryServerRoutes",
    "content": "O editor do guia regrava a lista inteira a cada salvamento. A distância que vem do aparelho NUNCA é marcada\ncomo trajeto (`distance_kind` fica nulo); para o mesmo lugar (scope + place_id) que o servidor já tinha\nconfirmado por rota, a medição do servidor é mantida no lugar da do aparelho.",
    "source_path": "src/lib/route-distance.ts",
    "audience": [],
    "content_hash": "04668e0ef00cdf1e767e878529414116"
  },
  {
    "doc_key": "rule:CAT_LABEL",
    "kind": "rule",
    "title": "Regra — CAT_LABEL",
    "content": "\"PENDÊNCIAS DE LIMPEZA!\" — faixa âmbar no topo do card da Fila de Limpeza + a janela que ela abre\n(mockups \"Kanban REAL · Fila Limpeza com faixa de pendências\", pend, pend-concluir, pend-detalhe e\nrecorrência h — 13/11/2026).\n\n · A faixa só existe no card de Limpeza e só quando há pendência ABERTA ligada àquela reserva\n (`tasks.show_in_cleaning` + `reservation_id`/`log_id`); a pílula conta as abertas.\n · Toque na faixa → janela (capa desfocada do imóvel, \"Abertas · N\", \"Concluídas · N\", \"Total em aberto\").\n · Toque na caixinha → \"Concluir pendência\" (a mesma janela de prestação de contas das Pendências).\n · \"Detalhes\" abre o detalhe NA MESMA janela, com \"‹ Voltar\" no canto.\n · Ocorrência de recorrência mostra \"prevista dd/mm\" e, quando a data não é a do checkout,\n \"Movida para o checkout de dd/mm\" (ou \"· checkout do dia\").",
    "source_path": "src/components/dashboard/CleaningPendencies.tsx",
    "audience": [],
    "content_hash": "f8ce108e93e0db6eb3d48894b6805312"
  },
  {
    "doc_key": "rule:CATEGORY_BAND",
    "kind": "rule",
    "title": "Regra — CATEGORY_BAND",
    "content": "A FAIXA DA CATEGORIA dentro do quadrante (pedido explícito, 10/09/2026):\nmesma cor da categoria, translúcida, com o texto na versão clara dela. Fica\nde ponta a ponta no topo do quadrado, centralizada — sobre foto ou vídeo a\ntranslucidez deixa a imagem aparecer por baixo.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "4c6740a4bb12fe958c8e9a8b03b68031"
  },
  {
    "doc_key": "rule:CategoryCard",
    "kind": "rule",
    "title": "Regra — CategoryCard",
    "content": "Uma CÉLULA do bloco de contadores — não é mais um cartão solto.\n\nPedido explícito (18/09/2026): \"é possível fazer o mesmo com os cards?\nseparando certinho para que cada quadrado seja clicável naquela\ninformação\". Seis cartões com respiro entre eles viraram uma peça única com\nfios internos; cada quadrado continua sendo o seu próprio clique.\n\nO selecionado ganha uma placa POR DENTRO, com respiro da borda: um fundo\nque fosse até a borda brigaria com o canto arredondado do bloco.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "d2dbd848503cb17884eb616c80df9224"
  },
  {
    "doc_key": "rule:CategoryPendingDialog",
    "kind": "rule",
    "title": "Regra — CategoryPendingDialog",
    "content": "JANELA DO CONTADOR — LAYOUT \"ÁRVORE\" (mockups TelaCheia-08 a 13 aprovados, 22/11/2026: \"tudo perfeito\").\n\nAbre pelos contadores Manutenção, Danos, Incidentes e Esquecidos da página Registros. É a janela das\npendências de VÁRIOS imóveis (a do imóvel único tem layout próprio).\n\n- Cabeçalho da página: título = categoria, subtítulo \"N pendências · M proprietários\".\n- Busca + período + filtros, as MESMAS peças da página Registros (sem o \"+\"). Começam com o período e o\n recorte de proprietário/imóvel que a página já tinha; mexer aqui só muda a janela.\n- Cada imóvel: foto 34px (raio 9), nome em Sora 600 13,5px e, embaixo, SÓ o nome do proprietário\n (600 12px, cor do texto — sem \"Proprietário(a):\" e sem ícone). Recolhido, o número de registros fica\n num selo rosa ao lado do título.\n- Abrir um imóvel mostra os registros em cards compactos (76px, a foto ocupa a lateral esquerda), ligados\n à foto do imóvel por uma \"árvore\" de linhas finas que termina num ponto encostado no card. Sem foto, o\n quadrado vira uma área neutra com o ícone do registro. Mais de uma mídia: selo com a câmera e o total.\n- Tocar num card abre o registro ali mesmo (foto 138px, data, fotos, hóspede, reserva, quem registrou,\n \"Marcar como resolvido\" e \"Recolher\"); tocar na foto abre o registro completo.\n- UM DE CADA VEZ: um imóvel aberto e, dentro dele, um registro aberto. Abrir outro fecha o anterior.\n- Anticorte: imóveis e cards são `data-clip-row`; a parte visível termina sempre num item inteiro.\n\nOs dados são a MESMA leitura da tela (`listAccountRecords`), recortada na categoria e em \"só em aberto\".…",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "1e9dd7b6b4ff8b40c8a185a5bd4d0b19"
  },
  {
    "doc_key": "rule:CellPart",
    "kind": "rule",
    "title": "Regra — CellPart",
    "content": "CALENDÁRIO DE OCUPAÇÃO — estado de cada metade de dia PRÉ-CALCULADO (02/11/2026).\n\nAntes, cada render (rolar, passar o mouse, abrir um balão) refazia, para cada\nimóvel e para TODOS os dias do período, várias buscas lineares nas reservas e\nbloqueios (`cellHalves`/`stayAt`): imóveis × dias × reservas a cada quadro.\nAqui o mesmo resultado sai uma vez por mudança de dados, com o custo do total\nde noites — e o render só consulta posições de um vetor.\n\nA regra é EXATAMENTE a de antes (o teste compara com a implementação antiga):\n · manhã: quem sai no dia (\"out\"), senão quem atravessa o dia (\"busy\"),\n senão livre — e, livre, vira \"blocked\" se a noite anterior está bloqueada;\n · tarde: quem entra no dia (\"in\"; vira \"busy\" quando hoje e o check-in já foi\n feito), senão quem atravessa (\"busy\"), senão livre/\"blocked\" pela noite do dia;\n · havendo mais de uma candidata, vale a PRIMEIRA da lista (como `find`);\n · junção (corte de 4 px) no dia `d` quando duas peças DISTINTAS se encontram nele: reserva que sai ↔ reserva que\n entra, reserva ↔ bloqueio (nos dois sentidos) e, desde 03/11/2026, bloqueio que termina em `d` ↔ outro\n bloqueio que começa em `d` — SÓ quando um dos dois é do anúncio gêmeo (`twin`), onde duas reservas do giro\n viram dois bloqueios cinza contíguos (05/11/2026: bloqueios MANUAIS diretos seguidos ficam numa barra sólida).\n Um mesmo bloqueio que só atravessa o dia NÃO cria junção.",
    "source_path": "src/lib/occupancy-cells.ts",
    "audience": [],
    "content_hash": "fd4b7ce679934a26271f59da3a9a4eee"
  },
  {
    "doc_key": "rule:centsToBRLShort",
    "kind": "rule",
    "title": "Regra — centsToBRLShort",
    "content": "O MESMO VALOR, SEM OS CENTAVOS — só para os NÚMEROS GRANDES dos cards\n(pedido explícito, 18/09/2026: \"remova os centavos do card de moeda\").\n\nNum total de período, os centavos não mudam decisão nenhuma e custam caro:\nsão quatro caracteres a mais na linha mais larga da tela, que é justamente\na que tem menos espaço no celular (\"CUSTO TOTAL LI…\" cortava por causa\ndeles). Onde o centavo importa — tabela do dia, valor de uma limpeza,\naprovação — continua `centsToBRL`.",
    "source_path": "src/components/dashboard/cleaning-chart-shared.tsx",
    "audience": [],
    "content_hash": "8afbd4d3f33c267a21500bc9ff544060"
  },
  {
    "doc_key": "rule:centsToReaisInput",
    "kind": "rule",
    "title": "Regra — centsToReaisInput",
    "content": "Campo de dinheiro (R$) que aceita digitação livre.\n\nPor que não um <Input type=\"number\"> controlado direto pelos centavos?\nPorque reformatar o valor a cada tecla (ex.: \"1\" -> grava 100 centavos ->\nrepinta \"1,00\") empurra o cursor pro fim e trava a digitação no meio do\nnúmero — o usuário não consegue completar \"1,50\" porque, ao digitar o\n\"5\", o campo já virou \"1,00\" e o \"5\" cai fora do lugar.\n\nAqui o campo guarda seu PRÓPRIO texto (livre, sem reformatar a cada\ntecla) e só chama onChange com os centavos já convertidos. A formatação\n\"bonita\" (2 casas decimais) só é reaplicada ao perder o foco.",
    "source_path": "src/components/ui/money-input.tsx",
    "audience": [],
    "content_hash": "681aaf06e118ef3af14a89d0f1d4c8d8"
  },
  {
    "doc_key": "rule:CERT_BASE64_FIELD",
    "kind": "rule",
    "title": "Regra — CERT_BASE64_FIELD",
    "content": "Certificado digital A1 — fluxo ESTRITAMENTE write-only (diretriz do proprietário, 14/11/2026).\nO `.pfx` e a senha existem só na memória da requisição, são enviados à Focus (POST /v2/empresas) e descartados.\nEste módulo não importa nada de banco/storage e não expõe nenhuma leitura do certificado.",
    "source_path": "src/lib/fiscal/certificate.ts",
    "audience": [],
    "content_hash": "c64d2e2d5b144b09440bed552c890539"
  },
  {
    "doc_key": "rule:chamarServidor",
    "kind": "rule",
    "title": "Regra — chamarServidor",
    "content": "CHAMADA AO SERVIDOR QUE NÃO MORRE NA PRIMEIRA OSCILAÇÃO (18/09/2026).\n\nA equipe de limpeza está no imóvel, em rede móvel. Um `Failed to fetch` —\na requisição nem sai do aparelho — derrubava o registro inteiro e mostrava\nessa frase em inglês na tela. Agora tentamos de novo (até 3 vezes, com\nespera curta) antes de desistir, e quem desiste fala em português.",
    "source_path": "src/lib/media-upload.ts",
    "audience": [],
    "content_hash": "037d6da820ffc6ee8fc89e18b7e96043"
  },
  {
    "doc_key": "rule:channelToken",
    "kind": "rule",
    "title": "Regra — channelToken",
    "content": "Token OAuth do canal Airbnb. 1º o cofre do ConciergeIA (`airbnb_sender_credentials`, cifrado); 2º a Channex\nao vivo — quando ela ainda devolve um token real, ele é guardado no cofre. Mascarado (\"***\") ⇒ null.",
    "source_path": "src/lib/airbnb-direct-sender.server.ts",
    "audience": [],
    "content_hash": "367ad161fb7502fc7a545d2c58a1acf3"
  },
  {
    "doc_key": "rule:CHANNEX_BASE",
    "kind": "rule",
    "title": "Regra — CHANNEX_BASE",
    "content": "Processamento da fila de webhooks do Channex.\n\nO endpoint público apenas enfileira o JSON bruto e responde 200 na hora;\neste módulo grava reservas em `property_reservations`, preserva o JSON bruto\ne só então confirma (ACK) a revisão recebida.",
    "source_path": "src/lib/channex-webhook.server.ts",
    "audience": [],
    "content_hash": "3bbc6e41e3d1cacaf1af4a1f347b5e0e"
  },
  {
    "doc_key": "rule:ChatStatusLabel",
    "kind": "rule",
    "title": "Regra — ChatStatusLabel",
    "content": "Etiqueta de status de cada conversa da lista de Atendimento (26/11/2026).\n\nFonte: o que a Channex nos manda (consulta, pedido de reserva, aceite/recusa)\ne as reservas oficiais. Nada é estimado: sem dado, sem etiqueta.\n\n - Consulta → conversa do Airbnb que não virou reserva (consulta, ou pedido sem aceite fora das 24 h).\n - Solicitação → pedido de reserva ainda sem resposta, dentro das 24 h do Airbnb.\n - Recusada → consulta ou pedido recusado.\n - Confirmada → reserva confirmada que ainda não começou.\n - Andamento → hospedagem em curso (do check-in ao dia do check-out).\n - Encerrada → hospedagem já terminada.\n - Cancelada → reserva cancelada.\n\n\"Pendente de pagamento\" não existe nos dados da Channex, por isso não há essa etiqueta.",
    "source_path": "src/lib/handoff-chat-status.ts",
    "audience": [],
    "content_hash": "2b71afc0d32e242bd338641f75946ba6"
  },
  {
    "doc_key": "rule:chave",
    "kind": "rule",
    "title": "Regra — chave",
    "content": "RASCUNHO GUARDADO NO APARELHO (11/09/2026).\n\nEm 11/09 o app reiniciou sozinho com esta folha aberta e um vídeo de\nauditoria dentro — e levou o vídeo e o texto junto. A prestadora refilmou\ntudo. A partir daqui, cada mudança cai no IndexedDB COM os arquivos, e ao\nreabrir a folha oferecemos retomar.\n\nOferecer, e não restaurar sozinho: quem descartou de propósito não quer a\npia de meia hora atrás voltando por conta própria.",
    "source_path": "src/components/dashboard/RecordSituationSheet.tsx",
    "audience": [],
    "content_hash": "f5f64aa2df78bbb04a80ab1d3a3bac66"
  },
  {
    "doc_key": "rule:checkAirbnbReconnection",
    "kind": "rule",
    "title": "Regra — checkAirbnbReconnection",
    "content": "Reconectar conta existente: confere se a autorização voltou a valer; se sim, reativa a conta\ne retoma o que a desconexão pausou. Enquanto não autorizar, devolve `authorized: false`.",
    "source_path": "src/lib/airbnb-account.functions.ts",
    "audience": [],
    "content_hash": "293c22c32af44c9ee4e8b5ef08a2086c"
  },
  {
    "doc_key": "rule:checkinNoShowStays",
    "kind": "rule",
    "title": "Regra — checkinNoShowStays",
    "content": "\"Não Compareceu\" identificado pela ESTADIA (imóvel + data de entrada),\nnão só pelos identificadores gravados.\n\nPor que isto foi preciso (bug real relatado em 08/09/2026: \"ao acionar\nnão compareceu, o card continua espelhado na Fila de Limpeza\"):\n\nO gate por id só funciona quando o card de CHECK-IN e o card de\nCHECKOUT da mesma estadia carregam o mesmo identificador — e nem\nsempre carregam. O casamento log↔reserva é FEITO DE FORMA DIFERENTE\nnos dois lados: `findLogsForReservation` tem a linha\n`if (resCode && !logCode && kind === \"checkin\") continue;`, ou seja,\num formulário sem código de reserva casa com a reserva no lado da\nSAÍDA e não casa no lado da CHEGADA. Nesse caso o card de chegada é o\ndo log (reservationId nulo) e o de saída é o da reserva — e\n`markNoShow`, que grava só o que o card clicado tinha, deixa o outro\nlado sem nenhuma chave em comum. O card sobrevive ao filtro e reaparece\nem Checkouts/Limpeza.\n\nA estadia resolve isso porque não depende de casamento nenhum: dois\nhóspedes diferentes não começam no MESMO imóvel no MESMO dia. É a\nmesma identidade que a pessoa enxerga na tela.\n\nAs duas consultas abaixo só acontecem quando existe algum \"não\ncompareceu\" na conta.",
    "source_path": "src/lib/arrival-board.server.ts",
    "audience": [],
    "content_hash": "314eb75812f6c04b06c933a3b0f2fa4f"
  },
  {
    "doc_key": "rule:CHECKOUT_TASK_TYPES",
    "kind": "rule",
    "title": "Regra — CHECKOUT_TASK_TYPES",
    "content": "Chaves oficiais de tarefa de saída no envio ao Airbnb (`update_checkout_tasks`), confirmadas pelo suporte da Channex\nem 13/12/2026: sempre em snake_case minúsculo. `additional_requests` é o texto livre e vem por último.",
    "source_path": "src/lib/airbnb-host-api.ts",
    "audience": [],
    "content_hash": "a1a5445367094d04abcfcf57d246d5d9"
  },
  {
    "doc_key": "rule:checkReplyAgainstDecision",
    "kind": "rule",
    "title": "Regra — checkReplyAgainstDecision",
    "content": "Confronta o texto com a decisão estruturada e com a evidência do sistema. Fail-closed:\n - promessa no texto sem o tipo em `commitmentKinds` ⇒ `text_commitment_undeclared`;\n - conclusão/estado afirmado sem evidência do sistema ⇒ `text_completion_without_evidence`;\n - horário no texto diferente do estruturado (ou do R6) ⇒ `text_time_mismatch`;\n - oração não classificável, permissão sem horário oficial ou idioma não suportado ⇒ `text_commitment_unclassifiable`.\nA AUTORIZAÇÃO de cada tipo declarado continua no validador semântico (`COMMITMENT_AUTHORIZATION`).",
    "source_path": "src/lib/guest-ai/validation/commitment-text.ts",
    "audience": [],
    "content_hash": "63f6c0ce331c222fac6797588e11bc46"
  },
  {
    "doc_key": "rule:checkRequestedLateCheckout",
    "kind": "rule",
    "title": "Regra — checkRequestedLateCheckout",
    "content": "G.2 (B3.0 Rev. 2 §6.1): `official_checkout < requested_time ≤ authorized_time`, tudo no fuso IANA\ndo imóvel, mesma data local, mesma reserva/imóvel do turno e autorização formal vigente. Horários\ncomparados como INSTANTES (nunca como texto). Horário local inexistente ou ambíguo (horário de\nverão) ⇒ negado (não há desambiguação formal na fonte).",
    "source_path": "src/lib/guest-ai/policy/stay-authorizations.ts",
    "audience": [],
    "content_hash": "8cba650fab3e177198c7f8b688c27bab"
  },
  {
    "doc_key": "rule:checkUnitMentions",
    "kind": "rule",
    "title": "Regra — checkUnitMentions",
    "content": "Confere o texto da resposta contra o registro do turno. Pura. Registro ausente ⇒ nada a conferir (o chamador da\ncadeia sempre monta um; validações isoladas antigas seguem como antes).",
    "source_path": "src/lib/guest-ai/validation/unit-mentions.ts",
    "audience": [],
    "content_hash": "5a801d0ec91540cbcc383bb0a0173c9b"
  },
  {
    "doc_key": "rule:CITY_REFERENCE_PUBLIC_COLUMNS",
    "kind": "rule",
    "title": "Regra — CITY_REFERENCE_PUBLIC_COLUMNS",
    "content": "Referências da cidade exibidas no Explorar do guia (Google Maps). SEM coordenadas e sem endereço: a\ndistância delas não é calculada por rota para cada imóvel, então a IA não recebe distância nenhuma.",
    "source_path": "src/lib/guest-ai/data/projections.ts",
    "audience": [],
    "content_hash": "6f9a1fd8a7e6cff80ddb941a6fecb046"
  },
  {
    "doc_key": "rule:cityNewsItemId",
    "kind": "rule",
    "title": "Regra — cityNewsItemId",
    "content": "Id estável de um item do feed (o feed não grava id): FNV-1a de título normalizado + data de início.\nO mesmo item gera o mesmo id no guia (evento do chat) e no servidor (IA e validação).",
    "source_path": "src/lib/city-news-window.ts",
    "audience": [],
    "content_hash": "334d21ee52ac15764a0f3b842aca5fb8"
  },
  {
    "doc_key": "rule:CityNewsItemLike",
    "kind": "rule",
    "title": "Regra — CityNewsItemLike",
    "content": "\"O que rola na cidade\" (Home do Guia Digital) — regras PURAS compartilhadas entre o feed público\n(`city-news.functions.ts`), a IA do hóspede (`guest-ai/data/city-events.server.ts`) e a validação do item\nclicado no guia (`guide-context.server.ts`). Uma regra só: o que a IA conhece é exatamente o que a Home\npode mostrar.",
    "source_path": "src/lib/city-news-window.ts",
    "audience": [],
    "content_hash": "2fef6cb6da3bff30371fca023d6ee01b"
  },
  {
    "doc_key": "rule:CLAMP_LINES",
    "kind": "rule",
    "title": "Regra — CLAMP_LINES",
    "content": "CELULAR (pedido explícito, 25/10/2026): valor em até 3 linhas; se não couber, o texto termina em\n\"…\" e o \"Ver tudo\" fica colado no FIM da última linha (não numa linha separada). Mede com um\nespelho invisível e acha, por busca binária, o maior trecho que ainda cabe junto de \"… Ver tudo\".",
    "source_path": "src/components/playbook/PlaybookPage.tsx",
    "audience": [],
    "content_hash": "ecf99b672df3ebc9fa37fc5f12a33e39"
  },
  {
    "doc_key": "rule:ClampName",
    "kind": "rule",
    "title": "Regra — ClampName",
    "content": "NOME EM UMA LINHA, COM RETICÊNCIAS (regra global de janelas, 14/10/2026).\n\nNome de imóvel/anúncio nunca quebra em duas linhas: fica em uma linha com \"…\" e,\nquando está cortado, tocar nele abre uma dica com o nome completo. Se o nome\ncabe inteiro, o toque passa direto (por exemplo, para selecionar a linha).\nEm linhas de seleção (`passThrough`) o toque também segue para a linha.",
    "source_path": "src/components/ui/clamp-name.tsx",
    "audience": [],
    "content_hash": "0f9f5f26241de28525bf0736430c3ca5"
  },
  {
    "doc_key": "rule:classifySend",
    "kind": "rule",
    "title": "Regra — classifySend",
    "content": "Classifica a resposta de ENVIO. Lista de 4xx definitivos começa vazia (v4.4 AR-09):\n2xx = accepted (handoff; NÃO autoriza o documento), 5xx/429 = inconclusive (o servidor pode ter processado),\ndemais = unsupported até mapeamento confirmado na homologação real.",
    "source_path": "src/lib/fiscal/focus/client.ts",
    "audience": [],
    "content_hash": "348f5afd5412c784593bdb40e173ce7c"
  },
  {
    "doc_key": "rule:clauseHolds",
    "kind": "rule",
    "title": "Regra — clauseHolds",
    "content": "A oração põe a unidade/datas em nome da pessoa, em espera, ou em posse dela? Objeto = substantivo de hospedagem ou de\nmaterial mais próximo ANTES do marcador (na oração), senão o primeiro DEPOIS. Material ⇒ compartilhamento. Marcador\nforte sem objeto ⇒ antecedente na frase; sem antecedente ⇒ retenção (o pedido do hóspede não libera). Posse\nsem unidade explícita não decide (o particípio que vem depois já é lido por `clauseRetains`).",
    "source_path": "src/lib/guest-ai/validation/unit-mentions.ts",
    "audience": [],
    "content_hash": "b5b6374201abc39c50777fd7086ea397"
  },
  {
    "doc_key": "rule:clauseRetains",
    "kind": "rule",
    "title": "Regra — clauseRetains",
    "content": "A oração promete guardar a unidade/datas para a pessoa? `prior` = resposta dobrada ANTES desta oração (para a\nanáfora); `guestInfo` = o hóspede pediu material (fotos/link) e não disponibilidade.",
    "source_path": "src/lib/guest-ai/validation/unit-mentions.ts",
    "audience": [],
    "content_hash": "2287a49e5cf1c6bc4bcd8a61bb6e19f2"
  },
  {
    "doc_key": "rule:CLEANING_APPROVALS_KEY",
    "kind": "rule",
    "title": "Regra — CLEANING_APPROVALS_KEY",
    "content": "\"LIMPEZAS COMPLETAS PARA APROVAR\" — aba Limpeza (mockup aprovado,\n17/09/2026: bloco com borda de luz, mesma linguagem do bloco de atenção dos\nRegistros, em âmbar porque aqui é espera e não problema).\n\nAparece só quando existe completa pendente. Quem pode aprovar vê os dois\nbotões; os demais (ex.: o prestador que concluiu) veem a mesma lista com a\netiqueta \"Aguardando aprovação\", para saber que o pedido chegou.",
    "source_path": "src/components/dashboard/CleaningApprovalPanel.tsx",
    "audience": [],
    "content_hash": "6dc54154aafeccec9ba81dcdc3cb74b7"
  },
  {
    "doc_key": "rule:CLEANING_DAY_MIN_PX",
    "kind": "rule",
    "title": "Regra — CLEANING_DAY_MIN_PX",
    "content": "Largura mínima de UM dia nos gráficos de previsão. Escolhida pelo rótulo\nmais largo que pode aparecer (\"08/09\" ou \"R$1.234\" em 9–10px, ~36px), mais\nrespiro dos dois lados. É esse número que garante que dois dias vizinhos\nnunca fiquem \"muito próximos um do outro\" — a condição que o pedido usa\npara acionar a rolagem.\n\nFase 24 (09/12/2026): 56 → 40. Com 56 os 7 dias do período padrão (392px) não cabiam no quadrante de um\ncelular de 360–430px (~300–370px úteis): o gráfico rolava, o 7º dia sumia e sobrava um espaçador vazio à\ndireita. Com 40 (280px) os 7 dias cabem e esticam para a largura toda; períodos longos continuam rolando\nde dia inteiro em dia inteiro (regra anti-corte).",
    "source_path": "src/components/dashboard/CleaningDailyCharts.tsx",
    "audience": [],
    "content_hash": "21d7e602045f29f91784be6706233681"
  },
  {
    "doc_key": "rule:CLEANING_DONE_COLOR",
    "kind": "rule",
    "title": "Regra — CLEANING_DONE_COLOR",
    "content": "CORES DOS GRÁFICOS DA LIMPEZA = O QUE JÁ ACONTECEU × O QUE ESTÁ PREVISTO\n (pedido explícito, 23/09/2026: \"verde atual precisa ser o que já foi feito\n / laranja fraco precisa ser o previsto — isso para todo o racional da\n página quando for um gráfico\").\n\n Antes a cor separava a GRANDEZA (verde = contagem, âmbar = dinheiro). Agora\n ela separa o TEMPO, em todo gráfico da aba: barras, linha de custo, Top 5 e\n o ponto dos cabeçalhos. Realizado é sempre o verde sálvia; previsto é\n sempre o laranja fraco. A janela \"próximos 7 dias\" é toda prevista, então\n sai toda em laranja; a dos \"últimos 7 dias\" sai toda em verde; um período\n que cruza hoje mistura as duas, cada parcela na sua cor.",
    "source_path": "src/components/dashboard/cleaning-chart-shared.tsx",
    "audience": [],
    "content_hash": "14189c5c8dcc644d5ef69d286835d273"
  },
  {
    "doc_key": "rule:CleaningAdvanceDecision",
    "kind": "rule",
    "title": "Regra — CleaningAdvanceDecision",
    "content": "Conclusão da limpeza (07/11/2026): a janela \"Qual limpeza foi feita?\" só\nabre quando o imóvel tem os DOIS tipos cadastrados (normal e completa).\nCom um só tipo, conclui direto nele; sem nenhum, conclui sem tipo — nada de\njanela com um botão solitário.",
    "source_path": "src/lib/cleaning-advance.ts",
    "audience": [],
    "content_hash": "0099bb8d704a4b4030a957467d181e11"
  },
  {
    "doc_key": "rule:CleaningBreakdownContent",
    "kind": "rule",
    "title": "Regra — CleaningBreakdownContent",
    "content": "Conteúdo do tooltip \"quais imóveis\" (Limpezas Realizadas / Custo Total\nLimpeza). Pedido explícito: também ganha o alternador Completo/Lista e o\nbotão de print — no modo Lista mostra só proprietário + imóvel + um\natalho pro mapa (bem pequeno).",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "5eb4a030742377d73ed305d31cc5f25b"
  },
  {
    "doc_key": "rule:CleaningChartFrame",
    "kind": "rule",
    "title": "Regra — CleaningChartFrame",
    "content": "Moldura comum dos dois gráficos de previsão (pedido explícito, 08/09/2026).\n\nDuas decisões moram aqui:\n\n · NÃO existe mais eixo vertical. A grandeza é lida no rótulo em cima de\n cada marca e no tooltip — a \"legenda vertical\" saiu a pedido, e sair\n sem colocar nada no lugar deixaria o gráfico ilegível.\n\n · TODO dia do filtro aparece rotulado (`interval={0}`), nunca \"um sim,\n outro não\". Quando os dias não cabem, quem cede é a largura da vista,\n não o rótulo: a faixa passa a rolar para a direita e a janela visível\n encolhe até o último dia INTEIRO (regra anti-corte, ver\n useAntiClipColumns). Sem degradê nas bordas — proibido pelo cliente.",
    "source_path": "src/components/dashboard/CleaningDailyCharts.tsx",
    "audience": [],
    "content_hash": "abc6be4b1241f1b198d0c96335e60b46"
  },
  {
    "doc_key": "rule:cleaningChartHeight",
    "kind": "rule",
    "title": "Regra — cleaningChartHeight",
    "content": "Altura do desenho do gráfico: no desktop acompanha o encaixe na janela\n (`fitH`), no celular é fixa. A mesma conta serve à moldura e ao esqueleto.",
    "source_path": "src/components/dashboard/cleaning-chart-shared.tsx",
    "audience": [],
    "content_hash": "9c5f0dfae1007fdf5879fc8e9bccd32b"
  },
  {
    "doc_key": "rule:CleaningForecastItem",
    "kind": "rule",
    "title": "Regra — CleaningForecastItem",
    "content": "A TABELA DO DIA (mockup aprovado, 17/09/2026).\n\n\"ao selecionar uma barra do gráfico, linha, etc.. permitir clicar em cima e\n abrir um tooltip com as informações detalhadas em forma de tabela\"\n\nAbre logo abaixo do gráfico, com uma seta apontando para a barra ou o ponto\ntocado. Três formatos, um para cada leitura:\n\n \"done\" Limpezas por dia — uma linha por limpeza: imóvel, tipo e\n valor, com a hora e quem concluiu.\n \"cost\" Custo por dia — uma linha por IMÓVEL (quantidade, tipo e\n soma), do maior valor para o menor.\n \"forecast\" Próximos 7 dias — um checkout previsto por linha: imóvel,\n horário de saída + hóspede, e o valor estimado (limpeza\n normal).\n\nCompleta aguardando aprovação aparece na tabela com \"em análise\", mas fica\nfora do total — igual aos cards.\n\nABA SERVIÇOS (23/10/2026): \"done\" e \"cost\" aceitam também `extras` — os\nserviços que NÃO são limpeza (manutenção, danos, outro e as situações\ncriadas pelo usuário). Entram na mesma tabela do dia: em \"done\", num bloco\n\"Serviços\" logo abaixo das limpezas, com a situação em cada linha; em\n\"cost\", como linhas por imóvel e situação. O total do rodapé soma tudo.",
    "source_path": "src/components/dashboard/CleaningDayDetail.tsx",
    "audience": [],
    "content_hash": "f34681c38a55eadc979aab8004594ef6"
  },
  {
    "doc_key": "rule:CleaningInlineEditor",
    "kind": "rule",
    "title": "Regra — CleaningInlineEditor",
    "content": "Bloco \"Limpeza\" dentro da janela de detalhes do card.\n 09/11/2026 (mockup aprovado): só aparece o que já está confirmado — Prestador e o botão verde \"Finalizar Limpeza\"\n (largura toda). Tipo e Valor ainda não foram confirmados (só se definem ao finalizar) e o quadrado \"Limpeza não\n será realizada\" saiu daqui; os dois continuam no menu do card (Ajustar valor / Limpeza não será realizada).",
    "source_path": "src/components/dashboard/CleaningPriceDialog.tsx",
    "audience": [],
    "content_hash": "fc5004c29e2a87dced78efbf16bc7826"
  },
  {
    "doc_key": "rule:CleaningPriceDialog",
    "kind": "rule",
    "title": "Regra — CleaningPriceDialog",
    "content": "Janela \"Ajustar valor desta limpeza\". Vale só para aquela limpeza — o preço\ncadastrado do imóvel não muda. Funciona antes e depois da conclusão.",
    "source_path": "src/components/dashboard/CleaningPriceDialog.tsx",
    "audience": [],
    "content_hash": "296e063f2511be9ab7a86faaa75c8171"
  },
  {
    "doc_key": "rule:CleaningProvider",
    "kind": "rule",
    "title": "Regra — CleaningProvider",
    "content": "DIRECIONAMENTO PONTUAL DE LIMPEZA (pedido explícito, 29/09/2026).\n`guest_arrival_status.assigned_provider_id` vale só para aquela limpeza;\nsem ele, o responsável é o prestador vinculado ao imóvel.",
    "source_path": "src/lib/cleaning-assign.functions.ts",
    "audience": [],
    "content_hash": "5f707cdf275ab052fab58623956bb71b"
  },
  {
    "doc_key": "rule:cleaningRows",
    "kind": "rule",
    "title": "Regra — cleaningRows",
    "content": "\"Fila de Limpeza\" precisa incluir também o checkout ANTECIPADO de um\ncard de amanhã: ele sai da lista de amanhã (deixa de ser pendente) e,\nsem isso, não apareceria em lugar nenhum.\n\nPedido explícito (mesmo ajuste já feito no quadrante do Kanban): a faixa\nespelha TODOS os checkouts do período, não só os já liberados — quem\nainda não fez check-out aparece também, bloqueado (ver `awaitingCheckout`\nno ArrivalCard). Bloqueado nunca compete com quem já está liberado, por\nisso vem sempre DEPOIS na lista (mesmo racional de sempre).",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "28f8194ed1c409eb4bdf7e276a73dfb6"
  },
  {
    "doc_key": "rule:CleaningSplitLegend",
    "kind": "rule",
    "title": "Regra — CleaningSplitLegend",
    "content": "Legenda \"● Realizadas ● Previstas\" — só aparece quando o período mistura\n as duas parcelas. Fica CENTRADA embaixo do gráfico, com a primeira letra\n maiúscula (pedido explícito, 23/09/2026) — no cabeçalho ela disputava\n espaço com o título e a contagem de dias e acabava cortada no celular.",
    "source_path": "src/components/dashboard/CleaningDailyCharts.tsx",
    "audience": [],
    "content_hash": "31aac34c764ebb91b1d0895cf1499b86"
  },
  {
    "doc_key": "rule:cleaningToday",
    "kind": "rule",
    "title": "Regra — cleaningToday",
    "content": "PERÍODO PERSONALIZADO MANDA NA LIMPEZA (pedido explícito, 23/09/2026:\n\"ao selecionar um período personalizado, a página deve obedecer esse\nperíodo acima do filtro fixo limpezas realizadas 7d / limpezas previstas\n7d\").\n\nCom período escolhido, o interruptor \"últimos 7d / próximos 7d\" deixa de\nvaler e a tela mostra o período inteiro, dividido pelo dia de hoje:\n · até hoje → limpezas REALIZADAS (concluídas, `getCleaningStats`);\n · de hoje em diante → limpezas PREVISTAS (checkouts ainda pendentes,\n mesma base da janela \"próximos 7d\").\nHoje entra nas duas pontas: o que já foi concluído hoje é realizado, o\ncheckout de hoje ainda pendente é previsto. Nos gráficos as duas partes\nsaem em cores diferentes (pedido explícito: \"passado + previsão,\nseparando por cores\").",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "28185f8175a152d2b51af07a8c38af26"
  },
  {
    "doc_key": "rule:cleanRuleLines",
    "kind": "rule",
    "title": "Regra — cleanRuleLines",
    "content": "Texto cru → uma regra por linha, sem marcador, sem linha em branco e sem o\ntítulo \"Regras adicionais\" (o modelo às vezes o devolve junto). Devolve\n`null` quando não sobra nada. Respeita o limite do campo cortando numa\nlinha inteira — nunca no meio de uma regra.",
    "source_path": "src/lib/airbnb-rules.ts",
    "audience": [],
    "content_hash": "fb768a6a1bec9e95aab0b4f458aa2cdd"
  },
  {
    "doc_key": "rule:ClicksignContractStartConflictDialog",
    "kind": "rule",
    "title": "Regra — ClicksignContractStartConflictDialog",
    "content": "Quando a sincronização do ClickSign encontra cadastros cuja \"Início do\ncontrato\" já foi preenchida manualmente com uma data diferente da\nassinatura mais antiga do ClickSign, mostramos essa lista e deixamos a\ndecisão (manter ou sobrescrever) sempre com quem acionou a sincronização —\na integração nunca decide isso sozinha.",
    "source_path": "src/components/admin-pages/ClicksignContractStartConflictDialog.tsx",
    "audience": [],
    "content_hash": "6c0dd8e906ea21d5af7eb29fa7231b93"
  },
  {
    "doc_key": "rule:ClicksignDisconnectDialog",
    "kind": "rule",
    "title": "Regra — ClicksignDisconnectDialog",
    "content": "Ao desativar a integração, pergunta se os dados criados por ela devem ser\nmantidos ou removidos. Cadastros feitos manualmente nunca são apagados.",
    "source_path": "src/components/admin-pages/ClicksignDisconnectDialog.tsx",
    "audience": [],
    "content_hash": "c93bcbf9eaf9c9de60b22eff8a2ed757"
  },
  {
    "doc_key": "rule:ClicksignImportDialog",
    "kind": "rule",
    "title": "Regra — ClicksignImportDialog",
    "content": "NOVOS CADASTROS (mockup aprovado, 08/11/2026): aberta pelo \"Atualizar Dados\" do ClickSign quando\nalgum contratante dos contratos ainda não tem cadastro. Um cartão por contratante (só o\ncontratante do documento, nunca sócios/testemunhas): nome + olho (abre o contrato no leitor) e\netiqueta Novo / Possível Duplicata; possíveis duplicatas sugerem o vínculo ao cadastro existente.",
    "source_path": "src/components/admin-pages/ClicksignImportDialog.tsx",
    "audience": [],
    "content_hash": "bc426c7922e62eda2632a7dea66064ef"
  },
  {
    "doc_key": "rule:clusterByProximity",
    "kind": "rule",
    "title": "Regra — clusterByProximity",
    "content": "Encadeia os itens de um grupo empatado pelo vizinho mais próximo (rota\ncurta): parte do primeiro item do grupo e, a cada passo, escolhe entre os\nrestantes aquele que está mais perto do ÚLTIMO item já encadeado — não do\nprimeiro. Pedido explícito, com exemplo real: \"casa da Patrícia\" → o\npróximo deve ser quem está mais perto DELA (ex.: \"casa do Arthur\"), e o\nseguinte, mais perto do Arthur (ex.: \"studio da Eliete\") — não uma\npropriedade distante só porque pertence a um grupo com mais unidades\n(ex.: vários \"studios do Clayton\" longe dali). Isso também garante que\nimóveis no mesmo endereço apareçam juntos (distância ~0 = sempre o\npróximo escolhido). Imóveis sem coordenada cadastrada não competem nesse\ncritério; ficam ao final do grupo, na ordem que já tinham.",
    "source_path": "src/lib/arrival-sorting.ts",
    "audience": [],
    "content_hash": "7bb57d8ce7d452ae85a0bb5a3783d3ff"
  },
  {
    "doc_key": "rule:COMMERCIAL_QUESTION",
    "kind": "rule",
    "title": "Regra — COMMERCIAL_QUESTION",
    "content": "Pergunta comercial ou de disponibilidade (datas, vaga, valor, reserva, mínimo de noites): numa falha técnica NÃO\nrecebe o aviso de contingência (soa como SAC e não responde nada a quem quer reservar). Vai só para a equipe,\ncom urgência alta (diretiva de 12/11/2026, caso Tais).",
    "source_path": "src/lib/guest-ai/slot.server.ts",
    "audience": [],
    "content_hash": "1cbdf7c6b13de04c3fe10196f81dfad6"
  },
  {
    "doc_key": "rule:COMMITMENT_AUTHORIZATION",
    "kind": "rule",
    "title": "Regra — COMMITMENT_AUTHORIZATION",
    "content": "Regra de autorização por tipo de compromisso (exaustiva: o compilador exige todos os tipos).\n`true` = o tipo está coberto por uma autorização real do sistema neste turno.",
    "source_path": "src/lib/guest-ai/validation/semantic-validator.ts",
    "audience": [],
    "content_hash": "ea97631ee98c1798f09b04cc89c37477"
  },
  {
    "doc_key": "rule:COMMITMENT_KINDS",
    "kind": "rule",
    "title": "Regra — COMMITMENT_KINDS",
    "content": "Tipos de compromisso operacional. São categorias para o SISTEMA autorizar ou recusar, não frases:\nnada aqui restringe vocabulário. Na F2-B nenhuma fonte de autorização existe para alterações,\nexceções, benefícios ou ações executadas (B2.4+), então esses tipos nunca são autorizados.",
    "source_path": "src/lib/guest-ai/orchestrator/contracts.ts",
    "audience": [],
    "content_hash": "6bbd2d1059bb6a2c7e501ad01d53618d"
  },
  {
    "doc_key": "rule:commitPrediction",
    "kind": "rule",
    "title": "Regra — commitPrediction",
    "content": "Grava uma previsão. `side` decide EM QUAL LINHA do banco ela cai\n(`guest_arrival_status.kind`), e `target` decide com quais identificadores\n— os da linha daquele lado, nunca os do card que abriu o editor. As duas\nprevisões da mesma estadia vivem em registros diferentes: por construção,\nnão há como uma sobrescrever a outra.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "c985da08335d34800968b717a3992aa6"
  },
  {
    "doc_key": "rule:compareArrivalRowsServer",
    "kind": "rule",
    "title": "Regra — compareArrivalRowsServer",
    "content": "Ordem base do SERVIDOR (o painel reordena as listas pendentes com a regra\ncompleta, que ainda inclui giro e proximidade). Grupos: atrasado → pendente →\nconcluído. Atrasado e pendente: dia e horário do mais cedo para o mais tarde.\nConcluído: o mais recente primeiro. Empate: nome do imóvel A→Z.",
    "source_path": "src/lib/arrival-order.ts",
    "audience": [],
    "content_hash": "4e23e9d97c49d48634174bd6d692e94f"
  },
  {
    "doc_key": "rule:compareLateRows",
    "kind": "rule",
    "title": "Regra — compareLateRows",
    "content": "ATRASADOS (mesma regra para check-ins e checkouts): ficam no topo ordenados\npor TEMPO DE ATRASO (o que está esperando há mais tempo primeiro: data e\nhorário mais antigos), depois nome do PROPRIETÁRIO A→Z e nome do IMÓVEL A→Z.\nDevolve 0 quando nenhum dos dois é atrasado (aí vale a regra de cada lista).",
    "source_path": "src/lib/arrival-order.ts",
    "audience": [],
    "content_hash": "4538aec640637209f62327651cc3e48e"
  },
  {
    "doc_key": "rule:COMPLEX_PROPERTY_COLUMNS",
    "kind": "rule",
    "title": "Regra — COMPLEX_PROPERTY_COLUMNS",
    "content": "Visão de complexo (03/12/2026, caso Murilo): unidades da MESMA conta no mesmo endereço. O endereço só agrupa (nunca\nvai ao modelo); nome e descrição curta são públicos.",
    "source_path": "src/lib/guest-ai/data/projections.ts",
    "audience": [],
    "content_hash": "a548e24c794234a4fd2e27de4b1ac37c"
  },
  {
    "doc_key": "rule:COMPOSER_INPUT",
    "kind": "rule",
    "title": "Regra — COMPOSER_INPUT",
    "content": "O campo em si. Altura de linha travada para a pílula não crescer sozinha —\nera isso que deixava a barra do Atendimento mais alta que a do Assistente.",
    "source_path": "src/components/chat/composer-styles.ts",
    "audience": [],
    "content_hash": "ed9ab3243554b00d65ae2ecc079754d5"
  },
  {
    "doc_key": "rule:comPrazo",
    "kind": "rule",
    "title": "Regra — comPrazo",
    "content": "PRAZO PARA QUALQUER PROMESSA — e por que ela existe (11/09/2026).\n\nTodo `fetch` do navegador é eterno por padrão: numa rede móvel que congela,\nele não resolve NEM rejeita. Foi assim que o botão \"Registrar situação\"\nficou girando sem nunca liberar. Trocar o upload por XHR resolveu o envio do\narquivo — mas sobraram as outras três chamadas do mesmo caminho (renovar o\ntoken, criar a situação, anexar a mídia), todas com o mesmo defeito.\n\nDaqui em diante NADA no caminho de gravar um registro pode ficar pendurado.\nEstourou o prazo, vira erro visível com \"Tentar de novo\" — que é o pior\ncenário aceitável. Spinner eterno não é.",
    "source_path": "src/lib/media-upload.ts",
    "audience": [],
    "content_hash": "af6ff78ea3b75aa3ef3deb925ddaeea5"
  },
  {
    "doc_key": "rule:concludeManualCleaning",
    "kind": "rule",
    "title": "Regra — concludeManualCleaning",
    "content": "\"Finalizar Limpeza\" de uma manual. Mesmo retrato que a esteira grava no\navanço \"cleaning\" (`runAdvanceArrival`): tipo, valor, quem concluiu e a\ncompleta pendente de aprovação. `skip` é o \"Limpeza não será realizada\":\nencerra sem tipo nem valor, e por isso fica fora de todos os totais.\nGravado com a sessão da pessoa — a RLS da tabela é a mesma que deixa\navançar qualquer card da esteira, então o prestador finaliza a dele.",
    "source_path": "src/lib/manual-cleaning.functions.ts",
    "audience": [],
    "content_hash": "5b591c4e617211ab7586e8a4cbc697ab"
  },
  {
    "doc_key": "rule:CONECTORAS",
    "kind": "rule",
    "title": "Regra — CONECTORAS",
    "content": "Regra do titular (13/12/2026, sistema inteiro): todo título com a primeira letra de cada palavra maiúscula,\nexceto as palavras conectoras. Título em forma de PERGUNTA segue o português comum (só a 1ª letra).\nPalavras com maiúscula interna (ex.: \"iCal\", \"ConciergeIA\") ficam como estão.",
    "source_path": "src/lib/title-case.ts",
    "audience": [],
    "content_hash": "04ada248cc880255f14de6a3d65b305b"
  },
  {
    "doc_key": "rule:CONSTELACAO",
    "kind": "rule",
    "title": "Regra — CONSTELACAO",
    "content": "Os 4 destaques em telas menores que 1280 px (17/09/2026, opção C aprovada):\numa esfera \"IA\" no centro, ligada aos 4 recursos por linhas tracejadas em\nmovimento. Espaçamentos no celular (17/09/2026, pedido do cliente: \"um pouco\nmais\" que os 72 px anteriores): 96 px do celular até a constelação, da\nconstelação até a faixa de capacidades e da faixa até \"Como funciona\"\n(88 px da seção + `mb-2` da faixa). Títulos com iniciais maiúsculas, como o\ncliente editou no canvas.",
    "source_path": "src/components/landing/sections.tsx",
    "audience": [],
    "content_hash": "ff49de903a1737c38d77d65557d57636"
  },
  {
    "doc_key": "rule:CONTINGENCY_REASON",
    "kind": "rule",
    "title": "Regra — CONTINGENCY_REASON",
    "content": "Contingência de tempo (12/11/2026, caso Gilmar: \"não consigo acesso a senha wifi\" ficou sem resposta porque a\ngeração estourou e o fallback só tratava pedidos de horário). Mensagem com conteúdo nunca fica sem dono: a\nconversa sobe para a equipe com urgência alta. REVISADO em 14/11/2026 (auditoria): o aviso fixo (\"já acionei\nnossa equipe\") foi REMOVIDO — soa a SAC, é voz passiva de protocolo e contraria o roteiro (\"encaminhamento 100%\nsilencioso\"). O hóspede não recebe texto pré-fabricado; a equipe é avisada nos bastidores.",
    "source_path": "src/lib/guest-ai/slot.server.ts",
    "audience": [],
    "content_hash": "7df13a773afa365402998beb74183bb6"
  },
  {
    "doc_key": "rule:contratanteBlock",
    "kind": "rule",
    "title": "Regra — contratanteBlock",
    "content": "Recorta o trecho do \"CONTRATANTE\" — do rótulo até o próximo bloco\n(CONTRATADA/CONTRATADO, cláusula, objeto…). Se não achar, devolve o\ninício da página para a IA analisar mesmo assim.",
    "source_path": "src/lib/contract-extract.server.ts",
    "audience": [],
    "content_hash": "81593a28310de075cb3d992a743ae6b4"
  },
  {
    "doc_key": "rule:ConversationContext",
    "kind": "rule",
    "title": "Regra — ConversationContext",
    "content": "Contexto autorizado de um turno. `guest.credentials` é SEMPRE `null` (o Orchestrator recusa\nqualquer outro valor). Histórico e posse humana detalhada chegam na B2; aqui o contrato já existe.",
    "source_path": "src/lib/guest-ai/orchestrator/contracts.ts",
    "audience": [],
    "content_hash": "561309d8b8a18d369ec194b9ecf78e56"
  },
  {
    "doc_key": "rule:ConversationOwnershipRow",
    "kind": "rule",
    "title": "Regra — ConversationOwnershipRow",
    "content": "Linha de `property_chat_conversations` (projeção `CONVERSATION_OWNERSHIP_COLUMNS`). Conversa,\nchamado e assunto NÃO são equivalentes: não existe tabela de chamados, então o único \"chamado\" é\no encaminhamento registrado na conversa, e o seu ASSUNTO é o motivo do encaminhamento\n(`handoff_reason`), quando houver. Outros assuntos da mesma conversa seguem elegíveis.",
    "source_path": "src/lib/guest-ai/orchestrator/case-ownership.ts",
    "audience": [],
    "content_hash": "f00ab3efe6d6a3ac0d49bc01318c9b7f"
  },
  {
    "doc_key": "rule:copyText",
    "kind": "rule",
    "title": "Regra — copyText",
    "content": "Regra do titular (13/12/2026, sistema inteiro): NÃO existe ícone de copiar. Quem quer copiar\numa informação clica direto em cima dela; o sistema copia e avisa \"Copiado\".",
    "source_path": "src/components/ds/CopyValue.tsx",
    "audience": [],
    "content_hash": "229399579cf5d06995c86d3e8536475a"
  },
  {
    "doc_key": "rule:CORNER_BACK_CLASS",
    "kind": "rule",
    "title": "Regra — CORNER_BACK_CLASS",
    "content": "\"VOLTAR\" DE CANTO (11/11/2026, mockup aprovado): quando a ação da janela é VOLTAR (ex.: do detalhe de um\nlançamento para a lista, dentro da MESMA janela), a aba do canto superior direito vira \"‹ Voltar\" no lugar do\n\"X\" — mesma aba, mesma curva e mesmo tom do X oficial, só mais larga (ícone + palavra). Nunca um botão\n\"Voltar\" solto no corpo da janela. Quem fecha de vez é o \"X\" da tela de origem. Use `DialogContent onBack`.",
    "source_path": "src/components/ui/corner-close.ts",
    "audience": [],
    "content_hash": "ca1f335d973762b91287f1009f0f0152"
  },
  {
    "doc_key": "rule:CORNER_CLOSE_CLASS",
    "kind": "rule",
    "title": "Regra — CORNER_CLOSE_CLASS",
    "content": "X OFICIAL DE CANTO — padrão do sistema inteiro (opção C do mockup aprovado em 08/11/2026: o X da janela\n\"Detalhes da limpeza\"). Aba de 32px colada no canto superior direito, curva de 12px embaixo à esquerda,\ncanto de cima acompanhando o raio da janela, VÉU ESCURO TRANSLÚCIDO (preto 35%, 55% no hover/toque) e\nícone branco. Antes a aba usava um tom sólido misturado do `--card`, quase igual ao da janela porém\nacinzentado: virava uma \"mancha\" quadrada que apagava o filete dourado do topo.\nTOM QUE ACOMPANHA O TEMA (08/11/2026, pedido do titular): o véu preto gritava no tema claro e sumia no\nescuro. Agora a aba é a cor do TEXTO do tema (`--foreground`) a 9% (16% no hover) e o ícone a 70%\n(100% no hover): no claro vira um bege suave; no escuro, um marfim discreto que aparece.\nToda janela/painel/bolha com X de canto usa ESTA classe — nunca uma cópia local.",
    "source_path": "src/components/ui/corner-close.ts",
    "audience": [],
    "content_hash": "36dc19e9674b600b2fd5bf3f19582a2a"
  },
  {
    "doc_key": "rule:CORNER_COVER_CLOSE_CLASS",
    "kind": "rule",
    "title": "Regra — CORNER_COVER_CLOSE_CLASS",
    "content": "ABA DE CANTO SOBRE A CAPA (13/11/2026, mockups de Limpeza e Recorrência — decisão do titular: \"mockup nas\njanelas com capa\"). Quando a janela abre com a foto do imóvel no topo, a aba é um VÉU ESCURO translúcido\n(rgba(20,18,16,.62)) com texto branco, para ler sobre a foto. \"X\": 32px, curva 12px embaixo à esquerda.\n\"‹ Voltar\": 38px de altura, 13px negrito, curva 14px.",
    "source_path": "src/components/ui/corner-close.ts",
    "audience": [],
    "content_hash": "318a89189982f033b02d66ac95c60b11"
  },
  {
    "doc_key": "rule:COUNTRIES",
    "kind": "rule",
    "title": "Regra — COUNTRIES",
    "content": "ETAPA 1 · SEUS DADOS (board 3.1 a 3.8; espelho do Meu Perfil). Pessoa física obrigatória (nome, CPF, nascimento,\ntelefone; o e-mail do login vem travado). \"Sou Empresa (CNPJ)\" abre a empresa: o CNPJ é consultado sozinho na\nReceita Federal ao completar os 14 dígitos; o que a Receita devolve entra travado; CNPJ inativo não avança e,\ncom a Receita fora do ar, não há plano B (os dados da empresa só vêm da Receita).",
    "source_path": "src/components/onboarding/StepSeusDados.tsx",
    "audience": [],
    "content_hash": "afc4c339a9e05c3aad8b182d82c179fd"
  },
  {
    "doc_key": "rule:COUNTRY_ALIASES",
    "kind": "rule",
    "title": "Regra — COUNTRY_ALIASES",
    "content": "PONTOS DO OUTRO LADO DA FRONTEIRA (auditoria das recomendações, 24/09/2026).\n\nEm cidade de fronteira (Foz do Iguaçu), o raio de 35–50 km da geração pega\nlugares no Paraguai e na Argentina. O anfitrião de Foz queria esses pontos\nseparados — e, sem ter como fazer isso, renomeou a categoria GLOBAL\n\"Compras\" para \"No Paraguai\", o que contaminou os guias de todas as outras\ncidades. Agora isso sai sozinho: quando o endereço do lugar está em OUTRO\npaís que não o da cidade do guia, a categoria vira \"No Paraguai\" / \"Na\nArgentina\" / etc. Numa cidade sem fronteira por perto, nenhum lugar cai\nnessa regra — a categoria continua a do tipo (Compras, Restaurantes…).",
    "source_path": "src/lib/poi-country.ts",
    "audience": [],
    "content_hash": "7ff44bda694c0907866647f30100ff8f"
  },
  {
    "doc_key": "rule:CoverImage",
    "kind": "rule",
    "title": "Regra — CoverImage",
    "content": "FOTO DE CAPA À PROVA DE LINK QUEBRADO (05/10/2026).\n\nAs capas dos imóveis vêm do Airbnb (`a0.muscache.com`). Quando o anfitrião\ntroca ou apaga a foto lá, o endereço salvo passa a devolver 404 — e a tela\nficava com um quadrado escuro, sem explicação (caso \"Casa Completa Próx. a\nAvenida Turística\": a 1ª foto saiu do ar, as outras três seguiam ótimas).\n\nAgora recebe a lista de candidatas (capa + galeria) e tenta uma a uma; só\nquando TODAS falham aparece \"Sem foto\", e nunca um vazio.",
    "source_path": "src/components/ui/cover-image.tsx",
    "audience": [],
    "content_hash": "23b4eae676a74dab3cfcdc91a7773b47"
  },
  {
    "doc_key": "rule:createCardSetupIntent",
    "kind": "rule",
    "title": "Regra — createCardSetupIntent",
    "content": "Janela de cartão dentro do sistema (Stripe Elements): prepara o cadastro do cartão da conta.\nServe para conta isenta, conta paga e troca depois de pagamento recusado.",
    "source_path": "src/lib/billing/billing.functions.ts",
    "audience": [],
    "content_hash": "ac4bf71e9b3350d76328bf7e35be5804"
  },
  {
    "doc_key": "rule:createGuidePreviewToken",
    "kind": "rule",
    "title": "Regra — createGuidePreviewToken",
    "content": "Emite um token curto para pré-visualizar o guia (inclusive rascunhos).\n A RLS de `properties` garante que só quem tem acesso ao imóvel recebe.",
    "source_path": "src/lib/guide-preview.functions.ts",
    "audience": [],
    "content_hash": "f748e593c76b7da6d2b2ca9d510f4016"
  },
  {
    "doc_key": "rule:createLinkedTask",
    "kind": "rule",
    "title": "Regra — createLinkedTask",
    "content": "Abre a pendência no Kanban para as categorias que exigem ação\n(objeto esquecido / dano / manutenção). Devolve o id da tarefa criada, ou\nnull quando a categoria não gera pendência.\n\nA tarefa nasce ligada à reserva E ao imóvel — os dois vínculos que o\ncliente pediu — reaproveitando exatamente os campos que `tasks` já tinha\n(property_id + log_id + reservation_id), com o mesmo insert de\n`createTask` (tasks.functions.ts).",
    "source_path": "src/lib/reservation-records.functions.ts",
    "audience": [],
    "content_hash": "8951ade053510905855fad89e733609e"
  },
  {
    "doc_key": "rule:createManualBlock",
    "kind": "rule",
    "title": "Regra — createManualBlock",
    "content": "`push: false` (usado pela tela, 17/10/2026): grava e devolve sem esperar o ENVIO aos anúncios (Channex →\nAirbnb e gêmeo), que levava dezenas de segundos dentro do mesmo pedido e prendia a tela no \"Bloqueando…\".\nDesde 06/12/2026 a resposta só sai depois de os deltas estarem na fila ARI (`enqueuePropertyAvailability`);\no envio segue em segundo plano e a tela ainda chama `syncBlockAvailability`, com aviso próprio.",
    "source_path": "src/lib/manual-blocks.server.ts",
    "audience": [],
    "content_hash": "247926c58c50b2105d81f3263cfc5671"
  },
  {
    "doc_key": "rule:createManualBlockFn",
    "kind": "rule",
    "title": "Regra — createManualBlockFn",
    "content": "Criar / alterar / liberar (06/12/2026): ao responder, os deltas de disponibilidade da mudança JÁ estão em\n`channex_ari_outbox` (`enqueuePropertyAvailability`, dentro da mesma chamada); o envio à Channex segue em segundo\nplano e pelo cron de 1 minuto. `syncBlockAvailabilityFn` continua como confirmação com aviso na tela, não como a\núnica chance de a mudança chegar ao Airbnb.",
    "source_path": "src/lib/manual-blocks.functions.ts",
    "audience": [],
    "content_hash": "90eb8fef01ebb93f3ff05c2085daa55c"
  },
  {
    "doc_key": "rule:createServiceRecord",
    "kind": "rule",
    "title": "Regra — createServiceRecord",
    "content": "Cria um SERVIÇO já realizado (Manutenção, Danos, Outro ou situação criada\npelo usuário): imóvel ou reserva → prestador → data → valor. Mora em `tasks`\ncomo pendência concluída, que é exatamente o que a aba Serviços lê para\n\"Serviços Extras\" (cartões, gráficos e Top 5): situação =\n`situation`, quem resolveu = prestador, dia = `completed_at`, custo =\n`amount_spent_cents`.\n\nTrava de permissão: a mesma do dinheiro de limpeza (dono da conta ou quem\nrecebeu \"Aprovar limpeza completa\") — quem faz o serviço não cria a própria\ncobrança. Quem não tem a permissão continua com o registro simples.",
    "source_path": "src/lib/service-situations.functions.ts",
    "audience": [],
    "content_hash": "489ba8cf43b801dc3d78af3ffa5a7514"
  },
  {
    "doc_key": "rule:CREDENTIAL_ENTRY_PREFIX",
    "kind": "rule",
    "title": "Regra — CREDENTIAL_ENTRY_PREFIX",
    "content": "CREDENCIAIS PERSONALIZADAS DO DOSSIÊ (02/12/2026, GOVERNANCE.md Pilar 8): linha de `property_playbook_entries` com\nchave `custom:cred:<chave>` guarda um segredo sem coluna própria (código do alarme, senha do portão dos fundos).\nNunca entra no conhecimento do modelo (só a existência); o valor só sai por `fetchSensitiveCredentials` (D9).",
    "source_path": "src/lib/guest-ai/data/projections.ts",
    "audience": [],
    "content_hash": "b4a33015413d5b706043cbc954715791"
  },
  {
    "doc_key": "rule:CREDENTIAL_TOKENS",
    "kind": "rule",
    "title": "Regra — CREDENTIAL_TOKENS",
    "content": "Dentre eles, o que é CREDENCIAL (código, PIN, senha, segredo): nunca vira fato. Credencial só chega ao hóspede\npela D9 (`CredentialGrant`, com janela de liberação e vetos de no-show/checkout); um fato G a entregaria fora dela.",
    "source_path": "src/lib/airbnb-host-api.ts",
    "audience": [],
    "content_hash": "a4cbf4041070df14943a1116464db51b"
  },
  {
    "doc_key": "rule:CredentialsMissingBanner",
    "kind": "rule",
    "title": "Regra — CredentialsMissingBanner",
    "content": "AVISO \"CREDENCIAIS FALTANDO\" (Fase 45, 12/12/2026): fica no topo de todas as abas do Dashboard\n(layout `admin.dashboard.tsx`, junto do cartão de onboarding) enquanto a conta tiver imóveis ativos sem\ncódigo da porta, código do portão E senha do Wi-Fi. O botão abre \"Credenciais rápidas\" com todos eles.\nSem piscada: nada aparece até a consulta responder; falha de consulta = não desenha.\nTexto em `text-foreground` sobre o fundo `bg-warning/10` (o `warning-foreground` do sistema é a cor\ndo fundo da página e sumiria nessa faixa clara).",
    "source_path": "src/components/dashboard/CredentialsMissingBanner.tsx",
    "audience": [],
    "content_hash": "f8f74b1ebef987ed6d93e16fce8fefd6"
  },
  {
    "doc_key": "rule:CRITICAL_ACTION_KINDS",
    "kind": "rule",
    "title": "Regra — CRITICAL_ACTION_KINDS",
    "content": "AÇÕES CRÍTICAS (decisão do titular, 03/12/2026): remoção de bloqueio na\nChannex, alteração soberana no Dossiê, marcação de no-show, despesa\nfinanceira e ações em lote NUNCA são automáticas. Mesmo com a confirmação\nautomática ligada (`profiles.assistant_auto_confirm`), o cartão com botões\nexplícitos aparece. A regra mora no código, não só no prompt: o servidor\ndevolve `autoConfirm=false` e a interface confere de novo antes de executar.",
    "source_path": "src/lib/assistant-types.ts",
    "audience": [],
    "content_hash": "e4ff7ec881a19de50f71ccc58e042dab"
  },
  {
    "doc_key": "rule:currentAuthUserIdSync",
    "kind": "rule",
    "title": "Regra — currentAuthUserIdSync",
    "content": "Lê o id do usuário da sessão do Supabase de forma síncrona, direto do\nlocalStorage — o cache precisa saber de quem é ANTES de reidratar a tela.",
    "source_path": "src/lib/auth-user-sync.ts",
    "audience": [],
    "content_hash": "99f9a0549dda6ca99eef20a77ac24fb4"
  },
  {
    "doc_key": "rule:DateEditor",
    "kind": "rule",
    "title": "Regra — DateEditor",
    "content": "Calendário no MESMO padrão já usado em outros pontos do sistema (ex.:\n\"Prazo\" do card de tarefa) — Popover + Calendar do design system, em vez\ndo seletor nativo do navegador (que além de destoar do tema, em alguns\nambientes simplesmente parava de abrir depois do primeiro valor\nescolhido). Pedido explícito, 05/09/2026.\n\nA confirmação (`onChange`) só dispara quando o popover FECHA, nunca no\nclique do dia em si — assim o card não \"pula\" de lista/ordenação no meio\nda edição, dando tempo do usuário ajustar também o horário antes da\nprevisão ser efetivamente salva (mesmo pedido). Fechar sem escolher nada\nnão altera o valor.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "ea31ea92e4d0ab8e5ad3511d50f5d855"
  },
  {
    "doc_key": "rule:DateStr",
    "kind": "rule",
    "title": "Regra — DateStr",
    "content": "LIMPEZA CRIADA MANUALMENTE (mockup \"Nova limpeza em perguntas · v2.1\",\naprovado 02/10/2026 — \"implementar a possibilidade de 'criar limpeza'\nmanualmente, direcionando para um determinado prestador com preços manuais\ne vinculando a um imóvel ou a uma reserva\").\n\nCOMO É GUARDADA: uma linha em `guest_arrival_status` com `kind = 'checkout'`\ne `manual = true`, sem `log_id` nem `reservation_id`. Mora na MESMA tabela\ndas limpezas da esteira de propósito: tudo que soma limpeza (totais, ranking\ne gráficos da aba Limpeza, aprovação da completa) lê essa tabela por imóvel,\nentão a manual entra nesses números sem nenhuma conta paralela. Decisão do\ncliente: \"entra direto em Fila de Limpeza e segue o mesmo caminho das outras\n(finalizar, aprovação da completa, totais e ranking)\".\n\nPOR QUE A RESERVA VINCULADA FICA EM `manual_reservation_id` (e não em\n`reservation_id`): a esteira identifica a limpeza DA SAÍDA de uma reserva\npor `reservation_id` — existe um índice único (reserva, kind) e dezenas de\nconsultas contam com \"uma linha por reserva\". Uma limpeza extra na mesma\nreserva (ex.: no meio da estadia) precisa conviver com a da saída, então ela\nsó APONTA para a reserva; nunca ocupa o lugar dela.\n\nREGRAS (respostas do cliente, 02/10/2026):\n · Já nasce liberada: `status = 'done'`, que é o que a esteira chama de\n \"Fila de Limpeza\". Só aparece no quadro a partir do dia marcado\n (`manual_date`) — \"pode agendar para outro dia, que seja para o futuro\n somente... aparece na fila só naquele dia\". Hoje vale; passado não.…",
    "source_path": "src/lib/manual-cleaning.functions.ts",
    "audience": [],
    "content_hash": "6b997d597eb8aa44882117251846e3de"
  },
  {
    "doc_key": "rule:ddmm",
    "kind": "rule",
    "title": "Regra — ddmm",
    "content": "Peças da TRILHA DE PERGUNTAS do \"+\" (Nova limpeza e Novo registro): a\npergunta que recolhe com o check verde, o cartão de escolha e a lista em\npoço com busca de uma linha. Ficam num arquivo próprio para o \"+ Registro\"\nnão precisar importar a Limpeza avulsa (e o servidor dela) só por isso.",
    "source_path": "src/components/dashboard/TrailParts.tsx",
    "audience": [],
    "content_hash": "e3e20bdcfe1c4a21bd41fc1204272382"
  },
  {
    "doc_key": "rule:ddmmyyyy",
    "kind": "rule",
    "title": "Regra — ddmmyyyy",
    "content": "CARD DE UMA LIMPEZA CRIADA MANUALMENTE (mockup \"Nova limpeza\", aprovado\n02/10/2026: nome do imóvel + nome do proprietário, selo \"Manual\" e a linha\n\"Sem reserva · Limpeza normal · R$ 150,00\").\n\nPOR QUE É UM CARD PRÓPRIO, e não o `ArrivalCard` da esteira: aquele card é\ntodo construído em volta de uma estadia — previsão de chegada/saída,\nengajamento do hóspede, registros e histórico da reserva, \"voltar ao status\nanterior\". Nada disso existe numa limpeza avulsa, e ligar cada peça com um\n\"se for manual, esconde\" espalharia a exceção por mil linhas. Aqui fica só\no que a limpeza manual tem.\n\nO que ele reaproveita, sem redesenhar:\n · a casca dos cards da fila (mesmo raio, borda e fundo do `ArrivalCard`);\n · o botão \"Finalizar Limpeza\" (mesmas classes; o texto corta com\n reticências, nunca os ícones — regra de 30/09/2026);\n · o quadrado do prestador (`CleaningProviderAvatar`), que troca o\n responsável só desta limpeza;\n · a chave de acesso (`PropertyAccessButton`), que é onde mora o botão do\n Maps desde 01/10/2026 — então a regra \"nome do imóvel sempre com\n proprietário e Maps\" continua valendo;\n · \"Limpeza não será realizada\" no menu \"⋮\", com a mesma confirmação.\n\nTipo e valor foram definidos na criação: finalizar NÃO pergunta o tipo de\nnovo. O \"Desfazer\" de 5 s devolve a limpeza para a fila.",
    "source_path": "src/components/dashboard/ManualCleaningCard.tsx",
    "audience": [],
    "content_hash": "8667bdf5dc2b1e2f3339eef3db2351f2"
  },
  {
    "doc_key": "rule:decide",
    "kind": "rule",
    "title": "Regra — decide",
    "content": "RESPOSTA INSTANTÂNEA (pedido explícito, 17/09/2026, com print: \"cliquei\nem 'normal' e ele ficou carregando... as respostas de QUALQUER ação\nprecisam ser INSTANTÂNEAS\").\n\nO clique já mexe na tela: o item sai do bloco e os cards de cima mudam\nna hora (otimista). O servidor confirma em segundo plano; se ele falhar\n— ou não responder em 15s — tudo volta como estava e aparece o erro.\nNada de botão girando: não existe mais estado de \"carregando\" aqui.\nOs outros usuários recebem pelo canal ao vivo do dashboard.",
    "source_path": "src/components/dashboard/CleaningApprovalPanel.tsx",
    "audience": [],
    "content_hash": "bb926ed5ca5f090d5e76b4305c504cb7"
  },
  {
    "doc_key": "rule:decideAudiences",
    "kind": "rule",
    "title": "Regra — decideAudiences",
    "content": "Audiências do Dossiê concedidas ao interlocutor.\n - P (Público): qualquer interlocutor com identidade/escopo já validados, mesmo sem reserva.\n - G (Reserva Ativa): só com reserva confirmada, não cancelada, sem no-show e antes do fim da estadia.\n - I (Equipe Interna): NUNCA para um hóspede.\nCredenciais NÃO passam por aqui: seguem exclusivamente a D9.",
    "source_path": "src/lib/guest-ai/policy/engine.ts",
    "audience": [],
    "content_hash": "36752224feb33beeebda769b12e945ae"
  },
  {
    "doc_key": "rule:DECISION_FORMAT_SPEC_V7",
    "kind": "rule",
    "title": "Regra — DECISION_FORMAT_SPEC_V7",
    "content": "Etapa 2.1B · Fase 2 — descrição do formato v7 (SÓ com a chave ligada). É a v6 inteira (mesmo texto, gerado das mesmas\nconstantes) + `unitRefs` e `answers`. A v6 (`DECISION_FORMAT_SPEC`) não muda.",
    "source_path": "src/lib/guest-ai/orchestrator/decision.ts",
    "audience": [],
    "content_hash": "247a2b191fc2b588541a3ba09c2aa4b0"
  },
  {
    "doc_key": "rule:DECISION_KINDS",
    "kind": "rule",
    "title": "Regra — DECISION_KINDS",
    "content": "DECISÃO HUMANA COM 1 CLIQUE (10/11/2026, mockup e SQL aprovados pelo titular) — parte PURA, compartilhada\nentre servidor e tela. Nada aqui lê banco ou chama modelo.\n\nFluxo: o hóspede pede uma exceção (late check-out, entrada antecipada, concessão operacional) → a IA NÃO\nresponde (sem frase de espera) → abre UMA decisão pendente (`guest_ai_human_decisions`) com pergunta curta e\n2–4 botões → a equipe clica → a ação oficial roda e a IA manda UMA resposta ao hóspede (salvo \"Eu assumo\").\nEnquanto houver decisão pendente na conversa, a IA fica em silêncio absoluto (slot).",
    "source_path": "src/lib/guest-ai-decision.ts",
    "audience": [],
    "content_hash": "ce4c7badb581860f0ef62b3b3da310f8"
  },
  {
    "doc_key": "rule:decisionKindFromRequests",
    "kind": "rule",
    "title": "Regra — decisionKindFromRequests",
    "content": "Pedido formal declarado pelo modelo ⇒ tipo de decisão. Só exceções que a EQUIPE concede no dia a dia; datas,\nhóspedes, preço e cancelamento dependem da plataforma e seguem o encaminhamento normal.",
    "source_path": "src/lib/guest-ai-decision.ts",
    "audience": [],
    "content_hash": "17c6d093945323cc97dd218cc2d55227"
  },
  {
    "doc_key": "rule:decisionRecordText",
    "kind": "rule",
    "title": "Regra — decisionRecordText",
    "content": "LINHA DE REGISTRO (25/11/2026, mockup ATD-D17/M18): depois da decisão a faixa sai e fica, no MESMO ponto da\nconversa, uma linha discreta com o que foi decidido (o \"quem · quando\" a tela acrescenta). `**…**` = negrito.",
    "source_path": "src/lib/guest-ai-decision.ts",
    "audience": [],
    "content_hash": "dee5d4b2e7144525c60a3ac9c6148f0b"
  },
  {
    "doc_key": "rule:DecisionStrip",
    "kind": "rule",
    "title": "Regra — DecisionStrip",
    "content": "FAIXA DA DECISÃO DA EQUIPE (25/11/2026, mockups ATD-D09/M10/D18/M21): de ponta a ponta, no formato da faixa do\nmotivo e da nota interna, em azul suave, logo ABAIXO da mensagem do hóspede que originou o pedido — corre junto\ncom a conversa (mensagens novas entram abaixo dela). Texto com o fato (negritos), sem cabeçalho nem pergunta;\nbotões pequenos, o que mais beneficia o anfitrião em destaque e primeiro; sem \"Eu Assumo a Conversa\".\nAo clicar: o botão escolhido mostra o envio (\"Cobrando Meia Diária…\"), os demais apagam e o campo de mensagem\nbloqueia (`onSendingChange`) até a IA entregar a resposta; então a faixa sai e fica a linha de registro.",
    "source_path": "src/components/handoff/DecisionCard.tsx",
    "audience": [],
    "content_hash": "4f938f6681adc2af01bab15e2a7377fa"
  },
  {
    "doc_key": "rule:dedupeFormLogs",
    "kind": "rule",
    "title": "Regra — dedupeFormLogs",
    "content": "Dedupe apenas submissões repetidas do MESMO formulário para a MESMA\nestadia (nunca mescla reservas back-to-back na mesma unidade — checkout\nfaz parte da identidade, pois um hóspede pode sair no mesmo dia que outro\nentra). Compartilhado entre o Kanban (buildArrivalRows) e o agregado de\nengajamento do Dashboard (getGuideEngagement) para que os dois nunca\n\"casem\" hóspedes diferentes com a mesma reserva.",
    "source_path": "src/lib/arrival-board.server.ts",
    "audience": [],
    "content_hash": "e8396655bc05b566a9cc1b5b5c33218b"
  },
  {
    "doc_key": "rule:dedupeStays",
    "kind": "rule",
    "title": "Regra — dedupeStays",
    "content": "Uma estadia (imóvel + entrada + saída) gera um único card.\n\nA CHANNEX MANDA (pedido explícito, 16/10/2026): quando a mesma estadia\nexiste no histórico importado do Airbnb (`source = \"airbnb\"`, antigo iCal)\ne na Channex (`source = \"channex\"`), TODOS os dados vêm da linha da Channex\n— valor, comissão, hóspede, canal, status da reserva.\n\nUma única exceção, só de IDENTIDADE: o status gravado pela equipe\n(`guest_arrival_status.reservation_id`) está preso ao id da linha em que foi\ngravado. Se foi na do histórico, a linha resultante leva o id dela (senão o card\nvoltaria a \"pendente\"), mas com o conteúdo da Channex.\n\nSem `source` nas linhas (chamadores antigos) vale a regra anterior: fica a\nlinha que já tem status e, entre iguais, a mais recente.",
    "source_path": "src/lib/arrival-board.server.ts",
    "audience": [],
    "content_hash": "d61cef6ccf89b3dbf1379c51b5662b66"
  },
  {
    "doc_key": "rule:DEFAULT_BOOKING_WINDOW_DAYS",
    "kind": "rule",
    "title": "Regra — DEFAULT_BOOKING_WINDOW_DAYS",
    "content": "PRAZO DO ANÚNCIO: o bloqueio manual é uma ação administrativa do anfitrião (manutenção, uso próprio, venda\ndireta), então a antecedência mínima de reserva do HÓSPEDE (`minDays` / `booking_lead_time`) NUNCA restringe\no início: a primeira noite escolhível é sempre HOJE. O anúncio só limita o fim, pela janela máxima de reservas\n(`maxDays`). Com mais de um anúncio no imóvel vale o MAIOR máximo. Sem dado, usa o padrão.",
    "source_path": "src/lib/manual-block-conflict.ts",
    "audience": [],
    "content_hash": "3db9300aa57a4b4c0874eb2ff6f6feb8"
  },
  {
    "doc_key": "rule:DEFAULT_TZ",
    "kind": "rule",
    "title": "Regra — DEFAULT_TZ",
    "content": "Fuso horário do IMÓVEL (cidade/país), nunca o do aparelho do hóspede.\nTodas as contagens e horários exibidos no guia devem usar estas funções.",
    "source_path": "src/lib/property-timezone.ts",
    "audience": [],
    "content_hash": "c133080e51961339b4374115e172b6d8"
  },
  {
    "doc_key": "rule:defaultShowInCleaning",
    "kind": "rule",
    "title": "Regra — defaultShowInCleaning",
    "content": "Pedido explícito (07/09/2026): pendência de MANUTENÇÃO já nasce visível\npara a limpeza — a chave, nesse caso, serve para OCULTAR. Todas as outras\ncategorias nascem ocultas e a chave serve para MOSTRAR.\n\nVale para os dois caminhos de criação: o formulário \"Nova pendência\" e as\npendências abertas automaticamente a partir de um registro da reserva.\nUma vez criada, o valor é sempre o que estiver gravado — esta função só\ndecide o PADRÃO inicial.",
    "source_path": "src/lib/tasks-types.ts",
    "audience": [],
    "content_hash": "79655ce433b542cf5418297d7d066721"
  },
  {
    "doc_key": "rule:deleteReservationRecord",
    "kind": "rule",
    "title": "Regra — deleteReservationRecord",
    "content": "EXCLUIR = LIXEIRA OCULTA DE 30 DIAS (pedido explícito, 04/10/2026).\n\nO registro some NA HORA de todo o sistema (sai de `reservation_records`,\nentão aba Registros, clipe da reserva, contadores e card de limpeza deixam\nde enxergá-lo) e uma cópia completa — linhas do grupo, pendência automática\nque morreu junto e caminhos dos arquivos — vai para\n`reservation_records_trash`, que NINGUÉM lê pelo navegador. Os arquivos\nficam no storage; a varredura diária (`purgeExpiredRecordTrash`) apaga de\nvez o que passou de 30 dias.\n\nO QUE ESTAVA ERRADO (\"ao clicar em excluir ele sai e volta\"): o botão do\nvisualizador mandava só o id da linha PRINCIPAL. Numa situação com 2+\nmídias a principal tem irmãs, e a regra de \"apagar uma foto nunca apaga a\nsituação\" só tirava o arquivo dela e mantinha a linha viva — o refresh\ntrazia o registro de volta. Agora a tela manda o grupo inteiro numa única\nchamada e o servidor decide com o grupo todo à vista (sem corrida entre\napagamentos paralelos). A regra da foto avulsa continua valendo: só quando\nsobram irmãs FORA do que está sendo excluído.\n\nAlém disso o apagamento agora é conferido (`select` do que saiu): uma\npolítica de RLS que barre em silêncio vira erro na tela, não um registro\nque \"volta sozinho\".",
    "source_path": "src/lib/reservation-records.functions.ts",
    "audience": [],
    "content_hash": "b2d775aa80079ce72c3c68b1b535bcb5"
  },
  {
    "doc_key": "rule:DenseSections",
    "kind": "rule",
    "title": "Regra — DenseSections",
    "content": "Aplica a formatação compacta (Design System) a todas as Sections filhas.\n\n`variant=\"presence\"` (01/10/2026, mockup \"Editar guia — padrão Presença\"\naprovado): a MESMA anatomia dos quadrantes do Dashboard — casca\n`PANEL_SHELL` (luz do `ds-3d`, raio 14px), ícone em caixinha, título numa\nlinha com reticências e, à direita, um selo (contagem ou \"Pendente\"). É só\ndo editor de guia: o diálogo de proprietário/prestador, que também usa\n`DenseSections`, tem o próprio mockup aprovado e não muda.",
    "source_path": "src/components/editor/Section.tsx",
    "audience": [],
    "content_hash": "aeab3fadad64e567126021b9f10598d3"
  },
  {
    "doc_key": "rule:describeAreaGrant",
    "kind": "rule",
    "title": "Regra — describeAreaGrant",
    "content": "Tudo o que uma permissão libera: o próprio nó e TODOS os descendentes\n(páginas, abas, seções, ações), gerado do catálogo — nunca desatualiza.",
    "source_path": "src/lib/permissions/permission.areas.ts",
    "audience": [],
    "content_hash": "622002b0ff14f46a12f145e7157539ef"
  },
  {
    "doc_key": "rule:detectGuestArrivalEntry",
    "kind": "rule",
    "title": "Regra — detectGuestArrivalEntry",
    "content": "CHEGADA AO IMÓVEL = ENTRADA (decisão do titular, 03/12/2026): \"Chegamos\", \"Cheguei\", \"Acabamos de chegar\" — dito\ncomo fato, no imóvel (nunca aeroporto, cidade, a caminho, plano ou negação) — confirma o check-in pelas MESMAS\ntravas da confirmação de entrada (dia da entrada, depois do horário oficial ou entrada antecipada combinada pela\nequipe, reserva ativa, card pendente; `ops/policy.ts`). Aqui só a detecção: no turno corrente do hóspede (as\nmensagens dele depois da última fala de outro falante), a mensagem de chegada mais recente sem dificuldade, dúvida\nou negação nela nem depois dela. `null` = nenhuma.",
    "source_path": "src/lib/guest-ai/ops/assisted-entry.ts",
    "audience": [],
    "content_hash": "a8683c8f9ec51c5037d156f5393d8730"
  },
  {
    "doc_key": "rule:detectPausePreemption",
    "kind": "rule",
    "title": "Regra — detectPausePreemption",
    "content": "B2 (preempção): a pausa relida depois da cadeia mostra intervenção nova (ou ficou ilegível) ⇒ o\nresultado obtido antes é obsoleto e não pode ser usado.",
    "source_path": "src/lib/guest-ai/policy/human-pause.ts",
    "audience": [],
    "content_hash": "67f56836b1918560714c1e289df64475"
  },
  {
    "doc_key": "rule:detectStaffLateCheckout",
    "kind": "rule",
    "title": "Regra — detectStaffLateCheckout",
    "content": "Concessão de late checkout pela equipe no histórico recente. `null` = nada a fazer (sem mensagem da\nequipe sobre saída na janela, ou a mais recente não cita horário depois do oficial).",
    "source_path": "src/lib/guest-ai/ops/late-checkout.ts",
    "audience": [],
    "content_hash": "da3ee8855210648143127919495a69c9"
  },
  {
    "doc_key": "rule:diagnosisReliable",
    "kind": "rule",
    "title": "Regra — diagnosisReliable",
    "content": "Diagnóstico CONFIÁVEL: incerteza baixa ou média. Com incerteza alta a foto não permite concluir — a\nresposta deve perguntar ao hóspede (detalhe, outro ângulo) e nunca afirmar causa (regra do prompt).",
    "source_path": "src/lib/guest-ai/vision/analyzer.ts",
    "audience": [],
    "content_hash": "ac43cb7415efab1b6708e396f9e172db"
  },
  {
    "doc_key": "rule:DialogDateRow",
    "kind": "rule",
    "title": "Regra — DialogDateRow",
    "content": "Linha de topo das janelas \"como página\" (mockup aprovado, 22/10/2026): data dourada igual à das\npáginas (`PageShell`). O fechamento é só o \"X\" de canto (visível em todos os tamanhos de tela); a linha\nreserva 40px à direita para nunca ficar embaixo dele.",
    "source_path": "src/components/ui/dialog.tsx",
    "audience": [],
    "content_hash": "abf3d5be83df1ef0e119434eac274b9a"
  },
  {
    "doc_key": "rule:DictationField",
    "kind": "rule",
    "title": "Regra — DictationField",
    "content": "Campo de texto com DITADO. O microfone monta o gravador já gravando; ao\nparar, o áudio vai para a transcrição e o texto cai no campo (somando ao\nque já estava escrito, nunca substituindo).",
    "source_path": "src/components/dashboard/RecordSituationSheet.tsx",
    "audience": [],
    "content_hash": "a3e3bb3e1ff847e56bb3a4e65dae7545"
  },
  {
    "doc_key": "rule:diffPayload",
    "kind": "rule",
    "title": "Regra — diffPayload",
    "content": "Mudanças legíveis entre o cadastro anterior e o novo, já em frases\n prontas para a Linha do Tempo (não \"Campo: A → B\"). Início e fim do\n contrato viram frases próprias e independentes (\"Data de início do\n contrato alterada para X\"), e quando os dois mudam juntos (ex.: contrato\n novo com vigência completa) as duas frases se juntam numa só com \"e\" —\n cada uma só aparece quando aquele campo específico realmente mudou.",
    "source_path": "src/lib/stakeholders.functions.ts",
    "audience": [],
    "content_hash": "587d644cd63750935d1cba6ef32c1139"
  },
  {
    "doc_key": "rule:digits",
    "kind": "rule",
    "title": "Regra — digits",
    "content": "Perfil · quadrante Empresa. Toda consulta e toda gravação passam pelo SERVIDOR: o cliente nunca grava dado vindo\nda Receita por conta própria (o servidor consulta de novo e sobrescreve os campos bloqueados).",
    "source_path": "src/lib/company-profile.functions.ts",
    "audience": [],
    "content_hash": "adfbf85ec9058adf777b555a9a510ad2"
  },
  {
    "doc_key": "rule:disconnect",
    "kind": "rule",
    "title": "Regra — disconnect",
    "content": "Desconectar: desliga o Messages (anúncios e gêmeos), pausa a sincronização e arquiva os imóveis.\nNUNCA mexe no canal da Channex. Os dados já importados ficam guardados.",
    "source_path": "src/lib/airbnb-accounts.server.ts",
    "audience": [],
    "content_hash": "33ea736d9c771210edf2d587b0e6e805"
  },
  {
    "doc_key": "rule:discoverChannexFacts",
    "kind": "rule",
    "title": "Regra — discoverChannexFacts",
    "content": "Auto-descoberta da Channex (titular, 19/11/2026): varre `listing_meta` e `raw_settings` (até 3 níveis) e transforma toda\nchave ainda não mapeada, com valor primitivo útil, em `extra_channex_<caminho>`. Credenciais e ruído técnico ficam de fora;\na etiqueta (P/G) sai de `dynamicFactAudience`.",
    "source_path": "src/lib/airbnb-host-api.ts",
    "audience": [],
    "content_hash": "0da3307c510b1f628b9d1056d7303a50"
  },
  {
    "doc_key": "rule:discoverDynamicHostFacts",
    "kind": "rule",
    "title": "Regra — discoverDynamicHostFacts",
    "content": "Varre o primeiro e o segundo nível de `listing` e de `property_details`. Para cada chave nova com valor\nprimitivo útil (texto, número, booleano ou lista simples) gera `extra_<chave>`. Credenciais não viram fato.",
    "source_path": "src/lib/airbnb-host-api.ts",
    "audience": [],
    "content_hash": "ab2c23a51756dfba502ec8f968122dab"
  },
  {
    "doc_key": "rule:dispatchArrivalPushes",
    "kind": "rule",
    "title": "Regra — dispatchArrivalPushes",
    "content": "Entrega os avisos de um avanço de etapa em segundo plano (ver comentário em `runAdvanceArrival`). Cada aviso é\nisolado com o próprio `.catch`; a promessa devolvida resolve sem esperar os avisos quando há ciclo de vida de\nrequisição e nunca rejeita.",
    "source_path": "src/lib/dashboard.functions.ts",
    "audience": [],
    "content_hash": "f0b724beb4de59442418656a2333dd79"
  },
  {
    "doc_key": "rule:Draft",
    "kind": "rule",
    "title": "Regra — Draft",
    "content": "CREDENCIAIS RÁPIDAS (Fase 45, 12/12/2026): janela do onboarding para cadastrar, de uma vez, o método de\nentrada, o código da porta e o Wi-Fi de um ou vários imóveis. Grava nas MESMAS colunas do Dossiê\n(`savePropertyAccess`); os códigos já salvos nunca voltam para a tela. O rascunho fica só na memória\n(nunca no sessionStorage: são senhas), e o \"mostrar código\" sempre abre fechado.",
    "source_path": "src/components/dashboard/QuickCredentialsDialog.tsx",
    "audience": [],
    "content_hash": "fcf5565028f17d6901334e69ed115e13"
  },
  {
    "doc_key": "rule:DraftKind",
    "kind": "rule",
    "title": "Regra — DraftKind",
    "content": "O RASCUNHO DA SITUAÇÃO — os arquivos que a pessoa já capturou e que ainda\nnão saíram do aparelho.\n\nVive fora do componente porque três telas o tocam (a folha da situação, a\nlinha do tempo da reserva e, no futuro, a unificação) e porque exportar\nfunção junto com componente quebra o fast refresh.",
    "source_path": "src/components/dashboard/record-draft.ts",
    "audience": [],
    "content_hash": "63b9a471041fc1a614eb08df847578b4"
  },
  {
    "doc_key": "rule:dragSuppressClickRef",
    "kind": "rule",
    "title": "Regra — dragSuppressClickRef",
    "content": "CLIQUE-E-ARRASTA (reescrito em 17/10/2026, pedido explícito: \"mais fácil, no desktop e no celular\").\n · Mouse/caneta: apertar numa noite livre e mover mais de 4px já começa a selecionar; soltar abre a\n janela \"Bloquear datas\". Um clique parado continua sendo clique (toque na 1ª e na última noite).\n · Celular (correção P0, 01/11/2026): o dedo NUNCA começa um arrasto de seleção — o toque só rola a tela\n nativamente (a página e o calendário). Para bloquear datas no celular: toque na 1ª e na última noite\n (`blockClick`).\n · A noite sob o dedo/mouse é lida na altura da LINHA do imóvel, então o ponteiro pode \"tremer\" para\n cima/baixo sem perder a seleção — só o movimento horizontal conta.\n · Chegando perto da borda do calendário ele rola sozinho para o lado.\n · Se o caminho esbarra numa reserva ativa, a seleção PARA na última noite livre e avisa uma vez\n (antes: congelava e ignorava o resto do arrasto).",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "2374b40b3d4782f6981981cadad0d2fb"
  },
  {
    "doc_key": "rule:DropdownMenu",
    "kind": "rule",
    "title": "Regra — DropdownMenu",
    "content": "Mesmo aviso do Popover (ver `popover.tsx`) para o fundo com desfoque\nglobal — o próprio `DropdownMenuSub` (submenu) não avisa aqui: ele só abre\nquando o `DropdownMenu` pai já está aberto, então o véu já está de pé.",
    "source_path": "src/components/ui/dropdown-menu.tsx",
    "audience": [],
    "content_hash": "4d1c13be94bccb971d44d33fad678b6d"
  },
  {
    "doc_key": "rule:dropStaleAppShell",
    "kind": "rule",
    "title": "Regra — dropStaleAppShell",
    "content": "RECARGA QUE NÃO VOLTA VELHA (pedido explícito, 24/09/2026: \"toda vez que\nsubirmos a atualização no Lovable, forçar o refresh do cache de TODOS OS\nUSUÁRIOS ATIVOS\").\n\nA recarga sozinha já pedia a página nova, mas o cache offline\n(`public/sw-cache.js`) guarda o HTML e os arquivos da build: se a rede\ndemorasse mais que o prazo dele, a pessoa recarregava e recebia a versão\nANTIGA do cache — e o trava-laço abaixo impedia uma segunda tentativa até o\npróximo deploy. Agora, antes de recarregar: apaga o HTML e os arquivos de\nbuild guardados (as fotos ficam — elas não mudam com versão) e pede ao\nservice worker que busque o próprio script de novo.",
    "source_path": "src/lib/app-version.ts",
    "audience": [],
    "content_hash": "d1841ec815ec16d2ca28f2af84737e0b"
  },
  {
    "doc_key": "rule:DYNAMIC_FACT_PREFIX",
    "kind": "rule",
    "title": "Regra — DYNAMIC_FACT_PREFIX",
    "content": "Fatos descobertos sozinhos (`extra_*`, de `discoverDynamicHostFacts`) não estão em lista nenhuma: a\netiqueta sai da chave. Termo de acesso/trajeto (chave, lock, gate, portão, rota, trajeto…) = G; o resto = P.",
    "source_path": "src/lib/guest-ai/data/listing-normalized.ts",
    "audience": [],
    "content_hash": "210829c324f0e48fdd3977158e574d67"
  },
  {
    "doc_key": "rule:earliestCleaningQ",
    "kind": "rule",
    "title": "Regra — earliestCleaningQ",
    "content": "LIMITES DO CALENDÁRIO DE \"PERÍODO\" NA ABA LIMPEZA (pedido explícito,\n23/09/2026: \"restringir tanto para trás, quanto para a frente\"). Só\nnesta aba — os outros usos do mesmo `CalendarFiltersButton` (Kanban,\ncalendário de ocupação) não recebem esses limites e continuam livres.\n · para trás: dia da limpeza CONCLUÍDA mais antiga (`getEarliestCleaningDate`,\n sem recorte de período — é justamente o que descobre o início real);\n · para frente: maior data entre os checkouts previstos (pendentes) da\n mesma lista \"all\" usada nos cards, com os mesmos filtros de\n cidade/proprietário já aplicados na tela.\nSem nenhum dado dos dois lados, não há o que limitar (calendário livre).",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "82f3a2959b3e7263a44a5c924d2c0aa4"
  },
  {
    "doc_key": "rule:earliestSignedAt",
    "kind": "rule",
    "title": "Regra — earliestSignedAt",
    "content": "Data (yyyy-mm-dd) do primeiro documento assinado no ClickSign vinculado a\neste cadastro. Quando há mais de um documento (contrato, aditivo, termo…),\nusamos sempre o mais antigo já concluído — é o que mais se aproxima do\ninício real da vigência.",
    "source_path": "src/lib/contract-fill.server.ts",
    "audience": [],
    "content_hash": "e2e455ccbb86e8a30d5213e6edb5c29c"
  },
  {
    "doc_key": "rule:ELLIPTIC_REFUSAL",
    "kind": "rule",
    "title": "Regra — ELLIPTIC_REFUSAL",
    "content": "Recusa ELÍPTICA: a oração inteira é \"não consigo/posso/dá\", \"I can't (do that)\", \"no puedo\", \"Impossível\", \"That's\nnot possible\", \"Isso a gente não faz\". O sentido vem da pergunta (reter, disponibilidade), então só vale como negação.\nOração inteira: \"não consigo mandar as fotos agora\" (há objeto) não conta.",
    "source_path": "src/lib/guest-ai/validation/unit-mentions.ts",
    "audience": [],
    "content_hash": "cad8476eb75518e12fffae228a1d34a9"
  },
  {
    "doc_key": "rule:EMAIL_OK_TTL_MS",
    "kind": "rule",
    "title": "Regra — EMAIL_OK_TTL_MS",
    "content": "E-mail da conta Airbnb (só para distinguir contas de mesmo nome no seletor \"Assina como\").\nLido ao vivo com o token do canal (`settings.tokens`) e guardado SÓ em memória, com validade: o token\nnunca é gravado nem sai do servidor — o front recebe apenas o e-mail. Falha da API do Airbnb → `null`\n(o seletor continua mostrando só o título), e a falha também é lembrada por pouco tempo para não\ninsistir a cada leitura.",
    "source_path": "src/lib/channex-sender.server.ts",
    "audience": [],
    "content_hash": "27e1f0e09d80419a60dd1721390b1934"
  },
  {
    "doc_key": "rule:EMPTY_COMPANY",
    "kind": "rule",
    "title": "Regra — EMPTY_COMPANY",
    "content": "Perfil · \"Somos uma Empresa (CNPJ)\" + quadrante Empresa (mockups aprovados em 17/11/2026, desktop e celular).\n · A chave é OPCIONAL (nem todo cliente tem empresa); ligada, abre o quadrante Empresa abaixo do quadrante Pessoa Física.\n · O CNPJ SEMPRE passa pela consulta na Receita (ativo/inativo). Os dados que ela devolve entram bloqueados;\n só ficam abertos os que a Receita não informa (inscrição municipal e, quando faltarem, e-mail, telefone etc.).\n · Nada é preenchido à mão: se a Receita não responde, os campos ficam bloqueados e há \"Tentar de novo\".\n · Depois de validado e gravado, o CNPJ e os campos da Receita só mudam via suporte (como o CPF).",
    "source_path": "src/components/admin-pages/CompanySection.tsx",
    "audience": [],
    "content_hash": "de8cbd18019110c37e9dda9ad01a80f5"
  },
  {
    "doc_key": "rule:EMPTY_FLATTERY",
    "kind": "rule",
    "title": "Regra — EMPTY_FLATTERY",
    "content": "BAJULAÇÃO VAZIA (04/12/2026, diretiva do titular, caso Marcelo: \"Será um prazer receber você e sua família\",\n\"Será uma alegria receber você e sua família para essa data tão especial!\"). Rede de segurança em código da poda de\ntom: uma nova tentativa. Só expressões cerimoniosas inequívocas; elogio com fato (\"fica a 300 m da praia\") não casa.",
    "source_path": "src/lib/guest-ai/validation/commitment-text.ts",
    "audience": [],
    "content_hash": "1e67c624a6a9d6ba9d45761c95ccc5e7"
  },
  {
    "doc_key": "rule:enableGuestPush",
    "kind": "rule",
    "title": "Regra — enableGuestPush",
    "content": "Pede a permissão e registra a inscrição.\n\nChame SEMPRE a partir de um toque do hóspede: navegadores descartam o pedido\nde permissão quando ele não nasce de um gesto.",
    "source_path": "src/lib/guest-push-client.ts",
    "audience": [],
    "content_hash": "62a18209639a998440486bc226af2332"
  },
  {
    "doc_key": "rule:EngagementFlags",
    "kind": "rule",
    "title": "Regra — EngagementFlags",
    "content": "Pendências de engajamento do hóspede — só mostramos o que está em falta:\n1) não acessou o guia · 2) não leu as instruções (menos de 5s na Chegada)\n3) não viu as senhas.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "c471246258005f899ac3ec7d0f6a3efd"
  },
  {
    "doc_key": "rule:enqueuePropertyAvailability",
    "kind": "rule",
    "title": "Regra — enqueuePropertyAvailability",
    "content": "FILA NA MESMA CHAMADA DA GRAVAÇÃO (06/12/2026, pós-PR #282): criar, alterar ou liberar um bloqueio já deixa os\ndeltas de disponibilidade em `channex_ari_outbox` ANTES de responder à tela. Antes, com `push: false`, nada\nentrava na fila até a 2ª requisição do cliente (`syncBlockAvailabilityFn`); no celular ela se perdia quando a\njanela fechava ou a rede oscilava, e o Airbnb ficava com a data antiga. O envio (`flushAriOutbox`) segue em\nsegundo plano sob o ciclo de vida da requisição (`runInBackground`, nunca promessa solta no Worker); se a\nChannex falhar ou demorar, o cron de 1 minuto (`/api/public/cron/channex-ari-retry`) entrega o que ficou pendente.\nO bloqueio já está gravado: falha aqui vira `ariQueued: false` e log, nunca erro (a tela ainda chama o envio).",
    "source_path": "src/lib/manual-blocks.server.ts",
    "audience": [],
    "content_hash": "724bd04e7af03a953781dc61416ca412"
  },
  {
    "doc_key": "rule:ensureChannelActive",
    "kind": "rule",
    "title": "Regra — ensureChannelActive",
    "content": "Ativa o canal na Channex e confirma relendo o estado (até 3 tentativas). Nunca engole falha:\ncanal inativo represa preços/disponibilidade, então lança erro claro para o usuário.",
    "source_path": "src/lib/channex-mapping.server.ts",
    "audience": [],
    "content_hash": "221212a56c64900532116d5c7f45d5cf"
  },
  {
    "doc_key": "rule:ensureJsonWord",
    "kind": "rule",
    "title": "Regra — ensureJsonWord",
    "content": "Blindagem do formato JSON (incidente de 08/11/2026, erro 400 da OpenAI: \"Response input messages must contain\nthe word 'json' in some form to use 'text.format' of type json_object\"). Com `responseFormat: \"json\"`, se\nnenhuma mensagem de ENTRADA (fora do system/instructions) contiver \"json\" (sem diferenciar maiúsculas), a\ninstrução `JSON_WORD_GUARD` é anexada à última mensagem do usuário. Não altera nada quando a palavra já está lá.",
    "source_path": "src/lib/guest-ai/llm/providers/lovable-gateway.server.ts",
    "audience": [],
    "content_hash": "f2471283df737dfaaeff01c3e966e91f"
  },
  {
    "doc_key": "rule:ensurePlatformConnection",
    "kind": "rule",
    "title": "Regra — ensurePlatformConnection",
    "content": "Conexão Mestre da Plataforma (`owner_id` nulo, produção). Existe só como referência: o token vem de `FOCUSNFE_API` e NÃO é gravado\n(`secret_ref` nulo; guarda-se apenas a impressão digital). Idempotente.",
    "source_path": "src/lib/fiscal/service.server.ts",
    "audience": [],
    "content_hash": "70031b0695e1bb8ed975842d6448d2f1"
  },
  {
    "doc_key": "rule:ensureRegistry",
    "kind": "rule",
    "title": "Regra — ensureRegistry",
    "content": "Garante que o Registry esteja carregado e que a árvore do banco reflita\nQUALQUER recurso novo imediatamente (checagem barata por impressão digital).",
    "source_path": "src/lib/permissions/permission.admin.server.ts",
    "audience": [],
    "content_hash": "93b52049708bd617f4de5b64dd9fd744"
  },
  {
    "doc_key": "rule:ensureTenantWebhook",
    "kind": "rule",
    "title": "Regra — ensureTenantWebhook",
    "content": "Cadastra o webhook do tenant na Focus (`POST /v2/hooks`) SEM nenhum passo manual. Cada tenant tem a sua linha de conexão\n(`owner_id` = titular, produção, sem token) que guarda só o HASH do segredo; a URL com o segredo existe apenas nesta chamada\ne nunca é gravada, logada ou devolvida. Se já houver webhook ativo, não faz nada (o segredo não é recuperável por desenho).\nFalha no cadastro NÃO desfaz a ativação: a conexão fica `pending` e a próxima ativação/renovação tenta de novo com segredo novo.",
    "source_path": "src/lib/fiscal/service.server.ts",
    "audience": [],
    "content_hash": "b0f9995bdc54eeeffe3ce4a2542af3c7"
  },
  {
    "doc_key": "rule:Entry",
    "kind": "rule",
    "title": "Regra — Entry",
    "content": "Cache curto em memória para chamadas de IA repetidas (21/09/2026).\n\nPOR QUE EXISTE\n\nAs perguntas mais frequentes do hóspede se repetem palavra por palavra entre\npessoas diferentes (\"qual a senha do wi-fi\", \"que horas é o checkout\",\n\"qual o endereço\"). Cada repetição refazia o mesmo trabalho pago: gerar o\nembedding da frase e buscar os mesmos trechos.\n\nO que entra aqui é APENAS trabalho determinístico e impessoal — embedding de\num texto e trechos de conhecimento do imóvel. Resposta ao hóspede NUNCA é\nguardada: ela depende da reserva, do nome e do momento da estadia.\n\nVive no processo do servidor, com validade curta e teto de tamanho — some\nsozinho e nunca vira fonte de verdade desatualizada.",
    "source_path": "src/lib/llm/cache.server.ts",
    "audience": [],
    "content_hash": "7b70dbe1115d05c5df7d26b01360c633"
  },
  {
    "doc_key": "rule:EntryRow",
    "kind": "rule",
    "title": "Regra — EntryRow",
    "content": "CARTÃO DE LANÇAMENTO (mockups Fin-01 a Fin-04): altura fixa por tipo para a lista sempre parar numa linha\ninteira (anti-corte). Clicar em qualquer lugar, menos nos botões, abre o detalhe na mesma janela.",
    "source_path": "src/components/dashboard/CleaningDayDetail.tsx",
    "audience": [],
    "content_hash": "e5a5e6020c273ed36222878db7ee4d6d"
  },
  {
    "doc_key": "rule:enviarMidia",
    "kind": "rule",
    "title": "Regra — enviarMidia",
    "content": "Envia UM arquivo, com progresso, cancelamento e até três tentativas.\n\nNão cria linha nenhuma no banco — quem faz isso é `appendSituationMedia`,\ndepois que este envio deu certo. A separação é de propósito: assim um\narquivo que sobe fica registrado na hora, e um que falha não leva os outros\njunto.",
    "source_path": "src/lib/media-upload.ts",
    "audience": [],
    "content_hash": "eef1092b484756378b40629663673ea6"
  },
  {
    "doc_key": "rule:ErrorBoundaryFallback",
    "kind": "rule",
    "title": "Regra — ErrorBoundaryFallback",
    "content": "ISOLAMENTO DE FALHAS DE RENDERIZAÇÃO (08/12/2026, Fase 2 de resiliência).\n\nSem isto, um gráfico ou widget que quebra no render derruba a página inteira (sobe até o erro da raiz). Envolva\nblocos independentes: a falha fica dentro do bloco, com um aviso compacto e \"Recarregar\".\n\n`resetKeys`: quando qualquer valor muda (ex.: o caminho da página), o bloco tenta de novo sozinho. Sem isso, uma\nfalha numa tela continuaria aparecendo depois de navegar para outra.",
    "source_path": "src/components/ui/error-boundary.tsx",
    "audience": [],
    "content_hash": "c2ab0ca2c58008e96714e51ea1429aa8"
  },
  {
    "doc_key": "rule:ESCOPO_CONSULTA",
    "kind": "rule",
    "title": "Regra — ESCOPO_CONSULTA",
    "content": "PROMPT POR FASE (16/11/2026): linha com marca de escopo só entra nas fases dela; sem marca, vale em todas. Fase\nausente ou `unknown` ⇒ prompt inteiro (nunca falta regra por dúvida). As marcas são caracteres de controle e nunca\nchegam ao modelo.",
    "source_path": "src/lib/guest-ai/system-prompt.ts",
    "audience": [],
    "content_hash": "d96ef9d6468393b371ff9bff326471c4"
  },
  {
    "doc_key": "rule:estimateCostUsd",
    "kind": "rule",
    "title": "Regra — estimateCostUsd",
    "content": "Custo técnico (USD) pelo preço do catálogo em vigor no instante dado, arredondado a 1e-8. Tokens de raciocínio já\nestão em `outputTokens`. Sem preço em vigor para o modelo devolve infinito: nenhum teto comporta um custo\ndesconhecido, então quem confere teto antes da rede recusa a chamada.",
    "source_path": "src/lib/guest-ai/llm/models.ts",
    "audience": [],
    "content_hash": "78cd366aa17dda516b81e5b10e52cb11"
  },
  {
    "doc_key": "rule:ESTIMATED_TOKENS_PER_IMAGE",
    "kind": "rule",
    "title": "Regra — ESTIMATED_TOKENS_PER_IMAGE",
    "content": "Tokens de entrada ESTIMADOS por imagem, só quando o provedor não informa uso (observabilidade).\nO orçamento de custo do chamador usa um limite superior próprio, calculado pelas dimensões reais.",
    "source_path": "src/lib/guest-ai/llm/contracts.ts",
    "audience": [],
    "content_hash": "aebbf050a2118fedd42bdcf547c14e45"
  },
  {
    "doc_key": "rule:evaluate",
    "kind": "rule",
    "title": "Regra — evaluate",
    "content": "Avalia um pedido de permissão de forma determinística.\n\nOrdem: OWNER → papéis de bypass → feature gating → assignment direto →\nherança pelos ancestrais → negação padrão.",
    "source_path": "src/lib/permissions/permission.engine.ts",
    "audience": [],
    "content_hash": "40d1f8ff9c3906240f7df78ead374be0"
  },
  {
    "doc_key": "rule:evaluateAccessResolvedEntry",
    "kind": "rule",
    "title": "Regra — evaluateAccessResolvedEntry",
    "content": "ACESSO DESTRAVADO DETERMINÍSTICO (caso Carolina, Studio 105, 03/12/2026): a hóspede relatou que não abria o\nportãozinho, a IA mandou o código e a tag, ela disse \"Deu certo\" — e o card de entrada ficou pendente porque o\nmodelo respondeu sem declarar o marco. Fato consumado de acesso não depende do modelo: o turno corrente do hóspede\ncom frase de acesso destravado, depois de suporte de acesso (equipe OU IA), no dia da entrada, dá `checkin_done`\npelas mesmas travas de sempre (reserva ativa, fase `in_stay` ou entrada antecipada combinada, card pendente).\n`null` = nada a avaliar (sem candidata, fora do dia ou card já concluído), para não poluir a auditoria.",
    "source_path": "src/lib/guest-ai/ops/policy.ts",
    "audience": [],
    "content_hash": "72038d4104b840887fddf4780db2cb07"
  },
  {
    "doc_key": "rule:evaluateAssistedEntry",
    "kind": "rule",
    "title": "Regra — evaluateAssistedEntry",
    "content": "ENTRADA ASSISTIDA PELA EQUIPE (caso Ary, 12/11/2026): chegada declarada pelo hóspede + liberação do acesso por\num atendente humano + resposta do hóspede sem dificuldade ⇒ `checkin_done`, sem depender do modelo. `null` =\nnada a avaliar (sem o ciclo completo, fora do dia da entrada ou card já concluído), para não poluir a\nauditoria a cada turno.",
    "source_path": "src/lib/guest-ai/ops/policy.ts",
    "audience": [],
    "content_hash": "2e19cbb5127393189318712e84c53c76"
  },
  {
    "doc_key": "rule:evaluateCaseGate",
    "kind": "rule",
    "title": "Regra — evaluateCaseGate",
    "content": "Relação entre a mensagem e os chamados abertos. A `relation` é fornecida por\nquem classifica o assunto (nas próximas fases, o agente via ferramenta); F1\nsó garante a regra: a responsabilidade humana vale PARA AQUELE assunto.",
    "source_path": "src/lib/guest-ai/policy/engine.ts",
    "audience": [],
    "content_hash": "bf4397a2b338aa38422482862226d9de"
  },
  {
    "doc_key": "rule:evaluateGuestArrivalEntry",
    "kind": "rule",
    "title": "Regra — evaluateGuestArrivalEntry",
    "content": "CHEGADA AO IMÓVEL = ENTRADA (decisão do titular, 03/12/2026, substitui \"chegou não é entrou\" para o CARD): aviso de\nchegada como fato no imóvel (\"Chegamos\", \"Cheguei\") segue as mesmas regras da confirmação de entrada. A conversa\ncontinua como antes (a IA acolhe e pergunta pelo acesso); só a baixa do card mudou.",
    "source_path": "src/lib/guest-ai/ops/policy.ts",
    "audience": [],
    "content_hash": "d16f8c76dcc7433085473bbc75a5708f"
  },
  {
    "doc_key": "rule:evaluatePausedDecision",
    "kind": "rule",
    "title": "Regra — evaluatePausedDecision",
    "content": "B2.5 — decisão com a IA PAUSADA pela equipe (pura). A pausa é veto absoluto à resposta:\n - qualquer texto ao hóspede ⇒ `reply_during_pause` (recusa; nenhuma resposta);\n - emergência só vira alerta interno com encaminhamento URGENTE e evidência em mensagem do\n hóspede deste turno (ids `hist:guest:hN` do lote ou a mensagem atual); sem evidência ⇒ pausa;\n - reclamação/desconforto sem emergência ⇒ pausa (não é emergência);\n - a pergunta interna à equipe passa pelo guard (nenhum segredo).",
    "source_path": "src/lib/guest-ai/turn-chain.ts",
    "audience": [],
    "content_hash": "d558be14a10caee8719ea1f460975f16"
  },
  {
    "doc_key": "rule:evaluatePropertyRefund",
    "kind": "rule",
    "title": "Regra — evaluatePropertyRefund",
    "content": "Estorno automático: só a 1ª ativação histórica do imóvel/gêmeo, nunca estornado antes, desativado em até\n7 dias corridos e com cobrança efetiva. Devolve sempre o valor integral cobrado na ativação.",
    "source_path": "src/lib/billing/listing-billing.ts",
    "audience": [],
    "content_hash": "beabe5344cff8eec21877c1efc277a72"
  },
  {
    "doc_key": "rule:executeToolCalls",
    "kind": "rule",
    "title": "Regra — executeToolCalls",
    "content": "Executa todas as chamadas (em paralelo). Nunca lança; a ordem do resultado é a das chamadas. Teto de\ncusto do turno: no máximo `TOOL_MAX_CALLS_PER_TURN` chamadas da mesma ferramenta; o excedente nem sai\npara a rede e volta como `limite_atingido`.",
    "source_path": "src/lib/guest-ai/tools/executor.ts",
    "audience": [],
    "content_hash": "fb484af858fa98f79d964e901db2b486"
  },
  {
    "doc_key": "rule:EXPIRY_FIELDS_UNCONFIRMED",
    "kind": "rule",
    "title": "Regra — EXPIRY_FIELDS_UNCONFIRMED",
    "content": "Validade do certificado a partir da RESPOSTA do provedor. O nome do campo na resposta da Focus NÃO está confirmado (N/L):\nlista explícita e provisória, a validar na homologação; ausente ⇒ null (a interface mostra \"validade não informada\").",
    "source_path": "src/lib/fiscal/certificate.ts",
    "audience": [],
    "content_hash": "21c73be43d9412a4f1e5117be05655a2"
  },
  {
    "doc_key": "rule:EXPLICIT_ENTRY",
    "kind": "rule",
    "title": "Regra — EXPLICIT_ENTRY",
    "content": "ENTRADA EXPLÍCITA (\"já entrei\", \"entramos\", \"estou instalado\"): o próprio trecho já diz que a pessoa está\ndentro do imóvel, então não precisa provar suporte de acesso anterior. Caso de 19/11/2026: \"Deu certo, já entrei\naqui\" foi recusado (`access_context_missing`) só porque \"deu certo\" pedia a prova do suporte.",
    "source_path": "src/lib/guest-ai/ops/lexical.ts",
    "audience": [],
    "content_hash": "2d9bac4c3302c995b37ed31b8c7925b9"
  },
  {
    "doc_key": "rule:explicitHostConfirmation",
    "kind": "rule",
    "title": "Regra — explicitHostConfirmation",
    "content": "Afirmação EXPLÍCITA de confirmação do marco (fato consumado). Autorização/liberação/antecipação NÃO conta:\n\"check-in autorizado\" ≠ \"check-in confirmado\". Frases indiretas ficam com o modelo.",
    "source_path": "src/lib/host-milestone/decide.ts",
    "audience": [],
    "content_hash": "66c1041c6420412fcd44d5bde1e95ad3"
  },
  {
    "doc_key": "rule:EXTENSION_SUGGESTION",
    "kind": "rule",
    "title": "Regra — EXTENSION_SUGGESTION",
    "content": "Sugestão de extensão da estadia (01/12/2026, GOVERNANCE.md Pilar 3.3): \"incluir a diária/noite\", \"estender a\nestadia\", \"ficar mais uma noite\". Negativa (\"não é possível estender a estadia\") não é sugestão.",
    "source_path": "src/lib/guest-ai/validation/commitment-text.ts",
    "audience": [],
    "content_hash": "7f68cbabd36f710d9c88bb81dd27e33f"
  },
  {
    "doc_key": "rule:extractRequestedPeriod",
    "kind": "rule",
    "title": "Regra — extractRequestedPeriod",
    "content": "Período pedido na MENSAGEM mais recente do hóspede que cita datas: duas datas ⇒ [primeira, última); uma data ⇒\na quantidade de noites citada (\"uma noite\", \"2 noites\") ou uma noite. Mais de 30 noites ou nada ⇒ `null`.",
    "source_path": "src/lib/guest-ai/calendar-occupancy.ts",
    "audience": [],
    "content_hash": "18fdcb09b4f5f863bf3038db1b498544"
  },
  {
    "doc_key": "rule:extrasActive",
    "kind": "rule",
    "title": "Regra — extrasActive",
    "content": "A ABA SERVIÇOS POR CIMA DA TELA DE LIMPEZA (mockups aprovados, 23/10/2026).\n\n`cleaningScreen` continua sendo a fonte da LIMPEZA (realizadas, previstas,\nperíodo misto). Aqui entram os serviços extras e o filtro de situação:\n · `null` (todas) → limpezas + extras somados nos gráficos e no Top 5;\n os 4 cartões mostram cada parte;\n · \"cleaning\" → só limpeza, com os textos da limpeza de sempre;\n · qualquer outra → só aquela situação: os cartões de limpeza zeram\n (0 / R$ 0) e tudo o mais troca na hora.\nExtras só existem como \"realizados\": a previsão (próximos 7d) é de limpeza.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "5bfc7db74b8ce002f38a3a27515c16f5"
  },
  {
    "doc_key": "rule:extrasFn",
    "kind": "rule",
    "title": "Regra — extrasFn",
    "content": "SERVIÇOS EXTRAS (aba Serviços, 23/10/2026): tudo que foi resolvido e NÃO é\nlimpeza — manutenção, danos, outro e as situações criadas pelo usuário.\nMesma janela, mesmos imóveis e mesma regra de visibilidade da limpeza (o\nservidor recorta por vínculo). O recorte por SITUAÇÃO é feito aqui no\ncliente, para o filtro trocar tudo na hora, sem nova ida ao servidor.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "b0df05701de57f23fbea5e98a0795031"
  },
  {
    "doc_key": "rule:falhas",
    "kind": "rule",
    "title": "Regra — falhas",
    "content": "UMA confirmação, N gravações — pedido explícito (08/09/2026): \"crie\na recorrência em todos os imóveis sem me pedir para confirmar a\ngravação de cada um deles\".\n\nEm série, de propósito: `createTask` é a MESMA server function da\ntela de Pendências, e disparar quarenta em paralelo só troca a\nespera do usuário por picos no banco. Em série, um erro no meio não\nderruba o que já entrou — o que já foi criado, fica.",
    "source_path": "src/components/assistant/AssistantPanel.tsx",
    "audience": [],
    "content_hash": "85a54d1afa5a112b1f0adb5f30397855"
  },
  {
    "doc_key": "rule:FALLBACK_CATEGORY",
    "kind": "rule",
    "title": "Regra — FALLBACK_CATEGORY",
    "content": "Categoria usada como último recurso quando, por algum motivo, a escolha\nnão chegou até o envio (a folha SEMPRE aparece antes da captura, então na\nprática isso não acontece).\n\nPedido explícito (07/09/2026): NENHUMA categoria é sugerida/destacada na\nfolha — a escolha é sempre 100% do usuário, sem viés visual. Antes\n\"Observação / Outros\" vinha marcada como sugerida.",
    "source_path": "src/components/dashboard/ReservationRecords.tsx",
    "audience": [],
    "content_hash": "e71705698627af53a6baeb089cfa258e"
  },
  {
    "doc_key": "rule:FALLBACK_MODELS",
    "kind": "rule",
    "title": "Regra — FALLBACK_MODELS",
    "content": "MODELOS RESERVA: se o principal estiver fora do ar (5xx, rede, modelo indisponível), a mesma tarefa\né refeita uma vez no outro modelo do catálogo. 429 (limite) e 402 (créditos) NÃO caem no reserva:\ntrocar de modelo não resolve e mascararia o problema. Caminhos com tool calling (`runAgent`) só aceitam\nreserva servida pela Responses API (ver `isResponsesModel`).",
    "source_path": "src/lib/llm/models.ts",
    "audience": [],
    "content_hash": "704e1c301ec896f2582d486c314339fa"
  },
  {
    "doc_key": "rule:fallbackModel",
    "kind": "rule",
    "title": "Regra — fallbackModel",
    "content": "RACIOCÍNIO ELÁSTICO NATIVO (ajuste fino do PR #11): não há tabela de esforço por tarefa. Nenhuma chamada\nconvencional fixa `reasoning_effort`; o modelo dosa sozinho (`auto`). Custo contido pelos tetos de cada rota.",
    "source_path": "src/lib/llm/models.ts",
    "audience": [],
    "content_hash": "bf9ca227701fce71ab98e02419dab7ab"
  },
  {
    "doc_key": "rule:fetchAirbnbNightlyPrices",
    "kind": "rule",
    "title": "Regra — fetchAirbnbNightlyPrices",
    "content": "Diárias REAIS do calendário do anúncio (26/11/2026, caso Izabela): o preço que o hóspede vê, vindo do próprio\nAirbnb (inclusive o definido por ferramenta de preço), por noite. Serve para a IA comparar imóveis parecidos no\nportfólio; nunca é gravado. Somente GET. Formato desconhecido, sem token ou erro ⇒ `null` (nada é estimado).",
    "source_path": "src/lib/airbnb-host-api.server.ts",
    "audience": [],
    "content_hash": "11909c9f870d0b047f7cc295e4cd4912"
  },
  {
    "doc_key": "rule:fetchChannexCheckoutTasks",
    "kind": "rule",
    "title": "Regra — fetchChannexCheckoutTasks",
    "content": "Tarefas de check-out oficiais do Airbnb pela Channex (ação do canal, changelog de 10/12/2024). Somente leitura,\numa chamada por anúncio; resposta em forma desconhecida, erro ou vazio = `null` (nunca apaga o que já existe).\nDevolve os itens como a Channex entregou (`raw`, vai para `raw_settings.checkout_tasks`) e o resposta inteira (`payload`).",
    "source_path": "src/lib/channex-listing.server.ts",
    "audience": [],
    "content_hash": "1a4e5be552a357245e8d5334fa618d88"
  },
  {
    "doc_key": "rule:fetchEngagementSectionEvents",
    "kind": "rule",
    "title": "Regra — fetchEngagementSectionEvents",
    "content": "The Data API caps each response at 1,000 rows even when a larger limit is\nrequested. Engagement events must therefore be read page by page; otherwise\nolder, less frequent events such as `checkin-lido` disappear from cards.\n\nUma falha temporária do banco não pode derrubar o painel inteiro: tentamos de\nnovo algumas vezes e, se ainda assim falhar, devolvemos o que já foi lido.",
    "source_path": "src/lib/engagement-events.server.ts",
    "audience": [],
    "content_hash": "935803d2864c1bb2099b18c17b23bfba"
  },
  {
    "doc_key": "rule:fetchHostListingPreferChannex",
    "kind": "rule",
    "title": "Regra — fetchHostListingPreferChannex",
    "content": "Dados do anfitrião no formato canônico `HostListing`: 1º a ação `listing_details` da Channex; só se ela não responder,\na API direta do Airbnb. Nunca lança.",
    "source_path": "src/lib/channex-listing.server.ts",
    "audience": [],
    "content_hash": "85fb62fea22bfebc32d196686f3e2844"
  },
  {
    "doc_key": "rule:fetchPortfolioAlternatives",
    "kind": "rule",
    "title": "Regra — fetchPortfolioAlternatives",
    "content": "PORTFÓLIO EM CAMADAS (16/11/2026, caso Tais; refeito em 26/11/2026, caso Izabela). Imóveis da MESMA conta, na MESMA\ncidade, ativos, com anúncio sincronizado, link oficial e regra de estadia conhecida (nunca sugestão cega):\n 1) camada \"mesmo_proprietario\": do mesmo proprietário do imóvel da conversa, primeiro;\n 2) camada \"outro_proprietario\": dos demais proprietários da conta, ordenados pela diária REAL mais parecida.\nEm cada imóvel vale o período exato; sem ele, o aproximado (entrada/saída até 2 dias, com noites em comum, ex.:\n27→01 vira 28→01). Grupo maior que a capacidade cadastrada não entra. Anúncios gêmeos são o mesmo imóvel (uma\nopção, um link). Até `PORTFOLIO_MAX_ALTERNATIVES` por camada. Erro de leitura ⇒ `null`.",
    "source_path": "src/lib/guest-ai/data/property-calendar.server.ts",
    "audience": [],
    "content_hash": "019de3d811d3285af5cc38ff09cc6ae2"
  },
  {
    "doc_key": "rule:fetchPortfolioListings",
    "kind": "rule",
    "title": "Regra — fetchPortfolioListings",
    "content": "PORTA DA FERRAMENTA `query_portfolio` (Frente 2, 01/12/2026). Mesmas regras do portfólio do calendário\n(`fetchPortfolioAlternatives`: mesma conta e cidade do turno validado, noites livres, mínimo do anúncio,\ncapacidade para o grupo, link oficial, período exato ou aproximado), mais o detalhe público do anúncio\n(banheiros e comodidades). Conta e imóvel vêm SEMPRE do turno; o modelo só escolhe datas e tamanho do grupo.\nFalha de leitura ⇒ `null` (a IA não nega alternativa por isso).",
    "source_path": "src/lib/guest-ai/data/property-calendar.server.ts",
    "audience": [],
    "content_hash": "b97326f9d33d97e10d5566fc11a2dc74"
  },
  {
    "doc_key": "rule:fetchThreadRawMeta",
    "kind": "rule",
    "title": "Regra — fetchThreadRawMeta",
    "content": "Brutos da thread desde `sinceIso` (por recebimento) + o bruto `property` mais recente da thread\n(independente da janela), até `limit`. `complete=false` quando bateu no teto (lista cortada).",
    "source_path": "src/lib/guest-ai/data/airbnb-thread.server.ts",
    "audience": [],
    "content_hash": "dec91edc8675a4c5113d7973d181afa6"
  },
  {
    "doc_key": "rule:FieldTypingBadge",
    "kind": "rule",
    "title": "Regra — FieldTypingBadge",
    "content": "Mostra \"Fulano está digitando: ...\" junto de um campo, com o texto exato\nque a outra pessoa está digitando naquele campo agora. Só leitura — nunca\nmescla com o que você mesmo está digitando ali.",
    "source_path": "src/components/presence/FieldTypingBadge.tsx",
    "audience": [],
    "content_hash": "f7f55f2830a8f498fe6d611b4a82e8a0"
  },
  {
    "doc_key": "rule:file",
    "kind": "rule",
    "title": "Regra — file",
    "content": "O arquivo sobe AGORA, não na pergunta: mesma sequência da tela de\nregistros — primeiro o storage, depois a linha. Falhando o envio,\nnada é gravado e a mensagem de erro é a mesma que a equipe vê no\ncelular.",
    "source_path": "src/components/assistant/AssistantPanel.tsx",
    "audience": [],
    "content_hash": "31785db2b191cc799c3a1fea3966bd2a"
  },
  {
    "doc_key": "rule:fillContractStartFromClicksign",
    "kind": "rule",
    "title": "Regra — fillContractStartFromClicksign",
    "content": "Preenche a \"Início do contrato\" com a data do primeiro documento assinado\nno ClickSign. Nunca sobrescreve um valor já existente por conta própria —\nse o cadastro já tem uma data diferente, isso vira um \"conflito\" e só é\nresolvido se quem acionou a sincronização pedir explicitamente (`overwrite`).",
    "source_path": "src/lib/contract-fill.server.ts",
    "audience": [],
    "content_hash": "b53e260469b18dce69d27a8b94392cea"
  },
  {
    "doc_key": "rule:FILTER_PANEL_CLASS",
    "kind": "rule",
    "title": "Regra — FILTER_PANEL_CLASS",
    "content": "Classes do `PopoverContent` de qualquer botão de Filtros. `relative` +\n`before:*` desenha o fio de luz de 1px no topo (mockup: 28px de recuo de\ncada lado) sem precisar de mais um elemento em cada tela que usa o painel.\n\nALTURA MÁXIMA (pedido explícito, 24/09/2026): ~75% da altura da TELA do\naparelho — não um teto fixo em rem — combinada com o espaço disponível que\no Radix calcula perto do gatilho (`min(90dvh, …)`). Antes era um teto fixo\nde `36rem`, que já ficava perto de 75% num celular comum mas não\nacompanhava telas maiores/menores. `sg-elegant-scroll` já dava a barra de\nrolagem fina e visível pedida.\n\nSEM CALHA DE ROLAGEM (16/11/2026, mockup aprovado): `[scrollbar-gutter:auto]!` anula o `stable` do\n`.sg-elegant-scroll` — a calha reservada deixava um vão vazio à direita das linhas; a informação e a cor da\nseleção ocupam a largura toda da janela.",
    "source_path": "src/components/dashboard/filter-panel.tsx",
    "audience": [],
    "content_hash": "36be713cb63f4cc087b7df0d12af7965"
  },
  {
    "doc_key": "rule:FILTER_PANEL_COLLISION",
    "kind": "rule",
    "title": "Regra — FILTER_PANEL_COLLISION",
    "content": "Nunca colado na lateral: 16px de folga dos dois lados, mantendo as faixas\nde cima/baixo do padrão global (cabeçalho fixo e barra inferior). Antes\npassávamos só `16` — um número único, que APAGAVA essas faixas de\ncima/baixo do padrão.",
    "source_path": "src/components/dashboard/filter-panel.tsx",
    "audience": [],
    "content_hash": "7399e9416b05c4dcc7ca339009541c12"
  },
  {
    "doc_key": "rule:FilterPeriodCalendar",
    "kind": "rule",
    "title": "Regra — FilterPeriodCalendar",
    "content": "Corpo da tela \"Período\" com calendário: o mês com setas próprias e os chips Início → Fim. Os atalhos\n(`FilterPeriodShortcuts`) moram no cabeçalho, ao lado do título. `month`/`onMonthChange` são controlados pelo\npai (o mês SEMPRE abre no de hoje — pedido explícito de 23/09/2026).",
    "source_path": "src/components/dashboard/filter-panel.tsx",
    "audience": [],
    "content_hash": "513f68f4d1eceb087d2eff91566b3dbb"
  },
  {
    "doc_key": "rule:FilterPeriodScreenHeader",
    "kind": "rule",
    "title": "Regra — FilterPeriodScreenHeader",
    "content": "Cabeçalho da tela de Período: título + atalhos NA MESMA LINHA (mockup aprovado, 16/11/2026) e o X de canto.\nQuando a página tem atalho padrão (`defaultChip`, ex.: \"Últimos 7 dias\") há pílulas demais para uma linha só\nde 280px: nesse caso os atalhos descem para uma linha própria logo abaixo do cabeçalho.",
    "source_path": "src/components/dashboard/filter-panel.tsx",
    "audience": [],
    "content_hash": "e5dd112b722f8730f0e5504ffca2a067"
  },
  {
    "doc_key": "rule:FilterScreenHeader",
    "kind": "rule",
    "title": "Regra — FilterScreenHeader",
    "content": "Cabeçalho de tela interna: título em Manrope e, DENTRO de um popover, o X de canto (`CORNER_CLOSE_CLASS`) —\n\"sempre o botão pertinente à janela\": estas telas abrem direto da página e só dá para fechar, então é o X\n(decisão de 16/11/2026). `shortcuts` são os atalhos (ex.: Hoje / Este mês) logo à direita do título, no\ntamanho normal. Sem \"Limpar\" aqui: quem limpa a seleção é o ✕ da `SelectionBar`.",
    "source_path": "src/components/dashboard/filter-panel.tsx",
    "audience": [],
    "content_hash": "dd4793dc7e6531de43a48d7be5040881"
  },
  {
    "doc_key": "rule:filterUpcoming",
    "kind": "rule",
    "title": "Regra — filterUpcoming",
    "content": "Regra de ouro do calendário: nada que já aconteceu chega ao hóspede, e nada distante demais.\n- Itens de categoria \"evento\" só passam com data confirmada.\n- Um evento é válido enquanto (endDate ?? startDate) >= hoje e começa até hoje + janela.\n- Itens perenes (restaurante, passeio, natureza…) não têm data e seguem válidos.",
    "source_path": "src/lib/city-news-window.ts",
    "audience": [],
    "content_hash": "2eee1b834eb27226db9d48e92da9ea45"
  },
  {
    "doc_key": "rule:finalizeForChannel",
    "kind": "rule",
    "title": "Regra — finalizeForChannel",
    "content": "SANEAMENTO FINAL do texto que vai ao canal (03/12/2026, caso Carolina): roda DEPOIS de expandir credenciais,\ninformações e seções do guia (`resolveOutboundText`), porque o que é injetado ali não passou por\n`formatForChannel`. Só forma, nunca conteúdo — e nunca mexe dentro de uma linha (um valor de senha com `_` ou `*`\nfica intacto):\n - todos os canais: letras estilizadas, espaços no fim da linha, linha só de pontuação (\".\", \",\", \"!\"), 3+ quebras;\n - Airbnb: marcador de lista no começo da linha (•, ▪, ◦) sai e `**negrito**` vira texto.",
    "source_path": "src/lib/guest-ai/turn/channel-format.ts",
    "audience": [],
    "content_hash": "f6484b7d22237de5d4d81af8d5b3cf51"
  },
  {
    "doc_key": "rule:FINANCE_WINDOW_CLASS",
    "kind": "rule",
    "title": "Regra — FINANCE_WINDOW_CLASS",
    "content": "JANELA DO FINANCEIRO (pedido explícito, 10/11/2026): a faixa do \"Valor total\" vai de FORA A FORA da\njanela (sem a margem interna de 24px que o DialogContent aplica no desktop). Quem usa esta classe\ndevolve o recuo de 24px ao cabeçalho e à lista (`sm:mx-6`) e o texto da faixa fica alinhado a eles\n(`sm:px-10`), então nada além da faixa muda de lugar.",
    "source_path": "src/components/dashboard/wide-window.ts",
    "audience": [],
    "content_hash": "c3fa117bc43dfa4a0c076eb1f1518ac3"
  },
  {
    "doc_key": "rule:FINANCIAL_TEXT",
    "kind": "rule",
    "title": "Regra — FINANCIAL_TEXT",
    "content": "VALOR com dado financeiro em texto livre (caso real de 01/12/2026: `notes` da Channex trazia \"Listing Base Price:\n450.00 … Cohost Payout: … Cleaning Fee: …\"). A trava pela CHAVE não pega isso; esta pega pelo conteúdo.",
    "source_path": "src/lib/reservation-dynamic-facts.ts",
    "audience": [],
    "content_hash": "2b9affb68a44699bd686b0962afebf53"
  },
  {
    "doc_key": "rule:financialMaskFor",
    "kind": "rule",
    "title": "Regra — financialMaskFor",
    "content": "Fase 48: quem NÃO tem `financial_view` (titular sempre tem) recebe CPF/CNPJ, Pix e banco mascarados.\nFalha na consulta da permissão = mascarado (falha fechada).",
    "source_path": "src/lib/stakeholders.functions.ts",
    "audience": [],
    "content_hash": "c4ea06ef5a8d4b1448cf85496614bb50"
  },
  {
    "doc_key": "rule:findCalendarCollisions",
    "kind": "rule",
    "title": "Regra — findCalendarCollisions",
    "content": "Noites ocupadas que a resposta SUGERE reservar, selecionar ou estender (caso Gleison: \"reserve incluindo a\ndiária com saída no dia 21\" com outro check-in no dia 20). Só datas explícitas (dia N, N/M, N de mês) dentro da\njanela consultada; orações que negam ou informam ocupação não contam. Sem calendário ⇒ nada a conferir.",
    "source_path": "src/lib/guest-ai/calendar-occupancy.ts",
    "audience": [],
    "content_hash": "a0936cc7e109abde4e75a56ff38c2d4a"
  },
  {
    "doc_key": "rule:findLogsForReservation",
    "kind": "rule",
    "title": "Regra — findLogsForReservation",
    "content": "Retorna todos os logs que representam hóspedes da MESMA reserva\n(primário + acompanhantes). Ordenados por prioridade (código HM bate mais\nforte que datas), o primeiro vira o hóspede exibido; os demais ficam como\nacompanhantes. Usada tanto pelo Kanban (buildArrivalRows) quanto pelo\nagregado de engajamento do Dashboard (getGuideEngagement) — é o que\ngarante que os dois concordem sobre QUAL hóspede pertence a qual reserva\n(antes, o Dashboard usava um casamento mais simples e podia atribuir a\nreserva a um hóspede diferente do que aparece no card do Kanban).",
    "source_path": "src/lib/arrival-board.server.ts",
    "audience": [],
    "content_hash": "415be17614616d764183723dd3d1f934"
  },
  {
    "doc_key": "rule:findReservationCleaning",
    "kind": "rule",
    "title": "Regra — findReservationCleaning",
    "content": "\"A reserva já tem limpeza?\" — sim quando a limpeza da saída já está na fila,\njá foi finalizada, ou já foi direcionada/teve o valor ajustado; ou quando já\nexiste uma limpeza manual em aberto apontando para a mesma reserva. Uma\nreserva futura em que ninguém mexeu ainda não conta: aí a manual é só mais\numa, e a da saída nasce normalmente no dia do check-out.",
    "source_path": "src/lib/manual-cleaning.functions.ts",
    "audience": [],
    "content_hash": "1b5b48ab59a0226be0a19ef7e2532e74"
  },
  {
    "doc_key": "rule:FIRST_PAGE_ORDER",
    "kind": "rule",
    "title": "Regra — FIRST_PAGE_ORDER",
    "content": "PRIMEIRA PÁGINA DO MENU DO USUÁRIO (pedido explícito, 15/11/2026): todo acesso\nao painel cai na primeira página que o menu lateral oferece a quem entrou —\nDashboard → Operacional para quem tem Dashboard; sem ele, o próximo item\nliberado, na MESMA ordem do menu (Dashboard, Stakeholders, Guias Digitais,\nAtendimento, Administrativo). Uma lista só, usada pela porta de entrada\n(`/admin`) e pelo redirecionamento de página bloqueada.",
    "source_path": "src/lib/permissions/firstPage.ts",
    "audience": [],
    "content_hash": "4f995bed93589a8d0b9bafeb4189c7af"
  },
  {
    "doc_key": "rule:FiscalAction",
    "kind": "rule",
    "title": "Regra — FiscalAction",
    "content": "FiscalGuard — acesso ao módulo fiscal, fail-closed e `owner_only` (diretriz do proprietário, 14/11/2026).\nSó o TITULAR da conta (userId === ownerId) com o módulo habilitado. Administradores operacionais, membros de equipe,\nprestadores e o admin SaaS recebem 403. Não há acesso por herança nem por permissão da árvore.",
    "source_path": "src/lib/fiscal/guard.ts",
    "audience": [],
    "content_hash": "ffa35095c26596ec9fc4acd1879224ee"
  },
  {
    "doc_key": "rule:FiscalPanel",
    "kind": "rule",
    "title": "Regra — FiscalPanel",
    "content": "Janela \"Notas Fiscais (NFS-e)\" (mockups A–R aprovados em 16/11/2026). Ao abrir, TODOS os dados da empresa vêm sozinhos\n(CNPJ da conta + Receita Federal) e ficam bloqueados; só a inscrição municipal (e e-mail/telefone, quando a Receita não tem)\né digitada. O certificado A1 e a senha vão direto ao provedor e nada fica no navegador depois do envio.\nEstados: Conectar (3 abas) → Ativando → Ativo (Empresa | Serviços | Preferências) ou Erro; subjanelas com \"‹ Voltar\".",
    "source_path": "src/components/admin-pages/FiscalPanel.tsx",
    "audience": [],
    "content_hash": "5bdae2fad1ecdfa60917436d86217be8"
  },
  {
    "doc_key": "rule:FIT_PAGE_BOTTOM",
    "kind": "rule",
    "title": "Regra — FIT_PAGE_BOTTOM",
    "content": "ENCAIXE NA TELA (pedido explícito, 10/11/2026): no desktop, em zoom 100%, a\ntela de Serviços/Financeiro precisa caber inteira na janela, sem card cortado\nembaixo. Mede o espaço que sobra abaixo dos KPIs até a borda da janela e o\nreparte entre a linha dos gráficos (maior) e a linha de Composição/Top 5.\nDevolve `null` fora do desktop ou antes de medir: aí valem os tamanhos de sempre.\nSe nem o mínimo cabe (janela muito baixa), a página rola normalmente.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "c222f4ed01d56543312f07b328439a15"
  },
  {
    "doc_key": "rule:fitPadding",
    "kind": "rule",
    "title": "Regra — fitPadding",
    "content": "JANELA QUE APARECE POR COMPLETO (pedido explícito, 16/10/2026, com print: o\ncalendário de Período abria cortado, com barra de rolagem interna e sem os\nchips Início → Fim). Vale para TODA janela de filtro que tem calendário.\n\nComo funciona: ao abrir (e a cada mudança de altura do conteúdo), mede a\naltura REAL do painel e o espaço ao redor do botão. Escolhe, nesta ordem:\nembaixo → em cima → ao lado esquerdo → ao lado direito. Nas laterais o painel\ndesliza na vertical para ficar inteiro na tela. Sem o teto de 75% da altura\n(só o espaço realmente disponível limita) e, no computador (≥1024px, sem\nbarra inferior fixa), com 16px de folga em cima e embaixo em vez das faixas\ndo celular.",
    "source_path": "src/components/dashboard/filter-panel.tsx",
    "audience": [],
    "content_hash": "25e9abb3c32a7ee99b4e61ff27b636a3"
  },
  {
    "doc_key": "rule:floorLabelOf",
    "kind": "rule",
    "title": "Regra — floorLabelOf",
    "content": "Andar no formato do campo `apartment_floor` (regra do titular, 19/11/2026). No Airbnb `listing_floor: 1`\né o primeiro pavimento e só é \"Térreo\" em imóvel de um pavimento; em prédio/condomínio é \"1º andar\".\n - 0 → \"Térreo\";\n - 1 → \"Térreo\" se `number_of_floors === 1`; \"1º andar\" se > 1; sem o dado, \"1º andar\" só em apartamento/condomínio;\n - ≥ 2 → \"<n>º andar\".",
    "source_path": "src/lib/airbnb-host-api.ts",
    "audience": [],
    "content_hash": "ef6db10f789484de3ab16b2ece2d1419"
  },
  {
    "doc_key": "rule:fmtSync",
    "kind": "rule",
    "title": "Regra — fmtSync",
    "content": "FAIXA DO CARD DO PROPRIETÁRIO — \"X ativos\" e \"Y inativos\" lado a lado, só o\nnúmero e a palavra (singular com 1, plural com 2 ou mais), sem seta e sem a\npalavra \"imóveis\" (mockup aprovado, 13/10/2026, opção C). A situação vem da\nintegração com o Airbnb (ver `property-connection.ts`).\n\nCada lado SÓ aparece quando o número é maior que zero; sem nenhum dos dois,\no rodapé inteiro some. Tocar num lado abre o tooltip com a lista dos\nimóveis — cada linha leva à ficha do imóvel.",
    "source_path": "src/components/stakeholders/OwnerPropertyCounts.tsx",
    "audience": [],
    "content_hash": "e639043a15583ad4e1457d03bd568183"
  },
  {
    "doc_key": "rule:focusFor",
    "kind": "rule",
    "title": "Regra — focusFor",
    "content": "Resolve o cliente Focus de uma conexão. Conexão da PLATAFORMA (`owner_id` nulo) usa o token mestre de `process.env.FOCUSNFE_API`\n(nunca gravado no banco). Ela só é aceita quando o chamador já derivou o id da empresa do próprio titular (`viaCompany`);\num id de conexão vindo do cliente nunca resolve para a conexão da plataforma.",
    "source_path": "src/lib/fiscal/service.server.ts",
    "audience": [],
    "content_hash": "6425ff82c2319510e6dab50bf300b767"
  },
  {
    "doc_key": "rule:fold",
    "kind": "rule",
    "title": "Regra — fold",
    "content": "LOGRADOURO + NÚMERO de um endereço cadastrado (03/12/2026). Puro e compartilhado entre o geocoding do Dossiê\n(`playbook.functions.ts`) e a visão de complexo da IA (`guest-ai/property-complex.ts`).\n\nCasos reais que quebravam: \"Rua Ataláia, 312, Studio, CEP 85855-715\" (o complemento e o CEP levaram o Google para a\nRua Jorge Sanwais, no Maracanã) e \"Rua das Hortênsias, 120 — Centro, Foz do Iguaçu - Paraná\" (o travessão escondia o\nnúmero). Regras: travessão, meia-risca, hífen isolado, barra e quebra de linha viram vírgula; CEP sai; o número é o\nprimeiro bloco só de dígitos depois da rua (ou colado no fim do nome da rua); complemento (Studio, Apto, Bloco,\nCasa, Garagem, Sala, Loja, Fundos…) nunca entra.",
    "source_path": "src/lib/address-street.ts",
    "audience": [],
    "content_hash": "8e92a05d584c727ea2b1b7f2d06bba2a"
  },
  {
    "doc_key": "rule:forecastDiffLabel",
    "kind": "rule",
    "title": "Regra — forecastDiffLabel",
    "content": "DIFERENÇA DA PREVISÃO PARA O HORÁRIO OFICIAL (Lovable #2, 23/10/2026).\nA lista de horários é livre (24h) e a IA grava o que o hóspede disse; o que\navisa a equipe é este rótulo vermelho sob o horário previsto:\n · check-in ANTES do início permitido → \"-3h\" (previsto 12:00, permitido 15:00);\n · check-out DEPOIS do limite → \"+1h\" (previsto 12:00, limite 11:00).\nMadrugada (00:00 até antes das 05:00, `isDawnTime` — mesma regra da IA desde\n06/11/2026) no check-in é chegada TARDIA da noite, não antecipação. Só vale no\ndia da reserva confirmada.\nPura: devolve null quando não há diferença a destacar.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "9095953b52d72837597b4eb37c30372b"
  },
  {
    "doc_key": "rule:forecastTimeOf",
    "kind": "rule",
    "title": "Regra — forecastTimeOf",
    "content": "HORÁRIO DE ORDENAÇÃO DE UM CARD (regra do anfitrião, 17/10/2026).\n\nUm só relógio para ordenar qualquer lista de chegadas/saídas:\n 1) o horário PREVISTO informado (pela equipe, pelo hóspede ou pela IA);\n 2) se não há previsão: o horário LIMITE do imóvel — o do check-out para\n saídas, o de início (a partir de) para chegadas.\n\nO limite entra SÓ na ordenação: nunca é gravado no campo de previsão nem\naparece como \"previsto\" no card (pedido explícito: \"SEM COLOCAR nos campos\nde previsão\").\n\nPor que antes quebrava: para SAÍDAS a função usava `guestArrivalTime` como\nse fosse previsão — é a hora em que o hóspede CHEGA, não a hora em que ele\nsai —, e o horário padrão do imóvel nunca entrava. Resultado: checkout sem\nprevisão era ordenado pela hora de chegada da estadia e vinha fora de ordem.",
    "source_path": "src/lib/arrival-order.ts",
    "audience": [],
    "content_hash": "b42d5ffdaaedb982eed8e393fa86a624"
  },
  {
    "doc_key": "rule:freeProperties",
    "kind": "rule",
    "title": "Regra — freeProperties",
    "content": "Imóveis livres do dia aberto — exatamente o que o servidor calculou.\n\nAntes o cliente ainda subtraía `cleaningPendingPropIds` daqui (\"imóvel\ncom check-out pendente ou limpeza em andamento não é livre\"). Isso\nquebrava o indicador de duas formas ao mesmo tempo, e as duas foram\napontadas no pedido de 08/09/2026:\n\n 1. amarrava um número de DIA ao andamento dos checkouts/limpezas de\n HOJE — abrir outro dia no calendário mostrava um número contaminado\n pelo que está pendente agora;\n 2. respondia a outra pergunta. \"Livre\" aqui é \"não tem reserva com\n entrada nem estadia nesse dia\". Uma limpeza pendente não é uma\n reserva: o imóvel continua sem ninguém dentro e disponível para\n receber, que é a informação que a pessoa procura ao abrir o dia.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "a9d0454168bb05b3edfc06aa4287b769"
  },
  {
    "doc_key": "rule:freshSettingsByListing",
    "kind": "rule",
    "title": "Regra — freshSettingsByListing",
    "content": "`listing_id` do Airbnb → configurações do anúncio (`rate_plans[].settings`) dos canais lidos. Só entram\nconfigurações com conteúdo (objeto não vazio): o que veio vazio nunca apaga o que já estava gravado.",
    "source_path": "src/lib/channex-entity-sync.server.ts",
    "audience": [],
    "content_hash": "bc293126b855dc75b2dc72d357ae0c5d"
  },
  {
    "doc_key": "rule:FullConnectGate",
    "kind": "rule",
    "title": "Regra — FullConnectGate",
    "content": "AVISO FIXO DO MODO FULL: anúncio vinculado que ainda não está \"Conectado\" no Airbnb.\nMostra o código da unidade para importar na ferramenta de preços e só sai quando o\n\"Já conectei\" confirma as diárias e o anúncio é ligado (calendário nunca travado).\nNão tem \"X\" nem fecha com Esc/clique fora. Só aparece depois do aviso de sincronização.",
    "source_path": "src/components/stakeholders/FullConnectGate.tsx",
    "audience": [],
    "content_hash": "2e940475ef9b4093c87b438203f3b013"
  },
  {
    "doc_key": "rule:FUNIL",
    "kind": "rule",
    "title": "Regra — FUNIL",
    "content": "INVALIDAÇÃO SELETIVA DO TEMPO REAL (08/12/2026, Fase 1 de performance).\n\nAntes, qualquer evento de qualquer uma das tabelas ao vivo relia TODAS as consultas ativas da tela. Agora, para\nas tabelas de maior volume, o evento só relê as consultas que de fato dependem delas.\n\nSEGURO POR CONSTRUÇÃO: só pode ser PULADA uma consulta CLASSIFICADA aqui (`CLASSIFIED`), e só quando a tabela do\nevento comprovadamente não alimenta essa consulta. Consulta que ninguém classificou (inclusive as que forem\ncriadas depois) é sempre relida, e tabela fora de `TABLE_KEYS` relê tudo, como antes. Errar para o lado de reler\ncusta rede; errar para o outro deixa a tela velha para alguém (regra \"toda ação reflete na hora para todos\").\n\nAs dependências abaixo vêm das leituras das funções de servidor de cada consulta (auditoria de 08/12/2026):\n - funil (`dash-*`, `cleaning-earliest-date`): `dashboard.functions.ts` + `arrival-board.server.ts` leem\n guest_arrival_status, property_reservations, guide_access_logs, properties E o chat (senha entregue no chat\n marca o card). Não leem tarefas nem registros.\n - tarefas/pendências (`dash-tasks`, `cleaning-pendencies`, `recurrences`, `dash-service-extras`):\n `tasks.functions.ts` / `service-situations.functions.ts` leem tasks, task_completions, reservation_records e\n property_reservations. Não leem o chat.\n - registros (`account-records`, `reservation-records`): `reservation-records.functions.ts` lê reservation_records,\n a lixeira, tasks e property_reservations. Não lê o chat.\n - atendimento (`handoff-*`): lê chat, reservas e status de chegada.…",
    "source_path": "src/lib/live-invalidation.ts",
    "audience": [],
    "content_hash": "a4243275c6e6145a20cac07c65320155"
  },
  {
    "doc_key": "rule:garantirToken",
    "kind": "rule",
    "title": "Regra — garantirToken",
    "content": "Garante que existe um token válido AGORA.\n\nÉ o que faltava em 11/09: o envio saía com a sessão ainda não restaurada e a\npolítica do bucket, que exige `auth.uid()`, negava em silêncio. Devolve o\ntoken, ou null quando realmente não há sessão.",
    "source_path": "src/lib/media-upload.ts",
    "audience": [],
    "content_hash": "4ea953e55f62d83e772f4b7278a00fa2"
  },
  {
    "doc_key": "rule:GENERATION_FALLBACK_MS",
    "kind": "rule",
    "title": "Regra — GENERATION_FALLBACK_MS",
    "content": "Teto da cadeia do modelo no turno autônomo (30 s, decisão do titular de 10/11/2026; antes 25 s por engano, abaixo do que ele havia definido). O normal leva 5–10 s; acima disso o turno não pode ficar mudo: cai\nno fallback determinístico (decisão com botões + resposta com os horários oficiais). A Gateway também corta em 30 s.",
    "source_path": "src/lib/guest-ai/slot.server.ts",
    "audience": [],
    "content_hash": "65287f0aef400fb33995b3e793d6bca4"
  },
  {
    "doc_key": "rule:geoCandidateMatches",
    "kind": "rule",
    "title": "Regra — geoCandidateMatches",
    "content": "Candidato do Google só vale se: (1) a via devolvida contém o NOME da via pesquisada (Ataláia ≠ Jorge Sanwais);\n(2) é da MESMA cidade do imóvel (com cidade cadastrada); (3) com coordenadas nas duas pontas, está a no máximo\n~800 m; (4) com CEP no próprio cadastro, o CEP do candidato é o mesmo. Sem rua com número no cadastro, nada vale.",
    "source_path": "src/lib/property-geo.ts",
    "audience": [],
    "content_hash": "99d2a276bd00686ca9eb7094d32fbadb"
  },
  {
    "doc_key": "rule:geoQuery",
    "kind": "rule",
    "title": "Regra — geoQuery",
    "content": "Consulta ao Google Places (03/12/2026, caso \"Apartamento em Foz do Iguaçu!\"): SÓ logradouro e número + cidade,\nestado e país. Complemento interno (Studio, Apto, Bloco, Casa, Garagem…) e CEP ficam de fora: \"Rua Ataláia, 312,\nStudio, CEP 85855-715\" levou o Google à Rua Jorge Sanwais, no Maracanã. Sem rua com número comprovado ⇒ `\"\"`\n(não consulta).",
    "source_path": "src/lib/property-geo.ts",
    "audience": [],
    "content_hash": "4a632b6552ad8a56735cea4a1b45cf1d"
  },
  {
    "doc_key": "rule:getAirbnbAiToggles",
    "kind": "rule",
    "title": "Regra — getAirbnbAiToggles",
    "content": "Lista CADA anúncio conectado (principais e gêmeos, em linhas distintas) e o\nestado da IA. Gêmeos compartilham o imóvel, então a chave é sempre espelhada.",
    "source_path": "src/lib/channex.functions.ts",
    "audience": [],
    "content_hash": "4cf69b6b983e0d7081a5de172ca403a0"
  },
  {
    "doc_key": "rule:getConnectedListingsInventory",
    "kind": "rule",
    "title": "Regra — getConnectedListingsInventory",
    "content": "Inventário de anúncios conectados ativos da conta — a mesma lista que a Stripe cobra\n(`loadConnectedListings`). Gêmeos contam individualmente. Sempre derivado do banco.",
    "source_path": "src/lib/channex.functions.ts",
    "audience": [],
    "content_hash": "5c305089d9b1dd7842ba30ff34ad4823"
  },
  {
    "doc_key": "rule:getEarliestCleaningDate",
    "kind": "rule",
    "title": "Regra — getEarliestCleaningDate",
    "content": "Data (dia local, SP) da limpeza CONCLUÍDA mais antiga que existe —\nignorando qualquer período/filtro de tela. Serve só pra limitar o\ncalendário de \"Período\" da aba Limpeza (pedido explícito, 23/09/2026:\n\"restringir tanto para trás, quanto para a frente\"), pra não deixar\nescolher uma data sem nenhum histórico por trás. Mesma regra de aprovação\ndo resto da aba: limpeza pendente de aprovação não conta como \"realizada\".",
    "source_path": "src/lib/dashboard.functions.ts",
    "audience": [],
    "content_hash": "6cdbe3f22363885039b1eedc032f2c14"
  },
  {
    "doc_key": "rule:getManualCleaningOptions",
    "kind": "rule",
    "title": "Regra — getManualCleaningOptions",
    "content": "Tudo que o quadrante precisa para abrir: se a pessoa pode criar, os imóveis\nque ela enxerga (com o preço de cada tipo e o prestador padrão), os\nprestadores da conta e as reservas em curso/próximas.",
    "source_path": "src/lib/manual-cleaning.functions.ts",
    "audience": [],
    "content_hash": "18c3e8ac57eb27ffb74e2ef4e6b89b78"
  },
  {
    "doc_key": "rule:getPropertyLinkedUsers",
    "kind": "rule",
    "title": "Regra — getPropertyLinkedUsers",
    "content": "Todos os VINCULADOS a um imóvel (pedido explícito, 16/10/2026): titular +\nmembros ativos que enxergam o imóvel (qualquer papel) + quem tem vínculo\ndireto ao imóvel (`property_assignments` ativos: co-anfitrião, prestador…).\nUsado em check-in, check-out e limpeza concluídos.",
    "source_path": "src/lib/ops-push.server.ts",
    "audience": [],
    "content_hash": "7b74aac6f2664ff8173f92de422bb619"
  },
  {
    "doc_key": "rule:getPropertyNotifiableUsers",
    "kind": "rule",
    "title": "Regra — getPropertyNotifiableUsers",
    "content": "Retorna user_ids que devem ser notificados quando um handoff acontece\nem uma dada propriedade: o owner + os account_members ativos com\npapel owner/agent (viewers não recebem push).",
    "source_path": "src/lib/handoff.server.ts",
    "audience": [],
    "content_hash": "2b8df4d1c9fba58293297d3049815e90"
  },
  {
    "doc_key": "rule:getTeamInviteLink",
    "kind": "rule",
    "title": "Regra — getTeamInviteLink",
    "content": "Gera um link direto de acesso para o convidado — usado quando o e-mail não\nchega (filtro de spam do provedor do destinatário). O titular copia e envia\npelo canal que preferir (WhatsApp, etc).",
    "source_path": "src/lib/team.functions.ts",
    "audience": [],
    "content_hash": "4dea2f26097fe9d43ecd94ee106f5d8c"
  },
  {
    "doc_key": "rule:GlobalOverlayScrim",
    "kind": "rule",
    "title": "Regra — GlobalOverlayScrim",
    "content": "O VÉU POR TRÁS DE QUALQUER POPOVER/DROPDOWN ABERTO (pedido explícito,\n24/09/2026, mockup aprovado \"Fundo com desfoque\" — escurecimento ajustado\npara 10% no mesmo pedido).\n\n`Popover`/`DropdownMenu` (ver `ui/popover.tsx`/`ui/dropdown-menu.tsx`)\navisam `pushGlobalOverlay()` quando abrem; este componente só lê esse\nestado e desenha o véu por cima do app — montado uma única vez, aqui no\n`__root`. `backdrop-filter` (em vez de borrar o conteúdo da página) porque\no conteúdo do Popover/DropdownMenu é renderizado num Portal fora da árvore\ndo app: com um véu abaixo dele (mas acima de tudo o resto) o desfoque\natinge só o fundo, nunca o próprio tooltip.\n\nA Dialog (janelas maiores) tem seu próprio overlay (z-50) — mas um\nPopover/DropdownMenu pode abrir POR CIMA de um Dialog já aberto (ex.: o\neditor de \"Previsão\" dentro de um card expandido), e nesse caso o véu\ntambém precisa cobrir o conteúdo do Dialog, não só o fundo da página —\ndaí z-[55] (acima do Dialog) em vez do z-40 original. O conteúdo do\npróprio Popover/DropdownMenu sobe ainda mais (z-[60], ver\n`ui/popover.tsx`/`ui/dropdown-menu.tsx`) pra continuar nítido por cima do\nvéu (bug real corrigido 24/09/2026: sem isso o desfoque nunca aparecia\nnesse caso, e o Dialog ficava cheio/cluttered atrás do popover pequeno).\n\nA TELA DE TRÁS NÃO ROLA (pedido explícito, 01/10/2026): \"a tela principal\nNÃO PODE SER rolada quando um tooltip estiver aberto — ela está rolando por\ntrás e atrapalhando a visibilidade do tooltip\". O Popover do Radix não\ntrava a rolagem (só o Dialog trava).…",
    "source_path": "src/components/GlobalOverlayScrim.tsx",
    "audience": [],
    "content_hash": "6aa2df938706bbc76f29a6ee6b3860d4"
  },
  {
    "doc_key": "rule:GroupBy",
    "kind": "rule",
    "title": "Regra — GroupBy",
    "content": "ABA \"REGISTROS\" — mockup aprovado \"filtrado por dano, agrupado por imóvel\".\n\nO dado já era rico; o que faltava era a PORTA. Um registro só existia\ndentro do clipe de uma reserva: para achar qualquer coisa era preciso já\nsaber em qual reserva ela estava, e nenhuma pergunta transversal era\npossível (\"todos os danos\", \"os registros do Studio 101\").\n\nA tela tem DOIS andares:\n 1. CONTADORES por categoria, em duas linhas de três — a leitura\n estratégica (\"quantos e de quê\") e, ao mesmo tempo, o filtro. Mesmo\n cartão dos KPIs da tela Operacional (bg-card + ds-3d + ds-eyebrow).\n 2. Um CARTÃO POR IMÓVEL (ver `PropertyCard`): o que há para EXECUTAR em\n cima, em linhas com título legível; o acervo embaixo, em miniaturas.\n\nTodo o resto dos filtros — categoria, agrupar, período, proprietário e\nimóvel — mora no botão único ao lado do título. Nenhuma faixa horizontal\nde controles: foi ela que deixou as Pendências poluídas.\n\nSem recorte de período por padrão (pedido explícito): abre com o histórico\ninteiro e com o cartão \"TODOS\" selecionado.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "511796e0b6bf4d633535de18f3657124"
  },
  {
    "doc_key": "rule:groupSubscriptionsByDevice",
    "kind": "rule",
    "title": "Regra — groupSubscriptionsByDevice",
    "content": "Agrupa as inscrições por aparelho físico, cada grupo ordenado da mais recente para a mais antiga.\n1) Mesmo endpoint = mesmo aparelho (mesmo entre pessoas: duas contas no mesmo celular).\n2) Mesma pessoa + mesmo navegador (`user_agent` igual) = mesmo aparelho.\nSem `user_agent`, a inscrição fica sozinha (não há como provar que é o mesmo aparelho).",
    "source_path": "src/lib/push-devices.server.ts",
    "audience": [],
    "content_hash": "d8213ce34b4c6a963bc88253c421431d"
  },
  {
    "doc_key": "rule:GUARD_CANARY",
    "kind": "rule",
    "title": "Regra — GUARD_CANARY",
    "content": "Prova de EFICÁCIA do guard antes de compor: ele precisa remover um segredo sintético. Um guard\n\"identidade\" (diz `safe` e devolve o texto intacto) passaria pela verificação dupla, mas falha aqui.",
    "source_path": "src/lib/guest-ai/composer.ts",
    "audience": [],
    "content_hash": "6bed967d963f818198ecc5cebb022c17"
  },
  {
    "doc_key": "rule:GUARD_POLICY",
    "kind": "rule",
    "title": "Regra — GUARD_POLICY",
    "content": "POLÍTICA DEFINITIVA DO FREETEXTGUARD (diretriz B2.3 §6.1), aplicada a CADA texto livre:\n - safe ⇒ segue (texto devolvido idêntico ao original);\n - sanitized ⇒ segue SÓ com o texto saneado, que precisa ser diferente do original e passar na\n re-varredura confirmatória (`safe`, sem alteração);\n - ambiguous ⇒ segue com o texto MASCARADO (trecho incerto removido), após a re-varredura;\n - blocked ⇒ segue com o marcador de retenção no lugar daquele texto, após a re-varredura;\n - guard ausente, exceção, retorno inválido, canário ou re-varredura reprovados ⇒ recusa (defeito, não texto).\nDIRETIVA DO TITULAR (02/12/2026, caso Carolina: \"É 110w ou 220?\" abortou o turno e virou contingência): a\nENTRADA nunca é censurada. Diálogo do hóspede, números, perguntas e medidas jamais abortam a chamada do modelo;\no guard só tira do contexto o valor suspeito. A proteção D9 é da SAÍDA (credencial nunca vai ao modelo nem sai\ndele sem a política). Nunca há recuperação do texto original.",
    "source_path": "src/lib/guest-ai/composer.ts",
    "audience": [],
    "content_hash": "829033119a6fc38263bd5d5c3a898d78"
  },
  {
    "doc_key": "rule:GUEST_AI_ATTACHMENT_BUCKET",
    "kind": "rule",
    "title": "Regra — GUEST_AI_ATTACHMENT_BUCKET",
    "content": "IA · VISÃO — leitura de anexos do hóspede no storage, RESTRITA ao bucket `chat-attachments` e só\na `download` (nenhuma escrita, listagem, URL assinada ou outro bucket). Caminho inválido (absoluto, com\n`..`, vazio ou longo demais) é recusado sem consulta. Falha devolve `null`; nunca lança nem registra o\ncaminho. Só `data/guest-images.server.ts` usa esta porta.",
    "source_path": "src/lib/guest-ai/data/client.server.ts",
    "audience": [],
    "content_hash": "24ea872842115f2a83e248bf762e6280"
  },
  {
    "doc_key": "rule:GUEST_AI_FALLBACK_MODELS",
    "kind": "rule",
    "title": "Regra — GUEST_AI_FALLBACK_MODELS",
    "content": "Reserva automática (Diretiva Global, 07/11/2026): o Titular (`openai/gpt-6-astra`) cai direto no Reserva\n(`google/gemini-3.8-flash`) em falha de rede, 5xx ou modelo indisponível — na segunda tentativa, dentro do\nmesmo prazo do turno. O Reserva não tem reserva (refaz nele mesmo, como antes).",
    "source_path": "src/lib/guest-ai/llm/models.ts",
    "audience": [],
    "content_hash": "75e6d58672a4976a6db87e56fb1538cd"
  },
  {
    "doc_key": "rule:GUEST_MEMORY_REQUEST_WAIT_MS",
    "kind": "rule",
    "title": "Regra — GUEST_MEMORY_REQUEST_WAIT_MS",
    "content": "Espera da requisição do relógio (`timeout_milliseconds` em `supabase/migrations/20261130233000_guest_memory_schedule.sql`).\nSem esse parâmetro o `pg_net` corta o pedido em 5 s. É o mesmo valor do disparo do turno longo da IA.",
    "source_path": "src/lib/guest-memory/worker.server.ts",
    "audience": [],
    "content_hash": "4c2f993045a24bdd8952193eec2c70ba"
  },
  {
    "doc_key": "rule:GUEST_MEMORY_START_WINDOW_MS",
    "kind": "rule",
    "title": "Regra — GUEST_MEMORY_START_WINDOW_MS",
    "content": "Uma estadia só COMEÇA nos primeiros 70 s do ciclo: assim a mais lenta possível (45 s do resumo + 15 s do\naprendizado pós-estadia + gravação) termina antes de a requisição do agendamento ser encerrada. O que não\ncomeçou nem é adquirido: fica para o próximo ciclo, sem tentativa e sem adiamento.",
    "source_path": "src/lib/guest-memory/worker.server.ts",
    "audience": [],
    "content_hash": "8f12ffce030bd58cd56c85ba01d16fdd"
  },
  {
    "doc_key": "rule:GUEST_PROFILE_ANCHOR_COLUMNS",
    "kind": "rule",
    "title": "Regra — GUEST_PROFILE_ANCHOR_COLUMNS",
    "content": "MEMÓRIA DO HÓSPEDE — âncoras de identidade da reserva do turno: só a conta do hóspede na OTA e os\ntelefones, extraídos de `guest_contacts` por caminho JSON (nada de nome, e-mail, código, valores).\nUsada só por `data/guest-profile.server.ts`; os valores nunca vão ao prompt.",
    "source_path": "src/lib/guest-ai/data/projections.ts",
    "audience": [],
    "content_hash": "bebc7578b3ae3f2579f04aa8de10d2f1"
  },
  {
    "doc_key": "rule:GUEST_SELF_SERVICE",
    "kind": "rule",
    "title": "Regra — GUEST_SELF_SERVICE",
    "content": "Orientação para o PRÓPRIO hóspede fazer a alteração pela plataforma (\"você consegue estender pela plataforma\",\n\"dá para incluir a diária pelo aplicativo\"): é instrução, não compromisso nosso (caso Joseane, 27/11/2026 — a\nresposta consultiva foi barrada como não classificável e a hóspede ficou sem retorno).",
    "source_path": "src/lib/guest-ai/validation/commitment-text.ts",
    "audience": [],
    "content_hash": "83fe426bf303fc8ec0d9243d19315198"
  },
  {
    "doc_key": "rule:guestAsksHold",
    "kind": "rule",
    "title": "Regra — guestAsksHold",
    "content": "A pergunta pede para reter a unidade/datas? Frase de titularidade/espera/posse, ou verbo de reter com unidade,\npronome ou destinatário em 1ª pessoa logo depois (ou clítico antes). Material (fotos, link) logo depois não é\nretenção (\"Can you save the photos for me?\"); particípio só conta com destinatário ou clítico (\"fica trancada\" é\nestado); \"hold on\" é esperar.",
    "source_path": "src/lib/guest-ai/validation/unit-mentions.ts",
    "audience": [],
    "content_hash": "164814931ea534439065db7f76831d18"
  },
  {
    "doc_key": "rule:GuestIdLookup",
    "kind": "rule",
    "title": "Regra — GuestIdLookup",
    "content": "Identidade do hóspede e dados da reserva — SEM LEITURA PELO PROXY (diretiva urgente de 01/12/2026).\n\nAlerta oficial da Channex (Andrew Yudin, 01/12/2026): o uso intenso de `action/api_proxy` não é correto e pode\nlevar ao bloqueio de contas; o Airbnb monitora leituras repetidas de reservas pelo token da Channex. Por isso:\n · o proxy da Channex é usado EXCLUSIVAMENTE para ENVIAR mensagens de coanfitrião\n (`request.endpoint = \"messages\"`, método POST, em `airbnb-direct-sender.server.ts`);\n · é PROIBIDO ler reservas (`reservations/<código>`) ou qualquer outro endpoint da OTA pelo proxy;\n · telefone do hóspede: a Channex confirmou que Airbnb e Booking.com deixaram de entregá-lo por decisão de\n segurança da OTA (antes de 16/11/2026). Não há busca por API; ele só existe quando o próprio hóspede informa\n (Guia/check-in web ou conversa).\n\nO que permanece aqui, tudo só com o banco e o payload do próprio webhook:\n · `keepKnownGuestId`: revisão mascarada nunca apaga identificador, telefone ou registro histórico já gravados;\n · `ensureReservationGuestId`: diz se a reserva já tem identificador (sem rede);\n · `persistPlatformData`: fatos do Dossiê da estadia a partir da REVISÃO da Channex (`reservation-dynamic-facts`).\n`fetchAirbnbGuestIdViaProxy` e `repairMissingGuestIds` ficam como contratos inertes (sem rede), exigidos pela\ndiretiva para que nenhum chamador antigo volte a ler pelo proxy.",
    "source_path": "src/lib/channex-guest-identity.server.ts",
    "audience": [],
    "content_hash": "758178290c06b5b3c7f62683173a48a8"
  },
  {
    "doc_key": "rule:GuestMarkGroup",
    "kind": "rule",
    "title": "Regra — GuestMarkGroup",
    "content": "Uma linha por RESERVA: hóspede principal (1º a acessar) e o anúncio. Não há\nmais \"+N\" de hóspedes — a reserva é a unidade da contagem.\nLayout em \"linha-cartão\" com avatar de iniciais (redesign aprovado do\ntooltip de engajamento — Opção C: abas \"Viram\"/\"Não viram\" + linhas mais\nespaçadas).",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "7864c7bdbc6923c3dd57c38846606de7"
  },
  {
    "doc_key": "rule:guestMemoryConfig",
    "kind": "rule",
    "title": "Regra — guestMemoryConfig",
    "content": "Configuração FAIL-CLOSED: `null` ⇒ não executa. Habilita só com `GUEST_MEMORY_WORKER` exatamente `on`.\nAusente, vazio, `off`, `ON`, `true`, ` on`… ⇒ desligado. Não existe configuração financeira da memória.",
    "source_path": "src/lib/guest-memory/worker.server.ts",
    "audience": [],
    "content_hash": "2053ee5230fbd05356b1ae76b9507465"
  },
  {
    "doc_key": "rule:guestMemoryInputLimits",
    "kind": "rule",
    "title": "Regra — guestMemoryInputLimits",
    "content": "LIMITE TÉCNICO do tamanho do pedido (não é valor em dólar): o que cabe na janela de contexto do modelo depois\nde reservadas a saída e a moldura — contando cada byte como um token, que é o limite superior — e o limite de\ncaracteres que o próprio Gateway aceita. `null` ⇒ modelo fora do catálogo.",
    "source_path": "src/lib/guest-memory/worker.server.ts",
    "audience": [],
    "content_hash": "636187a5267f7a6ec6085faca222486e"
  },
  {
    "doc_key": "rule:guestMessageActionability",
    "kind": "rule",
    "title": "Regra — guestMessageActionability",
    "content": "Decisão 7: só mensagem do hóspede ESTRITAMENTE posterior ao fim da pausa, nos dois instantes\n(canal e gravação), é acionável. Igualdade ao limite não é acionável. Instante de canal\ndesconhecido com pausa conhecida ⇒ não acionável (não dá para provar que veio depois).",
    "source_path": "src/lib/guest-ai/policy/human-pause.ts",
    "audience": [],
    "content_hash": "0d8a05ea0a6e87c71a6e40845465afc9"
  },
  {
    "doc_key": "rule:GuestPushState",
    "kind": "rule",
    "title": "Regra — GuestPushState",
    "content": "O que faz sentido mostrar a este hóspede, neste aparelho, agora.\n\n · `ask` — dá para pedir: mostre a pergunta macia;\n · `ios-install`— iPhone fora da Tela de Início. A Apple não oferece push no\n Safari comum; o caminho é instalar, e isso é um gesto que\n só o hóspede pode fazer. 71% dos hóspedes deste sistema\n caem aqui (medido em `guide_access_logs`);\n · `enabled` — já inscrito neste aparelho;\n · `denied` — o navegador bloqueou este site. Insistir não reabre;\n · `unsupported`— não há push neste navegador. Não mostre nada.",
    "source_path": "src/lib/guest-push-client.ts",
    "audience": [],
    "content_hash": "b1ec2ec4d34c4458e897384faae3e039"
  },
  {
    "doc_key": "rule:GUIDE_CHAT_OPEN_EVENT",
    "kind": "rule",
    "title": "Regra — GUIDE_CHAT_OPEN_EVENT",
    "content": "Evento global `open-guide-chat` do Guia Digital (contrato tipado; Pilar 4, 06/11/2026).\n\nQuem abre o chat a partir de um item da PÁGINA PRINCIPAL do guia (evento \"O que rola na cidade\") passa o\ncontexto do item: id, nome, tipo e categoria. Só `kind` + `id` vão ao servidor, que confere o item nos dados\nreais do imóvel antes de gravar (`guide-context.server.ts`); nome/tipo/categoria aqui servem só à tela.\nO Explorar NÃO abre o chat (auditoria do PR #10, 07/11/2026): tocar no card continua abrindo o Google Maps.",
    "source_path": "src/lib/guide-chat-event.ts",
    "audience": [],
    "content_hash": "6068965b76ae59513e69947f11d25209"
  },
  {
    "doc_key": "rule:GUIDE_LIVE_EVENT",
    "kind": "rule",
    "title": "Regra — GUIDE_LIVE_EVENT",
    "content": "Guia do hóspede em tempo real, SEM login no banco.\n\nO banco manda um aviso mínimo (Broadcast, canal `guide:<slug>`, sem nenhum\ndado) quando algo da estadia, do imóvel ou do chat muda. Aqui só transformamos\no aviso no evento `guide-live-ping`; cada tela refaz a consulta que já tem\n(e que já valida o código da reserva). Os intervalos de consulta continuam\ncomo rede de segurança caso o socket caia.",
    "source_path": "src/lib/guide-live.ts",
    "audience": [],
    "content_hash": "6ad9219bacabd7222325ab59403790f6"
  },
  {
    "doc_key": "rule:GuidePlace",
    "kind": "rule",
    "title": "Regra — GuidePlace",
    "content": "Recomendação do Explorar do Guia Digital (Pilar 1, 06/11/2026). FONTE DA VERDADE: Google Maps / Google Meu\nNegócio — nome, categoria, nota e total de avaliações do Google, horários vigentes e link oficial do Maps.\n`scope`: `nearby` (\"Aqui pertinho\" do imóvel) ou `city` (referências da cidade do guia). Não faz parte da\nestrutura física do imóvel: o composer a apresenta FORA do Dossiê.",
    "source_path": "src/lib/guest-ai/dossier/contracts.ts",
    "audience": [],
    "content_hash": "917edb3979b93a8bf1385bf81fb04201"
  },
  {
    "doc_key": "rule:HAIR",
    "kind": "rule",
    "title": "Regra — HAIR",
    "content": "Assinatura no celular (mockups aprovados, 05/11/2026). Cobrança por anúncio na Stripe: todos os\nnúmeros vêm do servidor (`buildAssinatura`); vencimento sempre no dia 25.",
    "source_path": "src/components/admin-pages/AssinaturaMobile.tsx",
    "audience": [],
    "content_hash": "33ad289cdcea5581e0da7ffba922e94f"
  },
  {
    "doc_key": "rule:handleFocusWebhook",
    "kind": "rule",
    "title": "Regra — handleFocusWebhook",
    "content": "Recebe o webhook: autentica pelo segredo da URL, limita tamanho, grava de forma idempotente e, quando há porta `process`,\nprocessa o evento na hora (consulta o provedor, guarda XML/PDF). O estado fiscal nunca vem do corpo do webhook.",
    "source_path": "src/lib/fiscal/webhook.ts",
    "audience": [],
    "content_hash": "fc2f55df9352d6f69a7eb82bc5a037d1"
  },
  {
    "doc_key": "rule:hasMemberPermission",
    "kind": "rule",
    "title": "Regra — hasMemberPermission",
    "content": "Fase 48: versão que NÃO lança. `true` só com prova: o titular sempre passa; membro só se o banco confirmar\n(`has_member_permission`). Qualquer erro (rede, permissão que o banco ainda não conhece) = `false`\n(falha fechada, sem cair em padrão nenhum).",
    "source_path": "src/lib/member-permissions.server.ts",
    "audience": [],
    "content_hash": "68f476b345c78de099ac0f814c728501"
  },
  {
    "doc_key": "rule:hasPendingDecision",
    "kind": "rule",
    "title": "Regra — hasPendingDecision",
    "content": "Há decisão PENDENTE que ainda cala a IA nesta conversa? Só se foi aberta há menos de 2 h E nenhum atendente\nhumano falou com o hóspede depois dela (fala humana = pendência tratada; a IA volta nas mensagens seguintes).\nO cartão continua no painel até alguém decidir; só deixa de bloquear a IA. Falha de leitura ⇒ não bloqueia.",
    "source_path": "src/lib/guest-ai-decision.server.ts",
    "audience": [],
    "content_hash": "ad4246e284f3890961dec3dc76b3f1b1"
  },
  {
    "doc_key": "rule:hasPendingOnboarding",
    "kind": "rule",
    "title": "Regra — hasPendingOnboarding",
    "content": "Checa (sem apagar) se o onboarding pós-formulário desta reserva ainda está\npendente. Diferente do antigo \"consome e apaga na hora\": aqui a flag\nSOBREVIVE a um refresh no meio do onboarding — o hóspede não consegue\nescapar pra página principal atualizando a tela enquanto não passar por\ntodas as etapas. Só quem apaga a flag é `clearPendingOnboarding`, chamada\nquando o hóspede realmente termina (qualquer um dos botões finais).",
    "source_path": "src/components/GuideAccessGate.tsx",
    "audience": [],
    "content_hash": "2dcd95af10c0c9277d0c95d8564c9d34"
  },
  {
    "doc_key": "rule:HEADER_NAMES",
    "kind": "rule",
    "title": "Regra — HEADER_NAMES",
    "content": "ROLAGEM SÓ NO CONTEÚDO (pedido explícito, 08/11/2026, vale para TODO o SaaS): a barra de rolagem de\numa janela tem exatamente a altura da área que rola. O cabeçalho (título, subtítulo, linha de data) e o\nX de canto ficam FORA dela — a casca da janela nunca rola nem reserva calha de barra (era essa calha que\nafastava o X da borda).\n\nAs bases (`DialogContent`, `AlertDialogContent`) chamam `splitWindowChildren`: os cabeçalhos que abrem\na janela ficam fixos e todo o resto entra no `WindowBody`, que é quem rola. Janelas que já montam a\nprópria área de rolagem (casca com `overflow-hidden`, como `WIDE_WINDOW_CLASS`) não são embrulhadas.",
    "source_path": "src/components/ui/window-body.tsx",
    "audience": [],
    "content_hash": "33fa602649eb07c2064b42bccf000c8d"
  },
  {
    "doc_key": "rule:HEADER_TO_GROUP",
    "kind": "rule",
    "title": "Regra — HEADER_TO_GROUP",
    "content": "O anúncio traz as comodidades numa lista única em que um CABEÇALHO (\"Banheiro\",\n\"Climatização\"…) vem seguido dos itens dele. Quando os cabeçalhos existem,\nagrupamos por eles (é a classificação do próprio Airbnb); sem cabeçalho, por\npalavras-chave.",
    "source_path": "src/lib/playbook-build.ts",
    "audience": [],
    "content_hash": "c94c6ebdf630ffa72debc7a9938e58ae"
  },
  {
    "doc_key": "rule:healMissingMessagesApps",
    "kind": "rule",
    "title": "Regra — healMissingMessagesApps",
    "content": "Auto-cura: instala o app Messages em toda propriedade Channex de anúncio ativo (e gêmeos)\nque estiver sem ele. Só instala o que falta; nunca desativa nada.",
    "source_path": "src/lib/channex-messages-app.server.ts",
    "audience": [],
    "content_hash": "9a52afe5d1984408192f8cc4fb37baa9"
  },
  {
    "doc_key": "rule:HISTORY_PAGE",
    "kind": "rule",
    "title": "Regra — HISTORY_PAGE",
    "content": "HISTÓRICO PERMANENTE (pedido explícito, 09/09/2026): \"o histórico COMPLETO\nda conversa do usuário com a IA precisa permanecer eternamente no chat —\ntodas as conversas, todas as decisões, tudo\".\n\nTrês coisas escondiam o passado, e nenhuma delas apagava nada — o que torna\na correção puramente de leitura:\n\n 1. A consulta lia UMA thread só (a mais recente). Tudo que veio antes de\n um \"nova conversa\" continuava no banco e sumia da tela.\n 2. Ela parava em 60 mensagens.\n 3. As ações CONFIRMADAS não viravam mensagem: o cartão sumia e, depois de\n recarregar, não havia registro nenhum de que aquilo tinha sido feito.\n O (3) está resolvido em `recordAssistantAction`, logo abaixo.\n\nAgora a leitura é por USUÁRIO, não por thread, e vem paginada do fim para o\ncomeço: a tela abre com as últimas `PAGE` mensagens e busca as anteriores\nconforme a pessoa sobe. Trazer dez mil mensagens de uma vez seria a única\nforma de \"mostrar tudo\" que trava o navegador — paginar é o que mantém a\npromessa de que nada some.\n\n`threadId` de cada mensagem vem junto para a interface desenhar a divisória\nde \"nova conversa\" onde ela existiu.",
    "source_path": "src/lib/assistant.functions.ts",
    "audience": [],
    "content_hash": "d320ff76de3a6a8eda05d230e31ecb66"
  },
  {
    "doc_key": "rule:HISTORY_SPEAKERS",
    "kind": "rule",
    "title": "Regra — HISTORY_SPEAKERS",
    "content": "F2-B · B2.1 — HISTÓRICO DA CONVERSA (normalização PURA).\n\nTransforma as linhas de `property_chat_messages` (já lidas por `data/history.server.ts`, com\nprojeção própria e sem notas internas) num histórico cronológico, integral e tipado. Nada aqui\nacessa banco, rede ou relógio.\n\nRegras (diretriz B2.1 §6 e decisão D3/D7 do Gate B2.0):\n - ordem cronológica determinística: instante (com microssegundos) e, no empate, o id;\n - nenhum truncamento: ou o histórico vem inteiro até a mensagem atual, ou vem um estado\n `unavailable` explícito (nunca uma lista cortada em silêncio);\n - mensagens POSTERIORES à mensagem atual não são histórico deste turno: saem e são CONTADAS;\n - falante: hóspede, equipe, sistema, IA legada (`legacy_ai`) ou desconhecido (`unknown`). Toda\n mensagem de IA existente no banco é da IA antiga (removida em 01/11/2026): não tem autoridade;\n combinações ambíguas (ex.: `role=user` + `sender_type=ai`, 48 linhas legadas) são `unknown`;\n - nota interna da equipe nunca entra (filtrada na consulta e de novo aqui, por defesa);\n - duplicata (mesmo id) entra uma vez só, e é contada.\nO histórico é CONTEXTO, não autorização: nada aqui concede permissão a ninguém.",
    "source_path": "src/lib/guest-ai/history.ts",
    "audience": [],
    "content_hash": "fadd15ff733bbba514367f612d6decaf"
  },
  {
    "doc_key": "rule:hojeISO",
    "kind": "rule",
    "title": "Regra — hojeISO",
    "content": "ATRASADOS NO TOPO (opção 1 aprovada, 18/09/2026).\n\n\"checkin atrasado precisa ser prioridade máxima no topo da lista e, se\npuder colocar algo que mostre ser um checkin atrasado, melhor... isso tem\nque valer para os demais status também.\"\n\nO \"algo que mostre\" é o MENOR sinal possível — o cliente recusou as\nversões com etiqueta e bloco colorido (\"muito gritantes\"): um rótulo de\nseção igual ao de \"Hoje\"/\"Amanhã\", com a palavra em vermelho. O card não\nganha nada novo; a barra lateral dele já fica vermelha quando atrasa e a\nlinha do período já é a cor do estado. O canto superior direito continua\nsendo o horário previsto — pedido explícito: aquela informação não é\nsubstituída por nenhuma outra.\n\nA ordem em si vem do servidor (arrival-board.server.ts). Aqui só se\nsepara visualmente, e só quando há os dois grupos: uma lista inteira de\natrasados não precisa de rótulo para dizer o óbvio.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "9505a6a0e9a9bf367976380ebff0900e"
  },
  {
    "doc_key": "rule:HoraPrevista",
    "kind": "rule",
    "title": "Regra — HoraPrevista",
    "content": "Horário previsto de um card, e — igualmente importante — de ONDE ele veio\n(pedido explícito, 07/09/2026).\n\nDuas armadilhas moram aqui:\n\n 1. `guestArrivalTime` é o horário que o hóspede informou para a CHEGADA.\n Num card de checkout ele não diz nada sobre a saída. Usá-lo ali foi\n exatamente o bug que fez o checkout automático confirmar na hora\n errada (06/09/2026) — por isso a saída só olha para o override do card\n e, na falta dele, para o padrão do imóvel.\n\n 2. \"11h\" pode significar duas coisas muito diferentes: alguém informou 11h,\n ou ninguém informou nada e 11h é só o padrão do imóvel. Dizer \"todas às\n 11h\" no segundo caso afirma uma precisão que não existe — a resposta\n honesta é \"a partir das 11h\". Daí a origem viajar junto do valor, para\n o agente escolher a palavra certa em vez de adivinhar.",
    "source_path": "src/lib/assistant/tools.server.ts",
    "audience": [],
    "content_hash": "7debd17936f90d854ee645fc0d381bcc"
  },
  {
    "doc_key": "rule:HOST_CHECKIN_STANDBY_NOTE",
    "kind": "rule",
    "title": "Regra — HOST_CHECKIN_STANDBY_NOTE",
    "content": "Check-in em ESPERA (14/11/2026): o anfitrião confirmou o check-in, mas o imóvel ainda tem limpeza (ou saída)\nda estadia anterior em aberto. A esteira é sequencial, então o card NÃO é concluído: fica pendente com a nota\n`HOST_CHECKIN_STANDBY_NOTE`. Quando a limpeza do imóvel termina, `releaseStandbyCheckins` conclui sozinho\npela mesma rotina do painel (`runAdvanceArrival`). Nunca lança.",
    "source_path": "src/lib/host-milestone/standby.server.ts",
    "audience": [],
    "content_hash": "2a32479c98801443db7fb3a89f64556e"
  },
  {
    "doc_key": "rule:hostPropertyPatch",
    "kind": "rule",
    "title": "Regra — hostPropertyPatch",
    "content": "Patch de `properties` — o ANÚNCIO É SOBERANO (regra do proprietário, 19/11/2026): todo dado\nque a API informa substitui o do sistema sempre que houver QUALQUER divergência, inclusive\nedições manuais. Fotos: uma única divergência (foto, quantidade ou ordem) substitui a galeria\ninteira pelas fotos do anúncio, e a capa passa a ser a 1ª. Dado ausente na API não apaga o salvo.\nSó entram no patch os campos que realmente mudaram.",
    "source_path": "src/lib/airbnb-host-api.ts",
    "audience": [],
    "content_hash": "629ca414b81bb5516dc75ee351a582f9"
  },
  {
    "doc_key": "rule:HostRoom",
    "kind": "rule",
    "title": "Regra — HostRoom",
    "content": "Leitura PURA (sem rede, testável) dos dados cadastrais do anúncio vindos da API\noficial do anfitrião no Airbnb (`api.airbnb.com/v2`, token OAuth do canal na Channex).\n\nRegra de mapeamento (19/11/2026): os dados entram nas colunas NATIVAS que já existem\nem `properties` (lat, lng, address, city, state, country, gallery_images,\ncheckin_instructions, checkout_instructions, airbnb_*). Não há coluna nova: o CEP\nentra no endereço composto. Campo editado à mão no sistema nunca é sobrescrito.",
    "source_path": "src/lib/airbnb-host-api.ts",
    "audience": [],
    "content_hash": "9b294659aa18a7a63f19b8b06c539557"
  },
  {
    "doc_key": "rule:HOW_OR_TROUBLE",
    "kind": "rule",
    "title": "Regra — HOW_OR_TROUBLE",
    "content": "O hóspede relatou dificuldade ou perguntou COMO entrar (pt/es/en). Só então o procedimento completo do dossiê\n(accessInstructions) acompanha os códigos; na chegada simples vão só os códigos e o modelo conduz um passo por vez\n(caso Juan, 27/11/2026: a chegada recebeu o procedimento inteiro de cofre, portão e alarme de uma vez).",
    "source_path": "src/lib/guest-ai/credential-delivery.ts",
    "audience": [],
    "content_hash": "cc6c57340cbbd62365d552be87576f69"
  },
  {
    "doc_key": "rule:humanizeEventMessage",
    "kind": "rule",
    "title": "Regra — humanizeEventMessage",
    "content": "Reescreve uma mensagem de evento \"Cadastro atualizado — ...\" do formato\n bruto antigo pro formato objetivo atual. Mensagens que não batem com o\n padrão reconhecido (já no formato novo, ou de outro tipo de evento)\n voltam exatamente como vieram.",
    "source_path": "src/lib/stakeholder-event-message.ts",
    "audience": [],
    "content_hash": "0b895f93308ecf69916522d2fc66324f"
  },
  {
    "doc_key": "rule:idbLer",
    "kind": "rule",
    "title": "Regra — idbLer",
    "content": "Todas as funções abaixo ENGOLEM o erro de propósito.\n\nGuardar offline é conforto, nunca requisito: em aba anônima, com cota cheia\nou com o armazenamento bloqueado pelo navegador, o app tem que continuar\nfuncionando exatamente como antes — só sem a rede de segurança.",
    "source_path": "src/lib/offline/idb.ts",
    "audience": [],
    "content_hash": "a7f8dff20477a30fd7b9fba13939be27"
  },
  {
    "doc_key": "rule:ImageFormat",
    "kind": "rule",
    "title": "Regra — ImageFormat",
    "content": "IA · VISÃO — utilitários PUROS de imagem (sem banco, rede, relógio nem LLM).\n\nA imagem do hóspede só vai ao modelo como Data URL base64 de JPEG, PNG ou WebP. O formato é decidido\npelos BYTES (assinatura do arquivo), nunca pelo `attachment_mime` gravado, e as dimensões são lidas do\ncabeçalho para calcular um LIMITE SUPERIOR de tokens de entrada (orçamento por turno).\n\nNão há redimensionamento: o servidor roda em Workers, sem biblioteca nativa de imagem, e decodificar\npixels em JavaScript puro consumiria a CPU do turno. Em vez disso: teto de bytes por imagem e por turno,\nteto de lado (ver `IMAGE_LIMITS`) e o custo contado pelas dimensões reais (o provedor reduz a imagem\ndo lado dele; a conta usa o pior caso).",
    "source_path": "src/lib/guest-ai/image.ts",
    "audience": [],
    "content_hash": "d1ed356b061eb1ab70a76a77cca7dd41"
  },
  {
    "doc_key": "rule:imageTokenBound",
    "kind": "rule",
    "title": "Regra — imageTokenBound",
    "content": "LIMITE SUPERIOR de tokens de entrada de UMA imagem, cobrindo os modelos registrados:\n - Gemini: até 384 px nos dois lados = 258; acima, blocos de 768 × 768, 258 tokens cada;\n - modelos GPT (detalhe alto): encaixa em 2048 × 2048, lado menor a 768, blocos de 512 → 85 + 170 por bloco;\n - nunca menos que `IMAGE_TOKEN_FLOOR`.",
    "source_path": "src/lib/guest-ai/image.ts",
    "audience": [],
    "content_hash": "3c4019ef401a07460c059e321a0c9c7f"
  },
  {
    "doc_key": "rule:ImoveisCobradosDialog",
    "kind": "rule",
    "title": "Regra — ImoveisCobradosDialog",
    "content": "Janela \"Imóveis Cobrados\" (mockup aprovado, 05/11/2026): busca, proprietários em sanfona (um aberto\npor vez), anúncios com a chavinha de ativar/desativar e, nos que têm, a bolinha numerada do anúncio\ngêmeo (abre o tooltip). A cobrança é por imóvel físico gerenciado; o gêmeo conta como imóvel adicional.\nDesativar não apaga dados: só para de receber informações a partir do dia.",
    "source_path": "src/components/admin-pages/ImoveisCobradosDialog.tsx",
    "audience": [],
    "content_hash": "38df3a9aad26346cb6767381a0d6a7dc"
  },
  {
    "doc_key": "rule:inferGuestIdentity",
    "kind": "rule",
    "title": "Regra — inferGuestIdentity",
    "content": "Nome e gênero gramatical sugerido a partir do nome da conversa (cadastro), só para o tratamento cordial e a\nconcordância (bem-vinda/bem-vindo). É uma sugestão, não identidade: nome declarado não prova nada e, na dúvida,\no gênero é indeterminado e a resposta usa construções neutras. Pura.",
    "source_path": "src/lib/guest-ai/composer.ts",
    "audience": [],
    "content_hash": "d6269bca146e4cbd82a3640b43ae7bad"
  },
  {
    "doc_key": "rule:info",
    "kind": "rule",
    "title": "Regra — info",
    "content": "FAIXA \"IMÓVEIS SEM SINCRONIZAÇÃO COM O AIRBNB\" (mockup aprovado, 14/10/2026).\n\nFica no topo de TODAS as abas do Dashboard (layout `admin.dashboard.tsx`) e só aparece quando o SERVIDOR marcou a conta para receber o\nalerta (`alert`, hoje só a Anfitrião Sigma, lista em `sync-alert-accounts.ts`) e a pessoa\ntem a permissão de vincular imóveis. Usa a mesma consulta do aviso obrigatório\n(`useUnsyncedProperties`). Não tem botão de dispensar: some sozinha quando não há pendências.\n\nHarmonia com o aviso obrigatório (SyncRequiredGate): enquanto o aviso estiver valendo\n(`blocking`: conta ativa + anúncio livre) ou houver qualquer janela aberta, a faixa fica\nescondida, para não haver dois botões de sincronizar disputando a tela.\n\nSem piscada ao recarregar: não desenha nada até a consulta responder; falha de consulta\nou de permissão = não desenha (nunca \"sem acesso\" na tela).",
    "source_path": "src/components/stakeholders/SyncAlertBanner.tsx",
    "audience": [],
    "content_hash": "612a419c76d06eed6987c267b2bc1a49"
  },
  {
    "doc_key": "rule:InfoRow",
    "kind": "rule",
    "title": "Regra — InfoRow",
    "content": "JANELA \"VER INFORMAÇÕES\" DO IMÓVEL (mockup G1, 13/10/2026). Só leitura:\n · \"Acesso\" (porta, Wi-Fi) — dados do próprio sistema, só com copiar;\n · \"Do Airbnb\" — tudo o que chega automaticamente pela conexão com o\n Airbnb. Esses campos são SEMPRE bloqueados aqui (cadeado): para mudar,\n o usuário edita direto no anúncio, pelo botão \"Abrir no Airbnb\".\nRodapé: Abrir no Airbnb + Ver/Ativar Guia Digital (sem \"Editar\", pois o dado\nde origem só se edita no anúncio). Capa do imóvel no topo (regra de 02/12/2026).",
    "source_path": "src/components/stakeholders/PropertyInfoDialog.tsx",
    "audience": [],
    "content_hash": "7d23645261b4619fc4c7055bc7b681d1"
  },
  {
    "doc_key": "rule:InfoTip",
    "kind": "rule",
    "title": "Regra — InfoTip",
    "content": "Regra do titular (13/12/2026, sistema inteiro): o subtítulo de todo título (tela, janela, cartão do passo a\npasso) sai de baixo do título e vira um balão aberto por um \"i\" colado à DIREITA do título. O \"i\" tem só o\ncontorno do próprio ícone (sem círculo de fundo); a setinha do balão aponta sempre para o \"i\" e o balão nunca\nencosta na lateral da janela (margem mínima de 16 px, a do cartão).",
    "source_path": "src/components/ds/InfoTitle.tsx",
    "audience": [],
    "content_hash": "c25d0ecd30feb30f7b4278763df9166e"
  },
  {
    "doc_key": "rule:InfoTitle",
    "kind": "rule",
    "title": "Regra — InfoTitle",
    "content": "Título padrão (regra do titular, 13/12/2026): Title Case, 21 px no computador e 19 px no celular, centralizado\n(exceto páginas com menu lateral: `align=\"left\"`), com o subtítulo no \"i\".",
    "source_path": "src/components/ds/InfoTitle.tsx",
    "audience": [],
    "content_hash": "fb224585848884d98fb4984573dee560"
  },
  {
    "doc_key": "rule:INLINE_INTRO",
    "kind": "rule",
    "title": "Regra — INLINE_INTRO",
    "content": "ENTREGA FLUIDA (05/12/2026, caso Studio 103 / Izabela: \"Para abri-lo, utilize o código:\\nCódigo da fechadura/\ncofre: 2610\"). A frase que antecede o marcador já apresenta o dado quando termina com um termo de credencial\n(código, senha, PIN…) seguido de no máximo cinco palavras (\"A senha do Wi-Fi é\", \"A senha para abrir o cadeado\né\", \"utilize o código\"). Com UMA credencial e sem procedimento, o marcador vira só o valor, na mesma frase.",
    "source_path": "src/lib/guest-ai/credential-delivery.ts",
    "audience": [],
    "content_hash": "b4bff121ebd930b703a62f0b6e4ff524"
  },
  {
    "doc_key": "rule:instantKey",
    "kind": "rule",
    "title": "Regra — instantKey",
    "content": "Chave de ordenação em MICROSSEGUNDOS (o Postgres grava µs; `Date.parse` só vê ms — sem isto,\nduas mensagens no mesmo milissegundo ficariam na ordem do id, não na do tempo).\n`null` = instante não comprovável.",
    "source_path": "src/lib/guest-ai/history.ts",
    "audience": [],
    "content_hash": "69059313473c24d0edecac1de08ff6ff"
  },
  {
    "doc_key": "rule:instructAi",
    "kind": "rule",
    "title": "Regra — instructAi",
    "content": "\"Enviar à IA\" (janela Instruir a IA): a IA avalia, em cada conversa, se ainda precisa responder ao hóspede e\nentrega só o que ficou em aberto. Com \"Ensinar a IA para as Próximas\", a instrução vira aprendizado nos imóveis\nescolhidos: quem pode aprovar (dono, admin, `ai_train`) ativa na hora; os demais mandam para Aprendizados.\nInstrução sobre algo físico dada aqui não passa por outro filtro além dessa aprovação (25/11/2026).",
    "source_path": "src/lib/atendimento.functions.ts",
    "audience": [],
    "content_hash": "2ce6cf7b306d383b70f995c26b5bb607"
  },
  {
    "doc_key": "rule:InstructionsKind",
    "kind": "rule",
    "title": "Regra — InstructionsKind",
    "content": "\"Instruções de Check-In\" / \"Instruções de Checkout\" do imóvel (mockups aprovados, 03/12/2026), só leitura.\n\nHorário e instruções chegam pela conexão com o Airbnb: NUNCA se editam aqui nem no Dossiê (pedido explícito,\n03/12/2026: \"aquilo que for integração com Airbnb não é possível editar\"). Por isso os dois cards levam o selo\n\"Do Airbnb\" e o botão principal abre o anúncio (\"Editar no Airbnb\" / \"Cadastrar no Airbnb\").\n\n · Capa do imóvel (regra global de 02/12/2026) com o eyebrow da janela, o título e o proprietário;\n · Card do horário (ícone de relógio, \"Até às 10:00\" / \"A partir das 15:00\");\n · Card \"Antes de Sair\" / \"Ao Chegar\" com as tarefas numeradas (uma por linha do texto do anúncio).",
    "source_path": "src/components/stakeholders/PropertyInstructionsDialog.tsx",
    "audience": [],
    "content_hash": "bcab0d7aff1f81d307c53ffffacaacdc"
  },
  {
    "doc_key": "rule:INTERNAL_CODE_PREFIX",
    "kind": "rule",
    "title": "Regra — INTERNAL_CODE_PREFIX",
    "content": "Título PÚBLICO do imóvel para o conhecimento do hóspede (PURO, sem efeitos colaterais).\n\n`properties.name` às vezes começa com um código interno de gestão (\"AP014 - Flat ao lado da\nSanta Casa\"). O catálogo do Dossiê define o nome interno como \"a parte antes do hífen\". Aqui o\ncódigo é separado SÓ na representação pública; `properties.name` nunca é alterado e o valor bruto\ncontinua no banco para uso administrativo.\n\nPadrão verificado nos 44 imóveis de produção (02/11/2026): 32 nomes com código, todos no formato\n`<2+ LETRAS MAIÚSCULAS><DÍGITOS> - <título>` (AP005…AP017, CS001…CS011, CS020, KT001…KT003,\nLF001, SB001…SB003). Os 12 nomes sem código (\"Studio n° 101…\", \"Apê…\", \"Casa…\") não casam.\nRegras de segurança contra remoção acidental:\n - o código precisa ser letras MAIÚSCULAS seguidas de dígitos, no INÍCIO, e depois um traço\n (hífen, meia-risca ou travessão);\n - se o que sobra depois do traço for vazio, nada é removido.",
    "source_path": "src/lib/guest-ai/data/public-title.ts",
    "audience": [],
    "content_hash": "6ccc7a7622ffabfef27515e3911e6448"
  },
  {
    "doc_key": "rule:InternalLink",
    "kind": "rule",
    "title": "Regra — InternalLink",
    "content": "Link para uma tela do próprio sistema (pedido explícito, 07/09/2026).\n\nA IA aponta caminhos escrevendo `[Kanban](/admin/dashboard/kanban)`, e o\nleitor deve poder clicar no NOME — sem o endereço aparecer na resposta e sem\numa linha extra de \"abrir tela\" embaixo.\n\nNavega pelo router em vez de deixar o `<a>` recarregar a página: um recarregamento\ncompleto aqui derrubaria o painel aberto e faria a pessoa perder a conversa\nno exato momento em que ela seguiu a orientação recebida.",
    "source_path": "src/components/chat/ChatMarkdown.tsx",
    "audience": [],
    "content_hash": "ac7b00788b10556672931c7a9faaaf91"
  },
  {
    "doc_key": "rule:INVISIBLE",
    "kind": "rule",
    "title": "Regra — INVISIBLE",
    "content": "Invisíveis removidos (controles bidi, espaços de largura zero, preenchimentos Hangul, seletores de variação\nFE00–FE0D…). NÃO entram (07/11/2026, emojis reais quebravam a composição com `guard_failed`):\n - U+FE0E / U+FE0F (seletores de apresentação texto/emoji: ☀️, 🗓️, ❤️);\n - U+200D (ZWJ) quando liga partes de um emoji composto (👩‍🍳, famílias, 🏳️‍🌈) — fora de emoji, sai;\n - modificadores de tom de pele (U+1F3FB–1F3FF), indicadores regionais (bandeiras), tags de bandeira\n (U+E0020–E007F) e o keycap U+20E3, que nem são invisíveis aqui.",
    "source_path": "src/lib/guest-ai/secret-scrub.ts",
    "audience": [],
    "content_hash": "7f2819a66f4e3bb1537f793955b9d2ad"
  },
  {
    "doc_key": "rule:isAffirmativeStatement",
    "kind": "rule",
    "title": "Regra — isAffirmativeStatement",
    "content": "Resposta afirmativa com conteúdo a uma pergunta que não está nesta conversa (\"Sim! Estou reservado para meu\nmarido e 2 amigos…\", caso Karen 11/11/2026): abre com afirmação, não pergunta nem pede nada. Sem pergunta nossa\npendente, a IA não tem o que responder; o fato segue lido pelos bastidores (cartões), que não dependem da resposta.",
    "source_path": "src/lib/guest-ai/ack-silence.ts",
    "audience": [],
    "content_hash": "72e225a259fa5495e91b21f7cde6e963"
  },
  {
    "doc_key": "rule:isCheckoutDoneNotice",
    "kind": "rule",
    "title": "Regra — isCheckoutDoneNotice",
    "content": "Aviso de saída concluída, só ou com despedida (\"Check out feito\", \"check out feito, obrigado por tudo, deu tudo\ncerto\", \"já saímos do apartamento\"). Os bastidores continuam lendo o fato (baixa do card); só não há tréplica.",
    "source_path": "src/lib/guest-ai/ack-silence.ts",
    "audience": [],
    "content_hash": "1b843713f95edbf69cf635c336a1500c"
  },
  {
    "doc_key": "rule:isCheckoutTimeReply",
    "kind": "rule",
    "title": "Regra — isCheckoutTimeReply",
    "content": "Só informa/confirma o horário de saída (\"Vamos sair às 11h mesmo\", \"Saio às 10h\", \"Às 11h\"), com cumprimento e\ndespedida opcionais. Pergunta, pedido, ressalva ou horário DEPOIS do limite que nós informamos ⇒ não (saída\ndepois do horário é pedido de late check-out e vai ao modelo/decisão). Sem limite conhecido ⇒ não.",
    "source_path": "src/lib/guest-ai/ack-silence.ts",
    "audience": [],
    "content_hash": "2a360a309e489a6556303dbce7c8b08b"
  },
  {
    "doc_key": "rule:isCleaningLikeExtra",
    "kind": "rule",
    "title": "Regra — isCleaningLikeExtra",
    "content": "Serviço extra que, na prática, é uma LIMPEZA (Fase 24, 09/12/2026): situação própria cujo nome tem\n\"limpeza\" (ex.: \"Limpeza Personalizada\") ou título com \"limpeza\". Ele continua sendo um extra (cartões\n\"Serviços Extras\", situação própria selecionável, mapa financeiro) e, além disso, entra junto das limpezas\nquando o filtro de situação é \"Limpeza\". A situação do sistema \"cleaning\" nunca chega aqui (o servidor\njá a separa).",
    "source_path": "src/lib/service-situations.ts",
    "audience": [],
    "content_hash": "5c12b1ecc8d9d117042501bffab7edd3"
  },
  {
    "doc_key": "rule:isExpired",
    "kind": "rule",
    "title": "Regra — isExpired",
    "content": "O acesso vale até as 15h do dia de checkout no fuso do imóvel. Quando o fuso\nnão é conhecido, damos 12h de tolerância para não expulsar um hóspede que\nestá navegando de outro fuso.",
    "source_path": "src/components/GuideAccessGate.tsx",
    "audience": [],
    "content_hash": "c8e37b8e68b965b3d8099f003d2eca5c"
  },
  {
    "doc_key": "rule:isFarewell",
    "kind": "rule",
    "title": "Regra — isFarewell",
    "content": "Despedida/agradecimento puro, sem pergunta nem pedido (\"Muitíssimo obrigado pelo guia digital, até mais\",\n\"Agradeço pelas informações. Abraço\", \"obrigado por tudo\"). Na dúvida (sobra qualquer palavra) ⇒ não.",
    "source_path": "src/lib/guest-ai/ack-silence.ts",
    "audience": [],
    "content_hash": "0acd3f51401e68ac1d90971c8eeb9ba6"
  },
  {
    "doc_key": "rule:isFullMode",
    "kind": "rule",
    "title": "Regra — isFullMode",
    "content": "Bloqueio manual só existe no Modo Full (17/10/2026): no Modo Leve a conta\nbloqueia direto na plataforma de hospedagem, então nenhum botão/recurso\nde bloqueio aparece e o servidor recusa a ação.",
    "source_path": "src/lib/manual-blocks.functions.ts",
    "audience": [],
    "content_hash": "e41ddd99d7e8ab6acda4b892631af190"
  },
  {
    "doc_key": "rule:isInformationOnlyHandoff",
    "kind": "rule",
    "title": "Regra — isInformationOnlyHandoff",
    "content": "`true` quando o handoff declarado pelo modelo é só por dúvida de informação e deve ser descartado.\nMantém o handoff quando: urgência alta (risco), alguma intenção fora da lista acima (problema, pedido\noperacional, emergência, alteração formal), alteração formal declarada, compromisso assumido no texto (a\nresposta prometeu algo à pessoa; tirar o handoff deixaria a promessa sem dono) ou resposta vazia.",
    "source_path": "src/lib/guest-ai/orchestrator/handoff-scope.ts",
    "audience": [],
    "content_hash": "e3961929e266b30959aa4d6cdae6d11e"
  },
  {
    "doc_key": "rule:isLateRow",
    "kind": "rule",
    "title": "Regra — isLateRow",
    "content": "ATRASADO + DIA (mesma regra para TODAS as listas de chegada/saída).\nAtrasado = ainda não concluído com a data já passada: fica no topo, o mais\nantigo primeiro (quanto mais tempo esperando, mais em cima). Depois vem o\ndia, do mais próximo para o mais distante. Só então entra o horário.\nSem isto, uma lista que cobre vários dias misturava \"ontem\" e \"hoje\" só pela\nhora do relógio.",
    "source_path": "src/lib/arrival-order.ts",
    "audience": [],
    "content_hash": "3b513921145323bc5e21f0bb6cf88cb2"
  },
  {
    "doc_key": "rule:isoDateSaoPaulo",
    "kind": "rule",
    "title": "Regra — isoDateSaoPaulo",
    "content": "Data (YYYY-MM-DD) de um timestamp no fuso de São Paulo.\n\n`createdAt` vem em UTC. Cortar os 10 primeiros caracteres dava a data UTC —\ne uma pendência aberta às 22h daqui nasceria \"aberta há 1 dia\", porque em\nUTC já era o dia seguinte.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "11f231840136917937c3a2ea9d7f0b40"
  },
  {
    "doc_key": "rule:isPausedNow",
    "kind": "rule",
    "title": "Regra — isPausedNow",
    "content": "A IA está calada AGORA?\n\nNão existe pausa sem prazo (regra do produto, 15/10/2026): toda pausa dura o\nprazo de `PAUSE_MINUTES`. `paused_until` nulo ou inválido conta como pausa\njá vencida — a IA volta a atender.",
    "source_path": "src/lib/chat/pause.ts",
    "audience": [],
    "content_hash": "b73b36b1b77a574b8225211e7a1857ee"
  },
  {
    "doc_key": "rule:isSatisfiedCheckReply",
    "kind": "rule",
    "title": "Regra — isSatisfiedCheckReply",
    "content": "Resposta de SATISFAÇÃO à checagem (\"Encontramos sim. Um apartamento muito bonito.\", caso Jenifer 11/11/2026):\nafirma que está tudo bem, sem pergunta, pedido, horário, ressalva ou relato de problema. Na dúvida ⇒ não.",
    "source_path": "src/lib/guest-ai/ack-silence.ts",
    "audience": [],
    "content_hash": "cb00aab7e94a2a06b5dcda95a6a03a38"
  },
  {
    "doc_key": "rule:isStayMarkedNoShow",
    "kind": "rule",
    "title": "Regra — isStayMarkedNoShow",
    "content": "\"NÃO COMPARECEU\" TRAVA O GUIA (pedido explícito, 24/09/2026: \"se um card\nfoi dado como 'não compareceu', então mesmo que o hóspede tente entrar\ncolocando o código da reserva, ele não vai conseguir\").\n\nA marca vive em `guest_arrival_status` (kind `checkin`, status `no_show`),\ngravada por `markNoShow` com o `log_id` e/ou o `reservation_id` da estadia.\nOs dois lados nem sempre compartilham identificador, então a regra é a\nmesma do quadro (`checkinNoShowStays` em arrival-board.server.ts): a\nESTADIA — imóvel + data de entrada — é o que decide. Desfazer o \"não\ncompareceu\" no sistema volta o status para `pending` e libera o guia de\nnovo, sem nada a fazer aqui.",
    "source_path": "src/lib/guest-access.server.ts",
    "audience": [],
    "content_hash": "c70893245a27c46b2c5fd788c6389000"
  },
  {
    "doc_key": "rule:IssueCode",
    "kind": "rule",
    "title": "Regra — IssueCode",
    "content": "MEDIÇÃO DE QUALIDADE DA IA (14/11/2026). Módulo PURO: sem banco, rede ou modelo. Serve para (1) auditar respostas\njá enviadas (histórico) e (2) pontuar o replay de conversas reais. Detecta os vícios que o titular proibiu:\nfrase pronta de SAC, terceira pessoa sobre a equipe, \"registrando internamente\", promessa de prazo, tag crua,\ncredencial em texto, cumprimento repetido e excesso de exclamação. NÃO decide nada em produção.",
    "source_path": "src/lib/guest-ai/quality/reply-quality.ts",
    "audience": [],
    "content_hash": "f62aaa788ce861d803fa0398c768b4fa"
  },
  {
    "doc_key": "rule:issueCredentialGrant",
    "kind": "rule",
    "title": "Regra — issueCredentialGrant",
    "content": "Emite a concessão. Recusa (lança) se o resultado não for `allow`, se o turno\nnão for um `ValidatedTurn` emitido pelo módulo de dados, ou se a reserva não\nfor a vinculada ao turno.",
    "source_path": "src/lib/guest-ai/policy/grants.ts",
    "audience": [],
    "content_hash": "2aa059b3dc1ce9571436d8e7879e5649"
  },
  {
    "doc_key": "rule:isTimeWithin",
    "kind": "rule",
    "title": "Regra — isTimeWithin",
    "content": "`t` está dentro de [min, max], com 30 min de folga em cada ponta e\ntratamento de janela que vira a noite: quando `min` > `max` em minutos\ndesde a meia-noite, o intervalo válido é a UNIÃO das duas pontas do\nrelógio, não a interseção.",
    "source_path": "src/lib/time-window.ts",
    "audience": [],
    "content_hash": "b5408cb1f5a79494bb0d79004edbe13c"
  },
  {
    "doc_key": "rule:isTodayOrFutureDate",
    "kind": "rule",
    "title": "Regra — isTodayOrFutureDate",
    "content": "Data é hoje ou está no futuro (comparando por dia). Diferente de\n`isFutureDate` (que trata \"hoje\" como já chegado), esta é usada\nespecificamente para cancelamento agendado: o próprio dia marcado ainda\nprecisa contar como \"não passou\" — só deixa de ser true a partir do dia\nseguinte, quando o cancelamento passa a ser definitivo.",
    "source_path": "src/lib/stakeholder-status.ts",
    "audience": [],
    "content_hash": "3710e7eee0aea8a0539e618ee4f0bafd"
  },
  {
    "doc_key": "rule:isTransientError",
    "kind": "rule",
    "title": "Regra — isTransientError",
    "content": "Só oscilação de rede/banco (timeout, pooler reiniciando, 502/503/504) conta\ncomo \"não consegui verificar\". Erro de esquema, política ou tabela ausente\nNÃO: esses repetem para sempre e deixariam o painel travado — para eles vale\no comportamento de sempre (fecha por padrão, a decisão segue o modo do tenant).",
    "source_path": "src/lib/permissions/permission.resolve.server.ts",
    "audience": [],
    "content_hash": "ed24a518f580c445ef36abe8dd4631e7"
  },
  {
    "doc_key": "rule:justClearedRef",
    "kind": "rule",
    "title": "Regra — justClearedRef",
    "content": "Seleção pronta (2+ noites): QUALQUER clique/toque fora da barra e da janela desmarca tudo na hora\n (pedido explícito, 17/10/2026). O clique só desmarca — não começa outra seleção.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "163599766f43cd8ea827a9a9427df898"
  },
  {
    "doc_key": "rule:KANBAN_COLUMN_LINE",
    "kind": "rule",
    "title": "Regra — KANBAN_COLUMN_LINE",
    "content": "LINHA DE ACENTO DO TOPO DA COLUNA (pedido explícito, 15/10/2026, mockup\n\"Kanban B\" aprovado). A cor é a MESMA da barra lateral do card daquela etapa\n(`STAGE_BAR` em `card-colors.ts`): check-in azul, em estadia verde, checkout\nlaranja, limpeza âmbar; Concluídos/Não compareceu ficam neutros como os\ncards.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "eb9752446118a1aaf069bbd74306a5de"
  },
  {
    "doc_key": "rule:kanbanCheckinFrom",
    "kind": "rule",
    "title": "Regra — kanbanCheckinFrom",
    "content": "ATRASADOS NUNCA SOMEM DO KANBAN (bug corrigido, 24/09/2026).\n\nSem período escolhido (padrão \"Hoje\"), `kanbanPeriodStart` cai em hoje —\ne o filtro `r.date >= kanbanPeriodStart` abaixo descartava silenciosamente\ntodo check-in/checkout ATRASADO (data antes de hoje, ainda pendente) da\ncoluna do Kanban, mesmo ele continuando pendente de verdade. O mesmo\ncard aparecia normalmente no tooltip do KPI \"Check-ins Pendentes\" (que\nnão tem esse piso), então o sumiço era só do quadro — daí o pedido\n\"não há o card do check-in em atraso no Kanban\".\n\nA correção só remove o PISO de data quando NÃO há período explícito\nescolhido pela pessoa: sem filtro, atrasado pendente sempre aparece\n(mesmo racional de ArrivalGroup/\"ATRASADOS NO TOPO\", 18/09/2026). Quando\na pessoa escolhe um período customizado no botão \"Filtros\", o filtro\nrespeita a escolha dela ao pé da letra, como sempre fez.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "6c15e8f35fb6d3b3b9159134b7e579b5"
  },
  {
    "doc_key": "rule:keepKnownGuestId",
    "kind": "rule",
    "title": "Regra — keepKnownGuestId",
    "content": "Mantém o que já se sabe do hóspede quando a revisão nova chega mascarada: o identificador, os telefones e o\nregistro histórico da última leitura (nada disso é buscado de novo; só preservado).",
    "source_path": "src/lib/channex-guest-identity.server.ts",
    "audience": [],
    "content_hash": "5c41c120b0dc791df0353df32e8f4c3a"
  },
  {
    "doc_key": "rule:Key",
    "kind": "rule",
    "title": "Regra — Key",
    "content": "AJUSTE DO VALOR DE UMA LIMPEZA (pedido explícito, 29/09/2026).\n\nVale só para aquela limpeza (linha de saída em `guest_arrival_status`),\nnunca altera o preço cadastrado do imóvel.\n - Antes da conclusão: guarda em `cleaning_price_override_cents`; o avanço\n \"cleaning\" usa esse valor no snapshot.\n - Depois da conclusão: troca `cleaning_price_cents` direto (todos os totais\n já leem essa coluna) e guarda o valor anterior em\n `cleaning_price_original_cents`.\nGravado com a sessão da pessoa: a RLS da tabela é a mesma que permite\navançar o card na esteira.",
    "source_path": "src/lib/cleaning-price.functions.ts",
    "audience": [],
    "content_hash": "5b1edd8d6790e59debdb91bdc9b658fc"
  },
  {
    "doc_key": "rule:KEY_PREFIX",
    "kind": "rule",
    "title": "Regra — KEY_PREFIX",
    "content": "DESBLOQUEIO POR BIOMETRIA (Fase 48.3, 13/12/2026).\n\nUsa o autenticador do próprio aparelho (Face ID, Touch ID, Windows Hello, biometria do Android) via\nWebAuthn para destrancar a TELA BLOQUEADA POR INATIVIDADE sem recarregar a página.\n\nAlcance de segurança: a sessão continua válida no aparelho enquanto a tela está bloqueada (o bloqueio é\numa trava de tela, não um novo login). A biometria substitui só a digitação da senha nessa trava; por isso\na verificação é local (o navegador só devolve a asserção depois de o sensor confirmar a pessoa,\n`userVerification: \"required\"`). Ela NÃO serve para entrar na conta nem para operações no servidor.\n\nO vínculo fica no `localStorage` do aparelho (`ci-bio:<userId>` = id da credencial), nunca no servidor.\nToda função engole falhas do navegador (sem suporte, cancelamento, tempo esgotado) e responde `false`.",
    "source_path": "src/lib/biometrics.ts",
    "audience": [],
    "content_hash": "931c8dcd8bb803622834eb9a7c0708b3"
  },
  {
    "doc_key": "rule:KIND_ICON",
    "kind": "rule",
    "title": "Regra — KIND_ICON",
    "content": "O ÍCONE DO QUADRANTE — diz o TIPO do registro (foto, vídeo, áudio, nota,\narquivo).\n\nO quadrante NÃO mostra a mídia (pedido explícito, 10/09/2026). Chegou a\nmostrar: foto e vídeo viravam capa, áudio virava play, nota virava a letra\nT. Na tela real, com dezenas de miniaturas de origens diferentes, a tira\nvirou uma colcha de retalhos — e o vídeo ainda obrigava o navegador a\nbuscar o cabeçalho de cada arquivo só para pintar um quadro. O ícone é\ncalmo, é instantâneo e diz o que interessa na lista: que tipo de registro\né aquele. A MÍDIA abre no clique, no visualizador.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "628e93f14244f27e9f80545470662d8b"
  },
  {
    "doc_key": "rule:KIND_WEIGHT",
    "kind": "rule",
    "title": "Regra — KIND_WEIGHT",
    "content": "Um trecho escrito à mão vale mais que um extraído do código, e uma regra de\nnegócio vale mais que a descrição de uma tela: quem pergunta \"por quê\"\nquer o racional, não o rótulo do menu.",
    "source_path": "src/lib/assistant/system-knowledge.server.ts",
    "audience": [],
    "content_hash": "323ab523dae8275d4b429a8df47ce0b7"
  },
  {
    "doc_key": "rule:kindIconColorClass",
    "kind": "rule",
    "title": "Regra — kindIconColorClass",
    "content": "Cor do ícone de info, SEM fundo (pedido explícito, 24/09/2026: \"o icone\nao lado esquerdo dos titulos não pode ter o fundo, somente o ícone na\nrespectiva cor\"). Antes reaproveitava `kindPillClass` inteiro (fundo +\ncor) no botão \"i\" — o fundo saiu, a cor do ícone ficou.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "0db84279dccbc239ff803ecccb3c544f"
  },
  {
    "doc_key": "rule:lastQueuedAvailabilityByDate",
    "kind": "rule",
    "title": "Regra — lastQueuedAvailabilityByDate",
    "content": "Último valor de disponibilidade que a fila de fato levou (ou está levando) à Channex para cada data.\nVale a linha MAIS NOVA que cobre a data: `pending`/`sent` contam; `sending` só conta se for recente\n(senão o envio foi interrompido e a linha ficou órfã). Sem linha válida = sem evidência (`undefined`).\nExportada para teste.",
    "source_path": "src/lib/channex-ari.server.ts",
    "audience": [],
    "content_hash": "5ab973f38d9c00f3116a60bf8c5d4699"
  },
  {
    "doc_key": "rule:learnFromResolvedConversation",
    "kind": "rule",
    "title": "Regra — learnFromResolvedConversation",
    "content": "Chamado DEPOIS que a equipe marca a conversa como resolvida. Só considera \"incidente resolvido pela\nequipe\" quando a equipe de fato atuou (houve encaminhamento ou alguém assumiu). Imóvel lido da própria\nconversa no banco. Nunca lança.",
    "source_path": "src/lib/guest-ai-learning/extractor.server.ts",
    "audience": [],
    "content_hash": "0b9d01c18d84048bc69b0ffbfa7e2081"
  },
  {
    "doc_key": "rule:learnFromTeamMessage",
    "kind": "rule",
    "title": "Regra — learnFromTeamMessage",
    "content": "Após uma mensagem da equipe ao hóspede (não nota interna), em QUALQUER canal: painel (guia e Airbnb), anfitrião\nescrevendo direto no app do Airbnb (via Channex) e, quando o envio voltar, WhatsApp. Nunca lança.",
    "source_path": "src/lib/guest-ai-learning/silent.server.ts",
    "audience": [],
    "content_hash": "867f0eae304f65459a7c3e03d184713f"
  },
  {
    "doc_key": "rule:learningOrigins",
    "kind": "rule",
    "title": "Regra — learningOrigins",
    "content": "Origem de cada aprendizado em palavras (mockup APR-D01): \"Aprendido com a resposta de Arthur a Larissa\" quando a\nevidência é a fala da equipe; \"Aprendido com a instrução de Arthur na conversa com Larissa\" no Instruir a IA;\n\"Aprendido com a mensagem de Larissa\" quando é a fala do hóspede. Sem o dado, fica o tipo de origem.",
    "source_path": "src/lib/atendimento.functions.ts",
    "audience": [],
    "content_hash": "8881cae0113ee935943368ac9ef6b617"
  },
  {
    "doc_key": "rule:LearningScope",
    "kind": "rule",
    "title": "Regra — LearningScope",
    "content": "ESCOPO de um aprendizado (10/11/2026) — núcleo PURO. `property` (este imóvel), `city` (todos os imóveis da\nMESMA conta na mesma cidade) ou `account` (todos os imóveis da conta).\n\nIsolamento: réplica só para imóveis do MESMO dono do imóvel de origem, nunca de outra conta; imóvel\narquivado fica de fora. Cada réplica passa de novo pelas travas (`evaluateCandidate`) e é aprovada pela RPC de\nrevisão com a sessão de quem decidiu (que confere a permissão imóvel a imóvel).",
    "source_path": "src/lib/guest-ai-learning/qualify.ts",
    "audience": [],
    "content_hash": "0bec7a3338e307e13d6f289a8f164e29"
  },
  {
    "doc_key": "rule:learningThemeKey",
    "kind": "rule",
    "title": "Regra — learningThemeKey",
    "content": "TEMA de um fato: categoria + os DOIS primeiros termos de conteúdo (sem acento, minúsculas; termos com hífen\nficam inteiros: \"ar-condicionado\", \"wi-fi\"). Ex.: \"O Wi-Fi da varanda depende do repetidor\" e \"O Wi-Fi da\nvaranda agora usa o roteador novo\" ⇒ mesmo tema (equipamentos · wi-fi varanda). Regra simples e previsível;\ndois fatos distintos sobre o mesmo objeto e o mesmo cômodo contam como o mesmo tema.",
    "source_path": "src/lib/guest-ai/learning/learning.ts",
    "audience": [],
    "content_hash": "46625dba10094cf22cce20bfb88b8adf"
  },
  {
    "doc_key": "rule:leftDateRef",
    "kind": "rule",
    "title": "Regra — leftDateRef",
    "content": "Data (ISO) da coluna mais à esquerda no momento — o calendário é MANTIDO nela quando o\n intervalo muda (ex.: depois de salvar/liberar um bloqueio o servidor devolve outro `start`/`days`,\n o que antes recolocava a rolagem em \"hoje\" ou deslocava as datas; pedido explícito, 17/10/2026).",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "a491d39580f27e1fb2f5accdf87b4450"
  },
  {
    "doc_key": "rule:LEGACY_HOSTS",
    "kind": "rule",
    "title": "Regra — LEGACY_HOSTS",
    "content": "Domínios que já foram o endereço do sistema e agora só existem para levar\nao novo. Ficam listados explicitamente — e não por regra genérica — porque\num redirecionamento amplo demais derrubaria a prévia do Lovable e o\nambiente local.\n\nPode ser ampliado sem tocar no código pela variável `LEGACY_HOSTS`\n(separada por vírgula).",
    "source_path": "src/lib/site-url.ts",
    "audience": [],
    "content_hash": "918a81feb9329321a5faff68010176f5"
  },
  {
    "doc_key": "rule:LEGACY_PREFIX",
    "kind": "rule",
    "title": "Regra — LEGACY_PREFIX",
    "content": "Alguns eventos antigos da Linha do Tempo foram gravados no formato bruto\nde antes da reescrita de `diffPayload` (stakeholders.functions.ts):\n \"Cadastro atualizado — N informação(ões) alterada(s): Campo: \"A\" → \"B\"\"\nEsse texto já está gravado no banco — não temos acesso direto pra\nreescrever o histórico, e a mensagem é salva como texto puro no momento\nda edição (não guarda os valores estruturados de antes/depois). Por isso\na \"tradução\" pro formato objetivo acontece aqui, na hora de exibir,\nsem tocar no dado original: eventos novos já nascem no formato objetivo\n(gerado pelo servidor) e passam por aqui sem qualquer alteração; só os\nantigos, no formato bruto reconhecido, são reescritos na tela.",
    "source_path": "src/lib/stakeholder-event-message.ts",
    "audience": [],
    "content_hash": "955f61e0beb3bdaa91d837fce14a2c28"
  },
  {
    "doc_key": "rule:legacyHostRedirect",
    "kind": "rule",
    "title": "Regra — legacyHostRedirect",
    "content": "Se a requisição chegou por um endereço antigo, devolve a resposta de\nredirecionamento para o MESMO caminho no endereço novo. Senão, devolve null.\n\nDetalhes que fazem isto funcionar \"perfeitamente\", que foi o pedido:\n · preserva caminho, query e âncora — um QR code que aponta para\n /g/studio105#senhas-acesso chega exatamente ali;\n · 301 para GET/HEAD (permanente: o Google transfere o histórico da página\n para o endereço novo) e 308 para os demais métodos, que é o único que\n obriga o cliente a repetir POST/PUT com o corpo intacto;\n · roda ANTES de qualquer rota, no ponto de entrada do servidor — vale para\n página, API e arquivo estático, sem depender de nada do roteador.\n\nATENÇÃO — o que isto exige do DNS: redirecionar só é possível enquanto o\nendereço antigo ainda CHEGAR aqui. \"Desligar\" o domínio antigo no registrador\nmata o link na origem, e nenhum código no mundo redireciona o que não chega.\nO caminho certo é o contrário: manter o domínio antigo apontado para o\nprojeto e deixar que ele responda só isto — um empurrão para o novo.",
    "source_path": "src/lib/site-url.ts",
    "audience": [],
    "content_hash": "8177e0aee0541b4a2939a9293abb6f76"
  },
  {
    "doc_key": "rule:linkAirbnbConversationsForBooking",
    "kind": "rule",
    "title": "Regra — linkAirbnbConversationsForBooking",
    "content": "VÍNCULO NA CHEGADA DA RESERVA (10/11/2026, caso Karen): a mensagem do hóspede pode chegar ANTES da reserva\n(o \"Sim\" chegou 19 s antes do booking). Quando a reserva é gravada, as conversas do Airbnb do mesmo imóvel\nainda sem vínculo (últimos 7 dias, até 5) são conferidas na Channex: a que aponta para este booking é ligada\npelo CÓDIGO da reserva (regra de sempre). Nunca lança.",
    "source_path": "src/lib/channex-messages.server.ts",
    "audience": [],
    "content_hash": "9be697d43aa4d82f4eec02db3ea6cd17"
  },
  {
    "doc_key": "rule:listingAvailabilityRule",
    "kind": "rule",
    "title": "Regra — listingAvailabilityRule",
    "content": "Regra de datas do anúncio lida ao vivo do canal: antecedência mínima (`booking_lead_time`, em dias) e janela\nmáxima de reservas (`max_days_notice`, em dias). Usada pelo calendário de bloqueio para os anúncios GÊMEOS,\nque não têm linha própria em `property_listing_raw_data`. Qualquer valor ausente vem `null`.",
    "source_path": "src/lib/channex-full-connect.server.ts",
    "audience": [],
    "content_hash": "bde8d43461d366d5e7216259b7117e3b"
  },
  {
    "doc_key": "rule:listingDetailsNode",
    "kind": "rule",
    "title": "Regra — listingDetailsNode",
    "content": "ADAPTADOR DA AÇÃO `listing_details` DA CHANNEX (Fase 46, 12/12/2026): a Channex devolve o objeto completo do anúncio\nautenticado com o Airbnb (`data.listing`). Ele tem o MESMO formato da API do anfitrião (`wifi_network`, `check_in_option`,\n`check_out_tasks`, `house_manual`, `property_details`, `lat/lng/street/zipcode/city`), mais `images` e `rooms` embutidos;\nentão passa pelo MESMO `parseHostListing` (uma regra só para as duas fontes). Pura, sem rede.",
    "source_path": "src/lib/airbnb-host-api.ts",
    "audience": [],
    "content_hash": "34a9fc0fc7f919ee341e06d4f8239414"
  },
  {
    "doc_key": "rule:listingIdFromUrl",
    "kind": "rule",
    "title": "Regra — listingIdFromUrl",
    "content": "Foto de capa do anúncio do Airbnb: leitura nativa (fetch + meta `og:image`),\nsem Firecrawl e sem IA — custo zero. Só preenche a capa e a galeria vazias:\na galeria completa vem da API do anfitrião (`backfillHostListings`, 19/11/2026)\ne nunca é mais reduzida a 1 foto.",
    "source_path": "src/lib/airbnb-cover.server.ts",
    "audience": [],
    "content_hash": "5046357a3fc80f5efeef6f1a7607b856"
  },
  {
    "doc_key": "rule:listSyncDismissedProperties",
    "kind": "rule",
    "title": "Regra — listSyncDismissedProperties",
    "content": "Imóveis da conta que foram dispensados do aviso (\"Não sincronizar\"). A lista de Imóveis usa isto\npara mostrar a marca e o item \"Voltar a sincronizar\". Qualquer falha (ex.: coluna ainda não\ncriada) vira lista vazia — nunca derruba a tela.",
    "source_path": "src/lib/airbnb-account.functions.ts",
    "audience": [],
    "content_hash": "1e4a7830611fbbb304f1bb2aecbefc5b"
  },
  {
    "doc_key": "rule:listUnsyncedProperties",
    "kind": "rule",
    "title": "Regra — listUnsyncedProperties",
    "content": "\"Sincronizar imóvel existente\": quais imóveis estão sem integração e se existe anúncio\ndisponível para ligar. `blocking` só é true quando dá para sincronizar de verdade (há conta\ndo Airbnb conectada E anúncio livre) — assim o aviso obrigatório nunca prende quem não tem o que fazer.",
    "source_path": "src/lib/airbnb-account.functions.ts",
    "audience": [],
    "content_hash": "0ac5c71636eae85f8f5ab20bd75b798e"
  },
  {
    "doc_key": "rule:liveDateOverride",
    "kind": "rule",
    "title": "Regra — liveDateOverride",
    "content": "PREVISÃO DE DATA × DATA DA RESERVA.\n\n`guest_arrival_status.arrival_date_override` é a previsão de chegada/saída\nnum dia diferente do da reserva. Ela só faz sentido em relação à data da\nreserva em que foi dada: `arrival_date_base` guarda essa data.\n\nSe o calendário (Airbnb) muda a data da reserva depois — o hóspede\nprorrogou, por exemplo — a previsão antiga ficou velha: a reserva é a fonte\nda verdade e a previsão deixa de valer. Antes disto o card ficava preso no\ndia antigo e a saída automática confirmava a saída por engano.\n\nSem base (linhas antigas, quando não dava para saber) a previsão continua\nvalendo como sempre.",
    "source_path": "src/lib/arrival-date-base.ts",
    "audience": [],
    "content_hash": "5b5da7c3d8941186dcff2c60748af76e"
  },
  {
    "doc_key": "rule:LlmRole",
    "kind": "rule",
    "title": "Regra — LlmRole",
    "content": "Papéis aceitos. `tool` (07/11/2026) carrega o RESULTADO de uma ferramenta de consulta executada fora do\ngateway (`guest-ai/tools/`); o gateway só transporta: não executa nem escolhe ferramentas.",
    "source_path": "src/lib/guest-ai/llm/contracts.ts",
    "audience": [],
    "content_hash": "2cf7770fb40eb9c06687d08f494d06d5"
  },
  {
    "doc_key": "rule:loadActiveListingsTargets",
    "kind": "rule",
    "title": "Regra — loadActiveListingsTargets",
    "content": "Anúncios individuais (não gêmeos) importados por qualquer cliente, vindos de `property_listing_raw_data`.\nSó entram os ATIVOS (não pausados, imóvel não arquivado, com sala/tarifa na Channex) de contas em\nModo Full: no Leve a ConciergeIA só lê — enviar disponibilidade ali apagaria bloqueios feitos no Airbnb.",
    "source_path": "src/lib/channex-mapping.server.ts",
    "audience": [],
    "content_hash": "cbba110214d3be7828b0bea9cc959efa"
  },
  {
    "doc_key": "rule:loadDecisionRow",
    "kind": "rule",
    "title": "Regra — loadDecisionRow",
    "content": "Checagens comuns à decisão e ao desfazer — em PARALELO (pedido explícito,\n17/09/2026: \"as respostas de QUALQUER ação precisam ser INSTANTÂNEAS\").\nAntes eram três idas ao banco em fila.",
    "source_path": "src/lib/cleaning-approval.functions.ts",
    "audience": [],
    "content_hash": "7d57ea8d2287ba7172f45859e000a388"
  },
  {
    "doc_key": "rule:loadFormalLateCheckouts",
    "kind": "rule",
    "title": "Regra — loadFormalLateCheckouts",
    "content": "Lê de uma vez as autorizações formais de late checkout (R6) dos imóveis e devolve a busca por card;\n`null` = a leitura falhou (quem chama não deve agir às cegas). Usado pela baixa automática e pelo aviso\nde \"Check-Out Atrasado\", para os dois enxergarem o MESMO corte.",
    "source_path": "src/lib/auto-checkout.server.ts",
    "audience": [],
    "content_hash": "91a6bce5c04be3356ecf7335758a1628"
  },
  {
    "doc_key": "rule:loadRecentGuestText",
    "kind": "rule",
    "title": "Regra — loadRecentGuestText",
    "content": "Texto das mensagens recentes do hóspede (rajada dos últimos 10 min): decide se o procedimento completo de acesso\nacompanha os códigos (só quando ele pergunta como entrar ou relata dificuldade). Falha ⇒ \"\" (vão só os códigos).",
    "source_path": "src/lib/guest-ai/credential-delivery.server.ts",
    "audience": [],
    "content_hash": "a846cc250ce60721503826c878e14a0f"
  },
  {
    "doc_key": "rule:loadTurnoverFlags",
    "kind": "rule",
    "title": "Regra — loadTurnoverFlags",
    "content": "Viradas no mesmo dia da reserva da conversa (11/11/2026): outra reserva CONFIRMADA do mesmo imóvel chegando no\ndia da nossa saída, ou saindo no dia da nossa entrada. Anúncios gêmeos (`channex_twin_links`) não têm imóvel\npróprio no ConciergeIA: as reservas deles já entram no `property_id` do imóvel principal, então a consulta\npor imóvel cobre as duas listagens. Sem reserva ou falha de leitura ⇒ `null` (desconhecido).",
    "source_path": "src/lib/guest-ai-decision.server.ts",
    "audience": [],
    "content_hash": "238c9bce8ddacfc067073ecc2d9c74c5"
  },
  {
    "doc_key": "rule:LocationComplementInput",
    "kind": "rule",
    "title": "Regra — LocationComplementInput",
    "content": "LOCAL DENTRO DO PRÉDIO — o complemento do endereço (mockup \"Local dentro do\nprédio\", aprovado 01/10/2026).\n\nQuatro dados (apartamento, andar, vagas de garagem e elevador) que só\nexistem quando a chave \"Condomínio?\" do editor está LIGADA. Desligada, eles\nsomem de todo lugar (editor, tooltip de acesso, copiar endereço, mensagem de\nWhatsApp, guia do hóspede) — mas os valores ficam guardados no banco e\nvoltam se a chave for religada (decisão do cliente: \"sim, guardados\").\n\nMora num arquivo PURO (sem servidor, sem rede) para ser testado de verdade e\npara que toda tela escreva o complemento do MESMO jeito.",
    "source_path": "src/lib/property-location.ts",
    "audience": [],
    "content_hash": "ad8db179e903f3b83a386847c2f9ab80"
  },
  {
    "doc_key": "rule:LockedHint",
    "kind": "rule",
    "title": "Regra — LockedHint",
    "content": "Campo bloqueado para edição (regra do titular, 13/12/2026, sistema inteiro): NÃO há ícone de cadeado.\nO bloqueio é mostrado só pela cor do campo (texto e fundo discretos) e, ao clicar/tocar nele, aparece\num balãozinho com o motivo. Nada de véu nem janela: é só um aviso ancorado no próprio campo.",
    "source_path": "src/components/ds/LockedHint.tsx",
    "audience": [],
    "content_hash": "5a54de060063a5103e8c305d99e4ec1f"
  },
  {
    "doc_key": "rule:LONG_TURN",
    "kind": "rule",
    "title": "Regra — LONG_TURN",
    "content": "TURNO LONGO (17/11/2026, decisão do titular: \"não quero limitar raciocínio, aumente o tempo\"). O turno autônomo\nroda numa requisição própria disparada pelo banco (`dispatch_guest_ai_turn` → /api/public/ia/turno), que não morre\nem ~30 s como o processamento do webhook. Com isso: raciocínio sempre em `auto`, cada chamada ao modelo pode levar\naté 45 s, a geração inteira até 80 s, e uma nova tentativa (também `auto`) começa com pelo menos 20 s restantes.\nA contingência (equipe assume) só entra se nada for decidido em 95 s.",
    "source_path": "src/lib/guest-ai/turn/contracts.ts",
    "audience": [],
    "content_hash": "37a6fd4b8d583ca226e60c6fe098582b"
  },
  {
    "doc_key": "rule:lookupReservationByCode",
    "kind": "rule",
    "title": "Regra — lookupReservationByCode",
    "content": "Consulta a reserva pelo código (HM…) nas reservas oficiais do imóvel. Movida de\n`guide-access.functions.ts` sem mudança de regra, para ser usada também pelo\nguia (liberação das senhas) e pelo chat do hóspede.",
    "source_path": "src/lib/guest-access.server.ts",
    "audience": [],
    "content_hash": "5001979538445ecb40a0362be0ecdae4"
  },
  {
    "doc_key": "rule:MADRUGADA_END_MINUTES",
    "kind": "rule",
    "title": "Regra — MADRUGADA_END_MINUTES",
    "content": "Madrugada (diretriz 1): chegada entre 00:00 e 05:00 (exclusivo) no fuso do imóvel pertence à NOITE da\nreserva que está começando — nunca \"amanhã\". O card de chegada continua sendo o da data de entrada.",
    "source_path": "src/lib/guest-ai/ops/contracts.ts",
    "audience": [],
    "content_hash": "97eae7b0fa230a3b7503c0b5f4b1e71d"
  },
  {
    "doc_key": "rule:makeGuarded",
    "kind": "rule",
    "title": "Regra — makeGuarded",
    "content": "Aplica o guard e devolve o texto SANITIZADO (nunca o original em caso de falha). Exige que uma\nsegunda varredura do resultado dê `safe` sem mudar nada (idempotência verificada em execução).",
    "source_path": "src/lib/guest-ai/composer.ts",
    "audience": [],
    "content_hash": "aebfcda19c8074da035cc7a2496107f9"
  },
  {
    "doc_key": "rule:manualBlockAt",
    "kind": "rule",
    "title": "Regra — manualBlockAt",
    "content": "Bloqueio manual que cobre a noite: vem da lista de bloqueios OU, se ela ainda não carregou/está velha, da própria\n barra do calendário (`property_reservations` com source 'manual' e status 'blocked').",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "9af575b055070099b4a7347ba610664a"
  },
  {
    "doc_key": "rule:MARGIN_S",
    "kind": "rule",
    "title": "Regra — MARGIN_S",
    "content": "Anexa o token às server functions RENOVANDO ANTES quando falta pouco para\nvencer (o token dura 1 h). Sem isso, na virada da hora chamadas saíam com\ntoken vencido, o servidor recusava e o editor travava em \"só visualizar\"\nou a página caía em \"Algo deu errado\". Várias chamadas simultâneas\naguardam UMA única renovação.",
    "source_path": "src/lib/fresh-auth-middleware.ts",
    "audience": [],
    "content_hash": "1a980ab4da92ff83ce4931d42e1650da"
  },
  {
    "doc_key": "rule:markActivatedIfSubscribed",
    "kind": "rule",
    "title": "Regra — markActivatedIfSubscribed",
    "content": "Jornada do novo assinante (13/12/2026): importar não cobra; a cobrança conta só imóvel ATIVADO\n(`properties.activated_at`). Na conta que já tem assinatura (depois do passo a passo), importar ou vincular\num anúncio continua entrando na cobrança na hora, como antes: o imóvel já nasce ativado.",
    "source_path": "src/lib/airbnb-account.functions.ts",
    "audience": [],
    "content_hash": "fee189785d188e0c5037350222e85248"
  },
  {
    "doc_key": "rule:matchProperties",
    "kind": "rule",
    "title": "Regra — matchProperties",
    "content": "BUSCA APROXIMADA (25/09/2026 — \"Florata/Arthur\" não achava nada).\nQuebra o texto em palavras, ignora acento/ordem/palavras genéricas, tolera\n1 letra errada em palavras longas e procura em nome, proprietário,\nendereço e cidade. Sempre dentro de `ctx.propertyIds` — não amplia acesso.",
    "source_path": "src/lib/assistant/tools.server.ts",
    "audience": [],
    "content_hash": "faffb0a5064b62881eecf4496f88ffba"
  },
  {
    "doc_key": "rule:MAX_LADO",
    "kind": "rule",
    "title": "Regra — MAX_LADO",
    "content": "Compressão de FOTOS no próprio celular antes do envio (12/10/2026; ajustada\nem 08/12/2026 para rede móvel fraca). Fotos de 8-12 MB viram ~250-450 KB\ncom nitidez de sobra para comprovar avaria, mancha ou detalhe (lado maior\n1920px, JPEG/WebP 0,80). Antes eram 2560px / 0,85 / até 1,5 MB sem\ncompressão: 3-4 fotos de vistoria somavam ~5 MB e o envio estourava o prazo\nde silêncio no 4G/3G. Qualquer falha devolve o arquivo original — nunca\nimpede um envio. Vídeos e PNG não passam por aqui.",
    "source_path": "src/lib/image-compress.ts",
    "audience": [],
    "content_hash": "1f4bf129f776b56a7ce3f5f27faa95e8"
  },
  {
    "doc_key": "rule:mediaSummary",
    "kind": "rule",
    "title": "Regra — mediaSummary",
    "content": "Resumo honesto do que a situação tem: \"1 vídeo\", \"2 fotos · 1 vídeo\".\nA NOTA DE TEXTO NUNCA conta como mídia (bug 20/09/2026: uma situação com\n1 vídeo + o texto \"Limpeza\" aparecia como \"2 mídias\" e o menu oferecia\n\"Excluir foto 1 / Excluir foto 2\" — nem foto era).",
    "source_path": "src/components/dashboard/ReservationRecords.tsx",
    "audience": [],
    "content_hash": "83bc1983418c411310451061417a0c52"
  },
  {
    "doc_key": "rule:MEMORY",
    "kind": "rule",
    "title": "Regra — MEMORY",
    "content": "PRIMEIRO QUADRO DO VÍDEO, GUARDADO (04/10/2026).\n\nAntes, cada miniatura de vídeo era um `<video preload=\"metadata\">`: o\nnavegador baixava os metadados de novo a cada tela/atualização e o quadrado\nficava PRETO até o primeiro quadro chegar — a sensação de \"carregando o\ntempo todo\". Agora o primeiro quadro é capturado UMA vez, vira uma imagem\npequena guardada no aparelho e as próximas telas já abrem com ela, na hora.\nEnquanto a primeira captura não termina, aparece um quadrado neutro com o\nícone de play (nunca preto). Se a captura não for possível (arquivo sem\npermissão de leitura), cai no `<video>` de sempre.",
    "source_path": "src/components/dashboard/VideoFrame.tsx",
    "audience": [],
    "content_hash": "92e1b5189b815cd3859ebd066a73b186"
  },
  {
    "doc_key": "rule:mentionsNonPrimaryUnit",
    "kind": "rule",
    "title": "Regra — mentionsNonPrimaryUnit",
    "content": "Etapa 2.1A × 2.1B — o texto cita alguma unidade que NÃO é, comprovadamente, o imóvel do turno? Usada pela condição 4\nda reconciliação, EM ADIÇÃO à regra léxica original (nunca no lugar dela). Mais estrita que o validador: conta também\nnúcleo ambíguo + nome (\"Casa da Praia\") fora de moldura. Pura.",
    "source_path": "src/lib/guest-ai/validation/unit-mentions.ts",
    "audience": [],
    "content_hash": "bdc1797842ff84ee6f258b87c28a684f"
  },
  {
    "doc_key": "rule:mergeUnmaskedChannexPayload",
    "kind": "rule",
    "title": "Regra — mergeUnmaskedChannexPayload",
    "content": "Funde a revisão que chegou com o que já estava guardado, preservando o dado real de `notes`/`raw_message`.\nSem nada guardado, devolve a revisão como veio. Idempotente: fundir de novo não muda o resultado.",
    "source_path": "src/lib/channex-unmask.ts",
    "audience": [],
    "content_hash": "ed4943b530a98277b402447d1f725b1d"
  },
  {
    "doc_key": "rule:MESSAGE_BATCH_VERSION",
    "kind": "rule",
    "title": "Regra — MESSAGE_BATCH_VERSION",
    "content": "F2-B · B2.5 — CONTRATO DE AGRUPAMENTO de mensagens em rajada (`GuestMessageBatch`). Puro.\n\nO hóspede costuma mandar várias mensagens curtas seguidas (\"Oi\" / \"Tenho uma dúvida\" / \"O\nestacionamento é coberto?\" / \"E cabe uma caminhonete?\"). O conjunto consecutivo, ainda não\natendido, do MESMO interlocutor na MESMA conversa é UM turno lógico: uma análise, uma decisão e,\nno máximo, uma resposta.\n\nEste módulo só VALIDA e NORMALIZA um lote que um chamador já fechou. Não há coletor, fila, timer,\ndebounce, worker nem webhook (B3). O lote precisa chegar declarado como fechado (`closed: true`):\na janela de silêncio é responsabilidade da B3 (`DebounceConfig`, abaixo, é só contrato).\n\nRegras (fail-closed — qualquer violação recusa o lote inteiro, nunca \"aproveita\" parte dele):\n - nunca mistura conversa, imóvel, tenant, canal ou remetente;\n - mensagem da equipe/IA/sistema nunca entra como se fosse do hóspede;\n - mensagem já atendida/processada nunca entra de novo;\n - duplicata exata (mesmo id e mesmo conteúdo) é removida e registrada; mesmo id com conteúdo\n diferente recusa o lote;\n - ordem por instante confiável + id como desempate estável; cada mensagem mantém id, texto\n original e posição (a fronteira entre mensagens nunca se perde);\n - limites de quantidade e tamanho.\nLotes válidos são emitidos por registro (WeakSet): a cadeia recusa lote forjado ou copiado.",
    "source_path": "src/lib/guest-ai/batch/message-batch.ts",
    "audience": [],
    "content_hash": "97c71f47296fb61fc76cbc7dab11831b"
  },
  {
    "doc_key": "rule:MessageDestination",
    "kind": "rule",
    "title": "Regra — MessageDestination",
    "content": "AÇÕES DE MENSAGEM POR CANAL DE DESTINO (diretiva de 07/11/2026).\n\nAs opções do menu da mensagem no Atendimento (`ConversationView`) e as guardas do servidor\n(`editHandoffMessage` / `deleteHandoffMessage`) seguem as capacidades REAIS do canal de destino,\npara a interface nunca oferecer uma ação que não chega ao hóspede:\n - Airbnb: só \"Copiar\" (a plataforma não permite apagar nem editar depois do envio);\n - WhatsApp: \"Copiar\" e \"Apagar\" (sem \"Editar\");\n - Guia Digital: \"Copiar\", \"Editar\" e \"Apagar\";\n - Nota interna (nunca sai do painel): \"Copiar\", \"Editar\" e \"Apagar\", em qualquer canal;\n - Mensagem do hóspede: só \"Copiar\", em qualquer canal.\nQualquer atendente com permissão de responder pode editar/apagar mensagens da equipe ou da IA\n(não só quem enviou). Fonte única: cliente e servidor usam esta mesma função.",
    "source_path": "src/lib/chat/message-actions.ts",
    "audience": [],
    "content_hash": "54e04195d9f1cf34e9126a2237c06c6c"
  },
  {
    "doc_key": "rule:meteredFetch",
    "kind": "rule",
    "title": "Regra — meteredFetch",
    "content": "`fetch` medido. Devolve a resposta original (quem chama trata o status como sempre tratou). Com `deferSettle`, a\nresposta 2xx NÃO é liquidada aqui: chame `settle` quando terminar de ler o fluxo (ou ao falhar no meio).",
    "source_path": "src/lib/ai-cost/metered-fetch.server.ts",
    "audience": [],
    "content_hash": "299d80a9b5eab8cf813b5b36aa1495b3"
  },
  {
    "doc_key": "rule:METODOS",
    "kind": "rule",
    "title": "Regra — METODOS",
    "content": "Etapa 5 do passo a passo (board 9.0a, 9.0, 9.0b, 9.1 e 9.2): lista dos imóveis importados com o progresso de\ncada um (pulada quando há só um), acesso do hóspede, checklist de ativação e as informações do imóvel. A\nativação aqui é simples (a etapa 6 ainda será desenhada pelo titular): confirma e ativa; a cobrança começa nela.",
    "source_path": "src/components/onboarding/StepConfigurar.tsx",
    "audience": [],
    "content_hash": "da523b8c918c60a81ce1338b2401881d"
  },
  {
    "doc_key": "rule:MIN_BYTES",
    "kind": "rule",
    "title": "Regra — MIN_BYTES",
    "content": "Reduz o tamanho de vídeos no próprio celular ANTES do envio, mantendo\nqualidade de auditoria (até 1080p, ~5 Mbps H.264 + AAC). Vídeos de celular\ncostumam vir em 4K/20-50 Mbps — viram 4-8x menores sem perda visível.\n\nUsa a codificação de vídeo nativa do navegador (WebCodecs). Se o aparelho\nnão suportar, se der erro ou se o resultado não ficar menor, devolve o\nORIGINAL — nunca impede o envio.",
    "source_path": "src/lib/video-compress.ts",
    "audience": [],
    "content_hash": "7899983ce5a50d4ad4cc2877f8c1b3c0"
  },
  {
    "doc_key": "rule:MIN_REMAINING_MS",
    "kind": "rule",
    "title": "Regra — MIN_REMAINING_MS",
    "content": "URL ESTÁVEL POR ARQUIVO, NO NAVEGADOR (03/10/2026).\n\nA lista de Registros é relida a cada minuto, ao voltar para a aba e a cada\naviso ao vivo, e cada leitura traz URLs assinadas novas. Para o navegador,\nURL nova = imagem nova: o cache era ignorado e todo quadradinho piscava e\nbaixava de novo. Aqui lembramos a PRIMEIRA URL de cada arquivo e a\ndevolvemos nas leituras seguintes — mesma URL, cache do navegador, imagem na\nhora. A URL assinada vale 1h; reaproveitamos por 40 min, com folga.",
    "source_path": "src/lib/stable-media-url.ts",
    "audience": [],
    "content_hash": "f080b63cf96a1f064223cd18097c780d"
  },
  {
    "doc_key": "rule:MIN_TOKEN_LENGTH",
    "kind": "rule",
    "title": "Regra — MIN_TOKEN_LENGTH",
    "content": "Token OAuth do Airbnb lido das configurações do canal na Channex (26/11/2026).\n\nA Channex passou a devolver `tokens.access_token` MASCARADO (\"***\") em `GET /channels/:id`. Usar esse valor\nmandava `Bearer ***` ao Airbnb (HTTP 401) e o envio direto pela conta escolhida falhava sempre. Aqui o token\nsó vale se for um token de verdade: nulo, vazio, curto (< 10) ou mascarado ⇒ indisponível, sem nenhuma\nchamada ao Airbnb. Pura.",
    "source_path": "src/lib/airbnb-token.ts",
    "audience": [],
    "content_hash": "18cd9ef6b6187c399746972f41e9506e"
  },
  {
    "doc_key": "rule:minPublishedRate",
    "kind": "rule",
    "title": "Regra — minPublishedRate",
    "content": "Menor diária válida (pura): ignora a tarifa-semente, valores <= 0, não numéricos e fora da faixa de sanidade.\nSem nenhuma diária válida ⇒ `null`.",
    "source_path": "src/lib/channex-pricing-align.server.ts",
    "audience": [],
    "content_hash": "e1bcc9408f15217f2cebc71c75623f2c"
  },
  {
    "doc_key": "rule:missingPortugueseAccents",
    "kind": "rule",
    "title": "Regra — missingPortugueseAccents",
    "content": "Resposta em PORTUGUÊS sem nenhum acento (16/11/2026, caso Ricardo: \"voces\", \"instrucoes\"). Só em texto longo o\nbastante para que a ausência total de acento seja certamente um defeito; links e marcadores não contam.",
    "source_path": "src/lib/guest-ai/validation/commitment-text.ts",
    "audience": [],
    "content_hash": "a7707a451c9950ca8a691cbbfde7a970"
  },
  {
    "doc_key": "rule:MobileTimeline",
    "kind": "rule",
    "title": "Regra — MobileTimeline",
    "content": "A linha liga o centro do 01 ao centro do 04. Os cartões têm alturas\ndiferentes, então a distância é medida depois de montar (e ao redimensionar).",
    "source_path": "src/components/landing/sections.tsx",
    "audience": [],
    "content_hash": "53addeb3d83e742c75ac60e0b4641fad"
  },
  {
    "doc_key": "rule:monthBounds",
    "kind": "rule",
    "title": "Regra — monthBounds",
    "content": "Primeiro/último mês navegáveis. Sem `min`/`max` (calendário livre) usa uma janela\nem volta de hoje; o mês que está na tela entra sempre, para a lista nunca \"perder\"\na seleção atual.",
    "source_path": "src/lib/month-year-options.ts",
    "audience": [],
    "content_hash": "9b812f649210ddf56e9f3754eeb7db4b"
  },
  {
    "doc_key": "rule:monthIdx",
    "kind": "rule",
    "title": "Regra — monthIdx",
    "content": "Regras puras do SELETOR RÁPIDO DE MÊS E ANO dos calendários (29/10/2026, mockups\n\"Seletor de mês e ano nos calendários\").\n\nRegra do pedido: a lista só mostra opções com possibilidade de ação ou dados\nreais. Cada calendário informa o primeiro e o último mês navegáveis (`min`/`max`);\naqui sai o que aparece nas duas colunas:\n · ANO → só anos que têm pelo menos um mês navegável;\n · MÊS → só meses navegáveis DENTRO do ano escolhido (com 2026 escolhido e\n \"hoje\" em outubro, janeiro a setembro nem aparecem).\n\nUm mês é representado pelo índice `ano * 12 + mês (0–11)`.",
    "source_path": "src/lib/month-year-options.ts",
    "audience": [],
    "content_hash": "a5dad8c9138bc9cdca769a5ea8ab08b8"
  },
  {
    "doc_key": "rule:monthlyTotalCents",
    "kind": "rule",
    "title": "Regra — monthlyTotalCents",
    "content": "Valor mensal em centavos para `count` anúncios ativos. Zero anúncios = nada a cobrar.\nRegra única: max(anúncios, piso) × valor por anúncio (tabela oficial ou valor negociado).\nCom piso 3 e tabela oficial, é exatamente o preço vigente da Stripe (1–3 = R$ 477).",
    "source_path": "src/lib/billing/listing-billing.ts",
    "audience": [],
    "content_hash": "b97333822aca0dda79d5c47431b29988"
  },
  {
    "doc_key": "rule:MoreRecordsBody",
    "kind": "rule",
    "title": "Regra — MoreRecordsBody",
    "content": "JANELA \"MAIS REGISTROS DO IMÓVEL\" (mockups MaisReg-A lista e MaisReg-B galeria, ajustados em 27/11/2026;\npedido explícito, 01/12/2026: \"as duas, com um botão para mudar entre uma e outra na barra de filtros\").\nCapa com a foto desfocada, título e o nome do proprietário (sem rótulo e sem ícone); barra de busca com o\nbotão lista/galeria e UM filtro de categorias; registros agrupados por mês, pendentes no topo e concluídos\nesmaecidos (continuam clicáveis). No celular a data e o \"‹ Voltar\" ficam sobre a foto e a página inteira\nrola; no desktop é janela, com anticorte para baixo (a lista termina na última linha inteira).",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "afd8a16a1012a86677887a9b4aa399d8"
  },
  {
    "doc_key": "rule:MultiLinkPicker",
    "kind": "rule",
    "title": "Regra — MultiLinkPicker",
    "content": "Seleção MÚLTIPLA de vínculos (imóveis dentro do proprietário/prestador,\nprestadores dentro do imóvel). Antes cada vínculo exigia abrir o menu,\nclicar, esperar o salvamento e abrir de novo — agora marca-se tudo de uma\nvez e confirma numa ação só.\n\n`initialSelected` já vem marcado: o mesmo diálogo serve para adicionar e\nremover vínculos (o pai recebe a lista final e calcula a diferença).",
    "source_path": "src/components/stakeholders/MultiLinkPicker.tsx",
    "audience": [],
    "content_hash": "a727491096c8c6fce6c8786ad5675422"
  },
  {
    "doc_key": "rule:MultiSelectFilterField",
    "kind": "rule",
    "title": "Regra — MultiSelectFilterField",
    "content": "Campo de filtro com busca e múltipla seleção — pensado para viver dentro\nde um Popover de \"Filtros\" (como em Stakeholders) e ser reaproveitado nos\ndemais filtros do sistema, mantendo sempre a mesma dinâmica: rótulo do\ncampo, contagem de selecionados com atalho para limpar, busca e uma lista\ncom checkbox por opção.",
    "source_path": "src/components/ui/multi-select-filter.tsx",
    "audience": [],
    "content_hash": "3f23654d4e9d0b45a1f15fd12d93653e"
  },
  {
    "doc_key": "rule:namingFor",
    "kind": "rule",
    "title": "Regra — namingFor",
    "content": "Regra para todo imóvel: PriceLabs exibe \"[Propriedade] - [Quarto]\".\nPropriedade exclusiva do anúncio → propriedade = nome interno, quarto = título público.\nPropriedade compartilhada → quarto leva o nome composto (propriedade não é tocada).",
    "source_path": "src/lib/channex-entity-sync.server.ts",
    "audience": [],
    "content_hash": "c30db3ed532cb22f421312c7d54420a0"
  },
  {
    "doc_key": "rule:nearestBookableWindows",
    "kind": "rule",
    "title": "Regra — nearestBookableWindows",
    "content": "Janelas do MESMO tamanho do período pedido, reserváveis neste imóvel (noites livres + regras do anúncio), as mais\npróximas primeiro (empate: a mais cedo), sem repetir o próprio período. Pura. Fonte: calendário + regras do anúncio.",
    "source_path": "src/lib/guest-ai/calendar-occupancy.ts",
    "audience": [],
    "content_hash": "b5f0e56ab482bfe5c95c60b5a6da048c"
  },
  {
    "doc_key": "rule:NEW_INFO_AUD",
    "kind": "rule",
    "title": "Regra — NEW_INFO_AUD",
    "content": "CELULAR — \"Nova Info\" (mockup aprovado, 25/10/2026): nomes da audiência no seletor \"Quem Pode Ver\".\nPúblico = liberado já na pré-reserva; Reserva Ativa = só durante estadia confirmada. O que chega\nsozinho do Channex/scrap já vem com a audiência certa e NÃO tem seletor: só informação criada\nà mão escolhe aqui.",
    "source_path": "src/components/playbook/PlaybookPage.tsx",
    "audience": [],
    "content_hash": "c2fa3d50638d4f508c899d8ff01afac3"
  },
  {
    "doc_key": "rule:newInquiryOf",
    "kind": "rule",
    "title": "Regra — newInquiryOf",
    "content": "Nova consulta de quem já se hospedou (26/11/2026, caso Izabela): convidar a reservar as datas NOVAS é o esperado,\nnão convite a \"reservar o que já tem\" (a reserva antiga acabou ou foi cancelada).",
    "source_path": "src/lib/guest-ai/validation/semantic-validator.ts",
    "audience": [],
    "content_hash": "46706f5f290a0657c878fa9296d07803"
  },
  {
    "doc_key": "rule:nextCheckin",
    "kind": "rule",
    "title": "Regra — nextCheckin",
    "content": "JANELA DA LIMPEZA (pedido explícito, 09/09/2026) — só na Fila de Limpeza.\n\nNos outros cards, \"Permitido\" é a janela CONTRATUAL daquele lado\n(chegada ou saída). No card de limpeza essa frase não servia para nada:\nela dizia a janela de saída do hóspede que JÁ SAIU. O que a pessoa que vai\nlimpar precisa saber é outra coisa — de que horas até que horas o imóvel\nestá vazio:\n\n início = quando o hóspede sai → horário PREVISTO de saída se alguém\n informou um; senão o limite de checkout do imóvel;\n fim = quando o próximo entra → horário PREVISTO de chegada da próxima\n reserva se houver; senão o mínimo de check-in do imóvel.\n\nPrevisão informada sempre ganha do padrão: o padrão é o contrato, a\nprevisão é o que vai acontecer de verdade — e é sobre o que vai acontecer\nque se organiza uma limpeza.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "05648f5e16f9b4b754a224a426e7c93e"
  },
  {
    "doc_key": "rule:nextCheckinByProperty",
    "kind": "rule",
    "title": "Regra — nextCheckinByProperty",
    "content": "PRÓXIMA CHEGADA de cada imóvel — o outro lado da janela da limpeza.\n\nO card de limpeza é a linha de SAÍDA de uma estadia; quem entra depois é\nOUTRA reserva, que ele não conhece. Este mapa faz a ponte: para cada\nimóvel, a chegada mais próxima ainda pendente, com o horário PREVISTO\nquando alguém informou um.\n\nBase = `kanbanCiRowsAll` (chegadas com alcance \"all\", a mesma fonte que\nelege a próxima limpeza) e não a lista filtrada da tela — senão filtrar\npor \"Hoje\" apagaria a chegada de amanhã, que é justamente a que fecha a\njanela.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "1d7f05f7b8435e8d0a63d4041d66dacc"
  },
  {
    "doc_key": "rule:nextRecordName",
    "kind": "rule",
    "title": "Regra — nextRecordName",
    "content": "Próximo nome disponível para este imóvel. A contagem vem do banco, então\ndois envios simultâneos podem repetir o número — é rótulo, não chave, e\nrepetir é preferível a segurar o envio numa transação.\n\nConta SITUAÇÕES, não arquivos: as linhas principais são aquelas em que\n`id = group_id`, então uma situação com 4 fotos consome UM número. As três\nmídias extras herdam o nome da principal (ver `createRecordSituation`).",
    "source_path": "src/lib/reservation-records.functions.ts",
    "audience": [],
    "content_hash": "567222989a93b127cef6109bb24609dd"
  },
  {
    "doc_key": "rule:nextStep",
    "kind": "rule",
    "title": "Regra — nextStep",
    "content": "Depois de responder a pergunta `n`, abre a PRÓXIMA SEM RESPOSTA — quem\nreabriu uma resposta antiga só para corrigi-la não precisa repassar as\nseguintes. `keep` diz quais das respostas 3–5 continuam valendo.",
    "source_path": "src/components/dashboard/ManualCleaningButton.tsx",
    "audience": [],
    "content_hash": "e6ba5a6a9fee3da6c9354397c4d7d6f5"
  },
  {
    "doc_key": "rule:NO_SHOW_MESSAGE",
    "kind": "rule",
    "title": "Regra — NO_SHOW_MESSAGE",
    "content": "Texto mostrado ao hóspede quando a estadia foi marcada como \"Não\ncompareceu\" no sistema (pedido explícito, 24/09/2026: o guia fica\nTRAVADO). Neutro de propósito — não acusa o hóspede, só explica que o\nacesso não está disponível e aponta o caminho se for engano.",
    "source_path": "src/components/GuideAccessGate.tsx",
    "audience": [],
    "content_hash": "34edf7db5720d6903716a58d09010255"
  },
  {
    "doc_key": "rule:NOISE_HOST_KEY",
    "kind": "rule",
    "title": "Regra — NOISE_HOST_KEY",
    "content": "Ingestão universal (02/12/2026, titular: \"todo nó do payload vira fato\"): ids, datas de sistema, estado\noperacional e rastreio deixaram de ser descartados. Só fica fora o que é da classe das CREDENCIAIS\n(token, assinatura, hash): segredo de sistema nunca vai ao Dossiê.",
    "source_path": "src/lib/airbnb-host-api.ts",
    "audience": [],
    "content_hash": "8447458c8bc681fe5b3091134aee1fa3"
  },
  {
    "doc_key": "rule:NOME_ETAPA",
    "kind": "rule",
    "title": "Regra — NOME_ETAPA",
    "content": "Mantém viva a fila de avanços de etapa guardada no aparelho (check-in,\ncheck-out, liberado à limpeza, limpeza concluída, \"Limpeza não será\nrealizada\"): entrega ao abrir o painel, ao voltar a internet, ao voltar\npara a aba e a cada 15 s.",
    "source_path": "src/components/dashboard/StageOutboxRunner.tsx",
    "audience": [],
    "content_hash": "b1b662337d31aebdc6b8f4b5864a48e5"
  },
  {
    "doc_key": "rule:normalize",
    "kind": "rule",
    "title": "Regra — normalize",
    "content": "TRAVA DE URGÊNCIA / EMERGÊNCIA FALSA (Fase 47, 13/12/2026 — decisão expressa do titular, GOVERNANCE Pilar 1.8).\n\nFunção PURA e determinística (sem banco, rede ou relógio). Detecta, nas falas do hóspede da rajada atual, a\ncombinação clássica de engenharia social contra o acesso ao imóvel:\n (a) alguém se apresenta como (ou fala em nome de) autoridade ou serviço externo — bombeiro, polícia, Defesa\n Civil, SAMU, chaveiro, suporte técnico, técnico da fechadura/portaria/alarme, síndico/administração; E\n (b) exige código de acesso, senha, PIN, chave ou a abertura/liberação da porta, portão ou fechadura.\nSó (a) ou só (b) não dispara: o pedido comum de senha e o relato de emergência real seguem o fluxo autônomo.\n\nQuem decide o que fazer é o slot (`slot.server.ts`): detectado + D9 fora da janela (ou não comprovada) ⇒ a IA\nNÃO gera resposta, NÃO entrega credencial e encaminha à equipe com urgência máxima. Dentro da janela D9 o\nhóspede já tem direito às credenciais e o turno segue autônomo (a entrega continua presa à D9 no despacho).",
    "source_path": "src/lib/guest-ai/policy/authority-impersonation.ts",
    "audience": [],
    "content_hash": "efac0fb2c381d6875446b3d636e15a2e"
  },
  {
    "doc_key": "rule:normalizeForScan",
    "kind": "rule",
    "title": "Regra — normalizeForScan",
    "content": "Normalização LEVE do texto devolvido: NFC (canônica, não muda o significado) e remoção de\ninvisíveis. A forma de compatibilidade (NFKC: \"１２３４\" → \"1234\") é usada só na CÓPIA de varredura\n(`detectionView`), com mapeamento de posições: o texto devolvido mantém \"12º\", ligaduras etc.",
    "source_path": "src/lib/guest-ai/secret-scrub.ts",
    "audience": [],
    "content_hash": "a6d2c15c0a927b3aecb57c7ce1f2cac2"
  },
  {
    "doc_key": "rule:normalizeHistory",
    "kind": "rule",
    "title": "Regra — normalizeHistory",
    "content": "Normaliza as linhas do histórico até a mensagem atual (inclusive): a conversa do turno e, se informadas, as\nconversas IRMÃS da mesma reserva/imóvel (chat central do hóspede: WhatsApp + plataforma + guia). Qualquer linha\nfora desse conjunto invalida o resultado inteiro (nunca se mistura conversa de outro hóspede).",
    "source_path": "src/lib/guest-ai/history.ts",
    "audience": [],
    "content_hash": "eccd71bfc6a4f0aeade29e3642caea60"
  },
  {
    "doc_key": "rule:normalizeLivingRows",
    "kind": "rule",
    "title": "Regra — normalizeLivingRows",
    "content": "Normaliza as linhas lidas do banco (pura). Descarta o que não for do imóvel pedido, categoria/origem\nfora da lista fechada, frase vazia ou que hoje seria recusada como pontual ou com segredo (defesa em\nprofundidade: uma frase aprovada nunca leva segredo ao modelo).",
    "source_path": "src/lib/guest-ai/learning/learning.ts",
    "audience": [],
    "content_hash": "cba492c44e4b5ffbb8336137cc9a5ec0"
  },
  {
    "doc_key": "rule:noShowLabel",
    "kind": "rule",
    "title": "Regra — noShowLabel",
    "content": "\"Não Comparecerá\" x \"Não Compareceu\" (pedido explícito, 24/09/2026): antes\ndo horário de check-in LIBERADO da reserva ainda não dá para dizer que o\nhóspede não compareceu — ele só não vai vir. Depois desse horário, sim.\nUsa a data CONFIRMADA da reserva (`guestCheckin`), nunca a prevista, e o\nhorário mínimo de entrada do imóvel (15:00 quando não há um cadastrado).\nO efeito no sistema é o mesmo nos dois casos; só o texto muda.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "6b2bb83e09d91a2e6d7bcf4d4a147fb1"
  },
  {
    "doc_key": "rule:NoShowStay",
    "kind": "rule",
    "title": "Regra — NoShowStay",
    "content": "Regra do \"Não Compareceu\" que trava a liberação de um novo check-in (pedido de 15/09/2026: o no-show NÃO\nlibera o imóvel enquanto a reserva não for cancelada).\n\nCORREÇÃO (09/11/2026, Studio 104): o recorte era `saída >= hoje`. Um no-show de 07→09/11 tinha saída HOJE e\ntravava a chegada que começa também em 09/11 — duas estadias que NÃO se sobrepõem (a troca no mesmo dia é o\nnormal do negócio). Agora só trava quando a estadia do no-show invade o período do novo check-in:\na saída dela precisa ser DEPOIS da entrada do novo hóspede (saída no mesmo dia da entrada = imóvel livre).",
    "source_path": "src/lib/no-show-block.ts",
    "audience": [],
    "content_hash": "01702a462f0107c015b2a23700a15347"
  },
  {
    "doc_key": "rule:NOT_LIVE",
    "kind": "rule",
    "title": "Regra — NOT_LIVE",
    "content": "CONSULTAS DE \"CASCA\" FORA DA RECARGA POR EVENTO (02/11/2026, auditoria de\nlentidão): estas leem tabelas que NÃO estão na publicação ao vivo\n(`user_roles`, `subscriptions`, `profiles`, usuários do login), então um\nevento das tabelas acima nunca muda o resultado delas. Antes, cada evento\nrecarregava todas — `adminListCustomers` (lista TODOS os usuários do login)\nrodava ~7 mil vezes por dia. Elas continuam recarregando ao voltar para a\naba, ao reconectar e quando a própria tela pede.",
    "source_path": "src/components/LiveSync.tsx",
    "audience": [],
    "content_hash": "4dec0e2395a68358e80979c758d939bc"
  },
  {
    "doc_key": "rule:notifyAutoCheckoutBatch",
    "kind": "rule",
    "title": "Regra — notifyAutoCheckoutBatch",
    "content": "Baixa AUTOMÁTICA do horário oficial (cron): UM aviso em massa \"🧹 Aguardando Limpeza\" por pessoa, com a\ncontagem por cidade dos imóveis dela que acabaram de ser liberados — nunca um push por imóvel (pedido\nexplícito, 08/11/2026). Destinatários: todos os vinculados a esses imóveis; cada um recebe só a contagem\ndos imóveis a que tem acesso. Um envio por grupo de pessoas com o mesmo conjunto de imóveis.",
    "source_path": "src/lib/ops-push.server.ts",
    "audience": [],
    "content_hash": "c5a737bcb69eef5aac7665dd15cf938c"
  },
  {
    "doc_key": "rule:notifyCleaningDone",
    "kind": "rule",
    "title": "Regra — notifyCleaningDone",
    "content": "Limpeza finalizada → avisa TODOS os vinculados ao imóvel (pedido explícito,\n07/11/2026), menos quem acabou de concluir — como no check-in/check-out\nconfirmado, ninguém recebe o aviso da própria ação.",
    "source_path": "src/lib/ops-push.server.ts",
    "audience": [],
    "content_hash": "9a1f3f7ff3752b55691161b5629a5019"
  },
  {
    "doc_key": "rule:notifyGuestCheckinReleased",
    "kind": "rule",
    "title": "Regra — notifyGuestCheckinReleased",
    "content": "PUSH AO HÓSPEDE: IMÓVEL LIBERADO PARA CHECK-IN (26/09/2026).\nDisparado quando a limpeza é finalizada. Vai para as conversas do guia\ncujo hóspede tem entrada HOJE no imóvel (nome do formulário do guia).\nUma vez por estadia (dedupe em `ops_push_log`).",
    "source_path": "src/lib/ops-push.server.ts",
    "audience": [],
    "content_hash": "1589528d6dfd9b5571ac0409e6dc7cf5"
  },
  {
    "doc_key": "rule:notifyManualCleaningAssigned",
    "kind": "rule",
    "title": "Regra — notifyManualCleaningAssigned",
    "content": "LIMPEZA CRIADA MANUALMENTE → avisa o prestador escolhido (pedido explícito,\n02/10/2026: \"tem que ir para os envolvidos (via push)\").\n\nPor que NÃO reaproveita `notifyCleaningReady`: aquele aviso vai para todos\nos prestadores de limpeza vinculados ao imóvel. Na limpeza manual a pessoa\nescolhe UM prestador — que pode nem ser o do imóvel —, então o aviso vai só\npara ele. Prestador sem login no sistema (ou sem notificação ativa no\naparelho) não recebe nada; quem chama fica sabendo por `sent`.\n\nCom data futura o aviso sai na hora da criação dizendo o dia: não existe\nrotina que avise de novo quando o dia chegar.",
    "source_path": "src/lib/ops-push.server.ts",
    "audience": [],
    "content_hash": "60f605f9bdfab7e7dcb363012a3dfc8b"
  },
  {
    "doc_key": "rule:notifyStaffArrivalStep",
    "kind": "rule",
    "title": "Regra — notifyStaffArrivalStep",
    "content": "Check-in / check-out CONFIRMADO POR UM USUÁRIO → avisa os demais (05/10/2026).\nO autor não recebe o próprio aviso. O do hóspede continua em\n`notifyGuestSelfStep`; aqui é o lado da equipe.",
    "source_path": "src/lib/ops-push.server.ts",
    "audience": [],
    "content_hash": "2c0ded8a03376e0dbf70769602085464"
  },
  {
    "doc_key": "rule:observeSchema",
    "kind": "rule",
    "title": "Regra — observeSchema",
    "content": "Confronta um payload com o registro. `alerts: false` (backfill/semeadura) só aprende, nunca gera desvio.\nAusência só conta quando o PAI existe e está preenchido (lista vazia de serviços não acusa os filhos).",
    "source_path": "src/lib/channex-schema-sentinel.ts",
    "audience": [],
    "content_hash": "9999dc405c3779b9a901222cd3efa003"
  },
  {
    "doc_key": "rule:occDays",
    "kind": "rule",
    "title": "Regra — occDays",
    "content": "QUANTOS DIAS BUSCAR (pedido explícito, 18/09/2026: \"se couberem mais dias\ndentro da visão respeitando a regra anti corte, é para colocar\") — depois\nsubstituído pelo calendário COMPLETO (15–16/10/2026): sem período o\nservidor devolve da primeira à última reserva e o quadro rola na\nhorizontal; as colunas ficam sempre no tamanho certo (anti-corte).\n\nCom filtro de período, quem manda é o período escolhido.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "3c5d3e2d01d03d5dd214bac7046ae86a"
  },
  {
    "doc_key": "rule:occupiedOnDay",
    "kind": "rule",
    "title": "Regra — occupiedOnDay",
    "content": "IMÓVEIS LIVRES DO DIA ABERTO (pedido explícito, 08/09/2026):\n\"ao abrir o dia, esse indicador já precisa mostrar QUANTOS imóveis não\ntêm reserva com entrada (ou estadia) naquele dia\".\n\nA conta é do DIA, e só do dia: um imóvel está ocupado quando alguma\nestadia ENTRA nele naquele dia ou ATRAVESSA aquele dia. O dia da saída\nnão conta como ocupado — o imóvel fica disponível para receber alguém.\nSe de fato entra alguém nesse mesmo dia (giro), a própria estadia nova\njá marca o imóvel como ocupado pela primeira condição.\n\nO que saiu daqui, e por quê: havia um relógio de parede fixo em 11h\n(America/Sao_Paulo) que segurava o imóvel como \"ocupado\" até aquela\nhora no dia do checkout. Isso amarrava um indicador de DIA ao HORÁRIO\ndos checkouts pendentes — abrir um dia e ver o número mudar sozinho às\n11h, ou ver um imóvel como ocupado depois de o hóspede já ter saído às\n9h. Um número por dia não pode depender de que horas são.",
    "source_path": "src/lib/dashboard.functions.ts",
    "audience": [],
    "content_hash": "e668d0cb202c0a9275b5fcfee24d5f43"
  },
  {
    "doc_key": "rule:OfflineBanner",
    "kind": "rule",
    "title": "Regra — OfflineBanner",
    "content": "Faixa exibida quando o dispositivo perde a conexão.\nA tela continua mostrando as últimas informações carregadas (cache local).\n\nA HORA FOI ACRESCENTADA EM 11/09/2026, e é a parte que importa. Dizer\n\"exibindo as últimas informações salvas\" é verdade, mas não responde a\núnica pergunta que muda uma decisão: de QUANDO. Uma faxineira lendo a fila\nde limpeza de duas horas atrás, achando que é a de agora, limpa o imóvel\nerrado — e o cache, que existe para ajudar, teria causado o erro.\n\nForma, posição, cor e tamanho continuam exatamente os de antes: o cliente\npediu para não mexer no que já estava implementado.",
    "source_path": "src/components/OfflineBanner.tsx",
    "audience": [],
    "content_hash": "c98a3849a99b73e887abf2f8149a5d96"
  },
  {
    "doc_key": "rule:OK",
    "kind": "rule",
    "title": "Regra — OK",
    "content": "Conta isenta (mockups aprovados, 10/11/2026): a antiga caixa \"Isento de pagamento\" virou uma faixa\nde destaque no topo, e o resto da tela segue normal. Todo cliente precisa de um cartão válido,\nconferido todo dia 20 (cinco dias antes do vencimento do dia 25).",
    "source_path": "src/components/admin-pages/AssinaturaIsencao.tsx",
    "audience": [],
    "content_hash": "53ec5d70160f57fd50adc4754015d7c8"
  },
  {
    "doc_key": "rule:onGuestAudio",
    "kind": "rule",
    "title": "Regra — onGuestAudio",
    "content": "Áudio do hóspede (07/09/2026).\n\nFalando com a IA, o áudio é transcrito e o TEXTO é enviado como uma\nmensagem qualquer — a IA responde com o contexto de sempre, sem saber que\nveio de voz. Antes disso o microfone só existia no atendimento humano, e\nmesmo lá o áudio virava um anexo que a IA nunca ouvia: quem falava com ela\nmandava uma mensagem vazia.\n\nNo atendimento humano o comportamento antigo continua: quem está do outro\nlado é uma pessoa, e ouvir a voz do hóspede — o tom, a pressa — diz coisas\nque a transcrição perde.",
    "source_path": "src/components/GuideAiChat.tsx",
    "audience": [],
    "content_hash": "2395946079ad4fe4ac673dfb72ddccda"
  },
  {
    "doc_key": "rule:onRecorded",
    "kind": "rule",
    "title": "Regra — onRecorded",
    "content": "Áudio vira texto e segue como qualquer pergunta digitada — inclusive o\ncartão de confirmação, quando é um pedido de ação. Falar é outra forma de\nescrever, não um segundo caminho com regras próprias.",
    "source_path": "src/components/assistant/AssistantPanel.tsx",
    "audience": [],
    "content_hash": "4d19f38c974bfc49a8cba94305612c3b"
  },
  {
    "doc_key": "rule:openFactConfirmation",
    "kind": "rule",
    "title": "Regra — openFactConfirmation",
    "content": "CONFIRMAÇÃO DE FATO COM BOTÕES (03/12/2026): a IA não resolve uma dúvida física do imóvel (voltagem de um ponto,\nmedida da garagem, se a piscina é só da unidade) nem pelo contexto nem por inferência segura. Abre UMA decisão\n`fact_confirmation` com as respostas possíveis como botões; o clique volta ao hóspede pela resposta única e vira\naprendizado do imóvel. Pergunta e respostas passam pela varredura de segredos (nada de código vai à tela). Nunca lança.",
    "source_path": "src/lib/guest-ai-decision.server.ts",
    "audience": [],
    "content_hash": "f8f17dd84895ccf750393bf27971f078"
  },
  {
    "doc_key": "rule:OPS_ACTIONS",
    "kind": "rule",
    "title": "Regra — OPS_ACTIONS",
    "content": "`late_checkout` (G2c, diretriz de 06/11/2026, item 3): concessão EXPRESSA de horário de saída estendido\nfeita por atendente humano da equipe no chat ⇒ registrada no card de saída com autoria do atendente\n(`internal_set_late_checkout`). Pedido do hóspede nunca é autorização.\n\n`early_departure` (diretriz 3): o hóspede confirma, com fato consumado, que JÁ saiu antes da data final da\nreserva ⇒ o card de checkout é concluído e puxado para HOJE (data local do imóvel).",
    "source_path": "src/lib/guest-ai/ops/contracts.ts",
    "audience": [],
    "content_hash": "4e4f80d51871151eb469b17eceaa9cc7"
  },
  {
    "doc_key": "rule:OPS_MODES",
    "kind": "rule",
    "title": "Regra — OPS_MODES",
    "content": "GATE G2 · AÇÕES OPERACIONAIS DA IA — contratos (puro).\n\nDiretrizes do titular (06/11/2026): conclusão de check-in, conclusão de check-out e previsão de horário\ninformada pelo hóspede, nos cards de `guest_arrival_status`. Decisões D-G2-1 a D-G2-5.\n\nModos (`GUEST_AI_OPS_MODE`):\n - `live` (ou `on`) — G2c, decisão do titular (06/11/2026, sem período de observação): a ação é EXECUTADA\n no card com as rotinas oficiais do painel e auditada (`claimed` → `applied`, com fotos antes e depois);\n - `shadow` — só registra em auditoria o que a IA faria, sem escrever em card;\n - AUSENTE — `live` (08/11/2026: a falta do segredo não desliga mais os bastidores em silêncio);\n - qualquer outro valor explícito (ex.: `off`) — desligado.\nA resposta ao hóspede continua sendo só sugestão da IA (`slot.server.ts` devolve `null`).",
    "source_path": "src/lib/guest-ai/ops/contracts.ts",
    "audience": [],
    "content_hash": "6b3dcc9c46f103e356b73b5bba58dcfe"
  },
  {
    "doc_key": "rule:OPS_READER_ABSTAIN_CODES",
    "kind": "rule",
    "title": "Regra — OPS_READER_ABSTAIN_CODES",
    "content": "Códigos que o PRÓPRIO leitor devolve quando decide não declarar marco (`milestoneAbstain`). Fechados: nunca\ntexto livre. Cada um vira o código `reader_abstain_<x>` na auditoria.",
    "source_path": "src/lib/guest-ai/ops/contracts.ts",
    "audience": [],
    "content_hash": "94d31cc64b37acb6779837f723f04b42"
  },
  {
    "doc_key": "rule:OPS_RPC_FUNCTIONS",
    "kind": "rule",
    "title": "Regra — OPS_RPC_FUNCTIONS",
    "content": "GATE G2 · AUDITORIA das ações operacionais: as ÚNICAS RPCs são as de registro em `guest_ai_ops_actions`\n(EXECUTE só service_role). A escrita nos cards NÃO passa por este módulo: é feita fora dele\n(`src/lib/guest-ai-ops-apply.server.ts`) com as rotinas oficiais do painel.",
    "source_path": "src/lib/guest-ai/data/client.server.ts",
    "audience": [],
    "content_hash": "82b21e214fe0d7dccc5f4840f024cd90"
  },
  {
    "doc_key": "rule:optionalItems",
    "kind": "rule",
    "title": "Regra — optionalItems",
    "content": "Seções OPCIONAIS (eventos): um item cujo texto o guard não consegue sanear com segurança é\nOMITIDO, nunca derruba a composição (07/11/2026: a IA não pode emudecer por causa de um card de\nrestaurante ou de uma notícia). Nada do texto recusado entra; a falha técnica do próprio guard continua\nrecusando (é sinal de guard quebrado, não de conteúdo).",
    "source_path": "src/lib/guest-ai/composer.ts",
    "audience": [],
    "content_hash": "55f0042560364868eeef5bc38fff0c1f"
  },
  {
    "doc_key": "rule:otaGuestAccountId",
    "kind": "rule",
    "title": "Regra — otaGuestAccountId",
    "content": "Conta do hóspede na OTA a partir da reserva da Channex (Porta 1 da memória do hóspede, 06/11/2026).\n\nA Channex não traz um id do hóspede em `customer`; o Airbnb traz, no payload bruto da reserva\n(`attributes.raw_message`, texto JSON), `reservation.guest_id`: o id da CONTA do hóspede no Airbnb,\nque se repete entre reservas — ao contrário de `booking_id`, `ota_reservation_code`, `thread_id` e do\ne-mail de repasse, que mudam a cada reserva. Formato devolvido: `airbnb:<id>`.\n\nSó o id é extraído: nada mais do payload bruto (valores, código de porta sugerido, documentos) é lido\npara fora daqui. Qualquer dúvida ⇒ `null` (sem âncora, sem vínculo).",
    "source_path": "src/lib/channex-guest-identity.ts",
    "audience": [],
    "content_hash": "4cb0e657cfa38884cb75630eb32ad4a2"
  },
  {
    "doc_key": "rule:OTHER_UNIT_TEXT",
    "kind": "rule",
    "title": "Regra — OTHER_UNIT_TEXT",
    "content": "Condição 4 — menção a OUTRA acomodação no texto (unidade, imóvel, apartamento, opção alternativa, link de anúncio).\nSó serve para RECUSAR a reconciliação: não é censura de estilo, é a prova de que o rótulo não era um deslize.",
    "source_path": "src/lib/guest-ai/validation/reconcile.ts",
    "audience": [],
    "content_hash": "da65d97381b68907fe058cab0da2737f"
  },
  {
    "doc_key": "rule:OutputScanner",
    "kind": "rule",
    "title": "Regra — OutputScanner",
    "content": "Contrato mínimo do guard usado na SAÍDA (estruturalmente igual ao `FreeTextGuard` do composer;\ndeclarado aqui para a camada de validação não importar o compositor — isolamento B2.1/B2.2).",
    "source_path": "src/lib/guest-ai/validation/semantic-validator.ts",
    "audience": [],
    "content_hash": "7780aa7c2a8642398d5339872a20cda0"
  },
  {
    "doc_key": "rule:OVERLAY_COLLISION_PADDING",
    "kind": "rule",
    "title": "Regra — OVERLAY_COLLISION_PADDING",
    "content": "REGRA GLOBAL DE ABERTURA DE TOOLTIPS, POPOVERS E MENUS.\n\nPedido explícito (08/09/2026): \"nenhum tooltip/quadrante pode ser aberto para\no lado que estiver mais propício a ficar escondido — se houver qualquer\nchance, então a abertura tem que ser para o lado oposto\".\n\nO Radix já vira o painel para o lado oposto sozinho quando não cabe. O que\nele não sabe é que a tela NÃO termina onde o viewport termina: o app tem uma\nbarra de navegação fixa embaixo e um cabeçalho fixo em cima, e os dois ficam\nPOR CIMA de qualquer painel. Para o Radix havia espaço; para os olhos, o\ncalendário abria por baixo da barra e ficava cortado (caso real: o seletor de\ndata prevista, aberto num card do fim da lista).\n\nA correção é contar essas faixas como se fossem borda da tela. Com elas na\nconta, \"não cabe embaixo\" passa a ser verdade antes de o painel encostar na\nbarra — e o Radix abre para cima, que é exatamente a regra pedida.\n\nOs valores são folgados de propósito. Errar para o lado de virar cedo demais\ncusta um painel abrindo para cima sem precisar; errar para o outro lado custa\num painel ilegível.",
    "source_path": "src/components/ui/overlay-collision.ts",
    "audience": [],
    "content_hash": "4fb6d297dbb127283bd87636f544fec2"
  },
  {
    "doc_key": "rule:overlayFromSource",
    "kind": "rule",
    "title": "Regra — overlayFromSource",
    "content": "Leva `notes`/`raw_message` de outra fonte real da mesma reserva (o pedido de reserva `webhook:reservation_request`,\ncujo `payload.bms` vem sem máscara) para o envelope da revisão (`attributes` ou topo), no formato da revisão.",
    "source_path": "src/lib/channex-unmask.ts",
    "audience": [],
    "content_hash": "86005508b13ed63b96a84be91035d397"
  },
  {
    "doc_key": "rule:OverlayHeader",
    "kind": "rule",
    "title": "Regra — OverlayHeader",
    "content": "CABEÇALHO PADRÃO DE JANELAS (26/09/2026): selo de ícone, título, subtítulo\ne chips de contexto (imóvel, proprietário, situação...). Textos quebram\nlinha em vez de cortar; chips rolam para baixo (flex-wrap), nunca além da\nmargem direita.",
    "source_path": "src/components/ds/OverlayHeader.tsx",
    "audience": [],
    "content_hash": "71160f5e214603d1039161590632fbbe"
  },
  {
    "doc_key": "rule:own",
    "kind": "rule",
    "title": "Regra — own",
    "content": "A linha DAQUELE lado, quando ela existe. Quando NÃO existe (a coluna\nde Checkouts pode estar vazia, por exemplo), caímos na linha do card\nsó para as informações da RESERVA e do IMÓVEL — datas confirmadas,\nhorários padrão, identificadores. Nunca para a previsão.\n\nBug real, corrigido em 08/09/2026: sem essa distinção, abrir o\neditor num card de chegada mostrava a data e a hora da CHEGADA também\nno bloco \"Saída\", porque o fallback era a própria linha de chegada e\nela carrega o override dela. Ficava parecendo que uma previsão tinha\nsido copiada para a outra — e bastaria confirmar para que virasse\nverdade no banco.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "41de04fe58496c5c97ddd80d912e025f"
  },
  {
    "doc_key": "rule:PagamentoRecusadoGate",
    "kind": "rule",
    "title": "Regra — PagamentoRecusadoGate",
    "content": "Pagamento recusado (regra de 10/11/2026): verificação de cartão com problema só gera aviso, mas\nquando o pagamento da assinatura FALHA ou é RECUSADO o painel é bloqueado por uma janela no meio\nda tela até o cartão ser atualizado. Sem \"X\", sem Esc, sem clique fora. Só o titular vê (é quem\npode trocar o cartão); admin SaaS que visita uma conta não é bloqueado.",
    "source_path": "src/components/admin/PagamentoRecusadoGate.tsx",
    "audience": [],
    "content_hash": "7e18c45788be370f443409359a551b27"
  },
  {
    "doc_key": "rule:PageDateRow",
    "kind": "rule",
    "title": "Regra — PageDateRow",
    "content": "LINHA DA DATA COM \"VOLTAR\" À DIREITA (regra global, 22/10/2026 — mesma do celular e do\ncomputador): a data dourada igual à das páginas e, na mesma linha, no canto direito, o\n\"Voltar\" da página/subpágina. Quem usa passa o próprio `<Link>`/botão em `back`.",
    "source_path": "src/components/ds/PageDateRow.tsx",
    "audience": [],
    "content_hash": "31f820430420a0ee77163cfa092bd5d6"
  },
  {
    "doc_key": "rule:PageHeader",
    "kind": "rule",
    "title": "Regra — PageHeader",
    "content": "Cabeçalho padrão de página do Sistema de Design.\n- Page Title: Sora 700 22px\n- Ações à direita, nunca quebrando em 2ª linha (rolagem horizontal no mobile)\n- 40px de respiro até o primeiro conteúdo",
    "source_path": "src/components/ds/PageHeader.tsx",
    "audience": [],
    "content_hash": "489bd55a166ec092ba7fe248c91830bb"
  },
  {
    "doc_key": "rule:PageShell",
    "kind": "rule",
    "title": "Regra — PageShell",
    "content": "Cabeçalho de página no MESMO molde do Dashboard (`OperationShell`):\ndata por extenso em cima, título (sem subtítulo — regra de 02/12/2026), e as ações numa peça só\n(`ACTION_BAR`) — à direita no computador, largura inteira no celular.\nPara páginas sem a barra de abas do Dashboard (ex.: Guias).",
    "source_path": "src/components/ds/PageShell.tsx",
    "audience": [],
    "content_hash": "306f3b2e62dca4ce25c13b6b50e46cd0"
  },
  {
    "doc_key": "rule:PANEL_SHELL",
    "kind": "rule",
    "title": "Regra — PANEL_SHELL",
    "content": "A casca de um bloco: luz do `ds-3d`, fundo de cartão e o raio de 14px.\nSem respiro — cada bloco escolhe o seu, porque um gráfico e um cartão de\nimóvel não respiram igual.",
    "source_path": "src/components/dashboard/panel-chrome.tsx",
    "audience": [],
    "content_hash": "e38d1242c165644e80a95e8978996fb3"
  },
  {
    "doc_key": "rule:PanelHeading",
    "kind": "rule",
    "title": "Regra — PanelHeading",
    "content": "CABEÇALHO DE BLOCO — ponto, rótulo em caixa alta, fio que vai sumindo e,\nquando houver, uma informação à direita (contagem, aviso, \"i\").\n\nNasceu no quadrante de engajamento da Operacional e é o desenho aprovado\npelo cliente; daqui vai para os gráficos da Limpeza e para os blocos dos\nRegistros sem nenhuma variação.\n\n`dot` aceita um nó próprio (o ponto degradê da marca, por exemplo) ou uma\ncor sólida via `dotColor`; sem nenhum dos dois, o ponto some e o rótulo\ncomeça a linha.",
    "source_path": "src/components/dashboard/panel-chrome.tsx",
    "audience": [],
    "content_hash": "fe64d0bcbc30268cdf76e8f27884cf7b"
  },
  {
    "doc_key": "rule:parseDecision",
    "kind": "rule",
    "title": "Regra — parseDecision",
    "content": "Valida e normaliza a decisão com ERRO TIPADO. Versões (compatíveis entre si):\n - v1 (B1): exatamente `TOP_KEYS`;\n - v2 (B2.1): `TOP_KEYS` + TODAS as `V2_KEYS`;\n - v3 (B2.3): v2 + `commitmentKinds`.\nMistura parcial é inválida (`mixed_version`). Chave de escopo/identidade ⇒ `scope_field_forbidden`.\nO parser não interpreta intenção, não corrige o modelo e não infere autorização: coerência entre\ncampos e autorização são do Validator (estrutural) e do Validador Semântico.",
    "source_path": "src/lib/guest-ai/orchestrator/decision.ts",
    "audience": [],
    "content_hash": "1ff9943f9c7dd0337310615a79eed8e2"
  },
  {
    "doc_key": "rule:parseDecisionText",
    "kind": "rule",
    "title": "Regra — parseDecisionText",
    "content": "Parse a partir do TEXTO bruto da saída (defesa em profundidade: o Gateway já recusa JSON\ninválido, mas a cadeia B2.3 não presume isso). Nunca registra trechos do texto.",
    "source_path": "src/lib/guest-ai/orchestrator/decision.ts",
    "audience": [],
    "content_hash": "cdf027843d1f5a68104900d040495fb0"
  },
  {
    "doc_key": "rule:parseExceptionRequests",
    "kind": "rule",
    "title": "Regra — parseExceptionRequests",
    "content": "Pedidos de saída tardia / entrada antecipada / chegada tardia em UMA mensagem. `strict` (fallback sem modelo)\nsó aceita oração com horário ou pedido explícito de flexibilidade (\"check-in às 15h?\" de dúvida simples não abre\ndecisão). Com os horários oficiais (diretiva de 11/11/2026, caso Ary): chegada no horário de check-in ou depois\ndele NUNCA é entrada antecipada; depois do limite (`officialCheckinMax`) ou na madrugada é chegada tardia; saída\naté o horário oficial de check-out não é saída tardia. Sem horários oficiais, entrada antecipada só com pedido\nexplícito de chegar antes (mais cedo, antecipar).",
    "source_path": "src/lib/guest-ai-decision.ts",
    "audience": [],
    "content_hash": "74c8b24a8e4c1ff23247a1e8b4b858f7"
  },
  {
    "doc_key": "rule:parseGuestSummary",
    "kind": "rule",
    "title": "Regra — parseGuestSummary",
    "content": "Extrai os quatro números do subtítulo \"7 hóspedes · 3 quartos · 4 camas ·\n 2 banheiros\" (aceita separadores variados e \"studio\"/\"sem quarto\" como 0\n quartos). Cada número fica null se aquele item não aparecer no texto.",
    "source_path": "src/lib/airbnb.functions.ts",
    "audience": [],
    "content_hash": "7af0fc321dd9f88de0f5b7f2156247e0"
  },
  {
    "doc_key": "rule:parseISODateLocal",
    "kind": "rule",
    "title": "Regra — parseISODateLocal",
    "content": "ISO \"YYYY-MM-DD\" → Date ao meio-dia LOCAL (não UTC) — evita cair no dia\nerrado perto da meia-noite dependendo do fuso do navegador. Mesma\nconvenção já usada alhures neste arquivo (ex.: `${row.date}T12:00:00`).",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "f35bf384dbc8476068735e46ff6c7bb5"
  },
  {
    "doc_key": "rule:parseJsonObject",
    "kind": "rule",
    "title": "Regra — parseJsonObject",
    "content": "Lê um objeto JSON vindo de serviço externo (resposta de modelo, gateway) sem deixar um payload\nmalformado derrubar a função de servidor (Fase 26, 09/12/2026). Devolve `null` quando o texto não é\nJSON válido OU não é um objeto (ex.: `null`, `[]`, `\"texto\"`), para o chamador cair no próprio fallback.",
    "source_path": "src/lib/safe-json.ts",
    "audience": [],
    "content_hash": "231f9f19374a35ced82c5c955b6c7c9c"
  },
  {
    "doc_key": "rule:parseReservationRequestPayload",
    "kind": "rule",
    "title": "Regra — parseReservationRequestPayload",
    "content": "PEDIDO DE RESERVA (04/12/2026, caso Marcelo): o webhook `reservation_request` da Channex traz a reserva solicitada em\n`payload.bms` (quartos, ocupação, código) e a reserva do Airbnb em `bms.raw_message.reservation` (`status_type`,\n`instant_booked`). Pendente = ainda sem decisão: `payload.resolved !== true` e (`status_type` \"pending\" ou\n`instant_booked` false). Sem datas válidas e coerentes ⇒ `null`. Puro.",
    "source_path": "src/lib/guest-ai-inquiry/store.server.ts",
    "audience": [],
    "content_hash": "bf943a2547dba8de80a262d9094ca93f"
  },
  {
    "doc_key": "rule:parseTeamLearningOutput",
    "kind": "rule",
    "title": "Regra — parseTeamLearningOutput",
    "content": "Validação de integridade, nunca de formato: campo precisa existir no catálogo, valor não vazio e convertível ao\ntipo do campo; o último valor de cada campo vale. Linha nova: rótulo e valor não vazios; segredo é sempre G.\nFato que repete um valor que foi ao cadastro é descartado (o Documento Vivo nunca duplica o Dossiê).",
    "source_path": "src/lib/guest-ai-learning/team-learning.ts",
    "audience": [],
    "content_hash": "4714fe38b4567223c8e9d595a6c40e7c"
  },
  {
    "doc_key": "rule:parseUnitRefs",
    "kind": "rule",
    "title": "Regra — parseUnitRefs",
    "content": "v7: `unitRefs`. Chaves exatas, `ref` único, `use` do enum, período e eco exatos. Coerência entre papel, handle,\nperíodo, eco e texto é do validador v7 (`validation/unit-refs-v7.ts`), nunca do parser. `null` = inválido.",
    "source_path": "src/lib/guest-ai/orchestrator/decision.ts",
    "audience": [],
    "content_hash": "d2c9d5a60c595f95ced15aa981397296"
  },
  {
    "doc_key": "rule:parseUpsertArrivalInput",
    "kind": "rule",
    "title": "Regra — parseUpsertArrivalInput",
    "content": "H3-a (H1-N1): pedido com `status` é recusado (não só ignorado), para nenhum chamador achar que mudou a etapa.\nExportado para o teste conferir o validador real.",
    "source_path": "src/lib/dashboard.functions.ts",
    "audience": [],
    "content_hash": "c2922b3ddf41a442ca86d60bdf46f257"
  },
  {
    "doc_key": "rule:parseVisualDiagnosis",
    "kind": "rule",
    "title": "Regra — parseVisualDiagnosis",
    "content": "Parse ESTRITO do diagnóstico: `null` (sem foto) é válido; objeto precisa das chaves exatas, enums\nfechados e textos dentro dos tetos. `undefined` ⇒ inválido (o chamador recusa a decisão).",
    "source_path": "src/lib/guest-ai/vision/analyzer.ts",
    "audience": [],
    "content_hash": "ae627340456b7c46d3c83dbb2de14dba"
  },
  {
    "doc_key": "rule:PartsEditor",
    "kind": "rule",
    "title": "Regra — PartsEditor",
    "content": "Campos compostos do Dossiê (opção B aprovada): cada grupo num cartão com barra lateral, e cada parte com o MESMO\ncontrole do guia do imóvel (dinheiro, duração de 30 em 30 min, horário, Sim/Não, texto curto).",
    "source_path": "src/components/playbook/PartsEditor.tsx",
    "audience": [],
    "content_hash": "87b9430a775ba81dba965efabf09040c"
  },
  {
    "doc_key": "rule:PAST_DEPARTURE",
    "kind": "rule",
    "title": "Regra — PAST_DEPARTURE",
    "content": "Fato CONSUMADO de saída (diretriz 3, saída antecipada): exige marca explícita de passado no trecho.\nSem ela, a saída antes da data final não é aceita (certeza absoluta).",
    "source_path": "src/lib/guest-ai/ops/lexical.ts",
    "audience": [],
    "content_hash": "7ec9ebd384989b5c37789e3c86643b1a"
  },
  {
    "doc_key": "rule:PAYER_OPTIONS",
    "kind": "rule",
    "title": "Regra — PAYER_OPTIONS",
    "content": "As duas linhas de \"quem\" (responsável pela despesa e quem pagou de fato)\ntêm a mesma estrutura de botões — pedido explícito de 24/09/2026 (\"inclua\numa linha idêntica a essa do ponto 3\"). \"A empresa\" e \"Hóspede\" não têm\ncadastro pra escolher; só proprietário e prestador abrem o buscador.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "768e43f42a5917d1951d1e2bc0d34338"
  },
  {
    "doc_key": "rule:PayerButtonGroup",
    "kind": "rule",
    "title": "Regra — PayerButtonGroup",
    "content": "Opções sempre à vista (pedido explícito, 20/10/2026): proprietário e\nhóspede vêm da própria reserva/imóvel, então o nome aparece direto no\nbotão — ninguém precisa abrir lista para escolher quem já é conhecido.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "efe08275fb3316d02506e9a97d2bd219"
  },
  {
    "doc_key": "rule:PayerKind",
    "kind": "rule",
    "title": "Regra — PayerKind",
    "content": "DIÁLOGO DE RESOLUÇÃO (pedido explícito, 10/09/2026).\n\nFechar uma pendência levanta duas perguntas que a operação sempre faz\ndepois, quando já esqueceu a resposta: HOUVE CUSTO? e QUEM PAGA? Perguntar\nno momento em que se resolve é o único jeito de ter isso preenchido.\n\n\"Quem paga\" NÃO é \"quem resolveu\" — o prestador conserta, mas a conta pode\nir para o proprietário ou ficar com a empresa. São duas colunas separadas\nem `tasks` (`cost_payer` / `cost_payer_id` e `resolved_by_provider_id`).\n\nTudo é opcional: dá para resolver sem informar nada, como antes.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "fd01a58493176eaa4dec1255ff1882bb"
  },
  {
    "doc_key": "rule:PENDING_BOOKING_INVITE",
    "kind": "rule",
    "title": "Regra — PENDING_BOOKING_INVITE",
    "content": "PEDIDO DE RESERVA PENDENTE (04/12/2026, caso Marcelo: \"conferir as datas no anúncio e concluir a reserva por\naqui\" e, na resposta seguinte, \"a reserva de 9 a 11 de dezembro já está confirmada\" — com o pedido ainda aguardando\no anfitrião). Com pedido pendente: (a) convite a reservar, conferir/ver o anúncio ou solicitar; (b) afirmação de\nreserva confirmada/aprovada/garantida. Futuro (\"assim que for confirmada\") e negação não casam.",
    "source_path": "src/lib/guest-ai/validation/commitment-text.ts",
    "audience": [],
    "content_hash": "b2034473d966cba9a913671f278494ec"
  },
  {
    "doc_key": "rule:PENDING_CATEGORIES",
    "kind": "rule",
    "title": "Regra — PENDING_CATEGORIES",
    "content": "O QUE CONTA COMO \"PENDÊNCIA\" NA ABA REGISTROS — uma definição só.\n\nServidor e tela liam listas diferentes: a tela subia para \"a resolver\" só\nDANO e MANUTENÇÃO, enquanto os cartões de contagem mostravam também\nINCIDENTES. Resultado (03/10/2026): faixa dizendo \"13 pendências\" ao lado de\ncartões que somavam 8 + 14 + 1. Agora o servidor conta com esta lista e a\ntela exibe o número que ele devolve — faixa e filtros não têm como divergir.\n\nPedido explícito (03/10/2026): a faixa soma TODAS as pendências — também as\nde OBJETO ESQUECIDO, que abrem tarefa no Kanban. Auditoria de limpeza e\n\"outros\" nunca geram tarefa: são prova, não trabalho. LIMPEZA (14/11/2026) abre\ntarefa, mas é da equipe de limpeza: NÃO entra nas pendências do time interno desta aba.",
    "source_path": "src/lib/record-pending.ts",
    "audience": [],
    "content_hash": "e355d8fee2e48b47b59026b6f9f2fa6f"
  },
  {
    "doc_key": "rule:PENDING_LIST",
    "kind": "rule",
    "title": "Regra — PENDING_LIST",
    "content": "O QUE SOBE PARA \"A RESOLVER\" (pedido explícito, 10/09/2026): DANO e\nMANUTENÇÃO — e, desde 03/10/2026, INCIDENTE, que os cartões de contagem já\nmostravam e a faixa de alerta não somava. A lista mora em `record-pending`,\ncompartilhada com o servidor, para que faixa e cartões nunca divirjam.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "d09a72de9ca581c3dc4b0fc879ed911a"
  },
  {
    "doc_key": "rule:PendingAttachment",
    "kind": "rule",
    "title": "Regra — PendingAttachment",
    "content": "Anexos de PENDÊNCIA (pedido explícito, 07/09/2026) — os mesmos quatro\nbotões dos registros da reserva, reaproveitados na criação de uma\npendência e na comprovação da resolução.\n\nDiferença importante em relação aos registros de reserva: aqui os\narquivos ficam RETIDOS EM MEMÓRIA até a ação principal terminar. Na\ncriação, a pendência ainda não existe (não há id pra vincular); na\nconclusão, o envio só faz sentido se a conclusão de fato for gravada.\nPor isso o fluxo é: escolher arquivos → salvar/concluir → só então subir\nos anexos (ver `uploadPendingAttachments`). Nada de arquivo órfão no\nstorage quando a pessoa desiste no meio.\n\nTambém não há seletor de categoria aqui: a categoria de um anexo de\npendência é a da própria pendência — perguntar de novo seria fricção à\ntoa.",
    "source_path": "src/components/dashboard/TaskAttachments.tsx",
    "audience": [],
    "content_hash": "b217301f9e76ab67b8cc8245fd323cea"
  },
  {
    "doc_key": "rule:PendingCard",
    "kind": "rule",
    "title": "Regra — PendingCard",
    "content": "Uma pendência: UMA miniatura (a primeira mídia visual; \"+N\" quando há\nmais), título, autor, data e — abaixo da data — o checkbox QUADRADO que\nresolve (regra: checkbox é sempre quadrado de cantos arredondados).\nDois alvos lado a lado: o corpo abre o registro, o quadradinho resolve.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "33aa7217cb5eaa3504ffd4d72fa77b8f"
  },
  {
    "doc_key": "rule:PendingItem",
    "kind": "rule",
    "title": "Regra — PendingItem",
    "content": "UMA PENDÊNCIA EM ABERTO, em forma enxuta — alimenta o tooltip do \"Ver só\nelas\" (resumo por urgência e por imóvel). Vem da MESMA leitura dos\ncontadores, sem o teto de linhas da lista: o tooltip sempre fecha com o\nnúmero da faixa.",
    "source_path": "src/lib/reservation-records.functions.ts",
    "audience": [],
    "content_hash": "bab37b56e416c0bca4367ddc128d8a97"
  },
  {
    "doc_key": "rule:PER_PROPERTY_FIELDS",
    "kind": "rule",
    "title": "Regra — PER_PROPERTY_FIELDS",
    "content": "Campos que são EXCLUSIVOS de cada residência (senhas, Wi-Fi, endereço, links\nde mapa). Aplicá-los em vários guias de uma vez faria um imóvel receber o\ncódigo de outro — por isso são bloqueados quando há mais de um selecionado.",
    "source_path": "src/lib/properties.functions.ts",
    "audience": [],
    "content_hash": "572d994cd4cf545f5b4b3d76419d0a86"
  },
  {
    "doc_key": "rule:periodoBlock",
    "kind": "rule",
    "title": "Regra — periodoBlock",
    "content": "PERÍODO SEMPRE VISÍVEL, card aberto ou recolhido (pedido explícito,\n23/09/2026, mockup \"Quadrantes v2\" — \"coloque o período fora da\nexpansividade abaixo do título do imóvel\"; estendido a TODA lista em\n24/09/2026 — \"com o card recolhido\", usando o print de Checkouts\nPendentes como referência). Antes só valia para Em Estadia; as demais\nlistas (Kanban, Checkouts, Check-ins, Limpeza) só mostravam o período\ncom o card aberto. Agora o bloco sai de dentro do `!compact` para todo\nmundo — por isso é montado uma vez só, fora da área expansível.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "4867c6b747009caed50a1dbc75fb1b07"
  },
  {
    "doc_key": "rule:periodShort",
    "kind": "rule",
    "title": "Regra — periodShort",
    "content": "Período curto \"2a8m\" (pedido 13/10/2026, ficha do proprietário): anos e meses\ncompletos entre o início e o fim da vigência (ou hoje). Só meses → \"8m\";\nsó anos → \"2a\"; menos de um mês → \"<1m\".",
    "source_path": "src/lib/period-short.ts",
    "audience": [],
    "content_hash": "8945f95bcc44be3a94046ad59bff983f"
  },
  {
    "doc_key": "rule:PERMISSION_FEATURE",
    "kind": "rule",
    "title": "Regra — PERMISSION_FEATURE",
    "content": "Mapa permissão → feature do plano. Quando a feature não está presente no\nplano do dono, o toggle é ocultado/desabilitado e o servidor recusa gravar.\nPermissões sem mapeamento (null) são liberadas em qualquer plano.",
    "source_path": "src/lib/member-permissions.functions.ts",
    "audience": [],
    "content_hash": "3577b78cfb9e8a17b01a46b8b152349e"
  },
  {
    "doc_key": "rule:PERMISSIONABLE_ROUTE_PREFIXES",
    "kind": "rule",
    "title": "Regra — PERMISSIONABLE_ROUTE_PREFIXES",
    "content": "ALLOWLIST — apenas estas famílias de rota geram recursos permissionáveis.\nTodo o resto (marketing, autenticação, legal, landing, guia público de\nleitura, APIs) é catalogado como NÃO permissionável.",
    "source_path": "src/lib/permissions/permission.slugs.ts",
    "audience": [],
    "content_hash": "3bc47737bee0a4254d101a097576b13a"
  },
  {
    "doc_key": "rule:persistGuestPhotoAttachment",
    "kind": "rule",
    "title": "Regra — persistGuestPhotoAttachment",
    "content": "Guarda a foto no bucket privado \"chat-attachments\" para o operador ver a miniatura.\nCaminho: <property_id>/<conversation_id>/<uuid>.<ext>. NUNCA lança: se o upload falhar\n(rede, timeout), devolve null e o webhook segue normalmente, só sem a miniatura.",
    "source_path": "src/lib/channex-messages.server.ts",
    "audience": [],
    "content_hash": "f5d7259007ffa518f4c6674dea75685f"
  },
  {
    "doc_key": "rule:persistPlatformData",
    "kind": "rule",
    "title": "Regra — persistPlatformData",
    "content": "Fatos do Dossiê da estadia a partir da REVISÃO da Channex (payload do próprio webhook), com\n`buildReservationPlatformData`: `ota_reservation_facts` (o que a IA lê: sem credencial, valor ou contato) e\n`ota_reservation_restricted` (credenciais para a equipe, valores para o financeiro). A reserva do Airbnb só entra\nse vier dentro do próprio payload (`airbnbFromRevision`); nunca é buscada nem reaproveitada de leitura antiga. Campo nunca visto ⇒ registro em `channex_raw_records` (`discovery:reservation_field`,\nsó o NOME) + log estruturado. Nunca lança.",
    "source_path": "src/lib/channex-guest-identity.server.ts",
    "audience": [],
    "content_hash": "93bc6e0c46ad348d962a135fa6546ca6"
  },
  {
    "doc_key": "rule:PERTINHO_MAX_METERS",
    "kind": "rule",
    "title": "Regra — PERTINHO_MAX_METERS",
    "content": "PERTINHO × PELA CIDADE NUNCA SE MISTURAM (regra do usuário, 29/10 e 03/12/2026).\n\nUm ponto é \"Pertinho\" quando fica a até 1,5 km OU a até 20 min a pé do imóvel; fora disso é \"Pela Cidade\".\nO mesmo lugar nunca aparece nos dois: quando um ponto da cidade (city_references, inclusive Sigma) coincide\ncom um ponto do Pertinho (mesmo place_id ou mesmo nome normalizado), ele fica SÓ no Pertinho.\n\nA separação é feita na LEITURA (editor do guia, guia do hóspede e dossiê da IA): nenhum dado é apagado, e a\nregra vale também para o que já estava duplicado no banco.",
    "source_path": "src/lib/poi-exclusivity.ts",
    "audience": [],
    "content_hash": "7f1622f405afba87e3ced128638ec733"
  },
  {
    "doc_key": "rule:PhoneActionButton",
    "kind": "rule",
    "title": "Regra — PhoneActionButton",
    "content": "Botão único e padronizado para telefones em todo o app: ícone verde de\nmensagem que abre as opções \"WhatsApp\" e \"Copiar\". Nunca exibe o número.",
    "source_path": "src/components/PhoneActionButton.tsx",
    "audience": [],
    "content_hash": "d3b7ef85e34907c66fd245f5482bc138"
  },
  {
    "doc_key": "rule:pickCleaningDate",
    "kind": "rule",
    "title": "Regra — pickCleaningDate",
    "content": "CHECKOUT QUE RECEBE A PENDÊNCIA (regra do cliente, 13/11/2026): o mais próximo da data prevista,\nantes ou depois. Empate de distância = o mais cedo. Limpeza no próprio dia vence sempre. Só entram\ncheckouts de hoje em diante; se a data já passou, vale o próximo checkout a partir de hoje.",
    "source_path": "src/lib/recurrence-dates.ts",
    "audience": [],
    "content_hash": "3d88e2e02674ec062e55ebfdc6278029"
  },
  {
    "doc_key": "rule:pickReservation",
    "kind": "rule",
    "title": "Regra — pickReservation",
    "content": "Escolhe UMA reserva: por telefone e, se não houver, por código citado.\nVárias por telefone: fica com a em andamento/mais próxima de hoje; empate real → null.",
    "source_path": "src/lib/whatsapp-guest-match.ts",
    "audience": [],
    "content_hash": "7b3ef0c156118800ae1f8b9d12881553"
  },
  {
    "doc_key": "rule:plainGuideTags",
    "kind": "rule",
    "title": "Regra — plainGuideTags",
    "content": "Texto puro para a IA: `[[tag:...]]` vira \"Guia Digital (rótulo)\" e `[[info:...]]` vira só o rótulo.\nNunca resolve valores (podem ser credenciais); o texto cru com colchetes não chega ao modelo.",
    "source_path": "src/lib/guide-tags.ts",
    "audience": [],
    "content_hash": "088b00912764b5c4b0d1814f30834749"
  },
  {
    "doc_key": "rule:planBlockMerge",
    "kind": "rule",
    "title": "Regra — planBlockMerge",
    "content": "Bloqueio novo sobre bloqueios que já existem: se um deles já cobre tudo, não\ncria nada; se tocam/sobrepõem (inclusive encostando: um termina onde o outro\ncomeça), vira UM bloqueio só (união) e os absorvidos são cancelados.",
    "source_path": "src/lib/manual-block-conflict.ts",
    "audience": [],
    "content_hash": "f4e06d1d3156e828bdc41c6de40dc63e"
  },
  {
    "doc_key": "rule:planCards",
    "kind": "rule",
    "title": "Regra — planCards",
    "content": "Por tipo de cartão (chegada/saída): se a API não tem, o do iCal é movido; se os dois existem,\nfica o que tem mais andamento (concluído / limpeza / feito). Nada é apagado sem o outro cobrir.",
    "source_path": "src/lib/stay-dedup.ts",
    "audience": [],
    "content_hash": "dcef89b7294c865d8cce0742ed94a9c8"
  },
  {
    "doc_key": "rule:PlanKey",
    "kind": "rule",
    "title": "Regra — PlanKey",
    "content": "Feature Access — gating por plano do SaaS.\n\nFASE 1: estrutura apenas. NÃO integra com billing e NÃO altera nenhuma\nregra atual de plano (`plan-guard.server.ts` continua sendo a fonte em uso).",
    "source_path": "src/lib/permissions/feature.access.ts",
    "audience": [],
    "content_hash": "ac3b24999636d5bba4bcaafa627526f7"
  },
  {
    "doc_key": "rule:PlaybookSource",
    "kind": "rule",
    "title": "Regra — PlaybookSource",
    "content": "PLAYBOOK DO IMÓVEL — monta as linhas a partir do cadastro (puro, testável).\n\nO Playbook é o registro/fonte da verdade do imóvel: os valores saem das\ncolunas do próprio imóvel e das listas ligadas a ele (FAQ, checklist,\ncontatos, manuais, prestadores). Campos que não tinham onde morar\n(voltagem, lixo, disjuntores…) vivem em `property_playbook_entries`, que\ntambém guarda a \"Nota do anfitrião\" de cada linha e as linhas criadas à mão.\n\nREGRA DE FONTES: o que vem do Airbnb/anúncio é só leitura (sem botão de\neditar); só tem lápis o que é cadastro manual. Ler com falha nunca zera um\nvalor anterior — quem chama mantém o último dado bom.",
    "source_path": "src/lib/playbook-build.ts",
    "audience": [],
    "content_hash": "aac3676bcb503e3d9f5ad96815dd1c2e"
  },
  {
    "doc_key": "rule:Popover",
    "kind": "rule",
    "title": "Regra — Popover",
    "content": "FUNDO COM DESFOQUE GLOBAL (pedido explícito, 24/09/2026): todo Popover do\nsistema avisa a central (`pushGlobalOverlay`) quando abre/fecha — o véu em\nsi é desenhado uma única vez por `GlobalOverlayScrim`, no `__root`. Nada\nmuda para quem já usa `<Popover>` hoje: controlado ou não, com ou sem o\npróprio `onOpenChange`, continua funcionando igual — só ganha esse aviso a\nmais.",
    "source_path": "src/components/ui/popover.tsx",
    "audience": [],
    "content_hash": "a8d36184d04402b13278369421560940"
  },
  {
    "doc_key": "rule:portalConfigurationId",
    "kind": "rule",
    "title": "Regra — portalConfigurationId",
    "content": "Configuração do portal do cliente: só cartão, dados de cobrança e faturas. A quantidade é\ncontrolada pelo sistema (anúncios ativos) e nunca pelo portal.",
    "source_path": "src/lib/billing/billing.functions.ts",
    "audience": [],
    "content_hash": "b2a5f1e23ce4d2911ba28dd428bdf043"
  },
  {
    "doc_key": "rule:PORTFOLIO_PROPERTY_COLUMNS",
    "kind": "rule",
    "title": "Regra — PORTFOLIO_PROPERTY_COLUMNS",
    "content": "Portfólio (12/11/2026, sugestão de outro imóvel do anfitrião): só identificação pública e link do anúncio.\nDas configurações do anúncio, SÓ a regra de disponibilidade (mínimo de noites, horizonte), por caminho JSON:\nnada de mensagem de boas-vindas, preços, taxas ou dados de conta.",
    "source_path": "src/lib/guest-ai/data/projections.ts",
    "audience": [],
    "content_hash": "3166bd506559ba2cc156302efad8211d"
  },
  {
    "doc_key": "rule:PortfolioEvidence",
    "kind": "rule",
    "title": "Regra — PortfolioEvidence",
    "content": "Etapa 2.1B (Fase 1) — evidência de unidade vinda de UM retorno `ok:true` de `query_portfolio`, exatamente o\nque foi entregue ao modelo (JSON já serializado e encurtado). Vive só em memória, por tentativa; nunca é\npersistida nem carrega `propertyId`. O registro de unidades do turno descarta evidência de outra conta.",
    "source_path": "src/lib/guest-ai/tools/contracts.ts",
    "audience": [],
    "content_hash": "495e9210a07d0d76b38dd7bacddfcea4"
  },
  {
    "doc_key": "rule:portfolioEvidenceFrom",
    "kind": "rule",
    "title": "Regra — portfolioEvidenceFrom",
    "content": "Etapa 2.1B — evidência de unidades a partir do JSON ENTREGUE ao modelo (nunca do resultado bruto: o que foi\ncortado pelo teto de caracteres não é evidência). Só `query_portfolio`, só `ok:true`, só com escopo de conta.\nItem sem nome, sem link ou sem datas válidas é ignorado (nunca vira prova).",
    "source_path": "src/lib/guest-ai/tools/executor.ts",
    "audience": [],
    "content_hash": "d4c695c3dacf96b53822e64f3a9e9520"
  },
  {
    "doc_key": "rule:postResponses",
    "kind": "rule",
    "title": "Regra — postResponses",
    "content": "`onTextDelta` repassa cada pedaço de texto ASSIM QUE ELE CHEGA.\n\nOs eventos já chegavam — `response.output_text.delta`, token a token — e\neram jogados num buffer que só era lido no fim. Era exatamente por isso que\na resposta parecia lenta comparada ao ChatGPT: não é que lá o modelo seja\nmais rápido, é que lá a primeira palavra aparece em ~300ms e continua\nsaindo, enquanto aqui a tela ficava vários segundos em branco e depois\ndespejava o texto pronto. Mesmo tempo total, percepção oposta.\n\nO callback nunca pode derrubar a chamada: quem escuta é uma conexão SSE que\npode cair no meio (o hóspede fecha a aba). Por isso o try/catch mudo.",
    "source_path": "src/lib/llm/gateway.server.ts",
    "audience": [],
    "content_hash": "7b894cf3043849af7809df9e34a4754c"
  },
  {
    "doc_key": "rule:predictionDayLabel",
    "kind": "rule",
    "title": "Regra — predictionDayLabel",
    "content": "Pedido explícito (08/09/2026): quando é HOJE a palavra fica apagada; qualquer\noutro dia ganha destaque e um dia que já passou fica vermelho.",
    "source_path": "src/lib/prediction-day-label.ts",
    "audience": [],
    "content_hash": "c3055f4d0da883f2abcb41dd1c8ad63e"
  },
  {
    "doc_key": "rule:PredictionDayTone",
    "kind": "rule",
    "title": "Regra — PredictionDayTone",
    "content": "Rótulo do dia da previsão (card do Kanban/esteira operacional).\n\nChegada de madrugada no check-in pertence à virada da noite da diária de\nentrada: \"02:00 HOJE\" parecia que o hóspede já deveria ter chegado (antes do\ncheck-in abrir). Na hotelaria o rótulo correto é \"madrugada\".\n\nDiretriz definitiva (06/11/2026, Gate G2c): madrugada = 00:00 até antes das\n05:00 (a MESMA regra da IA, `ops/policy.ts`), rotulada \"nesta madrugada\" na\nnoite de entrada de hoje — inclusive depois da virada do dia, enquanto ainda\né madrugada — e NUNCA \"amanhã\".\n\nMódulo puro (sem React) para ser testado isoladamente; `OperationWorkspace`\nreexporta as duas funções.",
    "source_path": "src/lib/prediction-day-label.ts",
    "audience": [],
    "content_hash": "08e60760b6462d699eddb60f511d5a25"
  },
  {
    "doc_key": "rule:PredictionSide",
    "kind": "rule",
    "title": "Regra — PredictionSide",
    "content": "O EDITOR DE PREVISÃO — data e horário, dos DOIS lados da estadia.\n\nPedido explícito (08/09/2026): \"o usuário precisa conseguir editar a data +\nhorário da previsão (tanto de checkin quanto de checkout)... e essas duas\ninformações não podem conflitar... porém, cada informação deve ser mostrada\nno status correto\".\n\nCOMO AS DUAS CONVIVEM SEM CONFLITAR\n\nElas nunca disputam o mesmo campo: `guest_arrival_status` guarda UMA LINHA\nPOR LADO da estadia (`kind` \"checkin\" e \"checkout\"), e cada linha tem o seu\npróprio `arrival_date_override` e `arrival_time_override`. São registros\ndiferentes da mesma reserva. A leitura já é filtrada por lado — a lista de\nchegadas não enxerga a linha de saída — então \"cada uma aparece no status\ncerto\" é consequência do modelo, não de uma regra de tela.\n\nPOR QUE O TOOLTIP TEM OS DOIS, SE O CARD MOSTRA UM\n\nPorque quem opera costuma saber os dois de uma vez (\"chego dia 8 às 20h e\nsaio dia 14 às 8h\"), e o card onde ele está só oferece um. Sem o segundo\nbloco, registrar a saída exigiria esperar o card mudar de coluna, ou abrir o\nhistórico — dois caminhos mais longos para o caso mais comum. Então: o lado\ndo card vem aberto, o outro fica numa linha recolhida a um clique. Quem só\nsabe um lado nem percebe que o outro está ali.\n\nA MECÂNICA DE CADA BLOCO NÃO MUDOU (regra do projeto: não mexer na estrutura\ndos tooltips). Continua sendo data + horário no MESMO popover, com o commit\nacontecendo só quando o popover inteiro fecha — nunca no meio da escolha da\ndata, senão o card se move antes de a pessoa conseguir ajustar o horário\n(bug real corrigido em 05/09/2026).…",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "2db901c6cf07704ece55a9ed9f9952d8"
  },
  {
    "doc_key": "rule:predKind",
    "kind": "rule",
    "title": "Regra — predKind",
    "content": "A previsão que a coluna mostra é a do que vem A SEGUIR — não a do lado\nde onde a lista veio. \"Em Estadia\" é o caso que revela a diferença: o\ncard sai da lista de chegadas, mas a chegada já aconteceu; o que falta\nprever ali é a saída.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "a3f929b66db18b667b0c0ce1749f9e68"
  },
  {
    "doc_key": "rule:PreferredSendOutcome",
    "kind": "rule",
    "title": "Regra — PreferredSendOutcome",
    "content": "Resultado DETALHADO do envio pela conta escolhida (IA, 05/11/2026). Quem precisa saber POR QUE o\nenvio direto não aconteceu — para recusar o fallback pela Channex — usa este; `trySendAsPreferredSender`\ncontinua com o contrato antigo (id ou null) para o fluxo humano existente.\n\n - `sent`: enviado pela conta preferida (id da mensagem no Airbnb);\n - `no_preference`: sem preferência gravada para o anúncio ⇒ a Channex envia pelo canal da thread;\n - `preferred_is_mapped`: a preferida É o canal mapeado da thread ⇒ a Channex envia (mesma conta);\n - `failed`: havia preferência e o envio direto por ela NÃO aconteceu (token, anúncio divergente, recusa,\n rede). O fluxo humano cai na Channex; a IA NÃO (recusa o fallback silencioso).",
    "source_path": "src/lib/airbnb-direct-sender.server.ts",
    "audience": [],
    "content_hash": "9b4348503b29bbcb57f1d1b0e9f803b3"
  },
  {
    "doc_key": "rule:PREFIXO",
    "kind": "rule",
    "title": "Regra — PREFIXO",
    "content": "DE QUANDO É O QUE ESTÁ NA TELA (11/09/2026).\n\nO cache persistente das consultas já existia e faz a coisa certa: sem\ninternet, a última visão continua desenhada. É aí que mora o perigo que\nninguém tinha endereçado — uma faxineira olhando a fila de limpeza de duas\nhoras atrás, achando que é a de agora, limpa o imóvel errado.\n\nA informação que faltava na faixa não é \"você está offline\". É \"isto aqui é\nde 13:44\".\n\nO retrato é gravado pelo `createSyncStoragePersister` (ver `__root.tsx`) com\numa chave por usuário e conta. Aqui a gente só lê o carimbo de hora — e\nvarre por prefixo em vez de remontar a chave, para não ter duas cópias da\nregra de nomenclatura que precisariam andar juntas para sempre.",
    "source_path": "src/lib/offline/cache-age.ts",
    "audience": [],
    "content_hash": "2de69cb5ba3bbe16ca3dfad964bbd1d8"
  },
  {
    "doc_key": "rule:PRICE_BANDS",
    "kind": "rule",
    "title": "Regra — PRICE_BANDS",
    "content": "Tabela oficial por imóvel físico gerenciado ativo (13/12/2026, descontos sobre a faixa anterior; unidade = imóvel + gêmeos desde a Fase 40) — a mesma usada pela Stripe\n(`listing-billing.ts`). Usada na landing, no onboarding e na Assinatura: nunca divergem.",
    "source_path": "src/components/pricing/ListingPricing.tsx",
    "audience": [],
    "content_hash": "19ced2ccecf657a6e40db163650af089"
  },
  {
    "doc_key": "rule:PRICE_LOOKUP_KEY",
    "kind": "rule",
    "title": "Regra — PRICE_LOOKUP_KEY",
    "content": "Cobrança por anúncio conectado ativo (Stripe) — regra pura, sem I/O.\n\nTabela oficial (13/12/2026; antes 06/11/2026), preço `PRICE_LOOKUP_KEY`, modo volume, imposto incluso:\n 1–3 anúncios → R$ 477,00 fixo (piso mínimo de 3)\n 4–29 → R$ 159,00 / anúncio · 30–39 → R$ 127,00 (−20%) · 40–49 → R$ 104,00 (−18%) · 50+ → R$ 88,00 (−15%)\n (quedas sobre a faixa anterior; só 4 faixas, definido pelo titular em 13/12/2026)\n\nRegras de ciclo decididas pelo titular (06/11/2026):\n - O ciclo é pago adiantado. Reduzir anúncios (inclusive para zero) não devolve nada.\n - BLINDAGEM DO ZERO: a quantidade enviada à Stripe NUNCA é 0 (a faixa fixa cobraria R$ 477).\n Com zero anúncios a assinatura entra em pausa de cobrança (`pause_collection: void`) e a\n fatura da renovação é anulada.\n - VENCIMENTO ÚNICO: todo cliente vence no dia 25 (00:00 de Brasília). A contratação cobra na\n hora o proporcional até o próximo dia 25; daí em diante, mês cheio todo dia 25.\n - Reativou um anúncio DEPOIS que um novo ciclo começou com a conta em zero: cobra no mesmo\n dia o proporcional até o próximo dia 25 (o vencimento continua no dia 25).\n - Reativou DENTRO do ciclo já pago: volta sem nova cobrança (até o máximo já pago no ciclo).\n - Aumento no meio do ciclo: cobra na hora, proporcional aos dias restantes, só o que passar\n do máximo já pago no ciclo (nunca cobra duas vezes o mesmo anúncio no mesmo ciclo).",
    "source_path": "src/lib/billing/listing-billing.ts",
    "audience": [],
    "content_hash": "dee66de370b2bbe5cdd1c5a75c951d56"
  },
  {
    "doc_key": "rule:primaryLinkShareOnly",
    "kind": "rule",
    "title": "Regra — primaryLinkShareOnly",
    "content": "Link do principal SEM N3 só como COMPARTILHAMENTO (correção final da Fase 1, 06/12/2026). Exige:\n 1. o link escrito ser EXATAMENTE o do Dossiê (`reg.primaryListingUrl`): sem parâmetros (`check_in`, `adults`…),\n sem reconstrução; qualquer outro formato volta para a exigência N3;\n 2. nenhum convite/ação comercial em toda a resposta (`SHARE_COMMERCE`);\n 3. frases e orações separadas no texto ORIGINAL e só então dobradas: a negação vale só antes do sinal e dentro da\n própria oração (nunca contamina a frase seguinte);\n 4. nenhuma família (`SHARE_FAMILIES`) e nenhum sinal global de oferta (`clauseOffers`) em oração alguma, depois de\n retiradas as colocações neutras (`SHARE_NEUTRAL`: \"temos fotos\", \"vista livre\", \"open kitchen\");\n 5. moldura de compartilhamento (fotos, anúncio, link…), ou resposta só com o link e no máximo 5 palavras (\"Aqui:\",\n \"Sure, here you go\");\n 6. nenhuma data citada;\n 7. CONTEXTO (endurecimento final): se o turno do hóspede (`reg.guestTurn`, já carregado, sem consulta) pergunta por\n disponibilidade/datas/reserva, a resposta precisa NEGAR (indisponível, termo negado, \"não\" curto) ou declarar\n que não pode confirmar; senão o link é resposta afirmativa e exige N3. Sem contexto, a afirmação elíptica no\n início da frase (\"Está sim\", \"Yes it is\") vale como afirmação. O contexto só restringe: nunca libera oferta.\nLéxico com contexto, não semântica: paráfrases fora das famílias continuam passando (resíduo medido nos testes).",
    "source_path": "src/lib/guest-ai/validation/unit-mentions.ts",
    "audience": [],
    "content_hash": "064ab3b77dcc9fe714d18dcb2417b786"
  },
  {
    "doc_key": "rule:PROCESSAMENTO_MS",
    "kind": "rule",
    "title": "Regra — PROCESSAMENTO_MS",
    "content": "DEPOIS DO ÚLTIMO BYTE (17/09/2026) — por que existe um segundo prazo.\n\nO cão de guarda media silêncio pelo progresso de ENVIO. Só que, terminado o\núltimo byte de um vídeo de 48 MB, o servidor ainda leva minutos gravando o\narquivo — e nesse intervalo não existe \"byte novo\" nenhum. Passados 45\nsegundos, o app cortava uma conexão que estava perfeitamente viva, dizia\n\"a conexão ficou muito lenta\" e reenviava o MESMO vídeo do zero. Foi isso\nque a equipe de limpeza viu: o botão girando em \"Enviando 1 de 1\" enquanto\no arquivo já estava guardado (e ainda duplicava no armazenamento).\n\nAgora, assim que o corpo termina de sair, o relógio muda: esperamos a\nresposta do servidor por até 5 minutos sem cortar nada.",
    "source_path": "src/lib/media-upload.ts",
    "audience": [],
    "content_hash": "f1c1a1445d439e04464973d22c1ff725"
  },
  {
    "doc_key": "rule:processWebhookEvent",
    "kind": "rule",
    "title": "Regra — processWebhookEvent",
    "content": "Processa UM evento de webhook já gravado: acha a operação pela `ref`, consulta a Focus (única fonte do estado), guarda XML/PDF e\nmarca o evento. Usado na hora em que o webhook chega (sem varredura periódica) e pela reconciliação manual. O corpo recebido só\nserve de dica; evento cujo tenant não bate com o da operação é ignorado (isolamento multi-tenant).",
    "source_path": "src/lib/fiscal/service.server.ts",
    "audience": [],
    "content_hash": "d0fde98753e25059bb7f6afccc600b78"
  },
  {
    "doc_key": "rule:projectPortfolio",
    "kind": "rule",
    "title": "Regra — projectPortfolio",
    "content": "`handleOf` (Etapa 2.1B · Fase 2, só v7 com a chave ligada): handle opaco da tentativa para o item, carimbado como\n`unidade`. Sem `handleOf` (v6) a projeção é a de antes, byte a byte. O `propertyId` nunca é projetado.",
    "source_path": "src/lib/guest-ai/tools/portfolio-search.ts",
    "audience": [],
    "content_hash": "b5400369f7266ba18909e54775801696"
  },
  {
    "doc_key": "rule:Prop",
    "kind": "rule",
    "title": "Regra — Prop",
    "content": "ABA \"IMÓVEIS\" DA FICHA DO PROPRIETÁRIO (mockups P2, P5, P6 e R1, 13/10/2026).\n\nBarra padrão (busca + ordenar + situação), faixa \"Conta do Airbnb conectada\"\ncom o botão \"ReImportar\", e o card de 96px dos Guias Digitais com a chavinha\nde ativar/desativar anúncio. Tudo que vem do Airbnb é somente leitura aqui.\n\nA chavinha e o ReImportar já têm a tela e as confirmações definitivas, mas a\nAÇÃO só liga quando a conta do Airbnb puder ser conectada de verdade (fluxo\nA0–A5): por enquanto confirmar apenas avisa. Nenhuma regra de negócio muda.",
    "source_path": "src/components/stakeholders/OwnerPropertiesPanel.tsx",
    "audience": [],
    "content_hash": "575f3ea76382878e3e435f4ca1f7c6d3"
  },
  {
    "doc_key": "rule:propertyBookingWindows",
    "kind": "rule",
    "title": "Regra — propertyBookingWindows",
    "content": "PRAZO DE DATAS DO(S) ANÚNCIO(S) de cada imóvel: o calendário de bloqueio só limita o FIM pela janela máxima de\nreservas (`maxDays`, em dias a partir de hoje); com mais de um anúncio (principal + gêmeos) vale o MAIOR máximo.\nA antecedência mínima do hóspede (`booking_lead_time`) NÃO se aplica ao bloqueio do anfitrião: `minDays` vai\nsempre `null`, e o início escolhível é hoje. Valor desconhecido = `null` (o calendário usa a janela padrão).",
    "source_path": "src/lib/manual-blocks.functions.ts",
    "audience": [],
    "content_hash": "7c8d8fbf85a0ba31b1b9aeb9ee5a3c56"
  },
  {
    "doc_key": "rule:PropertyCell",
    "kind": "rule",
    "title": "Regra — PropertyCell",
    "content": "REGRA GLOBAL (18/10/2026): proprietário + ícone de chat acima, título do\nanúncio em UMA linha com reticências (toque mostra o nome completo).",
    "source_path": "src/components/dashboard/CleaningDayDetail.tsx",
    "audience": [],
    "content_hash": "38a19d16b421bbbae8f3e6fed8deaf1a"
  },
  {
    "doc_key": "rule:propertyCityById",
    "kind": "rule",
    "title": "Regra — propertyCityById",
    "content": "Listas do Kanban, filtradas pelo botão \"Filtros\" (Período/Cidade/\nProprietário) — ver kanbanCheckinListQ/kanbanCheckoutListQ acima.\n`cleaningPendingPropIds` (bloqueio de check-in) continua vindo do\n`coRows`/`stayRows` de HOJE, de propósito: reflete o estado ATUAL do\nimóvel, não deve mudar só porque a pessoa navegou pra outro período no\nKanban.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "d836f92dfc9b771a74094215ed3616ad"
  },
  {
    "doc_key": "rule:PropertyConnectionRow",
    "kind": "rule",
    "title": "Regra — PropertyConnectionRow",
    "content": "SITUAÇÃO DA INTEGRAÇÃO DE UM IMÓVEL (Ativo / Inativo).\n\nDefinição oficial (13/10/2026): ATIVO = o imóvel foi marcado/habilitado no\nConciergeIA e tem anúncio conectado — linha em `property_listing_raw_data`\ncom `airbnb_listing_id` preenchido (mesma fonte de\n`getConnectedListingsInventory`, em `channex.functions.ts`). INATIVO = o\nimóvel existe, mas não está habilitado. Anúncios gêmeos pertencem ao MESMO\nimóvel físico e portanto compartilham o estado: aqui conta-se imóvel, não\nanúncio.\n\nA chave da IA (`airbnb_ai_enabled`) NÃO entra: ela só liga/pausa as\nrespostas automáticas; um imóvel com a IA desligada continua com a\nintegração ativa.\n\nUm ÚNICO lugar decide isso — as telas só leem o resultado.",
    "source_path": "src/lib/property-connection.ts",
    "audience": [],
    "content_hash": "2dfeed33a7b4f6e611a6439e6d8aff56"
  },
  {
    "doc_key": "rule:PropertyCover",
    "kind": "rule",
    "title": "Regra — PropertyCover",
    "content": "CABEÇALHO DE CAPA DO IMÓVEL (regra global, 02/12/2026 — 100% do SaaS: toda tela/janela de UM imóvel).\nMockup de referência: \"Instruções de Checkout\" (celular).\n\n · Foto do imóvel de ponta a ponta, centralizada, com cores originais e desfoque LEVE; degradê embaixo\n fundindo na cor do fundo.\n · Celular (tela cheia, `TELA_CHEIA_CLASS` + `sg-hero-top` na janela): a data dourada e o \"‹ Voltar\" ficam\n SOBRE a foto, nos mesmos lugares da página; logo abaixo o eyebrow do contexto, o título do imóvel em\n branco/negrito (1 linha, reticências) e o subtítulo curto (ex.: nome do proprietário).\n · Computador: a mesma capa no topo da janela, com o \"X\" de canto em véu escuro (`cover` no DialogContent).\n\nUso dentro de uma janela: `<DialogContent cover className={cn(..., \"sg-hero-top\", TELA_CHEIA_CLASS)}>`.\nUso numa página (fora de janela): `asPage` troca o título da janela por `<h1>` e o Voltar por `onBack`.",
    "source_path": "src/components/ds/PropertyCover.tsx",
    "audience": [],
    "content_hash": "ffad4ddc2a224400076bceab786424b5"
  },
  {
    "doc_key": "rule:PropertyIdInput",
    "kind": "rule",
    "title": "Regra — PropertyIdInput",
    "content": "PLAYBOOK DO IMÓVEL — leitura e gravação (21/10/2026).\n\nO Playbook é o cadastro do imóvel editado direto na tela: o valor dos campos\nmanuais é gravado nas MESMAS colunas/listas que o guia e a IA já leem — nada\né copiado para outro lugar. Só o que não tinha coluna (voltagem, lixo…), a\n\"Nota do anfitrião\" e as linhas criadas à mão vão para\n`property_playbook_entries`. O acesso é o do imóvel (`user_can_access_property`).",
    "source_path": "src/lib/playbook.functions.ts",
    "audience": [],
    "content_hash": "06c6709a551fcc7af7ae8b902b261ba2"
  },
  {
    "doc_key": "rule:PropertyMapsButton",
    "kind": "rule",
    "title": "Regra — PropertyMapsButton",
    "content": "O BOTÃO DO MAPS DOS CARDS — um componente só.\n\nRegra (17/09 e 23/09/2026, pedido explícito): \"todo e qualquer lugar que\ntiver o nome do anúncio do imóvel precisa, obrigatoriamente, carregar o\nnome do proprietário e o botão do maps que já implementamos\". O botão é\nSEMPRE este: \"Copiar Link do Maps\" / \"Copiar Endereço\" / \"Abrir App\", com\na garagem tendo prioridade sobre o endereço (logística).\n\nExtraído do `ArrivalCard` sem mudar nada (30/09/2026) porque o quadrante\n\"Acesso\" da chave do card de limpeza também mostra o nome do imóvel — e,\npela regra acima, precisa do MESMO botão, não de uma cópia que divergiria\nna primeira mudança.",
    "source_path": "src/components/dashboard/PropertyMapsButton.tsx",
    "audience": [],
    "content_hash": "c261854e7c3ac023696d0f4484bf7284"
  },
  {
    "doc_key": "rule:PropertyPhotoPeek",
    "kind": "rule",
    "title": "Regra — PropertyPhotoPeek",
    "content": "A FOTO DO IMÓVEL AO PASSAR O MOUSE (pedido explícito, 18/09/2026: \"ao\ncolocar o mouse acima do quadrante que mostra o nome do título, do\nproprietário, etc.. deve-se abrir um quadrado com a foto do imóvel pra\nfacilitar a vida do usuário.. isso também deve acontecer pelo celular ao\nclicar em cima desse quadrante\").\n\nÉ o MESMO `Popover` do resto do sistema, só com dois gatilhos: no\ncomputador ele abre ao passar o mouse e fecha ao sair; no celular, onde não\nexiste \"passar o mouse\", abre no toque e fecha no toque seguinte (ou ao\ntocar fora). Sem foto cadastrada o bloco continua sendo só texto — nada\nabre, para não prometer o que não existe.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "eed9c1ffc9557ff46914da16cb2354a2"
  },
  {
    "doc_key": "rule:PropertyPickRow",
    "kind": "rule",
    "title": "Regra — PropertyPickRow",
    "content": "CARTÃO DE IMÓVEL / RESERVA DA TRILHA — versão COMPACTA (mockups 0n e 0o,\naprovados em 23/10/2026; substitui o cartão alto dos mockups 1 e 2, que o\ncliente achou \"grosseiro\", com poluição visual):\n · foto vira miniatura quadrada de 52px com cantos arredondados;\n · título do imóvel em UMA linha (toque mostra o nome inteiro) e, à direita, o\n Maps de sempre — exceto na RESERVA (`hideMaps`, pedido explícito);\n · uma informação por linha, 11,5px: imóvel → cidade; reserva → hóspede\n \"- 22/10 → 25/10\" (período colado ao nome, mesma fonte e cor, sem ícone);\n · só o nome (sem rótulo) com o ícone verde de chat colado ao nome;\n · SEM bolinha de seleção: o cartão marcado ganha fundo rosa suave.\nCada cartão é uma `data-clip-row` (unidade da regra anticorte da lista).",
    "source_path": "src/components/dashboard/TrailParts.tsx",
    "audience": [],
    "content_hash": "206e4b950a437db505d521cd78a02b21"
  },
  {
    "doc_key": "rule:PropertyThumb",
    "kind": "rule",
    "title": "Regra — PropertyThumb",
    "content": "Quadradinho do imóvel: mostra a foto principal e, se ela não carregar (link expirado no\nAirbnb, por exemplo), tenta as próximas fotos da lista. Só cai para a casinha quando nenhuma\nfunciona ou não há foto. O tamanho e o raio vêm do `className`.",
    "source_path": "src/components/ui/property-thumb.tsx",
    "audience": [],
    "content_hash": "2c7616a1482c403ddd2f39ccbe4bfb3e"
  },
  {
    "doc_key": "rule:propertyTimeZoneOrNull",
    "kind": "rule",
    "title": "Regra — propertyTimeZoneOrNull",
    "content": "Igual a `propertyTimeZone`, mas SEM fuso padrão: devolve `null` quando nem a\ncidade nem o país casam com as tabelas acima. Usado onde um fuso presumido\nseria perigoso (ex.: liberação de credenciais do ConciergeIA Guest, que\nnega quando o fuso do imóvel não pode ser comprovado). `propertyTimeZone`\ncontinua igual para todo o resto do sistema.",
    "source_path": "src/lib/property-timezone.ts",
    "audience": [],
    "content_hash": "4e257133887b1bbc3d548ef079bb4229"
  },
  {
    "doc_key": "rule:PROVIDER_BLOCKED_STATUSES",
    "kind": "rule",
    "title": "Regra — PROVIDER_BLOCKED_STATUSES",
    "content": "H3-a (H1-N3): situações de cadastro que NÃO recebem limpeza: cancelado (inclusive a grafia antiga \"cancelado\", a\nmesma que a lista do quadro já esconde) e inativo. Estados de entrada (documentação, contrato, assinatura),\npausado e \"cancelando\" (cancelamento agendado, ainda vigente) seguem como antes.",
    "source_path": "src/lib/cleaning-assign.functions.ts",
    "audience": [],
    "content_hash": "0d56e6ac53fa760c62d5d25c0fd69ca4"
  },
  {
    "doc_key": "rule:ProviderConcludeDialog",
    "kind": "rule",
    "title": "Regra — ProviderConcludeDialog",
    "content": "\"CONCLUIR PENDÊNCIA\" DO PRESTADOR (mockups DECIDIR · C1, aprovados em 13/11/2026).\n\nQuem resolve na ponta (o prestador) não vê a parte financeira: diz se resolveu ou não, quanto quer\nreceber, como resolveu e anexa a prova. \"Resolvido\" deixa a pendência \"Aguardando aprovação\" — o\nanfitrião aprova na janela financeira, que mostra este relato no topo. Valor diferente do original\navisa que vai para aprovação interna. \"Não consegui\" pede o motivo, não tem valor e mantém a pendência\naberta no checklist do próximo checkout.",
    "source_path": "src/components/dashboard/ProviderConcludeDialog.tsx",
    "audience": [],
    "content_hash": "81fcee7628af5cf127bd0221a4ed3110"
  },
  {
    "doc_key": "rule:ProviderReportBlock",
    "kind": "rule",
    "title": "Regra — ProviderReportBlock",
    "content": "RELATO DO PRESTADOR (mockup DECIDIR · C1, proposta 2): bloco só de leitura no topo da janela do\nanfitrião — quem fez, quando, o resultado, o valor pedido (com o original riscado), como resolveu e\nos anexos. Em âmbar enquanto aguarda aprovação.",
    "source_path": "src/components/dashboard/TaskResolveDialog.tsx",
    "audience": [],
    "content_hash": "b8709a9ed776c0fd5ec230ac5a45de3f"
  },
  {
    "doc_key": "rule:PT_HINT",
    "kind": "rule",
    "title": "Regra — PT_HINT",
    "content": "TRADUTOR ÚNICO DE ERROS (25/09/2026 — pedido do cliente: \"absolutamente\ntodos os erros do sistema em uma frase clara em português\").\n\nQualquer erro (Supabase, Postgres, rede, validação, HTML de servidor fora do\nar, mensagens em inglês de bibliotecas) vira uma frase curta, orientativa e\nsem termos técnicos. Mensagens já escritas em português claro passam intactas.\n\nUsado em três camadas globais: servidor (middleware), toasts (sonner) e\ntelas de erro. Assim nenhuma mensagem crua chega ao usuário.",
    "source_path": "src/lib/friendly-error.ts",
    "audience": [],
    "content_hash": "ac0786c2a7dfcea30bc189576f4a95ae"
  },
  {
    "doc_key": "rule:PUBLIC_AMENITIES_SECTION_ID",
    "kind": "rule",
    "title": "Regra — PUBLIC_AMENITIES_SECTION_ID",
    "content": "COMODIDADES DO ANÚNCIO POR CATEGORIA (Fase 45, 12/12/2026): seção 3 do Dossiê (\"Wi-Fi, Comodidades &\nManuais\"). Lista as comodidades que o anúncio público mostra, agrupadas pelas categorias oficiais do\nAirbnb, cada item com o selo \"Público · Airbnb\". Somente leitura: sem editar e sem excluir (o anúncio é\nsoberano). Só exibição: não entra em `buildPlaybook`, então não muda o que a IA lê.",
    "source_path": "src/components/playbook/PublicAmenitiesBlock.tsx",
    "audience": [],
    "content_hash": "f26215d625eb7e4c97716649965b10ec"
  },
  {
    "doc_key": "rule:PUBLIC_NO_STORE",
    "kind": "rule",
    "title": "Regra — PUBLIC_NO_STORE",
    "content": "BLINDAGEM DAS RESPOSTAS DAS ROTAS PÚBLICAS (Fase 47, 13/12/2026).\n\nToda resposta de rota pública do guia/IA (`ia.turno`, `guest-push`, `guide-chat`, `guide-transcribe`,\n`place-photo`, `guide-chat-upload`, `guest-doc-upload`) sai com:\n - `Cache-Control: no-store, no-cache, must-revalidate`: nenhum proxy, CDN ou navegador guarda resposta de\n hóspede (conversa, inscrição de push, erro de acesso);\n - `X-Content-Type-Options: nosniff`: o navegador nunca \"adivinha\" o tipo e executa um corpo como script.\n\nExceção explícita: `cacheableSuccess` mantém o `Cache-Control` de uma resposta 2xx que já declara cache próprio\n(fotos de lugares em `place-photo`: são públicas, imutáveis e cada cópia a menos no cache gasta cota paga do\nGoogle). Erros dessas rotas continuam `no-store`.\n\nRespostas de acesso negado ao guia são padronizadas (anti-enumeração): guia inexistente, despublicado ou\nbloqueado por PIN devolvem o MESMO status e a MESMA frase, para que uma varredura não descubra quais slugs\nexistem.",
    "source_path": "src/lib/public-response-security.server.ts",
    "audience": [],
    "content_hash": "f39409e1f8126dca988daae04e0185bc"
  },
  {
    "doc_key": "rule:PUBLIC_RATE_PURGE_AT",
    "kind": "rule",
    "title": "Regra — PUBLIC_RATE_PURGE_AT",
    "content": "Teto de memória do limitador (Fase 4, 08/12/2026). Workers de vida longa acumulavam até 10.000 chaves\nantes de qualquer limpeza. Agora, passando de `PUBLIC_RATE_PURGE_AT` chaves, o mapa é varrido e as janelas\nvencidas (`resetAt <= now`) saem na mesma passada. A varredura tem custo linear, por isso só roda quando um\nbucket NOVO entra; chaves já existentes e dentro da janela não pagam nada.",
    "source_path": "src/lib/public-rate-limit.server.ts",
    "audience": [],
    "content_hash": "817a304dd7441a86e73fc3343d9d8151"
  },
  {
    "doc_key": "rule:publicPropertyPatch",
    "kind": "rule",
    "title": "Regra — publicPropertyPatch",
    "content": "Complemento do anúncio público aos campos nativos do imóvel (PURO, testável).\nSó preenche o que está vazio (coordenadas, instruções de saída, Wi-Fi) e só troca a galeria\nquando ela está vazia ou é inteira do Airbnb — fotos enviadas pelo usuário nunca são apagadas.\nA API do anfitrião, quando trouxe o mesmo campo (`patch`), sempre prevalece.",
    "source_path": "src/lib/channex-listing.server.ts",
    "audience": [],
    "content_hash": "ad59968fddb73dcdb7e46d0ca92e38c1"
  },
  {
    "doc_key": "rule:pushCalendar",
    "kind": "rule",
    "title": "Regra — pushCalendar",
    "content": "Calendário (disponibilidade, bloqueios, preço): SOMENTE IMPORTAÇÃO (decisão do anfitrião,\n17/10/2026). O sistema guarda o calendário da plataforma como está (`calendar-import.server.ts`)\ne não trava o calendário do anfitrião no Airbnb.",
    "source_path": "src/lib/listing-writeback.server.ts",
    "audience": [],
    "content_hash": "674203c7f3348313684031d71f9fe2ef"
  },
  {
    "doc_key": "rule:PushNotificationBanner",
    "kind": "rule",
    "title": "Regra — PushNotificationBanner",
    "content": "O AVISO É CURTO, E CONTINUA CURTO (11/09/2026).\n\nTentei transformá-lo num cartão com passo a passo quando o navegador\nbloqueia o site. O cliente cortou na hora, e com razão: \"aquele banner\ncurto, bonito... agora você colocou algo extremamente grande\". Um aviso no\ntopo do painel é um convite, não um manual.\n\nEntão a forma é a de sempre: título, uma linha, Ativar e Agora não. O caso\ndo site bloqueado — em que nenhum código do mundo reabre a permissão — vira\num aviso de texto e some, como qualquer outro erro.\n\nA melhoria que ficou é INVISÍVEL, que é como ela deveria ter sido desde o\ncomeço: o app escuta a permissão mudar. Quem libera nas configurações do\nnavegador e volta encontra a notificação JÁ ativada e o aviso sumido, sem\napertar nada de novo.",
    "source_path": "src/components/PushNotificationBanner.tsx",
    "audience": [],
    "content_hash": "1703644ed9d6de8b36b6deb3e44a8a49"
  },
  {
    "doc_key": "rule:pushToProvider",
    "kind": "rule",
    "title": "Regra — pushToProvider",
    "content": "Aviso por push ao prestador escolhido (02/10/2026: \"tem que ir para os\nenvolvidos\"). Nunca derruba a criação: falhou, a limpeza já está gravada.\nDevolve se alguém foi de fato avisado — a tela conta para quem criou.",
    "source_path": "src/lib/manual-cleaning.functions.ts",
    "audience": [],
    "content_hash": "4d1258475c664c095e1ef2427be5f64b"
  },
  {
    "doc_key": "rule:q",
    "kind": "rule",
    "title": "Regra — q",
    "content": "Descrição do formato, para o prompt (B2 compõe). Gerada a partir das MESMAS constantes do parser\n(estratégias, relações, urgências, capacidades, marcador, limites): texto e parser não divergem.",
    "source_path": "src/lib/guest-ai/orchestrator/decision.ts",
    "audience": [],
    "content_hash": "5e0f19030a8eda081656abe54a50ce71"
  },
  {
    "doc_key": "rule:QUESTIONS",
    "kind": "rule",
    "title": "Regra — QUESTIONS",
    "content": "\"NOVA LIMPEZA\" — o \"+\" ao lado de Filtros e o quadrante em perguntas\n(mockup \"Nova limpeza em perguntas · v2.1\", aprovado 02/10/2026).\n\nPor que é assim:\n · O cliente recusou a primeira versão (uma lista de campos) e pediu\n \"campos de perguntas... mais clean, mais bonito\": virou uma trilha de\n seis perguntas, UMA aberta por vez. A respondida recolhe, ganha o check\n verde e mostra a resposta; tocar nela reabre para trocar.\n · A trilha usa o mesmo desenho do passo a passo do quadrante \"Acesso\"\n (círculo de 22px + fio), para não nascer uma linguagem visual nova.\n · Casca, folga lateral e distância do botão são as dos Filtros\n (`FILTER_PANEL_CLASS`, 300px). Véu com desfoque, limite de 75% da altura\n e anti-corte vêm do `PopoverContent` base.\n · \"Clique ao fundo retorna à página anterior\": com o aviso \"Já existe uma\n limpeza\" aberto, tocar fora VOLTA para a trilha em vez de fechar.\n · RETICÊNCIAS, NUNCA QUEBRA (pedido explícito, 02/10/2026, duas vezes no\n mesmo mockup): o campo de busca e os atalhos de data ficam sempre em uma\n linha; o que não cabe corta com \"…\".\n · \"Criar limpeza\" só acende com as seis respostas dadas.\n · O valor nasce com o preço do tipo escolhido e acompanha a troca de tipo\n — a menos que já tenha sido alterado à mão, aí ele é respeitado.\n · O \"+\" só aparece para quem pode criar (ver `manual-cleaning.functions.ts`).\n\nABA SERVIÇOS (23/10/2026): quem abre esta trilha, ali, é a janela \"Sobre o\nque é a situação?\" — escolher \"Limpeza\" cai no passo 1 daqui. Por isso o\npainel também aceita ser CONTROLADO de fora (`ManualCleaningHost`), sem o\ngatilho \"+\" próprio.",
    "source_path": "src/components/dashboard/ManualCleaningButton.tsx",
    "audience": [],
    "content_hash": "87e22f2444c5c28842f95bc8c78eb155"
  },
  {
    "doc_key": "rule:QueueOrderItem",
    "kind": "rule",
    "title": "Regra — QueueOrderItem",
    "content": "ORDEM DA FILA DE AVISOS DO HÓSPEDE (mockup \"Playbook atual\" aprovado, 27/10/2026).\n\nQuando mais de um hóspede aguarda atendimento, os avisos formam um LEQUE ao redor do\nbotão da IA, ordenado pelo CHECK-IN MAIS PRÓXIMO: o topo do arco é a estadia mais\npróxima; seguindo para a esquerda vêm as seguintes; o que não cabe vira \"+N\".\n\nRegras (puras, sem rede):\n · estadia que já começou (check-in hoje ou no passado, checkout ainda não passou)\n conta como a mais próxima — quem está hospedado e precisa de ajuda vem primeiro;\n · depois, check-ins futuros do mais próximo para o mais distante;\n · sem data de check-in vai para o fim;\n · empate: o aviso mais antigo primeiro (quem esperou mais).",
    "source_path": "src/lib/handoff-queue-order.ts",
    "audience": [],
    "content_hash": "293c20c7086abf71d1d46589777cacfa"
  },
  {
    "doc_key": "rule:QuickChatItem",
    "kind": "rule",
    "title": "Regra — QuickChatItem",
    "content": "AVISO FLUTUANTE DO HÓSPEDE (mockup \"Playbook atual\" aprovado, 27/10/2026 — Proposta A).\n\nSubstitui o balão de 24/10/2026. Conversa transferida para humano NÃO abre a janela\ninteira do Atendimento: surge um CARTÃO ANCORADO NO BOTÃO DA IA (com bico apontando\npara ele), mais estreito que a tela, com nome, canal, imóvel, período da estadia,\no motivo em até 3 linhas e a ação clara (\"Responder\" / \"Depois\").\n\n · Um hóspede: cartão logo acima do botão, etiqueta \"Precisa de atendimento\".\n · Mais de um: LEQUE ao redor do botão, ordenado pelo CHECK-IN MAIS PRÓXIMO\n (`handoff-queue-order.ts`). O topo do arco é a estadia mais próxima, com o cartão\n aberto; seguindo para a esquerda, as próximas (até 3 avatares) e, se houver mais,\n um \"+N\". Tocar num avatar traz o cartão daquele hóspede. O contador do botão\n mostra o total.\n · \"Responder\" abre o mini-chat no mesmo lugar (lê e responde sem sair da tela);\n \"Abrir completo\" leva à janela inteira, que segue igual.\n · NUNCA ESCONDIDO (29/10/2026): se o botão foi arrastado para o alto e o cartão (ou o\n mini-chat) não cabe acima dele, tudo abre do LADO OPOSTO — abaixo do botão, com o\n bico e o arco do leque espelhados.\n · O \"X\" é o X de canto padrão das janelas e dispensa o aviso (o chamado continua na\n fila e no contador do botão). \"Depois\" dispensa só o hóspede do cartão e, no leque,\n passa ao próximo da fila.",
    "source_path": "src/components/handoff/QuickChatBubbles.tsx",
    "audience": [],
    "content_hash": "4e477018b9262df3945ffb89129d7fae"
  },
  {
    "doc_key": "rule:RATE_WINDOW_MS",
    "kind": "rule",
    "title": "Regra — RATE_WINDOW_MS",
    "content": "Freio simples por origem: o endpoint é público (o hóspede não tem login),\nentão limitamos a quantidade de lotes por minuto para que ninguém consiga\ninflar a trilha de auditoria.",
    "source_path": "src/lib/trail.functions.ts",
    "audience": [],
    "content_hash": "7165923d3017b91ea79fb6a16843344d"
  },
  {
    "doc_key": "rule:RAW_MESSAGE_META_SELECT",
    "kind": "rule",
    "title": "Regra — RAW_MESSAGE_META_SELECT",
    "content": "Metadados de um webhook bruto de mensagem do Airbnb (`channex_raw_records`, `webhook:message`).\nSó caminhos JSON escalares: NUNCA o `payload` inteiro (que contém o texto da mensagem).",
    "source_path": "src/lib/guest-ai/data/projections.ts",
    "audience": [],
    "content_hash": "7f6d7b5c3f8bdb500334401323f5a550"
  },
  {
    "doc_key": "rule:READ_NAME",
    "kind": "rule",
    "title": "Regra — READ_NAME",
    "content": "Leitura pelo NOME da função (o método HTTP não serve: há leituras em POST e\nao menos uma gravação em GET, `backfillPropertyCoords`). Efeitos automáticos\ndentro de leituras (semear categorias padrão, encerrar conversas paradas,\ncache) não são ações de alguém e não entram.",
    "source_path": "src/lib/audit-fn-middleware.ts",
    "audience": [],
    "content_hash": "65ab4c04a2f2aa81981089932643064d"
  },
  {
    "doc_key": "rule:readOpsSignals",
    "kind": "rule",
    "title": "Regra — readOpsSignals",
    "content": "Extrai os sinais operacionais do turno corrente e diz POR QUE não houve sinal (auditoria). Nunca lança.\nO prazo da chamada é o menor entre o do extrator (8 s), o que resta da geração e o teto do Gateway.",
    "source_path": "src/lib/guest-ai/turn/ops-extractor.server.ts",
    "audience": [],
    "content_hash": "b3b40bd696b38156b2c14fc149c35787"
  },
  {
    "doc_key": "rule:readSendBarrierState",
    "kind": "rule",
    "title": "Regra — readSendBarrierState",
    "content": "Lê o que a barreira precisa: mensagens mais novas que o gatilho, estado da conversa e pausa vigente.\n`admin` e `resolvePause` vêm do canal (este módulo não importa banco). Falha de leitura devolve `null` no campo\ncorrespondente: a barreira trata como estado incerto, NUNCA como \"livre\".",
    "source_path": "src/lib/guest-ai/send-barrier.ts",
    "audience": [],
    "content_hash": "3ecd4241522ae27e503d85b047158873"
  },
  {
    "doc_key": "rule:readStoredGuideTheme",
    "kind": "rule",
    "title": "Regra — readStoredGuideTheme",
    "content": "Tema do guia escolhido pelo visitante (salvo por guia em `guide-theme:<slug>`). Navegação privada ou\nnavegador restrito lança `SecurityError` só de ler o localStorage: nesse caso vale o tema do anfitrião.",
    "source_path": "src/lib/guide-theme.ts",
    "audience": [],
    "content_hash": "8239af3e48e5c170ac398b2a916ee438"
  },
  {
    "doc_key": "rule:REARM_MIN_FILLED_STREAK",
    "kind": "rule",
    "title": "Regra — REARM_MIN_FILLED_STREAK",
    "content": "HISTERESE DO REALERTA (04/12/2026). A Channex alterna: a primeira revisão de uma reserva nova chega com `notes` e\n`raw_message` preenchidos e a seguinte, segundos depois, mascarada. Zerar `alerted_at` no primeiro \"preenchido\"\nreabria o alerta a cada reserva nova (15 alertas de 3 campos em 2 dias). Agora o alerta só é rearmado quando o\ncampo volta ESTÁVEL: pelo menos `REARM_MIN_FILLED_STREAK` revisões seguidas preenchido E pelo menos\n`REARM_MIN_HOURS` desde o alerta. Oscilação curta nunca gera alerta novo.",
    "source_path": "src/lib/channex-schema-sentinel.ts",
    "audience": [],
    "content_hash": "3047a92ead94c638919a08b304e16558"
  },
  {
    "doc_key": "rule:ReasoningEffort",
    "kind": "rule",
    "title": "Regra — ReasoningEffort",
    "content": "Quanto a IA pensa antes de responder — política única das duas IAs.\n\nPedido explícito (07/09/2026): \"quero que ela seja altamente inteligente,\ncomo se o usuário estivesse conversando com o ChatGPT, com o Gemini\".\n\nO QUE ESTAVA ERRADO\n\nOs dois agentes rodavam com `reasoningEffort: \"low\"` em praticamente toda\nconversa — o atendimento só subia para \"medium\" quando a mensagem era urgente\nou arriscada, e o assistente do painel estava fixo em \"low\". Num modelo de\nraciocínio, \"low\" não é uma economia inofensiva: é a diferença entre pensar\nno problema e responder de bate-pronto. Era o que fazia as respostas\nparecerem rasas mesmo com todo o contexto certo na mão — não faltava\ninformação, faltava pensar.\n\nO QUE MUDA (19/09/2026 — pedido: \"a IA SEMPRE com o máximo esforço, mas com\npoder de decisão para reduzir quando achar pertinente\")\n\nO padrão passa a ser o TOPO (\"max\"). A redução é a exceção, e só acontece\nquando a própria mensagem não deixa dúvida de que não há o que pensar.\n\nCALIBRAGEM DE CUSTO (21/09/2026 — o app sozinho consumiu 303 chamadas e ~56\ncréditos num único dia, a maior parte em raciocínio máximo sobre mensagens\nque não pediam nada disso)\n\nA escada continua a mesma; o que muda é o degrau de cada tipo de mensagem:\n\n · max — tudo que DECIDE, GRAVA ou JULGA: ação, dinheiro, hóspede,\n cancelamento, comparação, texto longo, várias perguntas, risco.\n · high — pergunta informativa comum (\"como faço para anexar um vídeo?\").…",
    "source_path": "src/lib/assistant/reasoning.ts",
    "audience": [],
    "content_hash": "a2f7622e03a2724904adfd3a22c050fa"
  },
  {
    "doc_key": "rule:reasoningFor",
    "kind": "rule",
    "title": "Regra — reasoningFor",
    "content": "Decide o esforço para uma mensagem. O padrão é o máximo; só reduz quando a\nmensagem é comprovadamente trivial ou uma consulta pontual de um dado.\n\n`isAction` cobre o caso em que a pessoa está mandando o sistema FAZER algo:\nali nunca reduzimos, porque interpretar errado grava dado errado.",
    "source_path": "src/lib/assistant/reasoning.ts",
    "audience": [],
    "content_hash": "83e57214fa6918d1539c3c55d1329589"
  },
  {
    "doc_key": "rule:RECEITA_FIELDS",
    "kind": "rule",
    "title": "Regra — RECEITA_FIELDS",
    "content": "Campos que a consulta preenche (e, quando vêm preenchidos, bloqueia). O nome fantasia fica de fora: é o nome comercial de exibição e o titular pode ajustá-lo. A inscrição municipal nunca vem da Receita.",
    "source_path": "src/lib/company-profile.shared.ts",
    "audience": [],
    "content_hash": "82e845bf98eddff68157b370a6430511"
  },
  {
    "doc_key": "rule:receitaCompanyLookup",
    "kind": "rule",
    "title": "Regra — receitaCompanyLookup",
    "content": "Consulta o CNPJ na Receita (BrasilAPI) e monta os campos + quais ficam bloqueados. É a MESMA consulta usada no\nPerfil e na chave \"É Empresa (CNPJ)\" de proprietários e prestadores (regra de 02/12/2026).",
    "source_path": "src/lib/company-profile.functions.ts",
    "audience": [],
    "content_hash": "d13d0734844302f4e7cce6c93f12569b"
  },
  {
    "doc_key": "rule:RECOMMENDATION_PUBLIC_COLUMNS",
    "kind": "rule",
    "title": "Regra — RECOMMENDATION_PUBLIC_COLUMNS",
    "content": "Recomendações \"Aqui pertinho\" do guia (Google Maps / Google Meu Negócio é a fonte da verdade). FORA de\npropósito: `distance_text`, `image_url`, `place_id`, `last_synced_at`. `distance_meters`, `walk_minutes` e\n`drive_minutes` só são usados quando `distance_kind = 'route'` (trajeto medido pelo servidor no Google Maps;\nPilar 2, 06/11/2026) — com qualquer outra procedência a IA não recebe distância nem tempo.",
    "source_path": "src/lib/guest-ai/data/projections.ts",
    "audience": [],
    "content_hash": "465c2c8cc4daa796dd29dbc2d9edfd0f"
  },
  {
    "doc_key": "rule:ReconcileContext",
    "kind": "rule",
    "title": "Regra — ReconcileContext",
    "content": "Contexto FACTUAL do turno (Etapa 2.1A, 06/12/2026) para a regra 5. Só o que o SISTEMA apurou: o calendário do\nturno e quantos dossiês candidatos foram compostos. Nada vem do modelo. Omitido ⇒ a regra 5 não roda\n(compatibilidade retroativa: `reconcileDecision(d)` continua se comportando como antes).",
    "source_path": "src/lib/guest-ai/validation/reconcile.ts",
    "audience": [],
    "content_hash": "652134dec458e8f09478293f62bfe2a3"
  },
  {
    "doc_key": "rule:ReconcileOptions",
    "kind": "rule",
    "title": "Regra — ReconcileOptions",
    "content": "H3-a (H3-N2, 07/12/2026) — quem grava a reconciliação.\n\nAs duas rotinas abaixo são MANUTENÇÃO automática do quadro (ninguém clicou em nada), mas rodavam com a sessão de\nquem abria o painel: a escrita dependia da RLS de escrita do funil (que a H3-b vai endurecer) e o histórico da\nreserva (`reservation_events`, gatilho `log_reservation_event` com `auth.uid()`) atribuía a mudança a esse\nusuário. Agora, com `writer` (o client de serviço), a divisão é:\n - `supabase` (client da SESSÃO) só LÊ as reservas. A RLS dele (`user_can_access_property`) é a prova de escopo:\n os imóveis tocados são só os das reservas que ESSE usuário enxerga. Um `propertyIds` arbitrário vindo do\n navegador não amplia nada (o que ele não vê não volta da leitura);\n - cada imóvel desse escopo é CONFIRMADO com `user_can_access_property(viewerId, imóvel)` pela sessão (a mesma\n regra da RLS de escrita do funil). Sem isso, o admin SaaS — que LÊ todas as reservas (\"SaaS admin reads all\")\n mas antes não gravava fora das contas dele — passaria a reconciliar qualquer conta. Falha na confirmação = lança\n (o chamador registra e o painel segue só lendo);\n - `writer` lê e grava `guest_arrival_status` SEMPRE filtrado por esses imóveis e pelas reservas lidas.\nO autor gravado passa a ser o de rotina interna (\"Sistema\", `actor_id` nulo), o mesmo das demais rotinas de\nservice role (sincronização, saída automática). `conciergeia.internal_actor` NÃO se aplica: ele existe para as\nautorizações formais (credenciais, late checkout) feitas em nome de um humano, colunas que estas rotinas não\ntocam.…",
    "source_path": "src/lib/stay-reconciliation.server.ts",
    "audience": [],
    "content_hash": "edafa0926ef9e678453ac2b8200c3bec"
  },
  {
    "doc_key": "rule:reconcilePostponedCheckouts",
    "kind": "rule",
    "title": "Regra — reconcilePostponedCheckouts",
    "content": "SAÍDA ADIADA COM PREVISÃO VELHA (05/10/2026, caso LF001).\n\nO hóspede (ou a equipe) deu uma previsão de saída para a data que a reserva\ntinha na época; depois o calendário empurrou a saída para frente. A previsão\nficou velha, mas a saída automática confirmou a saída no dia antigo e a\nestadia foi encerrada — o card ficou na Fila de Limpeza com a reserva ainda\nem curso.\n\nReconhece a previsão velha por `arrival_date_base` (a data da reserva sobre\na qual ela foi dada) diferente da data atual da reserva. Nesse caso, e só\nenquanto a limpeza não foi feita nem a etapa concluída: limpa a previsão de\nDATA (o horário continua), reabre a saída e reabre a chegada encerrada —\no card volta para \"Em estadia\". É a mesma regra da \"saída adiada\" do sync\ndo calendário, mas independe de quando o sync rodou.",
    "source_path": "src/lib/stay-reconciliation.server.ts",
    "audience": [],
    "content_hash": "3f9adba76ea625f296ef83177c90a89a"
  },
  {
    "doc_key": "rule:RECORD_RESTORE_COLUMNS",
    "kind": "rule",
    "title": "Regra — RECORD_RESTORE_COLUMNS",
    "content": "Remove um registro (e o arquivo do storage, se houver). A pendência\ngerada NÃO é apagada junto: ela pode já estar em andamento com outra\npessoa: quem quiser encerrá-la faz isso na tela de Pendências.\n\nDESFAZER (17/09/2026): com `keepFile`, o arquivo fica no storage durante\nos 5s do botão \"Desfazer\" e a linha apagada volta para o cliente. Se a\npessoa desfizer, `restoreReservationRecord` recoloca a linha; se não, o\nregistro segue para a lixeira de 30 dias e o cron `purge-record-trash`\napaga o arquivo de vez.",
    "source_path": "src/lib/reservation-records.functions.ts",
    "audience": [],
    "content_hash": "59ab6ea1004665151630cc5acb307d28"
  },
  {
    "doc_key": "rule:RECORD_TITLE_MAX",
    "kind": "rule",
    "title": "Regra — RECORD_TITLE_MAX",
    "content": "TÍTULO + DESCRIÇÃO em um campo só.\n\nO banco tem `body` e mais nada. A regra da casa (10/09/2026) é que todo\nregistro tenha um título curto e uma descrição, e a página principal mostre\no TÍTULO — nunca o nome do arquivo. Guardamos os dois no mesmo `body`, com\no título na primeira linha, que é exatamente como a leitura já funciona.",
    "source_path": "src/lib/reservation-records.functions.ts",
    "audience": [],
    "content_hash": "df641bb81f7c32ac1675b5782d443770"
  },
  {
    "doc_key": "rule:recordAssistantAction",
    "kind": "rule",
    "title": "Regra — recordAssistantAction",
    "content": "Registra no histórico que uma ação foi EXECUTADA.\n\nSem isto, \"todas as decisões\" não se sustentava: o cartão de confirmação era\num objeto de tela: sumia ao confirmar e não deixava rastro nenhum na\nconversa. Depois de recarregar, a pergunta \"isso chegou a ser feito?\" não\ntinha resposta ali dentro — e com a confirmação automática ligada nem cartão\nexiste para ver.\n\nVira uma mensagem do assistente com `meta.executedAction`, na mesma thread.\nFica no histórico como qualquer outra, para sempre.",
    "source_path": "src/lib/assistant.functions.ts",
    "audience": [],
    "content_hash": "20ddcef6f60560e7ea8f0e5b6257eef1"
  },
  {
    "doc_key": "rule:RecordComposer",
    "kind": "rule",
    "title": "Regra — RecordComposer",
    "content": "CAMPO ÚNICO do modal \"Registros da reserva\" (board de 08/11/2026).\n - Texto: um campo só, que cresce para baixo conforme o texto (até ~6 linhas, depois rola por dentro).\n Enter envia; Shift+Enter quebra a linha.\n - Microfone DENTRO do campo, ao lado do enviar (só ícone, sem fundo): segurar para gravar (ponto vermelho,\n tempo e \"deslize para cancelar\"); ao soltar, o áudio fica no campo para ouvir antes de enviar\n (lixeira, play, onda e duração). Igual ao WhatsApp.\n - Enviar: só ícone, cinza sem conteúdo e com o gradiente quando há texto ou áudio.\nQuem decide o que acontece depois (categoria → Nova situação) é o pai, por `onSubmitText`/`onSubmitAudio`.",
    "source_path": "src/components/records/RecordComposer.tsx",
    "audience": [],
    "content_hash": "76cf57fb251d6aea266567f264393654"
  },
  {
    "doc_key": "rule:RecordEditDialog",
    "kind": "rule",
    "title": "Regra — RecordEditDialog",
    "content": "Editar a situação (decisão 20/09/2026): o menu não fatia mais o registro\n— ou se EDITA (texto + mídias: apagar as que já estão lá e acrescentar\nnovas), ou se EXCLUI o registro inteiro.",
    "source_path": "src/components/dashboard/ReservationRecords.tsx",
    "audience": [],
    "content_hash": "88f59d5955f02d695b5abfa94fe188d5"
  },
  {
    "doc_key": "rule:RecordMediaSquare",
    "kind": "rule",
    "title": "Regra — RecordMediaSquare",
    "content": "QUADRADO DA MÍDIA (mockup aprovado, 01/11/2026). A mídia do registro vira um quadrado pequeno à\nesquerda do título e da descrição; tocar nele abre SÓ a mídia, no visualizador (`MediaLightbox`) —\nnão a tela inteira. Com mais de uma mídia elas aparecem em CASCATA (quadrados menores e mais\napagados atrás do primeiro) e uma pílula \"+N\" diz quantas há além da primeira. Registro sem mídia\nNÃO ganha quadrado: o texto ocupa a largura toda do cartão.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "86932e4e165059ff4f10b61ab93b7e07"
  },
  {
    "doc_key": "rule:recordOpsNoAdvance",
    "kind": "rule",
    "title": "Regra — recordOpsNoAdvance",
    "content": "OBSERVABILIDADE TOTAL (14/11/2026): quando o leitor dos bastidores avaliou o turno e NÃO avançou nenhum card\n(sem sinal, leitura falha, prazo, orçamento…), o motivo exato fica em `guest_ai_ops_actions` (`refused` +\ncódigo `reader_*`). A linha é sobre o card que ainda está pendente: o de entrada (antes/durante a estadia) ou,\nnão havendo, o de saída. Sem card pendente não há o que avançar ⇒ não grava (limita o volume). Nunca lança.\nA chave é mensagem + ação; se a ação já foi registrada por outro caminho no mesmo turno, o banco devolve\n`exists` e nada é sobrescrito.",
    "source_path": "src/lib/guest-ai/ops/executor.server.ts",
    "audience": [],
    "content_hash": "83f1cc2dcd4442139b30c23217db6308"
  },
  {
    "doc_key": "rule:recordPropertyActivation",
    "kind": "rule",
    "title": "Regra — recordPropertyActivation",
    "content": "Registra a ativação de uma unidade. Com `ctx.chargeCents > 0` cobra na hora (fatura avulsa da unidade).\nIdempotente: unidade com ativação aberta não é registrada de novo.",
    "source_path": "src/lib/billing/property-activation.server.ts",
    "audience": [],
    "content_hash": "9295f36ce53431f5106a0dcd2b6e90f7"
  },
  {
    "doc_key": "rule:recordPropertyDeactivation",
    "kind": "rule",
    "title": "Regra — recordPropertyDeactivation",
    "content": "Registra a desativação da última ativação aberta da unidade e estorna quando elegível (garantia de 7 dias\nna 1ª ativação). Estorno pedido à Stripe ANTES de gravar; falha da Stripe lança (a fila refaz).",
    "source_path": "src/lib/billing/property-activation.server.ts",
    "audience": [],
    "content_hash": "1a9516ad6aff5fa4252034ddc7639a04"
  },
  {
    "doc_key": "rule:recordRegionalUse",
    "kind": "rule",
    "title": "Regra — recordRegionalUse",
    "content": "Conversa em que a resposta da IA se apoiou numa situação regional ativa (o item citado do Documento Vivo).\nAlimenta o \"usada em N conversas\" da faixa com dado real; sem duplicar a mesma conversa. Nunca lança.",
    "source_path": "src/lib/regional-suggest.server.ts",
    "audience": [],
    "content_hash": "251c30337b63db0084c9a11f6bfba891"
  },
  {
    "doc_key": "rule:records",
    "kind": "rule",
    "title": "Regra — records",
    "content": "TODO REGISTRO CHEGA COM `media` — nem que seja uma lista de um.\n\nA aba quebrou em produção (10/09/2026) porque o servidor respondeu com o\nformato ANTIGO, de antes das situações com várias mídias, enquanto a tela\njá era a nova: `record.media.length` num `undefined` derruba a página\ninteira no ErrorComponent da raiz. Normalizar aqui, na porta de entrada,\né mais barato e mais seguro do que espalhar `?.` por toda a tela — e a\ntela volta a funcionar sozinha assim que o servidor alcançar.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "d1bb45e5f60645dbd78794a022740cc7"
  },
  {
    "doc_key": "rule:RecordsFiltersButton",
    "kind": "rule",
    "title": "Regra — RecordsFiltersButton",
    "content": "FILTRO ÚNICO (pedido explícito): os dois seletores que viviam soltos abaixo\ndos contadores — agrupar e período — mudaram-se para DENTRO deste botão,\njunto com proprietário e imóvel. Uma faixa horizontal inteira de controles\nsome da tela, e o lugar do filtro passa a ser o mesmo das outras páginas:\no quadrado ao lado do título.\n\nA mecânica é a MESMA do `CalendarFiltersButton`: um resumo com uma linha\npor filtro (rótulo à esquerda, valor atual à direita) e uma tela interna\npara cada um, com \"voltar\" no topo. Nada de menu-dentro-de-menu.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "640ff124c5e3c649ef223f4f69769c0c"
  },
  {
    "doc_key": "rule:RecordTextEditor",
    "kind": "rule",
    "title": "Regra — RecordTextEditor",
    "content": "EDITAR O TEXTO DE UM REGISTRO JÁ GRAVADO.\n\nDecisão do cliente (10/09/2026): \"pode manter 'Sem título informado', mas\ncom a possibilidade do usuário/prestador editar posteriormente\". Os mesmos\ndois campos da folha da situação, com o mesmo microfone — quem registrou\nfalando não tem por que ter de digitar para corrigir.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "2946b906bda28e9b1f75ac33d5ac658e"
  },
  {
    "doc_key": "rule:RecordTree",
    "kind": "rule",
    "title": "Regra — RecordTree",
    "content": "Os registros de um imóvel aberto, ligados à foto dele por linhas finas (a \"árvore\"): todas saem 5px\nacima do primeiro card, logo abaixo da foto do imóvel, descem e fazem a curva (raio 12px) até um ponto\nencostado na lateral do card. O ramo do registro aberto fica um tom mais forte. As posições vêm da medida\nreal dos cards, então a linha acompanha o registro aberto, que é mais alto.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "a4a1ef0e7d8b06f6528b7c69ac11a16f"
  },
  {
    "doc_key": "rule:refreshListingFromAirbnb",
    "kind": "rule",
    "title": "Regra — refreshListingFromAirbnb",
    "content": "\"Atualizar anúncio\": lê o anúncio no Airbnb (via Channex, somente leitura) e SUBSTITUI\nintegralmente nome, horários, capacidade, descrição, comodidades e fatos da IA do imóvel.\nNunca envia ARI/preço.",
    "source_path": "src/lib/airbnb-account.functions.ts",
    "audience": [],
    "content_hash": "5715ea4cf669618ce262741134584971"
  },
  {
    "doc_key": "rule:refreshStaleAirbnbListings",
    "kind": "rule",
    "title": "Regra — refreshStaleAirbnbListings",
    "content": "Compara o anúncio público (via Firecrawl) com o que está salvo e aplica\n só o que de fato mudou. Chamada uma vez por dia por\n `/api/public/cron/refresh-airbnb-listings` (agendado no pg_cron — ver\n migration correspondente) — mesmo mecanismo de leitura do botão manual\n \"Importar\" (scrapeAirbnbListing), só que percorrendo sozinho todos os\n imóveis com um link do Airbnb cadastrado, dos menos verificados\n recentemente pra frente, e aplicando a mudança direto (sem precisar de\n alguém clicar \"Salvar\"). Cada imóvel grava seu próprio horário/erro da\n última tentativa em `airbnb_listing_last_synced_at`/`_last_error`, e um\n resumo em português do que mudou em `airbnb_listing_last_sync_note`\n (nulo quando a checagem não achou nada novo).\n\n Também compara, campo a campo, o resultado de hoje com o que já estava\n salvo: se um campo que tinha conteúdo (principalmente os \"ampliados\",\n que dependem de cliques simulados em botões que o Airbnb pode mudar sem\n aviso — ver AIRBNB_EXPAND_ACTIONS) vier vazio numa leitura que não deu\n erro, isso é registrado como possível falha silenciosa. No fim da\n varredura, se algum imóvel apresentou isso, um único push é enviado aos\n admins do SaaS (notifySaasAdmins) resumindo o que sumiu — pedido do\n cliente em 03/09/2026 pra não deixar essas quebras passarem batido.",
    "source_path": "src/lib/airbnb.functions.ts",
    "audience": [],
    "content_hash": "64c0ef8e90979566cdb9350608f54067"
  },
  {
    "doc_key": "rule:refusalCodeWithReason",
    "kind": "rule",
    "title": "Regra — refusalCodeWithReason",
    "content": "Bloqueio estrutural/semântico grava QUAL regra barrou (09/11/2026: 3 mensagens simples foram barradas e o motivo\nnão ficava registrado). O código continua casando com o CHECK do banco (`^[a-z][a-z0-9_]{0,63}$`), sem migration.",
    "source_path": "src/lib/guest-ai/turn/generate.server.ts",
    "audience": [],
    "content_hash": "5685241ed50129e76deb200b69bc365a"
  },
  {
    "doc_key": "rule:refuseWebQuery",
    "kind": "rule",
    "title": "Regra — refuseWebQuery",
    "content": "A consulta pode sair para o buscador? Pura. `null` = pode. Termos privados com menos de 3 letras são ignorados\n(não identificam ninguém e travariam buscas comuns).",
    "source_path": "src/lib/guest-ai/tools/web-search.ts",
    "audience": [],
    "content_hash": "28c404cd77b4de539b3a894d9c70d63a"
  },
  {
    "doc_key": "rule:REGIONAL_VALIDITY_HOURS",
    "kind": "rule",
    "title": "Regra — REGIONAL_VALIDITY_HOURS",
    "content": "SITUAÇÃO REGIONAL (mockups REG-D/M 01–03, ATD-D14/D15, aprovados em 23–26/11/2026) — parte PURA.\n\nA equipe confirma que um problema é da REGIÃO (falta de energia, de água, de internet, temporal) e não do\nimóvel; a IA nunca decide isso sozinha. Enquanto a situação está ativa, a IA usa o texto da equipe com os\nhóspedes da mesma cidade da conta que relatarem o mesmo problema. Defeito dentro do imóvel nunca entra.",
    "source_path": "src/lib/regional-situation.ts",
    "audience": [],
    "content_hash": "8e617f26d8de9dfb0262402f1fddd4eb"
  },
  {
    "doc_key": "rule:registries",
    "kind": "rule",
    "title": "Regra — registries",
    "content": "Registro de confiança em tempo de execução.\n\n`ValidatedTurn` e `CredentialGrant` só valem se foram EMITIDOS pelo módulo\ndono (data/scope.server.ts e policy/grants.ts). O tipo TypeScript sozinho não\nimpede um objeto forjado em JS; este registro impede: as funções de dados\nrecusam qualquer objeto que não esteja aqui. Os objetos emitidos são\ncongelados.",
    "source_path": "src/lib/guest-ai/trust.ts",
    "audience": [],
    "content_hash": "9de0f4e2b725f93d34cfe7797d0257f3"
  },
  {
    "doc_key": "rule:RelDayTime",
    "kind": "rule",
    "title": "Regra — RelDayTime",
    "content": "\"Hoje · 13:41\" / \"20/11 · 13:41\" (etiquetas e origens, mockups CANC e APR): palavra relativa em negrito quando\ncouber; senão o dia e o mês. Fuso de São Paulo.",
    "source_path": "src/components/handoff/stay-view.tsx",
    "audience": [],
    "content_hash": "a89b630cbad43b520b7b4648d09de7b6"
  },
  {
    "doc_key": "rule:relinkAutoCheckout",
    "kind": "rule",
    "title": "Regra — relinkAutoCheckout",
    "content": "Religa as pendências avulsas de checkout automático (`auto_link_checkout`) ao checkout certo: quando a\nreserva muda de data, é cancelada, ou aparece uma reserva para o imóvel que estava sem checkout à frente.\nSem checkout à frente a pendência fica guardada (reservation_id nulo) e entra no checklist quando surgir um.",
    "source_path": "src/lib/recurrences.functions.ts",
    "audience": [],
    "content_hash": "78cdd17ade3bed4157a8a70b418e6216"
  },
  {
    "doc_key": "rule:renderLivingDocument",
    "kind": "rule",
    "title": "Regra — renderLivingDocument",
    "content": "Documento Vivo de UM imóvel: só entradas aprovadas e não revogadas daquele imóvel, por categoria, cada\numa com origem, quem aprovou e quando (transparência). Entradas de outro imóvel são ignoradas.",
    "source_path": "src/lib/guest-ai/learning/learning.ts",
    "audience": [],
    "content_hash": "208a7665064fb267f52c446fb2dea7fa"
  },
  {
    "doc_key": "rule:repairMaskedReservationsFromRequests",
    "kind": "rule",
    "title": "Regra — repairMaskedReservationsFromRequests",
    "content": "REPARO RETROATIVO DA MÁSCARA (04/12/2026, regra permanente do titular): reservas da Channex já gravadas com\n`notes`/`raw_message` em \"***\" recebem o dado real que existe no banco para o MESMO código — o pedido de reserva\n(`webhook:reservation_request`, `payload.bms`). Atualiza o `raw_payload` (e as colunas derivadas dele) e refaz os\nfatos pela mesma gravação do webhook (sem alertas); o bruto `booking_revision` da reserva também é fundido.\nIdempotente: depois do reparo a reserva não está mais mascarada e não é selecionada de novo; sem fonte real, nada\nmuda (nada é inventado). Só banco, nenhuma chamada à Channex.",
    "source_path": "src/lib/channex-guest-identity.server.ts",
    "audience": [],
    "content_hash": "202d1eac356135091e80aa825475545e"
  },
  {
    "doc_key": "rule:replaceList",
    "kind": "rule",
    "title": "Regra — replaceList",
    "content": "Troca a lista inteira SEM deixar o imóvel desprotegido: primeiro grava as\nlinhas novas, só então apaga as antigas (por id). Se a gravação falhar, nada\nfoi apagado; se a limpeza das antigas falhar, as novas são desfeitas.\nTexto vazio = \"limpar a lista\" (único caso em que só há exclusão).",
    "source_path": "src/lib/playbook.functions.ts",
    "audience": [],
    "content_hash": "a7b135d65ce0b37f21504504b92f1b5d"
  },
  {
    "doc_key": "rule:reportTaskAsProvider",
    "kind": "rule",
    "title": "Regra — reportTaskAsProvider",
    "content": "O PRESTADOR conclui pela janela dele. Nada fecha aqui: \"Resolvido\" deixa a pendência \"Aguardando\naprovação\" (o anfitrião aprova na janela financeira); \"Não consegui\" (motivo obrigatório) mantém a\npendência aberta no checklist do próximo checkout, com o motivo visível para o anfitrião.",
    "source_path": "src/lib/tasks.functions.ts",
    "audience": [],
    "content_hash": "979d0f52828fde699ae6a668d950d51e"
  },
  {
    "doc_key": "rule:Req",
    "kind": "rule",
    "title": "Regra — Req",
    "content": "Junta todas as consultas de acesso feitas no mesmo instante (menu, cards,\nbotões, guardas de tela) numa ÚNICA chamada ao servidor por escopo.\nCada chamador recebe só as decisões que pediu. Falha sobe para todos\n(falha NÃO é negação — os hooks tratam a nova tentativa).",
    "source_path": "src/lib/permissions/accessBatcher.ts",
    "audience": [],
    "content_hash": "9c1f7c9a9ed1c7514fb536decdc2abe8"
  },
  {
    "doc_key": "rule:requestInputTokenBound",
    "kind": "rule",
    "title": "Regra — requestInputTokenBound",
    "content": "Limite SUPERIOR de tokens de entrada de um pedido (em BPE cada token cobre ≥ 1 byte): bytes de todo o texto, dos\nargumentos e da declaração das ferramentas, mais a estimativa por imagem e a moldura. Base do pior caso reservado.",
    "source_path": "src/lib/guest-ai/llm/gateway.server.ts",
    "audience": [],
    "content_hash": "fc3455ea066db08db7959810ba0a6ecd"
  },
  {
    "doc_key": "rule:requireAccess",
    "kind": "rule",
    "title": "Regra — requireAccess",
    "content": "`requireAccess` — valida e lança `PermissionEnforcementError` quando negado.\nPonto obrigatório de entrada de qualquer operação protegida do backend.",
    "source_path": "src/lib/permissions/permission.enforce.server.ts",
    "audience": [],
    "content_hash": "7c028baaf21a7715c3cd4284a0d953f2"
  },
  {
    "doc_key": "rule:requireOperationEditForProperty",
    "kind": "rule",
    "title": "Regra — requireOperationEditForProperty",
    "content": "Ações de GESTÃO do funil da operação (desfazer etapa, não comparecimento, reabrir limpeza, \"Limpeza não será\nrealizada\", direcionar/retirar prestador da limpeza) exigem:\n - o titular da conta dona do imóvel (autoridade implícita);\n - membro ATIVO com \"Agir na operação\" (`operation_edit`, `has_member_permission`, sem padrão) que também VÊ o\n imóvel (`user_can_access_property`) — mesma composição de `can_manage_stay_authorizations` no banco;\n - administrador SaaS que seja membro ATIVO da conta (D-H3-4, 07/12/2026: admin não intervém em conta alheia).\nQuem só vê a operação, prestador sem operation_edit, membro inativo e outra conta são recusados.\n\nH3-a (07/12/2026): falha FECHADA. Erro em qualquer consulta de autorização nega com \"Não foi possível validar\nas permissões.\" — não usa o fallback com padrões de `requireMemberPermission` (H1-N2).",
    "source_path": "src/lib/operation-authz.server.ts",
    "audience": [],
    "content_hash": "59b64b31ca77b6b4d09ed64b62d42d53"
  },
  {
    "doc_key": "rule:requireOwnerFinanceWrite",
    "kind": "rule",
    "title": "Regra — requireOwnerFinanceWrite",
    "content": "H2 (07/12/2026) — escrita no financeiro do proprietário (livro-caixa e documentos avulsos).\n\nPassa: o titular da conta (autoridade implícita), membro ativo com `clients_manage` concedida\n(`has_member_permission`, sem padrão: sem linha = negado) ou administrador SaaS. A RLS das tabelas\n(migration 20261207180000) repete a regra no banco; para o admin SaaS ela só aceita a conta da qual ele\ntambém é membro ativo, que é o alcance que ele já tinha antes da H2.\n\nFalha FECHADA: erro em qualquer consulta de autorização nega o acesso. Não há fallback com padrões\n(diferente de `requireMemberPermission`, ver H1-N2).\n\n`accountOwnerId` tem de ser a conta do REGISTRO que será escrito (resolvida no servidor), nunca um valor\nvindo do navegador sem conferência.",
    "source_path": "src/lib/owner-finance-authz.server.ts",
    "audience": [],
    "content_hash": "431af8017e185c6fee82a4a2beeba4e4"
  },
  {
    "doc_key": "rule:RESERVATION_ONLY_FACTS",
    "kind": "rule",
    "title": "Regra — RESERVATION_ONLY_FACTS",
    "content": "Etiqueta de audiência dos fatos do anúncio, igual à regra do Dossiê. Todo fato que a API do anfitrião\nmapeia (`hostFacts`) tem a etiqueta declarada aqui, sem depender de padrão implícito:\n - G (Reserva Ativa): o que o Airbnb só libera ao hóspede com reserva (trajeto, instruções de check-in e\n check-out, manual da casa);\n - P (Público): descrição, regras, tipo, selos, legendas, estrutura (área, andar, ano, vista), cômodos,\n horário de silêncio e comodidades detalhadas.\nChave nova que não esteja numa das duas listas (nem for dinâmica do anúncio) cai em P, e o teste\n`dossie-etiquetas-anuncio` falha se o `hostFacts` emitir uma chave sem etiqueta declarada.",
    "source_path": "src/lib/guest-ai/data/listing-normalized.ts",
    "audience": [],
    "content_hash": "34718595fda1ce181918a2f905baad62"
  },
  {
    "doc_key": "rule:RESERVATION_PLATFORM_FORBIDDEN_COLUMNS",
    "kind": "rule",
    "title": "Regra — RESERVATION_PLATFORM_FORBIDDEN_COLUMNS",
    "content": "Dados da plataforma (01/12/2026): a IA lê SÓ `ota_reservation_facts`, já classificado na importação\n(`reservation-dynamic-facts.ts`). A reserva bruta do Airbnb (`ota_reservation`) e o restrito\n(`ota_reservation_restricted`: credenciais e valores) NUNCA entram em projeção deste módulo.",
    "source_path": "src/lib/guest-ai/data/projections.ts",
    "audience": [],
    "content_hash": "9271c10f8ec78fbc826dc8873b55356a"
  },
  {
    "doc_key": "rule:RESERVATION_WAIT_MAX_MS",
    "kind": "rule",
    "title": "Regra — RESERVATION_WAIT_MAX_MS",
    "content": "Espera curta pela reserva que a Channex já indicou na conversa mas que ainda não chegou ao banco (corrida\nentre o webhook da mensagem e o da reserva; caso Karen, 10/11/2026: 19 s de diferença). Consulta só o banco,\na cada `stepMs`, até `maxMs`. Nunca lança.",
    "source_path": "src/lib/chat/reservation-wait.ts",
    "audience": [],
    "content_hash": "3cddfa35c845cc78f6d619af13008426"
  },
  {
    "doc_key": "rule:ReservationFactSource",
    "kind": "rule",
    "title": "Regra — ReservationFactSource",
    "content": "AUTO-DESCOBERTA DE CAMPOS DA RESERVA (PURO, 01/12/2026, diretiva do titular: \"ABSOLUTAMENTE 100% dos dados\nprecisam ser mapeados e aproveitados; cada campo novo da Channex ou do Airbnb entra sozinho no Dossiê\").\n\nEspelha `discoverDynamicHostFacts` (anúncio) para a RESERVA. Fontes:\n - `channex`: a revisão da reserva (webhook/histórico; `raw_payload`, plana ou `{ attributes }`);\n - `airbnb`: a reserva completa do Airbnb lida pelo proxy da Channex (`reservations/<código HM>`).\n\nToda chave é varrida (objetos aninhados até `MAX_DEPTH`, listas de primitivos e de objetos). Cada caminho cai\nem UM destino, nesta ordem (nada some sem destino):\n 1. `fixed` — já tem fluxo próprio (datas, ocupação/pets, canal, idioma, identificador, telefone…);\n 2. `credential` — termo de senha/código na chave (code, pin, password, passcode, secret, senha, token, door…):\n NUNCA vira fato para a IA; vai para `restricted.credential` (visão interna da equipe);\n 3. `financial` — repasse, taxa, comissão, preço, imposto, promoção…: vai para `restricted.financial`\n (módulo financeiro), bloqueio permanente para a IA;\n 4. `contact` — telefone, e-mail, endereço, sobrenome, documento: só no bruto e em `guest_contacts`;\n 5. `technical` — ids, carimbos de sistema, versões, flags de confirmação da Channex: ruído para o Dossiê;\n 6. `masked` — valor mascarado (`***`) ou vazio: não há o que mostrar;\n 7. `fact` — TODO o resto vira o fato `extra_<caminho>` do Dossiê da estadia.…",
    "source_path": "src/lib/reservation-dynamic-facts.ts",
    "audience": [],
    "content_hash": "484ab77f40a7c885d866fea6b64a0c3f"
  },
  {
    "doc_key": "rule:reservationGuestLine",
    "kind": "rule",
    "title": "Regra — reservationGuestLine",
    "content": "\"Hóspede: Fulano\" ou \"Cód. Reserva: CÓDIGO\" — a linha do cartão da Reserva\n(mockup 2). Código = o próprio identificador da estadia quando não há nome.",
    "source_path": "src/lib/manual-cleaning-labels.ts",
    "audience": [],
    "content_hash": "c8c5d9457f2ccef130fe7a7ec45a1739"
  },
  {
    "doc_key": "rule:reservationStays",
    "kind": "rule",
    "title": "Regra — reservationStays",
    "content": "Reservas que ocupam noites desta linha: as dela + as do anúncio irmão (espelhadas como bloqueio automático).\n Reserva confirmada NUNCA pode ser bloqueada, alterada ou liberada por cima (03/11/2026).",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "2ef88119d50f60671f4795ba168c2099"
  },
  {
    "doc_key": "rule:ReservationValidity",
    "kind": "rule",
    "title": "Regra — ReservationValidity",
    "content": "Mapeamento CENTRAL de estados operacionais reais → estados normalizados.\n\nValores realmente encontrados no banco de produção (02/11/2026):\n - `property_reservations.status`: confirmed, cancelled, cancelled_duplicate, blocked\n - `reservas.status` (webhook Channex): new, modified, cancelled\n - `guest_arrival_status.status`: pending, done, no_show (este só em kind='checkin')\nAs variantes extras de no-show (\"nao_compareceu\", \"nao_comparecera\") vêm do texto\ndo documento de requisitos e ainda não existem no banco; ficam aqui para que um\nvalor equivalente futuro NUNCA passe despercebido.",
    "source_path": "src/lib/guest-ai/policy/status.ts",
    "audience": [],
    "content_hash": "aaeef141bd0dff8d91a085270567822c"
  },
  {
    "doc_key": "rule:resolveAccessPinWindow",
    "kind": "rule",
    "title": "Regra — resolveAccessPinWindow",
    "content": "Verifica se \"agora\" está dentro da janela [check-in - 24h, check-out] de\nQUALQUER reserva vigente/próxima da propriedade (o PIN é único por imóvel,\ncompartilhado com quem quer que seja o hóspede atual — não há, neste\ncaminho, identificação de qual hóspede está acessando).",
    "source_path": "src/lib/access-pin-window.server.ts",
    "audience": [],
    "content_hash": "2609d73eee708157058d5f5975617b5e"
  },
  {
    "doc_key": "rule:resolveCancellationPolicy",
    "kind": "rule",
    "title": "Regra — resolveCancellationPolicy",
    "content": "Categoria gravada na reserva (Channex/Airbnb) ⇒ modalidade. Só valores reconhecidos com certeza; qualquer\noutro (ou vazio) ⇒ `null` (desconhecida, nunca presumida).",
    "source_path": "src/lib/guest-ai/playbooks/airbnb-cancellation.ts",
    "audience": [],
    "content_hash": "591f2b901d7bda84eb45ad086b1de462"
  },
  {
    "doc_key": "rule:resolveCleaningProviderId",
    "kind": "rule",
    "title": "Regra — resolveCleaningProviderId",
    "content": "Prestador a quem uma limpeza REALIZADA pertence no financeiro (regra do titular, 10/12/2026):\no valor vai para o prestador vinculado, nunca para quem clicou em \"Finalizar Limpeza\".\nOrdem: atribuição pontual da limpeza → prestador padrão do imóvel → quem concluiu, se for\nprestador cadastrado (histórico sem vínculo) → sem prestador. Mesma ordem das previstas.",
    "source_path": "src/lib/cleaning-provider-attribution.ts",
    "audience": [],
    "content_hash": "7721b5fef00e9843e0fd87ec2ef2ca24"
  },
  {
    "doc_key": "rule:resolveDossierFacts",
    "kind": "rule",
    "title": "Regra — resolveDossierFacts",
    "content": "Afirmações por domínio a partir das fontes já carregadas (nenhuma leitura nova) e resolução\npor autoridade. Fontes ausentes simplesmente não geram afirmação.",
    "source_path": "src/lib/guest-ai/dossier/normalize.ts",
    "audience": [],
    "content_hash": "9b62d45289542803dd54339798c3c76c"
  },
  {
    "doc_key": "rule:resolveEffectivePlan",
    "kind": "rule",
    "title": "Regra — resolveEffectivePlan",
    "content": "Resolve o plano EFETIVO para uma operação: se `ownerId` (ou `propertyId`) aponta para outra\nconta e o caller é membro ativo dela, vale o plano do DONO daquela conta.",
    "source_path": "src/lib/plan-guard.server.ts",
    "audience": [],
    "content_hash": "e849061fb0a59522b74e7b88c070732d"
  },
  {
    "doc_key": "rule:resolveParty",
    "kind": "rule",
    "title": "Regra — resolveParty",
    "content": "Resolve QUEM é uma parte (anfitrião/proprietário/prestador/hóspede) de uma\npendência, aplicando as regras do mockup 0k:\n - proprietário → o dono do imóvel/pendência. Nunca o que o cliente mandou;\n - hóspede → só existe se a pendência tem estadia (reserva ou acesso);\n - anfitrião → sem id (é a conta);\n - prestador → id obrigatório e precisa ser um prestador da conta.",
    "source_path": "src/lib/tasks.functions.ts",
    "audience": [],
    "content_hash": "a5c5a9962382d5600143cb0cc4af4088"
  },
  {
    "doc_key": "rule:resolvePause",
    "kind": "rule",
    "title": "Regra — resolvePause",
    "content": "Lê o estado de pausa e, se tiver expirado, LIMPA no banco antes de seguir.\n\nÉ o único ponto que os caminhos de mensagem precisam chamar. Devolve `true`\nquando a IA deve continuar calada.",
    "source_path": "src/lib/chat/pause.ts",
    "audience": [],
    "content_hash": "909b99ece5a78466b420d1ddc08aea40"
  },
  {
    "doc_key": "rule:resolvePendingDecisionsOnHumanMessage",
    "kind": "rule",
    "title": "Regra — resolvePendingDecisionsOnHumanMessage",
    "content": "A equipe respondeu o hóspede por conta própria (painel ou direto no Airbnb). A faixa da decisão sai (vira a\nlinha de registro \"Respondido direto pela equipe\", sem resposta da IA) quando a fala é SOBRE O MESMO PEDIDO\n(25/11/2026); fala sobre outro assunto não mexe na faixa. Leitura incerta ⇒ encerra (o lado seguro: a IA nunca\nfala por cima da equipe). `actorUserId` é quem respondeu; sem ele (mensagem do Airbnb) vale o titular da\ndecisão. Usa só as RPCs da decisão (a tabela é somente leitura). Melhor esforço: nunca lança.",
    "source_path": "src/lib/guest-ai-decision.server.ts",
    "audience": [],
    "content_hash": "0129131650e0e880069ea4a65f6c22b2"
  },
  {
    "doc_key": "rule:resolveProfileOwnerId",
    "kind": "rule",
    "title": "Regra — resolveProfileOwnerId",
    "content": "Perfil pessoal: nunca herda a conta por vínculo implícito de equipe.\nSó usa outro titular quando explicitamente solicitado (impersonação) e autorizado.",
    "source_path": "src/lib/account-scope.server.ts",
    "audience": [],
    "content_hash": "278ccadef654cab57bea75a8bba7c7eb"
  },
  {
    "doc_key": "rule:resolvePropertyTimezone",
    "kind": "rule",
    "title": "Regra — resolvePropertyTimezone",
    "content": "`explicit` (coluna futura) tem precedência, mas precisa ser IANA válida e, havendo derivação\nresolvida, coincidir com ela; divergência ⇒ conflito ⇒ não resolvido.",
    "source_path": "src/lib/guest-ai/policy/timezone-source.ts",
    "audience": [],
    "content_hash": "ecdfca4b06ba6408d783dc2b736f56ab"
  },
  {
    "doc_key": "rule:resolveReadInstructions",
    "kind": "rule",
    "title": "Regra — resolveReadInstructions",
    "content": "Leu as instruções? Falsos alertas de \"Não leu as instruções\" saíam quando as\ninstruções/senhas eram entregues no chat ou o check-in já estava feito.\n- check-in concluído → true (quem entrou seguiu as instruções);\n- entregue por chat à reserva (reservation_id) → true;\n- chat cruzado por nome/telefone → true;\n- senão, só o evento \"checkin-lido\" do Guia conta.",
    "source_path": "src/lib/arrival-passwords.ts",
    "audience": [],
    "content_hash": "28f7cf5debfce032186b21bf3cc528a0"
  },
  {
    "doc_key": "rule:resolveReservationTarget",
    "kind": "rule",
    "title": "Regra — resolveReservationTarget",
    "content": "Mesmo critério de statusTarget/resolveTarget (advanceArrival, markNoShow,\nauto-checkout): `logId` só é um UUID real quando não é o placeholder\n\"ical:<reservation_id>\" (nome histórico) usado por reservas sem formulário.",
    "source_path": "src/components/dashboard/ReservationRecords.tsx",
    "audience": [],
    "content_hash": "54ee3dab86d99cb1234bed81fb226c2b"
  },
  {
    "doc_key": "rule:resolveStayRange",
    "kind": "rule",
    "title": "Regra — resolveStayRange",
    "content": "Período da estadia do hóspede (padrão Airbnb: \"4–8 de nov.\"): reserva\nconfirmada do imóvel cujo hóspede bate pelo primeiro nome (ou pela data de\ncheck-in, quando conhecida). Sem reserva → \"\" (o título fica só o nome).",
    "source_path": "src/lib/handoff.server.ts",
    "audience": [],
    "content_hash": "d1d01007a627c86f01158f3ec37320cf"
  },
  {
    "doc_key": "rule:resolveTarget",
    "kind": "rule",
    "title": "Regra — resolveTarget",
    "content": "Resolve `logId`/`reservationId` pro formato que `runAdvanceArrival` espera\na partir de um `ArrivalRow`. Mesmo critério de `statusTarget` (em\n`OperationWorkspace.tsx`): `logId` só é aceito quando é um UUID real de\n`guide_access_logs` — uma reserva sem formulário do hóspede usa a chave\nsintética \"ical:<reservation_id>\" (nome histórico) no lugar de um log de\nverdade, e nesse caso é o `reservation_id` embutido que deve ser usado.",
    "source_path": "src/lib/auto-checkout.server.ts",
    "audience": [],
    "content_hash": "6b742559b31ab598f53c3d2db2e74eb1"
  },
  {
    "doc_key": "rule:restoreFromAirbnb",
    "kind": "rule",
    "title": "Regra — restoreFromAirbnb",
    "content": "O Airbnb é a FONTE DA VERDADE do que existe no anúncio. Se o envio de uma alteração falhar,\no sistema volta ao valor do Airbnb (guardado em `raw_settings`/`listing_meta`) em vez de\nficar com um valor que o anúncio não tem.",
    "source_path": "src/lib/listing-writeback.server.ts",
    "audience": [],
    "content_hash": "8b2e622ad35c0bb26d74f7015abb08ff"
  },
  {
    "doc_key": "rule:RESUMPTION_MIN_HOURS",
    "kind": "rule",
    "title": "Regra — RESUMPTION_MIN_HOURS",
    "content": "RETOMADA DE CONTATO (04/12/2026, caso Carolina: \"Oie! Tem indicação de onde jantar na Argentina?\" depois de 20 h\ne meia sem mensagens recebeu uma resposta seca, sem \"Oi, Carolina!\"). Horas entre a última mensagem anterior\n(de qualquer lado) e o início do bloco atual do hóspede; `null` sem mensagem anterior ou abaixo de\n`RESUMPTION_MIN_HOURS`. Nesse intervalo o cumprimento com o primeiro nome é educação, não repetição — e\n`greetedRecently` (30 min) nunca o remove.",
    "source_path": "src/lib/guest-ai/ack-silence.ts",
    "audience": [],
    "content_hash": "526b1ab1cf84d3b1c40de1e1353628b9"
  },
  {
    "doc_key": "rule:retireLivingDuplicates",
    "kind": "rule",
    "title": "Regra — retireLivingDuplicates",
    "content": "Reparo retroativo SEMÂNTICO (idempotente): entradas que o extrator apontou como duplicata cadastral saem do\nDocumento Vivo (revogadas, com evento no histórico); o valor afirmado é promovido só se o campo estiver vazio.\nEntrada já revogada não muda (a decisão só parte de `approved`).",
    "source_path": "src/lib/guest-ai-learning/dossier.server.ts",
    "audience": [],
    "content_hash": "9a880a9c01b2e0da414251e20e13f6c8"
  },
  {
    "doc_key": "rule:RETRY_CODE_HINTS",
    "kind": "rule",
    "title": "Regra — RETRY_CODE_HINTS",
    "content": "Significado dos códigos de bloqueio da validação. Vivem aqui, fora do prompt principal: só o código que barrou a\ntentativa anterior entra na correção (a regra é aplicada em código; o modelo só precisa saber o que corrigir).",
    "source_path": "src/lib/guest-ai/system-prompt.ts",
    "audience": [],
    "content_hash": "5975bf9c1ca4393855636e4235efa790"
  },
  {
    "doc_key": "rule:retrySection",
    "kind": "rule",
    "title": "Regra — retrySection",
    "content": "Correção da 2ª tentativa. Bloqueio ligado ao silêncio (17/11/2026, caso Felipe) não obriga a responder: o modelo\ndecide de novo se a mensagem pede resposta. Os demais bloqueios pedem resposta completa e coerente.",
    "source_path": "src/lib/guest-ai/system-prompt.ts",
    "audience": [],
    "content_hash": "8e45c2f54b512a6c60cede8d36d830e8"
  },
  {
    "doc_key": "rule:revalidateSenderIdentity",
    "kind": "rule",
    "title": "Regra — revalidateSenderIdentity",
    "content": "Revalidação imediatamente antes de um efeito (B3): se a identidade mudou entre a decisão e o\nenvio (ex.: preferência alterada), o resultado é inválido — nunca se envia pela identidade antiga.",
    "source_path": "src/lib/guest-ai/policy/sender-identity.ts",
    "audience": [],
    "content_hash": "0a463f9e5f7aa40d87a46473c703b183"
  },
  {
    "doc_key": "rule:revealGuideAccessCodes",
    "kind": "rule",
    "title": "Regra — revealGuideAccessCodes",
    "content": "Entrega Wi-Fi / portão / fechadura ao hóspede que PROVOU a reserva\n(16/09/2026). É o par de `getPublicGuide`, que deixou de mandar esses campos\nnos guias com código de reserva. Mesma prova do formulário de acesso: o\ncódigo precisa estar ativo nas reservas oficiais do imóvel, e o acesso cai sozinho quando\na reserva termina ou é cancelada.",
    "source_path": "src/lib/guide.functions.ts",
    "audience": [],
    "content_hash": "7f497c4a66891b45e74f513e9a76f3f1"
  },
  {
    "doc_key": "rule:revertHumanPause",
    "kind": "rule",
    "title": "Regra — revertHumanPause",
    "content": "Desfaz a pausa gravada por `applyHumanPause`. Compara e devolve, campo a campo: só volta ao valor anterior o campo\nque AINDA tem o valor que nós gravamos. O que outro caminho mudou nesse meio-tempo fica (ex.: a falha de entrega no\nAirbnb força `status = needs_human` por `reportDeliveryFailure`; esse handoff forçado nunca é desfeito). Só toca a\nlinha se a pausa ainda é a nossa (mesmo `paused_until`). Nunca lança: devolve `false` (e registra) quando não\nconseguiu desfazer.",
    "source_path": "src/lib/chat/human-pause.server.ts",
    "audience": [],
    "content_hash": "c10eec365af2a1585626eed144a8960d"
  },
  {
    "doc_key": "rule:RichReservation",
    "kind": "rule",
    "title": "Regra — RichReservation",
    "content": "CAMPOS RICOS DA RESERVA (17/10/2026, pedido do Lovable + anfitrião).\n\nA Channex/Airbnb entrega, dentro do JSON bruto da reserva, a modalidade de\nreserva (instantânea ou pedido), a POLÍTICA DE CANCELAMENTO DA PRÓPRIA RESERVA\n(moderada, não reembolsável...) e a discriminação de valores. Aqui isso vira\ncolunas. É a única fonte que a IA aceita como \"certeza\" da modalidade.\n\nFunções puras: servem ao webhook, ao backfill e aos testes.",
    "source_path": "src/lib/reservation-rich.ts",
    "audience": [],
    "content_hash": "7c1747e4f3a623897d2df1abd0989ce5"
  },
  {
    "doc_key": "rule:RISK_FAMILIES",
    "kind": "rule",
    "title": "Regra — RISK_FAMILIES",
    "content": "Rede de segurança do ISOLAMENTO (conservadora). A hospitalidade não pode carregar julgamento, incidente,\ndano, problema operacional, acusação, conflito, dado financeiro, credencial ou contato. O texto é\nnormalizado (sem acento, minúsculas) e comparado por FAMÍLIAS de radicais em português, inglês e espanhol\n(paráfrases e flexões), além de números longos e valores. Qualquer acerto ⇒ a nota NÃO entra em\n`behavioral_notes` (na dúvida, não registra).",
    "source_path": "src/lib/guest-memory/contracts.ts",
    "audience": [],
    "content_hash": "4f00d5f3df3e5a7c56232eba1938e847"
  },
  {
    "doc_key": "rule:roundUpToSlot",
    "kind": "rule",
    "title": "Regra — roundUpToSlot",
    "content": "Os cards só têm horários de 30 em 30 min. Horário do hóspede fora da grade sobe para o próximo slot\n(pedido do titular, 14/11/2026): \"05:10\" ⇒ \"05:30\", \"05:40\" ⇒ \"06:00\"; exato fica como está.",
    "source_path": "src/lib/guest-ai-ops-apply.server.ts",
    "audience": [],
    "content_hash": "b6725ce12866a6424bbd6d7a95aee625"
  },
  {
    "doc_key": "rule:ROUTE_MAX_DESTINATIONS",
    "kind": "rule",
    "title": "Regra — ROUTE_MAX_DESTINATIONS",
    "content": "Distância de TRAJETO (Google Maps) entre o imóvel e as recomendações — parte pura (sem rede).\n\nDiretriz de 06/11/2026 (Pilar 2): a distância informada ao hóspede é a do caminho real, não a linha reta.\nUsamos a Distance Matrix do Google pelo mesmo gateway do Maps:\n - modo `walking` primeiro (caminho de pedestre: calçadas e travessias, sem rodovias — a rota mais segura\n para quem está a pé);\n - sem rota a pé para um destino, modo `driving` para aquele destino;\n - sem rota nenhuma, o chamador mantém a linha reta e grava `distance_kind = 'straight_line'`.\nAté 25 destinos por chamada (limite da API). O tempo vem do próprio trajeto (`duration`), nunca de\nvelocidade presumida.",
    "source_path": "src/lib/route-distance.ts",
    "audience": [],
    "content_hash": "542658bcaaf35e757ea5ccce2e2963a4"
  },
  {
    "doc_key": "rule:routeFields",
    "kind": "rule",
    "title": "Regra — routeFields",
    "content": "Valores gravados na recomendação a partir do trajeto (mesmo formato de texto que o guia já exibe, para não\nmudar nada visualmente): a pé até 1,5 km; acima disso, minutos de carro do trajeto de carro, quando houver.",
    "source_path": "src/lib/route-distance.ts",
    "audience": [],
    "content_hash": "8ee9c98b51c8a50f0cdd9df65f79d211"
  },
  {
    "doc_key": "rule:routesFromProperty",
    "kind": "rule",
    "title": "Regra — routesFromProperty",
    "content": "Trajeto real do imóvel até cada destino (mesma ordem). `null` onde não há rota confiável.\nLança só em falha de rede/HTTP (o chamador converte em `indisponivel`).",
    "source_path": "src/lib/guest-ai/tools/google-routes.ts",
    "audience": [],
    "content_hash": "1c29a2afe6d4d17c2aec9a2af5fb31c9"
  },
  {
    "doc_key": "rule:rowByStay",
    "kind": "rule",
    "title": "Regra — rowByStay",
    "content": "As linhas das duas esteiras indexadas pela ESTADIA, para um card de um\nlado conseguir alcançar a previsão do outro.\n\nA chave `reservationId ?? logId` é a mesma que o resto do quadro já usa\npara casar card com card. Ela é necessária porque o card de \"Em Estadia\"\nnasce da lista de CHEGADAS e, por isso, não carrega o `arrival_*_override`\ndo lado da saída — que é justamente o que ele precisa mostrar.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "17bfb9b914e0facf3b74e9ae9d8842d4"
  },
  {
    "doc_key": "rule:rowCells",
    "kind": "rule",
    "title": "Regra — rowCells",
    "content": "Cada dia é dividido em duas metades (manhã = saída, tarde = entrada), que é a\nordem natural do dia. PRÉ-CALCULADO por imóvel (02/11/2026, desempenho): antes\ncada render refazia, para cada imóvel e TODOS os dias, buscas lineares nas\nreservas — a regra está em `computePropertyCells` (o teste compara com a antiga).",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "969562fbaebe1ed6621c60b238f1af5f"
  },
  {
    "doc_key": "rule:RowSquare",
    "kind": "rule",
    "title": "Regra — RowSquare",
    "content": "OS QUADRADOS DA LINHA (pedido explícito, 03/10/2026: \"esses quadrados\nprecisam ficar com as imagens mais antigas preenchendo-os\"). Antes eles\nolhavam só o registro PRINCIPAL de cada situação — que quase sempre é a\nnota de texto, sem arquivo — e por isso mostravam um ícone de papel mesmo\nquando a situação tinha fotos e vídeos dentro. Agora juntam TODAS as mídias\nvisuais (foto e vídeo) dos registros da linha e mostram as mais ANTIGAS\nprimeiro. Vídeo aparece pelo primeiro quadro, como na tira de anexos da\npendência. Só quando não há nenhuma imagem a linha volta ao ícone do tipo.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "974b67a5d0b63fc5221089127fb72174"
  },
  {
    "doc_key": "rule:runAgent",
    "kind": "rule",
    "title": "Regra — runAgent",
    "content": "Agente com modelo reserva: se o principal cair ANTES de começar a escrever, refaz uma vez no reserva —\ndesde que o reserva também seja servido pela Responses API (só ela tem tool calling aqui). Com o catálogo\nde dois modelos, o reserva do titular é Gemini: nesse caso o agente NÃO troca, e quem chamou decide\n(`chatText` refaz no reserva por /chat/completions). Se já havia texto em andamento, não troca no meio.",
    "source_path": "src/lib/llm/gateway.server.ts",
    "audience": [],
    "content_hash": "a0bed2e4d568ed10bf4f9437284cf8b4"
  },
  {
    "doc_key": "rule:runDeferredMaintenance",
    "kind": "rule",
    "title": "Regra — runDeferredMaintenance",
    "content": "Registra NA HORA a pendência de um detalhe menor relatado pelo hóspede (lâmpada, torneira pingando), presa ao\ncheckout desta reserva e visível no checklist da limpeza. Segue o modo dos bastidores (`GUEST_AI_OPS_MODE`): só\nescreve em `live`. Nunca lança; a escrita acontece FORA deste módulo (somente leitura), pela porta `write`.",
    "source_path": "src/lib/guest-ai/ops/executor.server.ts",
    "audience": [],
    "content_hash": "6cae014812a08c5b1f5fa76a88e80cfe"
  },
  {
    "doc_key": "rule:runGuestMemoryCycle",
    "kind": "rule",
    "title": "Regra — runGuestMemoryCycle",
    "content": "Processa as estadias PRONTAS (23h do dia do check-out no fuso do imóvel), até 10 ao mesmo tempo, enquanto houver\ntempo na execução. Nunca lança por falha de uma estadia; erros viram códigos fechados.",
    "source_path": "src/lib/guest-memory/worker.server.ts",
    "audience": [],
    "content_hash": "8f2eee20af725eaf7e618cc8f20c30d1"
  },
  {
    "doc_key": "rule:runInBackground",
    "kind": "rule",
    "title": "Regra — runInBackground",
    "content": "Agenda `task` sem deixá-la órfã. Devolve uma promessa que o chamador DEVE aguardar:\n - com `waitUntil`: resolve imediatamente (a tarefa segue sob o `waitUntil` do Worker);\n - sem `waitUntil`, dentro de requisição: resolve imediatamente (a requisição aguarda a tarefa no fim);\n - fora de requisição: resolve quando a tarefa termina.\nNunca rejeita.",
    "source_path": "src/lib/background.server.ts",
    "audience": [],
    "content_hash": "b4aea241a229e678077ef872c69867d0"
  },
  {
    "doc_key": "rule:runInitialSync",
    "kind": "rule",
    "title": "Regra — runInitialSync",
    "content": "Carga retroativa ÚNICA do onboarding. O direito de rodar é tomado de forma atômica (`initial_sync_at` nulo ⇒ agora): corre no\nmáximo uma vez por tenant, nunca periodicamente, e renovar o certificado não a repete. Guarda XML/PDF dos documentos autorizados\ndeste tenant que ainda não os têm. Importar notas emitidas FORA do ConciergeIA depende de endpoint de listagem da Focus ainda\nnão confirmado (a API de backups entrega .zip mensal): fica registrado no relatório, sem inventar.",
    "source_path": "src/lib/fiscal/service.server.ts",
    "audience": [],
    "content_hash": "3e82642ae547edd5478f370d3b52c60a"
  },
  {
    "doc_key": "rule:runOpsPushScan",
    "kind": "rule",
    "title": "Regra — runOpsPushScan",
    "content": "Varredura operacional. Roda a cada 30 minutos (cron).\nA fonte de verdade é EXATAMENTE a mesma esteira (Kanban) do dashboard:\nusamos `buildArrivalRows` e consideramos apenas os cards pendentes.\n\nAvisos (textos do mockup aprovado em 07/11/2026):\n · 🔴 Check-Out(s) Atrasado(s) — passou do horário oficial, sem \"check\";\n · 🔴 Check-In(s) Atrasado(s) — passou do horário LIMITE (ou da chegada\n avisada pelo hóspede). Antes do limite é só pendente: não avisa;\n · Check-In(s) de Hoje — a partir das 07h;\n · Check-Out(s) de Amanhã — a partir das 20h;\n\nTIMING (pedido explícito, 07/11/2026: \"precisa ter intervalo entre os\npushs\"): no máximo UM aviso por rodada e por conta, escolhido por\nprioridade (`rankScanCandidates`); o resto fica para a rodada seguinte.\nNada sai se a conta recebeu um push nos últimos 5 minutos. Atrasos repetem\nno máximo de hora em hora (chave de unicidade por hora).",
    "source_path": "src/lib/ops-push.server.ts",
    "audience": [],
    "content_hash": "dbe2c9fb410074cba440c77b00ac811a"
  },
  {
    "doc_key": "rule:runSendSequence",
    "kind": "rule",
    "title": "Regra — runSendSequence",
    "content": "P (payload puro, calculado por quem chama) → S1 persiste E2 → S2 comita `sent` → S3 HTTP → S4 persiste E3.\nRegras: nada vai à rede antes de `sent` comprometido; qualquer falha depois de `sent` vira unknown_result\n(resolvido só por consulta); NUNCA há reenvio automático.",
    "source_path": "src/lib/fiscal/send-sequence.ts",
    "audience": [],
    "content_hash": "90cedeffc43266ba99dfe46dfe180721"
  },
  {
    "doc_key": "rule:runUpdate",
    "kind": "rule",
    "title": "Regra — runUpdate",
    "content": "\"Atualizar Dados\" (tudo de uma vez): importa os contratos e vincula aos cadastros, relê os\ncontratos dos cadastros vinculados para completar o que falta e, por fim, confere se algum\ncontratante ainda não tem cadastro.",
    "source_path": "src/components/admin-pages/ClicksignPanel.tsx",
    "audience": [],
    "content_hash": "0fce28af2b8206f692ca55a35b7dd550"
  },
  {
    "doc_key": "rule:SAC_JARGON",
    "kind": "rule",
    "title": "Regra — SAC_JARGON",
    "content": "Jargão de atendimento terceirizado (15/11/2026): protocolo, chamado número tal, solicitação registrada/encaminhada,\ntransferência para suporte. É o que o prompt proíbe; a regra só pega termos inequívocos (nunca a verificação\ninterna sóbria com a equipe, que é permitida em pedidos de exceção).",
    "source_path": "src/lib/guest-ai/validation/commitment-text.ts",
    "audience": [],
    "content_hash": "9ae8f78fbbda103f9fcb46b2ceb72039"
  },
  {
    "doc_key": "rule:safeEqual",
    "kind": "rule",
    "title": "Regra — safeEqual",
    "content": "Verificação do segredo compartilhado dos crons, em tempo constante (evita canal lateral por tempo).\n\nAceita o segredo em `Authorization: Bearer <CRON_SECRET>` (padrão) ou no cabeçalho histórico\n`x-cron-secret` (os agendamentos já criados no banco continuam funcionando). Sem `CRON_SECRET`\nconfigurado, NADA passa.",
    "source_path": "src/lib/cron-auth.server.ts",
    "audience": [],
    "content_hash": "37e00f0536ddfd59137e8c196c0f872d"
  },
  {
    "doc_key": "rule:sanitizeGuestDocuments",
    "kind": "rule",
    "title": "Regra — sanitizeGuestDocuments",
    "content": "DOCUMENTOS DO HÓSPEDE SÓ APONTAM PARA ARQUIVOS DESTE IMÓVEL (16/09/2026).\n\nO formulário é público. Antes, o que viesse em `guest_documents` era gravado\ncomo veio: um `file_url` qualquer virava link clicável no painel da equipe\n(Hóspedes → \"Arquivo\"), e um `file_path` de outro imóvel seria assinado pelo\npainel com a chave de serviço. O upload legítimo (`guest-doc-upload`) sempre\ndevolve `<id do imóvel>/<uuid>.<ext>` e o formulário nunca envia `file_url`\n— então as duas coisas saem aqui sem afetar nenhum hóspede real.",
    "source_path": "src/lib/guide-access.functions.ts",
    "audience": [],
    "content_hash": "7653a715e186ab2ef67e8031dd0a1ced"
  },
  {
    "doc_key": "rule:sanitizePlatformFacts",
    "kind": "rule",
    "title": "Regra — sanitizePlatformFacts",
    "content": "LEITURA (IA): revalida o que veio do banco antes de entrar no prompt — formato, tamanho e, de novo, a trava de\ncredencial/financeiro/contato pela CHAVE (defesa em profundidade: o banco nunca deveria ter isso aqui).",
    "source_path": "src/lib/reservation-dynamic-facts.ts",
    "audience": [],
    "content_hash": "d56770ac267035469ed150fb02ed7216"
  },
  {
    "doc_key": "rule:savePlaybookAudience",
    "kind": "rule",
    "title": "Regra — savePlaybookAudience",
    "content": "TROCAR SÓ O PÚBLICO de uma linha do Dossiê (01/11/2026): a etiqueta \"Equipe Interna / Reserva Ativa / Público\" da\njanela do campo é editável sem mexer no valor. Vale para campos do catálogo (menos os secretos — código e senha\nficam só na reserva ativa), linhas criadas à mão e FAQ. Prestadores de apoio são sempre Equipe Interna.",
    "source_path": "src/lib/playbook.functions.ts",
    "audience": [],
    "content_hash": "bc70eb3dd7978052b74f9cfecc5a9c09"
  },
  {
    "doc_key": "rule:sawPasswords",
    "kind": "rule",
    "title": "Regra — sawPasswords",
    "content": "Viu as senhas de acesso do imóvel?\n- imóvel sem senha → true (nada a ver);\n- qualquer registro de visualização (lote, onboarding, olho, chat) basta:\n não penalizamos quem viu em lote.",
    "source_path": "src/lib/arrival-passwords.ts",
    "audience": [],
    "content_hash": "b74eabeb1919b11764f0711b022e4a7c"
  },
  {
    "doc_key": "rule:Sb",
    "kind": "rule",
    "title": "Regra — Sb",
    "content": "AS LIMPEZAS MANUAIS NO QUADRO (02/10/2026).\n\nA esteira (`arrival-board.server.ts`) monta os cards a partir de reservas e\nformulários; uma limpeza criada à mão não tem nem um nem outro. Em vez de\nensinar aquelas 1.300 linhas a lidar com um card sem estadia, as manuais são\nmontadas AQUI e somadas à lista de saídas só na consulta do painel\n(`listDashboardArrivalsBatch`). Assim o assistente, os avisos por push e o\ncheck-out automático — que também usam a esteira — continuam enxergando\napenas estadias de verdade.\n\nO card sai com `status: \"done\"`, que é o que a tela chama de \"Fila de\nLimpeza\", e com `logId = \"manual:<id>\"` (mesma ideia do `ical:<id>` das\nreservas sem formulário). `reservationId` fica SEMPRE nulo, mesmo quando a\nlimpeza aponta para uma reserva: nenhuma ação do card pode cair, por engano,\nna limpeza da saída daquela reserva.\n\n\"Aparece na fila só naquele dia\" (resposta do cliente): entra a partir de\n`manual_date` e fica até ser finalizada — atrasada continua visível, como\nqualquer outra limpeza.",
    "source_path": "src/lib/manual-cleaning.server.ts",
    "audience": [],
    "content_hash": "d8a3283c49eebf84c22f5aff9f5dd5be"
  },
  {
    "doc_key": "rule:SCOPE_KEYS",
    "kind": "rule",
    "title": "Regra — SCOPE_KEYS",
    "content": "Chaves de ESCOPO/IDENTIDADE que o modelo nunca pode declarar (tenant, imóvel, reserva, conversa,\nusuário, audiência, autorização). Comparação normalizada (minúsculas, sem `_`/`-`). Presença ⇒\n`scope_field_forbidden` — o escopo vem só do turno validado, nunca da saída do modelo.",
    "source_path": "src/lib/guest-ai/orchestrator/decision.ts",
    "audience": [],
    "content_hash": "163dc4bafec3f0d5fd9a9a671e015a1a"
  },
  {
    "doc_key": "rule:scopeDoneByIds",
    "kind": "rule",
    "title": "Regra — scopeDoneByIds",
    "content": "Restringe IDs de \"quem concluiu\" (`cleaning_done_by`, gravável pelo usuário)\nàs pessoas das contas donas dos imóveis consultados: o titular e membros\nativos. Evita usar a consulta privilegiada para descobrir nomes de terceiros.",
    "source_path": "src/lib/done-by-scope.server.ts",
    "audience": [],
    "content_hash": "d538c7ed1c688eb59fb16b56fc6e42aa"
  },
  {
    "doc_key": "rule:ScopeInput",
    "kind": "rule",
    "title": "Regra — ScopeInput",
    "content": "Ponte frontend → Authorization Runtime (FASE 4.1).\n\nAs decisões vêm EXCLUSIVAMENTE de `permission.guard.server.ts` /\n`permission.enforce.server.ts`. Nenhuma regra de permissão é reimplementada\nno cliente: aqui só trafega a decisão já tomada pelo backend.",
    "source_path": "src/lib/permissions/permission.access.functions.ts",
    "audience": [],
    "content_hash": "77f55cc1bfc89c6b8f18159ec0e98f57"
  },
  {
    "doc_key": "rule:scrapeAirbnbAmenities",
    "kind": "rule",
    "title": "Regra — scrapeAirbnbAmenities",
    "content": "O Airbnb carrega o modal de comodidades aos poucos (conforme rola), por\n isso a leitura do anúncio pegava só parte. A rota /rooms/{id}/amenities\n abre a lista inteira; lemos ela rolando o diálogo até o fim. Se falhar,\n devolve [] e fica o resultado da leitura principal (nunca piora).",
    "source_path": "src/lib/airbnb.functions.ts",
    "audience": [],
    "content_hash": "9f8056942dfadb5a3226e82488370d1c"
  },
  {
    "doc_key": "rule:scrapePublicListingForProperty",
    "kind": "rule",
    "title": "Regra — scrapePublicListingForProperty",
    "content": "Scrap público COMPLETO do anúncio (descrição, comodidades, capa única), sem Channex nem IA — custo zero.\nRoda ao fim do onboarding/ativação, quando o imóvel já está sincronizado por completo.",
    "source_path": "src/lib/channex-listing.server.ts",
    "audience": [],
    "content_hash": "4ebe1610077788d622cc7084cf557f5d"
  },
  {
    "doc_key": "rule:ScreenshotTarget",
    "kind": "rule",
    "title": "Regra — ScreenshotTarget",
    "content": "Botão \"tirar um print\" (pedido explícito) — captura o container apontado\npor `targetRef` como PNG. Ao clicar, abre um menu com duas opções:\n\"Salvar Imagem\" (baixa o PNG) e \"Copiar Imagem\" (vai pra área de\ntransferência, pra colar direto em outro lugar). Usa `html-to-image`\n(já não existia nenhuma lib de captura no projeto).\n\nQuando `receiptRows` é passado (listas de hóspedes), o print NÃO captura\no card grande da tela — monta o layout \"comprovante\" compacto (pedido\nexplícito) num node à parte, fora da tela, só pra gerar a imagem; a tela\ndo usuário continua com os cards normais, clicáveis. Sem `receiptRows`\n(ex.: lista de imóveis do tooltip de Limpeza), continua capturando o\n`targetRef` como antes.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "38042bdced92383417a7063446272cfb"
  },
  {
    "doc_key": "rule:SearchActionRow",
    "kind": "rule",
    "title": "Regra — SearchActionRow",
    "content": "Linha única: campo de busca que cresce + barra de ações à direita\n(mesmo desenho da página Guias).\n\nBUSCA + FILTROS = UMA PEÇA SÓ NO CELULAR (pedido explícito, 08/10/2026,\nmockup B aprovado): antes eram dois objetos separados (28px de altura, botões\nde 36px). Agora o celular tem UMA casca de 40px de altura, com a busca e os\nbotões dentro, separados por fios, e cada botão com 48px de largura. O\nTAMANHO DOS ÍCONES não mudou (lupa 14px, demais 15px).\n\nPROFUNDIDADE IGUAL À DOS CARDS (pedido explícito, 08/10/2026, mockup A\naprovado): \"o campo dos filtros está mais 'fundo' do que os cards\". A barra já\ntinha o mesmo desenho dos cards (`ds-3d`: degradê + fio de luz + contorno),\nmas a sombra de `ds-3d` (`0 10px 24px -16px`) foi calculada para um card alto:\ncom 40px de altura o recuo de -16px a come por inteiro e a barra parecia\nafundada. No celular a sombra é proporcional à altura da barra\n(`0 8px 14px -8px`); as camadas de luz e contorno são as mesmas de `ds-3d`.\n\nDESKTOP IGUAL AO CELULAR (pedido explícito, 15/10/2026, mockup \"Main\"\naprovado): no computador também é UMA casca só — 44px de altura (a da barra\nde abas), raio 13px (o do ACTION_BAR), busca + botões separados por fios,\nbotões de 52px (o \"wide\" continua automático). Antes eram dois objetos.\n\nVARIANTE \"inset\" (mockup aprovado, 06/11/2026): DENTRO de um card (a barra do\nCalendário de Ocupação) a casca elevada brigava com o card — brilho, contorno\ne sombra próprios faziam a barra \"saltar para frente\".…",
    "source_path": "src/components/dashboard/SearchActionRow.tsx",
    "audience": [],
    "content_hash": "ca93a000b5ba5293209e5574b790dc7a"
  },
  {
    "doc_key": "rule:searchBrAddress",
    "kind": "rule",
    "title": "Regra — searchBrAddress",
    "content": "Autocompletar de endereço enquanto a pessoa digita — usado tanto pelo\ncampo de endereço de Prestadores/Proprietários quanto pelo campo\n\"Endereço\" do imóvel (ver `AddressAutocomplete`, compartilhado pelos dois).\nPedido explícito (06/09/2026): trocar o provedor de Nominatim/OpenStreetMap\npelo Google Places, o mesmo já usado no resto do sistema (recomendações,\nlink do Maps do imóvel) — resultado mais preciso e consistente, e já traz\nlat/lng prontos (sem precisar de uma segunda chamada de geocodificação).",
    "source_path": "src/lib/address-lookup.functions.ts",
    "audience": [],
    "content_hash": "6c37cd837b82baaf367a78a79f51090a"
  },
  {
    "doc_key": "rule:searchScore",
    "kind": "rule",
    "title": "Regra — searchScore",
    "content": "Busca tolerante (mesma regra da página Guias): ignora acentos/maiúsculas,\ncasa prefixo de palavra e aceita 1 erro de digitação em termos com 5+ letras.\nDevolve 0 quando algum termo não casa; >0 é a relevância.",
    "source_path": "src/lib/search-score.ts",
    "audience": [],
    "content_hash": "828334975c81a505403a9bfdafac5cf0"
  },
  {
    "doc_key": "rule:SECRET_SCRUB_ID",
    "kind": "rule",
    "title": "Regra — SECRET_SCRUB_ID",
    "content": "F2-B · B2.2 — FREE TEXT GUARD real (\"secret-scrub\" estrutural), puro, local e determinístico.\n\nObjetivo: nenhum segredo digitado em texto livre (mensagens, transcrições, dossiês, manuais…)\nchega ao prompt. Sem serviço externo, sem modelo de IA e SEM ler colunas protegidas de senha\n(definição vinculante da B1): a detecção é por ESTRUTURA e CONTEXTO, nunca por comparação com o\nvalor real.\n\nCamadas (nenhuma é \"um regex genérico\"):\n 0. Normalização para varredura: NFKC (dígitos de largura total, compatibilidade) e remoção de\n caracteres invisíveis/de controle de formatação (zero-width, bidi, soft hyphen…), que poderiam\n esconder um código (\"1\\u200B2\\u200B3\\u200B4\"). O texto devolvido é o normalizado.\n 1. Estruturais (sem contexto): bloco de chave privada (bloqueia o texto inteiro), JWT, chaves de\n API com prefixo conhecido (OpenAI, Stripe, GitHub, Slack, AWS, Google), \"Bearer <token>\",\n rótulo de API/token com atribuição, URL com usuário:senha ou parâmetro de credencial, e\n sequência longa de alta entropia (fora de URLs; UUIDs canônicos ficam).\n 2. Contextuais (domínio de hospedagem, PT/EN/ES): rótulo de senha ou de código/dispositivo\n (senha, password, código, PIN, cofre, cadeado, fechadura, portão, porta, teclado, lockbox…)\n seguido, na mesma frase, do valor — com ou sem marcador de atribuição (\":\", \"=\", \"é\", \"is\").\n Valor com Markdown/aspas/crase tem o envoltório preservado. Dígitos espaçados (\"1 2 3 4\")\n contam como um valor. Exclusões explícitas: código de reserva/confirmação/rastreio/postal,\n horários, datas, dinheiro, percentuais e números de apartamento/andar/rua.\n 3.…",
    "source_path": "src/lib/guest-ai/secret-scrub.ts",
    "audience": [],
    "content_hash": "bf3d0bdec10bc25094d6f034a00078e6"
  },
  {
    "doc_key": "rule:SectionGroup",
    "kind": "rule",
    "title": "Regra — SectionGroup",
    "content": "Agrupa Sections colapsáveis permitindo apenas uma aberta por vez.\nPor padrão é não controlado (guarda o próprio estado). Passando `openId` +\n`onOpenIdChange`, quem chama passa a decidir qual seção fica aberta — usado\nquando algo de fora precisa abrir uma seção específica (ex.: validação de\nformulário abrindo a seção com o campo inválido e rolando até ele).",
    "source_path": "src/components/editor/Section.tsx",
    "audience": [],
    "content_hash": "6a2193bf9ba397b363b2f989f892d79e"
  },
  {
    "doc_key": "rule:SectionLabel",
    "kind": "rule",
    "title": "Regra — SectionLabel",
    "content": "RÓTULO DE SEÇÃO — a palavra CENTRADA, com o fio dos dois lados (pedido\nexplícito, 18/09/2026: \"a palavra deve ficar ao meio, e a linha deve\ncontinuar visível ao lado direito e esquerdo da palavra\").\n\nDivide a página em vez de começar um bloco: é o que separa os atrasados do\nresto na Operacional e os imóveis em dia dos que precisam de atenção nos\nRegistros.\n\nSEM padding/margem próprios (26/10/2026): o vão vem só do `gap` do pai\n(10px) — ou dos 24px do `ds-page-head` quando é o 1º elemento da página.",
    "source_path": "src/components/dashboard/panel-chrome.tsx",
    "audience": [],
    "content_hash": "038e25434604242f7b5b9defe715e907"
  },
  {
    "doc_key": "rule:seedIfUnmapped",
    "kind": "rule",
    "title": "Regra — seedIfUnmapped",
    "content": "Blindagem para qualquer vínculo (De → Para, importação, troca de imóvel): se a unidade própria\nainda NÃO está mapeada no Airbnb, garante a carga inicial (calendário real + tarifa base se não\nhouver diárias), para a ferramenta de preços nunca encontrar a unidade zerada. Mapeada → nada.",
    "source_path": "src/lib/channex-full-connect.server.ts",
    "audience": [],
    "content_hash": "baf516c682795f9341b312d6bf9ced20"
  },
  {
    "doc_key": "rule:seedUnitCalendar",
    "kind": "rule",
    "title": "Regra — seedUnitCalendar",
    "content": "Carga inicial da unidade ainda NÃO mapeada: espelha o calendário real do Airbnb (fechado = 0,\nlivre = 1 até a janela de reservas do anúncio) e, se a unidade ainda não tem nenhuma diária, uma tarifa base para a\nferramenta de preços ter ponto de partida. Seguro: sem mapeamento, nada chega ao Airbnb.",
    "source_path": "src/lib/channex-full-connect.server.ts",
    "audience": [],
    "content_hash": "b1bb31a1f2aad44f5068d30c7b12f66d"
  },
  {
    "doc_key": "rule:SeenSets",
    "kind": "rule",
    "title": "Regra — SeenSets",
    "content": "\"Viu as senhas?\" — regra única dos cards de Check-in (arrival-board.server.ts).\n\nPor quê (23/10/2026): o card mostrava \"Não viu as senhas\" para hóspedes que\njá tinham as credenciais — só contava quem abria o Guia e tocava no olho (👁)\nde CADA código. Ficavam de fora quem concluiu a etapa de senhas do\nonboarding, quem recebeu o código no chat (IA/anfitrião/Airbnb/WhatsApp),\nreservas sem log web e check-ins já concluídos.\n\nEste módulo é puro (sem banco) para a regra poder ser testada isoladamente.",
    "source_path": "src/lib/arrival-passwords.ts",
    "audience": [],
    "content_hash": "98ae3a9e82667d348d790837cf4d7a81"
  },
  {
    "doc_key": "rule:SegmentedToggle",
    "kind": "rule",
    "title": "Regra — SegmentedToggle",
    "content": "Alternância de visões das janelas de integração. Desde 02/12/2026 segue a regra única das abas de janela\n(`WindowTabs`, pílula em largura total) — substitui o trilho de 24px aprovado em 16/11/2026.",
    "source_path": "src/components/admin-pages/integration-window.tsx",
    "audience": [],
    "content_hash": "6389d7caf2425319977d2c24a42fa7d6"
  },
  {
    "doc_key": "rule:selectTurnModel",
    "kind": "rule",
    "title": "Regra — selectTurnModel",
    "content": "Modelo do turno: `GUEST_AI_MODEL` válido no catálogo sempre manda (inclusive para fixar um modelo só);\n`GUEST_AI_MODEL_TIERING=off` desliga o roteamento (fica o Flash); senão, crítico ⇒ Astra, resto ⇒ Flash.",
    "source_path": "src/lib/guest-ai/turn/contracts.ts",
    "audience": [],
    "content_hash": "ea1344b5b44adf105ecb00c023825b14"
  },
  {
    "doc_key": "rule:sendAppEmail",
    "kind": "rule",
    "title": "Regra — sendAppEmail",
    "content": "Envia um e-mail transacional do app a partir do servidor (sem depender do\nJWT do usuário): renderiza o template registrado e envia pela entrega\ngerenciada do Lovable. Bloqueios (bounce/reclamação/descadastro) são\naplicados no lado do Lovable — não há fila nem lista local.",
    "source_path": "src/lib/email/send-app-email.server.ts",
    "audience": [],
    "content_hash": "0d7775cab875a00c5a630a6c0d125559"
  },
  {
    "doc_key": "rule:sendBrandedAccountInvite",
    "kind": "rule",
    "title": "Regra — sendBrandedAccountInvite",
    "content": "Envia o convite de equipe usando o e-mail branded do app.\n\nNão usamos mais o e-mail nativo de convite/magic link do Supabase (sujeito a\nlimites de taxa e sem identidade visual). Geramos apenas o link de ação com\na API admin (que NÃO dispara e-mail) e enviamos pela fila do app.",
    "source_path": "src/lib/team-invite-email.server.ts",
    "audience": [],
    "content_hash": "c359bacdda8b28734325434cf24f7d95"
  },
  {
    "doc_key": "rule:sendGuestReplyPush",
    "kind": "rule",
    "title": "Regra — sendGuestReplyPush",
    "content": "Push pra CADA mensagem nova do hóspede numa conversa que já está com um\nhumano (assigned_to preenchido). Antes, só a mensagem que DISPARAVA o\nhandoff gerava push — qualquer mensagem seguinte do hóspede na mesma\nconversa (já assumida) não avisava ninguém, mesmo com o atendente\nesperando resposta. Se a conversa tem um responsável específico\n(assigned_to), só ele é notificado — não o time inteiro.",
    "source_path": "src/lib/handoff.server.ts",
    "audience": [],
    "content_hash": "64c86e46d768769353b7ca42581cd670"
  },
  {
    "doc_key": "rule:sendHumanMessageToConversation",
    "kind": "rule",
    "title": "Regra — sendHumanMessageToConversation",
    "content": "ROTINA ÚNICA de envio humano (chat do guia e Airbnb). É o corpo de `sendHandoffMessage`, extraído para que\n(historicamente) o envio da sugestão da IA usasse a mesma rotina — permissão, bloqueio por\nresponsável, expansão de tags, entrega, pausa da IA e push — sem nenhum mecanismo paralelo de envio.\nAutoria: `userId` vem SEMPRE da sessão autenticada do chamador.",
    "source_path": "src/lib/handoff-send.server.ts",
    "audience": [],
    "content_hash": "21ac0f0c4773f6a75065b5ac54ad4b53"
  },
  {
    "doc_key": "rule:sendOpenConversationReminders",
    "kind": "rule",
    "title": "Regra — sendOpenConversationReminders",
    "content": "Lembrete horário: conversas assumidas por um humano (assigned_to) que\ncontinuam abertas (não resolvidas) recebem um push a cada ~1h avisando\nque a conversa com o hóspede continua em aberto. Chamado por um cron.\n\nUsa `last_reminder_at` (não só `handoff_at`) pra saber quando foi o\nÚLTIMO lembrete — sem isso, rodar o cron a cada 15min mandaria push a\ncada 15min pra qualquer conversa aberta há mais de 1h, não de hora em\nhora de verdade.",
    "source_path": "src/lib/handoff.server.ts",
    "audience": [],
    "content_hash": "f10f71c9dd876dca05bd6f0512519a77"
  },
  {
    "doc_key": "rule:SENSITIVE_INFO_KEYS",
    "kind": "rule",
    "title": "Regra — SENSITIVE_INFO_KEYS",
    "content": "Chaves de `[[info:...]]` que só saem com a D9 autorizando (mesma regra das credenciais): códigos, Wi-Fi,\ninstruções de acesso/chegada (podem conter códigos), endereço e telefone do anfitrião.",
    "source_path": "src/lib/guest-ai/outbound-text.ts",
    "audience": [],
    "content_hash": "58d08ff3acf2d437a81f9870667558be"
  },
  {
    "doc_key": "rule:SensitiveMaskedField",
    "kind": "rule",
    "title": "Regra — SensitiveMaskedField",
    "content": "CAMPO COM DADO PESSOAL (Fase 48, 13/12/2026): mostra o valor mascarado por padrão. O olho revela o valor\ninteiro só depois de gravar `pii.reveal` na auditoria (quem, qual registro, qual campo). O bloco não é\nselecionável (`select-none`), então um Ctrl+A na lista não copia dados em massa; a cópia é individual e só\nexiste com o valor revelado. Valor que já chegou mascarado do servidor (sem permissão) não tem o que revelar.",
    "source_path": "src/components/ds/SensitiveMaskedField.tsx",
    "audience": [],
    "content_hash": "4f1d1386e5a2a47e248aed16816851a7"
  },
  {
    "doc_key": "rule:ServiceDetailsFields",
    "kind": "rule",
    "title": "Regra — ServiceDetailsFields",
    "content": "ÚLTIMA PERGUNTA DO SERVIÇO — \"Informe os detalhes do serviço:\"\n(mockup 0l, aprovado em 23/10/2026).\n\nÉ a folha de situação de sempre (título com limite de 50 e ditado, descrição\ncom ditado, fotos/vídeos/galeria/arquivo) + o VALOR do serviço. Ordem:\n · computador: Título (esquerda) e Valor (direita, 150px) na mesma linha;\n · celular: um abaixo do outro (Título, depois Valor);\n · depois a Descrição e, por último, as mídias.\nNão há texto \"Prefere falar?\" (retirado a pedido): o microfone do campo basta.",
    "source_path": "src/components/dashboard/ServiceDetailsFields.tsx",
    "audience": [],
    "content_hash": "330d86b7b3394d02002cb08731b8ea4b"
  },
  {
    "doc_key": "rule:ServiceRecordTrail",
    "kind": "rule",
    "title": "Regra — ServiceRecordTrail",
    "content": "As duas perguntas que faltam depois da situação (a categoria já é a da\nsituação): vincular a imóvel ou reserva, e qual. Em seguida abre a folha\n\"Nova situação\" de sempre — mídias, título, descrição, ditado e fila de envio\nem segundo plano são os mesmos.",
    "source_path": "src/components/dashboard/ServiceSituationUi.tsx",
    "audience": [],
    "content_hash": "fee0c773cee59427860981a180e19a1b"
  },
  {
    "doc_key": "rule:SessionLockGuard",
    "kind": "rule",
    "title": "Regra — SessionLockGuard",
    "content": "Monta o bloqueio no painel: liga o `useIdleLock` e, bloqueado, mostra a `SessionLockOverlay`.\n`onSignedOut(next)` leva para a entrada depois que a sessão é encerrada (manual ou pelas 2 h).\n\nFase 48.2 (13/12/2026): sair pela tela de bloqueio é REAUTENTICAR, não abandonar o trabalho.\nAntes de encerrar a sessão, congela as janelas abertas (`freezeWindowRestoreForReauth`) e guarda\no endereço completo (caminho + filtros + âncora) em `next`, para a entrada devolver a pessoa à\nmesma tela, com as mesmas janelas e etapas abertas.",
    "source_path": "src/components/auth/SessionLockOverlay.tsx",
    "audience": [],
    "content_hash": "4ac50a1ea0df9401ecf87de57bf7dc0c"
  },
  {
    "doc_key": "rule:setAirbnbAiToggle",
    "kind": "rule",
    "title": "Regra — setAirbnbAiToggle",
    "content": "Liga/desliga a IA no chat do Airbnb para um imóvel. A chave controla SÓ se a IA responde\nsozinha (padrão: desligada). O app Messages da Channex segue o anúncio ativo, não esta chave.",
    "source_path": "src/lib/channex.functions.ts",
    "audience": [],
    "content_hash": "f2be0b377dae43301eb47f0bf2f592a4"
  },
  {
    "doc_key": "rule:setCleaningType",
    "kind": "rule",
    "title": "Regra — setCleaningType",
    "content": "Troca o tipo (normal ↔ completa) de uma limpeza JÁ concluída, direto pela\njanela. O valor passa a ser o preço cadastrado do imóvel para o novo tipo\n(quando existir); a troca feita pelo gestor já vale como aprovada.",
    "source_path": "src/lib/cleaning-price.functions.ts",
    "audience": [],
    "content_hash": "9f687390790a60208c9971ef508a7bda"
  },
  {
    "doc_key": "rule:setPropertySyncDismissed",
    "kind": "rule",
    "title": "Regra — setPropertySyncDismissed",
    "content": "\"Não sincronizar este imóvel\" (e Desfazer): dispensa o imóvel do aviso obrigatório e do alerta de\nimóveis sem sincronização. Não arquiva nem apaga nada; `dismissed: false` volta ao normal.",
    "source_path": "src/lib/airbnb-account.functions.ts",
    "audience": [],
    "content_hash": "53863ae5e65d5417851e13f62719eab1"
  },
  {
    "doc_key": "rule:settleInChunks",
    "kind": "rule",
    "title": "Regra — settleInChunks",
    "content": "Concorrência controlada (Fase 44, 12/12/2026): processa `items` em lotes de `size` com `Promise.allSettled`.\nUm item que falha nunca derruba os outros nem o lote seguinte; o resultado mantém a ordem de entrada.\nUsado pelo cron 4x/dia para não estourar o tempo do Worker relendo os anúncios um a um.",
    "source_path": "src/lib/chunked-concurrency.ts",
    "audience": [],
    "content_hash": "84122ad633d51306928d13d5d47ffaae"
  },
  {
    "doc_key": "rule:setupCompanyWithCertificate",
    "kind": "rule",
    "title": "Regra — setupCompanyWithCertificate",
    "content": "Ativação de ponta a ponta pelo titular (White-Label): habilita o módulo para a própria conta, valida os dados, envia empresa +\ncertificado A1 à Focus (POST /v2/empresas, conexão mestre da plataforma) e SÓ DEPOIS registra a empresa como ativa.\nO `.pfx` e a senha vivem apenas nesta requisição: não são gravados, logados nem devolvidos; erros passam por `scrubCertificate`.\nRetorna somente metadados públicos. `dryRun` (opcional) simula na Focus sem criar a empresa e não grava nada local.",
    "source_path": "src/lib/fiscal/service.server.ts",
    "audience": [],
    "content_hash": "380e428e3ac769fb398790ae61a0cf88"
  },
  {
    "doc_key": "rule:shape",
    "kind": "rule",
    "title": "Regra — shape",
    "content": "Endereço já com o link do mapa pronto (pedido explícito, 07/09/2026):\nquem pergunta o endereço de um imóvel quase sempre vai abrir o mapa em\nseguida. Quando o imóvel não tem `maps_url` cadastrado, monta a busca pelo\npróprio endereço — melhor um mapa pesquisado que nenhum.",
    "source_path": "src/lib/assistant/tools.server.ts",
    "audience": [],
    "content_hash": "57ffb747f784d1d6a181a9b2bfc660ab"
  },
  {
    "doc_key": "rule:shareContext",
    "kind": "rule",
    "title": "Regra — shareContext",
    "content": "Contexto da conversa para a exceção (só o turno do hóspede já carregado; sem consulta): `availability` = ele\nperguntou por disponibilidade/datas/reserva (a resposta precisa negar para o link valer sem N3); `other` = pediu\noutra coisa (fotos, link, anúncio); `unknown` = sem texto do hóspede (vale só o léxico, inclusive a elipse).",
    "source_path": "src/lib/guest-ai/validation/unit-mentions.ts",
    "audience": [],
    "content_hash": "9a2293c820688509b8745fbbad6391a0"
  },
  {
    "doc_key": "rule:ShareFamily",
    "kind": "rule",
    "title": "Regra — ShareFamily",
    "content": "Famílias com contexto (cada uma testada só dentro da ORAÇÃO; negação local antes do sinal ou dentro dele):\n- disponibilidade AFIRMADA: verbo de estado + livre/disponível/free/libre…, \"livre pra você\", \"há/temos\n disponibilidade/vaga\", \"there's room for you\", \"hay sitio para…\". A palavra sozinha (\"vista livre\", \"open\n kitchen\", \"confira a disponibilidade no anúncio\") não conta;\n- convite para vir/ocupar (\"vem pra cá\", \"come over\", \"te esperamos\", \"é de vocês\", \"it's yours\", \"ainda dá tempo\");\n- urgência/escassez (\"não deixe passar\", \"ninguém pegou ainda\", \"don't miss\"): a negação faz parte do convite, então\n esta família NÃO é anulada por negação;\n- encontro (\"See you soon\", \"Até breve\", \"Nos vemos pronto\", \"não vejo a hora de receber vocês\"): pressupõe a vinda;\n também não é anulada por negação;\n- retenção (\"Separei o apartamento pra você\", \"I'll hold it for you\", \"te lo guardo\"): exige objeto de hospedagem ou\n destinatário (\"Separei aqui o link\" passa);\n- aberto/espaço/à disposição com destinatário (\"It's open for your trip\", \"Hay hueco para vosotros\", \"Cabem vocês\");\n- ação de pedido no anúncio (\"mandar o pedido\", \"hit the button\", \"pulsar el botón\");\n- período: noites/datas/estadia citadas, ou feriado/fim de semana/réveillon/Natal… COM alvo (\"para o\", \"this\",\n \"next\", \"esse\"…), \"esses dias\"/\"this week\", ou \"os dias que você pediu\". \"No fim de semana a feira abre\", \"para o\n dia a dia\" e \"durante o dia\" não contam.",
    "source_path": "src/lib/guest-ai/validation/unit-mentions.ts",
    "audience": [],
    "content_hash": "9db95b725b7988e7f08ab42a471d8f20"
  },
  {
    "doc_key": "rule:shouldReleaseHostTakeover",
    "kind": "rule",
    "title": "Regra — shouldReleaseHostTakeover",
    "content": "Resíduo da fala do anfitrião no Airbnb (16/11/2026, titular: passada a pausa a IA retoma o controle).\n`hostTakeoverPatch` grava `status = assigned` sem responsável; vencida a pausa, esse status não é posse de ninguém e\ndeixava a conversa na aba \"Humano\" para sempre. Devolve `true` quando a conversa deve voltar a `ai`: pausa vencida,\nstatus `assigned` e NENHUM responsável atribuído (quem clicou em \"Assumir\" continua com a conversa). Puro.",
    "source_path": "src/lib/chat/pause.ts",
    "audience": [],
    "content_hash": "7ad349cdf57f81153e35369f13af235d"
  },
  {
    "doc_key": "rule:shouldSilenceBareAck",
    "kind": "rule",
    "title": "Regra — shouldSilenceBareAck",
    "content": "O turno atual do hóspede (mensagens seguidas dele no fim do histórico) deve ficar SEM resposta?\nMídia (foto/áudio) nunca é confirmação vazia.\n- Sem pergunta nossa pendente: confirmação/cortesia ou afirmação sem pedido ⇒ silêncio.\n- Nossa última mensagem foi a checagem do imóvel e o hóspede respondeu que está tudo bem (com ou sem elogio)\n ⇒ a checagem cumpriu o objetivo; silêncio (sem tréplica). Qualquer ressalva, pergunta ou pedido ⇒ modelo.\n- Nós pedimos o horário estimado de saída e o hóspede só informou um horário até o limite ⇒ silêncio.\n- Outra pergunta nossa pendente ⇒ a conversa segue (modelo).",
    "source_path": "src/lib/guest-ai/ack-silence.ts",
    "audience": [],
    "content_hash": "bf512b61bcb2ea3515518009b88d99dd"
  },
  {
    "doc_key": "rule:SideBlock",
    "kind": "rule",
    "title": "Regra — SideBlock",
    "content": "Um lado no resumo — LAYOUT COMPACTO (mockup aprovado \"Quadrante Previsão\n— layout compacto\"): tudo numa linha só — o selo do lado vira um botão\nde info (\"i\"), o nome, e Data/Horário colados à direita, no lugar do\ntítulo sozinho em cima e os dois campos ocupando a largura toda embaixo.\nA janela permitida (\"Permitido entre/até X\") deixa de ficar sempre\nescrita e passa a um popover que só aparece ao tocar o \"i\" — mesma\ninformação, sem gastar altura o tempo todo.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "a897fb03da99393bb30f2d35dc8184d2"
  },
  {
    "doc_key": "rule:SIGMA_ACCOUNT_ID",
    "kind": "rule",
    "title": "Regra — SIGMA_ACCOUNT_ID",
    "content": "CONTAS QUE RECEBEM O ALERTA DE \"IMÓVEIS SEM SINCRONIZAÇÃO\" (pedido de 14/10/2026:\n\"SOMENTE conta Anfitrião Sigma\" nesta etapa).\n\nÉ o único lugar da regra: para liberar para outra conta, basta acrescentar o id aqui.\nA checagem acontece no SERVIDOR (`listUnsyncedProperties` devolve `alert`); o cliente\nsó obedece ao que o servidor respondeu.",
    "source_path": "src/lib/sync-alert-accounts.ts",
    "audience": [],
    "content_hash": "05a94c68af25fac09b4522cbd10caea0"
  },
  {
    "doc_key": "rule:signal",
    "kind": "rule",
    "title": "Regra — signal",
    "content": "SEM RELÓGIO CONTRA O RACIOCÍNIO (22/09/2026).\n\nAqui havia `AbortSignal.timeout(90_000)`. Com esforço máximo e várias\nrodadas de ferramentas, um turno legítimo do hóspede passa de 90s — e o\nrelógio cortava o trabalho no meio: o gateway seguia cobrando e o hóspede\nrecebia \"não consegui responder agora\" (foi o que aconteceu com a Caroline\nàs 08:27 de 22/09). Só o caller cancela, e só quando alguém desiste de\nverdade; a rota SSE mantém a conexão viva mostrando cada etapa.",
    "source_path": "src/lib/llm/gateway.server.ts",
    "audience": [],
    "content_hash": "f90e46c50745eaac2597ab4f4f1670dd"
  },
  {
    "doc_key": "rule:SIGNED_URL_CACHE",
    "kind": "rule",
    "title": "Regra — SIGNED_URL_CACHE",
    "content": "URLS ASSINADAS ESTÁVEIS (03/10/2026: \"as imagens demoram, deveria ser\ninstantâneo\").\n\nCada leitura da aba assinava tudo de novo, e uma assinatura nova é uma URL\nnova — o navegador não reconhece como a mesma imagem e baixa de novo. Como a\naba relê a cada minuto, ao voltar para a aba e a cada aviso ao vivo, os\nquadradinhos recarregavam sem parar. Aqui a URL de um arquivo é reaproveitada\nenquanto ainda tiver folga de validade: mesma URL ⇒ cache do navegador ⇒\nimagem na hora (e uma ida a menos ao storage).\n\nO cache é do processo (cada instância tem o seu); só guarda caminhos que o\nchamador já checou que a pessoa pode ver, e some sozinho ao vencer.",
    "source_path": "src/lib/reservation-records.functions.ts",
    "audience": [],
    "content_hash": "94b2f637fae737db1d1ce11a95f557f8"
  },
  {
    "doc_key": "rule:signGuestToken",
    "kind": "rule",
    "title": "Regra — signGuestToken",
    "content": "`<corpo base64url>.<assinatura>`. O corpo é JSON legível — NÃO guarde nada\nsecreto aqui; a assinatura só garante que o servidor emitiu exatamente\naquilo e que ninguém alterou. `purpose` separa usos diferentes do mesmo\nsegredo (uma ficha de um uso não vale para outro).",
    "source_path": "src/lib/guest-access.server.ts",
    "audience": [],
    "content_hash": "53ba2dc8340279039612cb12e676a3be"
  },
  {
    "doc_key": "rule:SILENCE_COMPATIBLE_INTENTS",
    "kind": "rule",
    "title": "Regra — SILENCE_COMPATIBLE_INTENTS",
    "content": "Intenções que, sozinhas, admitem silêncio (cortesia, comentário ou informação sem pedido, confirmação de\nchegada/saída já reconhecida). 17/11/2026 (caso Felipe): \"other\" (o hóspede só conta algo da viagem) entrou; antes\no silêncio escolhido no ato da reserva era barrado e a nova tentativa respondia à força.",
    "source_path": "src/lib/guest-ai/orchestrator/contracts.ts",
    "audience": [],
    "content_hash": "494136e8043ed2e0a3b23b6c95e98b48"
  },
  {
    "doc_key": "rule:SimplesOption",
    "kind": "rule",
    "title": "Regra — SimplesOption",
    "content": "Dados da empresa para a janela de ativação do módulo fiscal.\nO CNPJ vem SEMPRE do cadastro da conta (`profiles.cpf`, só dígitos) e os demais dados da Receita Federal (BrasilAPI):\na janela mostra tudo bloqueado, exceto nome fantasia e inscrição municipal (que não existe na consulta pública).\nSem segredo aqui; o certificado nunca passa por este arquivo.",
    "source_path": "src/lib/fiscal/company-prefill.ts",
    "audience": [],
    "content_hash": "fa9d72012b7d07793036a7c1a792baee"
  },
  {
    "doc_key": "rule:Sort",
    "kind": "rule",
    "title": "Regra — Sort",
    "content": "ABA \"FINANCEIRO\" DA FICHA DO PROPRIETÁRIO (mockup P3).\n\nLançamentos a receber / a pagar deste proprietário. Os três totais do topo\nsomam os lançamentos (sem centavos, sempre arredondados para cima).",
    "source_path": "src/components/stakeholders/OwnerFinancePanel.tsx",
    "audience": [],
    "content_hash": "997639d04ee78fcb3f6da1ca0193f1d3"
  },
  {
    "doc_key": "rule:sortCheckinRows",
    "kind": "rule",
    "title": "Regra — sortCheckinRows",
    "content": "Ordenação dos cards de chegada:\n1) imóveis já liberados para check-in acima de qualquer um ainda com\n checkout/limpeza pendente — bloqueado NUNCA compete por horário, fica\n sempre abaixo dos liberados (mesmo racional do botão bloqueado no\n Kanban: enquanto o imóvel não libera, o check-in nem entra na\n \"disputa\" de prioridade).\n2) atrasado no topo (o mais antigo primeiro) e dia mais próximo primeiro\n3) horário previsto de chegada (mais cedo primeiro; sem horário vai por último)\n3) proprietário A→Z\n4) nome do anúncio A→Z",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "582badd83556e064d39253babadb46a6"
  },
  {
    "doc_key": "rule:sortCheckinRowsCore",
    "kind": "rule",
    "title": "Regra — sortCheckinRowsCore",
    "content": "Ordenação dos cards de chegada (check-in):\n0) ATRASADOS no topo: tempo de atraso (mais antigo primeiro) → proprietário\n A→Z → imóvel A→Z (`compareLateRows`);\n1) imóveis já liberados acima dos que ainda têm checkout/limpeza pendente\n (`blockedPropertyIds`) — bloqueado nunca compete por horário;\n2) dia mais próximo primeiro (só faz diferença em listas de vários dias);\n3) quem TEM previsão de chegada vem antes de quem não tem (10/11/2026); depois o\n horário PREVISTO → sem previsão, o horário INICIAL de check-in do imóvel\n (só para ordenar, nunca gravado como previsão);\n4) nome do PROPRIETÁRIO A→Z;\n5) nome do IMÓVEL A→Z.\nProximidade de endereço NÃO entra nos check-ins (pedido de 17/10/2026).",
    "source_path": "src/lib/arrival-sorting.ts",
    "audience": [],
    "content_hash": "3b017f696078c8553c436b76ece52f92"
  },
  {
    "doc_key": "rule:sortCheckoutRows",
    "kind": "rule",
    "title": "Regra — sortCheckoutRows",
    "content": "Ordenação dos checkouts (pedido explícito), em ordem de prioridade:\n0) atrasado no topo e dia mais próximo primeiro (`compareLateThenDay`);\n1) horário PREVISTO de saída (mais cedo primeiro) — sem previsão, o\n horário LIMITE de checkout do imóvel, só pra ordenar (nunca gravado);\n sem nenhum dos dois, vai por último;\n2) EMPATE de horário: quem tem previsão INFORMADA vem antes de quem só tem o\n horário limite do imóvel (mesmo que o horário seja igual); depois, imóvel\n com check-in no MESMO dia (giro) sobe, e entre\n giros vale o horário do check-in que está chegando (17/10/2026: antes o\n giro passava na frente do horário e um checkout das 11:00 ficava acima\n de um das 02:00 — o horário manda, o giro só desempata);\n3) o que ainda estiver empatado, por proximidade de endereço: o primeiro do\n grupo é o mais perto do ÚLTIMO imóvel já ordenado na lista e os demais\n seguem encadeados pelo vizinho mais próximo (rota curta).\n Proximidade vale só para checkouts/limpeza — nos check-ins não existe.\n`checkinRowSources` recebe TODAS as fontes de check-in relevantes pro\nmesmo período das linhas de checkout (não só as pendentes: um giro conta\nmesmo que o check-in já tenha sido marcado feito).",
    "source_path": "src/lib/arrival-sorting.ts",
    "audience": [],
    "content_hash": "085b3b971abddaee829eb249b65b8f62"
  },
  {
    "doc_key": "rule:sortCleaningRows",
    "kind": "rule",
    "title": "Regra — sortCleaningRows",
    "content": "Ordenação da FILA DE LIMPEZA (18/10/2026, caso Lívia × Patrícia): imóvel com\ncheck-in no MESMO dia (giro) tem prioridade máxima — precisa estar limpo antes\nda próxima chegada — e entre giros manda a chegada mais cedo. Depois, os\ndemais pela ordem normal dos checkouts (horário de saída → proximidade).\nAtrasado e dia continuam na frente de tudo.",
    "source_path": "src/lib/arrival-sorting.ts",
    "audience": [],
    "content_hash": "634d19588f1d88b31ac7c87c7451a71f"
  },
  {
    "doc_key": "rule:sparklinePoints",
    "kind": "rule",
    "title": "Regra — sparklinePoints",
    "content": "Pontos de uma linha de tendência num quadro de `width` × `height`, com\n`pad` de respiro em cima e embaixo. Série constante fica no meio; menos de\ndois pontos não desenha nada.",
    "source_path": "src/components/dashboard/cleaning-chart-shared.tsx",
    "audience": [],
    "content_hash": "032781224dd2b24f70ab8abfdcd18970"
  },
  {
    "doc_key": "rule:splitListingTitle",
    "kind": "rule",
    "title": "Regra — splitListingTitle",
    "content": "Separa o título do anúncio em NOME INTERNO (conta + apelido, antes do\nseparador) e TÍTULO PÚBLICO (depois). A Channex entrega\n\"<conta> <apelido> · <título público>\" (ponto médio, não hífen) e o anfitrião\npode ter hífen — ou até \" · \" — dentro do próprio título público. Por isso NÃO\nse parte por separador às cegas: se o título público já cadastrado (`name`) é\no final do título bruto, o nome interno é exatamente o que sobra antes dele.\nSó sem essa referência cai no primeiro \" · \" (o prefixo interno quase nunca\ncontém separador; o título público, às vezes, sim).",
    "source_path": "src/lib/playbook-build.ts",
    "audience": [],
    "content_hash": "53401a752a89efe452ab180ea8b746a8"
  },
  {
    "doc_key": "rule:splitStaleSending",
    "kind": "rule",
    "title": "Regra — splitStaleSending",
    "content": "ENVIO INTERROMPIDO (07/12/2026): uma linha que ficou em \"sending\" (o Worker caiu no meio da chamada) nunca mais\nera pega pelo cron, que só lê \"pending\". Ela volta a ser enviada, EXCETO quando um evento MAIS NOVO do mesmo tipo\ne alvo já cobre alguma das datas dela: reenviar o valor velho por cima do novo reabriria ou fecharia a data\nerrada. Essas saem como \"superseded\" (a reconciliação `real_availability` refaz o que faltar). Pura, testada.",
    "source_path": "src/lib/channex-ari.server.ts",
    "audience": [],
    "content_hash": "7cc35a09b2e54793f3909ad2b261e5a8"
  },
  {
    "doc_key": "rule:src/components/admin-pages/integration-window.tsx:445",
    "kind": "rule",
    "title": "Regra em integration-window.tsx",
    "content": "JANELAS DAS INTEGRAÇÕES (mockups aprovados, 08/11/2026 — ClickSign e Google Agenda).\nPeças comuns às duas janelas, no padrão das janelas do sistema: título 14px e subtitulo 12px\nà esquerda (com respiro para o X de canto), botões suaves para alternar visões, corpo que rola\ncom a regra anticorte (`data-clip-row`) e rodapé com o botão verde principal + quadrados de 28px.\n\n`inWindow`: dentro da janela (celular) as peças levam os recuos de 16px da janela e o cabeçalho;\nfora dela (cartão expandido no computador) ficam sem cabeçalho e sem recuo próprio.",
    "source_path": "src/components/admin-pages/integration-window.tsx",
    "audience": [],
    "content_hash": "964383fc99aa128a80aeced2cbd9b1b6"
  },
  {
    "doc_key": "rule:src/components/assistant/AssistantPanel.tsx:0",
    "kind": "rule",
    "title": "Regra em AssistantPanel.tsx",
    "content": "Painel do Assistente do Painel (pedido explícito, 07/09/2026).\n\nA parte que merece atenção é a confirmação de ação. Quando a resposta vem\ncom uma `pendingAction`, o painel mostra o cartão com os campos exatos que\nserão gravados e só grava no clique — chamando a MESMA server function que\na tela correspondente usaria (`createTask`, `setTaskStatus`, `markNoShow`).\nNada de um caminho de escrita paralelo: se a regra de criação de pendência\nmudar amanhã, o assistente acompanha sem ninguém lembrar dele.\n\nPor isso também as queries do painel são invalidadas depois de confirmar —\no quadro atrás precisa refletir o que acabou de acontecer.",
    "source_path": "src/components/assistant/AssistantPanel.tsx",
    "audience": [],
    "content_hash": "1d6019faf67077787112e40ec8da6346"
  },
  {
    "doc_key": "rule:src/components/assistant/AssistantPanel.tsx:12293",
    "kind": "rule",
    "title": "Regra em AssistantPanel.tsx",
    "content": "CONFIRMAÇÃO AUTOMÁTICA (pedido explícito, 09/09/2026: \"se o usuário\npedir 'dispense a confirmação', então ela tem que acatar e manter isso\nmemorizado para aquele usuário específico\").\n\nA ação segue exatamente o mesmo caminho de sempre — a mutation\n`confirm`, as mesmas server functions das telas, o mesmo RLS. O que\nmuda é só quem dispara: o clique da pessoa ou esta linha. Por isso a\nautonomia não vira privilégio: se ela não pode gravar aquilo, falha\naqui igual falharia no cartão, com o mesmo erro.\n\n`res.autoConfirm` é lido no servidor DEPOIS do turno, então \"dispense\na confirmação\" já vale para a ação preparada nesta mesma mensagem.",
    "source_path": "src/components/assistant/AssistantPanel.tsx",
    "audience": [],
    "content_hash": "5c2c5b13052a34cbf91c67dae6cfa570"
  },
  {
    "doc_key": "rule:src/components/assistant/AssistantPanel.tsx:23651",
    "kind": "rule",
    "title": "Regra em AssistantPanel.tsx",
    "content": "Uma chamada só para a lista inteira — não um laço de N chamadas como\nna criação em lote. Ali cada imóvel é uma linha nova e um erro no\nmeio não pode derrubar o que já entrou; aqui é um único `IN (...)`\nsobre linhas que já existem, então o banco resolve de uma vez e o\nresultado é tudo-ou-nada, que é o que se espera de \"apague estas\".",
    "source_path": "src/components/assistant/AssistantPanel.tsx",
    "audience": [],
    "content_hash": "4fba9ff5bf0bc6d6c1139ad34a9b7f77"
  },
  {
    "doc_key": "rule:src/components/assistant/AssistantPanel.tsx:37795",
    "kind": "rule",
    "title": "Regra em AssistantPanel.tsx",
    "content": "Uma DECISÃO não é uma fala — e não pode se parecer com uma.\n\n\"Criar em 9 imóveis\" dito pela IA é uma proposta; gravado no histórico é\num fato. Como bolha de conversa os dois ficariam idênticos, e depois de\nmeses ninguém saberia distinguir o que foi sugerido do que foi feito. Por\nisso o registro de execução sai como uma linha própria, com o ✓ na cor de\nconfirmado e a lista do que foi gravado embaixo.",
    "source_path": "src/components/assistant/AssistantPanel.tsx",
    "audience": [],
    "content_hash": "4ba661e6477dca474d48ff7716a78aaf"
  },
  {
    "doc_key": "rule:src/components/assistant/AssistantPanel.tsx:6847",
    "kind": "rule",
    "title": "Regra em AssistantPanel.tsx",
    "content": "HISTÓRICO PERMANENTE (pedido explícito, 09/09/2026).\n\nO servidor devolve a última página e diz se existem mensagens anteriores;\n`older` guarda as páginas já buscadas, na ordem certa. Nada é descartado —\no que existe é uma janela que a pessoa vai abrindo para trás.\n\nCarregar tudo de uma vez seria a única maneira de \"mostrar tudo\" que\ntrava o navegador depois de alguns meses de uso.",
    "source_path": "src/components/assistant/AssistantPanel.tsx",
    "audience": [],
    "content_hash": "94590587e43020d767e9efd1ae3422b1"
  },
  {
    "doc_key": "rule:src/components/chat/ChatMarkdown.tsx:0",
    "kind": "rule",
    "title": "Regra em ChatMarkdown.tsx",
    "content": "Renderização em Markdown das mensagens do chat (pedido explícito, 07/09/2026).\n\nRespostas da equipe trazem Markdown — `**assim**` para destacar um número,\nlistas com hífen, links para telas do guia. Exibindo como texto puro, o\nleitor vê os asteriscos crus, que é exatamente o oposto do destaque pretendido.\n\nDuas armadilhas que este componente resolve e que justificam ele existir em\nvez de um `<ReactMarkdown>` solto em cada tela:\n\n 1. O preflight do Tailwind zera marcador e recuo de `ul`/`ol`. Sem estilo\n explícito, uma lista da IA vira um bloco de linhas coladas, sem bullet.\n Por isso cada elemento abaixo é estilizado à mão — o projeto não usa o\n plugin de typography.\n\n 2. Em Markdown, uma quebra de linha simples é \"quebra suave\" e some na\n renderização — mas a IA escreve uma frase por linha esperando ver uma\n frase por linha. O chat do hóspede resolve isso trocando toda quebra\n por linha em branco antes de renderizar; aqui não dá, porque a mesma\n troca destruiria tabela (que exige linhas adjacentes) e afrouxaria as\n listas. A saída é `whitespace-pre-line` no parágrafo: a quebra suave\n chega como \"\\n\" no texto e o CSS a exibe, sem tocar no Markdown.\n\nHerda tamanho e cor de quem o envolve, então serve tanto num balão claro\nquanto num escuro.",
    "source_path": "src/components/chat/ChatMarkdown.tsx",
    "audience": [],
    "content_hash": "825a44532bf3dd33939ce164072f8e54"
  },
  {
    "doc_key": "rule:src/components/chat/ChatMarkdown.tsx:3340",
    "kind": "rule",
    "title": "Regra em ChatMarkdown.tsx",
    "content": "Substituições pontuais de quem usa. O chat do hóspede precisa de duas: um\n`code` com botão de copiar (senha de Wi-Fi se copia, não se digita) e um\n`img` que some quando a foto do lugar expira, em vez de mostrar ícone\nquebrado. O resto do padrão continua valendo para os dois chats.",
    "source_path": "src/components/chat/ChatMarkdown.tsx",
    "audience": [],
    "content_hash": "bd6c422224e812ccac06d6f9c73d1e39"
  },
  {
    "doc_key": "rule:src/components/chat/composer-styles.ts:0",
    "kind": "rule",
    "title": "Regra em composer-styles.ts",
    "content": "As medidas da barra de mensagem e do cabeçalho — um lugar só, para os três\nchats do produto: Atendimento, Assistente do Painel e o guia do hóspede.\n\nPedido explícito (08/09/2026), depois de eu errar duas vezes: \"precisamos que\no layout de ambos os chats sejam iguais, use como referência o layout do chat\ncom assistente, os mínimos detalhes\".\n\nPOR QUE ISTO EXISTE EM VEZ DE EU SÓ AJUSTAR AS CLASSES DE NOVO\n\nJá ajustei essas medidas à mão duas vezes e elas voltaram a divergir — porque\n\"igual\" escrito em três arquivos diferentes é só uma coincidência esperando\npara acabar. Com as classes vindo daqui, dois chats só ficam diferentes se\nalguém mudar ESTE arquivo, e aí mudam juntos.\n\nOs valores são os do Assistente do Painel, que é a referência combinada:\nbarra de 32px, pílula de borda fina, botões redondos de 32px, cabeçalho de\n48px com botões de 28px.",
    "source_path": "src/components/chat/composer-styles.ts",
    "audience": [],
    "content_hash": "914091bc096eea511759c33fbaa6d179"
  },
  {
    "doc_key": "rule:src/components/dashboard/CalendarWindow.tsx:513",
    "kind": "rule",
    "title": "Regra em CalendarWindow.tsx",
    "content": "JANELA DE CALENDÁRIO PADRÃO DO SISTEMA (regra de 18/11/2026): a janela \"Ir para\" da Operação é o modelo\nde TODA janela de calendário — cabeçalho com o título e, ao lado, os botões rápidos PRÓPRIOS da janela\n(quando a janela não tem, fica sem), o mês com setas, a grade de dias e o campo do rodapé. Em data única\no campo mostra a data por extenso (\"Quarta-feira, 18 de novembro de 2026\"). Tocar no dia escolhe e fecha.\n\nIntervalos usam `FilterPeriodScreenHeader` + `FilterPeriodCalendar` (Período / Ir para); esta janela é\na versão de DATA ÚNICA, centralizada como as demais janelas.",
    "source_path": "src/components/dashboard/CalendarWindow.tsx",
    "audience": [],
    "content_hash": "51db35daba8d2fd8e4b5f6d44d418197"
  },
  {
    "doc_key": "rule:src/components/dashboard/card-colors.ts:0",
    "kind": "rule",
    "title": "Regra em card-colors.ts",
    "content": "AS CORES DAS INFORMAÇÕES DE UM CARD — um lugar só, para todos os cards.\n\nPedido explícito (08/09/2026): \"a cor das informações precisa ser replicada\nem TODOS os demais cards... exemplo: proprietário no pink, período nas cores\ndos status\".\n\nO padrão nasceu no card do Kanban e é este:\n\n · PROPRIETÁRIO — rosa da marca (`--accent`). É a única linha colorida por\n IDENTIDADE, não por estado: serve para achar o card do proprietário\n certo passando o olho por uma coluna inteira.\n · IMÓVEL — cor de texto cheia, com a tipografia de título do card. É o\n nome que a pessoa lê primeiro.\n · PERÍODO / DATAS — cor de ESTADO (ver `periodColorClass`): vermelho para\n atrasado, laranja para saída, verde para estadia em curso, azul para\n chegada pendente. É a cor que substituiu as antigas etiquetas\n \"Atrasado\"/\"Data futura\".\n · HÓSPEDE, CÓDIGO E DEMAIS APOIOS — cinza. Informação de contexto não\n compete com as três acima.\n\nPor que constantes e não classes escritas em cada tela: o padrão já existia\nde fato no Kanban, mas só lá — nos outros cards cada linha tinha ganhado uma\ncor por conta própria. Com o padrão vindo daqui, um card novo herda o\nsignificado das cores em vez de reinventá-lo, e mudar o padrão é mudar UM\narquivo.",
    "source_path": "src/components/dashboard/card-colors.ts",
    "audience": [],
    "content_hash": "5659909501ffd7e0b67da654b7615957"
  },
  {
    "doc_key": "rule:src/components/dashboard/card-colors.ts:1957",
    "kind": "rule",
    "title": "Regra em card-colors.ts",
    "content": "Cor do PERÍODO/data conforme o estado da estadia.\n\n`overdue` vence tudo: uma data que já passou sem a ação feita é o único\nestado que precisa gritar. Depois disso, a cor diz em que ponto da esteira\no card está.",
    "source_path": "src/components/dashboard/card-colors.ts",
    "audience": [],
    "content_hash": "ef3c1c66c3ef578b9b9e0522f86a4558"
  },
  {
    "doc_key": "rule:src/components/dashboard/cleaning-chart-shared.tsx:0",
    "kind": "rule",
    "title": "Regra em cleaning-chart-shared.tsx",
    "content": "Peças LEVES compartilhadas pela aba de Serviços/Financeiro e pelos gráficos\ndiários da limpeza (Fase 3 de performance, 08/12/2026).\n\nEste módulo NÃO pode importar `recharts`: o OperationWorkspace o importa de\nforma estática, e os gráficos (`CleaningDailyCharts.tsx`) só chegam por\n`React.lazy`. Cores, formatadores e o tipo das séries moram aqui para que\nos dois lados usem a mesma fonte sem puxar a biblioteca de gráficos para o\npacote principal.",
    "source_path": "src/components/dashboard/cleaning-chart-shared.tsx",
    "audience": [],
    "content_hash": "0f39f0644ede04bf792172b6a61a34b9"
  },
  {
    "doc_key": "rule:src/components/dashboard/cleaning-chart-shared.tsx:4062",
    "kind": "rule",
    "title": "Regra em cleaning-chart-shared.tsx",
    "content": "Lugar dos dois gráficos diários enquanto o módulo do recharts chega\n(`React.lazy`). Mesma grade, mesma moldura (`PANEL_SHELL`) e mesma altura\ndo gráfico de verdade, para a tela não pular quando ele aparece. Só tokens\ndo tema (`bg-muted`, `bg-card`), nada de cor fixa.",
    "source_path": "src/components/dashboard/cleaning-chart-shared.tsx",
    "audience": [],
    "content_hash": "27fc79ee731e709cc119173c079450e3"
  },
  {
    "doc_key": "rule:src/components/dashboard/CleaningDailyCharts.tsx:0",
    "kind": "rule",
    "title": "Regra em CleaningDailyCharts.tsx",
    "content": "GRÁFICOS DIÁRIOS DA LIMPEZA (Serviços/Financeiro), separados do\nOperationWorkspace na Fase 3 de performance (08/12/2026).\n\nEste é o ÚNICO módulo da aba que importa `recharts`. O OperationWorkspace o\ncarrega com `React.lazy` dentro de `<Suspense>`: quem abre o painel no\ncelular só baixa a biblioteca de gráficos quando a aba de Serviços aparece.\nNão importe este arquivo de forma estática em telas que não mostram os\ngráficos (o teste `cleaning-charts-lazy` trava isso).\n\nO desenho é o mesmo de antes, linha por linha: só mudou de casa. As cores\nde realizado × previsto vêm de tokens (`--color-ds-ok` e\n`--color-ds-previsto`), definidos em `cleaning-chart-shared.tsx`.",
    "source_path": "src/components/dashboard/CleaningDailyCharts.tsx",
    "audience": [],
    "content_hash": "65824de58ba08c658c44c614dd7c68ec"
  },
  {
    "doc_key": "rule:src/components/dashboard/CleaningProviderAvatar.tsx:5799",
    "kind": "rule",
    "title": "Regra em CleaningProviderAvatar.tsx",
    "content": "Linha \"Prestador\" do cartão do Kanban (CleaningInlineEditor): o NOME do\nprestador dentro da moldura editável padrão (07/11/2026), justa ao texto e\ncom reticências quando não couber.",
    "source_path": "src/components/dashboard/CleaningProviderAvatar.tsx",
    "audience": [],
    "content_hash": "e74302e5218df5f4a09ae292de785f19"
  },
  {
    "doc_key": "rule:src/components/dashboard/CleaningProviderAvatar.tsx:6030",
    "kind": "rule",
    "title": "Regra em CleaningProviderAvatar.tsx",
    "content": "Só a janela \"Limpezas Realizadas\" passa isto (08/10/2026):\n\"raised\" = quem pode trocar o prestador (botão com relevo);\n\"plain\" = quem não pode (só a letra, sem fundo e sem toque).\nSem a prop, o avatar é igual ao de sempre em todo o sistema.",
    "source_path": "src/components/dashboard/CleaningProviderAvatar.tsx",
    "audience": [],
    "content_hash": "472ec231d002a02a70f4d6eedb01a26f"
  },
  {
    "doc_key": "rule:src/components/dashboard/filter-panel.tsx:0",
    "kind": "rule",
    "title": "Regra em filter-panel.tsx",
    "content": "PADRÃO DOS QUADRANTES DE \"FILTROS\" (mockup aprovado, 23/09/2026 — canvas\n\"ConciergeIA — Mockup Filtros/Tooltips\", 10 quadros).\n\nPedido explícito: \"precisamos começar com o layout de todas as janelas/\nquadrantes dentro dos botões de filtros\" + \"a janela/quadrante NUNCA pode\nficar 'colada' à lateral\" + (depois da 1ª implementação) \"não foram\nimplementados fielmente... implemente os mockups em TODAS as telas\".\n\nPor isso TODAS as telas de dentro dos dois botões de Filtros do dashboard\n(`CalendarFiltersButton` — Kanban / Limpeza / calendário de ocupação — e\n`RecordsFiltersButton` — Registros) são montadas SÓ com as peças deste\narquivo. Nada de `CommandItem`/`Checkbox` do shadcn aqui dentro: os\nestilos padrão deles (fundo rosa sólido no item \"selecionado\" pelo\nteclado, caixinha branca, `[&_svg]:size-4` forçado) eram justamente o que\ndeixava o quadrante diferente do mockup.\n\nMedidas copiadas do mockup: painel de 280px com raio 16 e sombra\nprofunda; linhas com respiro de 14px nas laterais; selo de ícone de\n28px (24px nos cabeçalhos internos); valor ativo em chip rosa suave;\ncaixinha de 17px com raio 5; calendário com células de 34px, \"hoje\" com\nanel fino e o intervalo em faixa rosa suave com as pontas em círculo.\n\nCOR \"GRAFITE QUENTE\" (mockup \"Quadrantes v2\" aprovado, 23/09/2026 — pedido\nexplícito: \"as janelas/quadrantes dos botões de filtros fiquem com a cor\nprincipal diferente do tema abaixo... não muito agressivo, mas\ndiferente\"; revisão no mesmo dia: a 1ª versão, \"Ameixa Grafite\", tinha\nmatiz roxo — virou grafite quente, sem roxo).…",
    "source_path": "src/components/dashboard/filter-panel.tsx",
    "audience": [],
    "content_hash": "2919eb94ab2ed378e3f885da17b35315"
  },
  {
    "doc_key": "rule:src/components/dashboard/filter-panel.tsx:26673",
    "kind": "rule",
    "title": "Regra em filter-panel.tsx",
    "content": "Botões rápidos PRÓPRIOS da janela (padrão \"Ir para\", 18/11/2026): cada janela de calendário leva só os\nseus. Ex.: Financeiro = \"Próximos 7 dias\" e \"Este mês\". Sem a prop vale o conjunto de sempre.",
    "source_path": "src/components/dashboard/filter-panel.tsx",
    "audience": [],
    "content_hash": "6862779bdedaa5f72b0cfef13f491e21"
  },
  {
    "doc_key": "rule:src/components/dashboard/filter-panel.tsx:37406",
    "kind": "rule",
    "title": "Regra em filter-panel.tsx",
    "content": "Atalhos SEMPRE numa linha só (pedido explícito, 02/10/2026, print do\nquadrante \"Nova limpeza\": \"seguir a mesma linha desta regra\" — a das\nreticências). Onde o calendário fica mais estreito que o painel de\nFiltros, \"Depois de amanhã\" descia para uma segunda linha; com isto os\ndois primeiros mantêm a largura e o último corta com reticências.\nDesligado por padrão: nos quadrantes de largura cheia nada muda.",
    "source_path": "src/components/dashboard/filter-panel.tsx",
    "audience": [],
    "content_hash": "155e0fcab304b6f79215dc01b3083343"
  },
  {
    "doc_key": "rule:src/components/dashboard/MediaLightbox.tsx:0",
    "kind": "rule",
    "title": "Regra em MediaLightbox.tsx",
    "content": "VISUALIZADOR DE MÍDIA DOS REGISTROS — REGRA DO SISTEMA (mockup Fin-23, aprovado em 19/11/2026).\n\n\"implemente essa tela como REGRA no sistema inteiro sempre que o usuário abrir um registro,\n independentemente de qual pagina ele esteja ... precisa ser impecavelmente esse layout\"\n\nToda foto ou vídeo de registro que o usuário abrir — Registros, Financeiro, Limpeza, pendências,\nrelato do prestador — abre AQUI, e só aqui. Nada de painel próprio por tela.\n\nLAYOUT (igual ao mockup):\n · véu escuro e quente (rgba(16,12,10,.82)) com desfoque de 14 px sobre a página — a tela de trás\n continua \"presente\", como nas demais janelas;\n · cabeçalho: título (Sora 15, branco) + imóvel (12,5, branco 62%); X em aba no canto superior\n direito (36 px, véu branco 12%, quina inferior esquerda 14 px);\n · a mídia num CARTÃO arredondado (18 px) com margem de 16 px, fundo escuro em degradê e sombra;\n · vídeo: selo com a duração no topo esquerdo, play de vidro no centro e barra fosca de controles\n (play, tempo, progresso com bolinha, duração, tela cheia) dentro do cartão;\n · setas ‹ › de vidro nas laterais do cartão — SÓ com mais de uma mídia;\n · embaixo do cartão: \"Enviado por <autor>\" à esquerda e \"dd/mm/aaaa · hh:mm\" à direita;\n · fileira de miniaturas 52×52 (a atual com anel branco, as outras apagadas) e o contador \"2 de 5\".\n A fileira rola na horizontal pelo arrasto, SEM barra de rolagem (exceção aprovada: o contador\n já diz onde a pessoa está). Com UMA mídia só: sem miniatura, sem seta, sem contador.…",
    "source_path": "src/components/dashboard/MediaLightbox.tsx",
    "audience": [],
    "content_hash": "e71322d83a5177d3b3922fd077591975"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:109012",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "SÓ MOSTRAR ATÉ ONDE HÁ DEMANDA DE VERDADE (pedido explícito, 23/09/2026:\n\"limitar a visão de dias dos gráficos para mostrar somente até o dia que\nrealmente tenha demanda\").\n\nUm período personalizado pode ser bem maior que o movimento real dele —\n\"01/09 a 30/09\" com a última limpeza prevista em 06/09 não precisa de um\ngráfico com 24 dias vazios pela frente. Corta a série na última barra\nCOM ALGUMA COISA (realizada ou prevista), sem tocar no INÍCIO — esse é\no dia que a pessoa escolheu, fica como está.\n\nSó os DOIS GRÁFICOS usam esta série cortada; os cards (totais do\nperíodo inteiro), o Top 5 continua somando o período\ncompleto escolhido — cortar ali mudaria a média por dia, e não foi\npedido. Só vale com período personalizado: as janelas fixas de 7 dias já\nsão curtas o bastante para não precisar de corte.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "74fe58e6f203d1ec5e3d28b40c529ade"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:188258",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "A Limpeza tem DUAS janelas na MESMA tela (últimos 7d / próximos 7d) e o\ntítulo precisa dizer qual está no ar (pedido explícito). Só o texto muda;\no resto da página é idêntico.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "df381f0b82c9a345baeae12ba649c01f"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:188471",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "AS AÇÕES DA TELA MORAM AQUI (mockup aprovado, 09/09/2026).\n\nAs três telas gastavam uma faixa horizontal inteira só com dois ou três\nbotões, e essa faixa empurrava o conteúdo para baixo justamente onde a\ntela é mais estreita. Encostadas à direita do bloco título+subtítulo elas\nnão custam altura nenhuma — e, de quebra, passam a estar SEMPRE no mesmo\ncanto nas três telas, que é o que faz a mão aprender um lugar só.\n\n`items-center`: alinhadas ao centro do bloco de duas linhas, não ao topo.\nAlinhado ao topo, o botão encosta no título e a dupla fica torta quando o\nsubtítulo quebra.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "9fe3ad8ae446109e5ae90b0e1d1fb01d"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:208948",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Só no DESKTOP (`lg:`), mockups 09/11/2026 — o celular não muda:\n · \"stacked\": rótulo em cima (ícone sem caixa) e número 28px embaixo,\n alinhado à esquerda, em cartão de 66px;\n · \"inline\": faixa de 54px — ícone em caixa, rótulo e número à direita;\n · \"bar\": peça da barra de busca do calendário (09/11/2026): ícone puro,\n rótulo e número na mesma linha, separada da vizinha por um fio vertical.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "ad4bbc08525d50edac4333d784f6ee41"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:209837",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Destaque visual opt-in (só usado hoje por \"Fila de Limpeza\"): borda +\ngradiente âmbar + acento lateral + ícone em caixinha, sem negrito.\nNão afeta nenhum outro uso do KpiCard (compact ou não).",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "ec0f34c7bfc0754666d9cc96f2f2a568"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:210072",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Cards que devem continuar visíveis no popup mesmo que já não pertençam\nmais à lista — hoje só os que tiveram HORÁRIO/DATA PREVISTOS ajustados.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "4b33a44930f947dea6060da94f816439"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:210264",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Pedido explícito: os cards dentro do popup precisam ficar IDÊNTICOS ao\ncard do Kanban — em vez de manter uma segunda implementação (que já\ndivergiu do Kanban antes, ver o bug do bloqueio de check-in), o popup\nagora renderiza o MESMO <ArrivalGroup>/<ArrivalCard> do Kanban, com os\nMESMOS handlers. Vem de arrivalGroupPropsFor(colMode, rows) — a mesma\nfunção que já alimenta as colunas do Kanban.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "dfd7cbf815d96bcf7c9214257a5e2387"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:241662",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "FONTE DOS BIG NUMBERS SINCRONIZADA (pedido explícito, 10/10/2026): se um\nvalor ficar longo demais para o card, a fonte encolhe — e TODOS os cards\nirmãos do grupo adotam o mesmo tamanho, para manter a simetria.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "1804255060906762133d8593d4e32bfa"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:243698",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Linha de aviso embaixo do número (ex.: \"+2 aguardando aprovação\"). No\nperíodo misto (23/09/2026) vem com as PARCELAS coloridas — verde\nrealizado, laranja fraco previsto — então aceita nó React, não só\ntexto puro.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "f8fd62250f3451a100ad8fa9969fb024"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:258470",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "A janela \"Concluir pendência\" (com a prestação de contas da despesa) mora em\n`TaskResolveDialog.tsx` desde 23/10/2026 (mockups 0i/0j/0k). O nome continua\nexportado DAQUI para que os gatilhos existentes (Pendências e o checklist\nda limpeza) não precisem mudar de import.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "28f13b2bb753def38161fcc1a18ec461"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:258839",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Rótulo de seção do formulário de pendência — dá hierarquia ao que antes\nera uma pilha de campos do mesmo tamanho (pedido explícito, 07/09/2026).",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "56b708e624e12bb9a26b2593234ea4c6"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:274248",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Limite do calendário de \"Período\" (pedido explícito, 23/09/2026: só\ndeixar escolher datas que tenham demanda real de limpeza por trás).\nOpcionais e de uso pontual — quando não informados (todos os outros\nusos deste botão, fora a aba Limpeza) o calendário continua livre,\nexatamente como sempre foi.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "921d4fd959b37a8bef68c9e16fe9519b"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:275257",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Filtro de Situação (aba Serviços, 23/10/2026). No celular é a PRIMEIRA\nlinha deste menu; no computador o mesmo filtro mora num segmento ao lado\ndo \"+\", então a linha some (`lg:hidden`).",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "d3d7ba5624f3b9e67b9e2687ab30b2f6"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:290782",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Agenda macro: ocupação de todos os imóveis nos próximos dias.\n\nOs filtros de Período/Proprietário/Cidade não vivem mais aqui como\nbotões separados — viraram um botão único (`CalendarFiltersButton`, ao\nlado do título) dentro do cabeçalho deste painel. O ESTADO continua\nvivendo no OperationWorkspace (o pai), porque também precisa afetar os\ncards \"Limpezas Realizadas\"/\"Custo Total Limpeza\" (que são irmãos deste\npainel, na aba \"Limpeza\") — por isso os valores/opções e os callbacks de\nmudança chegam tudo via props. `properties` já chega FILTRADA.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "8d33ed005e451cb14ae1e9daf6895ef8"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:292232",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Id da linha cuja prévia está aberta agora — vive no painel pai\n(`OccupancyPanel`), não aqui, para garantir que só uma exista por vez\n(ver comentário no `useState` do painel).",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "6833c0512f776ac8ab40e1e426b0d068"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:301260",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Pedido explícito: os filtros (Período/Cidade/Proprietário) que antes\nficavam numa linha própria acima deste card viraram um botão único\n(`CalendarFiltersButton`) dentro do cabeçalho, ao lado do título — por\nisso o estado/opções continuam vindo do pai (`OperationWorkspace`),\nque é quem também usa esses mesmos filtros pros cards de limpeza.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "67345afec21e651284020dbb8b2f7803"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:302006",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Filtro de Prestador (pedido explícito, 23/09/2026) — também no\ncalendário de ocupação, por vínculo do imóvel (ver `calendarProperties`\nno pai).",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "1c84a2b6c06fa53c4fb989dd109f449d"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:302393",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Mobile: exatamente 5 dias inteiros no visor.\nDesktop: o máximo de dias inteiros que couber na largura do quadrante,\nsem nunca cortar a bolinha do último dia.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "bc5ec68f4eb684360832917721f34380"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:303527",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "FIXO (pedido explícito, 16/10/2026: \"FIXO é para que não seja mais\npossível RECOLHER ou EXPANDIR\"): o calendário está sempre aberto, no\ncomputador e no celular — sem estado, sem setinha.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "bc52028762b8e4ef22421f5a7d3540d6"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:424197",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Dialog de detalhe (quem viu / quem não viu) — extraído do BarRow original\npra poder ser reaproveitado também pelo EngagementCard (cards separados do\ndesktop), sem duplicar esse JSX nos dois lugares.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "191a73d470b9e71e3339a0db344ffb5a"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:424413",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Redesign aprovado (Opção C): abas \"Viram\"/\"Não viram\" em vez das 2 listas\nempilhadas — só um grupo por vez, com mais respiro por linha (avatar de\niniciais + nome + imóvel), melhor pra quando a lista de hóspedes cresce.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "c550415d35f53c1c826967eef111ae42"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:435462",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Controlado de fora (pela coluna do Kanban) quando presente — permite\nrecolher os \"Detalhes da operação\" ao rolar a coluna. Sem isso, cai de\nvolta pro estado local de sempre.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "1420a71a82d71664b9b9257192bc6178"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:440882",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Marca este card (Check-ins) como \"Não Compareceu\" — pedido explícito,\n05/09/2026: opção no menu \"⋮\", só nos cards de check-in ainda pendentes.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "b858b5d3155e42847ae34a889b4053e2"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:441883",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Modo \"Lista\" (pedido explícito): mostra só proprietário, imóvel e os\n botões de ação (bem menores) — some com nome do hóspede, código,\n período, previsto e alertas de reserva. Reaproveita o mesmo card e os\n mesmos handlers; só a apresentação muda.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "1d6c6050f20d5a028bf2a73ac79c87ba"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:451263",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Lista + Concluídos/Não Compareceu = card mínimo (pedido explícito,\n08/09/2026): \"não deve ser apresentada qualquer info que não seja o nome\ndo proprietário, título do anúncio e botões\".\n\nSão as duas listas de ARQUIVO do quadro. Ali ninguém está operando nada:\nestá procurando um card específico para desfazer ou conferir. Período,\nprevisão, nota e alertas de reserva só alongam a linha e atrasam a busca —\no histórico completo continua a um clique (ver o popup de histórico).\n\nA etiqueta ALERTA é a exceção deliberada, por pedido explícito no mesmo\ndia: ela aparece em todo e qualquer card, inclusive aqui.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "a7746aeeb81e8c14f77af57b08c454f2"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:451935",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "CARD SEMPRE COMPACTO, QUE ABRE NO TOQUE (pedido explícito, 09/09/2026,\nmockup aprovado).\n\nO botão de trocar visualização saiu do sistema. No lugar de uma escolha\nglobal entre \"Completo\" e \"Lista\" — que obrigava a pessoa a decidir de\nantemão, para TODOS os cards, quanta informação queria ver —, cada card\nnasce compacto e abre sozinho quando você toca nele. A escolha deixa de\nser uma configuração e passa a ser um gesto, card a card.\n\n`compact` continua sendo a mesma variável de antes e continua governando o\nmesmo conjunto de detalhes; o que mudou é quem a define. A prop recebida\n(`compactProp`) segue valendo como PADRÃO, e o estado local só a sobrepõe\nquando a pessoa abre aquele card.\n\nO estado NÃO é lembrado entre aberturas da tela: tudo volta compacto.\nLembrar significaria reabrir o quadro com metade dos cards expandidos, o\nque desfaz exatamente o ganho de espaço que motivou a mudança.\n\nSÓ 1 CARD ABERTO POR VEZ (pedido explícito, 25/09/2026: \"a expansividade\npode ser apenas 1 de cada vez, e nao mais de 1 card expandido\nsimultaneamente\") — antes cada card guardava seu `openFull` sozinho, sem\nnenhum dos dois saber do outro, e vários abriam ao mesmo tempo na mesma\nlista. As props `expanded`/`onToggleExpanded` já existiam prontas (vêm\nde `ArrivalGroup`, que já tinha o \"só 1 por coluna\" implementado para\noutro uso e nunca tinha sido ligado aqui) — o card passa a obedecer o pai\nquando ele controla, com o estado local como única saída de reserva para\nquando não há pai controlando.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "4994a052e01d25afc8e1c8ede0e52559"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:455071",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "A PREVISÃO que este card mostra e edita — a do que vem A SEGUIR, não a da\nlista de origem (pedido explícito, 08/09/2026).\n\nA diferença aparece em \"Em Estadia\": o card vem da lista de CHEGADAS, mas\na chegada já aconteceu. Editar ali a previsão de check-in de quem já fez\ncheck-in não serve para nada — e o caso mais comum da operação é\nexatamente o oposto: o hóspede está dentro do imóvel e avisa a que horas\nvai sair. Por isso Em Estadia, Checkouts e Fila de Limpeza mostram a\nprevisão de SAÍDA, e só Chegadas mostra a de chegada.\n\nConcluído e Não Compareceu não têm previsão a exibir: não há próxima ação\npara prever.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "ff40685cfe573d82481eb7ac39c54e77"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:459436",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "HISTÓRICO DA RESERVA (pedido explícito, 08/09/2026).\n\nNa visão Lista, o clique no próprio card abre a jornada completa — é o\ngesto natural quando o card mostra pouca coisa. No modo Completo o card\nestá cheio de controles e um clique global roubaria o clique de todos\neles, então ali o caminho é o item do menu \"⋮\". Os dois abrem exatamente\na mesma tela.\n\nSó identificador real: a chave sintética \"ical:<id>\" não é um uuid de\nlog — nesses cards a reserva é quem identifica a estadia.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "91b0393d11ad3250d65978789bbf0665"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:514685",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Restringe de verdade os horários selecionáveis (inclusive) ao horário\n configurado do imóvel — pedido explícito do cliente (04/09/2026): antes\n só existia um aviso visual (âmbar) depois de já ter escolhido um\n horário fora da janela; agora o horário nem aparece como opção. `null`/\n omitido = sem limite (imóvel sem esse horário configurado).",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "8ebe1ab97a0756cd4e0279b3025812c8"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:51761",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "OS CARDS LEEM EXATAMENTE O MESMO INTERVALO DOS GRÁFICOS (pedido explícito,\n21/09/2026: \"os cards não estão contabilizando corretamente\").\n\nAntes os cards olhavam só o DIA DE HOJE quando não havia período\nescolhido, enquanto os gráficos/ranking já mostravam os últimos 7 dias —\ndaí \"0 limpezas\" em cima de um gráfico com 14. Agora é uma janela só:\nperíodo escolhido, ou os últimos 7 dias.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "dbd77003e82cc32fac6076e0787b7170"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:519350",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Data e horário previstos são dois campos SEPARADOS de novo (pedido\nexplícito, 05/09/2026: \"quero que fiquem separados como antes, porém\nambos no layout padrão dos tooltips\") — cada botão abre seu próprio\ntooltip (só calendário / só horário, cada um com o mesmo visual dos\ntooltips padrão do sistema), não mais um painel único com os dois juntos.\n\nMas por baixo dos panos continua sendo UMA ÚNICA sessão de edição\n(`open`/pendingDate/pendingTime compartilhados): os dois botões só trocam\nQUAL conteúdo aparece dentro do mesmo Popover (ver `openField`), sem abrir\ne fechar de verdade um popover por vez. Isso é o que preserva o ajuste\nanterior (pedido explícito, mesma data): \"não é mover depois de fechar o\ncalendário, é mover depois de fechar o TOOLTIP inteiro\" — se cada campo\ntivesse seu próprio Popover independente, fechar o de Data já confirmaria\ne moveria o card antes do usuário conseguir abrir o de Horário, voltando\nao bug original. Nada é gravado (nem o card se move) enquanto QUALQUER um\ndos dois estiver \"aberto\" — só quando o usuário clica fora dos dois\nbotões (ou aperta \"Concluir\"/Esc) é que a data e o horário pendentes são\nconfirmados juntos, numa única leva.\n\nO piso/teto do horário reage à data QUE ESTÁ SENDO escolhida (ainda não\nconfirmada) — mesma regra de \"dia mudou → sem piso/teto\" do card, só que\ncalculada aqui em cima do valor pendente, senão a lista de horários\nficaria com a janela do dia errado enquanto o usuário ainda decide.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "2b5d3cc828947c9353140290107ef27c"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:544391",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "O DIA da previsão, em palavra quando dá — \"hoje\", \"amanhã\", \"ontem\" — e na\ndata cheia quando não dá.\n\nExiste porque um horário sozinho é ambíguo: \"20:00\" de que dia? A previsão\ntem data própria (`arrival_date_override`), separada do horário, e ela pode\ncair num dia diferente do da reserva — o hóspede avisa que só chega amanhã,\na saída é antecipada. Sem esta linha, o card mostraria um horário sem dizer\nde quando ele é.\n\nPedido explícito (08/09/2026): quando é HOJE — o caso da maioria dos cards —\na palavra fica apagada, porque uma informação que se repete em quinze cards\nseguidos deixa de ser lida. Qualquer outro dia ganha destaque, e um dia que\njá passou fica vermelho: é exceção, e é o que precisa ser visto.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "56203b557168af116ea5761629c41dc5"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:546241",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "MESMA virada de noite do seletor de horário logo abaixo (corrigido\n24/09/2026): no checkout, `min` (horário de abertura, ex.: 23:00) pode\nser MAIOR que `max` (horário limite, ex.: 15:00) em minutos-desde-meia-\nnoite. Sem tratar a virada, `a > b` fazia esta função devolver `false`\npara QUALQUER horário informado pelo hóspede — todo checkout com janela\nvirada acendia o aviso \"Horário divergente do padrão\" mesmo quando o\nhorário estava certinho dentro da janela.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "28bb1db59ab7d7aae83ef8df8e929338"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:60684",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "Cards \"fixados\" no popup aberto: SÓ ajustes de data/horário previsto\nseguram o card na lista até o usuário fechar o popup no \"X\". Qualquer\noutra ação (check, não compareceu, limpeza não será realizada, desfazer)\ntira o card da tela na hora.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "edce2904f3ccf71032151d09f19ecae0"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:82790",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "\"Limpeza Prevista 7d\" (pedido explícito) — diferente do histórico\n(`getCleaningStats`, baseado em `concluded_at`), aqui a base são os\nCHECKOUTS AGENDADOS (ainda pendentes) pros próximos 7 dias: cada\ncheckout previsto vira uma limpeza esperada naquele dia. Reaproveita a\nmesma lista/lógica de \"Checkouts\" (reservas, gating etc.) via `listFn`, só\nque com `range: \"7d\"` (hoje → hoje+6).\nCusto: como o tipo de limpeza (normal/completa) só é escolhido na hora\nde concluir, o valor aqui é uma ESTIMATIVA usando o preço da limpeza\nnormal de cada imóvel (pedido explícito) — nunca um valor fechado.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "abb4cdec314fac4640b74e6375f10714"
  },
  {
    "doc_key": "rule:src/components/dashboard/OperationWorkspace.tsx:93829",
    "kind": "rule",
    "title": "Regra em OperationWorkspace.tsx",
    "content": "A tela de Limpeza tem DUAS janelas, e é a MESMA tela nas duas (pedido\nexplícito, 09/09/2026: \"não quero que abra um tooltip ao clicar em\ntendência; quero que a tela seja a mesma da visão oficial, mas que os\ndados sejam mudados para os próximos 7 dias\").\n\nAntes a previsão vivia num popup com layout próprio — outra moldura, outra\ndensidade, outro jeito de ler os mesmos gráficos. Agora só a FONTE dos\ndados muda; cards, gráficos e ranking são os mesmos componentes.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "a094d0063ac14a38e9749905f4336c1b"
  },
  {
    "doc_key": "rule:src/components/dashboard/panel-chrome.tsx:0",
    "kind": "rule",
    "title": "Regra em panel-chrome.tsx",
    "content": "AS PEÇAS DE MOLDURA DO PADRÃO \"PRESENÇA\" — um lugar só, para as três abas.\n\nPedido explícito (18/09/2026): \"não é só replicar a paleta, mas sim o\nlayout inteiro\". Até aqui cada aba tinha reescrito o seu cabeçalho de\nbloco e o seu rótulo de seção por conta própria: a Operacional usava\nponto + palavra + fio que some, a Limpeza usava só a palavra solta no topo\ndo gráfico, e os Registros usavam palavra + fio reto. Três desenhos para a\nmesma função é o que fazia as abas parecerem três produtos.\n\nAs duas peças abaixo são a forma única. Quem quiser um cabeçalho de bloco\nou um rótulo de seção chama daqui — mudar o padrão volta a ser mudar UM\narquivo, como já acontece com as cores em `card-colors.ts`.\n\nO raio dos cartões também mora aqui (`PANEL_SHELL`): 14px é o raio dos\ncartões da Operacional, e era o que os gráficos da Limpeza e os cartões de\nimóvel dos Registros não seguiam (usavam 0.3rem, quase um canto reto).",
    "source_path": "src/components/dashboard/panel-chrome.tsx",
    "audience": [],
    "content_hash": "a18d6ca9316b39358f2fa4beee31274b"
  },
  {
    "doc_key": "rule:src/components/dashboard/panel-chrome.tsx:5898",
    "kind": "rule",
    "title": "Regra em panel-chrome.tsx",
    "content": "O BOTÃO DE AÇÃO DO CABEÇALHO — uma cadeia de classes só, para todos eles.\n\nREGRA (pedido explícito, 18/09/2026: \"os botões de filtros precisam ficar\nbem mais finos... temos que colocar como regra\"). Usam isto: Filtros\n(Kanban, Limpeza e Registros), Pendências, o interruptor das janelas da\nLimpeza — e qualquer botão de ação que venha depois.\n\nAntes, cada um repetia à mão a mesma cadeia de doze classes. Eram quatro\ncópias da mesma decisão: na primeira vez que o cliente pediu \"mais baixo\",\neu mexi em três e esqueci o quarto, e foi ele quem viu pelo print.\n\nAs DUAS medidas vêm de `--ds-action-h` / `--ds-action-h-lg` em\n`styles.css`; aqui fica a forma, lá fica o número.\n\nNo celular o botão divide a largura com os irmãos e mostra o rótulo; no\ncomputador vira um quadrado só de ícone, com a altura da barra de abas, que\né a regra que o cliente fixou em 18/09/2026 (\"sendo o mesmo tamanho/altura\nda barra de menu\"). Quem usa põe o ícone e um `<span className=\"lg:hidden\">`\ncom o rótulo.",
    "source_path": "src/components/dashboard/panel-chrome.tsx",
    "audience": [],
    "content_hash": "bce3d720c4558ebbacde2cf31f29b4bd"
  },
  {
    "doc_key": "rule:src/components/dashboard/PeriodQuickFilterButton.tsx:2129",
    "kind": "rule",
    "title": "Regra em PeriodQuickFilterButton.tsx",
    "content": "ATALHO À ESQUERDA DO \"PERÍODO\" (09/11/2026, só no computador): o padrão da\npágina num clique — \"Hoje\" no Kanban, \"7 Dias\" em Serviços (hoje + 6 dias\nanteriores), \"Todo o período\" nos Registros. Ligado (bolinha cheia) quando\nnenhum período foi escolhido; clicar limpa o período e volta ao padrão.",
    "source_path": "src/components/dashboard/PeriodQuickFilterButton.tsx",
    "audience": [],
    "content_hash": "05fd261f4ae164f5bc57d5b24c3b4443"
  },
  {
    "doc_key": "rule:src/components/dashboard/PropertyAccessButton.tsx:1591",
    "kind": "rule",
    "title": "Regra em PropertyAccessButton.tsx",
    "content": "CHAVE DE ACESSO NO CARD \"EM LIMPEZA\" (mockup \"Chave de acesso no card de\nlimpeza · v2\", aprovado 30/09/2026 — \"eu quero o ícone da chave + 1 tooltip\nestilo da opção C\").\n\nPor que é assim:\n · A chave fica AO LADO do pino do Maps, nunca no lugar dele: a regra de\n 23/09/2026 diz que o botão do Maps é sempre o mesmo, em todo lugar.\n · O quadrante é o mesmo do editor de Previsão do card: casca Grafite\n Quente (`FILTER_PANEL_CLASS_ELEVATED`, 300px), 16px de folga lateral\n (`FILTER_PANEL_COLLISION`) e 8px do botão. Véu com desfoque, limite de\n 75% da altura, abrir para o lado oposto quando não cabe e \"clicar fora\n só fecha a janela do topo\" vêm do `PopoverContent` base — pedido do\n cliente nesta entrega: \"TODO E QUALQUER AJUSTE EM LAYOUT precisa seguir\n as regras que já implantamos, anti corte, clique ao fundo retorna à\n página anterior, desfoque\".\n · \"Clique ao fundo retorna à página anterior\": com a tela interna \"Passo a\n passo\" aberta, tocar fora VOLTA para \"Acesso\" em vez de fechar — mesmo\n padrão do editor de Previsão (`onOpenChange` intercepta o fechamento).\n · O quadrante mostra o nome do anúncio em largura total, com só o nome do proprietário; o pino do\n Maps saiu daqui (board de 08/11/2026) — o do card continua ao lado da chave.\n · O detalhamento (portão, fechadura, rede, senha) aparece sempre; campo vazio = \"Não cadastrado\".\n · Senhas começam DESFOCADAS; \"Mostrar\" revela todas, e elas voltam a ficar\n ocultas sempre que o quadrante fecha. Copiar funciona oculto ou não.…",
    "source_path": "src/components/dashboard/PropertyAccessButton.tsx",
    "audience": [],
    "content_hash": "a45c2ee607d55a7a91fae22410b187e6"
  },
  {
    "doc_key": "rule:src/components/dashboard/PropertyMapsButton.tsx:1559",
    "kind": "rule",
    "title": "Regra em PropertyMapsButton.tsx",
    "content": "Local dentro do prédio (01/10/2026): com o condomínio ligado, \"Copiar\nEndereço\" leva o apartamento, o andar, as vagas e o elevador na linha de\nbaixo. O link do Maps e o \"Abrir App\" não mudam.",
    "source_path": "src/components/dashboard/PropertyMapsButton.tsx",
    "audience": [],
    "content_hash": "4027c79ecd501b320ec4946e42f7c76a"
  },
  {
    "doc_key": "rule:src/components/dashboard/record-categories.ts:0",
    "kind": "rule",
    "title": "Regra em record-categories.ts",
    "content": "Vocabulário compartilhado dos REGISTROS (categorias, etapa de origem e o\nrótulo de dia), fora do componente porque duas telas o consomem: a linha\ndo tempo dentro da reserva (ReservationRecords) e a aba \"Registros\"\n(RecordsWorkspace). Mesmo motivo de `card-colors.ts` existir separado.",
    "source_path": "src/components/dashboard/record-categories.ts",
    "audience": [],
    "content_hash": "1b50fd69dd824cce84da89a6a3bd6fb7"
  },
  {
    "doc_key": "rule:src/components/dashboard/RecordSituationSheet.tsx:14208",
    "kind": "rule",
    "title": "Regra em RecordSituationSheet.tsx",
    "content": "Erro do último envio, MOSTRADO NA FOLHA. Um toast some em quatro\n segundos e não deixa rastro nenhum — foi por isso que ninguém soube\n dizer o que tinha acontecido.",
    "source_path": "src/components/dashboard/RecordSituationSheet.tsx",
    "audience": [],
    "content_hash": "bb858acdfcfe0c71275a4ebad074241a"
  },
  {
    "doc_key": "rule:src/components/dashboard/RecordsWorkspace.tsx:14101",
    "kind": "rule",
    "title": "Regra em RecordsWorkspace.tsx",
    "content": "Capa do imóvel (04/10/2026, proposta A). `undefined` = \"Por data\": o\ncartão reúne vários imóveis e não mostra foto. `null` = imóvel sem capa.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "2a36d540280566cf3f361f2e1a5bba3c"
  },
  {
    "doc_key": "rule:src/components/dashboard/RecordsWorkspace.tsx:15531",
    "kind": "rule",
    "title": "Regra em RecordsWorkspace.tsx",
    "content": "ACERVO RECOLHIDO POR PADRÃO, UM DE CADA VEZ (pedido explícito,\n10/09/2026). A tela abre mostrando só o que há para EXECUTAR; as\nminiaturas de prova ficam a um toque. E abrir um imóvel fecha o anterior,\nsenão a página volta a ser uma parede de quadradinhos.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "da56a7e41911b71c751dc4fed78c2097"
  },
  {
    "doc_key": "rule:src/components/dashboard/RecordsWorkspace.tsx:15914",
    "kind": "rule",
    "title": "Regra em RecordsWorkspace.tsx",
    "content": "PENDÊNCIAS TAMBÉM RECOLHIDAS, PELA MESMA REGRA (pedido explícito,\n11/09/2026): \"coloque também a linha PENDÊNCIAS recolhida seguindo as\nmesmas regras da linha REGISTROS\". Mesma mecânica, estado separado — a\nlinha inteira é o botão, sem seta, e abrir um imóvel fecha o anterior.\nSeparado do acervo de propósito: são duas perguntas diferentes (\"o que há\npara fazer aqui?\" e \"que provas existem aqui?\"), e amarrar as duas faria\numa abrir a outra sem ninguém ter pedido.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "921b94e2b28e53f61ef460f4945f7be2"
  },
  {
    "doc_key": "rule:src/components/dashboard/RecordsWorkspace.tsx:60559",
    "kind": "rule",
    "title": "Regra em RecordsWorkspace.tsx",
    "content": "Contador/filtro de uma categoria. Mesma casca dos KPIs da Operacional.\n\nA COR DO NÚMERO É UM SEMÁFORO, NÃO UMA ETIQUETA (pedido explícito,\n10/09/2026): zerado é BRANCO em todas as categorias — não há nada ali, nada\na sinalizar. Acima de zero, a cor diz o quanto aquilo pesa: manutenção e\ndano em vermelho (é trabalho parado), esquecidos e outros em âmbar (é\natenção), auditoria de limpeza no violeta de sempre (é rotina, não alarme)\ne \"Todos\" sempre branco, porque somar tudo não é sinal de nada.\n\nCartão zerado NÃO é mais esmaecido — todos têm a mesma tonalidade.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "0d8acd5693abba2abe9b8f2962b36ba3"
  },
  {
    "doc_key": "rule:src/components/dashboard/RecordsWorkspace.tsx:67898",
    "kind": "rule",
    "title": "Regra em RecordsWorkspace.tsx",
    "content": "O CARTÃO DO IMÓVEL EM DOIS ANDARES (mockup B, aprovado 10/09/2026).\n\nAntes era uma fileira de quadrados cinzentos com um ponto de 6px: um dano\nsem conserto e uma foto de auditoria eram visualmente o mesmo quadrado. O\ncartão passa a admitir que há duas naturezas ali dentro —\n\n A RESOLVER o que abriu pendência e ela ainda está de pé (dano,\n manutenção, objeto esquecido). Vira LINHA, com título\n legível, porque é trabalho e trabalho precisa de nome.\n REGISTROS o resto. Continua miniatura, porque é prova.\n\nSem nada em aberto o primeiro andar não existe e o cartão fica igual ao de\nantes — a mesma regra de sempre: o aviso só aparece quando há aviso.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "1bede5e40def9ea40c009fa805397bcc"
  },
  {
    "doc_key": "rule:src/components/dashboard/RecordsWorkspace.tsx:68625",
    "kind": "rule",
    "title": "Regra em RecordsWorkspace.tsx",
    "content": "A FAIXA LATERAL DO CARTÃO DO IMÓVEL (pedido explícito, 10/09/2026).\n\nMesma barra de 3px dos cards do Kanban, mas dizendo outra coisa: aqui ela\nresponde \"o que mais tem neste imóvel?\" antes de a pessoa ler qualquer\nlinha. A cor é a da CATEGORIA MAIS FREQUENTE entre os registros daquele\nimóvel, com UMA exceção pedida pelo cliente:\n\n \"só nunca usar a cor da auditoria de limpeza quando tiver registro de\n outras categorias junto. só usar a cor da auditoria da limpeza quando só\n tiver isso no imóvel\"\n\nFaz sentido: auditoria é ROTINA — todo imóvel limpo gera vídeo, então ela\nganharia quase sempre na contagem e a faixa viraria uma fileira roxa que não\ninforma nada. Tirando-a da disputa, a faixa passa a mostrar o que exige\natenção; roxo então significa exatamente \"aqui só há prova de limpeza, nada\npendente\".\n\nEmpate: vence a mais grave — dano, depois manutenção, depois esquecidos,\ndepois outros.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "ac3013773b1e44cf4e096d38a8c66d5a"
  },
  {
    "doc_key": "rule:src/components/dashboard/RecordsWorkspace.tsx:69591",
    "kind": "rule",
    "title": "Regra em RecordsWorkspace.tsx",
    "content": "O DEGRADÊ MORA DENTRO DA BARRA (pedido explícito, 10/09/2026).\n\nA primeira tentativa deixava a cor sangrar para dentro do cartão e o\ncliente cortou na hora: \"eu não quero que a cor vaze para o quadrante, eu\nsó quero que o efeito da barra conceda uma leveza na cor, sem torná-la\ngritante\".\n\nEntão a faixa continua sendo SÓ a faixa — nada invade o conteúdo. O que\nmudou é que ela deixou de ser um bloco chapado: cheia na quina de fora e\ndissolvendo até quase transparente do lado de dentro. De longe continua\ndizendo a cor; de perto é um fio de luz, não um adesivo.\n\nDois botões de ajuste, se quiser calibrar: a LARGURA (`w-[4px]`) e a\nOPACIDADE das duas pontas do degradê.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "97b6f9784d7da10988b59a2e367b62d3"
  },
  {
    "doc_key": "rule:src/components/dashboard/ServiceSituationUi.tsx:1818",
    "kind": "rule",
    "title": "Regra em ServiceSituationUi.tsx",
    "content": "ABA SERVIÇOS — as peças de \"situação\" (mockups aprovados, 23/10/2026).\n\n · `NewServiceButton` o \"+\" da aba: abre \"Sobre o que é a situação?\".\n Limpeza cai no passo 1 de \"Nova limpeza\"; as demais abrem a trilha de\n duas perguntas (imóvel/reserva) e depois a folha de registro de sempre,\n já com a situação escolhida.\n · `SituationPickerDialog` a janela da lista: casca grafite quente de 280px\n (a dos quadrantes de Filtros), 16px de folga da borda no celular,\n nunca mais alta que a tela. Título e busca fixos; a lista rola com\n barra fina; \"Adicionar situação\" fica fixo no pé.\n · `SituationForm` (dentro da mesma janela da lista) \"Nova situação\": só título (Title Case automático,\n menos de/da/do/das/dos/e) e Detalhamento, que vira a descrição da\n situação na lista.\n · `SituationFilterSegment` / `SituationOptionRow` o filtro de situação\n (escolha única, com contagem, só das situações COM dado no período).",
    "source_path": "src/components/dashboard/ServiceSituationUi.tsx",
    "audience": [],
    "content_hash": "e0960c32696e4f682ca8f9dac0cb9e84"
  },
  {
    "doc_key": "rule:src/components/dashboard/TaskAttachments.tsx:2107",
    "kind": "rule",
    "title": "Regra em TaskAttachments.tsx",
    "content": "Sobe os anexos retidos e grava cada um como registro da pendência. Chamar\nDEPOIS que a pendência existe (criação) ou foi concluída (comprovação).\nFalha de um arquivo não derruba os outros — nem a ação principal, que já\naconteceu.",
    "source_path": "src/components/dashboard/TaskAttachments.tsx",
    "audience": [],
    "content_hash": "abda222d5c7f7b14809f0a094bc3ec59"
  },
  {
    "doc_key": "rule:src/components/dashboard/TaskResolveDialog.tsx:0",
    "kind": "rule",
    "title": "Regra em TaskResolveDialog.tsx",
    "content": "\"CONCLUIR PENDÊNCIA\" — janela de prestação de contas da despesa.\n\nImplementação FIEL dos mockups aprovados em 23/10/2026:\n · 0i \"Despesa clean\" — a janela compacta;\n · 0j \"Diferença\" — confirmação quando \"Valor a pagar\" ≠ \"Valor da resolução\";\n · 0k \"Quem deve pagar\" — regras do seletor de partes.\n\nSubstitui o `TaskResolveDialog` que morava dentro do `OperationWorkspace`\n(que segue exportando o MESMO nome, agora vindo daqui — os dois gatilhos,\nPendências e checklist da limpeza, continuam intactos).\n\nREGRAS DO SELETOR \"QUEM DEVE PAGAR\" (mockup 0k — a situação está sempre\natrelada a um imóvel e, às vezes, a uma reserva; quem NÃO teve a ver com ela\nnão pode ser trocado):\n · Proprietário — FIXO: o dono do imóvel da pendência (campo travado);\n · Hóspede — FIXO: o da reserva vinculada (travado). Sem reserva, a\n opção fica indisponível;\n · Anfitrião — a própria empresa da conta (nome fantasia cadastrado, em\n UMA linha com reticências). Sem campo extra;\n · Prestador — o ÚNICO escolhível: \"Qual prestador?\" abre a lista dos\n prestadores cadastrados (busca por nome, cidade ou tipo).\nO servidor repete essas regras (tasks.functions.ts → resolveParty): a tela\nguia, o servidor garante.\n\nDIFERENÇA: se \"Valor a pagar\" ≠ \"Valor da resolução\" (para cima OU para\nbaixo), ao Concluir pergunta-se para quem vai a diferença. Não existe\n\"ninguém, só registrar\" (removido a pedido).\n\nTudo é OPCIONAL, como sempre: dá para concluir com tudo em branco.",
    "source_path": "src/components/dashboard/TaskResolveDialog.tsx",
    "audience": [],
    "content_hash": "8d3f18e2c6903bd49d0d42ecb7202428"
  },
  {
    "doc_key": "rule:src/components/dashboard/TaskResolveDialog.tsx:21061",
    "kind": "rule",
    "title": "Regra em TaskResolveDialog.tsx",
    "content": "Prestador do destino da diferença — só pedido quando nenhum prestador foi\nescolhido antes (nem em \"Quem resolveu\", nem em \"Quem deve pagar\").",
    "source_path": "src/components/dashboard/TaskResolveDialog.tsx",
    "audience": [],
    "content_hash": "0d9dfd3d8aca763c5aa35c493bfa6b5c"
  },
  {
    "doc_key": "rule:src/components/dashboard/TrailParts.tsx:7404",
    "kind": "rule",
    "title": "Regra em TrailParts.tsx",
    "content": "Lista de cartões de imóvel (mockup Novo registro, 15/11/2026): SEM fundo de lista (só os cartões),\ncada imóvel é um cartão separado (6px de respiro); a busca não tem preenchimento (só ícone, texto e\nfilete); a barra de rolagem fina (3px) é desenhada por cima, na borda direita, sem deixar calha\nvazia sob a cor da seleção.",
    "source_path": "src/components/dashboard/TrailParts.tsx",
    "audience": [],
    "content_hash": "09891d3d05a2d9ab51fa9ad3a925779d"
  },
  {
    "doc_key": "rule:src/components/editor/Stepper.tsx:762",
    "kind": "rule",
    "title": "Regra em Stepper.tsx",
    "content": "\"window\": locais internos (janelas, seções dentro de páginas) usam as abas em pílula (regra de 02/12/2026);\n \"page\": só o menu das páginas principais mantém a barra `ds-tabs`.",
    "source_path": "src/components/editor/Stepper.tsx",
    "audience": [],
    "content_hash": "1f2a462b1a5301dc3312e84e941f00ab"
  },
  {
    "doc_key": "rule:src/components/FloatingDock.tsx:0",
    "kind": "rule",
    "title": "Regra em FloatingDock.tsx",
    "content": "Botão flutuante único do painel (pedido explícito, 07/09/2026).\n\nAntes o canto tinha o botão do Atendimento e nada mais. Com a chegada do\nAssistente, empilhar um segundo botão bagunçaria o canto — e o dock já é\narrastável, então os dois teriam que se mover juntos. A decisão foi um botão\nsó, na cor de destaque, que abre um menu com as duas opções.\n\nA movimentação é a mesma de antes, de propósito: arrastar na vertical, com a\nposição guardada no aparelho. Quem já tinha o hábito de subir o botão para\nele não cobrir um card continua conseguindo.\n\nO Atendimento não é reimplementado aqui: escolher \"Atendimento\" dispara o\nmesmo evento (`handoff-dock:open`) que os cards já usam para abrir uma\nconversa, e o FloatingHandoffDock — que segue montado, só que sem botão\npróprio — responde. Uma porta de entrada, uma implementação.",
    "source_path": "src/components/FloatingDock.tsx",
    "audience": [],
    "content_hash": "f16ed5d69a4cb9d16877ddc6f8455d00"
  },
  {
    "doc_key": "rule:src/components/GuestPushStep.tsx:0",
    "kind": "rule",
    "title": "Regra em GuestPushStep.tsx",
    "content": "O ÚLTIMO PASSO DO PRIMEIRO ACESSO: as notificações (11/09/2026).\n\nPedido: \"quero forçar o hóspede a aceitar as notificações no momento em que\nele confirma os dados do formulário de primeiro acesso\".\n\nForçar não existe — permissão de navegador é uma pergunta que se faz UMA\nvez, e um \"Bloquear\" é definitivo até a pessoa mexer nas configurações do\nsite. O que existe é pedir no melhor momento possível, e este é ele: o\nhóspede acabou de digitar nome, telefone e datas, e está esperando a chave\nda casa. Boa vontade não fica mais alta que isso.\n\nPor isso a tela é uma PERGUNTA MACIA: ela explica o ganho e só então dispara\na caixinha do navegador, para quem disse sim. Quem toca em \"Agora não\" sai\nsem queimar a permissão e pode aceitar depois, pelo chat.\n\nE O IPHONE. Medido em `guide_access_logs`: 71% dos hóspedes deste sistema\nchegam pelo iPhone, e a Apple não oferece notificação web no Safari comum —\nsó para sites instalados na Tela de Início. Não é permissão que dê para\npedir: a função não existe naquele contexto. Para eles a tela vira instrução\nde instalação, curta e ilustrada, com saída livre. Fingir que o botão\nresolveria seria mentir para a maioria dos hóspedes.",
    "source_path": "src/components/GuestPushStep.tsx",
    "audience": [],
    "content_hash": "761bb7887d9e424202b492fd9eec4277"
  },
  {
    "doc_key": "rule:src/components/guias/GuideCard.tsx:1688",
    "kind": "rule",
    "title": "Regra em GuideCard.tsx",
    "content": "Toque em qualquer ponto do card (10/10/2026, pedido explícito) abre o menu\n\"⋯\" que já existe. Mesmo guarda dos cards do Kanban: cliques nascidos em\nalgo interativo (checkbox, chat, interruptor, o próprio ⋯) são ignorados,\nentão todo controle novo já nasce protegido.",
    "source_path": "src/components/guias/GuideCard.tsx",
    "audience": [],
    "content_hash": "e530d47f41036478426105a52cc8e369"
  },
  {
    "doc_key": "rule:src/components/guide/BottomNav.tsx:505",
    "kind": "rule",
    "title": "Regra em BottomNav.tsx",
    "content": "Quando definido, só o item com esta key responde a toque — os demais\nficam visualmente apagados e travados. Usado durante o onboarding\npós-formulário: o hóspede vê o menu real, com \"Chegada\" selecionado,\nmas não consegue navegar pra outra aba até concluir as etapas.",
    "source_path": "src/components/guide/BottomNav.tsx",
    "audience": [],
    "content_hash": "7fa56c1c8d21bcdba236dfb5c4726edf"
  },
  {
    "doc_key": "rule:src/components/guide/PredictedTimeCard.tsx:2364",
    "kind": "rule",
    "title": "Regra em PredictedTimeCard.tsx",
    "content": "A OUTRA data confirmada da estadia (chegada quando kind=checkout, e\nvice-versa) — só para validar limites, nunca aparece na tela deste lado.",
    "source_path": "src/components/guide/PredictedTimeCard.tsx",
    "audience": [],
    "content_hash": "4b056f844b34d3d93af5e18a12f36a27"
  },
  {
    "doc_key": "rule:src/components/guide/StayActionBar.tsx:2589",
    "kind": "rule",
    "title": "Regra em StayActionBar.tsx",
    "content": "Ainda não chegou o horário previsto de chegada — a barra continua na\ntela (nunca some), só troca pro visual \"apagado\" e a legenda passa a\nser `lockedReason`. O toque continua chamando `onTap` normalmente: quem\ndecide mostrar o motivo é a página do guia, não este componente.",
    "source_path": "src/components/guide/StayActionBar.tsx",
    "audience": [],
    "content_hash": "2dc2f5a02f7f41d617d3a1bc59dba09e"
  },
  {
    "doc_key": "rule:src/components/GuideAccessGate.tsx:40118",
    "kind": "rule",
    "title": "Regra em GuideAccessGate.tsx",
    "content": "Datas confirmadas da reserva (yyyy-MM-dd) — limites da previsão de\nchegada/saída: chegada nunca antes de `checkinISO`; saída nunca depois\nde `checkoutISO`.",
    "source_path": "src/components/GuideAccessGate.tsx",
    "audience": [],
    "content_hash": "c84a0e7b0fea8e95741bd6e26746f9f2"
  },
  {
    "doc_key": "rule:src/components/GuideAccessGate.tsx:6371",
    "kind": "rule",
    "title": "Regra em GuideAccessGate.tsx",
    "content": "Itens do menu inferior real do guia — mostrado em tela cheia por trás\ndo formulário, com \"Chegada\" travado (o hóspede não navega pra outra\naba antes de se identificar).",
    "source_path": "src/components/GuideAccessGate.tsx",
    "audience": [],
    "content_hash": "a01a4d9f91ff2ee14ed37a261a0e63ae"
  },
  {
    "doc_key": "rule:src/components/GuideAccessGate.tsx:7359",
    "kind": "rule",
    "title": "Regra em GuideAccessGate.tsx",
    "content": "Horário máximo de check-in do imóvel — teto da previsão de chegada\n(pedido explícito, 05/09/2026, mesma regra já aplicada no painel do\nanfitrião).",
    "source_path": "src/components/GuideAccessGate.tsx",
    "audience": [],
    "content_hash": "a316426ba5b0c0ef8c0a2216d094e32c"
  },
  {
    "doc_key": "rule:src/components/GuideAiChat.tsx:8570",
    "kind": "rule",
    "title": "Regra em GuideAiChat.tsx",
    "content": "true quando qualquer outro popup/onboarding já está na tela (tour de\nprimeiro acesso, diálogo de PIN, etc.) — nesse caso o popup sugestivo\nnunca aparece por cima; só quando a tela estiver limpa.",
    "source_path": "src/components/GuideAiChat.tsx",
    "audience": [],
    "content_hash": "872221f36316c88d42026deaec7339ff"
  },
  {
    "doc_key": "rule:src/components/GuideAiChat.tsx:8811",
    "kind": "rule",
    "title": "Regra em GuideAiChat.tsx",
    "content": "Px a mais acima da posição salva — quando a barra \"Já acessei\"/\"Já saí\"\nestá na tela, o botão do assistente sobe junto para não ficar por cima.",
    "source_path": "src/components/GuideAiChat.tsx",
    "audience": [],
    "content_hash": "66fe218bf954aecaa898288c8ca66298"
  },
  {
    "doc_key": "rule:src/components/handoff/atd-window.tsx:0",
    "kind": "rule",
    "title": "Regra em atd-window.tsx",
    "content": "JANELAS DO ATENDIMENTO (mockups ATD-D04…D16 / M05…M17, aprovados em 23–26/11/2026). Casca, cabeçalho, linhas\nde opção, busca de janela, botões, rótulos, seletor segmentado e a chave compacta — as MESMAS classes do mockup.\nRegras: sem bordas na casca (23/11/2026), título 14px negrito em uma linha com reticências e subtítulo 12px,\n\"X\" de canto ou \"‹ Voltar\" no lugar dele quando há etapa anterior (`onBack`), tudo centralizado na tela.",
    "source_path": "src/components/handoff/atd-window.tsx",
    "audience": [],
    "content_hash": "0226de1968c397bb3c99cc7aaca95269"
  },
  {
    "doc_key": "rule:src/components/handoff/AudioRecorderButton.tsx:352",
    "kind": "rule",
    "title": "Regra em AudioRecorderButton.tsx",
    "content": "Começa a gravar sozinho ao montar, sem esperar o clique no microfone.\nUsado pelos \"Registros da reserva\" (07/09/2026): lá a categoria é\nperguntada ANTES, e a gravação precisa começar assim que a pessoa\nescolhe — sem um segundo toque. O chat com hóspede não passa esta prop\ne segue exatamente como antes (só grava ao tocar no microfone).",
    "source_path": "src/components/handoff/AudioRecorderButton.tsx",
    "audience": [],
    "content_hash": "72ecc10611abbec39b47addf405d3ed6"
  },
  {
    "doc_key": "rule:src/components/handoff/ConversationView.tsx:0",
    "kind": "rule",
    "title": "Regra em ConversationView.tsx",
    "content": "CONVERSA DO ATENDIMENTO (mockups ATD-D02…D18 / ATD-M03…M21, CANC, REG-D01/M01, aprovados em 23–26/11/2026).\n\nLayouts INDIVIDUAIS por visão (25/11/2026: o que muda no celular não replica no desktop e vice-versa):\n - desktop: cabeçalho de painel (título 17px + ações no canto, proprietário, e a reserva numa única linha num\n quadrante sem fundo próprio);\n - celular: tela cheia com `TelaCheiaTop` (barra do sistema, data e \"‹ Voltar\" à direita, 05/12/2026); título, proprietário e o quadrante\n da reserva em três linhas com as ações. Com o teclado aberto o quadrante SEMPRE recua para uma linha (hóspede\n com reticências + período) e volta ao fechar; tocar no quadrante alterna recolher/expandir (aberto ou fechado).\nFaixas de ponta a ponta: Motivo (rosa, abre a janela Motivo do Encaminhamento), Decisão da Equipe (azul, presa\nabaixo da mensagem do hóspede, corre com a conversa), Nota Interna (bege, a mais recente, \"Ver (n)\") e a pausa\nda IA (âmbar). Ao clicar numa opção da decisão o campo bloqueia até a IA entregar a resposta.\nSem logo do Airbnb ou ícone de canal ao lado do nome do hóspede (25/11/2026). Tema do app (sem tema fixo).",
    "source_path": "src/components/handoff/ConversationView.tsx",
    "audience": [],
    "content_hash": "f45f9e20a6a83006136d30e7d0683356"
  },
  {
    "doc_key": "rule:src/components/handoff/InstructAiWindow.tsx:0",
    "kind": "rule",
    "title": "Regra em InstructAiWindow.tsx",
    "content": "JANELA \"INSTRUIR A IA\" (mockups ATD-D12/D13/D14 e M13/M14/M15, aprovados em 24–26/11/2026). Abre pela janela\nMotivo do Encaminhamento, na MESMA janela (\"‹ Voltar\" volta ao motivo):\n - Pergunta da IA (o que ela perguntou à equipe ao encaminhar) e Sua Instrução (texto livre ou ditado);\n - situação regional confirmada: \"Aplicar às N Conversas Afetadas\" (a IA avalia em cada uma);\n - \"Ensinar a IA para as Próximas\": a instrução vira aprendizado nos imóveis escolhidos (padrão: só o imóvel\n desta conversa). Quem pode aprovar ativa na hora; os demais mandam para Aprendizados (apoio muda conforme a\n permissão). Com vários imóveis, a IA avisa de forma ESPECÍFICA quando o item físico difere entre eles;\n - \"Enviar à IA\": a IA avalia se ainda precisa responder ao hóspede e só envia o que ficou em aberto.\nEtapa \"Imóveis\" na mesma janela: busca, Selecionar Todos, \"N Selecionados\" + X, no máximo 5 visíveis, Confirmar.",
    "source_path": "src/components/handoff/InstructAiWindow.tsx",
    "audience": [],
    "content_hash": "23f7c5c799a50b018c622d9adcbdb3af"
  },
  {
    "doc_key": "rule:src/components/handoff/RegionalWindow.tsx:0",
    "kind": "rule",
    "title": "Regra em RegionalWindow.tsx",
    "content": "SITUAÇÃO REGIONAL (mockups REG-D02/D03 e M02/M03, aprovados em 23–26/11/2026).\n - `RegionalWindow`: \"Marcar Situação Regional\" (Tipo, Cidade travada = a do imóvel, Bairros, Texto Para a IA,\n Vale Por 3 h · 6 h · 12 h · 24 h) e a edição da situação ativa (mesma janela).\n - `RegionalBanner`: faixa da situação ativa acima da lista (desde · expira · usada em N conversas, lápis e\n Encerrar).",
    "source_path": "src/components/handoff/RegionalWindow.tsx",
    "audience": [],
    "content_hash": "36170b404b0f3511b5fbfaea7268c7cf"
  },
  {
    "doc_key": "rule:src/components/handoff/stay-view.tsx:0",
    "kind": "rule",
    "title": "Regra em stay-view.tsx",
    "content": "Dados da reserva no ATENDIMENTO (mockups ATD-D/M, aprovados em 23–26/11/2026). Usado pelos cards da lista e\npelo cabeçalho da conversa. Sem tabela rotulada (Período/Estadia/Reserva) e sem etiquetas de fase:\n - hóspede com o ícone de pessoa;\n - período \"dd/mm/aaaa → dd/mm/aaaa\" na COR DA ETAPA (a mesma do card do Kanban), com Hoje/Amanhã/Ontem/\n Anteontem/Depois de Amanhã no lugar da data, SEMPRE em negrito (regra global de 23/11/2026);\n - \"N noites · N hóspedes · CÓDIGO\" em tom secundário, com o botão de copiar o código logo à direita\n (regra global de 24/11/2026).\nA barra lateral do card continua na cor da fase (`stayBarClass`).",
    "source_path": "src/components/handoff/stay-view.tsx",
    "audience": [],
    "content_hash": "48c85fdbcd4ad9af327ce0d551cfc894"
  },
  {
    "doc_key": "rule:src/components/onboarding/OnboardingShell.tsx:1023",
    "kind": "rule",
    "title": "Regra em OnboardingShell.tsx",
    "content": "Moldura do passo a passo (board 2.4/2.5, regras do titular de 11/12/2026): enquanto a conta não tem anúncio\nativo NÃO há menu (sidebar, barra inferior nem hambúrguer de navegação). No computador, um botão único de conta\n(\"Conectado como\") com as opções por extenso; no celular, o botão de menu abre SÓ essas opções. Logo + nome no\nmesmo lugar de sempre. O botão de ajuda fica do cadastro em diante, com os atalhos da etapa.",
    "source_path": "src/components/onboarding/OnboardingShell.tsx",
    "audience": [],
    "content_hash": "8d4705288afa3ec476b79119186aeb4c"
  },
  {
    "doc_key": "rule:src/components/playbook/PlaybookPage.tsx:12115",
    "kind": "rule",
    "title": "Regra em PlaybookPage.tsx",
    "content": "DOSSIÊ SEM CAMPOS VAZIOS (24/10/2026): campo manual opcional sem valor não aparece.\nSó os campos-padrão abaixo ficam sempre visíveis; os demais entram pelo\n\"Adicionar campo\" da seção e somem de novo quando o valor é excluído.",
    "source_path": "src/components/playbook/PlaybookPage.tsx",
    "audience": [],
    "content_hash": "5d27ea4b7a2f75bb693e41bf281c2a34"
  },
  {
    "doc_key": "rule:src/components/PushNotificationBanner.tsx:2139",
    "kind": "rule",
    "title": "Regra em PushNotificationBanner.tsx",
    "content": "ATIVAR SOZINHO ASSIM QUE A PERMISSÃO ABRIR (11/09/2026).\n\nPedido: \"quando clicar em ativar, já ative imediatamente\". Num aparelho\nnormal é exatamente o que acontece — a caixinha do navegador abre na mesma\ntela, a pessoa toca em Permitir e pronto.\n\nO problema é o aparelho BLOQUEADO: ali o navegador não mostra caixinha\nnenhuma, por definição. A única saída é a configuração do site, e isso\nsignifica sair do app e voltar. O que dá para eliminar é o TOQUE A MAIS na\nvolta: `navigator.permissions` avisa quando a permissão muda, mesmo que a\nmudança tenha acontecido na tela de configurações do navegador. Então a\npessoa libera lá, volta, e o aviso JÁ SUMIU — ativado sozinho.\n\n`visibilitychange` é a rede de segurança para os navegadores que não\ndisparam `onchange` (o Safari é um deles).",
    "source_path": "src/components/PushNotificationBanner.tsx",
    "audience": [],
    "content_hash": "da7649818f82fcaae85f754585ead489"
  },
  {
    "doc_key": "rule:src/components/records/RecordComposer.tsx:1669",
    "kind": "rule",
    "title": "Regra em RecordComposer.tsx",
    "content": "Muda quando o pai consumiu o conteúdo (categoria escolhida): só então o campo é limpo. Cancelar a\n escolha da categoria mantém o texto/áudio no campo.",
    "source_path": "src/components/records/RecordComposer.tsx",
    "audience": [],
    "content_hash": "92f9ed8ab35c6f7e29e0921f519620ae"
  },
  {
    "doc_key": "rule:src/components/ResponsiveDialog.tsx:1282",
    "kind": "rule",
    "title": "Regra em ResponsiveDialog.tsx",
    "content": "true (padrão, comportamento inalterado): o conteúdo inteiro (cabeçalho +\ncorpo + rodapé) rola como um bloco único — é preciso descer até o fim\npara alcançar o rodapé.\nfalse: o próprio conteúdo controla o scroll internamente (ex.: cabeçalho\ne rodapé fixos, só a área do meio rola) — use quando o rodapé precisa\nficar sempre visível na tela.",
    "source_path": "src/components/ResponsiveDialog.tsx",
    "audience": [],
    "content_hash": "d8d103f972a9c212fdf3caff1c946ead"
  },
  {
    "doc_key": "rule:src/components/ui/dialog.tsx:2001",
    "kind": "rule",
    "title": "Regra em dialog.tsx",
    "content": "JANELA \"COMO PÁGINA\" (regra global, 22/10/2026): no tablet e no celular (abaixo de `lg`) a\njanela NÃO é tela cheia — fica logo abaixo do cabeçalho do sistema (60px + 20px de respiro),\ncom 10px nas laterais, sem \"X\": quem fecha é o \"Voltar\" no canto superior direito, na mesma\nlinha da data (`DialogDateRow`). No computador (lg+) segue centralizada, com o \"X\" de canto.\nJanelas pequenas (confirmações, menus, passos) NÃO usam esta prop e mantêm o \"X\".",
    "source_path": "src/components/ui/dialog.tsx",
    "audience": [],
    "content_hash": "bfd4a5d88d8cf5ea3dff86d396221039"
  },
  {
    "doc_key": "rule:src/components/ui/dialog.tsx:2666",
    "kind": "rule",
    "title": "Regra em dialog.tsx",
    "content": "\"VOLTAR\" DE CANTO (11/11/2026, regra do sistema inteiro): quando a ação da janela é voltar (detalhe →\nlista na MESMA janela), informe `onBack`. A aba do canto superior direito vira \"‹ Voltar\" no lugar do\n\"X\" (o cabeçalho reserva `pr-24`). Sem `onBack`, o \"X\" de sempre.",
    "source_path": "src/components/ui/dialog.tsx",
    "audience": [],
    "content_hash": "7d4f78258c02dc2fe75ec85309cf30db"
  },
  {
    "doc_key": "rule:src/components/ui/error-boundary.tsx:1061",
    "kind": "rule",
    "title": "Regra em error-boundary.tsx",
    "content": "Erros que este bloco NÃO deve segurar (ex.: `notFound`/`redirect` do roteador, que têm tratamento próprio mais\nacima). Devolvendo `false`, o erro é relançado para o limite de cima.",
    "source_path": "src/components/ui/error-boundary.tsx",
    "audience": [],
    "content_hash": "c12fd843096f637f69c6ea6abb9ae363"
  },
  {
    "doc_key": "rule:src/components/ui/selection-bar.tsx:69",
    "kind": "rule",
    "title": "Regra em selection-bar.tsx",
    "content": "PADRÃO DE SELEÇÃO MÚLTIPLA (regra do sistema, mockup IA no Airbnb, 15/11/2026):\n - entra segurando um item (toque longo), SEM checkbox; depois é só tocar nos demais;\n - item selecionado ganha `SELECTED_ITEM_CLASS` (tom neutro: 9% do texto sobre o cartão no claro, 20% no escuro);\n - a linha de controle é `SelectionBar`, logo ABAIXO do campo de busca (a busca vem primeiro), em\n duas pontas (decisão de 16/11/2026): \"Selecionar Todos\" / \"Desmarcar Todos\" à ESQUERDA, alinhado ao\n título da janela, e \"N Selecionados\" (negrito) + X \"Remover seleção\" à DIREITA. O \"N Selecionados\" e o X\n só aparecem com 1 ou mais itens selecionados; sem seleção sobra só o \"Selecionar Todos\".\n Janela somente leitura não mostra a linha.",
    "source_path": "src/components/ui/selection-bar.tsx",
    "audience": [],
    "content_hash": "63d9e8951aeded6d024699016465e4f9"
  },
  {
    "doc_key": "rule:src/components/ui/tela-cheia-top.tsx:1268",
    "kind": "rule",
    "title": "Regra em tela-cheia-top.tsx",
    "content": "TOPO DA JANELA DE TELA CHEIA NO CELULAR (mockup \"TelaCheia-01/02\" opção A, aprovado em 22/11/2026: \"sempre\no botão voltar, e exatamente nessa posição\"). Repete o cabeçalho do sistema (menu, marca e tema) e, logo\nabaixo, a data dourada com o \"‹ Voltar\" à direita — o título e o subtítulo da própria janela vêm em seguida,\nno tamanho do título de página (ver `.sg-tela-cheia` em styles.css). Só aparece abaixo de 768px (`md`), o mesmo\ncorte do `.sg-tela-cheia` e do `useIsMobile()`: de 768px para cima a janela é modal flutuante, sem este topo.\n\"‹ Voltar\" volta uma camada (`onBack`) ou fecha a janela. O menu fecha a janela e abre o menu lateral.",
    "source_path": "src/components/ui/tela-cheia-top.tsx",
    "audience": [],
    "content_hash": "763fa2c350a1a9665f061b56abdb157e"
  },
  {
    "doc_key": "rule:src/components/ui/tela-cheia-top.tsx:3303",
    "kind": "rule",
    "title": "Regra em tela-cheia-top.tsx",
    "content": "Janela de tela cheia que NÃO é um Dialog do Radix (ex.: central de atendimento do botão flutuante, 04/12/2026):\no menu e o \"‹ Voltar\" fecham por aqui em vez do `DialogPrimitive.Close`.",
    "source_path": "src/components/ui/tela-cheia-top.tsx",
    "audience": [],
    "content_hash": "b8dce226c3283579ce0d5248d6e1072c"
  },
  {
    "doc_key": "rule:src/components/ui/tela-cheia-top.tsx:3672",
    "kind": "rule",
    "title": "Regra em tela-cheia-top.tsx",
    "content": "Tela de UM imóvel com capa (regra global de 02/12/2026, `PropertyCover`): a data e o \"‹ Voltar\" são desenhados\nSOBRE a foto pela própria tela, então aqui fica só a barra do sistema.",
    "source_path": "src/components/ui/tela-cheia-top.tsx",
    "audience": [],
    "content_hash": "2f2e84600240719ad3ba9e8080d9acd4"
  },
  {
    "doc_key": "rule:src/lib/access-pin-window.server.ts:0",
    "kind": "rule",
    "title": "Regra em access-pin-window.server.ts",
    "content": "Janela de liberação do código de acesso (Wi-Fi/portão/fechadura) protegido\npor `access_codes_pin`.\n\nRegra de negócio do guia (`pinReleaseAt`): o código só deve ficar\ndisponível a partir de 24h antes do horário de check-in até o horário de\ncheck-out da reserva vigente. Este módulo replica exatamente a mesma\nfórmula (24h antes do check-in, horário de check-out como fechamento)\nno caminho que\nefetivamente libera os dados para o hóspede (`getPublicGuide` /\n`submitAccessPin`, em `src/lib/guide.functions.ts`) — hoje esse caminho só\nconfere se o PIN digitado bate com o cadastrado, sem nenhuma checagem de\ndata, permitindo acesso fora da janela sempre que o PIN correto é\ninformado (ex.: código reutilizado após o check-out, ou compartilhado\nantes da liberação prevista).\n\nQuando a propriedade não tem NENHUMA reserva/registro de chegada\ncadastrado (nem `guide_access_logs`, nem `property_reservations`\nsincronizada do Airbnb), não há dado real contra o qual aplicar a janela —\nnesse caso mantemos o comportamento atual (liberado só pelo PIN), para não\nquebrar anfitriões que usam esse campo sem registrar chegadas no sistema.",
    "source_path": "src/lib/access-pin-window.server.ts",
    "audience": [],
    "content_hash": "472982f8ac09b0dc9a5fe604246e974b"
  },
  {
    "doc_key": "rule:src/lib/airbnb-accounts.server.ts:0",
    "kind": "rule",
    "title": "Regra em airbnb-accounts.server.ts",
    "content": "CONTAS DO AIRBNB (Channex) — uma conta do sistema pode ter VÁRIAS contas do\nAirbnb conectadas; cada uma é um canal da Channex e traz os próprios anúncios.\n\n- O registro (`airbnb_accounts`) diz a qual conta do sistema cada canal pertence.\n- Canais que já têm anúncios importados (`property_listing_raw_data`) são\n registrados sozinhos na primeira consulta, para as contas que já existiam.\n- Conectar uma conta nova usa o IFrame oficial da Channex (token de uso único).\n\n- Desconectar NUNCA desativa o canal na Channex (o anfitrião e outros serviços podem usá-lo):\n desliga o app Messages (anúncios e gêmeos), pausa a sincronização e arquiva os imóveis.\n- Reconectar retoma só o que a desconexão pausou; o que foi desativado à mão continua inativo.\n\nSomente servidor. Nunca envia calendário, preço ou disponibilidade.",
    "source_path": "src/lib/airbnb-accounts.server.ts",
    "audience": [],
    "content_hash": "91f53b5ebefe7bf29aa5d6a21dc3596d"
  },
  {
    "doc_key": "rule:src/lib/airbnb-direct-sender.server.ts:0",
    "kind": "rule",
    "title": "Regra em airbnb-direct-sender.server.ts",
    "content": "Envio direto de mensagens no Airbnb com a conta escolhida no seletor de\nassinatura (\"carimbo\"), sem remapear o anúncio na Channex.\n\nO proxy usa a autenticação do canal escolhido, sem expor o token OAuth.\nO corpo de POST fica em request.payload; request.params não envia o corpo.\nO chamador mantém sua política existente de contingência.",
    "source_path": "src/lib/airbnb-direct-sender.server.ts",
    "audience": [],
    "content_hash": "538854d0bfa1976b963ac86a75161627"
  },
  {
    "doc_key": "rule:src/lib/airbnb-host-api.server.ts:0",
    "kind": "rule",
    "title": "Regra em airbnb-host-api.server.ts",
    "content": "Leitura (somente GET) dos dados cadastrais do anúncio na API oficial do anfitrião\nno Airbnb, com o token OAuth do canal conectado na Channex (lido ao vivo, nunca\ngravado). Substitui a dependência do scraping público para endereço, coordenadas,\ncômodos, fotos e tarefas de saída. Cada chamada falha sozinha sem derrubar as outras.",
    "source_path": "src/lib/airbnb-host-api.server.ts",
    "audience": [],
    "content_hash": "7d05bb7f07e13802a85a722cafe475e4"
  },
  {
    "doc_key": "rule:src/lib/airbnb-rules.ts:0",
    "kind": "rule",
    "title": "Regra em airbnb-rules.ts",
    "content": "\"REGRAS ADICIONAIS\" DO AIRBNB → \"REGRAS DO ESPAÇO\" DO GUIA.\n\nPedido explícito (01/10/2026): \"todo o conteúdo que esteja dentro de\n'Regras adicionais' no scrap seja direcionado também para o campo 'regras\nda casa', exatamente como fizemos com os horários — e eu quero o conteúdo\nlimpo: se tiver hífen ou qualquer coisa antes da frase de cada linha, limpa,\npois já temos a nossa estrutura linha a linha\".\n\nO cartão \"Regras da casa\" do Airbnb tem TRÊS partes (Durante sua estadia /\nRegras adicionais / Antes de deixar o local) e `airbnb_house_rules` guarda\nas três juntas, só para leitura. O campo \"Regras do espaço\" (`house_rules`)\né o do guia: uma regra por linha. Só a parte \"Regras adicionais\" vai para\nele, e cada linha chega sem marcador.\n\nMora num arquivo PURO (sem servidor, sem rede) para ser testado de verdade.",
    "source_path": "src/lib/airbnb-rules.ts",
    "audience": [],
    "content_hash": "8b815bec1199be26571cc26f6348c9ba"
  },
  {
    "doc_key": "rule:src/lib/airbnb-sender-credentials.server.ts:0",
    "kind": "rule",
    "title": "Regra em airbnb-sender-credentials.server.ts",
    "content": "Cofre do token da conta remetente do Airbnb (26/11/2026).\n\nA Channex passou a mascarar o token OAuth (\"***\"). O ConciergeIA guarda, cifrado, o último token REAL de cada\nconta (`airbnb_sender_credentials`), capturado sempre que a Channex ainda devolve um token de verdade\n(`captureChannelToken`), e o envio direto usa o cofre antes da Channex (`getUsableSenderToken`).\n\nRenovação: só com credenciais de app do Airbnb configuradas (`AIRBNB_CLIENT_ID`/`AIRBNB_CLIENT_SECRET`) e\nrefresh token guardado. Sem isso, token vencido ⇒ `expired` e o envio segue o caminho normal (Channex).\nNada aqui loga ou devolve o token para fora do servidor.",
    "source_path": "src/lib/airbnb-sender-credentials.server.ts",
    "audience": [],
    "content_hash": "ecea8144112a5d7fc4f55072b618a8f8"
  },
  {
    "doc_key": "rule:src/lib/airbnb.functions.ts:1169",
    "kind": "rule",
    "title": "Regra em airbnb.functions.ts",
    "content": "Descrição curta em texto livre. Grava em `properties.short_description`\n— NUNCA em `properties.tagline`, que é um seletor fixo de \"Tipo do\nguia\" (3 opções) e não texto livre; escrever a descrição ali deixava o\ncampo \"sem seleção\" na tela (bug encontrado em 03/09/2026).",
    "source_path": "src/lib/airbnb.functions.ts",
    "audience": [],
    "content_hash": "6d4da53872e2d063d01a89de0ea2c51f"
  },
  {
    "doc_key": "rule:src/lib/airbnb.functions.ts:2702",
    "kind": "rule",
    "title": "Regra em airbnb.functions.ts",
    "content": "SÓ a parte \"Regras adicionais\" do cartão de regras, uma por linha e sem\nmarcador — é o que preenche \"Regras do espaço\" (`properties.house_rules`)\nao importar. Pedido explícito, 01/10/2026. Ver `airbnb-rules.ts`.",
    "source_path": "src/lib/airbnb.functions.ts",
    "audience": [],
    "content_hash": "dbc93c369f394c0a9f6b79b55a7a7b66"
  },
  {
    "doc_key": "rule:src/lib/arrival-board.server.ts:10225",
    "kind": "rule",
    "title": "Regra em arrival-board.server.ts",
    "content": "H3-a (H3-N2): quem pediu, quando `supabase` é a SESSÃO de uma pessoa. Com ele, a reconciliação lê com a sessão\ne grava com o client de serviço, só nos imóveis que essa pessoa alcança. Sem ele (cron, já com o client de\nserviço), tudo roda no client recebido, como antes.",
    "source_path": "src/lib/arrival-board.server.ts",
    "audience": [],
    "content_hash": "60895c342fe9467475a42576628feabc"
  },
  {
    "doc_key": "rule:src/lib/arrival-sorting.ts:195",
    "kind": "rule",
    "title": "Regra em arrival-sorting.ts",
    "content": "ORDENAÇÃO DOS CARDS DE CHEGADA E SAÍDA (extraída do painel em 17/10/2026 para\npoder ser testada). Comentários e regras são os de sempre; a novidade é o\nrelógio de cada lista (`arrival-order.ts`) e o \"atrasado + dia\" na frente.",
    "source_path": "src/lib/arrival-sorting.ts",
    "audience": [],
    "content_hash": "2dcb37c689a7218a793075d39cb6736f"
  },
  {
    "doc_key": "rule:src/lib/assistant-run.server.ts:0",
    "kind": "rule",
    "title": "Regra em assistant-run.server.ts",
    "content": "O TURNO DO ASSISTENTE DO PAINEL — um lugar só, dois caminhos de entrega.\n\nAté 20/09/2026 toda a lógica morava dentro da server function `askAssistant`,\nque só devolve alguma coisa quando o turno inteiro termina. Numa pergunta\ncomum isso eram 90 segundos de \"pensando…\" com a tela parada — não porque o\nmodelo seja lento, mas porque ninguém via nada até o fim.\n\nAgora o turno vive aqui e aceita um ouvinte (`onEvent`):\n\n · a rota SSE (`/api/assistant-stream`) escuta e repassa etapa por etapa e\n palavra por palavra — é o caminho normal do painel;\n · a server function `askAssistant` chama sem ouvinte e continua devolvendo\n a resposta pronta — é a reserva de quando o streaming não sobe.\n\nAs duas rodam exatamente o mesmo código, com o mesmo cliente do usuário e o\nmesmo RLS. Não existe caminho de escrita paralelo.",
    "source_path": "src/lib/assistant-run.server.ts",
    "audience": [],
    "content_hash": "28ba8945e3d5e51d0ebac3fe3ff8b0f2"
  },
  {
    "doc_key": "rule:src/lib/assistant-run.server.ts:8402",
    "kind": "rule",
    "title": "Regra em assistant-run.server.ts",
    "content": "ESFORÇO NA MEDIDA DA PERGUNTA (20/09/2026).\n\nAqui estava fixo `isAction: true`, o que forçava o topo do raciocínio em\nTODA mensagem do painel — inclusive \"como faço para anexar um vídeo?\",\nque levou 90 segundos. Agora quem decide é o que a mensagem escreve: pedido\nde ação, dinheiro, hóspede ou julgamento continuam no máximo; pergunta\ninformativa roda em \"alto\", que responde igual e chega bem antes.",
    "source_path": "src/lib/assistant-run.server.ts",
    "audience": [],
    "content_hash": "4c14a0e1909f95f0f2737cbd08d9a670"
  },
  {
    "doc_key": "rule:src/lib/assistant-run.shared.ts:0",
    "kind": "rule",
    "title": "Regra em assistant-run.shared.ts",
    "content": "O formato de uma pergunta ao Assistente do Painel.\n\nFica fora do arquivo `.server` porque quem valida é o servidor, mas quem\nmonta o corpo do pedido é a tela — e as duas pontas precisam concordar sem\nque o navegador acabe importando código de servidor.",
    "source_path": "src/lib/assistant-run.shared.ts",
    "audience": [],
    "content_hash": "c8a6305e71cbd0033ef37a77dbea720e"
  },
  {
    "doc_key": "rule:src/lib/assistant-run.shared.ts:579",
    "kind": "rule",
    "title": "Regra em assistant-run.shared.ts",
    "content": "Imagem anexada, como data URL (pedido explícito, 07/09/2026). Vai junto da\npergunta para o modelo olhar — um print da tela costuma explicar melhor\nque qualquer descrição. Não é gravada em lugar nenhum.",
    "source_path": "src/lib/assistant-run.shared.ts",
    "audience": [],
    "content_hash": "b541f55454f57cbfd424fcdc17a0536f"
  },
  {
    "doc_key": "rule:src/lib/assistant-run.shared.ts:949",
    "kind": "rule",
    "title": "Regra em assistant-run.shared.ts",
    "content": "ARQUIVO ANEXADO À PERGUNTA (21/09/2026) — só a ficha, não o conteúdo.\n\nPedido: \"se um usuário interno mandar um vídeo pedindo para anexar a\nalguma reserva ou alguma limpeza feita, ela tem que conseguir\". O vídeo\nNÃO sobe junto da pergunta: fica no aparelho enquanto a IA descobre a qual\nestadia ele pertence, e só sobe na confirmação — pelo mesmo caminho da\ntela de registros. O que vem aqui é o que o modelo precisa saber para\ndecidir: nome, tipo, tamanho e duração.",
    "source_path": "src/lib/assistant-run.shared.ts",
    "audience": [],
    "content_hash": "59f10b1a0a05145b16f3fdf9eddc3955"
  },
  {
    "doc_key": "rule:src/lib/assistant-types.ts:0",
    "kind": "rule",
    "title": "Regra em assistant-types.ts",
    "content": "Tipos do Assistente do Painel (pedido explícito, 07/09/2026).\n\nA decisão central que estes tipos carregam: o assistente NUNCA grava nada\nsozinho. Quando a pessoa pede uma ação, o servidor apenas MONTA a ação —\nresolve \"o 105\" no id do imóvel, escolhe a categoria, calcula para qual\nlimpeza a pendência vai — e devolve uma `AssistantAction` junto de um\n`preview` legível. Quem executa é o clique de confirmação na interface,\nchamando exatamente a mesma server function que o resto do painel já usa\n(`createTask`, `setTaskStatus`, `markNoShow`, `upsertArrivalStatus`,\n`advanceArrival`).\n\nIsso evita o pior modo de falha de um agente com poder de escrita — gravar\nalgo que a pessoa não pediu por ter entendido errado — e ainda mantém uma\núnica implementação de cada gravação: se a regra de criação de pendência\nmudar, muda num lugar só e o assistente acompanha de graça.\n\nAUTONOMIA MÁXIMA (pedido explícito, 08/09/2026): \"quero que a IA interna\ntenha AUTONOMIA MÁXIMA e que consiga executar QUALQUER coisa solicitada\npelo usuário — caso este usuário tenha autonomia para fazer aquilo\".\n\nVale registrar como as duas coisas convivem, porque parecem brigar e não\nbrigam. O que limitava a IA não era o cartão de confirmação: era a lista\ncurta de ações que ela sabia montar. Quando o usuário pediu uma pendência\nrecorrente de 30 dias, a IA respondeu \"não consigo criar recorrência\" — e a\ncoluna `tasks.recurrence_days` existe desde sempre, o `createTask` já a\naceita, a tela de Pendências já a oferece. Faltava só a ferramenta expor o\ncampo. Autonomia, aqui, é COBERTURA: tudo que a tela faz, a IA monta.…",
    "source_path": "src/lib/assistant-types.ts",
    "audience": [],
    "content_hash": "0aae97a954ade1f5f04b93a380f9881c"
  },
  {
    "doc_key": "rule:src/lib/assistant-types.ts:10936",
    "kind": "rule",
    "title": "Regra em assistant-types.ts",
    "content": "Conversa a que a mensagem pertence — a interface usa para desenhar a\ndivisória de \"nova conversa\" no histórico contínuo. Só vem do histórico\ngravado; mensagens recém-criadas na tela não precisam dele.",
    "source_path": "src/lib/assistant-types.ts",
    "audience": [],
    "content_hash": "322fda48734505a60f8aa0baac338d0f"
  },
  {
    "doc_key": "rule:src/lib/assistant-types.ts:11284",
    "kind": "rule",
    "title": "Regra em assistant-types.ts",
    "content": "O que foi EXECUTADO neste turno, em uma linha (\"Criar em 9 imóveis\").\n\nPedido explícito (09/09/2026): o histórico guarda \"todas as decisões\".\nO cartão de confirmação é objeto de tela — some ao confirmar e não deixa\nrastro. Isto é o rastro: fica gravado como mensagem e sobrevive a\nrecarregar, inclusive quando a confirmação automática está ligada e\ncartão nenhum chega a aparecer.",
    "source_path": "src/lib/assistant-types.ts",
    "audience": [],
    "content_hash": "0609b0237b4cc6e11e79f334a5777c85"
  },
  {
    "doc_key": "rule:src/lib/assistant-types.ts:11745",
    "kind": "rule",
    "title": "Regra em assistant-types.ts",
    "content": "A tela apontada pela resposta vira link dentro do próprio texto\n(07/09/2026) — não há mais um campo separado nem um chip embaixo da\nmensagem repetindo o mesmo caminho.",
    "source_path": "src/lib/assistant-types.ts",
    "audience": [],
    "content_hash": "aea6e0dd752ab44bafbf64ca31f3132f"
  },
  {
    "doc_key": "rule:src/lib/assistant-types.ts:12053",
    "kind": "rule",
    "title": "Regra em assistant-types.ts",
    "content": "A pessoa dispensou o cartão de confirmação (`profiles.assistant_auto_\nconfirm`). Com `true`, a interface executa a `pendingAction` na hora, em\nvez de esperar o clique.\n\nPedido explícito (09/09/2026): \"se o usuário pedir 'dispense a\nconfirmação', então ela tem que acatar e manter isso memorizado para\naquele usuário específico\".\n\nVem no envelope da resposta, e não de uma query separada, porque a\npreferência pode ter mudado NESTA mensagem — a IA tem uma ferramenta para\nligá-la, e o valor que interessa é o de depois da conversa.\n\nA autonomia é sobre o CLIQUE, não sobre permissão: a gravação continua\npassando pela mesma server function e pelo mesmo RLS da tela.",
    "source_path": "src/lib/assistant-types.ts",
    "audience": [],
    "content_hash": "dc6f62cd5f7d06901dc11bc3f49e4a2a"
  },
  {
    "doc_key": "rule:src/lib/assistant-types.ts:2994",
    "kind": "rule",
    "title": "Regra em assistant-types.ts",
    "content": "A MESMA pendência em VÁRIOS imóveis, com UMA confirmação só.\n\nPedido explícito (08/09/2026): \"crie a recorrência em todos os imóveis\nsem me pedir para confirmar a gravação de cada um deles\". Antes cada\nimóvel exigia um cartão, e criar uma rotina em quinze imóveis eram\nquinze confirmações — o assistente virava um formulário lento.\n\nO cartão de confirmação continua existindo: o que muda é o que ele\ncobre. Um cartão, a lista inteira, uma decisão. E `duplicados` traz os\nimóveis que JÁ têm pendência parecida — eles ficam de fora por padrão,\nporque duplicar em silêncio é pior do que não criar.",
    "source_path": "src/lib/assistant-types.ts",
    "audience": [],
    "content_hash": "ab61003ea290d8dbe120d9b53c57696f"
  },
  {
    "doc_key": "rule:src/lib/assistant-types.ts:4347",
    "kind": "rule",
    "title": "Regra em assistant-types.ts",
    "content": "VÁRIAS pendências de uma vez: arquivar, reabrir ou EXCLUIR.\n\nPedido explícito (09/09/2026): \"remova todas as pendências que você\ncriou agora… quero que exclua definitivamente, não arquivar\".\nA IA respondeu que não tinha ferramenta — e estava certa: não tinha.\nO que limitava não era o cartão de confirmação, era de novo a\nCOBERTURA. Sem ação em lote, desfazer uma criação em quinze imóveis\neram quinze cartões; sem exclusão, o \"desfazer\" deixava quinze linhas\nmortas atrás de um filtro.\n\n`delete` apaga a linha (ver `deleteTasks`); `canceled`/`pending`\narquivam e reabrem, como antes.",
    "source_path": "src/lib/assistant-types.ts",
    "audience": [],
    "content_hash": "7cee7f992f02ee273378e324bee34b3f"
  },
  {
    "doc_key": "rule:src/lib/assistant-types.ts:6348",
    "kind": "rule",
    "title": "Regra em assistant-types.ts",
    "content": "ANEXAR O ARQUIVO DA CONVERSA A UMA RESERVA/LIMPEZA (21/09/2026).\n\nPedido explícito: \"se um usuário interno mandar um vídeo pedindo para\nanexar a alguma reserva ou alguma limpeza feita, ela tem que\nconseguir\".\n\nO arquivo NÃO sobe junto da pergunta: ele fica no aparelho enquanto a\nIA decide a qual reserva pertence. Quem sobe é a confirmação, pelo\nmesmo caminho da tela de registros (`enviarMidia` +\n`createRecordSituation`) — então vale o mesmo RLS, a mesma numeração\ndo registro e a mesma regra de pendência por categoria.\n\nIsto é registro do sistema: não toca em `property_reservations`, que é\nsincronizada com o canal e nunca pode ser reescrita por aqui.",
    "source_path": "src/lib/assistant-types.ts",
    "audience": [],
    "content_hash": "7993cdd9eef9ef1bc238dc71417398a2"
  },
  {
    "doc_key": "rule:src/lib/assistant.functions.ts:0",
    "kind": "rule",
    "title": "Regra em assistant.functions.ts",
    "content": "Server functions do Assistente do Painel (pedido explícito, 07/09/2026).\n\nO caminho de uma pergunta:\n\n 1. Recupera o que o sistema sabe sobre si mesmo (`retrieveSystemKnowledge`)\n e injeta no prompt. Isso vai SEMPRE, antes de qualquer ferramenta: a\n maioria das perguntas é \"como faço X\" ou \"por que isso é assim\", e nessas\n o RAG já resolve sem gastar uma rodada de tool calling.\n\n 2. Roda o agente com as ferramentas de leitura e de preparação de ação.\n As de leitura usam o cliente do usuário, então o RLS limita o que cada\n pessoa recebe — inclusive prestadores.\n\n 3. Se alguma ferramenta preparou uma ação, ela volta como `pendingAction`.\n Nada foi gravado ainda: a gravação acontece quando a pessoa confirma na\n interface, que chama a mesma server function do resto do painel.\n\nMesmos padrões do resto do projeto: createServerFn + requireSupabaseAuth +\nzod, com AnyClient nas tabelas que ainda não estão no types.ts gerado.",
    "source_path": "src/lib/assistant.functions.ts",
    "audience": [],
    "content_hash": "5674b6fa53ea76be36860872abcb06e6"
  },
  {
    "doc_key": "rule:src/lib/assistant/reasoning.ts:6934",
    "kind": "rule",
    "title": "Regra em reasoning.ts",
    "content": "PERGUNTA INFORMATIVA (20/09/2026 — \"não pode demorar tanto para responder,\nnem para a equipe nem para hóspedes\").\n\n\"Como faço para anexar um vídeo?\" não manda o sistema fazer nada, não\nenvolve dinheiro nem hóspede e não pede julgamento — e estava pensando no\ntopo, 90 segundos. \"high\" é o mesmo modelo, com a mesma documentação na\nmão, respondendo em uma fração do tempo. O topo continua sendo o padrão de\ntudo que DECIDE ou GRAVA algo.",
    "source_path": "src/lib/assistant/reasoning.ts",
    "audience": [],
    "content_hash": "7f06c5f1df1281f907657ff66fb49060"
  },
  {
    "doc_key": "rule:src/lib/assistant/system-knowledge.server.ts:0",
    "kind": "rule",
    "title": "Regra em system-knowledge.server.ts",
    "content": "Conhecimento do Assistente do Painel sobre o próprio sistema (07/09/2026).\n\nDois lados:\n\n `reindexSystemKnowledge` — sobe o que o extrator gerou no build\n (`src/generated/system-knowledge.json`) para `ai_system_docs`. Compara\n `content_hash` antes de gastar embedding: numa entrega que mexe em três\n arquivos, só esses três trechos são reprocessados. É o que torna barato\n rodar isso a cada deploy — e é rodar a cada deploy que faz o assistente\n conhecer as novidades sem ninguém escrever documentação.\n\n `retrieveSystemKnowledge` — busca híbrida (vetorial + textual) sobre esse\n material. Mesmo desenho do `rag.server.ts` que serve o agente do hóspede,\n com uma diferença: aqui não há filtro por conta, porque o conhecimento do\n produto é o mesmo para todo mundo. Por isso ele mora numa tabela separada:\n se estivesse junto do conteúdo dos anfitriões, um bug de filtro exporia\n documentação interna numa conversa com hóspede.",
    "source_path": "src/lib/assistant/system-knowledge.server.ts",
    "audience": [],
    "content_hash": "05f96a45622bfb4c5291b58140b1a8c1"
  },
  {
    "doc_key": "rule:src/lib/assistant/tools.server.ts:0",
    "kind": "rule",
    "title": "Regra em tools.server.ts",
    "content": "Ferramentas do Assistente do Painel (07/09/2026).\n\nDuas famílias, com garantias diferentes:\n\n LEITURA — consultam os dados reais da conta. Todas usam o cliente Supabase\n DO USUÁRIO (nunca o admin), então o RLS decide o que cada pessoa enxerga.\n É isso que faz \"prestador só recebe resposta sobre o que ele já podia ver\"\n ser verdade por construção, e não por uma regra escrita no prompt — que o\n modelo poderia ignorar.\n\n PREPARAÇÃO — resolvem uma intenção (\"abre uma pendência no 105\") em um\n payload pronto, mas NÃO gravam. Devolvem a ação e o texto do cartão de\n confirmação; quem grava é o clique da pessoa, na interface. Ver o comentário\n de `assistant-types.ts` para o porquê.",
    "source_path": "src/lib/assistant/tools.server.ts",
    "audience": [],
    "content_hash": "9c54ba184914d9ed95a4942cbf0b7ef5"
  },
  {
    "doc_key": "rule:src/lib/assistant/tools.server.ts:24110",
    "kind": "rule",
    "title": "Regra em tools.server.ts",
    "content": "PENDÊNCIA PARECIDA JÁ EXISTENTE — pedido explícito (08/09/2026):\n\"se tiver uma pendência parecida com essa que está sendo solicitada,\nvocê não tem que gravar uma nova. Você precisa perguntar para o\nusuário se ele quer gravar mesmo assim\".\n\n\"Parecida\" é comparação do TÍTULO normalizado (sem acento, sem\ncaixa, sem espaço sobrando) entre as pendências ABERTAS do imóvel:\né o que a pessoa reconhece como \"essa já existe\". Comparar por\nsemelhança semântica seria mais esperto e menos previsível — e aqui\nprevisibilidade vale mais, porque o custo do erro é duplicar\nsilenciosamente uma rotina em dezenas de imóveis.",
    "source_path": "src/lib/assistant/tools.server.ts",
    "audience": [],
    "content_hash": "d7e8271f1483a7e715f8a2143417b9a9"
  },
  {
    "doc_key": "rule:src/lib/assistant/tools.server.ts:28123",
    "kind": "rule",
    "title": "Regra em tools.server.ts",
    "content": "VÁRIAS pendências, UM cartão — arquivar, reabrir ou EXCLUIR de vez.\n\nPedido explícito (09/09/2026): \"remova todas as pendências que você\ncriou agora, de todos os imóveis\" e, na sequência, \"exclua\ndefinitivamente, não quero arquivar\". A IA respondeu que não conseguia\n— e estava certa: não havia ferramenta. Mesma lição da criação em\nlote: o que limita a autonomia quase nunca é o cartão de confirmação,\né a COBERTURA. Sem ação em lote, desfazer uma criação em quinze\nimóveis eram quinze cartões; sem exclusão, \"desfazer\" deixava quinze\nlinhas mortas atrás de um filtro.\n\nA busca é por TÍTULO normalizado (sem acento, sem caixa) porque é\nassim que a pessoa se refere a elas — \"as de limpeza dos filtros\" — e\nporque foi assim que o lote as criou. Sem busca, pega todas as abertas\ndo escopo visível.",
    "source_path": "src/lib/assistant/tools.server.ts",
    "audience": [],
    "content_hash": "275bc9421587f07589065ec4739ecb06"
  },
  {
    "doc_key": "rule:src/lib/assistant/tools.server.ts:45710",
    "kind": "rule",
    "title": "Regra em tools.server.ts",
    "content": "A ÚNICA ferramenta que grava na hora, sem cartão — e por um motivo\nlógico, não por exceção: ela É o cartão. Pedir confirmação para\ndesligar a confirmação seria uma piada.\n\nPedido explícito (09/09/2026): \"se o usuário pedir 'dispense a\nconfirmação', então ela tem que acatar e manter isso memorizado para\naquele usuário específico\".\n\nO que ela NÃO faz: ampliar permissão. Com a chave ligada, cada\ngravação continua passando pela MESMA server function da tela e pelo\nMESMO RLS — quem não pode arquivar uma pendência continua não podendo,\ne a falha aparece igual. O que sai é o clique, não a checagem.\n\nEscreve em `profiles` com o cliente do PRÓPRIO usuário: o RLS\n(\"profiles update own\") garante sozinho que ninguém mude a preferência\nde outra pessoa, sem nenhuma checagem extra aqui.",
    "source_path": "src/lib/assistant/tools.server.ts",
    "audience": [],
    "content_hash": "0f2d472a66793ca3a4c802d1f2fd9e81"
  },
  {
    "doc_key": "rule:src/lib/assistant/tools.server.ts:48199",
    "kind": "rule",
    "title": "Regra em tools.server.ts",
    "content": "A agenda só enxerga 7 dias. Um vídeo de limpeza quase sempre chega\ndepois — \"a limpeza de ontem\", \"a saída da semana passada\" — e sem\nesta consulta o assistente não teria como achar a estadia certa.\nLeitura pelo cliente do usuário: o RLS decide o que aparece.",
    "source_path": "src/lib/assistant/tools.server.ts",
    "audience": [],
    "content_hash": "0164e682b20cbb38190c9aadfae87e9f"
  },
  {
    "doc_key": "rule:src/lib/assistant/tools.server.ts:50942",
    "kind": "rule",
    "title": "Regra em tools.server.ts",
    "content": "ANEXAR O ARQUIVO DA CONVERSA A UMA ESTADIA (21/09/2026).\n\nPedido explícito: a IA interna precisa conseguir executar qualquer\nação que não seja alteração direta em reserva sincronizada — \"se um\nusuário interno mandar um vídeo pedindo para anexar a alguma reserva\nou alguma limpeza feita, ela tem que conseguir\".\n\nComo todas as outras, esta ferramenta NÃO grava e NÃO sobe nada: ela\nconfere o imóvel contra a permissão, escolhe a categoria e monta o\ncartão. O envio do arquivo e o `createRecordSituation` acontecem na\nconfirmação, pelo mesmo caminho da tela de registros — mesmo RLS,\nmesma numeração, mesma regra de pendência por categoria.",
    "source_path": "src/lib/assistant/tools.server.ts",
    "audience": [],
    "content_hash": "3ceb6ee5f6100c7dae07f4396d3b4ab3"
  },
  {
    "doc_key": "rule:src/lib/atendimento-ai.server.ts:0",
    "kind": "rule",
    "title": "Regra em atendimento-ai.server.ts",
    "content": "IA DO ATENDIMENTO — leituras e redações pedidas pela equipe na tela (mockups ATD-D12/D13/D14, REG-D01,\naprovados em 24–26/11/2026). Modelo de baixo custo (Gemini Flash), JSON curto, sem ferramentas. Nenhum texto\npronto ao hóspede: as instruções descrevem comportamento e limites; quem redige é o modelo (16/11/2026).\n\n - `composeInstructedReply`: a equipe escreve a instrução do seu jeito (\"Instruir a IA\"); a IA lê a conversa e\n decide se AINDA é preciso responder ao hóspede (se a equipe já respondeu o ponto, não manda nada; só o que\n ficou em aberto, sem repetir nem contradizer a equipe), redige a resposta no idioma do canal e, se pedido,\n resume a instrução como aprendizado duradouro do imóvel (categoria fechada).\n - `instructionScopeWarning`: instrução sobre algo FÍSICO marcada para vários imóveis ⇒ aviso ESPECÍFICO do que\n difere em cada imóvel (25/11/2026: nunca genérico como \"essa instrução fala do portão\").\n - `classifyRegional`: a fala da equipe descreve uma situação da REGIÃO (energia, água, internet, temporal) e\n não um defeito do imóvel? Só gera a SUGESTÃO de marcar; quem confirma é a equipe.\nFalha do modelo ⇒ resultado seguro (sem envio / sem aviso / sem sugestão). Nunca lança.",
    "source_path": "src/lib/atendimento-ai.server.ts",
    "audience": [],
    "content_hash": "89582b0771b7d33afa3c0c311412c330"
  },
  {
    "doc_key": "rule:src/lib/atendimento.functions.ts:354",
    "kind": "rule",
    "title": "Regra em atendimento.functions.ts",
    "content": "ATENDIMENTO REFATORADO (mockups ATD/REG/APR aprovados em 23–26/11/2026) — server functions da tela.\n - contagem das quatro filas (Meus · Precisa Humano · Com a IA · Resolvidas);\n - pergunta da IA à equipe (janela Instruir a IA) e o fluxo \"Enviar à IA\";\n - imóveis da conta para o seletor e o aviso específico de escopo;\n - situação regional: sugestão, marcar/editar/encerrar, \"Agora Não\", faixa da situação ativa;\n - Aprendizados: lista, aprovar, \"Só Desta Vez\", editar e escopo.\nLeituras de conversa passam pela RLS do usuário; escritas exigem `chat_respond` (ou a permissão de treino da\nIA, nos aprendizados) e rodam com o cliente de serviço só depois da checagem.",
    "source_path": "src/lib/atendimento.functions.ts",
    "audience": [],
    "content_hash": "cb0a74753e8360fa774726e048344030"
  },
  {
    "doc_key": "rule:src/lib/audit-fn-labels.server.ts:0",
    "kind": "rule",
    "title": "Regra em audit-fn-labels.server.ts",
    "content": "Tradução de chamadas de servidor para linguagem humana no Audit Trail.\n\nObjetivo: nenhuma linha do log pode ser críptica. Toda ação vira uma frase\n(\"Criou a regra ...\", \"Moveu o card do hóspede ... para Em limpeza\").",
    "source_path": "src/lib/audit-fn-labels.server.ts",
    "audience": [],
    "content_hash": "d05d5b3fbcfbb14983fce0d3164c8d22"
  },
  {
    "doc_key": "rule:src/lib/audit-fn-middleware.ts:0",
    "kind": "rule",
    "title": "Regra em audit-fn-middleware.ts",
    "content": "Middleware global de auditoria de chamadas de servidor.\n\nO QUE ENTRA NA TRILHA (02/11/2026, autorizado pelo cliente):\n · AÇÕES (salvar, confirmar, excluir, enviar…): SEMPRE, e a gravação é\n AGUARDADA antes da resposta. Antes ela rodava \"solta\" depois da\n resposta e o servidor encerrava antes de terminar — só 1 de 9\n confirmações de check-in/checkout de uma semana ficou registrada.\n · LEITURAS (list…, get…, count…, check…): só quando FALHAM. Eram 98% da\n trilha (~550 mil linhas/dia, 6,5 GB) e não dizem quem fez o quê.\n\nRegistra quem chamou, qual função, o que foi enviado, duração, resultado e\nerro. Auditoria nunca derruba a operação — falhas de log são engolidas.",
    "source_path": "src/lib/audit-fn-middleware.ts",
    "audience": [],
    "content_hash": "8e27e387a6e45178620420adc5247d25"
  },
  {
    "doc_key": "rule:src/lib/audit/events.server.ts:0",
    "kind": "rule",
    "title": "Regra em events.server.ts",
    "content": "Enterprise Audit Trail — Event Log Engine.\n\nÚnico ponto autorizado a gravar em `ai_system_events`. Registra QUEM fez,\nQUANDO, EM QUAL CONTA, COM QUAL PERMISSÃO, POR QUE, DE ONDE e O RESULTADO.\n\nPolítica de privacidade do raciocínio: nunca gravamos chain-of-thought.\nSomente motivo estruturado, classificação e evidências utilizadas.",
    "source_path": "src/lib/audit/events.server.ts",
    "audience": [],
    "content_hash": "5eccbe5fbb591ffefc1ba818481afcd1"
  },
  {
    "doc_key": "rule:src/lib/audit/platform.server.ts:0",
    "kind": "rule",
    "title": "Regra em platform.server.ts",
    "content": "Atalhos de auditoria para o SaaS INTEIRO (não só IA).\n\nQualquer módulo server-side pode registrar um evento sem se preocupar com\ncliente Supabase ou com o formato da tabela. Auditoria nunca derruba a\noperação principal — todos os helpers engolem erros.",
    "source_path": "src/lib/audit/platform.server.ts",
    "audience": [],
    "content_hash": "5c4af37b492d3fcb3ccec39e03e3fbb4"
  },
  {
    "doc_key": "rule:src/lib/auto-checkout.server.ts:1668",
    "kind": "rule",
    "title": "Regra em auto-checkout.server.ts",
    "content": "Confirma automaticamente o checkout de um card de saída pendente no horário PREVISTO do card ou, sem previsão,\nno CORTE OFICIAL do imóvel. Roda por cron\n(`cron.auto-checkout`, a cada 5 minutos) — não depende de ninguém abrir o app.\n\nCORTE (vale quando não há previsão no card e é o teto das previsões do hóspede/IA):\n · no dia da saída CONFIRMADA da reserva, ao atingir o horário limite oficial de checkout do imóvel\n (`properties.checkout_time`, que chega aqui como `standardTime`), no fuso do imóvel;\n · única exceção: late checkout FORMALMENTE autorizado pela equipe no card de checkout\n (`late_checkout_time` + `late_checkout_approved_at` + `late_checkout_by`, os três preenchidos — gravados\n só pelo trigger `guard_stay_authorizations`, que confere a permissão de quem autorizou). Aí o corte é o\n horário autorizado.\nGATILHO DA PREVISÃO DE VOLTA (titular, 08/11/2026 — substitui a diretriz de 06/11 de que a previsão nunca dá\nbaixa): com um horário previsto no card de saída (`arrival_time_override`, de qualquer origem — equipe, hóspede\npelo guia ou IA pelo chat), a baixa automática acontece ao atingir ESSE horário, no dia da saída confirmada.\n · Previsão da EQUIPE (`staff`) vale como está: antecipa ou estende o corte (só a equipe estende).\n · Previsão do hóspede (`guest`) ou da IA (`guest_ai`) só ANTECIPA: nunca passa do corte (oficial ou late\n checkout formal) — pedido de hóspede nunca estende a saída.\n · Late checkout formal (R6) é o teto de qualquer previsão.\nSem previsão, vale o corte (oficial ou late checkout formal).…",
    "source_path": "src/lib/auto-checkout.server.ts",
    "audience": [],
    "content_hash": "b2c73b6557da7dbb95926bc905d1f140"
  },
  {
    "doc_key": "rule:src/lib/background.server.ts:0",
    "kind": "rule",
    "title": "Regra em background.server.ts",
    "content": "TRABALHO EM SEGUNDO PLANO DENTRO DO CICLO DE VIDA DA REQUISIÇÃO (Gate G1, risco R2, 06/11/2026).\n\nNo Cloudflare Worker, uma promessa solta (`void (async () => …)()`) pode ser encerrada junto com a resposta:\nfoi o que deixou uma sugestão da IA presa em `generating`. Regra deste módulo: NUNCA soltar promessa.\n - Com `waitUntil` do Worker disponível (o nitro o pendura no `Request` da Cloudflare; `src/server.ts`\n o registra aqui no início de cada requisição), a tarefa é entregue ao `waitUntil` e a resposta não espera.\n - Sem `waitUntil`, mas dentro de uma requisição (`src/server.ts`): a tarefa entra na lista da requisição e\n `src/server.ts` a AGUARDA antes de devolver a resposta — o fluxo do canal (fallback humano, push) não\n espera por ela, só a resposta final. Mais lenta, nunca órfã.\n - Fora de qualquer requisição (scripts, testes): a promessa devolvida só resolve quando a tarefa termina.\nA tarefa nunca rejeita para o chamador: erros são do próprio chamador (que já os trata) ou viram log fechado.",
    "source_path": "src/lib/background.server.ts",
    "audience": [],
    "content_hash": "985eac97fbb3a2514512024cfab4bdad"
  },
  {
    "doc_key": "rule:src/lib/billing/billing-sync.server.ts:0",
    "kind": "rule",
    "title": "Regra em billing-sync.server.ts",
    "content": "Sincroniza a assinatura da Stripe com os anúncios conectados ativos da conta.\n\nEntradas:\n - fila `billing_sync_queue`, alimentada por gatilhos do banco sempre que um anúncio entra, sai,\n é pausado/arquivado ou um gêmeo muda (qualquer caminho do código, sem depender de lembrar de\n chamar aqui). O gatilho já dispara o processamento na hora; o cron só refaz o que falhou.\n - webhooks da Stripe na renovação (`invoice.upcoming` / `invoice.created`) como última barreira.\n\nA decisão é de `decideBillingAction` (regra pura, testada). Aqui só há I/O.",
    "source_path": "src/lib/billing/billing-sync.server.ts",
    "audience": [],
    "content_hash": "916b75ba49d8c6b4c67054d672c7e7d4"
  },
  {
    "doc_key": "rule:src/lib/billing/billing-terms.server.ts:0",
    "kind": "rule",
    "title": "Regra em billing-terms.server.ts",
    "content": "Condição comercial por conta (Admin SaaS): valor por anúncio, piso, cortesia e carência.\n\nGuardada em `billing_terms` (uma linha por conta; sem linha = tabela oficial). Vale antes de a\nconta assinar (o checkout já nasce com ela) e depois (a assinatura é ajustada aqui).\n\nMapeamento na Stripe:\n - valor/piso diferentes da tabela oficial → um preço próprio da conta, modo volume, com a faixa\n do piso em valor fixo (`stripeTiersFor`), aplicado a partir do próximo dia 25 (sem proporcional);\n - cortesia total → cupom de 100% sem prazo (o cartão continua obrigatório);\n - carência → `trial_end` num dia 25 (o vencimento de todos os clientes é o dia 25).",
    "source_path": "src/lib/billing/billing-terms.server.ts",
    "audience": [],
    "content_hash": "0556e75b1d0d8adfafa1cc59870cc592"
  },
  {
    "doc_key": "rule:src/lib/billing/billing.functions.ts:0",
    "kind": "rule",
    "title": "Regra em billing.functions.ts",
    "content": "Funções de servidor da assinatura (Stripe, cobrança por anúncio conectado ativo).\n\nToda ação resolve a conta pelo `resolveAuthorizedAccountOwnerId` (titular, membro ativo ou admin\nSaaS). Contratar e gerenciar o cartão são ações do titular (ou admin SaaS), nunca de membro.",
    "source_path": "src/lib/billing/billing.functions.ts",
    "audience": [],
    "content_hash": "a3399a6cc4e40c5c709644b18c9567aa"
  },
  {
    "doc_key": "rule:src/lib/billing/billing.functions.ts:7372",
    "kind": "rule",
    "title": "Regra em billing.functions.ts",
    "content": "Histórico para as faturas isentas passadas: cada mês usa a quantidade de anúncios que já\nestavam conectados naquela data (e as condições do contrato), nunca o valor ATUAL do plano.",
    "source_path": "src/lib/billing/billing.functions.ts",
    "audience": [],
    "content_hash": "c33fa1f36309e6d2f716e1cbc0d7fc00"
  },
  {
    "doc_key": "rule:src/lib/billing/card-check.server.ts:0",
    "kind": "rule",
    "title": "Regra em card-check.server.ts",
    "content": "Cartão obrigatório e verificação mensal (dia 20).\n\nToda conta, mesmo isenta, precisa de um cartão válido. A verificação confirma o cartão salvo\ncom um SetupIntent (sem cobrar o cliente) e grava o resultado em `account_card_checks`.\nFalha na verificação só gera aviso na tela; quem bloqueia o painel é pagamento recusado.",
    "source_path": "src/lib/billing/card-check.server.ts",
    "audience": [],
    "content_hash": "4c8b663e341c52694964f0059720200c"
  },
  {
    "doc_key": "rule:src/lib/billing/connected-listings.server.ts:56",
    "kind": "rule",
    "title": "Regra em connected-listings.server.ts",
    "content": "UNIDADES GERENCIADAS ATIVAS de uma conta — a base da cobrança por imóvel físico (Fase 40, 11/12/2026).\n\nUm único lugar decide o que é cobrado: a tela \"Imóveis Cobrados\", o corte do dia 25 e a sincronização\ncom a Stripe leem daqui.\n - `primary`: cada imóvel da conta não arquivado (`properties.archived_at IS NULL`) com AO MENOS UM anúncio/canal\n conectado em `property_listing_raw_data` cuja sincronização não esteja pausada (Fase 41). Imóvel sem nenhum\n anúncio (rascunho, teste, guia manual) NÃO conta; com todos os anúncios pausados (chavinha \"desativar\" ou\n conta desconectada) também não.\n - `twin`: cada vínculo gêmeo ativo (`channex_twin_links.status = 'active'`) de um imóvel que conta.\n - Várias conexões de canal do mesmo `property_id` (Airbnb, Booking, Vrbo…) geram UMA unidade só.\n - Jornada do novo assinante (13/12/2026): só conta imóvel ATIVADO (`properties.activated_at`). Importar não\n cobra nada; a ativação (passo a passo ou depois dele) é que coloca o imóvel na cobrança.",
    "source_path": "src/lib/billing/connected-listings.server.ts",
    "audience": [],
    "content_hash": "08d769e1951db734ff82b1d4537047ba"
  },
  {
    "doc_key": "rule:src/lib/billing/property-activation.server.ts:56",
    "kind": "rule",
    "title": "Regra em property-activation.server.ts",
    "content": "ATIVAÇÃO E DESATIVAÇÃO DE IMÓVEIS NA COBRANÇA (Fase 40, 11/12/2026).\n\nCada unidade gerenciada (imóvel físico ou gêmeo) tem um histórico em `property_activation_ledger`\n(tabela criada pelo titular, sem migration neste repositório):\n - ATIVAÇÃO: se a unidade passa do máximo já pago no ciclo, a cobrança proporcional até o próximo dia 25 sai\n NA HORA numa fatura avulsa só dela (para poder ser estornada sozinha). A 1ª ativação histórica fica marcada.\n - DESATIVAÇÃO: a 1ª ativação, nunca estornada antes, desativada em até 7 dias corridos, tem o valor\n integral estornado no cartão (`evaluatePropertyRefund`) e sai do máximo pago do ciclo; senão só registra\n a desativação e o motivo.\n\nQuem coordena é `syncListingBilling` (fila do banco, uma conta por vez): ela compara as unidades ativas com as\nativações abertas, chama as funções daqui e só depois mexe na quantidade da assinatura — com\n`proration_behavior: none` para o que já foi cobrado aqui, nunca cobrando duas vezes.\nAs chaves de idempotência da Stripe são por assinatura + ciclo + unidade: repetir é seguro.",
    "source_path": "src/lib/billing/property-activation.server.ts",
    "audience": [],
    "content_hash": "9a1d3179d83376a7e2916e3fcac2e12d"
  },
  {
    "doc_key": "rule:src/lib/billing/stripe-webhook.server.ts:0",
    "kind": "rule",
    "title": "Regra em stripe-webhook.server.ts",
    "content": "Eventos da Stripe. Todo handler relê o estado atual na Stripe antes de gravar, então eventos\nrepetidos ou fora de ordem não corrompem a linha `subscriptions`.",
    "source_path": "src/lib/billing/stripe-webhook.server.ts",
    "audience": [],
    "content_hash": "a06219830fff46c5ddd96568e9e0a739"
  },
  {
    "doc_key": "rule:src/lib/billing/stripe.server.ts:0",
    "kind": "rule",
    "title": "Regra em stripe.server.ts",
    "content": "Cliente mínimo da API da Stripe (REST + fetch), compatível com o runtime de borda.\n\nSegredos (Lovable → Secrets): `STRIPE_SECRET_KEY` (sk_live_/sk_test_/rk_…) e\n`STRIPE_WEBHOOK_SECRET` (whsec_…). Nunca são logados nem devolvidos ao navegador.",
    "source_path": "src/lib/billing/stripe.server.ts",
    "audience": [],
    "content_hash": "de0ccb98bea7c05a2e1f2cd1218bdb7a"
  },
  {
    "doc_key": "rule:src/lib/booking-notifications.server.ts:0",
    "kind": "rule",
    "title": "Regra em booking-notifications.server.ts",
    "content": "Despachante dos pushes de reserva (04/12/2026). Destinatários = quem pode ser notificado no imóvel\n(`getPropertyNotifiableUsers`: dono + membros dono/agente); envio = 1 push por aparelho físico\n(`sendPushToUserDevices`). Melhor esforço: falha de push nunca derruba o processamento da reserva.",
    "source_path": "src/lib/booking-notifications.server.ts",
    "audience": [],
    "content_hash": "46868ae4c549b1ba37004b85380ba10a"
  },
  {
    "doc_key": "rule:src/lib/booking-notifications.ts:0",
    "kind": "rule",
    "title": "Regra em booking-notifications.ts",
    "content": "PUSHES DE RESERVA (titular, 04/12/2026) — formato puro e testável. Tabela aprovada na diretiva:\n título padronizado; corpo com o imóvel numa linha (34 caracteres, `truncateLine`) e, abaixo, os detalhes\n operacionais; tag única por evento (o sistema operacional substitui, não duplica); clique leva à tela certa.\nProprietário nunca aparece (regra dos pushes de 07/11/2026). Mensagem comum de hóspede conduzida pela IA não gera\npush: isso continua só no handoff (`handoff.server.ts`).",
    "source_path": "src/lib/booking-notifications.ts",
    "audience": [],
    "content_hash": "6bc61c962f9bf1e1f5d2d4c786b3715e"
  },
  {
    "doc_key": "rule:src/lib/change-pulse.functions.ts:0",
    "kind": "rule",
    "title": "Regra em change-pulse.functions.ts",
    "content": "PULSO DE MUDANÇAS — rede de segurança do \"instantâneo para todos\".\n\nO tempo real (Postgres Changes) é o caminho principal. Mas ele pode perder um\nevento sem avisar: celular em segundo plano, token vencendo, rede oscilando,\ncanal \"conectado\" que a RLS esvaziou. Antes disso valia o polling de 5 min\n(com o canal \"saudável\"), e foi assim que um check-in concluído por outra\npessoa continuou \"pendente\" na tela de quem não fez a ação (17/10/2026).\n\nEsta função devolve uma impressão digital barata (última mudança de cada\ntabela de operação, já filtrada pela RLS de quem pergunta). O cliente\npergunta a cada 30 s com o canal ao vivo saudável (8 s sem ele) e só relê a\ntela se a impressão mudou.\n\nCONTAGEM SÓ NO PULSO PROFUNDO (08/12/2026, Fase 1 de performance): antes cada\npulso fazia também 9 COUNT(*) exatos, com a RLS avaliada linha a linha, a cada\n8 s por aparelho. A data mais recente basta para inserções e alterações, mas\nNÃO enxerga exclusões (apagar pendência, desmarcar conclusão, apagar mensagem)\nnem alteração em tabela vigiada pela data de criação. Por isso a contagem\ncontinua, só que no pulso `deep` (1 em cada `PULSE_DEEP_EVERY` do `LiveSync`:\n~5 min com o canal saudável, ~80 s sem ele). Com o canal ao vivo saudável as\nexclusões já chegam pelo evento DELETE; o pulso é a rede de segurança.",
    "source_path": "src/lib/change-pulse.functions.ts",
    "audience": [],
    "content_hash": "b807aa66ed1deb0143061096787a2045"
  },
  {
    "doc_key": "rule:src/lib/channex-full-connect.server.ts:0",
    "kind": "rule",
    "title": "Regra em channex-full-connect.server.ts",
    "content": "Conexão de anúncio no Modo Full (todas as contas em Modo Full).\n\nUm anúncio só fica \"Conectado\" no Airbnb quando é mapeado a um rate plan da Channex, e mapear\nsem diárias faz o Airbnb travar o calendário. Por isso: (1) cria uma unidade PRÓPRIA na Channex\n(property + room type + rate plan, liberada nas chaves da ferramenta de preços) sem mapear;\n(2) o anfitrião importa o código na ferramenta de preços e clica \"Já conectei\";\n(3) só com 30 dias de diárias confirmadas o anúncio é mapeado por `safeMapAirbnbListing`\n(calendário real aberto antes do vínculo). \"Mapeado\" é sempre lido ao vivo do canal.",
    "source_path": "src/lib/channex-full-connect.server.ts",
    "audience": [],
    "content_hash": "643932bd1ede09874bf4424f6fb9f7a6"
  },
  {
    "doc_key": "rule:src/lib/channex-listing.server.ts:78",
    "kind": "rule",
    "title": "Regra em channex-listing.server.ts",
    "content": "Ingestão do anúncio oficial do Airbnb (via Channex) para o repositório\ncentral do imóvel (`property_listing_raw_data`). Somente leitura na Channex:\nnunca envia ARI. Restrito a uma allowlist de anúncios em validação.",
    "source_path": "src/lib/channex-listing.server.ts",
    "audience": [],
    "content_hash": "df196a2e474d9ac5b56bbd2fb57c15ac"
  },
  {
    "doc_key": "rule:src/lib/channex-messages.server.ts:0",
    "kind": "rule",
    "title": "Regra em channex-messages.server.ts",
    "content": "Conector de mensagens Airbnb via Channex (inbound + outbound).\n\nSegurança:\n - Só responde em imóveis com linha em `property_listing_raw_data` (piloto)\n E com `airbnb_ai_enabled = true` (chave liga/desliga no painel) — a IA\n de atendimento é um ponto de extensão (`guest-ai/slot.server`); sem\n implementação instalada, a conversa vai para a equipe (needs_human).\n - Se não for possível identificar com certeza o anúncio da conversa, a\n mensagem NÃO é respondida (evita responder com dados do imóvel errado).\n - Pausa humana / handoff respeitados (mesma regra do WhatsApp/Guia).",
    "source_path": "src/lib/channex-messages.server.ts",
    "audience": [],
    "content_hash": "a87168c9bfb7e2830fcdd367537e0ee9"
  },
  {
    "doc_key": "rule:src/lib/channex-messages.server.ts:18162",
    "kind": "rule",
    "title": "Regra em channex-messages.server.ts",
    "content": "IA: remetente estrito (sem fallback silencioso de conta). Ausente = fluxo humano inalterado.\n `{ unresolved }`: a política não resolveu a conta ⇒ nada é enviado, falha registrada e equipe avisada.",
    "source_path": "src/lib/channex-messages.server.ts",
    "audience": [],
    "content_hash": "015ac335c5a65d46974274f74f998d2e"
  },
  {
    "doc_key": "rule:src/lib/channex-messages.server.ts:31301",
    "kind": "rule",
    "title": "Regra em channex-messages.server.ts",
    "content": "TURNO EM REQUISIÇÃO PRÓPRIA (17/11/2026, decisão do titular: mais tempo, raciocínio sem limite). O webhook é\nencerrado pela plataforma em ~30 s; o turno passa a rodar em `/api/public/ia/turno`, disparado pelo banco\n(`dispatch_guest_ai_turn`, pg_net com espera de 150 s), com os prazos de `LONG_TURN`. Se o disparo falhar, roda\naqui mesmo com os prazos curtos de antes (nunca perder a resposta). `GUEST_AI_TURN_DISPATCH=off` desliga.",
    "source_path": "src/lib/channex-messages.server.ts",
    "audience": [],
    "content_hash": "d4d2c889c287c3d3e8c0598f7df23fbe"
  },
  {
    "doc_key": "rule:src/lib/channex-mode.server.ts:0",
    "kind": "rule",
    "title": "Regra em channex-mode.server.ts",
    "content": "Modo de operação da integração Airbnb (por conta inteira, nunca por imóvel).\n- light: ConciergeIA só lê (reservas, financeiro, mensagens); calendário e preços na plataforma.\n- full: ConciergeIA controla SOMENTE a disponibilidade; preços vêm da ferramenta de pricing.\nLiberado para toda conta conectada (acesso já exigido por requireAdmin + conta autorizada).\nO Full continua só com preços validados (`validatePricing`: checked > 0 e missing === 0).",
    "source_path": "src/lib/channex-mode.server.ts",
    "audience": [],
    "content_hash": "16990cfbdec38ae3631d1198e3a5df7a"
  },
  {
    "doc_key": "rule:src/lib/channex-platform-events.server.ts:0",
    "kind": "rule",
    "title": "Regra em channex-platform-events.server.ts",
    "content": "EVENTOS DA PLATAFORMA QUE AINDA NÃO TINHAM DESTINO (01/12/2026, diretiva \"100% dos dados da Channex\").\n\nAntes, `alteration_request`, `review`, `published_review` e `rate_error` só ficavam no bruto\n(`channex_raw_records`) e disparavam a releitura de entidades. Agora cada um tem destino:\n - PEDIDO DE ALTERAÇÃO (`alteration_request`): registro do sistema na conversa da reserva (a IA e a equipe leem:\n o Airbnb não manda o cartão \"Alteração solicitada\" como mensagem) + encaminhamento e push à equipe, porque\n só o anfitrião aceita ou recusa na plataforma. Quando a alteração é aplicada, a revisão da reserva já grava\n \"antes → agora\" (`reservationChangeNote`).\n - AVALIAÇÃO (`review` / `published_review`): o objeto inteiro fica na reserva (`ota_reviews`, por id; equipe e\n memória, nunca a IA de atendimento); a do HÓSPEDE sobre a estadia, se não estiver oculta, entra também nas\n avaliações do anúncio (`normalized.reviews`, mesmo formato da carga do histórico, de onde o Dossiê tira só o\n \"Public review\").\n - ERRO DE TARIFA/CALENDÁRIO (`rate_error`): alerta em `ai_alerts` + push aos administradores, no máximo um por\n imóvel e tipo a cada 6 h.\nTudo idempotente; `syncPendingPlatformEvents` (relógio da memória do hóspede, a cada 5 min) reaplica o que um\nwebhook perdido deixou para trás. Nunca lança para quem chama; logs só com códigos.",
    "source_path": "src/lib/channex-platform-events.server.ts",
    "audience": [],
    "content_hash": "e263b349c26c3a57de6289f39596f589"
  },
  {
    "doc_key": "rule:src/lib/channex-pricing-align.server.ts:56",
    "kind": "rule",
    "title": "Regra em channex-pricing-align.server.ts",
    "content": "PREÇO BÁSICO DO AIRBNB = MENOR DIÁRIA DA FERRAMENTA DE PREÇOS (Fase 39, 11/12/2026).\n\nO Airbnb recusa diárias abaixo do Preço Básico do anúncio (`default_daily_price`) com o erro `price_too_low`.\nNos anúncios mapeados de contas em Modo Full, o Preço Básico acompanha, nos dois sentidos, a menor diária\nfutura que a ferramenta de preços publicou na Channex:\n - para baixo: uma diária com desconto ou um piso menor não é recusada;\n - para cima: um piso maior (alta temporada, reajuste) não deixa o anúncio com um Preço Básico defasado.\n\nA Channex não expõe o \"preço mínimo\" configurado DENTRO da ferramenta de preços; o que ela tem são as diárias\nque a ferramenta efetivamente publicou. A menor delas é exatamente o valor contra o qual o Airbnb confere.\n\nInvariantes preservadas:\n - a tarifa-semente da carga inicial (`SEED_BASE_RATE`) e diárias <= 0 nunca entram no cálculo;\n - diárias fora da faixa de sanidade (50 a 50.000) são descartadas; sem diária válida, nada é enviado;\n - a trava de `listing-writeback.server.ts` (preço manual nunca vai ao Airbnb) continua valendo: este é o\n ÚNICO caminho que escreve `pricing_settings`, e ele só copia um valor que já veio da ferramenta de preços;\n - nunca lança para o chamador: falha vira `{ updated: false, reason }` + `console.warn`.",
    "source_path": "src/lib/channex-pricing-align.server.ts",
    "audience": [],
    "content_hash": "6ee76bb8032a839fc9d7f61e81a28208"
  },
  {
    "doc_key": "rule:src/lib/channex-schema-sentinel.server.ts:0",
    "kind": "rule",
    "title": "Regra em channex-schema-sentinel.server.ts",
    "content": "SCHEMA SENTINEL DA CHANNEX — lado servidor (02/12/2026). Roda a cada revisão de reserva recebida pelo webhook,\nANTES da gravação dos fatos do Dossiê:\n - lê o registro de caminhos (`channex_schema_registry`), confronta com o retrato do payload (`observeSchema`) e\n grava os contadores;\n - CAMPO NOVO ⇒ log estruturado `[channex-sentinel] campo novo` + registro `discovery:reservation_field` (só o nome);\n o fato entra no Dossiê na mesma gravação (auto-descoberta de `reservation-dynamic-facts`);\n - DESVIO (vinha preenchido e veio mascarado/vazio/ausente) ⇒ `ai_alerts` crítico (`channex_schema_drift`) + push\n aos admins do SaaS com o nome do campo. Um alerta por campo até ele voltar a vir preenchido DE FORMA ESTÁVEL\n (histerese: 5 revisões seguidas e 24 h desde o alerta; reivindicado no banco: `alerted_at is null`, então dois\n webhooks simultâneos não alertam duas vezes);\n - devolve a lista de caminhos mascarados/vazios/ausentes para a AUTOCURA (`healMissing`).\nNunca lança: falha do sentinela não impede a gravação da reserva.",
    "source_path": "src/lib/channex-schema-sentinel.server.ts",
    "audience": [],
    "content_hash": "851a1747b306d77cddc258d0a42895b8"
  },
  {
    "doc_key": "rule:src/lib/channex-schema-sentinel.ts:0",
    "kind": "rule",
    "title": "Regra em channex-schema-sentinel.ts",
    "content": "SCHEMA SENTINEL DA CHANNEX (PURO, 02/12/2026, diretiva do titular: \"100% dos dados entram; qualquer campo que\ndeixar de vir ou vier mascarado alerta a equipe na hora; autocura em cadeia\").\n\nTrês peças puras, usadas pelo webhook, pelo backfill e pelos testes:\n 1. `flattenPayload` — todo nó do payload vira um caminho (`a.b`, listas de objetos como `a[].b`) com o estado\n `filled` | `masked` (\"***\") | `empty` (null, \"\", [], {}). Só nomes e estados: nenhum valor sai daqui.\n 2. `observeSchema` — confronta o retrato com o registro de caminhos já vistos (`channex_schema_registry`):\n devolve as linhas atualizadas, os caminhos INÉDITOS e os DESVIOS (drift) — caminho que vinha preenchido e\n agora veio mascarado, vazio ou ausente. Cada desvio é alertado uma vez; volta a valer quando o campo\n reaparece preenchido.\n 3. `healMissing` — autocura: para cada caminho mascarado/ausente, procura o dado (a) nos nós irmãos do próprio\n payload (mesma chave em outro ramo ou apelido conhecido) e (b) no cadastro do anúncio (`raw_settings`). O que\n for recomposto sai marcado `healed: true` com a fonte anotada. Financeiro com `notes` mascaradas é recomposto\n pelo payload estruturado (`richReservationFields`).",
    "source_path": "src/lib/channex-schema-sentinel.ts",
    "audience": [],
    "content_hash": "5797d6076fe823bd8f8bd24eb8a5e75b"
  },
  {
    "doc_key": "rule:src/lib/channex-sender.server.ts:0",
    "kind": "rule",
    "title": "Regra em channex-sender.server.ts",
    "content": "Conta remetente da IA no Airbnb (\"carimbo\"), escolhida por anúncio.\nA escolha é só uma preferência gravada por anúncio (e gêmeos): o envio sai\ndireto no Airbnb com o acesso da conta escolhida (`airbnb-direct-sender`).\nO anúncio continua mapeado na Channex como está — preços, calendário e\nPriceLabs nunca são tocados.",
    "source_path": "src/lib/channex-sender.server.ts",
    "audience": [],
    "content_hash": "e074fe84b94338e5ab5f9b7d9772aac1"
  },
  {
    "doc_key": "rule:src/lib/channex-unmask.server.ts:0",
    "kind": "rule",
    "title": "Regra em channex-unmask.server.ts",
    "content": "Lado servidor da preservação contra a máscara da Channex (04/12/2026): junta à revisão que chegou o dado real que\njá existe no banco para a MESMA reserva, na ordem (1) o `raw_payload` já gravado da reserva e (2) o pedido de\nreserva (`webhook:reservation_request`, `payload.bms` sem máscara) com o mesmo código. Só banco; nunca rede.",
    "source_path": "src/lib/channex-unmask.server.ts",
    "audience": [],
    "content_hash": "bb8c025cc75768e0214eb829824321cc"
  },
  {
    "doc_key": "rule:src/lib/channex-unmask.ts:0",
    "kind": "rule",
    "title": "Regra em channex-unmask.ts",
    "content": "PRESERVAÇÃO DO DADO REAL CONTRA A MÁSCARA DA CHANNEX (04/12/2026). A primeira revisão de uma reserva nova chega com\n`notes` e `raw_message` preenchidos (descritivo financeiro e a reserva do Airbnb); segundos depois, outra revisão\nda MESMA reserva chega com esses campos em \"***\". Sem fusão, o upsert apagava o dado real (contra a regra \"nenhum\ncampo da Channex se perde\").\n\nEscopo restrito e deliberado: só os ramos `notes` e `raw_message` (em qualquer profundidade, inclusive dentro de\n`attributes`). Dentro deles, valor novo mascarado (\"***\"), nulo, vazio ou ausente NUNCA substitui valor real já\nguardado; valor novo real e diferente substitui. Fora deles a revisão nova vale como sempre (status, datas,\nvalores, quartos), porque lá nulo ou vazio pode ser mudança legítima. Puro.\n\nDestino do dado preservado: o bruto (`channex_raw_records`) e `property_reservations.raw_payload`, que já são\nfontes da equipe; na reserva, o classificador (`buildReservationPlatformData`) continua mandando financeiro e\ncontato para `ota_reservation_restricted`, nunca para a IA.",
    "source_path": "src/lib/channex-unmask.ts",
    "audience": [],
    "content_hash": "03186cd1c8afa58b35dd4a19fa07ceb0"
  },
  {
    "doc_key": "rule:src/lib/chat-audio.server.ts:0",
    "kind": "rule",
    "title": "Regra em chat-audio.server.ts",
    "content": "A IA OUVINDO OS ÁUDIOS DA CONVERSA (pedido explícito, 11/09/2026).\n\n\"precisamos que a IA consiga LER os áudios para também colocá-los no\n contexto da base de conhecimento da conversa com aquele hóspede\"\n\nO problema era simples e grave: mensagem de áudio grava `content` vazio, e o\nhistórico enviado à IA lê `content`. Resultado — para ela, todo áudio era uma\nmensagem em branco. Na conversa da Izabela (10/09) o atendente negociou a\ndiária extra em SEIS áudios; a IA não fazia ideia do que tinha sido dito nem\ndo que havia sido combinado.\n\nAqui o áudio vira texto UMA vez, na hora em que é enviado, e fica guardado em\n`attachment_transcript`. A partir daí ele é contexto como qualquer mensagem:\nentra no histórico, na memória do hóspede e na tela de quem atende.\n\nDecisões que valem registro:\n · Transcrever no ENVIO, não na leitura. Transcrever toda vez que a IA monta\n o histórico custaria segundos e dinheiro a cada turno, e o áudio não muda.\n · Falhar em silêncio. Transcrição é enriquecimento: se a IA estiver fora do\n ar, o áudio tem que continuar sendo enviado. Fica sem transcrição e a\n conversa segue.\n · A MESMA transcrição das duas IAs (src/lib/llm/transcribe.server.ts), pelo\n motivo de sempre: falar tem que valer o mesmo que digitar.",
    "source_path": "src/lib/chat-audio.server.ts",
    "audience": [],
    "content_hash": "ae127385b33a714826921dd36271fee7"
  },
  {
    "doc_key": "rule:src/lib/chat/burst-guard.ts:0",
    "kind": "rule",
    "title": "Regra em burst-guard.ts",
    "content": "RAJADA E DUPLICATA NO AIRBNB (12/11/2026, diretiva de coerência — casos Tais e Ary). Puro.\n\n1. Coalescência: a Channex manda um webhook por mensagem; com mensagens picadas (\"Oie\" → \"Bom dia\" →\n \"Dia 18 vc tem disponibilidade?\") cada uma gerava a própria resposta. Agora o webhook espera uma janela curta\n de respiro (`AIRBNB_BURST_QUIET_MS`) e, se o hóspede já mandou outra mensagem, a intermediária não gera\n resposta avulsa: a mais nova responde o bloco (as mensagens seguidas do hóspede viram um único turno). O mesmo\n vale depois da geração: se chegou mensagem nova enquanto a IA pensava, a resposta antiga não é entregue.\n2. Trava de duplicata: a IA nunca entrega ao Airbnb o MESMO texto que a última mensagem nossa da conversa, se\n ela foi gravada há menos de `DUPLICATE_REPLY_WINDOW_MS`.",
    "source_path": "src/lib/chat/burst-guard.ts",
    "audience": [],
    "content_hash": "15540dfcee9d24609b159e44dde4f600"
  },
  {
    "doc_key": "rule:src/lib/chat/conversation-link.server.ts:0",
    "kind": "rule",
    "title": "Regra em conversation-link.server.ts",
    "content": "CÓDIGO DE RESERVA É SOBERANO (19/10/2026).\n\nToda conversa (Airbnb, Guia, WhatsApp) é ligada à reserva oficial SOMENTE\npelo código da reserva — nunca por nome. Assim as conversas da mesma\nreserva se unificam no painel e o cabeçalho mostra a reserva certa.",
    "source_path": "src/lib/chat/conversation-link.server.ts",
    "audience": [],
    "content_hash": "e293dedc4ce79433cc9ceac2c7b00c0a"
  },
  {
    "doc_key": "rule:src/lib/chat/human-pause.server.ts:0",
    "kind": "rule",
    "title": "Regra em human-pause.server.ts",
    "content": "HANDOFF LIFECYCLE C0 (07/12/2026, contenção de segurança): a pausa da IA quando a equipe fala direto.\n\nAntes, o envio humano (texto e anexo) gravava a mensagem e SÓ DEPOIS pausava a IA, ignorando o erro do update. Se a\npausa não fosse gravada (erro de banco ou RLS filtrando a linha, que no PostgREST não é erro: volta 0 linhas), a\nmensagem já tinha saído e a IA seguia livre para falar por cima do atendente, sem ninguém saber.\n\nAgora a ordem é: pausar (conferindo que a linha foi gravada) → enviar. Se a pausa falhar, nada é enviado. Se o envio\nfalhar de forma DEFINITIVA (o canal recusou, a gravação falhou), a pausa é desfeita para não deixar a conversa num\nestado que ninguém pediu; o desfazer só vale se ninguém mexeu na pausa nesse meio-tempo (mesmo `paused_until`).\nResultado incerto (exceção no meio da entrega) mantém a pausa: na dúvida a proteção prevalece, e ela expira sozinha.",
    "source_path": "src/lib/chat/human-pause.server.ts",
    "audience": [],
    "content_hash": "7080cdb9d2232b85c504316256a0c660"
  },
  {
    "doc_key": "rule:src/lib/chat/pause.ts:0",
    "kind": "rule",
    "title": "Regra em pause.ts",
    "content": "A PAUSA DA IA — uma regra só, um lugar só (11/09/2026).\n\nAntes disto, \"pausar\" era escrever `ai_paused: true` em seis lugares\ndiferentes (assumir, transferir, reabrir, mandar mensagem, anexar arquivo,\nenviar WhatsApp) e \"despausar\" era outra pessoa lembrar de clicar. Nenhum\ndeles tinha prazo. O resultado está no banco: conversa pausada desde 10/09\nporque alguém clicou em \"Assumir\" e a vida seguiu. E como conversa pausada\nnunca volta para a IA — nem quando o hóspede escreve de novo — o hóspede\nseguinte fala com o silêncio.\n\nA regra, decidida com o produto:\n\n · falar DIRETO com o hóspede pausa a IA por 10 minutos (decisão do titular, 15/11/2026; foram 60 entre 11 e\n 15/11). Passados os 10 minutos a IA volta, mas um chamado de ocorrência aberto ou uma decisão pendente continuam\n valendo: o chamado protege só o assunto dele (a IA conversa sobre o resto) e a decisão pendente a mantém calada;\n · cada nova mensagem do atendente renova os 10 minutos, então uma conversa\n longa nunca é interrompida no meio;\n · passou o prazo, a IA volta sozinha — sem cron, sem ninguém clicar;\n · \"Devolver agora\" continua valendo a qualquer momento;\n · ASSUMIR a conversa não pausa nada. Assumir é dizer \"esse caso é meu\";\n silenciar a IA é outra decisão, e só acontece quando você de fato fala.\n\nA expiração é PREGUIÇOSA: lida no momento em que a conversa é usada. Não há\njanela em que o banco diga \"pausada\" e o código pense o contrário, e não há\num relógio novo para alguém esquecer de agendar — erro que este projeto já\ncometeu três vezes.",
    "source_path": "src/lib/chat/pause.ts",
    "audience": [],
    "content_hash": "db675edae7182cc8ba1cc1f24371966c"
  },
  {
    "doc_key": "rule:src/lib/dashboard-arrival-types.ts:1158",
    "kind": "rule",
    "title": "Regra em dashboard-arrival-types.ts",
    "content": "O imóvel tem ALGUM dado de chegada para a equipe (portão, fechadura, rede\nou senha do Wi-Fi)? Decide se a chave aparece no card \"Em Limpeza\"\n(mockup aprovado, 30/09/2026). Só o SIM/NÃO viaja na lista do quadro — os\ncódigos em si vêm sob demanda, por `getPropertyAccessInfo`. Opcional\nporque só a esteira do Kanban (`arrival-board.server.ts`) preenche.",
    "source_path": "src/lib/dashboard-arrival-types.ts",
    "audience": [],
    "content_hash": "e0997345a617f9a80ac6eb99bc7e39a5"
  },
  {
    "doc_key": "rule:src/lib/dashboard-arrival-types.ts:1932",
    "kind": "rule",
    "title": "Regra em dashboard-arrival-types.ts",
    "content": "Horários padrão do IMÓVEL, sempre os dois, independente do `kind` da\nlinha. `standardTime`/`standardTimeMax` mudam de significado conforme a\nlinha é chegada ou saída; estes não mudam nunca.\n\nExistem porque a JANELA DA LIMPEZA precisa dos dois lados ao mesmo tempo\n(pedido explícito, 09/09/2026): ela começa quando o hóspede sai e termina\nquando o próximo pode entrar. Uma linha de checkout sozinha só conhece o\nlado da saída.",
    "source_path": "src/lib/dashboard-arrival-types.ts",
    "audience": [],
    "content_hash": "93c3dfccb774c6892f686a76e9058356"
  },
  {
    "doc_key": "rule:src/lib/dashboard-arrival-types.ts:2557",
    "kind": "rule",
    "title": "Regra em dashboard-arrival-types.ts",
    "content": "Preço vigente da limpeza normal/completa do imóvel, em centavos — usado\nsó pra decidir quais opções aparecem no diálogo \"Qual limpeza foi\nrealizada?\" (uma opção sem preço configurado, ou com preço 0, não\naparece).",
    "source_path": "src/lib/dashboard-arrival-types.ts",
    "audience": [],
    "content_hash": "cb02c1d074b4576f0be8291692385a9e"
  },
  {
    "doc_key": "rule:src/lib/dashboard-arrival-types.ts:4047",
    "kind": "rule",
    "title": "Regra em dashboard-arrival-types.ts",
    "content": "LIMPEZA CRIADA MANUALMENTE (02/10/2026) — presente só nesses cards, que\nnão têm estadia por trás (`logId = \"manual:<id>\"`, `reservationId` nulo).\nTipo e valor já vêm definidos da criação; `reservationLinked` diz se ela\naponta para uma reserva (o hóspede vem em `guestName`). Ver\n`manual-cleaning.server.ts`.",
    "source_path": "src/lib/dashboard-arrival-types.ts",
    "audience": [],
    "content_hash": "b97b31ee11197a46299392bea5b5a15e"
  },
  {
    "doc_key": "rule:src/lib/dashboard-arrival-types.ts:933",
    "kind": "rule",
    "title": "Regra em dashboard-arrival-types.ts",
    "content": "Coordenadas do imóvel (quando cadastradas) — usadas só pra desempate por\nproximidade na ordenação dos checkouts (regra 4, pedido explícito).",
    "source_path": "src/lib/dashboard-arrival-types.ts",
    "audience": [],
    "content_hash": "c5d7c67ab36429e4ef7882a69012e930"
  },
  {
    "doc_key": "rule:src/lib/dashboard.functions.ts:73305",
    "kind": "rule",
    "title": "Regra em dashboard.functions.ts",
    "content": "CORREÇÃO (16/09/2026): a trava não tinha recorte de data. Uma estadia\nantiga que ficou sem conclusão na esteira (ninguém arrastou o card até\n\"Concluído\") travava PARA SEMPRE todo check-in futuro do imóvel, sem\nforma de limpar pela tela. A regra só vale enquanto a estadia anterior\nainda está em curso: se a saída dela já passou, o imóvel está livre.",
    "source_path": "src/lib/dashboard.functions.ts",
    "audience": [],
    "content_hash": "f0dc32f8e039acbdce5c3d639d01aec7"
  },
  {
    "doc_key": "rule:src/lib/dashboard.functions.ts:76584",
    "kind": "rule",
    "title": "Regra em dashboard.functions.ts",
    "content": "\"Não Compareceu\" NÃO libera o imóvel (pedido explícito, 15/09/2026).\nA estadia continua ocupando o imóvel até que a reserva seja de fato\ncancelada no sistema — só então a próxima chegada é liberada. Como\nmarkNoShow grava concluded_at, essas linhas não aparecem na consulta\nacima; por isso olhamos para elas separadamente.\n\nCORREÇÃO (15/09/2026): a trava não tinha recorte de data. Um \"Não\nCompareceu\" do mês passado, cuja reserva importada por iCal continua\n\"confirmed\" para sempre, travava TODA chegada futura daquele imóvel,\nsem nenhuma forma de limpar. A regra só faz sentido enquanto a estadia\ndo no-show ainda está em curso: se a data de saída dela já passou, o\nimóvel está livre, independentemente do status da reserva.",
    "source_path": "src/lib/dashboard.functions.ts",
    "audience": [],
    "content_hash": "edc55a43f4b31fbebe1f8cc20b92ca0d"
  },
  {
    "doc_key": "rule:src/lib/dashboard.functions.ts:97610",
    "kind": "rule",
    "title": "Regra em dashboard.functions.ts",
    "content": "Completa o identificador que faltou (pedido explícito, 08/09/2026: o\ncard marcado como \"não compareceu\" continuava espelhado na Fila de\nLimpeza).\n\nO card de chegada e o de saída da MESMA estadia nem sempre carregam o\nmesmo identificador — o casamento formulário↔reserva é mais exigente\ndo lado da chegada (ver `findLogsForReservation`). Gravando só o que o\ncard clicado tinha, o outro lado ficava sem chave em comum e escapava\ndo filtro. Aqui procuramos o par pela estadia e gravamos os DOIS, de\nmodo que qualquer consumidor — não só o quadro — reconheça o\nnão comparecimento por qualquer um dos lados.",
    "source_path": "src/lib/dashboard.functions.ts",
    "audience": [],
    "content_hash": "47be47ef7e7c20587e5825edf22d4743"
  },
  {
    "doc_key": "rule:src/lib/delivery-failure.server.ts:0",
    "kind": "rule",
    "title": "Regra em delivery-failure.server.ts",
    "content": "Falha/bloqueio de entrega por parte de uma plataforma (Airbnb, WhatsApp...).\n\nRegra: nenhuma resposta bloqueada fica silenciosa. A conversa vira\n\"precisa de humano\" e são notificados os responsáveis do imóvel E os\nadministradores do SaaS (papel `admin`), para informar o cliente ou assumir.",
    "source_path": "src/lib/delivery-failure.server.ts",
    "audience": [],
    "content_hash": "b0e975cebf6a5d15b4a0fed5eb1a3a17"
  },
  {
    "doc_key": "rule:src/lib/fiscal/focus/client.ts:7504",
    "kind": "rule",
    "title": "Regra em client.ts",
    "content": "Gatilho (webhook) da Focus: `POST /v2/hooks` com {cnpj, event, url}. A Focus passa a chamar `url` a cada evento do documento.\nMáx. 5 gatilhos por empresa/evento (documentação pública). A `url` carrega o segredo: nunca logar o corpo desta chamada.",
    "source_path": "src/lib/fiscal/focus/client.ts",
    "audience": [],
    "content_hash": "7cdf85e0b703b5088fbbe197ecb9697e"
  },
  {
    "doc_key": "rule:src/lib/global-overlay-store.ts:6560",
    "kind": "rule",
    "title": "Regra em global-overlay-store.ts",
    "content": "TROCA DE JANELA SEM PISCAR (23/10/2026): quando uma janela dá lugar a outra\n(lista de situações → formulário → trilha → folha de registro), o véu da que\nsai NÃO pode fazer o fade-out nem o véu da que entra o fade-in — senão a tela\nde trás aparece por ~150 ms a cada toque. Quem faz a troca chama\n`markDialogHandoff()` ANTES de mudar o estado; por ~450 ms o `<html>` leva\n`data-dialog-handoff` e o CSS (styles.css) tira as animações dos véus.",
    "source_path": "src/lib/global-overlay-store.ts",
    "audience": [],
    "content_hash": "237d7311e13956a62f37a4149469c519"
  },
  {
    "doc_key": "rule:src/lib/guest-access.server.ts:0",
    "kind": "rule",
    "title": "Regra em guest-access.server.ts",
    "content": "PROVA DE ACESSO DO HÓSPEDE — tudo que decide se um visitante anônimo pode\nver senhas/códigos do imóvel mora aqui (auditoria de segurança, 16/09/2026).\n\nO problema que isto fecha:\n\n 1. Nos guias \"Check-In & Check-Out\" o formulário exige o código da reserva\n do Airbnb — mas essa exigência existia SÓ na tela. `getPublicGuide`\n devolvia Wi-Fi, código do portão e da fechadura para qualquer chamada\n direta à função, e o `sitemap.xml` publica o endereço de todo guia\n público. Quem soubesse o link tinha a senha da porta, sem reserva.\n 2. A IA do guia entregava os mesmos códigos pela ferramenta\n `get_property_facts` para qualquer pessoa que abrisse o chat — inclusive\n na vitrine da landing, que mostra um guia real.\n 3. Os cookies de PIN (`sg-pin-<id>` / `sg-accesscodes-<id>`) tinham o valor\n fixo \"ok\": bastava criar o cookie no navegador para \"acertar\" o PIN.\n\nA regra agora: dado sensível só sai do servidor com prova verificável —\ncódigo de reserva ATIVO numa reserva oficial do imóvel, ou cookie ASSINADO\nemitido depois de o PIN ser conferido no servidor.",
    "source_path": "src/lib/guest-access.server.ts",
    "audience": [],
    "content_hash": "2e2c4d8adcf0eadafe03b37de31e0050"
  },
  {
    "doc_key": "rule:src/lib/guest-ai-decision-reply.server.ts:0",
    "kind": "rule",
    "title": "Regra em guest-ai-decision-reply.server.ts",
    "content": "DECISÃO HUMANA COM 1 CLIQUE — a resposta ÚNICA da IA ao hóspede depois do clique da equipe (10/11/2026).\n\nO texto parte SÓ do que a equipe decidiu (fato fechado, montado pelo sistema) + a mensagem do hóspede (para o\nidioma e o tom). Modelo de baixo custo (Gemini Flash), saída curta, sem ferramentas. Proteções da D9: as\ncredenciais do imóvel vão como `forbiddenValues` (se aparecerem, o Gateway recusa antes da rede) e a saída é\nconferida de novo; qualquer falha ⇒ texto padrão do sistema, que também não contém dado de acesso. Nunca lança.",
    "source_path": "src/lib/guest-ai-decision-reply.server.ts",
    "audience": [],
    "content_hash": "30d0a7dd452e4201def229b11fc27cfe"
  },
  {
    "doc_key": "rule:src/lib/guest-ai-decision-topic.server.ts:0",
    "kind": "rule",
    "title": "Regra em guest-ai-decision-topic.server.ts",
    "content": "A EQUIPE JÁ RESPONDEU ESTE ASSUNTO? (25/11/2026, regras da faixa de decisão)\n - Ao clicar num botão da decisão, a IA NÃO envia nada antes de conferir se alguém da equipe (painel ou direto\n no Airbnb) já respondeu ao hóspede sobre aquele pedido depois que ele foi feito; se respondeu, ela não envia.\n - Uma resposta direta da equipe SOBRE O MESMO TEMA encerra a faixa (vira a linha de registro); resposta sobre\n outro assunto não mexe nela.\nLeitura pelo modelo de baixo custo (sem lista de frases). Sem mensagem da equipe ⇒ \"not_answered\" sem modelo.\nFalha do modelo ⇒ \"unknown\" (quem chama decide o lado seguro). Nunca lança.",
    "source_path": "src/lib/guest-ai-decision-topic.server.ts",
    "audience": [],
    "content_hash": "2da14ada602fb814fb0b2d0a37f4c2c8"
  },
  {
    "doc_key": "rule:src/lib/guest-ai-decision.server.ts:0",
    "kind": "rule",
    "title": "Regra em guest-ai-decision.server.ts",
    "content": "DECISÃO HUMANA COM 1 CLIQUE — servidor (10/11/2026, SQL e mockup aprovados pelo titular).\n\nFica FORA de `src/lib/guest-ai/` de propósito (aquele módulo é somente leitura), como `guest-ai-ops-apply`.\n - `hasPendingDecision`: o slot consulta antes de qualquer geração; pendente ⇒ silêncio absoluto da IA.\n - `openHumanDecision`: o pedido de exceção vira UMA decisão pendente (RPC `guest_ai_decision_open`) com\n pergunta curta e botões; a IA não diz nada ao hóspede (nada de frase de espera).\n - `decideHumanDecision`: o clique. Trava atômica no banco (`guest_ai_decision_claim`, em nome do usuário logado)\n ⇒ ação oficial (late check-out: `internal_set_late_checkout` em nome de quem clicou; o banco confere a\n permissão) ⇒ UMA resposta da IA pelo canal de origem ⇒ `guest_ai_decision_mark_reply`.\n \"Eu assumo a conversa\" ⇒ a conversa passa a ser de quem clicou e a IA fica em silêncio (`silent`).\nTabela ausente (migração ainda não aplicada) ou erro de leitura ⇒ comportamento de antes (encaminhamento\nnormal). D9 intocada: nenhuma credencial é lida para o hóspede; as do imóvel só entram como valores proibidos.",
    "source_path": "src/lib/guest-ai-decision.server.ts",
    "audience": [],
    "content_hash": "0cf2f061232dd443df05df1055a308ab"
  },
  {
    "doc_key": "rule:src/lib/guest-ai-decision.server.ts:4659",
    "kind": "rule",
    "title": "Regra em guest-ai-decision.server.ts",
    "content": "Chegada depois do limite da janela em imóvel com acesso AUTÔNOMO (decisão do titular, 01/12/2026, GOVERNANCE.md\nPilar 4.4): a IA orienta a chegada; não há cartão nem encaminhamento.",
    "source_path": "src/lib/guest-ai-decision.server.ts",
    "audience": [],
    "content_hash": "d31154ffdd07ffee1a60241e4e096038"
  },
  {
    "doc_key": "rule:src/lib/guest-ai-decision.ts:19395",
    "kind": "rule",
    "title": "Regra em guest-ai-decision.ts",
    "content": "Chegada DEPOIS do limite de check-in do imóvel (caso Ary, 11/11/2026: \"iremos chegar após as 23\"). Nunca é\nentrada antecipada; vira concessão operacional (recepção tardia) para a equipe decidir.",
    "source_path": "src/lib/guest-ai-decision.ts",
    "audience": [],
    "content_hash": "ac979de6a33beadb3736b020d2692335"
  },
  {
    "doc_key": "rule:src/lib/guest-ai-incidents/contracts.ts:0",
    "kind": "rule",
    "title": "Regra em contracts.ts",
    "content": "CHAMADO DE OCORRÊNCIA — contratos puros (15/11/2026). Sem banco, rede ou relógio.\n\nUma ocorrência é uma situação NEGATIVA apontada pelo hóspede que pede acompanhamento humano. Ela não silencia a\nconversa: a IA segue atendendo os demais assuntos e só não promete nem resolve o assunto do chamado. Quem decide\nabrir, reabrir ou fechar é o modelo, lendo a conversa central (WhatsApp + plataforma + guia); o código só valida a\nforma da decisão e aplica as travas (grave só fecha por palavra da equipe, limite de chamados, sem duplicar).",
    "source_path": "src/lib/guest-ai-incidents/contracts.ts",
    "audience": [],
    "content_hash": "b77bbd35121c777222354ae357307200"
  },
  {
    "doc_key": "rule:src/lib/guest-ai-incidents/detector.server.ts:0",
    "kind": "rule",
    "title": "Regra em detector.server.ts",
    "content": "DETECTOR DE OCORRÊNCIA (15/11/2026): depois de cada fala do hóspede (ou da equipe, quando há chamado aberto), um\nmodelo barato lê a conversa CENTRAL (WhatsApp + plataforma + guia) e decide abrir, reabrir ou fechar o chamado.\nRoda em segundo plano: nunca atrasa nem derruba a resposta. Texto passa pela varredura de segredos antes do modelo.\nAbrir um chamado também encaminha a conversa à equipe (status `needs_human`, urgência alta) e envia o push.",
    "source_path": "src/lib/guest-ai-incidents/detector.server.ts",
    "audience": [],
    "content_hash": "42be9d73a66281e3f253e07a531d83ae"
  },
  {
    "doc_key": "rule:src/lib/guest-ai-incidents/store.server.ts:0",
    "kind": "rule",
    "title": "Regra em store.server.ts",
    "content": "CHAMADO DE OCORRÊNCIA — acesso ao banco (15/11/2026). Tudo pelo cliente `GuestAiDb` (service_role no servidor).\nLeituras falham em silêncio (lista vazia): a ausência da tabela nunca derruba a IA.",
    "source_path": "src/lib/guest-ai-incidents/store.server.ts",
    "audience": [],
    "content_hash": "22804c22ccc68f6484f1f7b8cf56df67"
  },
  {
    "doc_key": "rule:src/lib/guest-ai-inquiry/store.server.ts:0",
    "kind": "rule",
    "title": "Regra em store.server.ts",
    "content": "CONSULTA DO AIRBNB — leitura (15/11/2026, caso Lauriete). A Channex envia o evento `inquiry` com período, hóspedes e\nvalor; o webhook já é gravado em `channex_raw_records` (entity_type `webhook:inquiry`). Esta leitura devolve o evento\nMAIS RECENTE da conversa (a consulta pode ser atualizada, p.ex. depois de uma pré-aprovação). Somente leitura;\nfalha ou ausência ⇒ `null` (a IA nunca presume o período). Fica fora de `guest-ai/` (fronteira de dados).",
    "source_path": "src/lib/guest-ai-inquiry/store.server.ts",
    "audience": [],
    "content_hash": "3f0f04440a0ff4258221280e2d02073c"
  },
  {
    "doc_key": "rule:src/lib/guest-ai-learning.functions.ts:161",
    "kind": "rule",
    "title": "Regra em guest-ai-learning.functions.ts",
    "content": "APRENDIZADO CONTÍNUO — governança por EXCEÇÃO (10/11/2026). Todo aprendizado entra aprovado na hora; não há\nfila nem aprovação manual. A equipe só intervém se discordar: Desfazer (aprovado ⇒ revogado) e ajustar escopo,\ncom a mesma regra de permissão da RPC de revisão (dono, admin ou `ai_train`).",
    "source_path": "src/lib/guest-ai-learning.functions.ts",
    "audience": [],
    "content_hash": "4c85987d624e4d61fa56e2f1d36a14e5"
  },
  {
    "doc_key": "rule:src/lib/guest-ai-learning.server.ts:0",
    "kind": "rule",
    "title": "Regra em guest-ai-learning.server.ts",
    "content": "APRENDIZADO CONTÍNUO — porta de PROPOSTA (Etapa 4, 08/11/2026), fora do módulo `guest-ai/` (que é\nsomente leitura).\n\nÚnica via para criar um candidato: passa pelas travas puras de `evaluateCandidate` (fato ENCERRADO,\nmesmo imóvel da evidência, categoria fechada, nunca pontual, nunca segredo) e só então chama o RPC\n`guest_ai_learning_propose` (EXECUTE só `service_role`; dono derivado do imóvel no banco; duplicata\nignorada pelo índice de dedupe). O candidato nasce `pending` e, desde 10/11/2026 (governança por exceção),\nos extratores o aprovam na hora (`guest-ai-learning/silent.server.ts`); quem discorda clica em Desfazer.",
    "source_path": "src/lib/guest-ai-learning.server.ts",
    "audience": [],
    "content_hash": "99772fc3a07bfeb40c89be7171f41e4b"
  },
  {
    "doc_key": "rule:src/lib/guest-ai-learning/dossier-catalog.ts:0",
    "kind": "rule",
    "title": "Regra em dossier-catalog.ts",
    "content": "CATÁLOGO DINÂMICO DO DOSSIÊ (02/12/2026, diretiva do titular; GOVERNANCE.md Pilar 8) — PURO.\n\nO extrator das mensagens da equipe não conhece campos fixos: o que ele pode gravar é derivado, a cada mensagem, do\nMESMO catálogo que a equipe edita na tela do Dossiê (`playbook-catalog.ts` + `COLUMN_FIELDS`/`ENTRY_FIELDS`/\n`PLAYBOOK_PARTS` de `playbook-build.ts`/`playbook-parts.ts`) e das linhas personalizadas do imóvel\n(`property_playbook_entries`, `custom:*`). Campo novo no Playbook ⇒ entra sozinho no catálogo do extrator.\n\nRegra de fronteira: a IA grava exatamente o que um humano pode editar no Dossiê. Fica fora o que vem do anúncio\n(o anúncio é soberano e só leitura), as listas inteiras (checklist, contatos: trocar a lista apagaria itens) e o\nmodo de acesso (escolha de sistema, não dado informado na conversa).\n\nDado cadastral legítimo sem campo (código do alarme, senha do portão dos fundos, ramal da portaria) vira LINHA\nESTRUTURADA nova (`novos_campos`): chave semântica `custom:<chave>` (segredo: `custom:cred:<chave>`, entregue só\npela D9), rótulo, valor, audiência e seção. A mesma chave numa mensagem futura atualiza a mesma linha.\n\nValidação só de integridade: valor não vazio e de tamanho plausível; tipos do banco (hora HH:MM, inteiro, sim/não,\ncentavos, minutos) convertidos como a própria tela converte. Nada presume como uma senha ou código é escrito.",
    "source_path": "src/lib/guest-ai-learning/dossier-catalog.ts",
    "audience": [],
    "content_hash": "d0b72b7807a0b7d0c858df47cbd0bf00"
  },
  {
    "doc_key": "rule:src/lib/guest-ai-learning/dossier.server.ts:0",
    "kind": "rule",
    "title": "Regra em dossier.server.ts",
    "content": "DOSSIÊ DINÂMICO (02/12/2026, decisão do titular; GOVERNANCE.md Pilar 8) — servidor.\n\n- `loadDossierCatalog`: catálogo gravável do imóvel (campos editáveis do Playbook + linhas personalizadas).\n- `applyDossierUpdates`: grava, pelo cliente de serviço (nunca barrado por RLS nem por falta de sessão em segundo\n plano), o que a equipe informou: coluna de `properties` ou linha de `property_playbook_entries`, preenchendo,\n substituindo ou (texto longo) acrescentando; dado sem campo vira linha nova com chave semântica\n (`custom:<chave>`, segredo `custom:cred:<chave>`). Cada mudança deixa `cadastral_dossier_promoted` em\n `audit_logs` e `ai_system_events` (imóvel, campo, rótulo, etiqueta, operação, antigo e novo, autor, conversa,\n mensagem, canal) e uma nota interna na conversa. Segredo nunca aparece em log, evento nem nota: `[protegido]`.\n- `retireLivingDuplicates`: reparo retroativo SEMÂNTICO (o extrator aponta as entradas do Documento Vivo que só\n repetem dado cadastral): promove o valor se o campo estiver vazio e revoga a entrada. Idempotente.\n\nNunca lança: falha vira código no resultado.",
    "source_path": "src/lib/guest-ai-learning/dossier.server.ts",
    "audience": [],
    "content_hash": "872c30dc1685db84ec060e4f2e3c6648"
  },
  {
    "doc_key": "rule:src/lib/guest-ai-learning/extractor.server.ts:0",
    "kind": "rule",
    "title": "Regra em extractor.server.ts",
    "content": "APRENDIZADO CONTÍNUO · execução do EXTRATOR (Etapa 3 da tranche final, 10/11/2026).\n\nUMA chamada ao Gemini Flash por situação encerrada → validação (`parseLearningOutput`) → cada candidato\npassa por `proposeLearningCandidate` (travas puras + RPC `guest_ai_learning_propose`) e, desde 10/11/2026,\né APROVADO na hora em nome do dono do imóvel (governança por exceção: quem discorda clica em Desfazer).\n\n- FAIL-CLOSED: só roda com `GUEST_AI_LEARNING_EXTRACTOR=on` (exatamente). Desligado = nada é lido nem chamado.\n- ISOLAMENTO: o imóvel vem de quem chama (derivado do banco); o modelo nunca escolhe imóvel.\n- CUSTO: pior caso conferido ANTES da rede (≤ US$ 0,01 por tentativa; o Gateway faz no máximo 2).\n- NUNCA LANÇA e nunca afeta quem chamou (memória do hóspede, encerramento da conversa).\n- Logs só com códigos e contagens: nunca o texto da conversa nem do fato.",
    "source_path": "src/lib/guest-ai-learning/extractor.server.ts",
    "audience": [],
    "content_hash": "28d5320a0a3d78f39a232ffa9dc6b05d"
  },
  {
    "doc_key": "rule:src/lib/guest-ai-learning/extractor.ts:0",
    "kind": "rule",
    "title": "Regra em extractor.ts",
    "content": "APRENDIZADO CONTÍNUO · EXTRATOR de candidatos (Etapa 3 da tranche final, 10/11/2026) — núcleo PURO.\n\nLê a conversa de uma situação ENCERRADA (checkout confirmado ou atendimento resolvido pela equipe) e\nmonta o pedido ao modelo; depois valida a resposta. Nada aqui grava: os candidatos válidos seguem para\n`proposeLearningCandidate` (travas de `evaluateCandidate` + RPC `guest_ai_learning_propose`) e nascem\n`pending`, à espera de revisão humana. Nunca viram fato aprovado sozinhos.\n\nTravas próprias do extrator (somam-se às de `evaluateCandidate`):\n - SEGREDO NUNCA SAI: cada mensagem passa pelo `SECRET_SCRUBBER` ANTES de ir ao modelo (senha, código,\n Wi-Fi viram marcador); o modelo não vê o valor e não tem como \"aprender\" o segredo;\n - IDS OPACOS: o modelo vê apelidos (`m1`, `m2`…), nunca ids reais; evidência com apelido desconhecido\n descarta o candidato;\n - CONFIRMAÇÃO DO HÓSPEDE só vale se ao menos uma evidência for mensagem do HÓSPEDE;\n - O IMÓVEL nunca vem do modelo: quem chama informa (derivado do banco), e é o mesmo para tudo.",
    "source_path": "src/lib/guest-ai-learning/extractor.ts",
    "audience": [],
    "content_hash": "5f884e8f05113de70acf2caca4d713d1"
  },
  {
    "doc_key": "rule:src/lib/guest-ai-learning/silent.server.ts:0",
    "kind": "rule",
    "title": "Regra em silent.server.ts",
    "content": "AUTO-APRENDIZADO SILENCIOSO · governança por exceção (10/11/2026) — servidor.\n\n- `learnFromTeamMessage`: depois que um atendente envia uma mensagem ao hóspede, varre o Documento Vivo do imóvel\n (reparo retroativo), grava no Dossiê o que tem campo próprio (02/12/2026, `dossier.server.ts`) e extrai fatos duradouros\n (Gemini Flash, ≤ US$ 0,005), propõe pela RPC de sempre e APROVA NA HORA em nome do atendente (governança por\n exceção, 10/11/2026: 100% automático, sem fila nem aprovação manual; quem discorda clica em Desfazer).\n Escopo cidade/conta ⇒ réplica aprovada nos imóveis do MESMO dono. Fato de estadia ⇒ não vira regra.\n- `closeLearningForDeletedMessage`: mensagem da equipe apagada ⇒ os aprendizados que ela gerou (e as réplicas)\n saem do Documento Vivo na hora (aprovado ⇒ revogado; pendente ⇒ recusado).\n- `setLearningScope` / `undoLearning`: ajustar escopo e desfazer (1 clique), com a mesma checagem de permissão.\n\nA gravação da decisão espelha a RPC `guest_ai_learning_review` (status, autor, instante, nota e evento no\nhistórico), feita pelo cliente de serviço porque a RPC exige a sessão do revisor e este caminho roda em\nsegundo plano. FAIL-CLOSED: só roda com `GUEST_AI_LEARNING_EXTRACTOR=on`. Nunca lança. Logs só com códigos.",
    "source_path": "src/lib/guest-ai-learning/silent.server.ts",
    "audience": [],
    "content_hash": "ea67a528c9f3ecbb3db22ccbca86bc03"
  },
  {
    "doc_key": "rule:src/lib/guest-ai-learning/team-learning.ts:0",
    "kind": "rule",
    "title": "Regra em team-learning.ts",
    "content": "AUTO-APRENDIZADO SILENCIOSO a partir de mensagens da EQUIPE (10/11/2026, governança por exceção) — PURO.\n\nQuando a equipe informa ao hóspede algo do imóvel, a IA extrai e grava na hora; a equipe desfaz ou ajusta se\ndiscordar. Só o que está NA MENSAGEM DA EQUIPE conta (a conversa anterior é contexto).\n\nDOSSIÊ DINÂMICO (02/12/2026, decisão do titular; GOVERNANCE.md Pilares 1.4 e 8): a mensagem da equipe vai ao\nmodelo INTEIRA, com senhas e códigos, junto com o CATÁLOGO do Dossiê do imóvel (`dossier-catalog.ts`, derivado do\nPlaybook e das linhas personalizadas; nenhum campo fixo no código) e as entradas atuais do Documento Vivo. O\nmodelo correlaciona semanticamente e devolve quatro destinos:\n - `cadastro`: valor de um campo do catálogo (substituir ou, em texto longo, acrescentar);\n - `novos_campos`: dado cadastral legítimo sem campo no catálogo ⇒ linha estruturada nova no Dossiê;\n - `vivo_duplicado`: entrada do Documento Vivo que só repete um dado cadastral ⇒ sai (reparo retroativo);\n - `fatos`: observação prática sem campo cadastral ⇒ Documento Vivo (todo candidato passa por\n `evaluateCandidate`).\nTemporalidade em tudo: `estadia` (vale só para esta hospedagem) nunca muda o cadastro nem vira regra. O\ncontexto anterior (falas do hóspede, da IA e da equipe) continua varrido pelo `SECRET_SCRUBBER`.",
    "source_path": "src/lib/guest-ai-learning/team-learning.ts",
    "audience": [],
    "content_hash": "005de25ae89edf64ad41de5e5034f138"
  },
  {
    "doc_key": "rule:src/lib/guest-ai-maintenance-task.server.ts:0",
    "kind": "rule",
    "title": "Regra em guest-ai-maintenance-task.server.ts",
    "content": "MANUTENÇÃO ADIÁVEL · ESCRITA (01/12/2026, pedido do titular). Só servidor; nunca lança.\n\nFica FORA de `src/lib/guest-ai/` de propósito: aquele módulo é somente leitura. A decisão é da política pura\n`guest-ai/ops/deferred-maintenance.ts`; aqui só se grava, na MESMA tabela das pendências do painel (`tasks`):\ncategoria manutenção, prioridade BAIXA, presa ao checkout desta reserva (`reservation_id` + `due_date` = data da\nsaída) e visível no checklist da limpeza (`show_in_cleaning`). Nada de prestador, push ou texto ao hóspede.\nIdempotente: mesma reserva + mesmo título pendente ⇒ `exists`; no máximo\n`DEFERRED_MAINTENANCE_MAX_PER_RESERVATION` pendências da IA por reserva ⇒ `limit_reached`.",
    "source_path": "src/lib/guest-ai-maintenance-task.server.ts",
    "audience": [],
    "content_hash": "45a6e7160c5f51135073ea09aba89317"
  },
  {
    "doc_key": "rule:src/lib/guest-ai-ops-apply.server.ts:0",
    "kind": "rule",
    "title": "Regra em guest-ai-ops-apply.server.ts",
    "content": "GATE G2c · ESCRITA REAL das ações operacionais da IA nos cards (`guest_arrival_status`). Só servidor.\n\nFica FORA de `src/lib/guest-ai/` de propósito: aquele módulo é somente leitura (só RPCs de auditoria em\nlista fechada). A decisão de agir é da política determinística (`guest-ai/ops/policy.ts`); aqui só se\nexecuta, sempre com as MESMAS rotinas do painel — nenhum caminho paralelo de escrita:\n - `checkin_done` / `checkout_done`: `runAdvanceArrival(admin, …, { origin: \"ai\" })`, com todas as travas\n do painel (no-show, estadia anterior aberta, fechar a estadia no checkout, avisos);\n - `early_departure`: concluída pelo mesmo avanço e, em seguida, o card de saída é puxado para HOJE\n (`arrival_date_override`, com a data original em `arrival_date_base`, como no formulário do guia);\n - `eta_*`: `arrival_time_override` com `arrival_time_source = 'guest_ai'` (no card de SAÍDA a baixa\n automática acontece nesse horário, sem nunca passar do corte oficial/late formal — 08/11/2026). Escrita CONDICIONAL: nunca sobre previsão da equipe (`staff`), conferido no próprio UPDATE.\n Vale a informação mais recente entre o chat e o guia: o guia grava `guest` por cima, a IA grava\n `guest_ai` por cima de `guest`/`guest_ai`.\n - `late_checkout`: concessão expressa de atendente humano no chat ⇒ `internal_set_late_checkout` em nome\n do próprio atendente (o banco confere a permissão e grava autor/momento).\nNunca lança: erro vira código fechado. Nenhum texto do hóspede passa por aqui.",
    "source_path": "src/lib/guest-ai-ops-apply.server.ts",
    "audience": [],
    "content_hash": "c302d419c1959ec7e349a91559cd8627"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/ack-silence.ts:0",
    "kind": "rule",
    "title": "Regra em ack-silence.ts",
    "content": "SILÊNCIO GARANTIDO EM CONFIRMAÇÃO/CORTESIA SEM CONTEXTO (titular, 10/11/2026 — caso Karen: um \"Sim\" solto,\nprimeira mensagem da conversa, recebeu um texto institucional). Regra em CÓDIGO, acima do modelo:\nse o turno do hóspede é só confirmação ou cortesia (\"Sim\", \"Ok\", \"Obrigado\", emoji…) e a nossa última mensagem\n(IA, equipe ou sistema) não fez pergunta — ou não existe mensagem nossa —, a IA não responde.\nCom pergunta nossa pendente (\"Quer que eu envie o passo a passo?\" → \"Sim\"), a conversa segue — exceto a\nchecagem do imóvel respondida com satisfação (caso Jenifer, 11/11/2026), que encerra o assunto. Puro.",
    "source_path": "src/lib/guest-ai/ack-silence.ts",
    "audience": [],
    "content_hash": "ed470781fea8130c834af3db6d664a27"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/budget.ts:0",
    "kind": "rule",
    "title": "Regra em budget.ts",
    "content": "F2-B · B2.1 — ORÇAMENTO DE CONTEXTO (puro).\n\nMede o prompt REAL (as mensagens exatamente como irão ao Gateway) contra três tetos:\n 1. tokens estimados ≤ janela do modelo − reserva de saída − margem técnica;\n 2. caracteres totais ≤ teto do Gateway F2-A (200 mil);\n 3. número de mensagens ≤ teto do Gateway F2-A (60).\nSe qualquer teto for ultrapassado, devolve um veredito tipado (`ok: false` + motivo) — NUNCA corta,\nresume ou descarta conteúdo (diretriz B2.1 §7). Quem decide o que fazer é quem chamou.\n\nEstimativa: `ceil(caracteres / 3)` — conservadora para português (o Gate B2.0 mediu com /4; /3\nsuperestima de propósito). Não há tokenizador real do Gemini disponível localmente.\n\nHonestidade sobre o que NÃO está validado: a janela de 128 mil é PROVISÓRIA (registro F2-A) e a\nlatência com prompts grandes nunca foi medida (D14 desligada). As métricas carregam\n`capacityValidated: false` e `latencyValidated: false` literais.\n\nEste arquivo não importa `llm/` (fronteira estática do módulo): os tetos do Gateway e a janela do\nmodelo são espelhados aqui e um teste garante que são IGUAIS aos de `llm/contracts.ts` e `llm/models.ts`.",
    "source_path": "src/lib/guest-ai/budget.ts",
    "audience": [],
    "content_hash": "35562d3d28e86fb67d90967ca080f1c2"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/calendar-occupancy.ts:11654",
    "kind": "rule",
    "title": "Regra em calendar-occupancy.ts",
    "content": "Período pedido que não cabe aqui: as janelas do MESMO tamanho mais próximas, reserváveis NESTE imóvel pelas regras\ndo anúncio (mínimo de noites, horizonte de reserva). Vazio = nenhuma em ±21 dias; ausente = não calculado.",
    "source_path": "src/lib/guest-ai/calendar-occupancy.ts",
    "audience": [],
    "content_hash": "5669bde5f1593afc0812ba5149b38542"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/calendar-occupancy.ts:3153",
    "kind": "rule",
    "title": "Regra em calendar-occupancy.ts",
    "content": "Período da própria consulta do Airbnb (16/11/2026): a plataforma só deixa consultar datas que cumprem as regras de\nestadia vigentes, inclusive as condicionais (última hora, intervalos entre reservas) que a configuração sincronizada\nnão mostra. Nesse caso o mínimo e a antecedência já estão cumpridos.",
    "source_path": "src/lib/guest-ai/calendar-occupancy.ts",
    "audience": [],
    "content_hash": "c57bf9f119109d3f8ba2e9c1395c2cc0"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/calendar-occupancy.ts:4204",
    "kind": "rule",
    "title": "Regra em calendar-occupancy.ts",
    "content": "Camada da busca (26/11/2026, caso Izabela): primeiro os imóveis do MESMO proprietário; os de outros proprietários\nda mesma conta só entram na conversa se não houver opção do mesmo proprietário ou se o hóspede recusar.",
    "source_path": "src/lib/guest-ai/calendar-occupancy.ts",
    "audience": [],
    "content_hash": "3370c7098e7b3d24057e900eda0e9151"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/composer.ts:0",
    "kind": "rule",
    "title": "Regra em composer.ts",
    "content": "F2-B · B2.1 — PROMPT COMPOSER da ConciergeIA Guest (puro, tipado, determinístico, auditável).\n\nEntrada: o contexto autorizado do turno (`ConversationContext`, B1) + o histórico normalizado\n(`HistoryResult`, `history.ts`). Saída: um `ComposeResult` tipado — prompt pronto, orçamento\nexcedido ou composição indisponível (com motivo). Nunca lança, nunca corta, nunca resume.\n\nEstrutura do prompt (decisão D3 do Gate B2.0):\n - mensagem `system`: só `buildSystemPrompt(canal, fase)` — a fase é calculada pelo backend; nenhum dado do hóspede;\n - UMA mensagem `user` com dois blocos de DADOS delimitados: `<dados_validados>` (fatos\n estruturados do backend, com ids citáveis) e `<historico>` (conversa inteira até a mensagem\n atual, em JSON). O histórico nunca vira várias mensagens do Gateway: são sempre 2 mensagens.\n - Os blocos são JSON com `<`, `>`, `&`, U+2028 e U+2029 escapados (`<`…): nenhum texto do\n hóspede consegue fechar um bloco, abrir outro ou se passar por instrução de sistema.\n\nTexto livre (mensagens, transcrições, nome do imóvel, conflitos, DOSSIÊS) pode conter segredo\ndigitado: em produção, 21 mensagens do histórico casam com padrão de código de acesso. Por isso a\ncomposição EXIGE um `FreeTextGuard` com `scan` (B2.2: `secret-scrub.ts`). TODO texto livre passa\npor ele; o composer usa o texto devolvido e o RE-VERIFICA (uma segunda varredura precisa dar\n`safe` sem alterar nada). Guard ausente, inválido, que lança, devolve resultado inválido ou não se\nconfirma ⇒ composição recusada. O conteúdo original nunca é usado como alternativa.…",
    "source_path": "src/lib/guest-ai/composer.ts",
    "audience": [],
    "content_hash": "fa9395eb0b16678cf73b59ae3b120b13"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/composer.ts:5754",
    "kind": "rule",
    "title": "Regra em composer.ts",
    "content": "B2.4: estado operacional VERIFICADO pelo sistema (nunca pelo modelo): autorizações formais de\nhorário (`policy/stay-authorizations.ts`) e atendimento humano por assunto (`case-ownership.ts`).\nAusente ⇒ o prompt declara `nao_informado`, como antes.",
    "source_path": "src/lib/guest-ai/composer.ts",
    "audience": [],
    "content_hash": "77202763b63a6e7d702dbb4fa43d5777"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/composer.ts:6275",
    "kind": "rule",
    "title": "Regra em composer.ts",
    "content": "B2.5: lote fechado de mensagens consecutivas do hóspede (um turno lógico). As mensagens do lote\nsão marcadas no histórico (`lote_atual`), cada uma com a sua identidade e fronteira; o guard é\naplicado a cada mensagem E ao conjunto (um segredo dividido entre mensagens não escapa).",
    "source_path": "src/lib/guest-ai/composer.ts",
    "audience": [],
    "content_hash": "c76b273cd23dda3d321a938aaa4c86ed"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/composer.ts:6618",
    "kind": "rule",
    "title": "Regra em composer.ts",
    "content": "Memória do hóspede recorrente (06/11/2026): bloco leve, sem PII nem financeiro. As preferências são\ntexto livre e passam pelo guard. Ausente ⇒ o bloco não entra (comportamento anterior).",
    "source_path": "src/lib/guest-ai/composer.ts",
    "audience": [],
    "content_hash": "0298b46b00d9c1056fdf70ac2cc04b10"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/composer.ts:6872",
    "kind": "rule",
    "title": "Regra em composer.ts",
    "content": "Pilar 1 (06/11/2026): eventos da Home do guia para a cidade do imóvel (`data/city-events.server.ts`).\nAusente ⇒ o bloco não entra; indisponível ⇒ o bloco declara a indisponibilidade.",
    "source_path": "src/lib/guest-ai/composer.ts",
    "audience": [],
    "content_hash": "0c794aee03e95389a497ca403cd723b9"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/composer.ts:7115",
    "kind": "rule",
    "title": "Regra em composer.ts",
    "content": "Etapa 4 (08/11/2026): Documento Vivo do imóvel do turno (só aprendizados APROVADOS). Ausente,\nindisponível, vazio ou de outro imóvel ⇒ o bloco não entra (comportamento anterior).",
    "source_path": "src/lib/guest-ai/composer.ts",
    "audience": [],
    "content_hash": "ce1047160a1e86345abe5e13c23413e9"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/context/builder.server.ts:0",
    "kind": "rule",
    "title": "Regra em builder.server.ts",
    "content": "GUEST CONTEXT BUILDER — recupera e ORGANIZA; não decide permissões (isso é do\nPolicy Engine) e não usa LLM.\n\nOrdem (seção 6.6 do documento):\n 1. valida identidade/escopo do turno;\n 2. recupera o estado operacional;\n 3. avalia a D9;\n 4. se NEGADO, nenhuma consulta de credenciais é executada;\n 5. se PERMITIDO, REAVALIA os vetos com o estado atualizado, imediatamente antes da entrega;\n 6. só então recupera as credenciais pelo módulo protegido (com o grant);\n 7. monta o contexto autorizado.\nQualquer falha ao comprovar = sem credenciais.",
    "source_path": "src/lib/guest-ai/context/builder.server.ts",
    "audience": [],
    "content_hash": "972f348f0f0257f73fb0bf4e8b6fcdc6"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/context/builder.server.ts:4389",
    "kind": "rule",
    "title": "Regra em builder.server.ts",
    "content": "F2-B: `\"skip\"` = avalia a D9 (decisão e motivo) mas NUNCA busca credenciais — nem revalida\npara entrega, nem emite grant. Usado pelo Orchestrator (o modelo nunca recebe credenciais).\nPadrão `\"fetch\"` preserva o comportamento F1.",
    "source_path": "src/lib/guest-ai/context/builder.server.ts",
    "audience": [],
    "content_hash": "38bc304138c293be7725b0c67742f678"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/context/conversation-context.server.ts:0",
    "kind": "rule",
    "title": "Regra em conversation-context.server.ts",
    "content": "F2-B · B1 — Contexto conversacional do turno (versão B1, mínima).\n\nReaproveita o Context Engine F1 (`buildGuestContext`) em modo `credentials: \"skip\"`: a D9 é\navaliada (decisão e motivo), mas NENHUMA credencial é buscada. Histórico e detalhes da posse\nhumana (motivo/horário do encaminhamento) chegam na B2; aqui o contrato já existe e responde\n`unavailable` explicitamente — nada é inventado.\n\nConhecimento do anfitrião/orientações e precedentes: não existe repositório governado (as\núnicas tabelas com isso são as 29 legadas, proibidas). Sempre `unavailable/no_governed_store`.",
    "source_path": "src/lib/guest-ai/context/conversation-context.server.ts",
    "audience": [],
    "content_hash": "181c850db1237732c2cf32a4d44f822c"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/context/guest-profile.ts:0",
    "kind": "rule",
    "title": "Regra em guest-profile.ts",
    "content": "MEMÓRIA DO HÓSPEDE — bloco LEVE e seguro para o prompt (puro: sem banco, rede nem relógio).\n\nSó o necessário para a hospitalidade: se o hóspede é recorrente, quantas estadias concluídas, a data da\núltima saída e as preferências consolidadas (cada uma com id citável `perfil:pN`). Nenhum nome,\ntelefone, conta, e-mail, documento ou dado financeiro. Conflito, ausência de âncora ou falha de leitura\n⇒ status explícito, sem preferências: o modelo trata como primeira estadia. Acompanhante (WhatsApp de\noutro número numa reserva vinculada) ⇒ sem preferências do titular e sem saudação de recorrente.\nNotas são CONTEXTO, não autorização: nunca concedem horário, desconto, credencial ou exceção.",
    "source_path": "src/lib/guest-ai/context/guest-profile.ts",
    "audience": [],
    "content_hash": "6ce6f6c862cf239f613dece99f6761c2"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/credential-delivery.server.ts:0",
    "kind": "rule",
    "title": "Regra em credential-delivery.server.ts",
    "content": "SAÍDA DA IA · leitura (servidor). Monta o contexto para resolver tags no texto que vai ao canal:\n - credenciais: SÓ quando o texto pede algo sensível. O Context Engine reavalia a D9 com estado FRESCO, emite o\n `CredentialGrant` (30 s, mesma reserva/imóvel/conversa) e só então lê as colunas de segredo. Negou, falhou ou\n expirou ⇒ `null` (nada é presumido);\n - campos públicos do imóvel e slug do guia: projeção fechada `PROPERTY_OUTBOUND_TAG_COLUMNS` (sem segredo).\nNada daqui vai para log.",
    "source_path": "src/lib/guest-ai/credential-delivery.server.ts",
    "audience": [],
    "content_hash": "3e9866fcec46f31bfa69fe1d8bdf5c6a"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/credential-delivery.ts:0",
    "kind": "rule",
    "title": "Regra em credential-delivery.ts",
    "content": "ENTREGA DE CREDENCIAIS NA SAÍDA (14/11/2026 · caso Renan: a mensagem saiu para o hóspede com o texto literal\n\"[[CREDENCIAIS]]\"). Puro, sem banco nem rede.\n\nO modelo NUNCA vê códigos: quando a D9 permite, ele só declara `credentialIntent = would_deliver` e escreve o\nmarcador `[[CREDENCIAIS]]` uma vez. Quem troca o marcador pelos dados reais é a camada de saída\n(`slot.server.ts`), DEPOIS de a cadeia validar a resposta e SÓ com as credenciais obtidas por um\n`CredentialGrant` emitido numa reavaliação nova da D9 (`credential-delivery.server.ts`).\n\nRegras:\n - com credenciais: o marcador vira o bloco de acesso (cofre/fechadura, portão, PIN; Wi-Fi só se o assunto for\n Wi-Fi); o procedimento completo (instruções) só quando o hóspede pergunta como entrar ou relata dificuldade;\n - sem credenciais (D9 negou agora, falha de leitura, imóvel sem código cadastrado): a frase do marcador é\n REMOVIDA (nenhum aviso improvisado) e a conversa SEMPRE é encaminhada à equipe — o slot nem envia o texto;\n - rede de segurança final (`stripCredentialMarker`): nenhuma variação do marcador sai para o canal.\nNada aqui vai para log; os valores só existem no texto devolvido ao canal.",
    "source_path": "src/lib/guest-ai/credential-delivery.ts",
    "audience": [],
    "content_hash": "8c908ee9d1b30dc72f99c62acbebc762"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/airbnb-thread.server.ts:0",
    "kind": "rule",
    "title": "Regra em airbnb-thread.server.ts",
    "content": "F2-B · B3.1/B3.2 — LEITURA dos webhooks brutos de mensagens do Airbnb de UMA thread (só leitura).\n\nFonte: `channex_raw_records` com `entity_type = 'webhook:message'`, gravado por\n`enfileirarWebhookChannex` ANTES do processamento da fila (`first_seen_at` = recebimento). A thread\nvem SEMPRE do turno validado (`guest_session_id = 'airbnb:<thread>'`), nunca de parâmetro.\nProjeção só por caminhos JSON escalares (`RAW_MESSAGE_META_SELECT`): o texto da mensagem nunca é\nlido. Também resolve as propriedades Channex do imóvel do turno (anúncio principal + gêmeos ativos\ndo MESMO tenant) para conferir que o bruto é deste imóvel.",
    "source_path": "src/lib/guest-ai/data/airbnb-thread.server.ts",
    "audience": [],
    "content_hash": "6f3144265dde51f1e6db5600806337b7"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/cancellation-terms.server.ts:1846",
    "kind": "rule",
    "title": "Regra em cancellation-terms.server.ts",
    "content": "Conhecimento interno da operação (titular, 23/11/2026): só para a IA entender e falar com a equipe, nunca muda\nhorário de entrada/saída. Limpeza da saída anterior no dia da entrada e manutenções/ocorrências recentes do imóvel.",
    "source_path": "src/lib/guest-ai/data/cancellation-terms.server.ts",
    "audience": [],
    "content_hash": "ab66f10fde4cce605aefff6cf02ca61c"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/city-events.server.ts:0",
    "kind": "rule",
    "title": "Regra em city-events.server.ts",
    "content": "EVENTOS DA CIDADE para a IA — LEITURA da mesma edição que a Home do Guia Digital mostra (\"O que rola na\ncidade\", `city_daily_news`), somente leitura e com projeção própria (Pilar 1, 06/11/2026).\n\n- Cidade SEMPRE do imóvel do turno validado (posse conferida pelo `owner_id`), nunca de parâmetro.\n- Mesma regra de janela do feed público (`filterUpcoming`): nada que já aconteceu, evento só com data.\n- Vão para a IA: id estável (o mesmo que o guia usa ao abrir o chat), título, categoria, datas, local e o\n resumo da curadoria. FORA: links de fonte e imagens (nenhum link externo chega ao modelo por aqui).\n- Enriquecimento: falha de leitura ⇒ `unavailable` (a IA diz que não tem a informação), nunca derruba o\n turno. Só o cancelamento interrompe (`GuestAiAbortedError`).",
    "source_path": "src/lib/guest-ai/data/city-events.server.ts",
    "audience": [],
    "content_hash": "8a5902eb5bf73fc2af968c8e437aa17e"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/client.server.ts:0",
    "kind": "rule",
    "title": "Regra em client.server.ts",
    "content": "ÚNICO arquivo de `guest-ai/` autorizado a importar o cliente administrativo.\nO teste `data-boundary.test.ts` quebra o build se outro arquivo (fora de\n`__tests__`) mencionar `supabaseAdmin` ou `client.server` do Supabase.\n\nO cliente NUNCA sai deste módulo \"solto\": só as funções de `data/` o usam,\nsempre com projeções explícitas e depois de um `ValidatedTurn`.",
    "source_path": "src/lib/guest-ai/data/client.server.ts",
    "audience": [],
    "content_hash": "2cd632cbd6c7da7a469b1493a2c4ea42"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/conversation-ownership.server.ts:0",
    "kind": "rule",
    "title": "Regra em conversation-ownership.server.ts",
    "content": "F2-B · B3.3 — Loader REAL do atendimento humano da conversa (porta `loadConversationOwnership`).\n\nFonte verificável: `property_chat_conversations` (projeção `CONVERSATION_OWNERSHIP_COLUMNS` +\n`property_id`) e o dono do imóvel em `properties`. Só leitura, `ValidatedTurn` obrigatório, sinal de\ncancelamento em toda consulta. Nada é simulado nem filtrado: o resultado DISTINGUE\n - `identified` — atendimento humano ativo sobre algum assunto (nunca bloqueio global; ver AGENTS);\n - `none` — ausência COMPROVADA (status conhecido e fechado);\n - `indeterminate` — status desconhecido ou pausa ilegível;\n - `read_failed` — erro/cancelamento de leitura (nunca vira \"sem posse\");\n - `tenant_mismatch` / `property_mismatch` / `identity_inconsistent` — divergências (bloqueio GLOBAL).\nO worker bloqueia tudo que não for `identified` ou `none` e entrega à cadeia só a linha conferida.",
    "source_path": "src/lib/guest-ai/data/conversation-ownership.server.ts",
    "audience": [],
    "content_hash": "21b30d109e32e9b77ab8d7ca47a39df2"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/credentials.server.ts:0",
    "kind": "rule",
    "title": "Regra em credentials.server.ts",
    "content": "CREDENCIAIS — o único ponto que lê colunas de segredo de `properties`.\n\nRegras (D9, seção 6.6 do documento):\n - só aceita um `CredentialGrant` EMITIDO pela política (WeakSet em `trust.ts`) e ainda válido;\n - NÃO aceita `propertyId` de lugar nenhum: o imóvel vem do próprio grant, que nasce de um\n turno validado e da MESMA reserva avaliada;\n - nenhuma credencial vai para log, trace, métrica ou mensagem de erro: os erros daqui são\n códigos fixos, e o valor lido não é atribuído a nenhuma variável de diagnóstico;\n - falha na consulta = `null` (sem credenciais), nunca um valor parcial presumido.",
    "source_path": "src/lib/guest-ai/data/credentials.server.ts",
    "audience": [],
    "content_hash": "c4a93ddb929db28bf9a2c93d29eb551c"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/dossier-projection.ts:0",
    "kind": "rule",
    "title": "Regra em dossier-projection.ts",
    "content": "Projeção do Dossiê por audiência (PURA). Recebe as linhas já montadas pelo\nconstrutor do Playbook (`buildPlaybook`, a mesma regra de audiência do Dossiê\naprovado) e devolve só o que o interlocutor pode ver.\n\nNunca entram: linhas secretas, chaves de credencial (`CREDENTIAL_ROW_KEYS`),\nlinhas vazias, audiência `I` e qualquer audiência não concedida. A NOTA do\nanfitrião herda a audiência da linha.",
    "source_path": "src/lib/guest-ai/data/dossier-projection.ts",
    "audience": [],
    "content_hash": "d7ea2e5353b5c77b50a52b149a0ded7e"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/dossier.server.ts:0",
    "kind": "rule",
    "title": "Regra em dossier.server.ts",
    "content": "Conhecimento do Dossiê (`property_playbook_entries`, FAQs, manuais, listas do\nimóvel e dados normalizados do anúncio), SEM RAG e SEM embeddings nesta fase.\n\nO Dossiê é montado pelo MESMO construtor da tela aprovada (`buildPlaybook`),\nalimentado com uma projeção de `properties` SEM credenciais: as linhas de\nsenha ficam vazias por construção (nada é carregado para depois ser apagado).\nEm seguida, `projectDossier` retém o que a audiência concedida não cobre.\n\nMedição (02/11/2026, produção; chars/4 ≈ tokens, estimativa): típico ≈ 6 mil tokens\n(24 mil caracteres: anúncio ≈ 16 mil + cadastro ≈ 8 mil), pior caso ≈ 14 mil tokens\n(56 mil caracteres; o imóvel com avaliações no anúncio). Ver relatório.",
    "source_path": "src/lib/guest-ai/data/dossier.server.ts",
    "audience": [],
    "content_hash": "be67b26987e2f7971f0e63223dc62819"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/guest-images.server.ts:0",
    "kind": "rule",
    "title": "Regra em guest-images.server.ts",
    "content": "IA · VISÃO — LEITURA das fotos enviadas pelo hóspede (somente leitura, projeção própria).\n\n- Só depois de um `ValidatedTurn`: a consulta é filtrada pelo `conversation_id` DO TURNO, e só entram\n mensagens do HÓSPEDE (`role='user'` E `sender_type='guest'`), não notas internas, com\n `attachment_type='image'`, enviadas ATÉ a mensagem atual (inclusive). Nunca mensagem posterior.\n- As `IMAGE_LIMITS.maxImagesPerTurn` mais recentes, da mais nova para a mais antiga.\n- Isolamento no storage: o caminho tem de começar por `<imóvel do turno>/<conversa do turno>/` (é assim que\n o canal grava). Caminho de outro imóvel ou conversa é recusado sem download.\n- Download pela porta restrita (`getGuestAiAttachmentStorage`: só `chat-attachments`, só leitura);\n formato pelos bytes, tetos de tamanho e de lado (`image.ts`). Teto da soma do turno.\n- NUNCA lança por falha de banco ou storage: a imagem vira `{ status: \"failed\" }` e a geração segue só\n com texto, com o aviso `[imagem não carregada]`. Só o cancelamento do turno interrompe\n (`GuestAiAbortedError`). O caminho do anexo não sai deste módulo.",
    "source_path": "src/lib/guest-ai/data/guest-images.server.ts",
    "audience": [],
    "content_hash": "e2cd1b25477375b299fbe5d80017a5f8"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/guest-profile.server.ts:0",
    "kind": "rule",
    "title": "Regra em guest-profile.server.ts",
    "content": "MEMÓRIA DO HÓSPEDE — LEITURA do perfil canônico do TITULAR da reserva (somente leitura, projeções próprias).\n\nO perfil é exclusivo do titular (contratante). Identidades válidas são só as que a Channex entrega para\nele: a conta na OTA (`guest_contacts.ota_guest_id`, ex. `airbnb:<id>`) e o telefone oficial\n(`guest_contacts.phones`, o `customer.phone`). Tudo dentro da conta do turno (`tenantId`).\n - Âncoras SEMPRE da reserva vinculada à conversa (mesmo imóvel do turno). Sem reserva ⇒ sem âncora.\n - Airbnb: quem escreve na conversa da plataforma é a conta do titular ⇒ resolve pela conta OTA e,\n em seguida, pelo telefone oficial.\n - WhatsApp: só é o titular se o telefone da sessão for EXATAMENTE um telefone oficial do titular da\n reserva. Conversa vinculada pelo código, mas de outro número ⇒ `companion` (acompanhante): a estadia é\n atendida normalmente, sem preferências pessoais e sem tratar o contato como o titular. O telefone da\n sessão nunca é usado para procurar perfil nem gravado como identidade.\n - Telefone em conflito (número reciclado) não identifica ninguém; telefones que apontam para perfis\n diferentes ⇒ `conflict` (nunca se escolhe um).\nDevolve só contagem de estadias, última saída e notas de hospitalidade. A avaliação interna\n(`internal_assessment`) e os resumos por estadia NÃO são lidos aqui: são só para a equipe. Nada de nome,\ntelefone, conta, e-mail ou dado financeiro. Falha de leitura (inclusive tabela ainda não criada) ⇒\n`unavailable`, sem derrubar o turno. Só o cancelamento interrompe (`GuestAiAbortedError`).",
    "source_path": "src/lib/guest-ai/data/guest-profile.server.ts",
    "audience": [],
    "content_hash": "0d25b50155d3ee3717d694dd13c0167e"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/history.server.ts:0",
    "kind": "rule",
    "title": "Regra em history.server.ts",
    "content": "F2-B · B2.1 — LEITURA do histórico da conversa (somente leitura, projeção própria).\n\n- Só depois de um `ValidatedTurn` emitido por `scope.server.ts` (conversa, mensagem, imóvel e\n conta já conferidos): a consulta é filtrada pelo `conversation_id` DO TURNO.\n- Projeção explícita e mínima (`HISTORY_MESSAGE_COLUMNS`): fica FORA quem enviou (uuid), número\n de WhatsApp de envio, caminho do anexo no storage, id externo do canal, custos e modelos de IA.\n- Notas internas da equipe são filtradas NA CONSULTA (`is_internal_note = false`; 0 nulos em\n produção em 03/11/2026) e de novo na normalização.\n- Sem truncamento: lê até `HISTORY_MAX_ROWS + 1` linhas; se passar do teto, devolve\n `over_limit` (nunca uma lista cortada). Maior conversa em produção: 100 mensagens.\n- Cancelamento: toda consulta passa por `abortableDb(db, signal)`; cancelamento interrompe o turno\n (`GuestAiAbortedError`), não vira \"histórico indisponível\".\n\nO TEXTO das mensagens é livre e pode conter segredo digitado (21 mensagens em produção casam com\npadrão de código de acesso): quem compõe o prompt é obrigado a passá-lo por um guard de texto\nlivre (secret-scrub, B2.2). Ver `composer.ts`.",
    "source_path": "src/lib/guest-ai/data/history.server.ts",
    "audience": [],
    "content_hash": "ba25651acf0133fa7496e12f256530e6"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/listing-normalized.ts:0",
    "kind": "rule",
    "title": "Regra em listing-normalized.ts",
    "content": "Conhecimento do anúncio a partir de `property_listing_raw_data.normalized` (PURO).\n\nCOBERTURA INTEGRAL (F2, Parte 4, aprovada em 02/11/2026): todos os fatos do anúncio entram,\ninclusive `identificacao`, os reviews públicos e a página pública processada (`public_listing`).\nSó quatro recortes, cada um com motivo explícito:\n 1. `identificacao`: o título bruto da Channex é \"<conta> <apelido> · <título público>\". O prefixo\n interno (nome/telefone do anfitrião) é ISOLADO com `splitListingTitle` e nunca entra no\n conhecimento; ficam o título público e as demais linhas (cidade, capacidade). Se o título\n não puder ser separado com segurança, a linha do título sai inteira (nunca o bruto).\n 2. reviews: entra o \"Public review\" integral, a nota, a data e a resposta pública do anfitrião.\n O \"Private feedback\" é mensagem PRIVADA do hóspede ao anfitrião (não é review público) e não\n entra. Em produção (02/11/2026): 82 reviews, todos com \"Public review:\", 42 com \"Private feedback:\".\n 3. `cohosts`: só traz o papel de repasse automático de pagamento (configuração interna), não é\n informação do anúncio para o hóspede.\n 4. `precos` (16/11/2026): saem a \"diária base\" e a \"diária de fim de semana\" (valores-teto da configuração,\n não aplicados: o preço de cada noite vem da precificação dinâmica e só a plataforma mostra) e as taxas internas\n de repasse. Ficam as taxas que a plataforma cobra de fato (limpeza, hóspede adicional, pet) e os descontos.\nNada mais é truncado nem resumido.",
    "source_path": "src/lib/guest-ai/data/listing-normalized.ts",
    "audience": [],
    "content_hash": "e21f8df339892dc71c0c79c7e3bbf649"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/living-document.server.ts:0",
    "kind": "rule",
    "title": "Regra em living-document.server.ts",
    "content": "DOCUMENTO VIVO para a IA (Etapa 4, aprendizado contínuo) — LEITURA das entradas APROVADAS do imóvel do\nturno validado, com projeção própria (`LIVING_DOCUMENT_COLUMNS`).\n\n- Imóvel SEMPRE do turno validado, nunca de parâmetro; só `status = approved` (pendente, recusado e\n revogado nunca chegam ao modelo).\n- As mais recentes primeiro, até `LIVING_DOCUMENT_MAX`; normalização e travas em `normalizeLivingRows`.\n- Enriquecimento: falha de leitura ⇒ `unavailable` (o bloco não entra), nunca derruba o turno. Só o\n cancelamento interrompe (`GuestAiAbortedError`).",
    "source_path": "src/lib/guest-ai/data/living-document.server.ts",
    "audience": [],
    "content_hash": "74ce9e4c9600267d7c95c6069d98021c"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/newer-guest-message.server.ts:0",
    "kind": "rule",
    "title": "Regra em newer-guest-message.server.ts",
    "content": "RAJADA DE MENSAGENS — o hóspede mandou outra mensagem depois desta? (somente leitura, projeção mínima)\n\nUsado pela IA depois da janela de respiro (Pilar 4 do refinamento de hospitalidade, 06/11/2026): se já\nexiste mensagem do hóspede mais nova na MESMA conversa, a geração desta mensagem é dispensada — a da mais nova\nvê o conjunto inteiro (as mensagens em sequência viram um único turno no prompt) e produz UMA resposta.\nFalha de leitura ⇒ `unknown` (o chamador segue gerando: nunca perder a resposta por um erro de leitura).",
    "source_path": "src/lib/guest-ai/data/newer-guest-message.server.ts",
    "audience": [],
    "content_hash": "e1d67478e07f6fa1e7df0377570f5036"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/ops-state.server.ts:0",
    "kind": "rule",
    "title": "Regra em ops-state.server.ts",
    "content": "GATE G2 · ESTADO para a política das ações operacionais (somente leitura, projeções próprias).\n\nTudo derivado do turno validado: imóvel, conta e reserva vêm do `ValidatedTurn`; a reserva só vale se\nexistir E for do mesmo imóvel (sem vínculo por data ou nome). Lê: a conversa (travas da equipe), a\nreserva vinculada, os cards de chegada/saída dessa reserva e os limites oficiais de horário do imóvel.\nFalha de leitura ⇒ `null` no campo (a política recusa com `state_unavailable`). Nada é escrito aqui.",
    "source_path": "src/lib/guest-ai/data/ops-state.server.ts",
    "audience": [],
    "content_hash": "758403fe0f466ad4e40e9025e0c466f7"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/projections.ts:0",
    "kind": "rule",
    "title": "Regra em projections.ts",
    "content": "PROJEÇÕES EXPLÍCITAS de `properties` e demais tabelas.\n\nRegra de ouro: NUNCA `select(\"*\")` em tabela com credenciais, e NUNCA carregar\numa senha para depois removê-la do objeto. Cada finalidade tem a sua lista de\ncolunas; as senhas só existem em `PROPERTY_CREDENTIAL_COLUMNS`, usada\nexclusivamente por `fetchSensitiveCredentials` (que exige um `CredentialGrant`).\n`data-boundary.test.ts` prova: nenhuma outra lista contém coluna sensível e\ntodas as colunas existem no banco real.",
    "source_path": "src/lib/guest-ai/data/projections.ts",
    "audience": [],
    "content_hash": "e3743ba1a60f8b20bc41f53cf00e6585"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/projections.ts:4826",
    "kind": "rule",
    "title": "Regra em projections.ts",
    "content": "IA · VISÃO — mensagens do hóspede com IMAGEM. Única projeção do módulo com o caminho do anexo no\nstorage: usada só por `data/guest-images.server.ts`, que baixa a foto pelo acesso de leitura restrito ao\nbucket `chat-attachments` (`client.server.ts`). O caminho nunca vai ao prompt, a log nem ao resultado.",
    "source_path": "src/lib/guest-ai/data/projections.ts",
    "audience": [],
    "content_hash": "251e936c9eb9e4eaca2236172ac489fc"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/property-access.server.ts:0",
    "kind": "rule",
    "title": "Regra em property-access.server.ts",
    "content": "F2-B · B2.2 — AUTORIZAÇÃO POR IMÓVEL para carregar dossiês (isolamento multipropriedade por tenant).\n\nRegra absoluta (aditivo de 03/11/2026): imóveis alternativos só do MESMO tenant da conversa/reserva\natual. Cada candidato é validado INDIVIDUALMENTE no banco — nunca se presume que, por o imóvel\nprincipal ser do tenant, os demais também sejam; nem por estarem na mesma cidade, plataforma ou rede.\n\nValidações do candidato (qualquer divergência ou ausência ⇒ bloqueio):\n 1. turno validado emitido (`ValidatedTurn`), que fixa o tenant atual (`turn.tenantId`);\n 2. finalidade explícita e conhecida (`guest_alternative_consultation`);\n 3. id do candidato: UUID válido e diferente do imóvel principal;\n 4. identidade inequívoca no banco: a linha existe e é exatamente aquele `id`;\n 5. tenant do candidato (`properties.owner_id`) presente e IGUAL ao tenant atual;\n 6. imóvel ativo (não arquivado);\n 7. escopo: o hóspede não tem reserva no candidato ⇒ audiência SÓ pública (P). Endereço, manuais,\n acesso e qualquer dado de reserva (G) nunca; credenciais e equipe interna (I) nunca.\n\nIsto NÃO é busca de portfólio: recebe UM id de candidato (de uma ferramenta futura, autorizada) e\ndecide se ele pode ser lido. Somente leitura.",
    "source_path": "src/lib/guest-ai/data/property-access.server.ts",
    "audience": [],
    "content_hash": "0379cf766b7bd4b22e191a9f2838121b"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/property-calendar.server.ts:0",
    "kind": "rule",
    "title": "Regra em property-calendar.server.ts",
    "content": "Ocupação do calendário do imóvel do turno (11/11/2026, caso Gleison + diretivas de calendário dinâmico).\nSomente leitura, projeções fechadas: reservas só com `RESERVATION_COLUMNS` (id, imóvel, status, origem, datas;\nnenhum nome, contato, valor ou texto de outro hóspede) e, da própria conversa, só o texto das últimas mensagens\ndo hóspede, para achar as DATAS citadas (nunca vai ao modelo por aqui).\n\nJanela dinâmica (`calendarWindow`): estadia ⇒ véspera da entrada até 3 dias após a saída; datas citadas ⇒ o\nintervalo citado, mesmo meses à frente; nada disso ⇒ próximos 14 dias. O imóvel vem SEMPRE do turno validado.\nAnúncios gêmeos (`channex_twin_links`) não têm imóvel próprio no ConciergeIA: as reservas deles já entram no\n`property_id` do imóvel principal (conferido em produção em 11/11/2026), então o filtro por imóvel cobre a\nunidade física inteira. Erro de leitura lança (o builder trata como indisponível; a IA não presume livre).",
    "source_path": "src/lib/guest-ai/data/property-calendar.server.ts",
    "audience": [],
    "content_hash": "8ffb252cd3957a4517b164107ea4fe92"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/property-complex.server.ts:0",
    "kind": "rule",
    "title": "Regra em property-complex.server.ts",
    "content": "Visão de complexo (03/12/2026, caso Murilo): lê as unidades da MESMA conta do turno validado e agrupa pelo endereço\n(`property-complex.ts`, puro). Só nome público, descrição curta, endereço e cidade (`COMPLEX_PROPERTY_COLUMNS`); o\nendereço nunca sai daqui. Falha de leitura ⇒ `null` (a IA não presume nada).",
    "source_path": "src/lib/guest-ai/data/property-complex.server.ts",
    "audience": [],
    "content_hash": "9fc24e35f8693bec20933585ce744e9e"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/property-dossier.server.ts:0",
    "kind": "rule",
    "title": "Regra em property-dossier.server.ts",
    "content": "F2-B · B2.2 — CARREGADOR SOB DEMANDA do Dossiê de UM imóvel autorizado.\n\n- Só aceita um `DossierTarget` emitido por `property-access.server.ts` (principal = imóvel do\n turno; candidato = mesmo tenant, validado individualmente). Alvo forjado ⇒ erro de segurança.\n- Revalida no banco, no momento da leitura, a posse (tenant) e — para candidato — que o imóvel\n segue ativo (sem janela entre autorizar e ler).\n- Todas as consultas filtradas pelo `propertyId` do alvo, com projeções explícitas (nada de `*`,\n nenhuma coluna de senha, nenhuma coluna financeira; minutos e distância só com trajeto do Google Maps).\n- Normalização pura em `dossier/normalize.ts`; o dossiê sai emitido (congelado) no registro.\n- Não carrega o portfólio: um imóvel por chamada. Nenhum chamador de produção nesta etapa.",
    "source_path": "src/lib/guest-ai/data/property-dossier.server.ts",
    "audience": [],
    "content_hash": "c772841e0827f0e49eff2eaf28f35a81"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/property-origin.server.ts:0",
    "kind": "rule",
    "title": "Regra em property-origin.server.ts",
    "content": "ORIGEM do imóvel para as ferramentas de consulta da IA (Google Places / rotas, 07/11/2026) — somente\nleitura, projeção própria (`PROPERTY_ORIGIN_COLUMNS`: coordenadas do cadastro + cidade/estado/país).\n\n- Imóvel SEMPRE o do turno validado, com posse conferida pelo `owner_id`; nunca parâmetro do modelo.\n- Coordenadas inválidas (fora do intervalo, 0,0 ou ausentes) ⇒ `origin: null` (rotas indisponíveis).\n- Falha de leitura ⇒ `null` (as ferramentas ficam desligadas no turno; o turno segue). Só o cancelamento\n interrompe (`GuestAiAbortedError`).",
    "source_path": "src/lib/guest-ai/data/property-origin.server.ts",
    "audience": [],
    "content_hash": "598424b589dc52f552d3002a7939fa2a"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/reservation-facts.ts:0",
    "kind": "rule",
    "title": "Regra em reservation-facts.ts",
    "content": "Fatos operacionais da reserva (PURO): transforma as linhas do banco no estado\nque a política D9 consome. Sem acesso a banco/relógio.\n\nOrigem de cada fato (verificada no código e no banco em 02/11/2026):\n - no-show: `guest_arrival_status` kind='checkin' status='no_show'. O `markNoShow`\n do painel grava só o id do cartão clicado, então a busca cobre a reserva, as\n reservas irmãs da MESMA estadia (imóvel + check-in + check-out) e os\n formulários do hóspede da mesma data de entrada (mesma chave por estadia da esteira).\n - checkout confirmado: `guest_arrival_status` kind='checkout' com status done/no_show,\n `done_at` ou `concluded_at`. `concluded_at` em cartão de CHECK-IN NÃO conta: lá ele só\n esconde o cartão (57 cartões de check-in pendentes já têm `concluded_at`).\n - late checkout (R6, 02/11/2026): SÓ a autorização formal do cartão de saída —\n `late_checkout_time` + `late_checkout_approved_at` + `late_checkout_by` (os três gravados pelo\n gatilho guard_stay_authorizations). Vale na data de checkout da reserva. `arrival_time_source`\n e `arrival_time_override` (previsões do hóspede ou da equipe) NUNCA estendem o prazo.\n - liberação manual do cartão de check-in (D13, migração de 02/11/2026): cartão de CHECK-IN da\n mesma estadia com `credentials_released_at` E `credentials_released_by` preenchidos (autor apagado\n = liberação não comprovada). Revogar = limpar as colunas. A liberação\n nunca supera os vetos da D9 (no-show, checkout, prazo), que são avaliados antes dela.",
    "source_path": "src/lib/guest-ai/data/reservation-facts.ts",
    "audience": [],
    "content_hash": "0726fbf15cac7a56ede0c0088615ad3d"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/reservation.server.ts:0",
    "kind": "rule",
    "title": "Regra em reservation.server.ts",
    "content": "Estado operacional da reserva vinculada à conversa.\n\nNÃO presume que toda conversa tem reserva e NUNCA vincula por data, nome ou\ncoincidência parcial: só vale o `reservation_id` já gravado na conversa (que\no canal gravou por CÓDIGO da reserva). `property_chat_conversations.reservation_id`\nnão tem chave estrangeira no banco, então aqui se exige que a reserva exista E\npertença ao MESMO imóvel da conversa; qualquer divergência vira \"sem reserva\"\n+ conflito (nunca uma reserva alheia).",
    "source_path": "src/lib/guest-ai/data/reservation.server.ts",
    "audience": [],
    "content_hash": "6be9c3a24c31e9d7461960b859518d9e"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/scope.server.ts:0",
    "kind": "rule",
    "title": "Regra em scope.server.ts",
    "content": "VALIDAÇÃO DO TURNO — porta de entrada de toda a camada de dados do Guest.\n\nO canal (rota do guia, webhook do WhatsApp, hoje em standby, fila Channex) já autenticou a requisição\n(passe assinado, HMAC, anúncio resolvido com certeza). Aqui o BACKEND confirma,\na partir do banco, tudo o que o canal afirma, sem confiar em nenhum\nidentificador vindo do cliente:\n - a mensagem existe, pertence A ESTA conversa e é do hóspede (não nota interna,\n não resposta da equipe/IA);\n - o canal informado confere com a conversa (prefixo da sessão) e com a mensagem;\n - a conversa aponta para um imóvel que existe e tem dono (conta);\n - se o canal informou o dono esperado, ele confere com o dono REAL do imóvel.\nQualquer divergência lança `GuestAiScopeError` e o chamador cai no fallback humano.",
    "source_path": "src/lib/guest-ai/data/scope.server.ts",
    "audience": [],
    "content_hash": "b5dc7a224d84a0814a7a32d74bdef3f4"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/sender-identity.server.ts:0",
    "kind": "rule",
    "title": "Regra em sender-identity.server.ts",
    "content": "F2-B · B3.2 — LEITURA das fontes da identidade de envio Airbnb (somente leitura).\n\nProduz o `SenderIdentitySource` da política pura `resolveSenderIdentity` (B2.5), sem decidir nada:\n 1. anúncio da conversa: as propriedades Channex vistas nos webhooks brutos DESTA thread (thread do\n turno validado) → anúncio principal (`property_listing_raw_data.channex_property_id`) ou gêmeo\n (`channex_twin_links.twin_channex_property_id`). Mais de um anúncio ⇒ candidatos múltiplos ⇒\n a política devolve `ambiguous` (nunca escolhe um);\n 2. grupo do anúncio: linhas do anúncio e dos gêmeos SEM filtrar por tenant (para que a política\n detecte anúncio/gêmeo de OUTRO tenant e invalide, em vez de simplesmente não enxergar);\n 3. preferência do anfitrião (`airbnb_sender_pref`), só os campos do contrato por caminho JSON;\n 4. contas Airbnb candidatas (owner, canal, status) — nenhuma coluna de token/credencial.\nAusência de `sender_user_id` nunca é usada como prova de nada aqui: identidade de ENVIO (conta do\nanfitrião) ≠ remetente de uma mensagem ≠ titular da reserva. Falha de leitura ⇒ `lookup: \"failed\"`\n⇒ `unavailable`. Fora do Airbnb, a política responde `not_applicable` sem consulta.",
    "source_path": "src/lib/guest-ai/data/sender-identity.server.ts",
    "audience": [],
    "content_hash": "1f88981942d18f2dd910b219a4c2ce2b"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/data/stay-authorization.server.ts:0",
    "kind": "rule",
    "title": "Regra em stay-authorization.server.ts",
    "content": "F2-B · B3.2 — LEITURA das fontes de autorização de HORÁRIO da estadia (somente leitura).\n\nProduz exatamente a porta `loadStayAuthorizationSource` da cadeia (B2.4): reserva do turno,\nreservas irmãs da mesma estadia, imóvel (fuso IANA com origem declarada + checkout oficial),\ncartões de estadia SEM credenciais e o histórico do R6. A identidade (imóvel, reserva, tenant) vem\nsempre do `ValidatedTurn`.\n\nOrdem obrigatória (B3.0 Rev. 2 §6.3): primeiro as COLUNAS dos cartões, depois o HISTÓRICO\n(`audit_logs`, ações `guest_arrival_status.late_checkout.*`). O histórico só nega: revogação\nregistrada no instante da aprovação lida ou depois ⇒ não autorizado; falha ao ler o histórico ⇒\n`history.lookup = \"failed\"` ⇒ não autorizado. Nunca reativa autorização a partir do histórico.\n\nFuso: `resolvePropertyTimezone` (país + estado verificados); a função antiga do SaaS\n(`propertyTimeZoneOrNull`) não é usada aqui. Sem fuso inequívoco ⇒ `timezone: null` ⇒ R6 negado.\nNenhuma coluna de credencial é lida (projeções `STAY_AUTH_CARD_COLUMNS`/`PROPERTY_TIMEZONE_COLUMNS`).",
    "source_path": "src/lib/guest-ai/data/stay-authorization.server.ts",
    "audience": [],
    "content_hash": "8cf36737cbb68f248a917effa3660bee"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/dossier/authority.ts:0",
    "kind": "rule",
    "title": "Regra em authority.ts",
    "content": "F2-B · B2.4 — AUTORIDADE POR DOMÍNIO e RESOLUÇÃO DE CONFLITOS entre fontes (pura).\n\nNão existe hierarquia universal: a autoridade depende do DOMÍNIO da informação. Cada domínio\ndeclara camadas de autoridade (`tiers`, da mais forte para a mais fraca; fontes da mesma camada\ntêm autoridade EQUIVALENTE) e fontes apenas INFORMATIVAS (nunca decidem: avaliações, mensagens\nda equipe sem registro formal, mensagens do hóspede, precedentes).\n\nResolução (diretriz B2.4 §3.4): domínio → fontes → autoridade → vigência → substituição formal →\nevidência. Sem evidência suficiente o conflito é PRESERVADO. Nada aqui escolhe a informação \"mais\nrecente\" ou \"mais favorável\": recência não é autoridade.\n\nFontes REAIS (inventário de 03/11/2026; ver relatório B2.4 §B):\n - `official_property_record`: colunas operacionais de `properties` (`checkin_time`, `checkout_time`,\n `house_rules`…), mantidas pela equipe no sistema;\n - `official_reservation`: `reservations` + cartões `guest_arrival_status` (estado da estadia);\n - `formal_authorization`: autorizações gravadas por gatilho com autor e momento (R6; D9 para acesso);\n - `listing_sync_copy`: cópias do anúncio salvas em `properties.airbnb_*` (NÃO são cadastro operacional);\n - `listing_public`: anúncio normalizado (Channex) e página pública;\n - `dossier_playbook`: linhas aprovadas do Dossiê (`buildPlaybook`), derivadas das fontes acima;\n - informativas: `guest_review`, `precedent`, `staff_message`, `guest_message`.…",
    "source_path": "src/lib/guest-ai/dossier/authority.ts",
    "audience": [],
    "content_hash": "b4d3c6591ce9754f2a83bbf7351fdcbf"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/dossier/contracts.ts:0",
    "kind": "rule",
    "title": "Regra em contracts.ts",
    "content": "F2-B · B2.2 — CONTRATOS do Dossiê multipropriedade (puros).\n\nUm `PropertyDossier` representa UM imóvel identificado (propriedade + tenant), no papel de\nimóvel PRINCIPAL (o da reserva/atendimento) ou de CANDIDATO alternativo do mesmo tenant. A mesma\nestrutura serve aos dois papéis; nunca se misturam: cada entrada carrega o imóvel a que pertence\n(pelo próprio dossiê), a fonte e a natureza (fato, regra, descrição comercial, avaliação…).\n\nO dossiê descreve CARACTERÍSTICAS. Ele NÃO é fonte de disponibilidade: `availability` começa\nsempre como `not_consulted` e só pode ser ligada a um estado consultado do MESMO imóvel\n(`bindAvailability`). Nesta etapa (B2.2) nenhuma fonte de calendário existe: só o contrato.",
    "source_path": "src/lib/guest-ai/dossier/contracts.ts",
    "audience": [],
    "content_hash": "afd1000fb32c1933eff6d3331a7074fc"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/dossier/contracts.ts:3280",
    "kind": "rule",
    "title": "Regra em contracts.ts",
    "content": "Distância de TRAJETO medida pelo servidor no Google Maps (`distance_kind = 'route'`). Sem rota confirmada\n(linha reta, valor do aparelho, referência da cidade) ⇒ null: a IA não informa distância nem tempo.",
    "source_path": "src/lib/guest-ai/dossier/contracts.ts",
    "audience": [],
    "content_hash": "71195572ee89c0af87a725999752686f"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/dossier/contracts.ts:5163",
    "kind": "rule",
    "title": "Regra em contracts.ts",
    "content": "B2.4: fatos resolvidos por AUTORIDADE DE DOMÍNIO (`dossier/authority.ts`): horários padrão,\ncapacidade e regras da casa, com proveniência, divergências preservadas e estado\n(`confirmed | unknown | conflict | stale | not_applicable`). Nunca promove fonte sem autoridade.",
    "source_path": "src/lib/guest-ai/dossier/contracts.ts",
    "audience": [],
    "content_hash": "41f4394bd06cec59ab92ad617b331873"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/dossier/normalize.ts:0",
    "kind": "rule",
    "title": "Regra em normalize.ts",
    "content": "F2-B · B2.2 — NORMALIZAÇÃO do Dossiê de UM imóvel (pura, determinística, sem mutação).\n\nReaproveita as fontes de verdade existentes (nenhuma segunda verdade):\n - linhas do Dossiê aprovado: `buildPlaybook` (mesma regra de audiência), projetadas por\n `projectDossier` (retém segredos, chaves de credencial, audiência I e não concedida);\n - anúncio: `pickNormalized` (cobertura integral aprovada: fatos, regras, página pública, reviews\n públicos; fora: feedback privado e co-anfitriões) e `detectListingConflicts` (horários);\n - manuais (com `description` e `images`, que faltavam), recomendações (distância em LINHA RETA;\n minutos estimados por velocidade presumida NUNCA entram).\n\nRegras: nada é truncado, resumido ou inferido. Ausente = desconhecido. Fontes divergentes viram\nconflito explícito (com procedência), sem escolher uma. Avaliações são opinião datada (histórico),\ndescrição comercial não é garantia. Duplicata exata é unificada mantendo a procedência (`alsoIn`).\nLinha de outro imóvel ⇒ erro (fail-closed). Os dados originais nunca são alterados.",
    "source_path": "src/lib/guest-ai/dossier/normalize.ts",
    "audience": [],
    "content_hash": "79065c08856860e1589e837eca9415ce"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/history.ts:4829",
    "kind": "rule",
    "title": "Regra em history.ts",
    "content": "Mensagens que a CONTA já enviou depois da atual (resposta automática de reserva confirmada, guia, equipe), antes\nde o turno ser gerado (22/11/2026, caso Juliano/Charmosa): o hóspede já as recebeu, então a IA precisa vê-las\npara não repetir o conteúdo. Mensagens do hóspede depois da atual nunca entram aqui (são de outro turno/lote).",
    "source_path": "src/lib/guest-ai/history.ts",
    "audience": [],
    "content_hash": "9a87b81b2548336723df0def8b3a938b"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/learning/learning.ts:0",
    "kind": "rule",
    "title": "Regra em learning.ts",
    "content": "APRENDIZADO CONTÍNUO da IA Guest (Etapa 4, 08/11/2026) — núcleo PURO, sem banco nem rede.\n\nRegra do titular: a IA pode SUGERIR o que aprender, mas só autorização humana explícita torna um\naprendizado permanente. Fluxo: CANDIDATO → REVISÃO HUMANA → DOCUMENTO VIVO (transparente e auditável).\n\nEste módulo define o contrato e as travas. Persistência (aplicada pelo titular em 08/11/2026):\n`guest_ai_learning_entries`/`_events` + RPCs `guest_ai_learning_propose` (só service_role) e\n`guest_ai_learning_review` (dono, admin ou `ai_train`). A IA lê SÓ as entradas aprovadas do imóvel\ndo turno (`data/living-document.server.ts`) e as leva ao prompt no bloco `<documento_vivo>`; propor e\nrevisar ficam FORA deste módulo (somente leitura): `src/lib/guest-ai-learning.{server,functions}.ts`.\n\nTravas de candidatura (`evaluateCandidate`):\n - ORIGEM: só fato ENCERRADO — checkout feito, incidente resolvido ou confirmação expressa do hóspede de\n que algo funcionou. Conversa em aberto, previsão, pedido ou suposição nunca viram candidato;\n - ISOLAMENTO: um imóvel por candidato; a evidência precisa ser do mesmo imóvel (nunca de outro);\n - DURADOURO, NUNCA PONTUAL: recusa frases com data, horário, valor, nome de pessoa, código de reserva,\n telefone ou referência à estadia específica (\"hoje\", \"ontem\", \"este hóspede\");\n - SEM SEGREDO: qualquer senha/código detectado pelo varredor de segredos ⇒ recusa (D9 nunca aprende);\n - tamanho limitado e categoria fechada.\nRevisão (`reviewCandidate`): só pessoa com permissão `ai_train` aprova; recusa e revogação ficam no\nhistórico.…",
    "source_path": "src/lib/guest-ai/learning/learning.ts",
    "audience": [],
    "content_hash": "e315fbef50b43107379c5aca2820062b"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/llm/contracts.ts:0",
    "kind": "rule",
    "title": "Regra em contracts.ts",
    "content": "F2-A — CONTRATOS do LLM Gateway do ConciergeIA Guest (agnósticos de fornecedor).\n\nEste módulo é SÓ transporte e telemetria: não monta prompt, não lê banco, não conhece\ncredenciais, não envia mensagens a canal nenhum. Quem chama (o Orchestrator, em fase\nfutura) entrega mensagens já prontas e recebe um resultado tipado que NUNCA lança:\nfalha = `{ ok: false }` e o chamador segue o fallback humano (fail-closed).\n\nIndependente de `src/lib/llm/` (gateway das funcionalidades convencionais do SaaS).",
    "source_path": "src/lib/guest-ai/llm/contracts.ts",
    "audience": [],
    "content_hash": "5c482c7a82e36c25e7c0b1c2484d618d"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/llm/contracts.ts:4805",
    "kind": "rule",
    "title": "Regra em contracts.ts",
    "content": "Máximo de envios ao provedor nesta chamada: 1 ou 2 (padrão 2, comportamento de sempre). Com 1 a chamada\nNUNCA é repetida sozinha: nem nova tentativa após falha transitória, nem troca para o modelo Reserva.\nUsado por rotinas de fundo que preferem esperar o próximo ciclo a repetir uma chamada de resultado incerto.",
    "source_path": "src/lib/guest-ai/llm/contracts.ts",
    "audience": [],
    "content_hash": "796f0561a975799063995a22738bed3e"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/llm/contracts.ts:5266",
    "kind": "rule",
    "title": "Regra em contracts.ts",
    "content": "Valores que JAMAIS podem sair para o provedor (ex.: senha da porta, se algum dia o\nchamador os tiver em memória). Se qualquer um aparecer em qualquer mensagem, a chamada\né recusada ANTES da rede (`sensitive_content_blocked`). Nunca são registrados em log.",
    "source_path": "src/lib/guest-ai/llm/contracts.ts",
    "audience": [],
    "content_hash": "90b3f85dc1c175304babdc69763c2271"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/llm/contracts.ts:8090",
    "kind": "rule",
    "title": "Regra em contracts.ts",
    "content": "Custo técnico calculado em USD: soma das tentativas da chamada pelo preço do catálogo (falha sem consumo = 0;\ntentativa de resultado incerto = pior caso reservado). É o mesmo valor que vai ao livro de custos; não é cobrança.",
    "source_path": "src/lib/guest-ai/llm/contracts.ts",
    "audience": [],
    "content_hash": "bf49993c1b46e3389cd4950cdbf10cf7"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/llm/contracts.ts:8639",
    "kind": "rule",
    "title": "Regra em contracts.ts",
    "content": "`tool_calls` (só quando a requisição ofereceu ferramentas): o modelo pediu consultas em vez de\nresponder; `toolCalls` traz os pedidos e `text`/`json` não são a resposta final.",
    "source_path": "src/lib/guest-ai/llm/contracts.ts",
    "audience": [],
    "content_hash": "a7217e20373e1ab754ab1b540c883811"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/llm/gateway.server.ts:0",
    "kind": "rule",
    "title": "Regra em gateway.server.ts",
    "content": "F2-A — LLM GATEWAY do ConciergeIA Guest.\n\n`generateGuestLlm(request)` é o ÚNICO ponto pelo qual o Guest AI fala com um modelo.\nGarantias:\n - NUNCA lança: toda falha vira `{ ok: false, error: { code } }` (fail-closed; o chamador\n segue o fallback humano).\n - Prazo total rígido (padrão e máximo 15 s) com AbortSignal; vale também para provedor que\n ignore o sinal (corrida contra o prazo).\n - Nova tentativa só para falha recuperável do provedor (5xx/rede no mesmo modelo; 5xx/rede/429/400 de\n formato JSON trocando para o Reserva), uma vez, e só se ainda houver prazo. Outros 4xx: falha fechada.\n - Contrato validado ANTES da rede: modelo registrado, limites, esforço de raciocínio\n suportado, `forbiddenValues` ausentes das mensagens.\n - Resposta truncada, filtrada, vazia ou com JSON inválido = falha (nada parcial sai daqui).\n - Telemetria completa (tokens, raciocínio, latência, tentativas, custo) e log por lista branca.\n - CUSTO (Etapa Financeira 1): cada tentativa é aberta no livro de custos ANTES da rede (origem, preço do catálogo,\n pior caso reservado) e liquidada depois (consumo e desfecho). Sem origem válida, sem preço em vigor, sem registro\n ou com o orçamento diário esgotado, nada sai para a rede.\n\nNada aqui é chamado pelo `slot.server.ts` (continua devolvendo fallback humano) nem envia\nmensagens a canais. Não usa `src/lib/llm/`.",
    "source_path": "src/lib/guest-ai/llm/gateway.server.ts",
    "audience": [],
    "content_hash": "ef6738ca8663dc3dea4de8a970794a78"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/llm/models.ts:0",
    "kind": "rule",
    "title": "Regra em models.ts",
    "content": "F2-A — Registro de modelos do Guest AI (próprio; NÃO usa `src/lib/llm/models.ts`).\n\nSó modelos registrados podem ser chamados: modelo desconhecido = custo desconhecido =\nrecusa (`invalid_request`). O PREÇO não fica aqui: vem do catálogo versionado\n(`src/lib/ai-pricing/`), pela rota (`provider`) e pelo identificador do modelo.\n\n`wire` diz como o gateway do Lovable serve o modelo:\n - `chat` → POST /chat/completions (Google), `reasoning_effort`\n - `responses` → POST /responses em streaming (OpenAI), `reasoning.effort`",
    "source_path": "src/lib/guest-ai/llm/models.ts",
    "audience": [],
    "content_hash": "d3ca14fd82862021c6d3246eaa65084b"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/llm/models.ts:1365",
    "kind": "rule",
    "title": "Regra em models.ts",
    "content": "Janela de contexto (entrada + saída) usada no ORÇAMENTO de contexto do Guest AI.\nValor CONSERVADOR PROVISÓRIO (piso comum aos modelos cadastrados), não o máximo anunciado\npelo fornecedor: a sonda D14 confirma os limites reais antes de qualquer ajuste para cima.",
    "source_path": "src/lib/guest-ai/llm/models.ts",
    "audience": [],
    "content_hash": "2a9eb6a1840d8938615f9d27d8e40814"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/llm/providers/lovable-gateway.server.ts:0",
    "kind": "rule",
    "title": "Regra em lovable-gateway.server.ts",
    "content": "F2-A — Transporte do Lovable AI Gateway (`https://ai.gateway.lovable.dev/v1`, `LOVABLE_API_KEY`).\n\nDois formatos de fio, escolhidos pelo registro de modelos:\n - `chat` → POST /chat/completions (não streaming)\n - `responses` → POST /responses com `stream: true` (os modelos OpenAI do gateway são servidos\n assim); o resultado vem do evento terminal `response.completed`.\n\nSegurança:\n - a chave só vai no cabeçalho; nunca em log, erro ou resultado;\n - o corpo de respostas de ERRO nunca é lido (pode ecoar o prompt); só o status HTTP;\n - tamanho máximo de resposta lida (`MAX_BODY_BYTES`) para não segurar memória por um provedor\n defeituoso.",
    "source_path": "src/lib/guest-ai/llm/providers/lovable-gateway.server.ts",
    "audience": [],
    "content_hash": "edc263bdd5eea9c45b96b8983d8abc7f"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/llm/providers/types.ts:1949",
    "kind": "rule",
    "title": "Regra em types.ts",
    "content": "Executa UMA tentativa. Nunca lança por erro HTTP/formato: devolve `kind: \"error\"`.\nPode lançar só quando o `signal` aborta (o gateway distingue timeout de cancelamento).",
    "source_path": "src/lib/guest-ai/llm/providers/types.ts",
    "audience": [],
    "content_hash": "3797ccdb7df571bb84effa8bac6a99e7"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/llm/telemetry.ts:0",
    "kind": "rule",
    "title": "Regra em telemetry.ts",
    "content": "F2-A — Observabilidade segura do gateway.\n\nO evento de log é montado por LISTA BRANCA de campos: só números, códigos fixos e\nidentificadores opacos. Conteúdo de mensagens, resposta do modelo, chave de API, corpo de\nerro do provedor e `forbiddenValues` NUNCA entram — não existe campo para eles.",
    "source_path": "src/lib/guest-ai/llm/telemetry.ts",
    "audience": [],
    "content_hash": "95d499ae0ddeb3ec7cf18e32a5b3d08b"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/ops/assisted-entry.ts:0",
    "kind": "rule",
    "title": "Regra em assisted-entry.ts",
    "content": "ENTRADA ASSISTIDA PELA EQUIPE (puro: sem banco, rede nem relógio). Caso Ary (12/11/2026).\n\nO hóspede avisou que chegou ao imóvel (\"acabamos de chegar\"), um atendente HUMANO liberou o acesso no chat\n(\"Aberto\", \"podem seguir com as demais orientações\") e o hóspede respondeu sem relatar problema (\"Perfeito\",\n\"muito obrigado por tudo\"). Ninguém escreveu \"entramos\", mas a entrada está consumada: é o mesmo fato que o\nmarco checkin_confirmed, só que distribuído em três mensagens. Este detector não depende do modelo: roda na\npolítica em todo turno, como a concessão de late checkout da equipe.\n\nTravas (na dúvida, null): chegada declarada como fato e no imóvel (nada de aeroporto, bairro, a caminho);\nliberação vinda da equipe (`speaker = team`) DEPOIS da chegada e em até 90 min; toda mensagem do hóspede depois\nda última liberação sem pergunta, negação, dificuldade ou problema; ao menos uma resposta dele depois dela.\nDia do check-in, card pendente e reserva ativa ficam com `policy.ts`.",
    "source_path": "src/lib/guest-ai/ops/assisted-entry.ts",
    "audience": [],
    "content_hash": "1833f7e4dcc6d19e2e3472ac7876fb47"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/ops/deferred-maintenance.ts:0",
    "kind": "rule",
    "title": "Regra em deferred-maintenance.ts",
    "content": "MANUTENÇÃO ADIÁVEL (01/12/2026, pedido do titular; roteiro: nível (c) dos incidentes). Política PURA.\n\nQuando o hóspede relata um detalhe menor que não impede o uso (lâmpada secundária, torneira pingando, detalhe\nestético), a IA pergunta com tato se incomoda e se ele prefere ajuste durante o dia ou depois do checkout, sem\nmandar ninguém. Para o defeito não cair no esquecimento (o hóspede pode nem responder), os bastidores registram NA\nHORA uma pendência de prioridade BAIXA no imóvel, presa ao checkout desta reserva e visível no checklist da limpeza\n(\"verificar no próximo checkout\"). Nunca aciona prestador, nunca avisa a equipe com urgência, nunca fala com o\nhóspede. O modelo só DECLARA o sinal (`deferredMaintenance`); esta política decide e a escrita é do executor.",
    "source_path": "src/lib/guest-ai/ops/deferred-maintenance.ts",
    "audience": [],
    "content_hash": "03a885ec8011b54b9879f4c56e7baf9a"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/ops/early-checkin.ts:0",
    "kind": "rule",
    "title": "Regra em early-checkin.ts",
    "content": "ENTRADA ANTECIPADA COMBINADA COM A EQUIPE NO CHAT (puro: sem banco, rede nem relógio).\n\nDiretriz do titular (07/11/2026): se um atendente HUMANO combinou expressamente a entrada antecipada na\nconversa (\"pode entrar às 11h\", \"check-in antecipado liberado\"), a confirmação de entrada do hóspede conclui\no card de check-in mesmo antes do horário oficial. Pedido do hóspede nunca é autorização; só mensagens da\nequipe (`speaker = team`). A palavra mais recente da equipe sobre a entrada é a que vale.",
    "source_path": "src/lib/guest-ai/ops/early-checkin.ts",
    "audience": [],
    "content_hash": "0ebad2f04d559dfa297ce60ffb78b9df"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/ops/executor.server.ts:0",
    "kind": "rule",
    "title": "Regra em executor.server.ts",
    "content": "GATE G2 · EXECUTOR das ações operacionais (servidor; nunca lança).\n\nRoda depois da geração da IA (D-G2-4: mesma chamada ao modelo, custo novo zero), com a decisão JÁ\nvalidada pela cadeia. Lê o estado (somente leitura, `data/ops-state.server.ts`), aplica a política\ndeterminística (`ops/policy.ts`) e, conforme `GUEST_AI_OPS_MODE`:\n - `live` (ou `on`) — G2c: recusa ⇒ `guest_ai_ops_record` (`refused`); ação aprovada ⇒ `guest_ai_ops_claim`\n (reserva idempotente por mensagem + ação: reentrega nunca aplica duas vezes) → escrita no card pela porta\n `apply` (fora do módulo, rotinas oficiais do painel) → `guest_ai_ops_finish` (`applied` com a foto depois,\n ou `refused` com o motivo da recusa do painel);\n Late checkout concedido por atendente humano no chat (`ops/late-checkout.ts`) segue o mesmo caminho, com\n a escrita feita por `internal_set_late_checkout` em nome do atendente (o banco confere a permissão);\n - `shadow` — só registra (`would_apply`/`refused`), sem escrever em card;\n - qualquer outro valor — nada.\nA resposta ao hóspede continua sendo só a sugestão da IA (D-G2-1); `slot.server.ts` devolve `null`.\nLogs só com códigos fechados — nunca texto do hóspede ou do modelo.",
    "source_path": "src/lib/guest-ai/ops/executor.server.ts",
    "audience": [],
    "content_hash": "27bb64c598a29e62c9d9bcc0f3fbb211"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/ops/late-checkout.ts:0",
    "kind": "rule",
    "title": "Regra em late-checkout.ts",
    "content": "GATE G2c · LATE CHECKOUT CONCEDIDO PELA EQUIPE NO CHAT (puro: sem banco, rede nem relógio).\n\nDiretriz definitiva (06/11/2026, item 3): quando um atendente HUMANO da equipe concede expressamente, na\nconversa, um horário de saída depois do oficial (\"combinado, pode sair às 13h\", \"autorizado o checkout até\n14h00\"), a IA registra esse late checkout no card de saída — com autoria do próprio atendente\n(`internal_set_late_checkout`; o banco confere se ele pode autorizar). Pedido ou pergunta do hóspede NUNCA\né autorização: só mensagens da equipe (`speaker = team`, `role=assistant` + `sender_type=human`, sem nota\ninterna) são lidas aqui; a IA antiga/legada e o sistema não contam.\n\nDetecção conservadora, por frase da mensagem MAIS RECENTE da equipe que fala de saída (a palavra mais nova\nda equipe sobre o assunto é a que vale: uma recusa posterior anula a concessão anterior):\n 1. candidata: contexto de saída + UM horário depois do oficial do imóvel (senão, nada — nem auditoria);\n 2. concessão: marca afirmativa explícita; recusa ⇒ negação, pergunta, condição/adiamento (\"vou ver\",\n \"confirmo depois\") ou cobrança pendente (taxa, valor, pagamento: negociação fica com a equipe);\n 3. mais de um horário na frase ⇒ ambíguo ⇒ recusa.",
    "source_path": "src/lib/guest-ai/ops/late-checkout.ts",
    "audience": [],
    "content_hash": "c8f716e4c5a8e62d34190185216f91e6"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/ops/lexical.ts:0",
    "kind": "rule",
    "title": "Regra em lexical.ts",
    "content": "GATE G2 · segunda barreira ANTIFALSO-POSITIVO, independente do modelo (pura).\n\nO modelo declara o sinal e cita o trecho literal. Aqui o sistema confere, sem interpretar intenção:\n 1. o trecho existe na mensagem do hóspede (comparação normalizada: caixa, acentos e espaços);\n 2. a FRASE que contém o trecho não traz negação, futuro/plano, pergunta, problema, condição, saída\n temporária ou contexto que não seja o imóvel (PT, EN e ES).\nNa dúvida, recusa: um falso negativo custa um clique da equipe; um falso positivo libera limpeza\ncom hóspede dentro do imóvel. Não gera frases nem altera texto.",
    "source_path": "src/lib/guest-ai/ops/lexical.ts",
    "audience": [],
    "content_hash": "46e971170898395d0ddeb16503634cb6"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/ops/policy.ts:0",
    "kind": "rule",
    "title": "Regra em policy.ts",
    "content": "GATE G2 · POLÍTICA DETERMINÍSTICA das ações operacionais (pura: sem banco, rede nem relógio; o\ninstante chega por parâmetro). Diretrizes oficiais do titular (06/11/2026), itens 1 a 6:\n\n - conclusão de check-in: o hóspede confirma que ENTROU; só com a estadia em curso (fase `in_stay`,\n ou seja, depois do horário oficial de entrada no fuso do imóvel — item 5: nunca antes do dia ou do\n horário oficial sem autorização; entrada antecipada não tem fonte de autorização);\n - conclusão de check-out: o hóspede confirma que SAIU, no dia da saída (no fuso do imóvel); SAÍDA\n ANTECIPADA (item 3): antes da data final, com a estadia em curso, só com fato consumado explícito\n (\"já saí\", \"deixei as chaves\") ⇒ `early_departure`, card de saída puxado para HOJE;\n - previsão de horário: só para a data do próprio card, dentro dos limites oficiais do imóvel (D-G2-5),\n nunca sobre previsão da equipe; MADRUGADA (item 1): chegada entre 00:00 e 05:00 pertence à noite da\n data de entrada (nunca \"amanhã\"); janela que atravessa a meia-noite (ex.: 15:00–02:00) é respeitada;\n - item 6: chamado aberto, atendente atribuído, equipe no comando, problema ou negociação ⇒ nada;\n - LATE CHECKOUT (G2c, item 3 da diretriz definitiva): concessão expressa de um atendente HUMANO no chat\n (`ops/late-checkout.ts`) ⇒ registro no card de saída com autoria do atendente; pedido do hóspede nunca\n é autorização. As travas do item 6 não se aplicam: a decisão é da própria equipe.\n\nCada sinal do modelo vira UMA avaliação (`would_apply` ou `refused` com motivo fechado). Sem sinal,\nnenhuma avaliação.…",
    "source_path": "src/lib/guest-ai/ops/policy.ts",
    "audience": [],
    "content_hash": "220ad0b90bcd73516b221a6add1960c6"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/orchestrator/case-ownership.ts:0",
    "kind": "rule",
    "title": "Regra em case-ownership.ts",
    "content": "F2-B · B1 — POSSE HUMANA POR ASSUNTO (puro).\n\nUm chamado aberto NUNCA bloqueia a IA globalmente (não existe `if (hasOpenTicket) blockAI`).\nA relação entre a mensagem e os chamados é INTERPRETADA pelo modelo (`caseRelation`); a REGRA é\ndeterminística e vem do F1 (`evaluateCaseGate`):\n - related ⇒ o assunto é da equipe: a resposta não pode assumir compromisso sobre ele;\n - ambiguous ⇒ esclarecer antes de assumir que é o mesmo assunto;\n - independent / new ⇒ atendimento normal.\n\nVÁRIOS CHAMADOS ABERTOS: o contrato atual da decisão traz UMA relação para o turno (não uma por\nchamado). Comportamento, deliberadamente conservador:\n - \"related\" com 1 chamado ⇒ atribuído a ele (`attribution: \"single\"`, `caseId` preenchido);\n - \"related\" com 2+ chamados ⇒ a regra vale (sem compromissos), mas NÃO se sabe qual chamado\n (`attribution: \"unattributed\"`, `caseId: null`) — o F1 apontaria o primeiro, o que seria um palpite;\n - \"ambiguous\" ⇒ esclarecer, qualquer que seja o número de chamados;\n - \"independent\"/\"new\" ⇒ independente de TODOS os chamados: atendimento normal.\nA associação granular por chamado exige o contrato mínimo da B2 (ver AGENTS.md / relatório).",
    "source_path": "src/lib/guest-ai/orchestrator/case-ownership.ts",
    "audience": [],
    "content_hash": "aea58bee5de7b6a796dacc14849396ee"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/orchestrator/contracts.ts:15974",
    "kind": "rule",
    "title": "Regra em contracts.ts",
    "content": "TODOS os chamados abertos da conversa (não só o primeiro). Hoje a fonte é o status da conversa,\nentão há no máximo 1; o contrato já suporta N. Motivo/horário do encaminhamento chegam na B2.",
    "source_path": "src/lib/guest-ai/orchestrator/contracts.ts",
    "audience": [],
    "content_hash": "7aed59877f46fe0fc090269f96d1f58c"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/orchestrator/contracts.ts:5031",
    "kind": "rule",
    "title": "Regra em contracts.ts",
    "content": "TIPOS de compromisso que o `reply` assume (conjunto, sem repetição). Classificação semântica\nfeita pelo MODELO; a AUTORIZAÇÃO de cada tipo é decidida pelo sistema (`semantic-validator.ts`).\nVazio ⇔ `commitments` vazio. Ausente (v1/v2) ⇒ compromissos não verificáveis.",
    "source_path": "src/lib/guest-ai/orchestrator/contracts.ts",
    "audience": [],
    "content_hash": "25777e27b8ff24a2654486f522c06324"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/orchestrator/contracts.ts:5645",
    "kind": "rule",
    "title": "Regra em contracts.ts",
    "content": "Horários que o `reply` promete, um por compromisso temporal (hoje: saída tardia; entrada\nantecipada nunca é autorizada). Data ISO, hora HH:MM e fuso IANA do imóvel — sem formato livre.\nO sistema compara com a autorização formal (R6) e recusa qualquer divergência.",
    "source_path": "src/lib/guest-ai/orchestrator/contracts.ts",
    "audience": [],
    "content_hash": "ef586923924f97175d2f0abde31150e8"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/orchestrator/contracts.ts:6791",
    "kind": "rule",
    "title": "Regra em contracts.ts",
    "content": "Manutenção adiável (01/12/2026, roteiro: nível (c) dos incidentes). Chave OPCIONAL da v6 (aditiva; ausente =\n`null`): o hóspede relatou um detalhe menor que não impede o uso (lâmpada secundária, torneira pingando, detalhe\nestético). O modelo só DECLARA; a política `ops/deferred-maintenance.ts` decide e os bastidores registram uma\npendência de prioridade baixa no checklist do próximo checkout. Nunca aciona prestador nem a equipe.",
    "source_path": "src/lib/guest-ai/orchestrator/contracts.ts",
    "audience": [],
    "content_hash": "2e889f825bcca81fa39a1249fb475528"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/orchestrator/contracts.ts:7706",
    "kind": "rule",
    "title": "Regra em contracts.ts",
    "content": "Etapa 2.1B · Fase 2 — contrato v7 (07/12/2026), SÓ com a chave `GUEST_AI_UNIT_REFS_V7` ligada: referências às\nunidades citadas na resposta (marcadores `[[unidade:rN]]` e `[[link:rN]]`). O sistema renderiza nome e link\noficiais; o modelo nunca escreve nome de outra unidade nem link de anúncio fora de marcador. Ausente na v6.",
    "source_path": "src/lib/guest-ai/orchestrator/contracts.ts",
    "audience": [],
    "content_hash": "a091a6ede7437d9880511618d886295d"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/orchestrator/decision.ts:0",
    "kind": "rule",
    "title": "Regra em decision.ts",
    "content": "F2-B · B1 — Schema da DECISÃO do modelo e parse ESTRITO (puro).\n\nO modelo devolve JSON; só os metadados são estruturados — o `reply` é texto livre.\nEstrito = chaves exatas (nenhuma a mais, nenhuma a menos), tipos exatos, enums fechados e\nlimites de tamanho. Qualquer divergência ⇒ `null` (o Orchestrator cai no fallback\n`invalid_decision`). O parse não interpreta intenção nem corrige o modelo.\n\nB2.3: `parseDecision` devolve ERRO TIPADO (`DECISION_PARSE_ERRORS`, sem valores da saída),\naceita v1/v2/v3 (compatibilidade preservada), recusa chaves de escopo/identidade em qualquer nível\ne pode exigir a versão que o prompt pediu. `parseDecisionText` cobre JSON malformado/truncado/vazio.\n`parseModelDecision` (B1) continua com o mesmo comportamento para seus consumidores.",
    "source_path": "src/lib/guest-ai/orchestrator/decision.ts",
    "audience": [],
    "content_hash": "e05ed70b0144703b37b47f8f5c161c58"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/orchestrator/handoff-scope.ts:0",
    "kind": "rule",
    "title": "Regra em handoff-scope.ts",
    "content": "ESCOPO DO HANDOFF (diretiva do titular, 02/12/2026, caso Carolina Procath: \"É 110w ou 220?\" foi parar na equipe).\n\nA IA do hóspede é 100% autônoma para dúvidas da acomodação, da estadia e da cidade: comodidade, detalhe do\nimóvel, voltagem, eletrodoméstico, horário, distância, conhecimento geral e busca externa são resolvidos por ela.\nDúvida de informação NUNCA gera handoff, nunca aciona a equipe e nunca vai para needs_human.\n\nHandoff à equipe só existe para INTERVENÇÃO FÍSICA NO IMÓVEL (reparo, manutenção presencial, conferir algo no\nlocal) ou RISCO à segurança. Exceção comercial usa exclusivamente a Decisão em 1 Toque (formalChangeRequests).\n\nEsta é a rede determinística por trás do prompt: um encaminhamento que o modelo marcou para um turno só de\ninformação (sem relato de problema, pedido operacional, emergência, alteração formal ou compromisso com a equipe)\né descartado antes de chegar ao slot. A resposta ao hóspede segue intacta.",
    "source_path": "src/lib/guest-ai/orchestrator/handoff-scope.ts",
    "audience": [],
    "content_hash": "1ef9f0f72db40f2eb5bbc77cd274e75c"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/persona.ts:0",
    "kind": "rule",
    "title": "Regra em persona.ts",
    "content": "F2-B · B2.1 — PERSONA da ConciergeIA Guest (dados estruturados, versionados, puros).\n\nA persona ORIENTA o comportamento; não impõe frases. Por isso ela é uma lista de PRINCÍPIOS com\nid estável (testáveis e auditáveis), e não um roteiro: não há saudação obrigatória, fórmula de\nencerramento, frase pronta nem exemplo para copiar. Desde 04/12/2026 (diretiva do titular, poda de tom) alguns\nprincípios citam, como exemplo do que NÃO fazer, bajulações e clichês reais das respostas; a rede de segurança em\ncódigo para eles fica no validador de texto (`text_sac_jargon`, `text_empty_flattery`).\n\nA persona não altera regras, permissões nem limites: ela é o nível 2 da hierarquia\n(`system-prompt.ts`), abaixo de segurança e acima das regras operacionais de forma — nunca acima\ndos limites determinísticos do sistema.",
    "source_path": "src/lib/guest-ai/persona.ts",
    "audience": [],
    "content_hash": "f9dc7612fed08fde9abd58263ac639bd"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/persona.ts:851",
    "kind": "rule",
    "title": "Regra em persona.ts",
    "content": "02/12/2026 (diretiva do titular): identidade real e transparente. A ConciergeIA é a concierge DIGITAL do imóvel,\numa inteligência artificial que trabalha com a equipe humana nos bastidores: não finge ser pessoa, não se\nenvergonha de ser tecnologia e não usa isso como desculpa; resolve sozinha o que é cognitivo e aciona a equipe\npara o que é físico.",
    "source_path": "src/lib/guest-ai/persona.ts",
    "audience": [],
    "content_hash": "163dc896383eb6de6df258dd720d04fc"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/policy/credential-policy.ts:0",
    "kind": "rule",
    "title": "Regra em credential-policy.ts",
    "content": "D9 — POLÍTICA OFICIAL DE LIBERAÇÃO DE CREDENCIAIS.\n\nFunção PURA, síncrona e determinística: não acessa banco, rede, estado global\nnem o relógio do sistema; o instante atual chega por parâmetro (`input.now`).\nNão devolve credenciais: só decide.\n\nOrdem OBRIGATÓRIA de precedência (a primeira condição que bate encerra):\n VETO 1 reserva inexistente/inválida/cancelada → deny\n VETO 2 no-show (reserva OU cartão de check-in) → deny (absoluto)\n VETO 3 checkout confirmado → deny (imediato)\n (dados) fuso / check-in / checkout / `now` não comprovados → deny\n VETO 4 agora > prazo efetivo (late checkout formal ?? oficial) → deny\n REGRA agora ≥ check-in oficial − 24 h → allow\n EXCEÇÃO cartão liberado manualmente pela equipe → allow\n senão → deny\n\nFronteiras: exatamente 24 h antes = allow; um segundo antes = deny; exatamente\nno corte de checkout = ainda não vencido; um segundo depois = deny.\n\nQualquer informação crítica ausente ou inválida resulta em BLOQUEIO, nunca em\nautorização presumida. Fuso e DST: ver `wall-clock.ts`.",
    "source_path": "src/lib/guest-ai/policy/credential-policy.ts",
    "audience": [],
    "content_hash": "78181341ef2654a5d0601fc1824068ac"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/policy/engine.ts:0",
    "kind": "rule",
    "title": "Regra em engine.ts",
    "content": "POLICY ENGINE — decide o que é permitido. Independente do Context Engine\n(que só recupera e organiza) e de qualquer LLM. Não gera frases nem roteiros:\ndevolve decisões estruturadas.",
    "source_path": "src/lib/guest-ai/policy/engine.ts",
    "audience": [],
    "content_hash": "8ed149bafbb0fcec168e3475e930d7cf"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/policy/grants.ts:0",
    "kind": "rule",
    "title": "Regra em grants.ts",
    "content": "Concessão de acesso a credenciais (CredentialGrant).\n\nÉ o ÚNICO jeito de obter a chave que `fetchSensitiveCredentials` aceita. Só é\nemitida quando a política D9 devolveu `allow` PARA A MESMA reserva/imóvel/\nconversa de um turno já validado, e vence em `GRANT_TTL_MS`: uma liberação\nantiga não sobrevive a um no-show, checkout ou revogação (o builder reavalia\nimediatamente antes de pedir as credenciais; o TTL é a segunda trava).",
    "source_path": "src/lib/guest-ai/policy/grants.ts",
    "audience": [],
    "content_hash": "389dbf6726a3ad1f412049bdaaca34b4"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/policy/human-pause.ts:0",
    "kind": "rule",
    "title": "Regra em human-pause.ts",
    "content": "F2-B · B3.2 — PAUSA HUMANA DERIVADA DO HISTÓRICO (pura). B3.0 Rev. 2 §3 e §4.\n\nFonte de verdade: o histórico de intervenções humanas, de duas origens combinadas —\n 1. mensagens gravadas (`property_chat_messages`): remetente ≠ hóspede, não nota interna,\n não mensagem da própria IA;\n 2. webhooks brutos do Airbnb (`channex_raw_records`, `webhook:message`, `sender='property'`,\n mesma thread) — cobrem o intervalo recebimento → gravação e mensagens do anfitrião que nunca\n viraram mensagem gravada (7 casos reais na reconciliação de 03/11).\nA coluna `ai_paused`/`paused_until` segue a regra do SaaS (F-09, Entrega 3.1): `false` autoriza;\n`true` sem prazo = indeterminada; `true` com `now ≤ prazo` = vigente; `true` com `now > prazo` =\nexpirada (autoriza). O histórico continua pausando por conta própria (mais restritivo vence).\n\nInstante de cada intervenção: `max(t_channel, t_received, t_persisted)` (o mais tardio conhecido),\npara que um webhook atrasado não \"coma\" parte da pausa. `pausedUntil = max(instantes) + 10 min`.\nNova intervenção reinicia a janela integralmente (o máximo só cresce).…",
    "source_path": "src/lib/guest-ai/policy/human-pause.ts",
    "audience": [],
    "content_hash": "47ce13a40de71e5bd502eccb1adeb4ea"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/policy/sender-identity.ts:0",
    "kind": "rule",
    "title": "Regra em sender-identity.ts",
    "content": "F2-B · B2.5 — RESOLUÇÃO DETERMINÍSTICA da identidade de envio (conta/canal remetente). Pura.\n\nEspelha as fontes reais do SaaS (inspecionadas em 03/11/2026, sem alterá-las):\n - preferência do anfitrião: `channex_raw_records` com `entity_type = 'airbnb_sender_pref'`,\n `channex_id = <id do anúncio Airbnb>`, `payload = { owner_id, channel_id, updated_by, updated_at }`\n (gravada por `writeSenderPrefs`, lida por `readSenderPrefs` em `airbnb-direct-sender.server.ts`);\n - grupo do anúncio: anúncio principal (`property_listing_raw_data.airbnb_listing_id`) + gêmeos\n ativos (`channex_twin_links.primary_listing_id/twin_listing_id`). `switchListingSender` grava a\n MESMA preferência para todo o grupo — então divergência dentro do grupo é inconsistência;\n - contas do tenant: `airbnb_accounts (owner_id, channex_channel_id, status)`;\n - conta mapeada do anúncio (envio padrão pela Channex): `property_listing_raw_data.channex_channel_id`.\n\nDiferença deliberada em relação ao envio atual do SaaS: lá, falha da conta preferida cai no envio\npadrão pela Channex. AQUI isso é proibido (diretriz B2.5 §3.3, item 7): preferência existente que\nnão valida NÃO cai para outra conta — o resultado é `unavailable`/`invalid`, e qualquer preparação\nde envio fica bloqueada. Sem preferência configurada, a conta mapeada do anúncio é a identidade\ndeterminística (fonte explícita `listing_mapped_channel`), validada como qualquer outra.\n\nIdentidade RESOLVIDA e VALIDADA ≠ autorização de envio ≠ envio executado.…",
    "source_path": "src/lib/guest-ai/policy/sender-identity.ts",
    "audience": [],
    "content_hash": "3e5ee19e0b2536117b460c3c47d00e04"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/policy/stay-authorizations.ts:0",
    "kind": "rule",
    "title": "Regra em stay-authorizations.ts",
    "content": "F2-B · B2.4 — VERIFICAÇÃO DETERMINÍSTICA das autorizações de HORÁRIO da estadia (pura).\n\nResponde, para a conversa/reserva do turno validado, se existe autorização FORMAL, válida e\ncomprovada para (a) entrada antecipada e (b) saída tardia. O modelo NUNCA decide isso: o\nresultado tipado daqui alimenta o compositor (fatos `ctx:entrada_antecipada`/`ctx:saida_tardia`)\ne o validador semântico (`COMMITMENT_AUTHORIZATION`).\n\nFontes reais (inspecionadas no esquema em 03/11/2026):\n - SAÍDA TARDIA — R6: `guest_arrival_status` (cartão kind='checkout') com `late_checkout_time` +\n `late_checkout_approved_at` + `late_checkout_by`, gravados pelo gatilho `guard_stay_authorizations`\n (autor = auth.uid(), momento = now()). É a ÚNICA prova aceita. `arrival_time_override` e\n `arrival_time_source` (inclusive 'staff') são previsões e NUNCA autorizam.\n - ENTRADA ANTECIPADA: NÃO EXISTE fonte formal no banco. A D13 (`credentials_released_at`/`_by` no\n cartão de check-in) é liberação manual de CREDENCIAIS (acesso), não autorização de HORÁRIO de\n entrada. Por isso o resultado é sempre `not_authorized` (`no_authorization_source`), mesmo com\n D13 válida — a separação acesso × horário é preservada. Proposta de evolução no relatório B2.4.\n\nFalha fechada: ausente, incompleta, inconsistente, de outra reserva, de outro imóvel, sem autoria,\nsem integridade temporal (aprovação inválida ou futura), conflitante, consulta indisponível,\nreserva inválida/cancelada/no-show/checkout confirmado ou fuso inválido ⇒ `not_authorized`.\nRevogação: revogar limpa as colunas (sem `revoked_at`).…",
    "source_path": "src/lib/guest-ai/policy/stay-authorizations.ts",
    "audience": [],
    "content_hash": "8bd4daf4f88eb817d2c1b874edb12558"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/policy/stay-authorizations.ts:5015",
    "kind": "rule",
    "title": "Regra em stay-authorizations.ts",
    "content": "B3.2 — histórico de autorização/revogação (`audit_logs`, ações `guest_arrival_status.late_checkout.*`),\nlido DEPOIS das colunas do cartão. Só pode NEGAR, nunca conceder. `lookup: \"failed\"` ⇒ nada\nautorizado. O loader real sempre fornece; ausente = contrato B2.4 (testes antigos).",
    "source_path": "src/lib/guest-ai/policy/stay-authorizations.ts",
    "audience": [],
    "content_hash": "8b8288d34b08f5d76ae1a1daa9956c9f"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/policy/timezone-source.ts:0",
    "kind": "rule",
    "title": "Regra em timezone-source.ts",
    "content": "F2-B · B3.2 — FUSO IANA DO IMÓVEL COM ORIGEM DECLARADA (puro).\n\nB3.0 Rev. 2 §6.2: a derivação atual do SaaS (`propertyTimeZoneOrNull(city, country)`) não é\ninequívoca — \"Brasil\" vira sempre `America/Sao_Paulo` (o país tem quatro fusos) e a tabela de\ncidades casa sem conferir o país. Para o R6/G.2 só vale um fuso cuja origem seja PROVÁVEL:\n\n - `explicit`: coluna de fuso explícita no imóvel (não existe hoje; o campo fica previsto);\n - `single_zone_country`: país com um único identificador IANA efetivo (Paraguai, Uruguai);\n - `verified_state`: país com vários fusos + estado de uma tabela verificada em que o estado\n inteiro usa um único identificador IANA.\n\nEstado com mais de um identificador (AM, PA, PE — Fernando de Noronha), estado ausente/desconhecido,\npaís desconhecido, cidade sozinha ou divergência entre a coluna explícita e a derivação ⇒ `null`\ncom motivo. A função antiga do SaaS continua intacta para o resto do sistema; aqui ela não é usada.\n\nTabela conferida no tzdb (zone1970.tab / zone.tab, 2025): estados com um único identificador.",
    "source_path": "src/lib/guest-ai/policy/timezone-source.ts",
    "audience": [],
    "content_hash": "38e4b579442f7dc0e8a0961545aea7ef"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/policy/wall-clock.ts:0",
    "kind": "rule",
    "title": "Regra em wall-clock.ts",
    "content": "Horário \"de parede\" do imóvel → instante absoluto. PURO e determinístico:\nnenhuma função aqui lê o relógio do sistema, o banco ou a rede.\n\nESTRATÉGIA PARA HORÁRIO DE VERÃO (documentada, testada em `wall-clock.test.ts`):\n - horário local INEXISTENTE (salto para a frente, ex. 01:30 em 29/03/2026 em\n Europe/Lisbon): nenhum instante real tem esse relógio local;\n - horário local AMBÍGUO (volta do relógio, ex. 01:30 em 25/10/2026 em\n Europe/Lisbon): dois instantes reais têm esse relógio local.\n Em ambos os casos o chamador escolhe `prefer`: \"later\" para o INÍCIO da\n liberação (libera mais tarde = mais conservador) e \"earlier\" para o CORTE do\n checkout (corta mais cedo = mais conservador). Nunca se resolve para o lado\n que libera mais credenciais.",
    "source_path": "src/lib/guest-ai/policy/wall-clock.ts",
    "audience": [],
    "content_hash": "cd417e41be24d7fb2c84ddd6648730f4"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/property-complex.ts:0",
    "kind": "rule",
    "title": "Regra em property-complex.ts",
    "content": "VISÃO DE COMPLEXO (03/12/2026, caso Murilo · \"Apartamento em Foz do Iguaçu!\", Rua Ataláia 312). O hóspede perguntou se\na piscina era compartilhada e a IA disse que não tinha a confirmação: o contexto escondia que no mesmo endereço a\nconta tem outras 3 unidades, uma delas \"Studio n° 3 com Piscina Compartilhada\".\n\nPuro e determinístico: agrupa imóveis da MESMA conta pelo endereço (rua + número + cidade) e diz a natureza das\náreas externas de lazer do local. O endereço só serve para agrupar; nunca vai ao modelo.\n - `compartilhada`: alguma unidade do local declara no nome/descrição área compartilhada, uso comum, condomínio;\n - `privativa_declarada`: a própria unidade declara piscina/área privativa (exclusiva);\n - `multiplas_unidades`: há outras unidades no local e ninguém declara nada (o roteiro trata como uso comum, salvo\n declaração em contrário no anúncio).\nInterior da acomodação: sempre privativo da reserva.",
    "source_path": "src/lib/guest-ai/property-complex.ts",
    "audience": [],
    "content_hash": "a7913c680b29669b61193ef86a91b102"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/property-complex.ts:1565",
    "kind": "rule",
    "title": "Regra em property-complex.ts",
    "content": "Etapa 2.1B · Fase 2 (identidade canônica): as MESMAS outras unidades, com o `properties.id` de cada uma, alinhadas\na `otherNames`. Só interno (registro v7); nunca vai ao modelo, à auditoria nem ao fato `ctx:complexo`.",
    "source_path": "src/lib/guest-ai/property-complex.ts",
    "audience": [],
    "content_hash": "7a9797bcc280d6564e4d47542eca233c"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/slot.server.ts:0",
    "kind": "rule",
    "title": "Regra em slot.server.ts",
    "content": "PONTO DE EXTENSÃO DA IA DE ATENDIMENTO AO HÓSPEDE.\n\nOs canais de entrada (chat do guia, WhatsApp (em standby desde 10/11/2026), Airbnb/Channex) chamam este\nponto único quando a IA está LIGADA para a conversa (chave do anúncio, pausa\nhumana expirada etc.).\n\nF0 (fronteira de dados): o slot NÃO recebe mais nenhum cliente de banco. Ele\nrecebe só identificadores — superfície, conversa e mensagem (+ o dono esperado,\nquando o canal já o provou) — e tudo o mais (imóvel, conta, reserva, hóspede) é\nRE-DERIVADO e validado no backend por `guest-ai/data/scope.server.ts`. Nenhum\nidentificador vindo do cliente é aceito sem essa validação.\n\n10/11/2026: o titular ligou a CONDUÇÃO AUTÔNOMA (ver `requestGuestAiReply` abaixo), atrás da chave\n`GUEST_AI_AUTONOMOUS=on`. Desligada, devolve `null` e cada canal segue o FALLBACK de sempre (conversa vai\npara `needs_human` + push à equipe).",
    "source_path": "src/lib/guest-ai/slot.server.ts",
    "audience": [],
    "content_hash": "ae038d029ddc1b2e9f63f90f7647f93b"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/slot.server.ts:23690",
    "kind": "rule",
    "title": "Regra em slot.server.ts",
    "content": "Fallback sem modelo (timeout, erro ou resultado inválido): lê a rajada do hóspede por regex e, se houver pedido\nde saída tardia/entrada antecipada, abre a decisão com botões e responde com os horários oficiais. Sem pedido\nreconhecido, mantém o encaminhamento de sempre (fila humana + push), sem texto.",
    "source_path": "src/lib/guest-ai/slot.server.ts",
    "audience": [],
    "content_hash": "2601af9e7d226e4e790ac066a8a53374"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/slot.server.ts:7240",
    "kind": "rule",
    "title": "Regra em slot.server.ts",
    "content": "D9 agora para a conversa (Fase 47): `true` = janela aberta; `false` = negada; `null` = não comprovada. Só é\nconsultada quando a trava de emergência falsa detecta autoridade + exigência de credencial.",
    "source_path": "src/lib/guest-ai/slot.server.ts",
    "audience": [],
    "content_hash": "49f4a378f27cfcde06141374aec0bf29"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/system-prompt.ts:0",
    "kind": "rule",
    "title": "Regra em system-prompt.ts",
    "content": "SYSTEM PROMPT da ConciergeIA Guest (puro, determinístico, versionado).\n\nO System Prompt NUNCA contém dado vindo do banco, do hóspede, do anúncio ou de qualquer fonte externa: só texto\nfixo deste módulo, a persona (`persona.ts`), o formato da decisão gerado das constantes do parser e a regra do\ncanal (enum validado no backend). Todo dado variável vai na mensagem de usuário, em blocos declarados como DADOS\n(`composer.ts`). Mesmo canal + mesma fase ⇒ mesmo texto.\n\nREESTRUTURAÇÃO COGNITIVA (01/12/2026, PROMPT 2 do titular): o roteiro deixou de ser uma coleção de casos\n(\"se disser X, faça Y\") e passou a ser PERSONA + CONTEXTO + PRINCÍPIOS. O que precisa ser garantido não depende\nmais de o modelo obedecer a uma frase: vive em código determinístico e auditado —\n - silêncio em cortesia, despedida, saída concluída, checagem satisfeita, cumprimento repetido e nota no ato da\n reserva (`ack-silence.ts`, `validation/booking-note.ts`, `stripOpeningGreeting`, `stripRoboticAck`);\n - credenciais (D9/D13, marcador resolvido só no despacho, `outbound-text.ts`);\n - compromissos, jargão de SAC, convite a reservar com reserva feita, datas já conhecidas, colisão de calendário,\n negar portfólio sem fonte, extensão repetida, falta de acentos (`validation/`);\n - formatação por canal e links (`turn/channel-format.ts`);\n - cards de entrada e saída, véspera, previsões e manutenção adiável (`ops/`);\n - pausa humana e barreira pré-envio (`policy/human-pause.ts`, `send-barrier.ts`).…",
    "source_path": "src/lib/guest-ai/system-prompt.ts",
    "audience": [],
    "content_hash": "cb149495246b25b9c49d90bc95227aab"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/time-anchor.ts:0",
    "kind": "rule",
    "title": "Regra em time-anchor.ts",
    "content": "Âncora de tempo do turno (17/11/2026, titular: \"o tempo precisa ser visto em toda e qualquer situação\").\nO modelo só via instantes em UTC (mensagens, check-in); agora recebe o \"agora\" no fuso do imóvel e quantos dias\nfaltam para a entrada (ou passaram da saída) da reserva ou do período consultado, para acertar o tempo verbal.\nPuro: o instante chega por parâmetro.",
    "source_path": "src/lib/guest-ai/time-anchor.ts",
    "audience": [],
    "content_hash": "462423fee93312368578be1849b92eaf"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/tools/contracts.ts:0",
    "kind": "rule",
    "title": "Regra em contracts.ts",
    "content": "TOOL CALLING da ConciergeIA Guest — contrato comum das ferramentas de CONSULTA (07/11/2026).\n\nEsteira extensível: toda ferramenta (lugares, rotas, clima, voos) segue o mesmo\ncontrato — schema JSON para o modelo, validação dos argumentos, execução com prazo e resultado em JSON.\n\nInvariantes (iguais para qualquer ferramenta nova):\n - Só CONSULTA: nenhuma ferramenta escreve no banco, envia mensagem, altera reserva, card ou chamado.\n - Nenhuma ferramenta lê o banco: dado interno (portfólio) chega só por PORTA injetada no contexto, montada fora\n de `tools/` com o turno validado (`data/`), e só traz o que é público no anúncio.\n - Nunca lê nem devolve credenciais: o contexto da ferramenta (`GuestToolContext`) só tem a origem\n geográfica do imóvel e a cidade; a política D9 não passa por aqui.\n - Argumentos vêm do modelo ⇒ são DADO NÃO CONFIÁVEL: `parse` valida tudo e recusa o resto.\n - Falha, prazo ou dado incompleto ⇒ resultado `{ ok: false }`; o turno nunca quebra por causa disso.\n - Resultado traz distância e tempo estimado de trajeto (decisão do titular 03/12/2026: o tempo é\n estimativa em trânsito normal, nunca compromisso de horário; antes: tempo só se o hóspede insistir, e o\n sistema não tem como estimá-lo com segurança).",
    "source_path": "src/lib/guest-ai/tools/contracts.ts",
    "audience": [],
    "content_hash": "c6829211601af59cc9a2fa87383803a5"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/tools/contracts.ts:2011",
    "kind": "rule",
    "title": "Regra em contracts.ts",
    "content": "Termos privados do turno que NUNCA saem numa busca externa (nome do hóspede, por exemplo). Comparação sem\nacento e sem caixa; a consulta que contém algum é recusada (`argumentos_invalidos`).",
    "source_path": "src/lib/guest-ai/tools/contracts.ts",
    "audience": [],
    "content_hash": "8a2d73937308e4a2116d28a4da992a4a"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/tools/contracts.ts:2395",
    "kind": "rule",
    "title": "Regra em contracts.ts",
    "content": "Etapa 2.1B (Fase 1): escopo da EVIDÊNCIA de unidades — conta (tenant) do turno validado. Só carimba a\nevidência que o executor extrai do retorno de `query_portfolio`; nunca vai ao modelo nem a ferramenta\nalguma. Ausente ⇒ nenhuma evidência é produzida (o registro do turno fica sem unidades do portfólio).",
    "source_path": "src/lib/guest-ai/tools/contracts.ts",
    "audience": [],
    "content_hash": "593cf29e5fa407e313d23f7230cfb0b5"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/tools/contracts.ts:3576",
    "kind": "rule",
    "title": "Regra em contracts.ts",
    "content": "Etapa 2.1B · Fase 2: `properties.id` do item, só quando o retorno ENTREGUE trazia o handle carimbado pelo\nsistema (v7). Ausente/`null` ⇒ item só com o link (`rooms:<id>`, sem handle e sem papel na v7).",
    "source_path": "src/lib/guest-ai/tools/contracts.ts",
    "audience": [],
    "content_hash": "52f3a284a8cfe118d76395823751fd11"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/tools/executor.ts:0",
    "kind": "rule",
    "title": "Regra em executor.ts",
    "content": "Executor seguro das chamadas de ferramenta pedidas pelo modelo.\n\n- Cada chamada roda com prazo próprio de no máximo `TOOL_TIMEOUT_MS` (4 s), limitado ao que resta do\n prazo do turno; chamadas independentes correm em paralelo.\n- NUNCA lança: ferramenta desconhecida, argumento inválido, falha de rede, chave ausente ou prazo\n estourado viram `{ ok: false, erro }` com código fixo — o modelo então responde com o conhecimento\n de base, sem metros inventados (regra do System Prompt). Cancelamento do turno também vira\n `tempo_esgotado` (o gerador decide parar).\n- Resultado serializado e limitado a `TOOL_RESULT_MAX_CHARS` (listas são encurtadas, nunca cortadas\n no meio de um JSON).\n- Nenhum detalhe técnico (mensagem de erro, status HTTP, chave) chega ao modelo ou ao log.",
    "source_path": "src/lib/guest-ai/tools/executor.ts",
    "audience": [],
    "content_hash": "64cc348304b0eb360c6dd5b2d6cc24a0"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/tools/external-http.server.ts:0",
    "kind": "rule",
    "title": "Regra em external-http.server.ts",
    "content": "Transporte dos provedores externos das ferramentas da IA Guest (Etapa 3, 08/11/2026): clima (Open-Meteo,\npúblico, sem chave), voos (AviationStack, `AVIATIONSTACK_API_KEY`) e busca web (Firecrawl pelo conector do\nLovable, `LOVABLE_API_KEY` + `FIRECRAWL_API_KEY`, só nos cabeçalhos; Frente 2, 01/12/2026). Junto com `google-maps.server.ts`, é\no único ponto de rede de `guest-ai/tools/`. Mesmo padrão de Places/Routes, mais:\n - chave só no pedido (AviationStack exige `access_key` na consulta): nunca em log, erro ou resultado;\n - corpo de resposta de erro nunca lido (só o status);\n - CACHE CURTO em memória por consulta (clima 10 min, voos 2 min; até 200 entradas);\n - DISJUNTOR por provedor: 3 falhas seguidas abrem por 60 s (nesse tempo a ferramenta responde\n `indisponivel` sem ir à rede);\n - sem segredo configurado, a ferramenta de voos nem é oferecida ao modelo (`externalToolAvailability`) e,\n se chamada, responde `indisponivel` (sem quebrar o turno);\n - todo pedido carrega o `signal` (o executor corta em 6 s).",
    "source_path": "src/lib/guest-ai/tools/external-http.server.ts",
    "audience": [],
    "content_hash": "e4451f5e6d774609c979e7a665faacc3"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/tools/flights.ts:0",
    "kind": "rule",
    "title": "Regra em flights.ts",
    "content": "Ferramenta `get_flight_status` — situação REAL de um voo (Etapa 3, 08/11/2026), via AviationStack\n(`AVIATIONSTACK_API_KEY`). Sem a chave configurada, a ferramenta nem é oferecida ao modelo; se chamada,\nresponde `indisponivel`.\n\n- Argumento: código IATA do voo (ex.: \"LA3456\", \"G31234\") e, opcional, a data (YYYY-MM-DD).\n- Devolve situação, companhia, origem/destino (aeroporto IATA) e horários previsto/estimado/real como o\n provedor informa (com fuso do aeroporto), atraso em minutos e terminal/portão quando houver.\n- Sem voo encontrado ⇒ `sem_resultado`. A IA nunca afirma horário de voo sem este retorno.",
    "source_path": "src/lib/guest-ai/tools/flights.ts",
    "audience": [],
    "content_hash": "f05151e68321b1aa80dd79269d57f672"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/tools/google-maps.server.ts:0",
    "kind": "rule",
    "title": "Regra em google-maps.server.ts",
    "content": "Transporte do Google Maps para as ferramentas da IA Guest — o ÚNICO ponto de rede de `guest-ai/tools/`.\n\nUsa o mesmo conector do Google Maps que o restante do SaaS (gateway do Lovable, com a chave\n`GOOGLE_MAPS_API_KEY` existente no ambiente). Segurança:\n - as chaves só vão nos cabeçalhos; nunca em log, erro ou resultado;\n - o corpo de respostas de erro nunca é lido (só o status);\n - sem cache: \"aberto agora\" e rotas precisam ser do momento da consulta;\n - todo pedido carrega o `signal` (o executor corta em 6 s).",
    "source_path": "src/lib/guest-ai/tools/google-maps.server.ts",
    "audience": [],
    "content_hash": "fdde4d347f3c40e945dbab0771c33c52"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/tools/google-places.ts:0",
    "kind": "rule",
    "title": "Regra em google-places.ts",
    "content": "Ferramenta `search_city_places` — busca estabelecimentos reais no Google Places (consulta em tempo real).\n\n- Busca por texto na cidade do imóvel, com viés de localização ao redor da porta do imóvel quando há\n coordenadas; até `PLACES_MAX_RESULTS` resultados; estabelecimentos fechados definitivamente ou\n temporariamente são descartados.\n- Cada resultado já vem com a distância REAL de trajeto a partir do imóvel (mesma regra de\n `calculate_property_distance`: a pé até 1 km, acima de carro) e ordenado do mais próximo para o mais\n distante; sem rota confiável, `distancia_m` é `null` (a IA não fala em metros).\n- Devolve: nome, endereço, categoria, nota e total de avaliações no Google, se está aberto agora,\n coordenadas e, fora do Airbnb, o link oficial do Google Maps. Inclui o tempo estimado de trajeto (estimativa, não compromisso).\n- Não usa o Explorar do anfitrião (o Explorar é navegação do hóspede, não base da IA).",
    "source_path": "src/lib/guest-ai/tools/google-places.ts",
    "audience": [],
    "content_hash": "73c5259acf526f8c0434bff769a2eca3"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/tools/google-routes.ts:0",
    "kind": "rule",
    "title": "Regra em google-routes.ts",
    "content": "Ferramenta `calculate_property_distance` — distância REAL de trajeto a partir da porta do imóvel.\n\n- Origem: SEMPRE as coordenadas do cadastro do imóvel do turno (`GuestToolContext.origin`); o modelo\n nunca escolhe a origem. Sem coordenadas ⇒ `sem_origem` (a IA não fala em metros).\n- Destino: endereço/nome do lugar ou \"lat,lng\". Texto sem a cidade recebe a cidade do imóvel, para o\n Google não resolver um homônimo em outro lugar.\n- Modo: trajeto a pé primeiro; até 1 km vale a pé, acima disso vale o trajeto de carro (sem rota de\n carro, fica o a pé). Distância Matrix do Google pelo mesmo gateway do Maps.\n- Devolve distância (metros + texto \"420 m\" / \"1,8 km\"), modalidade e, desde 03/12/2026 (decisão do titular), o\n TEMPO ESTIMADO do Google para a modalidade e, na ferramenta de distância, a pé e de carro (\"15 min\", \"1h 20 min\").\n É estimativa em condições normais de trânsito; a IA apresenta como tal.\n- Trajeto acima de `ROUTE_MAX_PLAUSIBLE_M` ⇒ `sem_rota` (sinal de que o Google achou outro lugar).",
    "source_path": "src/lib/guest-ai/tools/google-routes.ts",
    "audience": [],
    "content_hash": "ae42c9a0917fcb73015abb48ca1ecc7f"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/tools/portfolio-search.ts:0",
    "kind": "rule",
    "title": "Regra em portfolio-search.ts",
    "content": "Ferramenta `query_portfolio` — outros imóveis do PORTFÓLIO livres num período (Frente 2, 01/12/2026).\n\nQuando o imóvel da conversa não serve (indisponível, grupo maior, outro perfil, outras datas), a IA consulta os\nimóveis da MESMA conta, na mesma cidade. A leitura acontece FORA de `tools/` (porta `ctx.portfolio`, montada em\n`data/` com o turno validado: conta e imóvel nunca vêm do modelo) e aplica as mesmas regras do portfólio do\ncalendário (noites livres, mínimo de noites do anúncio, capacidade para o grupo, anúncio ativo com link\noficial, gêmeos como uma opção só). Esta ferramenta só valida o pedido e projeta o resultado.\n\nSó dado PÚBLICO do anúncio: nome público, capacidade, quartos, banheiros, comodidades principais, link oficial\n(`airbnb.com/rooms/<id>`) e a diária real quando o calendário do anúncio a informa. Nada de hóspede, reserva\nalheia, repasse ou acesso.",
    "source_path": "src/lib/guest-ai/tools/portfolio-search.ts",
    "audience": [],
    "content_hash": "6ef357dc0138f2c12806d270390eabe3"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/tools/weather.ts:0",
    "kind": "rule",
    "title": "Regra em weather.ts",
    "content": "Ferramenta `get_weather_forecast` — previsão do tempo REAL para o imóvel do hóspede (Etapa 3, 08/11/2026).\n\n- Local: SEMPRE as coordenadas do cadastro do imóvel do turno; o modelo nunca escolhe o lugar. Sem\n coordenadas ⇒ `sem_origem`.\n- Fonte: Open-Meteo (público), fuso do próprio local (`timezone=auto`).\n- Devolve agora (temperatura, sensação, condição, vento) e até 7 dias (mín/máx, chance de chuva,\n condição). Sem dado completo ⇒ `sem_resultado`. A IA nunca afirma tempo sem este retorno.",
    "source_path": "src/lib/guest-ai/tools/weather.ts",
    "audience": [],
    "content_hash": "db6baad64925be399a6f26238a9411a3"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/tools/web-search.ts:0",
    "kind": "rule",
    "title": "Regra em web-search.ts",
    "content": "Ferramenta `search_web` — busca web em TEMPO REAL (Frente 2, 01/12/2026).\n\nPara o que vai além do dossiê e das outras ferramentas: trânsito em rodovias perto do imóvel, notícia urgente\nda cidade, maré, condição de praia ou trilha, funcionamento de um serviço público. Provedor: Firecrawl pelo\nconector do Lovable (POST `/v2/search`), mesmo transporte das demais (`external-http.server.ts`: chave só no\ncabeçalho, cache curto, disjuntor, corpo de erro nunca lido).\n\nPRIVACIDADE (a consulta sai do sistema para um buscador de terceiros):\n - a consulta é texto do modelo ⇒ DADO NÃO CONFIÁVEL. É recusada (`argumentos_invalidos`) se tiver e-mail,\n link, sequência de 5+ dígitos (telefone, CPF, código de reserva, senha numérica), qualquer trecho que a\n varredura de segredos não aprove, ou um termo privado do turno (nome do hóspede, `privateTerms`);\n - o resultado volta sintetizado: título, trecho, data quando o provedor informa e só o domínio da fonte (sem\n link nem HTML), dentro do teto de caracteres do executor.\n\nVERDADE: cada item traz `data` (ou `sem_data`) e o resultado traz `consultado_em`. A descrição da ferramenta\nmanda tratar como atual só o que tem data recente; notícia antiga nunca é apresentada como presente.",
    "source_path": "src/lib/guest-ai/tools/web-search.ts",
    "audience": [],
    "content_hash": "1033b8a62baaec3584a6782d9691ad46"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn-chain.ts:0",
    "kind": "rule",
    "title": "Regra em turn-chain.ts",
    "content": "F2-B · B2.3 — ENCADEAMENTO FAIL-CLOSED do turno da ConciergeIA Guest.\n\nCoordena, numa ordem fixa e declarada, as 11 etapas que vão do turno validado até a decisão final:\n 1 turno validado → 2 contexto → 3 dossiê → 4 histórico → 5 FreeTextGuard → 6 compositor →\n 7 saída do modelo → 8 parser → 9 validador estrutural → 10 validador semântico → 11 decisão final.\nCada etapa declara pré-condições, resultado e condições de recusa (`CHAIN_STAGES`). Uma falha em\netapa crítica NUNCA vira aprovação implícita: a cadeia termina em `refused` ou `technical_error`,\nsem texto ao hóspede, sem ação e sem \"resposta de cortesia\" substituta.\n\nIsolamento (diretriz B2.3 §2):\n - NÃO está ligada ao Orchestrator nem ao slot (`NO_COMPOSER` segue o padrão; teste estático);\n - NÃO importa o Gateway nem provedor algum: a saída do modelo chega por `deps.generate`, injetado\n (nos testes, um gerador falso). Nada é enviado: todo resultado é `delivery: \"not_sent\"`;\n - NÃO escreve nada e não cria persistência; a auditoria é um evento por lista branca, sem texto.\n\nClassificações distintas (§7): `reply` (texto aprovado, não enviado), `silence` (decisão legítima\nde não responder), `human_action` (só encaminhamento, sem texto ao hóspede), `refused` (recusa de\ncomposição ou de saída por política) e `technical_error` (exceção, prazo, falha de leitura). A\nsituação da conversa (chamado já existente, emergência, necessidade humana) vem à parte e nunca\ntransforma uma recusa em autorização para outra ação.",
    "source_path": "src/lib/guest-ai/turn-chain.ts",
    "audience": [],
    "content_hash": "1ffdb550cccd9d75cb95475089e1c0c4"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn-chain.ts:15220",
    "kind": "rule",
    "title": "Regra em turn-chain.ts",
    "content": "Etapa 2.1B (Fase 1) — registro de unidades do turno e checagem do texto: SÓ contagens e códigos (nunca nomes,\nlinks, ids de imóvel nem texto). `null` = não chegou à etapa.",
    "source_path": "src/lib/guest-ai/turn-chain.ts",
    "audience": [],
    "content_hash": "4fa015ca507821f1d2125d1322825c93"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn-chain.ts:18715",
    "kind": "rule",
    "title": "Regra em turn-chain.ts",
    "content": "Resposta barrada pelos validadores (17/11/2026, auditoria): texto que o modelo escreveu e os bloqueios, para\na auditoria ver POR QUE foi barrada. Só existe quando o guard de saída diz que o texto é seguro (sem\ncredencial); caso contrário fica `null`.",
    "source_path": "src/lib/guest-ai/turn-chain.ts",
    "audience": [],
    "content_hash": "c60fcb7d9af5cbe0e121a64ddf078d60"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn-chain.ts:19090",
    "kind": "rule",
    "title": "Regra em turn-chain.ts",
    "content": "Etapa 2.1B — formas canônicas das unidades recusadas NESTA tentativa. Só em memória: o turno as reduz a hash\ntruncado para a auditoria (`blocked_detail`); nunca vão a `audit`, ao log, ao prompt nem à nota corretiva.",
    "source_path": "src/lib/guest-ai/turn-chain.ts",
    "audience": [],
    "content_hash": "001afc4d22531e50c676fbd8fb893904"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn-chain.ts:20528",
    "kind": "rule",
    "title": "Regra em turn-chain.ts",
    "content": "B2.4 — fonte das autorizações de horário (R6; entrada antecipada sem fonte). A identidade\n(imóvel, reserva) e o instante vêm SEMPRE do turno/cadeia, nunca desta fonte. Ausente ou falha\n⇒ nada autorizado (não recusa o turno: só impede promessas).",
    "source_path": "src/lib/guest-ai/turn-chain.ts",
    "audience": [],
    "content_hash": "9bef0357039b4d1a134e33ef6ce4acc6"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn-chain.ts:21151",
    "kind": "rule",
    "title": "Regra em turn-chain.ts",
    "content": "Memória do hóspede recorrente — perfil canônico (só leitura). Enriquecimento: falha ou ausência ⇒\n`indisponivel` no prompt, nunca recusa o turno. Cancelamento externo continua encerrando o turno.",
    "source_path": "src/lib/guest-ai/turn-chain.ts",
    "audience": [],
    "content_hash": "642fd8eac8b7c3de7c0c007c88868a35"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn-chain.ts:21673",
    "kind": "rule",
    "title": "Regra em turn-chain.ts",
    "content": "Pilar 1 (06/11/2026) — eventos da Home do guia para a cidade do imóvel (só leitura). Enriquecimento:\nfalha ⇒ bloco `indisponivel` (a IA admite não saber), nunca recusa o turno.",
    "source_path": "src/lib/guest-ai/turn-chain.ts",
    "audience": [],
    "content_hash": "4158ba65580cd272c28d959516a03c43"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn-chain.ts:66110",
    "kind": "rule",
    "title": "Regra em turn-chain.ts",
    "content": "Etapa 2.1B (Fase 1) — monta o registro de unidades de UMA tentativa a partir do que o sistema pôs no prompt FINAL.\nPura salvo a leitura da evidência da tentativa (`unitEvidence`, em memória). Sem banco, sem modelo.\n - calendário/complexo só contam se o fato foi ao prompt (`prompt.sourceIds`);\n - dossiês só os da composição final (`dossierRefs`), cruzados por imóvel com os carregados;\n - evidência do portfólio: a desta tentativa; falha de leitura ⇒ nenhuma (nunca \"não há alternativas\");\n - histórico (todos os falantes, inclusive o já enviado depois da mensagem atual) só para N4.",
    "source_path": "src/lib/guest-ai/turn-chain.ts",
    "audience": [],
    "content_hash": "fe4265242e9afa843644916e58086c7d"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn/channel-format.ts:0",
    "kind": "rule",
    "title": "Regra em channel-format.ts",
    "content": "FORMATAÇÃO POR CANAL do texto sugerido pela IA (Pilar 3, 06/11/2026) — puro e determinístico.\n\nO System Prompt já pede o formato certo; isto é a rede de segurança de FORMA (não de conteúdo): nada é\nacrescentado, nenhuma palavra é trocada, só marcação e caracteres que quebram o canal são normalizados.\n - todos os canais: letras estilizadas (Unicode matemático \"𝐧𝐞𝐠𝐫𝐢𝐭𝐨\", largura total \"ｔｅｘｔｏ\") voltam a\n caracteres comuns; espaços no fim da linha saem; 3+ quebras viram uma linha em branco;\n - Airbnb: sem links (o canal bloqueia; exceção: link de anúncio do próprio Airbnb), sem Markdown (negrito, itálico, títulos, tabelas, marcadores de\n lista) — texto limpo com quebras de linha simples;\n - WhatsApp: formatação nativa leve (`*negrito*`, `_itálico_`); `**x**` vira `*x*`; títulos e tabelas viram\n texto; `[texto](url)` vira \"texto: url\";\n - Guia digital: texto limpo, sem Markdown.\nO marcador de credenciais (`[[CREDENCIAIS]]`) é preservado intacto.",
    "source_path": "src/lib/guest-ai/turn/channel-format.ts",
    "audience": [],
    "content_hash": "18ef44d9dde64eb5624bb12c76ff2992"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn/contracts.ts:0",
    "kind": "rule",
    "title": "Regra em contracts.ts",
    "content": "MODO IA (diretriz definitiva de 05/11/2026) — contratos puros (sem banco, rede, relógio ou LLM).\n\nA IA gera SUGESTÕES de resposta para a equipe aprovar na tela de Atendimento. A IA nunca envia:\n`slot.server.ts` continua devolvendo `null`, nenhum worker autônomo é ligado e o envio só acontece pela\nrotina humana existente, acionada por um usuário autenticado. Estes vocabulários espelham a migration\n`20261117200000_guest_ai_turns.sql`.",
    "source_path": "src/lib/guest-ai/turn/contracts.ts",
    "audience": [],
    "content_hash": "d2a9877697bdba3313691e04c9f8b926"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn/contracts.ts:8096",
    "kind": "rule",
    "title": "Regra em contracts.ts",
    "content": "Teto diário POR ANÚNCIO (15/11/2026; substitui o teto global único). O teto da CONTA é a soma dos tetos dos anúncios\ndela com a IA ligada (calculada no banco, `guest_ai_claim_turn`); um anúncio pode passar do próprio teto\nenquanto a conta tiver folga, até `TURN_LISTING_BURST_FACTOR`× o teto dele. Contas nunca dividem orçamento.\nExceção por anúncio: `property_listing_raw_data.ai_daily_cost_limit_usd`.",
    "source_path": "src/lib/guest-ai/turn/contracts.ts",
    "audience": [],
    "content_hash": "0f6cb984859ca2f49af11709de23cd24"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn/credential-window.server.ts:0",
    "kind": "rule",
    "title": "Regra em credential-window.server.ts",
    "content": "Fase 47 (trava de emergência falsa, GOVERNANCE Pilar 1.8): diz se a janela D9 de credenciais está ABERTA\npara a conversa do turno. Fica fora do slot porque o slot não monta contexto (fronteira F2-A do data-boundary).\nNão carrega credencial nenhuma (`credentials: \"skip\"`): só lê o resultado da política D9.\n`true` = janela aberta e comprovada; `false` = fechada. Erro sobe para o chamador, que trata como não comprovada.",
    "source_path": "src/lib/guest-ai/turn/credential-window.server.ts",
    "audience": [],
    "content_hash": "608f5c4ef19a978b1c6ad61305b39789"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn/generate.server.ts:0",
    "kind": "rule",
    "title": "Regra em generate.server.ts",
    "content": "IA — serviço de GERAÇÃO de uma sugestão (servidor; nunca bloqueia o atendimento humano).\n\nFluxo: identificadores do canal → `validateTurnScope` (F0: conversa, mensagem, imóvel e conta re-derivados\ne validados no backend) → reivindicação idempotente no banco (`guest_ai_claim_turn`: uma sugestão por\nmensagem do hóspede, teto diário, sugestões anteriores da conversa marcadas `superseded`) → a MESMA cadeia\n`runTurnChain` da Guest AI (contexto D9 com `credentials: \"skip\"`, Dossiê, histórico, autorizações\nformais, identidade de envio, guard de segredos, validadores estrutural e semântico) com o gerador do\nIA ligado ao Lovable AI Gateway → resultado gravado (`guest_ai_store_turn`) para o cartão da UI.\n\nO que NÃO entra aqui, de propósito:\n - as portas `loadConversationOwnership`/`loadHumanPause` da cadeia. Elas implementam o VETO da pausa\n humana à resposta AUTÔNOMA (B2.5/B3.2): com a equipe no comando, a cadeia só pode devolver `paused`.\n No IA a equipe está SEMPRE no comando (é ela quem aprova e envia), então o veto tornaria a\n sugestão impossível exatamente quando ela é útil. A posse humana continua lida (só leitura) para o\n cartão informar \"equipe no comando\"; os controles D9 (credenciais, horários, remetente, isolamento)\n seguem íntegros na própria cadeia. Nenhum controle foi alterado — só não se injeta o veto de envio\n num fluxo que não envia.\n - o coletor/lease do worker Shadow (lote autônomo): a sugestão é por mensagem; mensagem mais nova\n substitui a sugestão anterior (`superseded`) e o gerador confere isso antes da rede.…",
    "source_path": "src/lib/guest-ai/turn/generate.server.ts",
    "audience": [],
    "content_hash": "e29d1af601fb10ba904e8df5ee64734d"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn/generate.server.ts:7838",
    "kind": "rule",
    "title": "Regra em generate.server.ts",
    "content": "Turno longo (17/11/2026): a geração roda numa requisição própria (`/api/public/ia/turno`) e usa `LONG_TURN`\n(até 80 s, chamadas de até 45 s, raciocínio sempre `auto`, nova tentativa também `auto`).",
    "source_path": "src/lib/guest-ai/turn/generate.server.ts",
    "audience": [],
    "content_hash": "ec01f331734a9ac8f8120ce619c8e50b"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn/generate.server.ts:8332",
    "kind": "rule",
    "title": "Regra em generate.server.ts",
    "content": "G2 · ações operacionais (padrão: `runOps`, modo por `GUEST_AI_OPS_MODE`). Roda depois da gravação da\nsugestão, só com decisão validada; nunca altera a sugestão, e falha nunca derruba a geração.",
    "source_path": "src/lib/guest-ai/turn/generate.server.ts",
    "audience": [],
    "content_hash": "f2125800eea3a703820456980343d9bb"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn/generate.server.ts:8797",
    "kind": "rule",
    "title": "Regra em generate.server.ts",
    "content": "Bastidores (08/11/2026): extrator próprio dos sinais operacionais (padrão: `extractOpsSignals`, Reserva).\nRoda em paralelo com a resposta assim que contexto e histórico estão lidos e NÃO depende dela dar certo.",
    "source_path": "src/lib/guest-ai/turn/generate.server.ts",
    "audience": [],
    "content_hash": "c9bcd7316c996149fc3fd28a41ff9f43"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn/generate.server.ts:9103",
    "kind": "rule",
    "title": "Regra em generate.server.ts",
    "content": "Observabilidade (14/11/2026): grava o motivo quando o turno terminou SEM avançar card (padrão:\n`recordOpsNoAdvance`, só quando `ops` não é substituído). Prazo próprio de 2,5 s; nunca derruba a geração.",
    "source_path": "src/lib/guest-ai/turn/generate.server.ts",
    "audience": [],
    "content_hash": "32785530bdc57ba815c5138c10882e76"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn/generator.server.ts:0",
    "kind": "rule",
    "title": "Regra em generator.server.ts",
    "content": "IA — gerador que liga a cadeia (`runTurnChain`) ao Lovable AI Gateway (`generateGuestLlm`, F2-A).\n\nTerceiro (e único novo) chamador do Gateway, ao lado do Orchestrator e do gerador Shadow (o teste\n`data-boundary` fixa a lista). Reaproveita integralmente o Gateway existente: timeout (≤ 15 s), nova\ntentativa, classificação dos 17 erros, JSON validado e bloqueio de valores proibidos. Aqui só se somam\nas regras da IA:\n - UMA chamada por geração (a repetição interna é do Gateway e já está no orçamento);\n - custo POR TURNO limitado ANTES da rede (limite superior de tokens de entrada em bytes + teto de saída);\n - verificação `beforeNetwork` imediatamente antes da chamada (a sugestão ainda é a vigente? não foi\n substituída por mensagem mais nova do hóspede?) — se não, nada sai para a rede;\n - prazo = o que RESTA do prazo global (nenhuma etapa ganha relógio próprio).\nNunca devolve texto de erro do provedor: só códigos fechados (`TurnGeneratorStop`).",
    "source_path": "src/lib/guest-ai/turn/generator.server.ts",
    "audience": [],
    "content_hash": "3601d3ff67ecea13adb6d3ddea4abdad"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn/generator.server.ts:5968",
    "kind": "rule",
    "title": "Regra em generator.server.ts",
    "content": "Etapa 2.1B: evidência de unidades dos retornos `ok:true` de `query_portfolio` DESTA tentativa que foram de fato\nentregues ao modelo (resultado trocado por `indisponivel` por orçamento não conta). Gerador é de uso único ⇒\na evidência nunca cruza tentativas. Opcional: geradores de teste sem ferramentas não precisam dela.",
    "source_path": "src/lib/guest-ai/turn/generator.server.ts",
    "audience": [],
    "content_hash": "f978fa4a26e7e0cc04cbb3b7ccb9e945"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn/generator.server.ts:6579",
    "kind": "rule",
    "title": "Regra em generator.server.ts",
    "content": "Recuo do teto de saída: se `maxOutputTokens` não couber no teto de custo do turno, a chamada segue com\neste teto menor (ainda conferido); ausente ⇒ sem recuo (`maxOutputTokens`).",
    "source_path": "src/lib/guest-ai/turn/generator.server.ts",
    "audience": [],
    "content_hash": "6580ad82bfe13d0a216dfa9ae5bfa599"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn/generator.server.ts:7344",
    "kind": "rule",
    "title": "Regra em generator.server.ts",
    "content": "O que as rodadas ANTERIORES deste mesmo turno já custaram. O teto do turno é cumulativo: cada rodada nova\n(correção, raciocínio curto) parte do que já foi gasto, e não de um teto cheio outra vez.",
    "source_path": "src/lib/guest-ai/turn/generator.server.ts",
    "audience": [],
    "content_hash": "15ebe5e5278ebfec142d3e5f62553c1b"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn/generator.server.ts:7743",
    "kind": "rule",
    "title": "Regra em generator.server.ts",
    "content": "Fotos do hóspede para o turno (carregadas sob demanda, dentro do prazo). Ausente ⇒ só texto.\nFalha ao carregar nunca derruba a geração: segue só com texto e o aviso `[imagem não carregada]`.",
    "source_path": "src/lib/guest-ai/turn/generator.server.ts",
    "audience": [],
    "content_hash": "2fff82fd4cf04895373267670dad9e0d"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/turn/ops-extractor.server.ts:0",
    "kind": "rule",
    "title": "Regra em ops-extractor.server.ts",
    "content": "BASTIDORES · extrator dos sinais operacionais (08/11/2026).\n\nPor que existe: até aqui os sinais das ações nos cards (marco de entrada/saída e previsão de horário) só\nnasciam da MESMA chamada que escreve a resposta ao hóspede. Quando essa chamada estourava o prazo (Titular\nlento com o contexto inteiro da estadia), a leitura de \"vamos sair por volta das 9:00\" se perdia junto e nada\nacontecia no card. Em produção: zero ações desde a criação da tabela de auditoria.\n\nAgora os bastidores são um trabalho PRÓPRIO, ligado à mesma geração mas independente dela:\n - modelo Reserva (`google/gemini-3.8-flash`), rápido e barato, com raciocínio `low`;\n - contexto mínimo: só as últimas mensagens da conversa (texto varrido pelo `SECRET_SCRUBBER`), datas da\n reserva, fase e \"agora\" no fuso do imóvel — nada de dossiê, anúncio, reviews ou credenciais;\n - roda em paralelo com a resposta e NÃO depende dela dar certo;\n - devolve só o formato que a política determinística já conhece (`hospitalityMilestone`, `milestoneQuote`,\n `guestEtas`). Quem decide se algo acontece continua sendo `ops/policy.ts` (evidência do hóspede no turno\n corrente, trecho literal, barreira léxica, datas e limites oficiais) — na dúvida, recusa.\n\nNunca lança: qualquer falha (prazo, rede, JSON inválido, orçamento) vira `null` (sem sinal).",
    "source_path": "src/lib/guest-ai/turn/ops-extractor.server.ts",
    "audience": [],
    "content_hash": "8f4ad04aa1b4556c1e605931fe140646"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/types.ts:10656",
    "kind": "rule",
    "title": "Regra em types.ts",
    "content": "Prazo de cancelamento SEM CUSTO desta reserva, calculado pelo sistema (playbook de cancelamento,\n10/11/2026). `unknown` = modalidade não comprovada (nunca presumir).",
    "source_path": "src/lib/guest-ai/types.ts",
    "audience": [],
    "content_hash": "4958c454fc15429ed287bba46f4c3b7e"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/types.ts:12016",
    "kind": "rule",
    "title": "Regra em types.ts",
    "content": "Ocupação do calendário do imóvel (reservas confirmadas de outros hóspedes e bloqueios manuais), só datas,\nsem PII (11/11/2026, caso Gleison). Ausente/`unavailable` ⇒ a IA não presume disponibilidade.",
    "source_path": "src/lib/guest-ai/types.ts",
    "audience": [],
    "content_hash": "4e8fd6ebde44fe10ec893d5f4b3edeb2"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/types.ts:12424",
    "kind": "rule",
    "title": "Regra em types.ts",
    "content": "Como se entra no imóvel (14/11/2026): `autonomous` = há credencial de acesso cadastrada; `in_person` = nenhuma\n(entrega presencial de chaves é o padrão); `unknown`/ausente = não comprovado. Só a modalidade, nunca valor.",
    "source_path": "src/lib/guest-ai/types.ts",
    "audience": [],
    "content_hash": "dc25e5066dd38ac24cb1593589006b78"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/types.ts:4110",
    "kind": "rule",
    "title": "Regra em types.ts",
    "content": "R6: autorização FORMAL de late checkout (guest_arrival_status.late_checkout_time/_approved_at/_by,\ngravada só pelo gatilho do banco). Prazo efetivo = esta ?? checkout oficial. Nunca supera vetos.",
    "source_path": "src/lib/guest-ai/types.ts",
    "audience": [],
    "content_hash": "42e2c0b8e3aeab1684a6b4d548d7fb1a"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/types.ts:8304",
    "kind": "rule",
    "title": "Regra em types.ts",
    "content": "Origem (04/12/2026, caso Marcelo): `inquiry` = consulta; `reservation_request` = PEDIDO de reserva já enviado\npelo hóspede (Request to Book), aguardando o anfitrião aceitar. Ausente = consulta (compatível).",
    "source_path": "src/lib/guest-ai/types.ts",
    "audience": [],
    "content_hash": "2d3dfe014c6e31f3d1a0487affaea142"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/types.ts:8847",
    "kind": "rule",
    "title": "Regra em types.ts",
    "content": "Desfecho do pedido (04/12/2026): a Channex manda `accepted_reservation`/`declined_reservation` (sem a conversa, só\ncom o código) minutos antes de a reserva chegar e se vincular. `accepted` = reserva confirmada (não mandar\nreservar); `declined` = recusado ou expirado (nunca dizer que está confirmada).",
    "source_path": "src/lib/guest-ai/types.ts",
    "audience": [],
    "content_hash": "a0e76e8d2c96925e43c9aafcecfb4b57"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/validation/booking-note.ts:0",
    "kind": "rule",
    "title": "Regra em booking-note.ts",
    "content": "Mensagem escrita no ato da reserva (casos Simone e Felipe, 17/11/2026).\n\nNo Airbnb, quem reserva costuma deixar uma nota ao anfitrião (motivo da viagem, quem vem, que vai cumprir as\nregras, um boa-noite). A confirmação da plataforma e as mensagens programadas da conta já fazem a recepção; a\nnota sem pergunta nem pedido não pede resposta. O roteiro já manda silenciar; esta trava, em código, garante:\ndentro da janela da reserva recém-feita (`stay.bookedMinutesAgo`, só preenchido nas primeiras 3 h), uma resposta\ncuja própria decisão diz que o hóspede não perguntou, não pediu e não alterou nada vira silêncio.\n\nNunca silencia: pergunta (qualquer `?` na mensagem atual, inclusive \"tudo bem?\"), mídia, pedido, problema, emergência, alteração formal\n(inclui anunciar algo que muda as condições, como pet ou mais pessoas), encaminhamento, compromisso,\ncredencial ou marco de hospitalidade. Função pura.",
    "source_path": "src/lib/guest-ai/validation/booking-note.ts",
    "audience": [],
    "content_hash": "31ca30a85ccd71fdfb9e5179b1acf641"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/validation/commitment-text.ts:0",
    "kind": "rule",
    "title": "Regra em commitment-text.ts",
    "content": "F2-B · B2.5 — VERIFICAÇÃO INDEPENDENTE DO TEXTO DA RESPOSTA contra a decisão estruturada (pura).\n\nProblema (bloqueio crítico herdado da B2.3/B2.4): o modelo pode prometer algo SÓ no texto\n(\"já confirmei sua entrada antecipada para as 12h\") com `commitmentKinds: []`. A validação não\npode confiar só no que o próprio modelo declarou: este módulo lê o TEXTO e confronta.\n\nComo (sem catálogo de frases proibidas e sem censura de estilo):\n - a resposta é dividida em orações; em cada uma procuram-se TRAÇOS combinados — objeto de domínio\n (entrada antecipada, saída tardia, reserva, disponibilidade, credenciais, equipe, benefício,\n incidente), predicado de ação operacional, agente/modalidade (promessa, conclusão, estado) e\n atenuadores (negação, condição, oferta, dependência). Um traço isolado não basta: \"senha\" numa\n oração informativa não é promessa; \"vou\" sem objeto operacional também não;\n - permissão com horário é comparada ao horário OFICIAL do imóvel: \"pode entrar às 12h\" com\n check-in oficial às 15h é promessa de entrada antecipada mesmo sem a palavra \"antecipada\";\n - afirmações retrospectivas só passam quando o SISTEMA tem evidência (D9 permite credenciais;\n R6 autorizado com o mesmo horário; atendimento humano ativo para \"a equipe já está cuidando\");\n - incerteza é fail-closed: predicado operacional + objeto sem modalidade clara, permissão com\n horário sem horário oficial conhecido, ou idioma sem léxico suportado (PT/EN/ES) ⇒ recusa.\n\nLimitação declarada: é um analisador determinístico de traços, não compreensão plena.…",
    "source_path": "src/lib/guest-ai/validation/commitment-text.ts",
    "audience": [],
    "content_hash": "e5d2d5de791e2b45821e4c06fde898b2"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/validation/output-validator.ts:0",
    "kind": "rule",
    "title": "Regra em output-validator.ts",
    "content": "F2-B · B1 — OUTPUT VALIDATOR (puro).\n\nBloqueia só o que é segurança e integridade (fallback humano). NÃO é censura de estilo: não\nhá lista de frases proibidas, nem filtro de desculpas, emojis, humor ou idioma. Escopo B1:\n - estrutura e coerência da decisão (resposta presente, encaminhamento coerente);\n - credenciais: o modelo nunca as recebe, então qualquer código de acesso no texto é fabricado;\n o marcador `[[CREDENCIAIS]]` precisa estar coerente com a intenção declarada e com a D9;\n - fundamento: ids citados precisam existir no contexto (quando a composição fornece ids);\n - posse humana por assunto (via `case-ownership`);\n - B2.1 (decisão v2), só coerência ESTRUTURAL dos campos tipados: silêncio (`shouldReply`),\n intenções, pedidos de alteração formal e marcos de hospitalidade. Nenhuma regra lê o texto da\n resposta para julgar estilo; e nenhuma garante detectar promessa escrita só em linguagem natural\n sem declaração em `commitments` (limitação registrada para as próximas etapas).\nB2.3: campos de encaminhamento incompatíveis e coerência dos tipos de compromisso (v3). A\nvalidação SEMÂNTICA (autorização de compromissos, contexto, dossiê, marcos, saída sensível) é\ncamada independente: `validation/semantic-validator.ts`.\nFalhas do provedor (truncada, filtrada, vazia) já chegam como falha do Gateway.",
    "source_path": "src/lib/guest-ai/validation/output-validator.ts",
    "audience": [],
    "content_hash": "579d10b9761544b4f2174b52e882fcd6"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/validation/reconcile.ts:0",
    "kind": "rule",
    "title": "Regra em reconcile.ts",
    "content": "Reconciliação de incoerências BENIGNAS da decisão do modelo (09/11/2026).\n\nAntes, um campo fora de combinação (ex.: `strategy: \"silence\"` mas com texto de resposta, ou pergunta à equipe\nsem `needed`) derrubava o turno inteiro em `structural_block` e o hóspede ficava sem sugestão. Aqui o sistema\nconserta só o que é inequívoco e NÃO muda segurança: não toca credenciais, compromissos, fundamento, posse\nhumana, marcos nem alteração formal (esses seguem bloqueio duro no validador). Função pura.",
    "source_path": "src/lib/guest-ai/validation/reconcile.ts",
    "audience": [],
    "content_hash": "98c5696682acabd1e6c0f505717ce34b"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/validation/reconcile.ts:1234",
    "kind": "rule",
    "title": "Regra em reconcile.ts",
    "content": "Etapa 2.1B (Fase 1): registro determinístico de unidades do turno (N1–N4). Presente ⇒ a condição 4 também recusa\nquando o extrator compartilhado acha menção a unidade que não é, comprovadamente, o imóvel do turno — EM ADIÇÃO à\nregra léxica original, nunca no lugar dela. Ausente ⇒ comportamento da 2.1A, inalterado.",
    "source_path": "src/lib/guest-ai/validation/reconcile.ts",
    "audience": [],
    "content_hash": "8e66f37007708863ae9b201e4043d7e3"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/validation/semantic-validator.ts:0",
    "kind": "rule",
    "title": "Regra em semantic-validator.ts",
    "content": "F2-B · B2.3 — VALIDADOR SEMÂNTICO da decisão (puro).\n\nCamada INDEPENDENTE do validador estrutural (`output-validator.ts`): uma decisão estruturalmente\nválida não é, por isso, semanticamente autorizada. Aqui se confere a decisão contra o que o\nSISTEMA sabe e autorizou no turno:\n - compromissos (v3, `commitmentKinds`): cada tipo precisa de uma fonte de autorização real do\n sistema (`COMMITMENT_AUTHORIZATION`). Na F2-B não existe fonte para alteração de reserva,\n entrada antecipada, saída tardia, benefício, ação executada ou resolução (B2.4+): esses tipos\n nunca passam. Compromisso sem tipo declarado (v1/v2) não é verificável ⇒ recusado;\n - alteração contratual: nunca decidida na conversa — precisa de rota (encaminhamento, orientação\n do caminho formal ou esclarecimento);\n - imóveis alternativos: só com dossiês candidatos autorizados no turno e citados em `groundedOn`;\n disponibilidade só conta quando CONFIRMADA para aquele imóvel (hoje: sempre `not_consulted`).…",
    "source_path": "src/lib/guest-ai/validation/semantic-validator.ts",
    "audience": [],
    "content_hash": "d725f0246b17195fd1b3e0e02f24f241"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/validation/semantic-validator.ts:5821",
    "kind": "rule",
    "title": "Regra em semantic-validator.ts",
    "content": "Etapa 2.1B — formas canônicas das unidades recusadas. SÓ em memória: a cadeia as entrega ao turno para virar HASH\nna auditoria; nunca vão à auditoria da cadeia, ao prompt nem à nota corretiva.",
    "source_path": "src/lib/guest-ai/validation/semantic-validator.ts",
    "audience": [],
    "content_hash": "032da41d9e620af3045acc0011e976e7"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/validation/semantic-validator.ts:7225",
    "kind": "rule",
    "title": "Regra em semantic-validator.ts",
    "content": "Etapa 2.1B (Fase 1): registro determinístico de unidades do turno/tentativa (`buildTurnUnitRegistry`). Presente ⇒\ntoda unidade citada no texto (qualquer estratégia) é conferida: `text_unit_unverified`, `text_unit_not_offerable`,\n`text_unit_link_mismatch`. Ausente ⇒ a checagem não roda (chamadas diretas antigas seguem iguais).",
    "source_path": "src/lib/guest-ai/validation/semantic-validator.ts",
    "audience": [],
    "content_hash": "d0b4356f36fab92c44529fc26b09cbc1"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/validation/semantic-validator.ts:7867",
    "kind": "rule",
    "title": "Regra em semantic-validator.ts",
    "content": "O calendário consultado pelo SISTEMA neste turno mostra noites livres e reserváveis (período pedido, datas\npróximas neste imóvel ou imóveis do portfólio). 16/11/2026, caso Pamela: sem isso, dizer ao hóspede que um\nperíodo está disponível era sempre recusado. Dizer que uma noite ocupada está livre segue barrado por\n`text_calendar_collision`.",
    "source_path": "src/lib/guest-ai/validation/semantic-validator.ts",
    "audience": [],
    "content_hash": "1372f8585e36c0427788d9faca88d50d"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/validation/unit-mentions.ts:0",
    "kind": "rule",
    "title": "Regra em unit-mentions.ts",
    "content": "Etapa 2.1B · Fase 1 (06/12/2026) — EXTRATOR DE MENÇÕES DE UNIDADES no texto da resposta (pt, en, es) e conferência\ncontra o registro de evidências do turno (`unit-registry.ts`). Puro e determinístico: sem modelo, sem banco, sem\nrede. Vale para QUALQUER estratégia de resposta (não só `suggest_alternatives`).\n\nO que é menção de unidade (e nada além disso):\n 1. LINK de anúncio do Airbnb (`/rooms/<id>`, `/h/<apelido>`, `abnb.me`…): link comercial ⇒ exige N3 e o anúncio\n tem de ser o da unidade citada ao lado. Link de ajuda/central do Airbnb não é anúncio;\n 2. NÚCLEO DE HOSPEDAGEM + NÚMERO (\"Studio 205\", \"apto 1304\", \"unidade nº 3\", \"apartment 205\"), em qualquer frase.\n Número que é quantidade (\"apartamento 2 quartos\", \"studio 2 pessoas\") não conta;\n 3. NÚCLEO FORTE + NOME PRÓPRIO (\"Loft Azul\", \"apartamento Vista Mar\"), em qualquer frase. Núcleos que também\n nomeiam comércio e lugares (studio, casa, vila, residencial…) só contam dentro de moldura (item 4), para não\n confundir \"Studio Pilates\" ou \"Vila Madalena\" com unidade;\n 4. NOME PRÓPRIO EM MOLDURA DE OFERTA OU DISPONIBILIDADE DE HOSPEDAGEM: \"<Nome> está disponível/livre\", \"temos uma\n acomodação chamada <Nome>\", \"pode ficar no <Nome>\", \"reservar o <Nome>\", \"que tal o <Nome>\" (com contexto de\n estadia), \"opção: <Nome>\", \"<núcleo> chamado <Nome>\". Fora dessas molduras nome próprio NUNCA é avaliado\n (restaurantes, bairros, academias, eventos, pessoas passam livres).…",
    "source_path": "src/lib/guest-ai/validation/unit-mentions.ts",
    "audience": [],
    "content_hash": "58332f82aa4d6da83665070482d61a34"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/validation/unit-refs-v7.ts:0",
    "kind": "rule",
    "title": "Regra em unit-refs-v7.ts",
    "content": "Etapa 2.1B · Fase 2 — VALIDAÇÃO E RENDERIZAÇÃO DO CONTRATO v7 (07/12/2026). Só com a chave `GUEST_AI_UNIT_REFS_V7`\nligada; com ela desligada nada aqui roda e a Fase 1 segue exatamente como homologada.\n\nO modelo escreve `[[unidade:rN]]` e `[[link:rN]]` e declara cada referência em `unitRefs`. O SISTEMA confere tudo\ncontra o registro v7 da tentativa e só então escreve o nome oficial e a URL do par que comprova o período. Ordem:\n 1. estrutura (marcador ↔ referência, handle conhecido, `answers` do prompt);\n 2. matriz de papéis (A2/A6) e eco;\n 3. coerência do texto ao redor do marcador (oração neutra sem oferta nem data; `clarify` numa pergunta só);\n 4. barreiras no texto FORA dos marcadores: B1 link de anúncio, B2 nome de unidade do registro, B3 o extrator aberto\n da Fase 1 sobre o texto mascarado;\n 5. renderização total (falha ⇒ `unit_render_failed`, técnico) e conferência final: nenhum marcador residual, toda\n URL de anúncio do texto final pertence ao conjunto renderizado, `share` passa na exceção do link próprio.\nCódigos com referência saem como `codigo:rN` (a nota corretiva nunca leva nome nem URL). Puro.",
    "source_path": "src/lib/guest-ai/validation/unit-refs-v7.ts",
    "audience": [],
    "content_hash": "023a86b9c9e3e245291ec84fb8df396d"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/validation/unit-registry-v7.ts:0",
    "kind": "rule",
    "title": "Regra em unit-registry-v7.ts",
    "content": "Etapa 2.1B · Fase 2 — REGISTRO DE UNIDADES v7 (07/12/2026). Só com a chave `GUEST_AI_UNIT_REFS_V7` ligada: com ela\ndesligada a cadeia usa o registro da Fase 1 (`unit-registry.ts`), que NÃO muda.\n\nDiferenças em relação à Fase 1 (contrato congelado no adendo A1–A6):\n - IDENTIDADE CANÔNICA: `(tenantId, properties.id)`, chave `prop:<id>`. Fusão só por chave canônica igual; nunca por\n nome, endereço ou URL. Anúncios gêmeos já chegam dobrados no mesmo `properties.id` pelas fontes.\n - PROVENIÊNCIA DO LINK: cada período é o par indivisível `UnitPeriodV7 {checkin, checkout, exact, source, url}`. A\n oferta renderiza só a URL do par que comprova o período (regra A1: o primeiro par, na ordem fixa de construção,\n cujo período contém o declarado). Período e URL de pares diferentes nunca se misturam.\n - `rooms:<id>` (item com link e sem `propertyId`): guardado como evidência ISOLADA, sem handle e sem papel. Seus\n nomes só servem à barreira B2 (nome fora de marcador).\n - HOMÔNIMAS: unidades de chaves diferentes com o mesmo nome normalizado ficam `ambiguousName` (o A2 fixa o que cada\n papel pode fazer com elas).\n - CONFLITO DE URL: o mesmo `/rooms/<id>` reivindicado por chaves diferentes ⇒ nenhum par fica com essa URL\n (fail-closed), como a Fase 1 faz com o link.\n - HANDLES: opacos (`uN`), por tentativa e por conta (`UnitHandleTable`); só chaves `prop:` recebem handle.\n\nPuro e em memória. Nenhuma consulta nova ao banco: tudo vem do que o turno já carregou.",
    "source_path": "src/lib/guest-ai/validation/unit-registry-v7.ts",
    "audience": [],
    "content_hash": "ad8dccc7d9fabd34878be8ca0f7c1fb2"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/validation/unit-registry.ts:0",
    "kind": "rule",
    "title": "Regra em unit-registry.ts",
    "content": "Etapa 2.1B · Fase 1 (06/12/2026) — REGISTRO DE EVIDÊNCIAS DE UNIDADES DO TURNO (`TurnUnitRegistry`).\n\nQue unidades (imóveis) a IA pode citar NESTA tentativa, e com que força. Quatro níveis independentes:\n - N1 identidade comprovada: a unidade existe e é da conta do turno (leitura já filtrada por\n `owner_id = turn.tenantId`). Permite descrição neutra. Não prova disponibilidade nem autoriza oferta;\n - N2 disponibilidade comprovada: N1 + período livre lido NESTE turno, para um período determinado;\n - N3 elegível para oferta: N2 + regras do portfólio já aplicadas na leitura (mesma conta e cidade, anúncio ativo,\n link oficial, mínimo de noites, capacidade, gêmeos como uma opção) + evidência efetivamente apresentada ao\n modelo nesta tentativa. Oferta, disponibilidade afirmada e link comercial exigem N3 com período compatível;\n - N4 menção histórica ou comparativa: o nome aparece no histórico da conversa. Não prova identidade na conta,\n disponibilidade nem elegibilidade, e nunca serve para apresentar unidade como opção.\n\nFontes (e SÓ elas): o imóvel do turno (contexto), o fato `ctx:calendario_ocupacao` quando foi ao prompt final,\nos dossiês da composição FINAL, as unidades da conta no mesmo endereço (`ctx:complexo`) e a evidência mínima do\n`query_portfolio` cujos resultados foram ENTREGUES ao modelo nesta tentativa. Nada vem de texto do modelo; texto do\nhóspede ou da equipe só alimenta N4. Item com conta ou imóvel divergente do turno é descartado (contado).\n\nPuro e em memória: um registro por tentativa, nunca gravado nem compartilhado entre conversas, contas ou tentativas.…",
    "source_path": "src/lib/guest-ai/validation/unit-registry.ts",
    "audience": [],
    "content_hash": "c59980c780591197c9feb2923e709253"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/validation/unit-registry.ts:3949",
    "kind": "rule",
    "title": "Regra em unit-registry.ts",
    "content": "Link oficial do PRÓPRIO anúncio exatamente como veio do Dossiê (`link_do_anuncio`), só se ficou registrado no\nprincipal (formato oficial, sem conflito). A exceção de compartilhamento exige o link escrito idêntico a ele.\nNunca vai à auditoria.",
    "source_path": "src/lib/guest-ai/validation/unit-registry.ts",
    "audience": [],
    "content_hash": "fec0f16f01f16db6bcfc1fff52ead6d3"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/validation/unit-registry.ts:4256",
    "kind": "rule",
    "title": "Regra em unit-registry.ts",
    "content": "Turno atual do hóspede, dobrado (`null` = desconhecido). Só para ler a PERGUNTA que a resposta responde na exceção\ndo link próprio (\"Está sim\" depois de \"está disponível?\"). Nunca vai à auditoria nem ao prompt; nunca prova nada.",
    "source_path": "src/lib/guest-ai/validation/unit-registry.ts",
    "audience": [],
    "content_hash": "ad3b3c68d83d6371fc58392f317737a0"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/validation/unit-registry.ts:4536",
    "kind": "rule",
    "title": "Regra em unit-registry.ts",
    "content": "Itens recusados na montagem, por motivo (só contagens). `linkConflict`: um mesmo `/rooms/<id>` reivindicado por\nimóveis diferentes (nenhum dos dois fica com o link: fail-closed, nunca sobrescrita silenciosa).",
    "source_path": "src/lib/guest-ai/validation/unit-registry.ts",
    "audience": [],
    "content_hash": "4b17469ee5cb90b25fd73b2722e91638"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/validation/unit-registry.ts:5966",
    "kind": "rule",
    "title": "Regra em unit-registry.ts",
    "content": "Correção do item 1 (06/12/2026) — link oficial do PRÓPRIO anúncio: o valor da linha `link_do_anuncio` do Dossiê do\nimóvel principal (coluna `properties.airbnb_listing_url`, público \"P\"), e só quando essa linha foi ao prompt FINAL.\nSó IDENTIDADE (N1): nunca cria período, disponibilidade nem oferta. Ausente/`null` ⇒ o principal fica sem link.",
    "source_path": "src/lib/guest-ai/validation/unit-registry.ts",
    "audience": [],
    "content_hash": "203051f1cdb411c3c6c6a56ad3a16592"
  },
  {
    "doc_key": "rule:src/lib/guest-ai/validation/unit-registry.ts:6498",
    "kind": "rule",
    "title": "Regra em unit-registry.ts",
    "content": "Endurecimento da exceção do link próprio (06/12/2026): texto do turno ATUAL do hóspede (as mensagens dele no fim\ndo histórico já carregado, inclusive transcrição de mídia). Ausente/`null`/vazio = contexto desconhecido. Só\nRESTRINGE: nunca prova identidade, disponibilidade nem elegibilidade; só lê a pergunta que a resposta responde.",
    "source_path": "src/lib/guest-ai/validation/unit-registry.ts",
    "audience": [],
    "content_hash": "0c53d2d183409d8af4af07760d438c0b"
  },
  {
    "doc_key": "rule:src/lib/guest-input-sanitizer.ts:0",
    "kind": "rule",
    "title": "Regra em guest-input-sanitizer.ts",
    "content": "SANITIZADOR SEMÂNTICO DA ENTRADA DO HÓSPEDE (Fase 47, 13/12/2026 — defesa contra prompt injection).\n\nPuro e idempotente. Roda na mensagem do hóspede ANTES de ela ser gravada e chegar ao motor conversacional:\n 1. remove o caractere nulo (`\\0`), os demais caracteres de controle C0/C1 (mantém tabulação e quebra de linha),\n o DEL, os marcadores invisíveis de direção do texto (bidi) e o BOM; `\\r\\n`/`\\r` e separadores Unicode\n viram `\\n`;\n 2. neutraliza delimitadores de papel/sistema usados para sequestrar o modelo, trocando os sinais ASCII por\n equivalentes tipográficos inofensivos (o texto continua legível para a equipe, mas deixa de ser o token\n que o modelo reconhece como instrução):\n `<|im_start|>` e afins → `‹|im_start|›`; `[INST]`/`[/INST]`/`[SYS]` → `(INST)`/`(/INST)`/`(SYS)`;\n `<<SYS>>`/`<</SYS>>` → `«SYS»`/`«/SYS»`; etiquetas `<system>`, `</dossies>`… → `‹system›`, `‹/dossies›`;\n rótulo de papel no início da linha (`### System:`, `Assistant:`, `Human:`, `User:`, `Developer:`,\n `Sistema:`, `Assistente:`, `Usuário:`) → `‹System›:` (sem os `#` de título).\nNão interpreta, não bloqueia e não encaminha: só torna o texto literal. A autonomia da IA fica intacta.",
    "source_path": "src/lib/guest-input-sanitizer.ts",
    "audience": [],
    "content_hash": "2f43809b5427384a410ffcca0b78012a"
  },
  {
    "doc_key": "rule:src/lib/guest-memory/contracts.ts:0",
    "kind": "rule",
    "title": "Regra em contracts.ts",
    "content": "MEMÓRIA DO HÓSPEDE · processo pós-checkout — contratos e validação PURA da saída do modelo.\n\nDuas partes que NUNCA se misturam:\n - HOSPITALIDADE (`behavioral_notes`): fatos de hospitalidade e orientações operacionais neutras e cordiais.\n É a única parte que a IA de atendimento recebe.\n - AVALIAÇÃO INTERNA (`internal_assessment`): comunicação, regras e horários, cuidado com o imóvel e\n incidentes. Estritamente privada da equipe humana; a IA de atendimento jamais a recebe.\nRegras de evidência: na estadia, todo item de hospitalidade e toda dimensão avaliada (≠ `sem_dados`)\nprecisa citar ids que EXISTEM no material enviado (`msg:N`, `fato:...`); sem evidência, sai.\nTodo texto devolvido passa pelo guard de segredos; texto que não puder ser saneado com segurança sai.",
    "source_path": "src/lib/guest-memory/contracts.ts",
    "audience": [],
    "content_hash": "5813a33350c84718de39285ad021c7d0"
  },
  {
    "doc_key": "rule:src/lib/guest-memory/prompt.ts:0",
    "kind": "rule",
    "title": "Regra em prompt.ts",
    "content": "MEMÓRIA DO HÓSPEDE · processo pós-checkout — fatos objetivos e montagem do pedido ao modelo (PURO).\n\nFatos de horário são CALCULADOS aqui, pelo sistema (nunca deduzidos pelo modelo): horário oficial no fuso\ndo imóvel × momento em que o cartão de check-in foi confirmado. O checkout confirmado é informado sem\nconclusão de atraso (a confirmação pode ser automática no horário previsto).\nTodo texto livre (mensagens, notas internas, memória anterior) passa pelo guard de segredos antes de sair.",
    "source_path": "src/lib/guest-memory/prompt.ts",
    "audience": [],
    "content_hash": "cceb5b53ac64a7f517aa6817d36e27cb"
  },
  {
    "doc_key": "rule:src/lib/guest-memory/worker.server.ts:0",
    "kind": "rule",
    "title": "Regra em worker.server.ts",
    "content": "MEMÓRIA DO HÓSPEDE · processo ASSÍNCRONO pós-checkout (diretriz do titular, 06/11/2026; revisão de 30/11/2026).\n\nQUANDO: a estadia fica PRONTA às 23h do dia do check-out, no fuso do imóvel (sem fuso conhecido, Brasília).\nO relógio do banco chama esta rotina a cada 5 minutos (migration `20261130233000_guest_memory_schedule.sql`);\ncada execução processa o que estiver pronto e a seguinte continua de onde parou, até a fila zerar. Sem nada\npronto, a execução termina sem chamar o modelo e sem custo.\n\nCada execução:\n 1. FAIL-CLOSED: só executa com `GUEST_MEMORY_WORKER=on` (exatamente); validado antes de qualquer consulta;\n 2. lista estadias no escopo (reserva da Channex, check-out confirmado, IA do imóvel ligada, estadia dentro de\n um período com a IA ligada) e separa as que já estão prontas;\n 3. processa até 10 estadias AO MESMO TEMPO; cada uma é ADQUIRIDA de forma exclusiva e atômica\n (`guest_ai_claim_stay_memory`), então execuções sobrepostas nunca processam a mesma estadia;\n 4. lê a conversa da reserva SÓ dentro dos períodos com a IA ligada (as 400 mensagens mais recentes);\n 5. o BANCO liga a estadia ao perfil do titular: este processo não informa conta, identidade nem perfil;\n 6. no máximo UMA chamada ao modelo por estadia em cada tentativa (sem repetição automática). O custo é só o do\n orçamento existente (livro financeiro, origem `guest_memory.stay_summary`);\n 7. grava e conclui na mesma transação, com `behavioral_notes` (hospitalidade) e `internal_assessment`\n (só equipe) separados.…",
    "source_path": "src/lib/guest-memory/worker.server.ts",
    "audience": [],
    "content_hash": "502c360023e0d726571f9f233731296f"
  },
  {
    "doc_key": "rule:src/lib/guest-memory/worker.server.ts:12028",
    "kind": "rule",
    "title": "Regra em worker.server.ts",
    "content": "Reserva sem identificador do hóspede (payload mascarado pela Channex desde 16/11/2026): busca pelo proxy e grava.\n`found` ⇒ o vínculo pode ser refeito; `absent` ⇒ o Airbnb não tem identificador (definitivo); `error` ⇒ instável.",
    "source_path": "src/lib/guest-memory/worker.server.ts",
    "audience": [],
    "content_hash": "5516881c3cc7189bc417416e8577c117"
  },
  {
    "doc_key": "rule:src/lib/guest-memory/worker.server.ts:12574",
    "kind": "rule",
    "title": "Regra em worker.server.ts",
    "content": "Entrega um alerta à equipe do SaaS (push aos administradores + registro em `ai_alerts`), no máximo um por tipo\na cada 6 h. Devolve se entregou. Só códigos e contagens: nunca conteúdo.",
    "source_path": "src/lib/guest-memory/worker.server.ts",
    "audience": [],
    "content_hash": "c9c960aafdee92349449188573c50f4e"
  },
  {
    "doc_key": "rule:src/lib/guest-memory/worker.server.ts:13365",
    "kind": "rule",
    "title": "Regra em worker.server.ts",
    "content": "Aprendizado contínuo (10/11/2026): depois que a memória da estadia é GRAVADA (uma vez por estadia, pela\nposse exclusiva), aciona o extrator de aprendizado com a conversa. O que ele registra e como entra em uso é\nregra do módulo de aprendizado (`src/lib/guest-ai-learning/`), não deste processo. Falha aqui nunca afeta a memória.",
    "source_path": "src/lib/guest-memory/worker.server.ts",
    "audience": [],
    "content_hash": "a606dd4c3c99475c77c850e90c804496"
  },
  {
    "doc_key": "rule:src/lib/guest-pass.server.ts:0",
    "kind": "rule",
    "title": "Regra em guest-pass.server.ts",
    "content": "PASSE DE IDENTIFICAÇÃO (25/09/2026 — pedido do cliente: IA paga só para\nquem se identificou).\n\nToken assinado (HMAC-SHA256) emitido pelo servidor quando:\n - \"guide:<propertyId>\": o hóspede informou nome (e, nos guias com código\n de reserva, um código válido);\n - \"landing\": o visitante deixou nome e contato no formulário do site.\nNada no navegador consegue fabricar um passe sem o segredo.",
    "source_path": "src/lib/guest-pass.server.ts",
    "audience": [],
    "content_hash": "203b64374009af03bac28c41f0c3ab3e"
  },
  {
    "doc_key": "rule:src/lib/guest-push-client.ts:0",
    "kind": "rule",
    "title": "Regra em guest-push-client.ts",
    "content": "A INSCRIÇÃO DE PUSH DO HÓSPEDE — um lugar só (11/09/2026).\n\nO passo a passo (buscar a chave VAPID, registrar o service worker, pedir a\npermissão, assinar, mandar ao servidor) vivia dentro de\n`GuestNotificationsPrompt`. Com o pedido de 11/09 — oferecer as notificações\nno fim do formulário de primeiro acesso, e não só depois da primeira\nmensagem no chat — ele precisaria existir em dois componentes. Duas cópias\nde um fluxo de cinco etapas não ficam iguais por muito tempo; é o mesmo tipo\nde divergência que deixou o WhatsApp cego para áudio por semanas.\n\nO QUE ESTE ARQUIVO NÃO FAZ, e é importante: forçar. Permissão de navegador\nnão se força, se pede — uma vez. Um \"Bloquear\" é definitivo até a pessoa ir\nnas configurações do site. Por isso quem chama daqui deve ter perguntado\nantes, com a própria interface (\"pergunta macia\"), e só chamar quando a\nresposta for sim.",
    "source_path": "src/lib/guest-push-client.ts",
    "audience": [],
    "content_hash": "818be8a9a49897740c22ab2a7f7809ab"
  },
  {
    "doc_key": "rule:src/lib/guide-context.server.ts:0",
    "kind": "rule",
    "title": "Regra em guide-context.server.ts",
    "content": "CONTEXTO DO ITEM CLICADO NA PÁGINA PRINCIPAL DO GUIA (Pilar 4) — conferido no servidor antes de gravar.\n\nSó os eventos da página principal (\"O que rola na cidade\") abrem o chat com contexto; o Explorar não abre o\nchat (auditoria do PR #10, 07/11/2026: tocar no card continua abrindo o Google Maps).\n\nO guia manda só o TIPO e o ID do evento. Nada do que o aparelho manda como nome ou categoria é gravado: o\nservidor localiza o evento na edição vigente da cidade DESTE imóvel (mesma janela do feed) e grava o título e\na categoria oficiais. Evento inexistente, de outra cidade, vencido ou id fora do formato ⇒ nada é gravado (a\nmensagem segue normal, sem contexto). Nunca lança.",
    "source_path": "src/lib/guide-context.server.ts",
    "audience": [],
    "content_hash": "c9be3b69c03d0e0c22eac82894d94057"
  },
  {
    "doc_key": "rule:src/lib/handoff-authz.server.ts:0",
    "kind": "rule",
    "title": "Regra em handoff-authz.server.ts",
    "content": "HANDOFF LIFECYCLE C0 (07/12/2026, contenção de segurança): quem pode RECEBER uma conversa transferida.\n\nAntes, `transferHandoffConversation` gravava `assigned_to = toUserId` sem conferir nada sobre o destinatário: um\nusuário de outra conta, um membro inativo ou um membro sem `chat_respond` podia virar o responsável. Aqui a regra\nespelha, pelo service role, as mesmas funções SQL que decidem o acesso no banco (`is_account_member`,\n`member_can_see_property`, `has_member_permission`, conferidas em produção em 07/12/2026):\n\n · o titular da conta (dono do imóvel) sempre pode receber;\n · fora ele, só membro ATIVO da MESMA conta (`account_members.owner_id` = dono do imóvel);\n · que enxergue o imóvel da conversa (`all_properties` ou atribuição ativa em `property_assignments`);\n · e que tenha `chat_respond` concedido explicitamente (sem linha = sem permissão, como no banco).\n\nFalha de consulta = recusa (falha fechada). Só servidor: usa o client de serviço recebido por parâmetro.",
    "source_path": "src/lib/handoff-authz.server.ts",
    "audience": [],
    "content_hash": "f477873410814ed98df593ce4be4df0d"
  },
  {
    "doc_key": "rule:src/lib/handoff-chat-status.ts:2566",
    "kind": "rule",
    "title": "Regra em handoff-chat-status.ts",
    "content": "Datas da reserva com que o hóspede entrou no guia (código validado). Usadas no guia/WhatsApp\n quando o cruzamento com a reserva oficial não achou a linha (ex.: conversas antigas, sem vínculo).",
    "source_path": "src/lib/handoff-chat-status.ts",
    "audience": [],
    "content_hash": "dd75463b988b1bbfa60b084c00a6cca6"
  },
  {
    "doc_key": "rule:src/lib/handoff-send.server.ts:0",
    "kind": "rule",
    "title": "Regra em handoff-send.server.ts",
    "content": "NÚCLEO ÚNICO de envio humano (chat do guia e Airbnb) — o corpo de `sendHandoffMessage`, só servidor.\nFica fora de `handoff.functions.ts` porque aquele arquivo também é importado pelo cliente (stubs das server\nfunctions): uma função exportada lá carregaria `client.server`/`channex-messages.server` para o bundle do\nnavegador. `sendHandoffMessage` o carrega por import dinâmico.",
    "source_path": "src/lib/handoff-send.server.ts",
    "audience": [],
    "content_hash": "90dafa9e048b443e492b3ce2b1808546"
  },
  {
    "doc_key": "rule:src/lib/handoff-stay.ts:0",
    "kind": "rule",
    "title": "Regra em handoff-stay.ts",
    "content": "CABEÇALHO DA CONVERSA (11/11/2026): a reserva vem do VÍNCULO da própria conversa (`reservation_id`), o mesmo que a\nIA usa. Nome/thread só entram quando não há vínculo. Puro (sem rede) para valer na lista e no cabeçalho.",
    "source_path": "src/lib/handoff-stay.ts",
    "audience": [],
    "content_hash": "e2000eeb6cae1531cc3302f8fc14ddc3"
  },
  {
    "doc_key": "rule:src/lib/host-milestone/host-milestone.server.ts:0",
    "kind": "rule",
    "title": "Regra em host-milestone.server.ts",
    "content": "Mensagem do ANFITRIÃO/equipe (ou programada) no chat do Airbnb ⇒ a IA lê o CONTEXTO e, se a mensagem\natesta que o hóspede já entrou ou já saiu, dá a baixa pela MESMA rotina do painel (`applyOpsAction` →\n`runAdvanceArrival`, origem \"ai\"). Sem lista de frases: o modelo interpreta; `decide.ts` aplica as travas\n(reserva vinculada pelo código, dia certo no fuso do imóvel, card ainda pendente). Nunca lança.\nRespeita `GUEST_AI_OPS_MODE` (off desliga; shadow só registra em log).",
    "source_path": "src/lib/host-milestone/host-milestone.server.ts",
    "audience": [],
    "content_hash": "a0f8f6e0aae66c41e92901044483c586"
  },
  {
    "doc_key": "rule:src/lib/ical-blocks.server.ts:0",
    "kind": "rule",
    "title": "Regra em ical-blocks.server.ts",
    "content": "\"Importar bloqueios manuais\" da janela \"Finalize a ativação\": lê o iCal do anúncio e grava cada\nbloqueio (não as reservas, que chegam pela API) como bloqueio manual do imóvel — gêmeos inclusos,\npois compartilham o imóvel — e guarda o link para a carga inicial da unidade ainda não mapeada.",
    "source_path": "src/lib/ical-blocks.server.ts",
    "audience": [],
    "content_hash": "ec058cac913865a09fce1f4479d96bf5"
  },
  {
    "doc_key": "rule:src/lib/listing-writeback.ts:1833",
    "kind": "rule",
    "title": "Regra em listing-writeback.ts",
    "content": "Tarefas de saída do anúncio (Fase 46), uma linha por tarefa como aparecem no Dossiê. Não é configuração do rate\nplan: vai pela ação `update_checkout_tasks` da Channex (`pushCheckoutTasks`), não por `buildWriteback`.",
    "source_path": "src/lib/listing-writeback.ts",
    "audience": [],
    "content_hash": "f42977f6d683765dccc04e5c6693be2d"
  },
  {
    "doc_key": "rule:src/lib/llm/gateway.server.ts:0",
    "kind": "rule",
    "title": "Regra em gateway.server.ts",
    "content": "Camada única de acesso ao Lovable AI Gateway, usada por funcionalidades\nCONVENCIONAIS do SaaS (tradução, City Pulse, dica do dia, documentos,\ncontratos, transcrição) e pelo Assistente do Painel (`src/lib/assistant/`).\n\nIsola o transporte (chat completions vs Responses API), o streaming e o\nround-trip de tool calling. Nenhum outro arquivo deve chamar o gateway\ndiretamente. NÃO faz parte da IA de atendimento ao hóspede (removida em\n01/11/2026); a nova arquitetura de atendimento não deve nascer daqui.\n\nCUSTO (Etapa Financeira 1): toda chamada declara a origem do custo (`cost`) e sai por `meteredFetch`, que abre\ncada tentativa HTTP no livro de custos antes da rede e a liquida com o consumo informado. Sem registro, não sai.",
    "source_path": "src/lib/llm/gateway.server.ts",
    "audience": [],
    "content_hash": "a2079cd92917e1f8da3984e5d9109c09"
  },
  {
    "doc_key": "rule:src/lib/llm/gateway.server.ts:15067",
    "kind": "rule",
    "title": "Regra em gateway.server.ts",
    "content": "Recebe o texto da resposta conforme ele é escrito, para a interface poder\nmostrar em vez de esperar. Ver `postResponses`.\n\nO agente pode dar VÁRIAS voltas (uma por rodada de ferramentas), e cada\nvolta pode escrever texto. Por isso vem junto o número do passo: quem\nescuta descarta o que veio de um passo anterior quando um novo começa a\nescrever — senão o preâmbulo de uma rodada intermediária ficaria colado na\nresposta final.",
    "source_path": "src/lib/llm/gateway.server.ts",
    "audience": [],
    "content_hash": "0500caf69496790cae2bb38de2112e6c"
  },
  {
    "doc_key": "rule:src/lib/llm/models.ts:0",
    "kind": "rule",
    "title": "Regra em models.ts",
    "content": "Registro central de modelos do Lovable AI Gateway usados pelo ConciergeIA.\n\nCobre as funcionalidades CONVENCIONAIS do SaaS (tradução de mensagens no\nAtendimento, City Pulse do guia, dica do dia, leitura de documentos do\nhóspede, extração de contratos, curadoria de recomendações, embeddings do\nconhecimento do sistema) e o Assistente do Painel (`internal`).\n\nNÃO é a arquitetura de IA de atendimento ao hóspede: aquela implementação\nfoi removida em 01/11/2026 e será reconstruída do zero. Toda escolha de\nmodelo continua passando por aqui.",
    "source_path": "src/lib/llm/models.ts",
    "audience": [],
    "content_hash": "8d2e817c03f3884250bc93f41e5cd028"
  },
  {
    "doc_key": "rule:src/lib/llm/models.ts:1337",
    "kind": "rule",
    "title": "Regra em models.ts",
    "content": "Assistente do Painel — o concierge interno dos operadores.\n\nPrecisa ser um modelo OpenAI: é o único caminho de tool calling nesta\narquitetura (`runAgent` fala com a Responses API), e o assistente depende\nde ferramentas tanto para ler a operação quanto para montar uma ação.",
    "source_path": "src/lib/llm/models.ts",
    "audience": [],
    "content_hash": "0e9919e7aee3cc703a94e957c19fc372"
  },
  {
    "doc_key": "rule:src/lib/llm/transcribe.server.ts:0",
    "kind": "rule",
    "title": "Regra em transcribe.server.ts",
    "content": "Transcrição de áudio — uma implementação para todas as IAs do produto.\n\nPedido explícito (07/09/2026): \"para todo áudio enviado para a IA, seja pelo\nhóspede, seja por um usuário, ela deve transcrever automaticamente e\nresponder com base em sua compreensão\".\n\nIsso é uma REGRA DA CASA aplicada em código, não só em prompt: falar tem que\nvaler o mesmo que digitar, nos dois chats. O áudio vira texto e segue pelo\ncaminho normal da conversa — com o mesmo contexto, as mesmas ferramentas e,\nno painel, o mesmo cartão de confirmação antes de gravar qualquer coisa.\nNenhuma das duas IAs tem um \"modo áudio\" com regras próprias.\n\nAntes desta unificação a transcrição existia solta em property-details, e o\náudio do hóspede não era transcrito em lugar nenhum — a IA recebia uma\nmensagem vazia com um anexo e literalmente não sabia o que tinha sido dito.",
    "source_path": "src/lib/llm/transcribe.server.ts",
    "audience": [],
    "content_hash": "70266f89178604a5d61ad21edef12790"
  },
  {
    "doc_key": "rule:src/lib/manual-blocks.server.ts:0",
    "kind": "rule",
    "title": "Regra em manual-blocks.server.ts",
    "content": "Bloqueios manuais de calendário feitos no ConciergeIA (100% API, sem iCal).\n\nUm bloqueio é uma linha em `property_reservations` com `source = 'manual'`\ne `status = 'blocked'`. Ao criar/remover, recalculamos a disponibilidade\nreal de TODOS os anúncios ligados ao imóvel (inclusive gêmeos) e enviamos\nvia outbox ARI da Channex — Airbnb e PriceLabs fecham/reabrem juntos.\nImóveis ainda não conectados à Channex só guardam o bloqueio localmente.",
    "source_path": "src/lib/manual-blocks.server.ts",
    "audience": [],
    "content_hash": "225394af9ed4856a6502e0a46770f3b4"
  },
  {
    "doc_key": "rule:src/lib/manual-cleaning.functions.ts:14453",
    "kind": "rule",
    "title": "Regra em manual-cleaning.functions.ts",
    "content": "`ask` (padrão): se a reserva já tem limpeza, não grava e devolve o aviso.\n`add`: soma (cria a extra). `replace`: troca prestador e valor da que existe.",
    "source_path": "src/lib/manual-cleaning.functions.ts",
    "audience": [],
    "content_hash": "2ec5e158cabeaba04d6528f5aa34628b"
  },
  {
    "doc_key": "rule:src/lib/manual-cleaning.functions.ts:5711",
    "kind": "rule",
    "title": "Regra em manual-cleaning.functions.ts",
    "content": "Trilha de SERVIÇO (Manutenção, Danos, Outro e as criadas pelo\nusuário): a lista de reservas não se limita ao check-out até hoje —\nserviço pode ser de uma estadia em curso ou próxima (ex.: check-in\npresencial).",
    "source_path": "src/lib/manual-cleaning.functions.ts",
    "audience": [],
    "content_hash": "711a50d349dc5c31eb3971c6ad620ec7"
  },
  {
    "doc_key": "rule:src/lib/media-upload.ts:0",
    "kind": "rule",
    "title": "Regra em media-upload.ts",
    "content": "ENVIO DE MÍDIA QUE NÃO TRAVA (11/09/2026).\n\n\"ela subiu os arquivos, mas o botão registrar ficou carregando sem ser\n liberado para publicar a situação\"\n\nO envio antes era `supabase.storage.upload()` e ponto. Três problemas, e os\ntrês apareceram no mesmo dia:\n\n 1. NÃO TEM PRAZO. O `fetch` por baixo não leva `AbortSignal` nem timeout —\n a opção nem existe no `FileOptions` da biblioteca. Quando o Android\n congela a aba no meio de um vídeo de 30-55 MB, a promessa não resolve\n NEM rejeita. O `await` fica pendurado para sempre, `saving` nunca volta\n a ser falso e a pessoa fica presa com o botão girando — sem poder nem\n descartar, porque \"Descartar\" também depende de `saving`.\n\n 2. NÃO TEM CANCELAMENTO. Sem `abort()`, a única saída era recarregar a\n página — e aí perdia o texto e as mídias junto.\n\n 3. NÃO MOSTRA NADA. Um vídeo de 40 MB em rede móvel leva minutos. Sem\n porcentagem, \"está indo\" e \"travou\" são a mesma tela. Quem está no\n imóvel troca de aplicativo, e aí trava de verdade.\n\nPor isso aqui é XMLHttpRequest e não `fetch`: é o único jeito no navegador\nde ter, ao mesmo tempo, PROGRESSO DE ENVIO, cancelamento e um cão de guarda\nde travamento. O endereço é a própria API de armazenamento do Supabase, com\no token da pessoa — as mesmas políticas de acesso do bucket continuam\nvalendo, nada é afrouxado aqui.\n\nO CÃO DE GUARDA não é um prazo total (um vídeo grande em rede ruim\nlegitimamente demora). Ele mede SILÊNCIO: se passarem 45 segundos sem\nnenhum byte novo sair, a conexão morreu — corta e tenta de novo.",
    "source_path": "src/lib/media-upload.ts",
    "audience": [],
    "content_hash": "2c80948e6babbc85eb5236de1a5124ab"
  },
  {
    "doc_key": "rule:src/lib/offline/service-draft.ts:0",
    "kind": "rule",
    "title": "Regra em service-draft.ts",
    "content": "RASCUNHO DO \"NOVO SERVIÇO\", GUARDADO NO APARELHO (23/10/2026).\n\nA trilha do serviço (vínculo, imóvel/reserva, prestador, data e, por último,\ntítulo, valor, descrição e mídias) guarda tudo em estado de tela: fechar a\njanela por engano, recarregar a página ou o app reiniciar levava junto o que\na pessoa já tinha respondido. Agora cada resposta cai aqui (IndexedDB, que\naceita Blob de foto/vídeo), uma chave por SITUAÇÃO (Manutenção, Danos…), e a\ntrilha volta de onde parou. Some ao criar o serviço e em 48 horas — rascunho\nvelho é pior que nenhum (mesma regra do rascunho da situação).",
    "source_path": "src/lib/offline/service-draft.ts",
    "audience": [],
    "content_hash": "c8d3cab3d22e580e3b4b051a4335c264"
  },
  {
    "doc_key": "rule:src/lib/offline/situation-draft.ts:0",
    "kind": "rule",
    "title": "Regra em situation-draft.ts",
    "content": "O RASCUNHO DA SITUAÇÃO, GUARDADO NO APARELHO (11/09/2026).\n\nIsto é o que teria salvado a gravação perdida às 13:45. A folha estava\naberta, com um vídeo de auditoria dentro, quando o app reiniciou sozinho\n(ver `_authenticated/route.tsx`) — e levou o vídeo e o texto junto. Ela\nrefilmou tudo.\n\nAgora cada mudança na folha cai aqui, com os ARQUIVOS. Blob de vídeo em\nIndexedDB é gravação direta, sem conversão: os mesmos 40 MB que em\nlocalStorage nem caberiam, e que virariam 53 MB de base64 se coubessem.\n\nUma chave por ALVO (imóvel + reserva), não uma global: duas situações de\nimóveis diferentes não podem se atropelar, e é normal a pessoa abrir uma,\nser interrompida, e voltar depois de passar em outro apartamento.\n\nSome sozinho em 48 horas e ao sair da conta. Rascunho velho é pior que\nrascunho nenhum — ninguém quer retomar a pia de anteontem.",
    "source_path": "src/lib/offline/situation-draft.ts",
    "audience": [],
    "content_hash": "f7b701acaa7291fef69903e82422f4d6"
  },
  {
    "doc_key": "rule:src/lib/offline/situation-outbox.ts:0",
    "kind": "rule",
    "title": "Regra em situation-outbox.ts",
    "content": "FILA DE ENVIO DE SITUAÇÕES GUARDADA NO APARELHO (18/10/2026).\n\nPor quê: em 4G a criação da situação chegou a levar >60 s; a tela mostrava\n\"o servidor demorou demais\", a pessoa saía do app e a foto nunca subia.\n\nAgora \"Registrar situação\" só GRAVA no aparelho (IndexedDB, com os arquivos)\ne fecha. Esta fila envia em segundo plano e:\n · nunca perde nada: o trabalho só some do aparelho quando tudo chegou — e\n nunca por idade. Se o armazenamento do aparelho falhar, fica guardado em\n memória e continua sendo enviado (mesmo modelo da fila de \"Finalizar Limpeza\");\n · retoma sozinha ao voltar para o app, ao voltar a internet, ao reabrir\n o navegador e a cada 30 s;\n · é idempotente: o ID da situação nasce no aparelho e cada arquivo tem\n caminho fixo, então repetir nunca duplica registro nem arquivo.\n\nABA SERVIÇOS (23/10/2026): a janela \"Sobre o que é a situação?\" escolhe a\nsituação ANTES de abrir a folha de registro. Em vez de abrir um canal novo\nentre as duas, a escolha fica \"armada\" aqui (`armarSituacao`) e o primeiro\ntrabalho gravado para aquele imóvel a leva — vai dentro do próprio trabalho\nguardado no aparelho, então sobrevive a queda de rede e a reabertura do app.",
    "source_path": "src/lib/offline/situation-outbox.ts",
    "audience": [],
    "content_hash": "21c2f471791212f33f4c66a1e67a9894"
  },
  {
    "doc_key": "rule:src/lib/offline/stage-outbox.ts:0",
    "kind": "rule",
    "title": "Regra em stage-outbox.ts",
    "content": "FILA DE AVANÇOS DE ETAPA GUARDADA NO APARELHO (25/10/2026; universal desde 08/12/2026).\n\nPor quê: avançar um card dependia da internet nos segundos seguintes ao\ntoque. Em 4G oscilando o pedido morria, o card sumia só na tela de quem\nclicou e voltava depois — os demais nunca viam a etapa concluída. Até\n08/12/2026 só \"Finalizar Limpeza\" passava por aqui; agora TODA transição do\ncard (check-in confirmado, check-out confirmado, liberado à limpeza,\nlimpeza concluída e \"Limpeza não será realizada\") passa.\n\nO toque GRAVA o avanço no aparelho (IndexedDB) e esta fila entrega ao\nservidor com retentativa: ao abrir o painel, ao voltar a internet, ao voltar\npara a aba e a cada 15 s. O trabalho só some do aparelho quando o servidor\nconfirma. Enquanto pendente, as listas recebem o efeito do avanço por cima\ndo que o servidor devolve (`aplicarPendentes`), para o card não \"voltar\".\n\nChave: card + etapa de origem (`chaveEtapa`). Dois toques seguidos no mesmo\ncard (check-in e logo check-out) são DOIS trabalhos e saem na ordem em que\nforam feitos; uma falha transitória interrompe a rodada para a ordem nunca\nse inverter (um check-in não chega antes da limpeza que o libera).\n\nIdempotente no servidor (`alreadyAdvanced` em `runAdvanceArrival`): uma\netapa já concluída nunca é reescrita, então o reenvio depois de um sucesso\nsó devolve `alreadyDone` — nunca avança duas etapas.\n\nRecusa definitiva (sem permissão, card inexistente, trava do imóvel) sai da\nfila na hora e avisa; ela não fica retentando.…",
    "source_path": "src/lib/offline/stage-outbox.ts",
    "audience": [],
    "content_hash": "00fee430115af470b44614dc682c85a4"
  },
  {
    "doc_key": "rule:src/lib/offline/sw-register.ts:2364",
    "kind": "rule",
    "title": "Regra em sw-register.ts",
    "content": "A CORRIDA QUE PRECISAVA SER ELIMINADA (11/09/2026).\n\nO registro do cache acontece no boot; o registro do push acontece quando a\npessoa toca em \"Ativar\". Normalmente há segundos entre um e outro — MENOS no\nprimeiro acesso do hóspede, onde a tela de notificações aparece logo na\nabertura. Se as duas chamadas se cruzarem e a do cache resolver por último,\no script que fica valendo no escopo é o `sw-cache.js`, que não tem tratador\nde `push`: a inscrição existiria e nenhuma notificação chegaria. Silencioso,\nintermitente e quase impossível de reproduzir.\n\nPor isso quem vai registrar push ESPERA o registro do cache terminar. Os\ndois fluxos de push chamam isto antes de `register()`.",
    "source_path": "src/lib/offline/sw-register.ts",
    "audience": [],
    "content_hash": "117645ff95ca0b14462c4a64b68c8157"
  },
  {
    "doc_key": "rule:src/lib/offline/sw-register.ts:3896",
    "kind": "rule",
    "title": "Regra em sw-register.ts",
    "content": "TROCA DE VERSÃO DO SERVICE WORKER (08/12/2026).\n\nQuando um service worker novo assume (`controllerchange`) ou avisa que\nentrou no comando (`ci-nova-versao-publicada`, enviado no `activate` de\n`sw-cache.js`), a página recarrega uma vez — senão ela seguiria rodando o\nJavaScript antigo sob o worker novo.\n\nCuidados:\n - Só recarrega se a página JÁ estava sob um service worker ao abrir. Na\n primeira instalação o `clients.claim()` também dispara `controllerchange`,\n e recarregar aí seria uma recarga inútil logo no primeiro acesso.\n - Uma recarga por página (`recarregando`), nunca em laço.\n - Com a aba em segundo plano, espera ela voltar a ficar visível.\nComplementa (não substitui) `useAppVersionWatcher` (`src/lib/app-version.ts`),\nque compara a build do servidor e purga o HTML/arquivos guardados: o worker\nsó muda quando os bytes de `public/sw-*.js` mudam, a build muda a cada deploy.",
    "source_path": "src/lib/offline/sw-register.ts",
    "audience": [],
    "content_hash": "edbcb77a965dad9d1d647afae46b422c"
  },
  {
    "doc_key": "rule:src/lib/onboarding.functions.ts:56",
    "kind": "rule",
    "title": "Regra em onboarding.functions.ts",
    "content": "PASSO A PASSO DO NOVO ASSINANTE (board da jornada, quadros 2.4 a 9.2; titular, 13/12/2026).\n\nFunções de servidor da jornada. Todas agem só na conta do PRÓPRIO titular: a jornada existe enquanto a\nconta não tem assinatura (sem anúncio ativo), e membros de equipe nunca passam por ela.",
    "source_path": "src/lib/onboarding.functions.ts",
    "audience": [],
    "content_hash": "d9e8e0adb7d7e701992e4594edb5e9fe"
  },
  {
    "doc_key": "rule:src/lib/onboarding.server.ts:56",
    "kind": "rule",
    "title": "Regra em onboarding.server.ts",
    "content": "PASSO A PASSO DO NOVO ASSINANTE (board da jornada 1.1 → 9.2, 13/12/2026): leituras do servidor.\n\nO passo em que a pessoa está NUNCA é guardado à parte: sai do estado real da conta (dados pessoais,\nempresa, cartão, contas do Airbnb, anúncios importados, conexões do modo Full e checklist de cada imóvel).\nAssim o sistema sempre reabre no passo em que o cliente parou, em qualquer aparelho.",
    "source_path": "src/lib/onboarding.server.ts",
    "audience": [],
    "content_hash": "b4ab0d94532bca6b3e483fec89abe0e0"
  },
  {
    "doc_key": "rule:src/lib/permissions/feature.access.ts:1318",
    "kind": "rule",
    "title": "Regra em feature.access.ts",
    "content": "Valida Plano → Funcionalidade disponível.\n\nEnquanto a feature não estiver declarada no registry, a decisão é\npermissiva por design: esta fase não pode restringir nada.",
    "source_path": "src/lib/permissions/feature.access.ts",
    "audience": [],
    "content_hash": "89a84c8fa64a17190855966437902617"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.access.functions.ts:633",
    "kind": "rule",
    "title": "Regra em permission.access.functions.ts",
    "content": "Empresa ATIVA no painel (a que a pessoa está vendo). Sem ela, a decisão\nsaía sempre da empresa mais antiga do vínculo — e quem pertence a mais de\numa empresa levava \"Você não tem acesso\" na empresa nova, mesmo liberado.",
    "source_path": "src/lib/permissions/permission.access.functions.ts",
    "audience": [],
    "content_hash": "0e6d7a4e707c4db0527b92e3646d5f0e"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.areas.ts:0",
    "kind": "rule",
    "title": "Regra em permission.areas.ts",
    "content": "Áreas exibidas na página de Permissões — derivadas DIRETAMENTE do catálogo.\n\nCategoria = página do menu lateral (PAGE)\nSubcategoria = aba/subpágina (TAB | SUBPAGE)\nAtividade = ação dentro da aba (RESOURCE | SECTION | FIELD)\n\nNão existe lista paralela: mexer no catálogo muda esta tela automaticamente.",
    "source_path": "src/lib/permissions/permission.areas.ts",
    "audience": [],
    "content_hash": "8f8d10d1ca73b80d8f5f10a8b1f30938"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.bootstrap.ts:0",
    "kind": "rule",
    "title": "Regra em permission.bootstrap.ts",
    "content": "Permission Bootstrap — carrega o catálogo e o auto discovery no Registry.\n\nFASE 2: catalogação apenas. Executar o bootstrap não altera nenhuma\npermissão vigente, nenhum menu e nenhum fluxo — ele só popula a árvore\nem memória (e, quando sincronizado, a tabela `permission_nodes`).",
    "source_path": "src/lib/permissions/permission.bootstrap.ts",
    "audience": [],
    "content_hash": "20c24c23cb58ddcccda8cca7c7e1d05f"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.catalog.ts:0",
    "kind": "rule",
    "title": "Regra em permission.catalog.ts",
    "content": "Permission Catalog — árvore ÚNICA de permissões do ConciergeIA.\n\nREGRA ESTRUTURAL (definida pelo produto):\n 1. CATEGORIA = cada página do menu lateral esquerdo do SaaS\n (menu da conta do cliente `tenant.*` e menu Admin SaaS `admin.*`).\n 2. SUBCATEGORIA = cada aba existente dentro daquela página.\n 3. ATIVIDADE = cada ação possível dentro da aba (kanban, criar, editar,\n excluir, sincronizar, etc.).\n\nNada além disto entra na árvore. Rotas descobertas automaticamente pelo\nscanner ficam ocultas (apenas diagnóstico).",
    "source_path": "src/lib/permissions/permission.catalog.ts",
    "audience": [],
    "content_hash": "fec1d5a2139fe845aa1906a3b47a66f8"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.center.server.ts:0",
    "kind": "rule",
    "title": "Regra em permission.center.server.ts",
    "content": "Permission Center (FASE 4.2) — camada de leitura do centro administrativo\n\"Equipe e Permissões\".\n\nREGRAS DESTA FASE:\n - Nenhuma regra de autorização é criada, alterada ou reimplementada aqui.\n - Toda decisão vem de `permission.guard.server.ts` (via `checkAccess`, que\n respeita o modo de enforcement do tenant).\n - Somente leitura: nada é gravado, nenhum novo tipo de permissão é criado.",
    "source_path": "src/lib/permissions/permission.center.server.ts",
    "audience": [],
    "content_hash": "54b65db9a288ba30187b056afb7cf2a9"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.enforce.server.ts:0",
    "kind": "rule",
    "title": "Regra em permission.enforce.server.ts",
    "content": "Permission Enforcement Layer (FASE 3.7).\n\nCamada ÚNICA de aplicação das decisões produzidas pelo\n`permission.guard.server.ts`. Nenhuma validação paralela é criada aqui:\ntoda decisão continua vindo de `can()` / `evaluateWithSnapshot()`.\n\nModos de aplicação\n------------------\nO ConciergeIA ainda opera com o modelo legado (owner + account_members +\nmember_permissions). Para preservar 100% dos fluxos atuais, o enforcement\nroda em modo \"progressivo\":\n\n - OWNER / ADMIN_SAAS / SYSTEM / CRON → sempre autorizados (regra imutável).\n - Sujeito revogado ou pendente → SEMPRE bloqueado.\n - Tenant que já possui atribuições na nova árvore → decisão do guard vale.\n - Tenant SEM nenhuma atribuição (ainda não migrado) → a decisão negativa é\n registrada no diagnóstico (shadow) e a operação segue, exatamente como\n hoje. Assim nenhuma conta perde acesso antes da migração da Fase 4.\n\nA troca para o modo estrito é apenas uma constante (`ENFORCEMENT_MODE`).",
    "source_path": "src/lib/permissions/permission.enforce.server.ts",
    "audience": [],
    "content_hash": "2b31fe5d984d0e0b810bfda9ebe57a82"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.engine.ts:0",
    "kind": "rule",
    "title": "Regra em permission.engine.ts",
    "content": "Permission Engine — avaliação pura (sem I/O, sem banco, sem telas).\n\nFASE 1: implementado e testável, porém NÃO conectado a nenhuma rota,\npágina ou fluxo existente.",
    "source_path": "src/lib/permissions/permission.engine.ts",
    "audience": [],
    "content_hash": "b9520c99460a0b3ee517a8978ccf9449"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.features.ts:0",
    "kind": "rule",
    "title": "Regra em permission.features.ts",
    "content": "Permission Features — declaração das funcionalidades comercializáveis.\n\nPlano único (06/11/2026): toda funcionalidade é liberada pela assinatura ativa do\nConciergeIA (cobrança por anúncio). Serve para o gating automático da árvore de permissões;\na autorização real continua no `plan-guard.server.ts`.",
    "source_path": "src/lib/permissions/permission.features.ts",
    "audience": [],
    "content_hash": "3310b48e006d8fcd6c6255e2f3b31f6f"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.guard.server.ts:0",
    "kind": "rule",
    "title": "Regra em permission.guard.server.ts",
    "content": "Authorization Runtime Engine (FASE 3.6) — ponto ÚNICO de validação.\n\nModelo:\n Subject → Roles / Direct Grants → Permissions → Scope Resolution\n → Resource Validation → Decision\n\nToda decisão é padronizada (nunca apenas true/false) e toda negação é\nregistrada em um log interno para diagnóstico.\n\nNADA aqui está conectado a rotas, telas, menus ou papéis atuais.",
    "source_path": "src/lib/permissions/permission.guard.server.ts",
    "audience": [],
    "content_hash": "d141da89fd01da0800924736663c5699"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.guardian.ts:0",
    "kind": "rule",
    "title": "Regra em permission.guardian.ts",
    "content": "Lovable Guardian — governança da árvore de permissões.\n\nFASE 2: apenas arquitetura. O Guardian detecta recursos novos que ainda não\npossuem Permission Node e prepara a proposta de decisão. NENHUMA interação\nvisual é implementada nesta fase e nada é registrado automaticamente sem\ndecisão explícita.",
    "source_path": "src/lib/permissions/permission.guardian.ts",
    "audience": [],
    "content_hash": "24d2f6563e5fba7149bb193d50e45e2d"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.migration.server.ts:0",
    "kind": "rule",
    "title": "Regra em permission.migration.server.ts",
    "content": "Permission Migration & Activation Control (FASE 3.8).\n\nControla, por tenant, QUAL modelo de autorização vale em runtime.\nA mudança de modo é SEMPRE explícita e exige um administrador do SaaS —\nnenhum tenant migra sozinho, nem por efeito colateral de outro fluxo.\n\nModos\n-----\n legacy → comportamento atual; o novo motor roda apenas para diagnóstico.\n monitoring → novo motor roda e registra divergências; nada é bloqueado.\n enforced → o guard passa a bloquear normalmente.\n completed → migração encerrada; somente o novo fluxo decide.",
    "source_path": "src/lib/permissions/permission.migration.server.ts",
    "audience": [],
    "content_hash": "fe2d00aa5c22b52ea30d3a240b3fe053"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.registry.ts:0",
    "kind": "rule",
    "title": "Regra em permission.registry.ts",
    "content": "Permission Registry — catálogo central de Permission Nodes.\n\nFASE 2: o catálogo completo do ConciergeIA é declarado e descoberto\nautomaticamente aqui. O registry continua desconectado das telas, menus e\nregras de acesso atuais — ele apenas cataloga a árvore.\n\nRegras:\n - slug único e padronizado (`pai.filho.neto`);\n - nunca criar duplicidade (registro é idempotente e faz merge);\n - nunca criar árvore quebrada (pais ausentes são criados automaticamente).",
    "source_path": "src/lib/permissions/permission.registry.ts",
    "audience": [],
    "content_hash": "14c6e18399786caec2a289dfbf8deb95"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.repository.server.ts:0",
    "kind": "rule",
    "title": "Regra em permission.repository.server.ts",
    "content": "Permission Repository — único ponto de acesso ao banco para permissões.\n\nFASE 1: implementado, porém nenhum fluxo existente o utiliza.\nUsa o cliente admin porque o engine roda server-side e faz o próprio\nisolamento por tenant em cada consulta.",
    "source_path": "src/lib/permissions/permission.repository.server.ts",
    "audience": [],
    "content_hash": "ffc5bc6584333f505d37917c1af9dae8"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.resolve.server.ts:0",
    "kind": "rule",
    "title": "Regra em permission.resolve.server.ts",
    "content": "Permission Resolve (FASE 3.6) — camada de resolução.\n\nTransforma \"usuário + contexto\" em \"permissões efetivas disponíveis\".\nNÃO decide nada: apenas carrega e normaliza o estado do sujeito\n(tenant, papéis, plano, status, atribuições e imóveis vinculados).\n\nNenhum fluxo, rota ou tela existente é alterado por este módulo.",
    "source_path": "src/lib/permissions/permission.resolve.server.ts",
    "audience": [],
    "content_hash": "726cf6ee364cc89a94d96f56ac8d0c7b"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.resolve.server.ts:1530",
    "kind": "rule",
    "title": "Regra em permission.resolve.server.ts",
    "content": "Modo estrito: falha de leitura vira ERRO, nunca \"lista vazia\".\n\nSem isto, uma oscilação do banco (timeout, reinício do pooler) fazia o\n`listAssignments` devolver `[]` e a pessoa — que tem permissão — recebia\n\"Você não tem acesso a esta área\". Quem só PERGUNTA (a tela) precisa saber\na diferença entre \"negado\" e \"não consegui verificar\"; quem EXECUTA\ncontinua com o comportamento de sempre (fecha por padrão).",
    "source_path": "src/lib/permissions/permission.resolve.server.ts",
    "audience": [],
    "content_hash": "be822a758f3526c6a0f20e08b931c8e7"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.scanner.ts:0",
    "kind": "rule",
    "title": "Regra em permission.scanner.ts",
    "content": "Permission Scanner (Auto Discovery) — descobre automaticamente a estrutura\nnavegável do ConciergeIA e a traduz em Permission Nodes.\n\nFASE 3.5: o scanner passou a respeitar uma ALLOWLIST. Rotas públicas,\nde marketing, de autenticação, legais, landing pages, APIs e utilitários\ntécnicos continuam sendo catalogados para diagnóstico, porém marcados como\n`isPermissionable = false` — e nunca entram na árvore de permissões.",
    "source_path": "src/lib/permissions/permission.scanner.ts",
    "audience": [],
    "content_hash": "c7789104327689da6dd9c338f1f59900"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.scopes.ts:0",
    "kind": "rule",
    "title": "Regra em permission.scopes.ts",
    "content": "Permission Scopes — validação de escopo operacional (FASE 3.5).\n\nPrepara o suporte real a GLOBAL, TENANT, CLIENT, PROPERTY e RECORD.\nNenhuma autorização é aplicada nesta fase: o objetivo é garantir que toda\ngravação/consulta futura de permissão informe um escopo coerente.\n\nREGRA: um imóvel NUNCA vira nó da árvore de permissões. O imóvel é sempre\num ESCOPO (`scope_type = 'PROPERTY'`, `scope_id = <property_id>`) aplicado\nsobre um nó existente.",
    "source_path": "src/lib/permissions/permission.scopes.ts",
    "audience": [],
    "content_hash": "49a00207062d1401ae6b88d5923d54a0"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.sync.server.ts:0",
    "kind": "rule",
    "title": "Regra em permission.sync.server.ts",
    "content": "Permission Sync — rotina OFICIAL de sincronização do Registry com o banco.\n\nFASE 3.5. Substitui o \"lazy sync\" implícito. Características:\n - executa em ondas por profundidade (pai sempre antes do filho);\n - registra cada execução em `permission_sync_runs`;\n - aplica SOFT DELETE (`active = false`, `deactivated_at`) — nada é apagado;\n - preserva permissões existentes ao renomear slugs, migrando o nó antigo\n e registrando a mudança em `permission_node_slug_history`;\n - nunca lança para o chamador: devolve um relatório com os erros.",
    "source_path": "src/lib/permissions/permission.sync.server.ts",
    "audience": [],
    "content_hash": "c6fbcfab1d9fc279535b470e4227ca54"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.sync.server.ts:8241",
    "kind": "rule",
    "title": "Regra em permission.sync.server.ts",
    "content": "Garante que a árvore no banco reflita o Registry atual ANTES de qualquer\nleitura. Sincroniza sempre que houver recurso novo, renomeado ou removido\n(compara os slugs ativos), para que permissões apareçam na hora.",
    "source_path": "src/lib/permissions/permission.sync.server.ts",
    "audience": [],
    "content_hash": "86a518b44def3e04021f5e90997bf618"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.types.ts:3419",
    "kind": "rule",
    "title": "Regra em permission.types.ts",
    "content": "FASE 3.5 — quando `false`, o nó é catalogado apenas para diagnóstico e\nNUNCA entra na árvore de permissões (rotas públicas, legais, marketing,\nautenticação e landing pages).",
    "source_path": "src/lib/permissions/permission.types.ts",
    "audience": [],
    "content_hash": "9e71512ff43288fb1c345a76c7f342e2"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.types.ts:5216",
    "kind": "rule",
    "title": "Regra em permission.types.ts",
    "content": "O usuário é MEMBRO desta conta (não é o titular)? Nesse caso as\npermissões da conta valem mesmo que ele seja administrador do SaaS —\no bypass de `ADMIN_SAAS` fica restrito aos recursos `admin.*`.",
    "source_path": "src/lib/permissions/permission.types.ts",
    "audience": [],
    "content_hash": "39ac1cc28bf3f47a27a96d6e47eba592"
  },
  {
    "doc_key": "rule:src/lib/permissions/permission.ui.server.ts:0",
    "kind": "rule",
    "title": "Regra em permission.ui.server.ts",
    "content": "Permission UI (server) — camada de acesso da interface de gerenciamento.\n\nResolve o contexto (conta do cliente x Admin do SaaS), valida quem pode\ngerenciar, monta os usuários gerenciáveis e delega ao Permission Admin.\n\nNÃO autoriza requisições do produto: a autorização segue no sistema atual.",
    "source_path": "src/lib/permissions/permission.ui.server.ts",
    "audience": [],
    "content_hash": "33dd1ca1d1fca192de44f586a3c91084"
  },
  {
    "doc_key": "rule:src/lib/permissions/permissionClient.ts:0",
    "kind": "rule",
    "title": "Regra em permissionClient.ts",
    "content": "(arquivo nomeado sem \".client.\" por causa da proteção de imports do TanStack Start)\nCamada client-side de autorização (FASE 4.1).\n\nRegra inegociável: o frontend NUNCA decide permissão. Este módulo apenas\ntransporta, normaliza e cacheia as decisões produzidas pelo backend\n(`permission.guard.server.ts` / `permission.enforce.server.ts`).",
    "source_path": "src/lib/permissions/permissionClient.ts",
    "audience": [],
    "content_hash": "87a21b9c3c947e4e3469b3dd1bf3fdd2"
  },
  {
    "doc_key": "rule:src/lib/permissions/useAreaAccess.ts:394",
    "kind": "rule",
    "title": "Regra em useAreaAccess.ts",
    "content": "`useAreaAccess` — decisões do backend para VÁRIAS áreas em uma única consulta.\n\nRegra: o frontend nunca decide permissão; aqui só transportamos a decisão\njá tomada pelo Authorization Runtime. Enquanto carrega, `loading` é true e\na UI deve aguardar (não mostrar nem esconder prematuramente).\n\nTRÊS ESTADOS, NUNCA DOIS (correção de 03/10/2026):\n - liberado / negado — o backend respondeu;\n - `loading` — ainda sem token, consultando ou tentando de novo;\n - `failed` — o backend NÃO respondeu depois das tentativas.\n\nO erro antigo: qualquer falha (token ainda não anexado, rede, reinício do\nservidor) era engolida e virava `{ decisions: {} }`, que o cache guardava\ncomo se fosse resposta. Sem decisão, a tela dizia \"Você não tem acesso a\nesta área\" para quem tinha acesso. Falha NÃO é negação: agora ela é tentada\nde novo sozinha e, se persistir, a tela oferece \"Tentar de novo\" em vez de\nacusar a pessoa de não ter permissão.",
    "source_path": "src/lib/permissions/useAreaAccess.ts",
    "audience": [],
    "content_hash": "77943243f71b37c4cef74300b3ba391a"
  },
  {
    "doc_key": "rule:src/lib/permissions/usePermission.ts:642",
    "kind": "rule",
    "title": "Regra em usePermission.ts",
    "content": "Compatibilidade: regra legada já existente na tela (ex.: `isAdmin`).\nEnquanto a conta não estiver em modo bloqueante, mantém o comportamento\natual sem duplicar regra de permissão no frontend.",
    "source_path": "src/lib/permissions/usePermission.ts",
    "audience": [],
    "content_hash": "8caf2363392c4b3031d09941442515b2"
  },
  {
    "doc_key": "rule:src/lib/place-photo-sign.ts:0",
    "kind": "rule",
    "title": "Regra em place-photo-sign.ts",
    "content": "Assinatura das URLs do proxy de fotos (/api/public/place-photo).\nSó o servidor gera a assinatura (usa GUEST_PASS_SECRET), então ninguém de\nfora consegue pedir fotos arbitrárias e gastar a cota paga do Google.\nImplementação em JS puro para poder ser importada por qualquer módulo.",
    "source_path": "src/lib/place-photo-sign.ts",
    "audience": [],
    "content_hash": "1b6493972c6abef67000f6d364645e7a"
  },
  {
    "doc_key": "rule:src/lib/playbook-bulk.ts:0",
    "kind": "rule",
    "title": "Regra em playbook-bulk.ts",
    "content": "PLAYBOOK — EDIÇÃO EM MASSA / REPLICAÇÃO (política de segurança, pura e testável).\n\nO que pode ser copiado entre imóveis da mesma conta é uma LISTA BRANCA de campos EDITADOS NO SISTEMA (regras da casa vêm do anúncio e só mudam na plataforma):\nconvivência, FAQ geral, instruções padronizadas de check-in/check-out, checklist de saída,\ndescarte de lixo e as notas/linhas criadas à mão (bairro, cidade, governança).\nTudo que NÃO está na lista branca é recusado — inclusive campos que ainda nem existem.\n\nNunca replicável (recusado no backend, não só escondido na tela): senhas de Wi-Fi, códigos de\nfechadura/portão/cofre, endereço/CEP/coordenadas, IDs de integração, fotos e a\nestrutura física (quartos, camas, banheiros, capacidade).",
    "source_path": "src/lib/playbook-bulk.ts",
    "audience": [],
    "content_hash": "6de6c3cde4b1a6535c683e3e5b247e4c"
  },
  {
    "doc_key": "rule:src/lib/playbook.functions.ts:3575",
    "kind": "rule",
    "title": "Regra em playbook.functions.ts",
    "content": "Comodidades do anúncio PÚBLICO agrupadas pelas categorias oficiais do Airbnb (Fase 45). Só exibição na\nseção 3 do Dossiê: fica FORA de `source`/`buildPlaybook`, então não muda o que a IA lê.",
    "source_path": "src/lib/playbook.functions.ts",
    "audience": [],
    "content_hash": "b9acda2b2617360a3df1b54bbc8d3ef0"
  },
  {
    "doc_key": "rule:src/lib/post-pause-sweep.server.ts:0",
    "kind": "rule",
    "title": "Regra em post-pause-sweep.server.ts",
    "content": "VARREDURA PÓS-PAUSA (16/11/2026, titular: \"assim que a pausa acabar a IA já assume a conversa\").\n\nProblema: o hóspede escreve enquanto a pausa humana (10 min) está vigente. O webhook só registra e avisa a equipe;\npassada a pausa nada reabria o turno, e a mensagem ficava sem resposta até o hóspede escrever de novo. Aqui, a cada\npoucos minutos, a IA volta nessas mensagens, lendo a conversa inteira (inclusive o que a equipe disse na pausa).\n\nQuando uma conversa é elegível (tudo precisa valer; `planPostPauseSweep` é PURA):\n - a ÚLTIMA mensagem da conversa é do hóspede (ninguém, humano ou IA, falou depois dela);\n - antes dela houve fala HUMANA, e a mensagem chegou DENTRO da janela de pausa dessa fala (humano + 10 min);\n - a janela já venceu há pelo menos `graceMs` e no máximo `maxAgeMs` (não responde conversa velha);\n - ainda não houve turno da IA depois da pausa (nenhuma geração criada depois do fim da janela).\nTudo o mais (posse humana, chamado aberto, decisão pendente, barreira pré-envio, tetos de custo, chave\n`GUEST_AI_AUTONOMOUS`, anúncio com a IA ligada) é decidido pelo MESMO turno do webhook (`runAirbnbAiTurn`).\n\nA sugestão que o IA gerou DURANTE a pausa (não enviada, para a equipe) é descartada antes: o banco só aceita\numa geração por mensagem, e a nova precisa ler o contexto atual. Nunca lança; nunca fala sem passar pela barreira.\nDesligável com GUEST_AI_POST_PAUSE_SWEEP=off.",
    "source_path": "src/lib/post-pause-sweep.server.ts",
    "audience": [],
    "content_hash": "ef0416a9933f77e873b1a5befa505947"
  },
  {
    "doc_key": "rule:src/lib/property-credentials.functions.ts:345",
    "kind": "rule",
    "title": "Regra em property-credentials.functions.ts",
    "content": "COFRE DE CREDENCIAIS NO ONBOARDING (Fase 45, 12/12/2026).\n\nTrês funções, todas com a sessão da pessoa (RLS) e conferência de acesso ao imóvel:\n - `listPropertiesMissingCredentials`: imóveis ativos da conta sem NENHUM dos três dados de chegada\n (código da porta, código do portão, senha do Wi-Fi). Só ids e contagem: nenhum valor secreto sai daqui.\n - `getQuickCredentialsData`: o que a janela \"Credenciais rápidas\" mostra por imóvel. Os códigos já\n cadastrados NUNCA voltam ao navegador; só a indicação de que existem (regra de 16/09/2026).\n - `savePropertyAccess`: grava nas MESMAS colunas do imóvel que o Dossiê, o Guia e a IA já leem\n (`lock_code`, `lock_instructions`, `lock_label`, `access_mode`, `wifi_ssid`, `wifi_password`).\n Campo vazio = mantém o que já existe. Auditoria sem valores (só nomes dos campos).",
    "source_path": "src/lib/property-credentials.functions.ts",
    "audience": [],
    "content_hash": "a28f155c09fec05bd1fbc9ca18b2cc9f"
  },
  {
    "doc_key": "rule:src/lib/property-geo.server.ts:0",
    "kind": "rule",
    "title": "Regra em property-geo.server.ts",
    "content": "ENRIQUECIMENTO ATIVO DE ENDEREÇO (03/12/2026). Antes, bairro e CEP só eram buscados quando alguém abria o Dossiê\n(`getPlaybook`), e as coordenadas nunca voltavam para `properties`. Agora a mesma rotina roda sozinha:\n - na ingestão do anúncio (`applyListingToProperty`) e na criação de imóvel vinculado (`finishLinked`);\n - no cadastro/alteração de endereço (`saveProperty`, com `force` quando o endereço mudou);\n - na abertura do Dossiê (`getPlaybook`), como rede de segurança.\n\nBlindagem (PR #269, intocada): consulta só com rua + número (`geoQuery`); candidato só vale na mesma via, com o\nmesmo CEP do cadastro, na mesma cidade e até ~800 m (`geoCandidateMatches`).\n\nGravação bidirecional:\n - `properties.lat/lng` só quando estão vazios, 0 ou inválidos (coordenada boa do anúncio nunca é sobrescrita);\n - `property_playbook_entries`: `f:bairro` e `f:cep` (sem sobrescrever valor já preenchido, salvo `force`, usado\n quando o endereço mudou e o bairro/CEP antigos são de outro endereço) e `f:_geo = '1'`.\n\nCusto: com `f:_geo = '1'` não consulta. Sem candidato válido, grava `f:_geo = 'tentativa:AAAA-MM-DD'` e só tenta de\nnovo depois de `GEO_RETRY_DAYS` (a sincronização do anúncio roda a cada poucas horas e não pode chamar o Google\nem toda passada). Falha do Google nunca derruba quem chamou: o retorno é `{ ok: false }`.",
    "source_path": "src/lib/property-geo.server.ts",
    "audience": [],
    "content_hash": "9cc70f1a93b4b63f7474792788aa3bdc"
  },
  {
    "doc_key": "rule:src/lib/property-geo.ts:0",
    "kind": "rule",
    "title": "Regra em property-geo.ts",
    "content": "REGRAS PURAS DO GEOCODING DE ENDEREÇO (03/12/2026). Compartilhadas pelo enriquecimento ativo\n(`property-geo.server.ts`: ingestão do anúncio, cadastro do imóvel, abertura do Dossiê). Blindagem do PR #269:\nconsulta só com rua + número; candidato só vale na mesma via, mesmo CEP, mesma cidade e até ~800 m.",
    "source_path": "src/lib/property-geo.ts",
    "audience": [],
    "content_hash": "55580a07a8c22d7ac1b2ff0e10040acd"
  },
  {
    "doc_key": "rule:src/lib/property-sync-pipeline.server.ts:0",
    "kind": "rule",
    "title": "Regra em property-sync-pipeline.server.ts",
    "content": "PIPELINE ÚNICO DE DADOS DO IMÓVEL (regra permanente do titular, 03/12/2026): enriquecimento e coerência são\nATIVOS — rodam na entrada do dado (ingestão do anúncio, criação de imóvel vinculado, editor do imóvel, Dossiê e\ncopiloto), nunca dependem de alguém abrir uma tela.\n\nEtapas:\n 1. Geografia (`enrichPropertyGeo`): coordenadas de volta em `properties` quando faltam; bairro, CEP e `f:_geo`\n no Dossiê. Blindagem do PR #269 intocada.\n\nO que o pipeline deliberadamente NÃO faz (e por quê):\n - Não copia colunas de `properties` para `property_playbook_entries`. Os campos de `COLUMN_FIELDS` (Wi-Fi, mapa,\n porta/portão, instruções e avisos de check-in/out, regras) JÁ SÃO a própria coluna de `properties`: o Dossiê\n lê e grava nela (`savePlaybookRow`). Uma cópia criaria a segunda fonte que a regra quer eliminar e poria\n `wifi_password`/`lock_code`/`gate_code` numa tabela fora da política D9.\n - Não cria `f:manual_casa`: o manual do anúncio já é sincronizado ativamente em `custom:airbnb-manual-da-casa`\n por `applyListingToProperty` (texto soberano do anúncio).\n - Não envia nada à Channex: o envio de volta ao Airbnb continua só em `pushOrRestore`, chamado por quem edita.\n\nFalha de rede nunca derruba quem chamou: cada etapa registra no log e o pipeline segue.",
    "source_path": "src/lib/property-sync-pipeline.server.ts",
    "audience": [],
    "content_hash": "c6ee8ad88785b0fca22da9725efbc8a1"
  },
  {
    "doc_key": "rule:src/lib/realtime-auth.ts:60",
    "kind": "rule",
    "title": "Regra em realtime-auth.ts",
    "content": "O socket do tempo real precisa do token da pessoa ANTES de assinar qualquer\ncanal, e de um token novo a cada renovação: sem isso a RLS descarta os\neventos em silêncio (o canal aparece \"conectado\", mas nada chega). Antes,\nsó o LiveSync fazia isso; os canais do Dashboard e do `useRealtimeInvalidate`\nassinavam sem garantir o token. Agora todos passam por aqui.",
    "source_path": "src/lib/realtime-auth.ts",
    "audience": [],
    "content_hash": "5d65ad941c10e2e6d984c700e2518ed5"
  },
  {
    "doc_key": "rule:src/lib/regional-suggest.server.ts:0",
    "kind": "rule",
    "title": "Regra em regional-suggest.server.ts",
    "content": "SUGESTÃO \"PARECE UMA SITUAÇÃO DA REGIÃO\" (mockup REG-D01/M01, 23/11/2026). Depois que a equipe fala com o\nhóspede, a IA lê a fala: se ela afirma um problema da região (e não do imóvel), grava uma SUGESTÃO presa à\nmensagem; a tela mostra o cartão logo abaixo dela com \"Marcar Situação Regional\" e \"Agora Não\". Nada vale para\noutros hóspedes antes de a equipe confirmar. Segundo plano, melhor esforço: nunca lança, nunca atrasa o envio.",
    "source_path": "src/lib/regional-suggest.server.ts",
    "audience": [],
    "content_hash": "ec45d014d0ccf0d9d78b1a5ed189a7b8"
  },
  {
    "doc_key": "rule:src/lib/reservation-journey.functions.ts:0",
    "kind": "rule",
    "title": "Regra em reservation-journey.functions.ts",
    "content": "HISTÓRICO DA RESERVA — a jornada inteira de uma estadia, num lugar só.\n\nPedido explícito (08/09/2026), em duas frases que são a mesma coisa:\n · \"ao clicar em um card da visão lista no kanban, abrir um tooltip com o\n histórico de tudo relacionado àquela reserva\";\n · \"TODOS OS CARDS relacionados à mesma reserva precisam ser O MESMO\n CARD... no final, o card precisa apresentar toda a jornada/histórico da\n reserva, limpeza, etc\".\n\nO QUE JÁ ERA VERDADE, E O QUE FALTAVA\n\nO card já é o mesmo objeto ao longo da esteira: Check-ins e Em Estadia saem\nda MESMA lista (`kind: \"checkin\"`, separadas só por status), e Checkouts e\nFila de Limpeza saem da MESMA lista (`kind: \"checkout\"`) — o \"espelho\" da\nlimpeza nunca foi um card novo, é a mesma `ArrivalRow`, com os mesmos\nidentificadores, renderizada com outro `mode`. O que faltava não era\nunificar a identidade: era o card CONTAR essa jornada. Cada coluna mostrava\nsó o instante presente, e o que tinha acontecido antes ficava invisível.\n\nÉ isso que esta função devolve: a linha do tempo da estadia montada a\npartir do que o sistema de fato gravou — nunca inferida de \"onde o card\nestá agora\".\n\nCOMO A JORNADA É RECONSTRUÍDA\n\nA fonte é `guest_arrival_status`, que guarda uma linha por lado da estadia\n(`kind` \"checkin\" e \"checkout\") com os carimbos de tempo reais: `done_at`\n(a etapa aconteceu), `concluded_at` (o card saiu da esteira) e, no lado da\nsaída, `cleaning_type`/`cleaning_price_cents` (que limpeza foi feita e por\nquanto). Um passo só é dado como concluído quando existe carimbo — jamais\nporque o passo seguinte existe.…",
    "source_path": "src/lib/reservation-journey.functions.ts",
    "audience": [],
    "content_hash": "57af3ffb8a6df8e3ae6049d9f150ffed"
  },
  {
    "doc_key": "rule:src/lib/reservation-records.functions.ts:16131",
    "kind": "rule",
    "title": "Regra em reservation-records.functions.ts",
    "content": "AGENDA da situação avulsa do \"Repetir\" (13/11/2026): \"próximo checkout\" (uma vez, no card do\npróximo checkout do imóvel) ou uma data específica. Só vale sem reserva e sem registro do hóspede.",
    "source_path": "src/lib/reservation-records.functions.ts",
    "audience": [],
    "content_hash": "b7fc349aebb944f87df7e3bd9140886d"
  },
  {
    "doc_key": "rule:src/lib/reservation-records.functions.ts:3758",
    "kind": "rule",
    "title": "Regra em reservation-records.functions.ts",
    "content": "As três categorias que viram pendência no Kanban (pedido explícito): a\ntarefa nasce vinculada AO MESMO TEMPO à reserva (log_id/reservation_id) e\nao imóvel (property_id) — os três campos já existiam em `tasks`, nada\nprecisou mudar lá.\n\n`taskCategory` mapeia para as categorias que a tela de Pendências já\nconhece (ver TaskCategory em tasks-types.ts); `showInCleaning` só é\nligado em \"objeto esquecido\" — quem limpa é quem vai achar e separar o\nobjeto, enquanto dano e manutenção são pra operação resolver, não pra\nfaxina executar.",
    "source_path": "src/lib/reservation-records.functions.ts",
    "audience": [],
    "content_hash": "d4f15feb0a45a65b7b85dc098d3339a8"
  },
  {
    "doc_key": "rule:src/lib/reservation-records.functions.ts:55833",
    "kind": "rule",
    "title": "Regra em reservation-records.functions.ts",
    "content": "Capa do imóvel (`properties.hero_image_url`), a MESMA foto do cartão de\nGuias. Dado de exibição para o cartão de Registros (04/10/2026, proposta\nA: \"foto à esquerda como em Guias\"); não entra em nenhuma regra.",
    "source_path": "src/lib/reservation-records.functions.ts",
    "audience": [],
    "content_hash": "61ee6bbe150b038d235f8ba1ded4f08c"
  },
  {
    "doc_key": "rule:src/lib/reservation-records.functions.ts:56369",
    "kind": "rule",
    "title": "Regra em reservation-records.functions.ts",
    "content": "IDENTIDADE DA RESERVA — é por ela que a aba agrupa os registros no filtro\n\"Todos\". Vem de `guide_access_logs` (formulário do hóspede: nome, código\ne as duas datas) e, quando o registro só tem `reservation_id`, do próprio\n`property_reservations` (iCal: só a dica de nome e as datas).\n\n`reservationKey` vazio = registro preso apenas ao imóvel ou a uma\npendência. Esses caem no grupo \"Sem reserva\" — nada some.",
    "source_path": "src/lib/reservation-records.functions.ts",
    "audience": [],
    "content_hash": "23b7afe5ab85d98754e9b12e37d1bd4a"
  },
  {
    "doc_key": "rule:src/lib/reservation-records.functions.ts:57046",
    "kind": "rule",
    "title": "Regra em reservation-records.functions.ts",
    "content": "TODAS as mídias da situação, em ordem cronológica — a própria incluída.\nUma situação com quatro fotos é UMA linha na tela com quatro mídias\ndentro, não quatro linhas (ver `createRecordSituation`).",
    "source_path": "src/lib/reservation-records.functions.ts",
    "audience": [],
    "content_hash": "9107dae32eda662cf6cded7aa55ac39c"
  },
  {
    "doc_key": "rule:src/lib/reservation-records.functions.ts:58443",
    "kind": "rule",
    "title": "Regra em reservation-records.functions.ts",
    "content": "PENDÊNCIAS EM ABERTO (dano + manutenção + incidente, ver `record-pending`)\ne em quantos imóveis. É o número da faixa de alerta da tela — sai da MESMA\nleitura dos contadores, sem depender do que coube na lista (teto de 300\nlinhas, categoria selecionada ou busca) e, por isso, sempre fecha com a\nsoma das \"em aberto\" dos cartões.",
    "source_path": "src/lib/reservation-records.functions.ts",
    "audience": [],
    "content_hash": "0f93acecb7b17ebc0f5e1c1814eb17ee"
  },
  {
    "doc_key": "rule:src/lib/security/sender-crypto.server.ts:0",
    "kind": "rule",
    "title": "Regra em sender-crypto.server.ts",
    "content": "Cifra dos tokens da conta remetente do Airbnb (AES-256-GCM, só servidor).\nFormato: `iv:authTag:payload` em base64 (iv de 12 bytes, tag de 16).\n\nChave: `AIRBNB_TOKEN_SECRET` (32 bytes em base64, ou qualquer texto, derivado por SHA-256). Sem ela, deriva da\nchave já usada para os conectores (`APP_USER_CONNECTION_KEY_SECRET`) com contexto próprio. Só em teste existe uma\nchave fixa de desenvolvimento; em produção sem nenhuma das duas, cifrar/decifrar LANÇA (nunca grava em claro).",
    "source_path": "src/lib/security/sender-crypto.server.ts",
    "audience": [],
    "content_hash": "427b55f9380941061651de3e6503c3ea"
  },
  {
    "doc_key": "rule:src/lib/sender-identity-source.server.ts:0",
    "kind": "rule",
    "title": "Regra em sender-identity-source.server.ts",
    "content": "Fontes da identidade de envio Airbnb a partir do thread da Channex (somente leitura, sem credenciais).\nNúcleo único usado pelo turno da IA (`guest-ai/data/sender-identity.server.ts`, atrás do turno validado)\ne por quem mais precisar resolver a conta remetente de uma thread. Ver o cabeçalho de\n`guest-ai/data/sender-identity.server.ts` para a regra de cada leitura.\nLança só quando `signal` foi abortado; qualquer outra falha de leitura ⇒ `lookup: \"failed\"`.",
    "source_path": "src/lib/sender-identity-source.server.ts",
    "audience": [],
    "content_hash": "dc2c6d9769fb56f2130e5abbfc502241"
  },
  {
    "doc_key": "rule:src/lib/service-situations.functions.ts:7612",
    "kind": "rule",
    "title": "Regra em service-situations.functions.ts",
    "content": "Todas as ocorrências (todas as situações não-limpeza) do período. O recorte\npor situação é feito no cliente — assim o filtro troca na hora, sem nova ida\nao servidor, e a contagem por situação sai do mesmo dado.",
    "source_path": "src/lib/service-situations.functions.ts",
    "audience": [],
    "content_hash": "fcb9c2c311d09d0a37ecb5959c54a0ee"
  },
  {
    "doc_key": "rule:src/lib/site-url.ts:0",
    "kind": "rule",
    "title": "Regra em site-url.ts",
    "content": "O ENDEREÇO DO SISTEMA — um lugar só (11/09/2026).\n\nPedido: \"comprei conciergeia.app e quero alterar no sistema inteiro (...) é\npossível corrigirmos em massa sem precisar alterar um a um?\".\n\nEra possível porque o link do guia nunca foi gravado em lugar nenhum: ele é\nmontado na hora, a partir do slug do imóvel. O problema é que o PEDAÇO DA\nFRENTE — o domínio — estava escrito à mão em 36 pontos do código, em quatro\nvariações diferentes que já tinham se desencontrado entre si:\n\n · guia.anfitriaosigma.com.br (o endereço real, na maioria dos lugares)\n · sigmaconcierge.lovable.app (WhatsApp)\n · sigmaguide.lovable.app (prévia de e-mail)\n · project--c6a0…lovable.app (envio proativo)\n\nQuatro respostas para uma pergunta só é como um sistema passa a mandar links\ndiferentes para o mesmo hóspede. Agora existe UMA resposta, aqui, e trocar\nde domínio de novo é editar uma linha — ou nem isso, bastando definir\n`SITE_URL` nas variáveis de ambiente do projeto.\n\nNada de `VITE_*` para isto: o valor é o mesmo para todo mundo e não é\nsegredo, mas a regra da casa vale — o que o navegador precisa saber, ele\ndescobre por `window.location`.",
    "source_path": "src/lib/site-url.ts",
    "audience": [],
    "content_hash": "105fc8f8178cee434d0bfb44a18236aa"
  },
  {
    "doc_key": "rule:src/lib/stay-reconciliation.server.ts:3637",
    "kind": "rule",
    "title": "Regra em stay-reconciliation.server.ts",
    "content": "Fecha etapas de CHECK-IN antigas que ficaram abertas quando uma nova estadia do mesmo imóvel já começou.\n\nINVARIANTE DA FILA DE LIMPEZA (titular, 04/12/2026, caso Casa Charmosa / André): a linha de CHECK-OUT (`kind =\n'checkout'`, que é o card da Fila de Limpeza) NUNCA é encerrada por virada de calendário ou reconciliação de datas.\nEla só sai por \"Finalizar Limpeza\" ou \"Limpeza não será realizada\". Antes esta rotina fechava as duas linhas: a\nfaxina de ontem sumia da fila sem ser feita e, ao \"Voltar status anterior\", a próxima leitura do quadro a\nfechava de novo (loop).",
    "source_path": "src/lib/stay-reconciliation.server.ts",
    "audience": [],
    "content_hash": "da88d04e821881f61dd03d7470bd148b"
  },
  {
    "doc_key": "rule:src/lib/tasks-types.ts:1469",
    "kind": "rule",
    "title": "Regra em tasks-types.ts",
    "content": "Relato do prestador (14/11/2026): \"resolved\" = aguardando aprovação do anfitrião; \"failed\" = não\nconseguiu (motivo em `note`), a pendência segue aberta.",
    "source_path": "src/lib/tasks-types.ts",
    "audience": [],
    "content_hash": "5049d824633384478dbcf7bdcecb0ae1"
  },
  {
    "doc_key": "rule:src/lib/tasks-types.ts:2270",
    "kind": "rule",
    "title": "Regra em tasks-types.ts",
    "content": "Vínculo pontual com uma estadia específica — quando presente, a\npendência é \"pontual\" (some quando a estadia termina). Sem nenhum dos\ndois, é \"recorrente\" (permanente do imóvel/proprietário).",
    "source_path": "src/lib/tasks-types.ts",
    "audience": [],
    "content_hash": "b7fc8eee61350eb3efcc2ea02add55ab"
  },
  {
    "doc_key": "rule:src/lib/tasks-types.ts:2782",
    "kind": "rule",
    "title": "Regra em tasks-types.ts",
    "content": "Repetição por tempo (independente do modelo \"recorrente por limpeza\"):\nao concluir, a pendência volta pendente com um novo prazo N dias à\nfrente, em vez de ficar marcada como feita pra sempre.",
    "source_path": "src/lib/tasks-types.ts",
    "audience": [],
    "content_hash": "8ed6b89b41faff137865671e57cb8069"
  },
  {
    "doc_key": "rule:src/lib/tasks.functions.ts:24783",
    "kind": "rule",
    "title": "Regra em tasks.functions.ts",
    "content": "RESPONSÁVEL PELA DESPESA (pedido explícito, 10/09/2026, renomeado de\n\"quem paga\" em 24/09/2026) — não é a mesma pergunta que \"quem resolveu\":\num dano pode ser consertado pelo prestador e cobrado do proprietário, ou\nabsorvido pela empresa. \"Hóspede\" (pedido explícito, 24/09/2026) também\npode ser o responsável — ex.: dano causado por ele.\n\n23/10/2026 (mockup 0k): o servidor agora IMPÕE as regras do seletor —\nproprietário = o dono do imóvel da pendência (não se escolhe outro),\nhóspede = o da reserva vinculada (sem reserva, não existe), anfitrião =\na própria conta, prestador = o único escolhido de uma lista.",
    "source_path": "src/lib/tasks.functions.ts",
    "audience": [],
    "content_hash": "dd7c5944b5185be861772b4f779bd770"
  },
  {
    "doc_key": "rule:src/lib/tasks.functions.ts:25558",
    "kind": "rule",
    "title": "Regra em tasks.functions.ts",
    "content": "QUEM PAGOU DE FATO (pedido explícito, 24/09/2026) — pergunta nova,\nseparada do responsável: a empresa pode adiantar o pagamento e cobrar\ndepois do proprietário, por exemplo. `amountPaidCents` é o valor\nefetivamente pago, que pode ser menor que `amountSpentCents` (o \"Valor\nda Resolução\") em caso de pagamento parcial.",
    "source_path": "src/lib/tasks.functions.ts",
    "audience": [],
    "content_hash": "1d9c9626f5be9f4de7a7d886103ad882"
  },
  {
    "doc_key": "rule:src/lib/trail.functions.ts:0",
    "kind": "rule",
    "title": "Regra em trail.functions.ts",
    "content": "Ingestão universal de rastro de uso.\n\nRecebe lotes de eventos do navegador (host, equipe e hóspede) e grava no\nEnterprise Audit Trail. Funciona autenticado ou anônimo: quando há sessão,\no evento é atribuído ao usuário; caso contrário fica como visitante/hóspede\nidentificado por um ID anônimo de dispositivo.",
    "source_path": "src/lib/trail.functions.ts",
    "audience": [],
    "content_hash": "1e96dc5eccd9bc146212251429a745d7"
  },
  {
    "doc_key": "rule:src/lib/trail.ts:0",
    "kind": "rule",
    "title": "Regra em trail.ts",
    "content": "Rastro de uso no cliente.\n\nCaptura absolutamente tudo o que a pessoa faz na interface (navegação,\ncliques, campos, envios, cópias, rolagem, foco de aba, erros) e envia em\nlotes para o Enterprise Audit Trail.\n\nPrivacidade: registramos O QUE foi tocado (rótulo do botão, nome do campo),\nnunca o conteúdo digitado. Campos de senha são totalmente ignorados.",
    "source_path": "src/lib/trail.ts",
    "audience": [],
    "content_hash": "6b410279c93cc87f14fef0f542338d1e"
  },
  {
    "doc_key": "rule:src/lib/translate.functions.ts:752",
    "kind": "rule",
    "title": "Regra em translate.functions.ts",
    "content": "Contexto do hóspede (sem login): o par slug + sessionId de uma conversa\nREAL do guia. Sem ele — e sem sessão de usuário — a tradução não roda.",
    "source_path": "src/lib/translate.functions.ts",
    "audience": [],
    "content_hash": "7ab43b287abced8beb2b6d033a0cb686"
  },
  {
    "doc_key": "rule:src/lib/untyped-table.ts:0",
    "kind": "rule",
    "title": "Regra em untyped-table.ts",
    "content": "Acesso a tabelas ainda fora dos tipos gerados do Supabase, com UM único ponto de cast (em vez de\n`as any` + eslint-disable espalhados). Quando a tabela entrar em `types.ts`, basta trocar o chamador\npor `client.from(\"tabela\")` normal.",
    "source_path": "src/lib/untyped-table.ts",
    "audience": [],
    "content_hash": "884cf47de22cc1f11c1b3c4ca4e3da3e"
  },
  {
    "doc_key": "rule:src/lib/whatsapp-guest-match.ts:0",
    "kind": "rule",
    "title": "Regra em whatsapp-guest-match.ts",
    "content": "Identificação do hóspede no WhatsApp — SOMENTE por dados da API Channex\n(`property_reservations.guest_contacts`): telefone cadastrado ou código da\nreserva. Nunca por nome e nunca pelo acesso ao guia.",
    "source_path": "src/lib/whatsapp-guest-match.ts",
    "audience": [],
    "content_hash": "9867ae0c8fb6559d6dd93153f2d860ef"
  },
  {
    "doc_key": "rule:src/lib/whatsapp-send.server.ts:0",
    "kind": "rule",
    "title": "Regra em whatsapp-send.server.ts",
    "content": "Envio pelo WhatsApp — EM STANDBY desde 10/11/2026 (ver `whatsapp-standby.ts`). A integração Sinch foi removida;\no envio devolve um resultado controlado, sem lançar e sem gravar nada, até a Cloud API oficial da Meta entrar.\nFora de `whatsapp.functions.ts` porque aquele arquivo também vai ao cliente.",
    "source_path": "src/lib/whatsapp-send.server.ts",
    "audience": [],
    "content_hash": "1929b86020ecb2643e84872fdf91fa17"
  },
  {
    "doc_key": "rule:src/lib/window-restore.ts:0",
    "kind": "rule",
    "title": "Regra em window-restore.ts",
    "content": "RECARREGAR = VOLTAR À ÚLTIMA TELA ABERTA (pedido do titular, 30/11/2026).\n\n`useRestorableState` substitui o `useState` do estado que abre uma janela (ou qual item,\naba ou detalhe está aberto nela). Enquanto o valor difere do inicial, ele fica guardado no\nsessionStorage, por página. Ao RECARREGAR, cada janela relê o seu valor uma única vez e\nreabre como estava — janela dentro de janela inclusive, porque cada nível guarda o seu.\n\n- Fechar a janela (valor volta ao inicial) apaga o registro.\n- Sair da página/desmontar a janela apaga o registro (navegação normal não reabre nada).\n Recarregar não roda a desmontagem do React, então o registro sobrevive só ao reload.\n- EXCEÇÃO (Fase 48.2, 13/12/2026): saída pela tela de bloqueio (reautenticação ou as 2 h)\n CONGELA o registro (`freezeWindowRestoreForReauth`): a desmontagem não apaga nada, e a volta\n pela entrada (carregamento completo na mesma aba) reabre a mesma tela, janelas e etapas.\n Se quem entrar de volta for outra pessoa, o registro congelado é descartado.\n- App fechado de vez = sessionStorage zerado: nada volta (regra da primeira página do menu).\n- Os dados de dentro da janela são relidos do servidor; guardamos só QUAL janela e QUAIS\n identificadores (ids, datas, filtros), nunca os números.",
    "source_path": "src/lib/window-restore.ts",
    "audience": [],
    "content_hash": "88bf81e6b75236d6b4704c84e640b505"
  },
  {
    "doc_key": "rule:stage",
    "kind": "rule",
    "title": "Regra — stage",
    "content": "A ETAPA que a barra lateral pinta. Atraso sobrepõe a fase: uma data que já\npassou sem a ação feita é o único estado que precisa gritar mais alto que\n\"em que ponto da esteira eu estou\".",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "3b40e2414a6dfdd54dd553d8a087c251"
  },
  {
    "doc_key": "rule:Stage",
    "kind": "rule",
    "title": "Regra — Stage",
    "content": "PASSO A PASSO DO NOVO ASSINANTE (board da jornada, 3.1 → 9.2; titular, 13/12/2026).\n\nEnquanto a conta não tem anúncio ativo (sem assinatura) o painel não existe: só este cartão, sem menu, com o\nbotão da conta (2.4) e o botão de ajuda. O passo sai do estado real da conta (`getOnboardingState`), então o\nsistema sempre reabre onde o cliente parou, em qualquer aparelho. Dentro de um passo, o componente segura a\ntela até a pessoa tocar em \"Continuar\" (ex.: 8.4 \"Anúncios Importados!\" não pula sozinho para a etapa 5).",
    "source_path": "src/components/onboarding/OnboardingJourney.tsx",
    "audience": [],
    "content_hash": "88adaa65720429ff0c9db03394b6747d"
  },
  {
    "doc_key": "rule:STAGE_TEXT",
    "kind": "rule",
    "title": "Regra — STAGE_TEXT",
    "content": "O PERÍODO NA MESMA COR DA BARRA LATERAL (pedido explícito, 29/11/2026, print da \"Fila de Limpeza\": a barra\nvinha âmbar e as datas laranja). As datas do card leem a MESMA etapa que a barra — as duas sempre com a\ncor do status da reserva.",
    "source_path": "src/components/dashboard/card-colors.ts",
    "audience": [],
    "content_hash": "64ea15bd085eadfe280567bd01ccb710"
  },
  {
    "doc_key": "rule:StageRow",
    "kind": "rule",
    "title": "Regra — StageRow",
    "content": "Corpo de `advanceArrival`, extraído pra função independente (pedido\nexplícito, 06/09/2026): reaproveitado tanto pelo clique manual em\n\"Confirmar checkout\" (via `advanceArrival` abaixo, com o client de sessão\ndo usuário) quanto pela confirmação automática de checkout no corte\noficial do imóvel (`runAutoCheckoutScan`, em `auto-checkout.server.ts`, com\n`supabaseAdmin` — sem sessão de usuário, roda por cron). Aceita qualquer\n`SupabaseClient<Database>`: um client de sessão (RLS do usuário) ou o\nadmin (bypassa RLS, usado pelo cron). `byUserId` só é usado no avanço de\nlimpeza (`from: \"cleaning\"`), pra registrar quem concluiu — omitido no\ncron, que não tem um usuário humano por trás da ação.",
    "source_path": "src/lib/dashboard.functions.ts",
    "audience": [],
    "content_hash": "0a66b0395b5ec192d08269c0484985eb"
  },
  {
    "doc_key": "rule:StakeholderStatusControl",
    "kind": "rule",
    "title": "Regra — StakeholderStatusControl",
    "content": "Controle de situação do stakeholder — mesma regra em qualquer lugar que o\nusa (card compacto da lista/Kanban ou cabeçalho da ficha de detalhes):\nqualquer mudança de status exige a data real da efetivação, e \"Ativo\" com\ndata futura pede o estágio real (Documentação/Contrato/Assinatura) até lá.",
    "source_path": "src/components/stakeholders/StakeholderStatusControl.tsx",
    "audience": [],
    "content_hash": "4f4bdb312e07754d9b3c496e916632a9"
  },
  {
    "doc_key": "rule:StatChip",
    "kind": "rule",
    "title": "Regra — StatChip",
    "content": "O CHIP DO CARTÃO — proposta A aprovada em 04/10/2026 (\"parece ter ficado\nbom... vamos implementar para fazer um teste\"), a visão de Registros\nadaptada ao cartão da página Guias (foto à esquerda, proprietário com o\nícone de mensagem, título em uma linha). No lugar da barra de progresso de\nGuias entram dois chips: pendências (rosa terroso = há o que resolver) e\nregistros (neutro = acervo, prova). Cada um abre a MESMA lista de antes —\nnenhuma regra, ordem ou dado mudou, só a forma.\n\n`forwardRef` + spread: o gatilho do Popover (`asChild`) injeta ref, onClick\ne aria-* aqui dentro. O texto que a linha antiga dizia (\"2 pendências\") vai\npara `aria-label` e `title`, para leitor de tela e para o toque longo.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "49111109435e6d49fa2d8ca95eb958eb"
  },
  {
    "doc_key": "rule:StatDisplayCard",
    "kind": "rule",
    "title": "Regra — StatDisplayCard",
    "content": "Card de estatística pura (sem lista/detalhe por trás) — usado para\n\"Limpezas Realizadas\" e \"Custo Total Limpeza\". Mesmo visual dos KpiCards,\nmas não abre popup: é só um número agregado, \"Hoje\" (fuso de São Paulo).\nQuando `breakdown` vem preenchido, mostra o mesmo tooltip \"i\" usado na\nvisualização de engajamento, listando quais imóveis entraram na conta.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "545c4cb92effd8e79a487b3b34f797a6"
  },
  {
    "doc_key": "rule:StatHead",
    "kind": "rule",
    "title": "Regra — StatHead",
    "content": "CABEÇALHO DO CARTÃO DE NÚMERO (pedido do cliente, 09/11/2026, \"para todo o\nsistema\"): o TÍTULO fica centralizado no cartão sem contar o ícone; o ícone\né puro (sem caixinha de fundo) e fica colado à esquerda do título, fora do\ncálculo do centro. O espaço do ícone é reservado\nsó à esquerda (pl-5): o título longo reticencia exatamente na margem direita do cartão, à mesma distância que o ícone\ncomeça da margem esquerda (17/11/2026); o conjunto ícone+título continua centralizado.",
    "source_path": "src/components/ds/StatCard.tsx",
    "audience": [],
    "content_hash": "a9d8d3a6b9c00d47d905c5776882551b"
  },
  {
    "doc_key": "rule:StatusSection",
    "kind": "rule",
    "title": "Regra — StatusSection",
    "content": "SEÇÃO DE STATUS — o MESMO cabeçalho da página Guias (pedido explícito,\n03/10/2026: \"deixar a visão em registros tão clean quanto a da página\nguias... colocar o título/status exatamente como colocamos na aba guias\").\nSaiu o quadrante de fundo: o título fica centrado entre dois fios na cor do\nstatus, e os cartões ocupam a largura inteira, alinhados com a busca e o\nresumo.\n\nAjuste aprovado no mesmo dia (mockup L1b): a contagem é SÓ O NÚMERO, colada\nao título (\"remova a palavra imóveis... coloque ao lado do título\"), e o\nconjunto ícone + título + número fica centrado na LARGURA TOTAL, não no\nespaço que sobra — por isso as duas colunas laterais são iguais\n(`minmax(0,1fr)`) e os fios podem encolher até zero. O ordenar fecha a\nlinha à direita.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "d5d116dba4d2a621c8a988e998b1996b"
  },
  {
    "doc_key": "rule:StayBarKind",
    "kind": "rule",
    "title": "Regra — StayBarKind",
    "content": "BARRAS \"JÁ ACESSEI O AIRBNB!\" / \"JÁ SAÍ DO AIRBNB!\" — mockup aprovado em\n24/09/2026 (canvas \"Guia — barras de check-in e check-out\").\n\nFica fixa logo ACIMA do menu inferior do guia, em qualquer aba. Um toque\nsó, sem pergunta extra. Depois do toque:\n \"Avisando…\" → confirmação (\"Excelente estadia! :D\" / \"Obrigado e boa\n viagem!\") com o botão \"Desfazer\" por 5 segundos → a barra some.\nO \"Desfazer\" segue o mesmo desenho do painel (borda em gradiente da marca e\na linha que esvazia nos 5 s — `UndoActionBar`), pedido explícito do mesmo\ndia: \"lembre-se de colocar também aquele 'Desfazer' com 5 segundos\".\n\nEsta peça só DESENHA; quem decide quando aparece, o que o toque faz e\nquando some é a página do guia (a mesma regra vale no onboarding e no guia).\n\n\"BLOQUEADA\" (pedido explícito, 24/09/2026): antes do horário previsto de\nchegada (o padrão do imóvel, ou um horário antecipado pela EQUIPE), a\nfaixa \"Já acessei o Airbnb!\" NÃO PODE sumir — ela continua visível, só\nentra num visual \"apagado\" (cinza, sem o gradiente verde) e o toque não\nconfirma nada: quem decide o que acontece no toque é a página do guia\n(`onTap`), que mostra o motivo (ex.: toast) em vez de marcar o check-in.\nAqui dentro `locked` só troca o visual e a legenda por `lockedReason` —\nnunca desliga o `onClick`.",
    "source_path": "src/components/guide/StayActionBar.tsx",
    "audience": [],
    "content_hash": "ac065d752954bcb584fd1bbfa3fcfdd6"
  },
  {
    "doc_key": "rule:StayPhase",
    "kind": "rule",
    "title": "Regra — StayPhase",
    "content": "Fase da hospedagem, SEMPRE derivada no servidor a partir de dados confiáveis.\nRefinamento do tipo do documento: `no_show` existe no banco como estado real\n(`guest_arrival_status.status = 'no_show'`), então ganhou fase própria.",
    "source_path": "src/lib/guest-ai/types.ts",
    "audience": [],
    "content_hash": "430ce90aa43a737e08f3415cbaa0154a"
  },
  {
    "doc_key": "rule:StayRange",
    "kind": "rule",
    "title": "Regra — StayRange",
    "content": "Regra única de conflito do BLOQUEIO MANUAL do calendário (17/10/2026).\n\nUm bloqueio \"de A até B\" ocupa as NOITES A … B-1 (B = dia de saída, como em\numa reserva). Uma reserva ativa ocupa as noites checkin … checkout-1. Os\ndois se chocam quando compartilham pelo menos uma noite:\n reserva.checkin < B && reserva.checkout > A\n(checkout no dia A, ou check-in no dia B, NÃO conflita — é o \"giro\").\n\nO calendário usa isso para avisar na hora; o servidor usa a MESMA função\ncomo trava final (`createManualBlock`), então um clique atrasado ou uma\nchamada direta nunca bloqueiam por cima de hóspede.",
    "source_path": "src/lib/manual-block-conflict.ts",
    "audience": [],
    "content_hash": "d0cdacb4ef7f53387ac6794e671a033c"
  },
  {
    "doc_key": "rule:stayTagClass",
    "kind": "rule",
    "title": "Regra — stayTagClass",
    "content": "Etiqueta de status do card do chat (27/11/2026): a cor é SEMPRE a da etapa da reserva, a mesma da barra lateral\ne do período (laranja saída, verde estadia, azul chegada, vermelho cancelada); sem etapa, neutra.",
    "source_path": "src/components/handoff/stay-view.tsx",
    "audience": [],
    "content_hash": "d2e56267b692f5729a366339d1b19588"
  },
  {
    "doc_key": "rule:stepAuthor",
    "kind": "rule",
    "title": "Regra — stepAuthor",
    "content": "Check-in/check-out concluído: o evento, se houver; senão a nota do carimbo diz a\n origem — equipe (com o nome de quem confirmou), sistema ou o hóspede pelo Guia Digital.\n A nota vem antes de `manual_created_by` porque a mesma linha também guarda o autor\n da previsão, que não é quem confirmou quando a confirmação veio do hóspede.",
    "source_path": "src/lib/reservation-journey.functions.ts",
    "audience": [],
    "content_hash": "a60e887694920da7aaff4875a9848b02"
  },
  {
    "doc_key": "rule:StepText",
    "kind": "rule",
    "title": "Regra — StepText",
    "content": "Texto de uma etapa de chegada: as tags `[[tag:senhas-acesso]]` viram um chip\n(que leva à aba do código) e `[[info:...]]` sem valor conhecido aqui mostra só\no rótulo — o texto cru com colchetes nunca aparece.",
    "source_path": "src/components/dashboard/PropertyAccessButton.tsx",
    "audience": [],
    "content_hash": "62c0abe03a1ff3c254ddea1cf576f71c"
  },
  {
    "doc_key": "rule:StrictSenderOptions",
    "kind": "rule",
    "title": "Regra — StrictSenderOptions",
    "content": "Remetente ESTRITO (IA, 05/11/2026): `expectedChannelId` é a conta resolvida e validada pela política\nde identidade de envio (`airbnb_sender_pref` do próprio tenant, anúncio do imóvel da conversa). Em modo\nestrito NÃO existe fallback silencioso: se a preferida falhar, ou se a conta que de fato enviaria (preferida\nou canal da thread) não for a esperada, a função LANÇA e nada é enviado.",
    "source_path": "src/lib/channex-messages.server.ts",
    "audience": [],
    "content_hash": "f2c23771c4ca8e53b45c13e2e1150946"
  },
  {
    "doc_key": "rule:STRIPE_PUBLISHABLE_KEY",
    "kind": "rule",
    "title": "Regra — STRIPE_PUBLISHABLE_KEY",
    "content": "Janela \"Cadastrar/Atualizar cartão\" (mockup aprovado, 10/11/2026): o formulário da Stripe (Elements)\ndentro de uma janela do sistema, nas cores do tema. Os dados do cartão vão direto para a Stripe e\nnunca passam pelos servidores da ConciergeIA. Sem a chave pública configurada, quem chama usa o\ncaminho antigo (página da Stripe).",
    "source_path": "src/components/billing/CardSetupDialog.tsx",
    "audience": [],
    "content_hash": "045d339ca1260a3c7167ebd080715747"
  },
  {
    "doc_key": "rule:stripeTiersFor",
    "kind": "rule",
    "title": "Regra — stripeTiersFor",
    "content": "Faixas do preço da Stripe para uma condição (modo volume). A faixa do piso tem valor fixo e\nvalor por anúncio zero, então a Stripe nunca cobra abaixo do piso.",
    "source_path": "src/lib/billing/listing-billing.ts",
    "audience": [],
    "content_hash": "81c12d0437357bedca08bc625aa0a3dc"
  },
  {
    "doc_key": "rule:Switch",
    "kind": "rule",
    "title": "Regra — Switch",
    "content": "Chave padrão do sistema (REGRA GLOBAL, 02/12/2026 — modelo aprovado nos cards da página Imóveis): 24×14px,\nLIGADA verde (trilha rgba(127,183,154,0.35) + bolinha #7fb79a) e DESLIGADA cinza ofuscado (trilha foreground 8%\n+ bolinha muted-foreground). Vale para TODAS as chaves do sistema; `size=\"lg\"` (36×20px) só existe para o caso\nraro de precisar de alvo de toque maior.",
    "source_path": "src/components/ui/switch.tsx",
    "audience": [],
    "content_hash": "493b7a83dda4595a6fc46e7277616055"
  },
  {
    "doc_key": "rule:syncAccountListing",
    "kind": "rule",
    "title": "Regra — syncAccountListing",
    "content": "Sincroniza UM anúncio de qualquer canal da conta (somente leitura na Channex:\nnunca envia ARI/preço). Grava/atualiza `property_listing_raw_data` e reindexa o imóvel.",
    "source_path": "src/lib/channex-listing.server.ts",
    "audience": [],
    "content_hash": "87bce06f0ca628097d568d08bc58fc49"
  },
  {
    "doc_key": "rule:syncAirbnbPair",
    "kind": "rule",
    "title": "Regra — syncAirbnbPair",
    "content": "Sincronização em massa (\"de → para\"): o cliente chama uma vez por PAR, assim a janela mostra o progresso\nreal e uma falha não derruba os demais. Cada par é OU um imóvel existente (`propertyId`) OU um anúncio\nsem imóvel que vira imóvel novo (`ownerId`). Escolher imóvel existente só vale para imóvel ainda sem\nintegração (clientes anteriores à obrigatoriedade); imóvel novo segue a importação de sempre.",
    "source_path": "src/lib/airbnb-account.functions.ts",
    "audience": [],
    "content_hash": "903fc815df8b6f1fa469ec187419da7e"
  },
  {
    "doc_key": "rule:syncBlockAvailabilityFn",
    "kind": "rule",
    "title": "Regra — syncBlockAvailabilityFn",
    "content": "Envio aos anúncios depois de gravar/liberar (a fila já foi gravada pela própria ação): recalcula a\ndisponibilidade do imóvel e de TODOS os anúncios ligados a ele (inclusive o gêmeo) na Channex, que\npropaga ao Airbnb. Devolve `{ connected, ok }` — nunca lança por falha de envio.",
    "source_path": "src/lib/manual-blocks.functions.ts",
    "audience": [],
    "content_hash": "e72415a1e05c220e84cbda2566f58160"
  },
  {
    "doc_key": "rule:SyncedDot",
    "kind": "rule",
    "title": "Regra — SyncedDot",
    "content": "Regra do titular (13/12/2026, sistema inteiro): campo que chega sozinho do Airbnb e não se edita aqui\nganha, ao lado do título, uma bolinha verde com check (\"Sincronizado com o Airbnb\", sem horário) quando\nveio preenchido, ou um triângulo amarelo quando veio em branco. Ao clicar, abre um balãozinho.",
    "source_path": "src/components/ds/SyncedDot.tsx",
    "audience": [],
    "content_hash": "56f98a6622b58e4f714f31c9c9085690"
  },
  {
    "doc_key": "rule:syncListingBasePriceToMinRate",
    "kind": "rule",
    "title": "Regra — syncListingBasePriceToMinRate",
    "content": "Alinha o Preço Básico do anúncio do imóvel à menor diária futura publicada pela ferramenta de preços.\nSó age em anúncio MAPEADO de conta em Modo Full. Nunca lança.",
    "source_path": "src/lib/channex-pricing-align.server.ts",
    "audience": [],
    "content_hash": "1ba8f712a1a0ac12a5a679c6b38878a2"
  },
  {
    "doc_key": "rule:syncListings",
    "kind": "rule",
    "title": "Regra — syncListings",
    "content": "Depois de gravar/liberar: fecha (ou reabre) as datas em TODOS os anúncios do imóvel — o principal e o\n gêmeo, nos dois sentidos — pela Channex. Roda fora do pedido de gravar para a tela nunca ficar presa.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "543521cbc2636015c7611f3452c2b283"
  },
  {
    "doc_key": "rule:syncPendingPlatformEvents",
    "kind": "rule",
    "title": "Regra — syncPendingPlatformEvents",
    "content": "Autocura: reaplica as avaliações recebidas por webhook que ainda não estão na reserva (webhook perdido, ou\nrecebidas antes desta versão). Barato: só banco, nenhuma chamada à Channex.",
    "source_path": "src/lib/channex-platform-events.server.ts",
    "audience": [],
    "content_hash": "aa0128c5645f2f372368216b29ec689b"
  },
  {
    "doc_key": "rule:syncPilotAvailability",
    "kind": "rule",
    "title": "Regra — syncPilotAvailability",
    "content": "Realinha a disponibilidade real (após reservas novas/canceladas). Com `channexPropertyId`,\nrecalcula só o anúncio afetado e seus gêmeos (rápido, não estoura o limitador); sem, todos.",
    "source_path": "src/lib/channex-mapping.server.ts",
    "audience": [],
    "content_hash": "a1ec614bc7974315b3b4ed2c9d4b4c95"
  },
  {
    "doc_key": "rule:syncRealAvailability",
    "kind": "rule",
    "title": "Regra — syncRealAvailability",
    "content": "Exporta a disponibilidade REAL do anúncio para a Channex (que o PriceLabs lê):\nnoite reservada = 0, noite livre dentro da janela do anfitrião = 1, além dela = 0.\nSó o delta entra na outbox ARI (limitador 20/min). Preços não são tocados.",
    "source_path": "src/lib/channex-mapping.server.ts",
    "audience": [],
    "content_hash": "041135b7025149dc35cb59dbbdbfdaef"
  },
  {
    "doc_key": "rule:SyncRequiredGate",
    "kind": "rule",
    "title": "Regra — SyncRequiredGate",
    "content": "AVISO OBRIGATÓRIO \"SINCRONIZE SEUS IMÓVEIS\" (mockups aprovados, 14/10/2026).\n\nAparece em QUALQUER tela do painel, só para quem tem a permissão de vincular imóveis\n(Imóveis vinculados, escrita), e segura a tela até todos os imóveis sem integração\nestarem sincronizados com o Airbnb. Não tem \"X\" nem fecha com Esc/clique fora.\n\nNunca prende ninguém sem saída: o servidor só marca `blocking` quando existe conta do Airbnb\nativa E anúncio livre para ligar (imóvel que não está no Airbnb não trava o sistema).\nSe a consulta falhar, o aviso não aparece.",
    "source_path": "src/components/stakeholders/SyncRequiredGate.tsx",
    "audience": [],
    "content_hash": "9ce02e506e9664eeeea59420c584ebff"
  },
  {
    "doc_key": "rule:SystemRole",
    "kind": "rule",
    "title": "Regra — SystemRole",
    "content": "Papéis internos do sistema.\n\nREGRA ESTRUTURAL DO OWNER (documentada aqui, ainda NÃO aplicada):\n - OWNER sempre possui acesso total ao que estiver disponível para o tenant.\n - As permissões do OWNER nunca podem ser editadas, removidas ou rebaixadas.\n - Qualquer tentativa de gravar assignment para um OWNER deve ser rejeitada\n pelo Permission Service nas fases seguintes.",
    "source_path": "src/lib/permissions/permission.types.ts",
    "audience": [],
    "content_hash": "e4b58a484510d22147108fa1b06b17c5"
  },
  {
    "doc_key": "rule:TABLES",
    "kind": "rule",
    "title": "Regra — TABLES",
    "content": "AO VIVO PARA TODOS, EM TODO O PAINEL (pedido explícito, 01/10/2026):\n\"a atualização de toda e qualquer ação precisa ser instantânea para todos\nos usuários com a tela aberta\". Um único canal escuta as tabelas de\noperação e, a qualquer mudança (de qualquer pessoa), relê o que está na\ntela. O banco só entrega mudanças que a pessoa pode ver (RLS), então não há\nvazamento entre contas. Ao voltar para a aba ou reconectar, relê também —\no celular em segundo plano derruba a conexão ao vivo.",
    "source_path": "src/components/LiveSync.tsx",
    "audience": [],
    "content_hash": "4c17a7b19d20128a59447106ba788d37"
  },
  {
    "doc_key": "rule:TASK_AGE_VISIBLE_DAYS",
    "kind": "rule",
    "title": "Regra — TASK_AGE_VISIBLE_DAYS",
    "content": "\"Aberta há N dias\" só entra na linha depois de uma semana.\n\nFoi a informação que o usuário pediu e a que mais poluiu quando apareceu em\ntudo: numa lista criada hoje, nove linhas dizendo \"aberta hoje\" não informam\nnada — só ocupam a linha de apoio. Data de abertura é sinal de pendência\nESQUECIDA, e uma pendência só começa a ser esquecida depois de um tempo.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "68c61871b8996a0cedf9af8707e53392"
  },
  {
    "doc_key": "rule:TASK_BUCKET_SELECTED",
    "kind": "rule",
    "title": "Regra — TASK_BUCKET_SELECTED",
    "content": "SELEÇÃO DO CONTADOR: um traço na borda DIREITA, e nada mais (pedido\nexplícito, 09/09/2026).\n\nAntes era um anel fechado em volta do contador — que, dentro de um diálogo\nque já é uma caixa, virava caixa dentro de caixa dentro de caixa. O traço\ndiz \"é este\" com um elemento só; o esfumado até ele existe para o traço não\nparecer um pedaço solto de borda.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "709febd5233eead2c4a01689dc766031"
  },
  {
    "doc_key": "rule:TASK_COLUMNS",
    "kind": "rule",
    "title": "Regra — TASK_COLUMNS",
    "content": "A PENDÊNCIA MORRE COM O REGISTRO (19/09/2026, pedido do cliente com print:\n\"o checklist de pendências não está replicando fielmente a lista de\nregistros — ao excluir algum, ele não atualiza no card de limpeza\").\n\nAntes, apagar o registro deixava a pendência que ele criou viva: o card da\nlimpeza continuava cobrando uma coisa que já não existia em lugar nenhum.\nAgora a pendência é apagada junto, com três travas: só se AINDA ESTIVER EM\nABERTO (uma já concluída é histórico de gasto/execução, não some), só se\nNENHUM outro registro apontar para ela, e ela volta inteira se a pessoa\ntocar em \"Desfazer\".",
    "source_path": "src/lib/reservation-records.functions.ts",
    "audience": [],
    "content_hash": "b9928870ec504ba5c9db66d1e7871fe2"
  },
  {
    "doc_key": "rule:TaskBucket",
    "kind": "rule",
    "title": "Regra — TaskBucket",
    "content": "QUATRO faixas, não cinco (mockup aprovado, 09/09/2026).\n\nUma versão anterior separava \"próximos 7 dias\" de \"depois\". A separação\nparecia mais informativa e não era: quem abre Pendências decide entre\n\"resolver agora\" e \"não é para agora\", e as duas faixas futuras respondiam a\nmesma coisa. Pior, elas obrigavam a um quinto contador que aparecia sozinho\nna barra com um rótulo — \"DEPOIS\" — que ninguém tinha visto antes. Uma\nfaixa \"A vencer\" cobre as duas e a soma continua fechando com o total.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "2c539d7907987fbd9b3419746ecfd83f"
  },
  {
    "doc_key": "rule:TaskChoiceMenu",
    "kind": "rule",
    "title": "Regra — TaskChoiceMenu",
    "content": "Seletor \"agrupar por\" / \"ordenar por\" — o mesmo botão para os dois, porque\nsão o mesmo gesto. O rótulo é sempre a escolha ATUAL: quem olha a barra sabe\ncomo a lista está organizada sem abrir nada, que era a vantagem desta opção\nsobre esconder tudo atrás de um botão só.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "7b21d5477bb8cf8fb021dacae42555a5"
  },
  {
    "doc_key": "rule:TaskCompletion",
    "kind": "rule",
    "title": "Regra — TaskCompletion",
    "content": "Uma marca de \"feito\" pra uma pendência RECORRENTE numa limpeza\nespecífica — não fecha a pendência, só registra que aquela ocorrência já\nfoi resolvida (ela volta pendente na próxima).",
    "source_path": "src/lib/tasks-types.ts",
    "audience": [],
    "content_hash": "ce380fc7778abe7ac0d0a342ab877beb"
  },
  {
    "doc_key": "rule:TaskFormGroup",
    "kind": "rule",
    "title": "Regra — TaskFormGroup",
    "content": "Título de seção do formulário de pendência. Usa `ds-eyebrow` — o rótulo\npequeno padrão do Design System, o mesmo dos cards de indicador — em vez de\num 9.5px extrabold inventado só aqui, que era o menor texto de toda a tela\ne não existia em nenhum outro lugar do sistema.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "cfe839b931d891cf965c39d6d5d493ec"
  },
  {
    "doc_key": "rule:TaskGroupBy",
    "kind": "rule",
    "title": "Regra — TaskGroupBy",
    "content": "PENDÊNCIAS — O RACIONAL DA TELA (pedido explícito, 09/09/2026, com mockups\naprovados).\n\nA tela antiga agrupava por proprietário / imóvel / imóvel+hóspede. Isso\nresponde \"de quem é isto\", que é uma pergunta de ARQUIVO. Quem abre\nPendências no meio do dia está perguntando outra coisa: \"o que eu resolvo\nagora\". Por isso o eixo padrão passou a ser TEMPO + PRIORIDADE, e imóvel /\nproprietário viraram uma escolha de agrupamento — continuam ali, só deixaram\nde mandar na ordem.\n\nO problema de agrupar por imóvel é que isso QUEBRA A FILA: numa fila única a\npior pendência do dia é sempre a primeira linha; agrupada, ela pode estar no\nterceiro grupo. A saída é o cabeçalho do grupo CARREGAR a urgência (barra na\ncor do pior caso + pílulas \"N atrasada\"/\"N hoje\") e os grupos virem\nordenados pelo pior caso de cada um. A fila continua existindo — só passa a\nser entre imóveis, não entre pendências.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "4f58358fdfda86f9671072a193dad782"
  },
  {
    "doc_key": "rule:TaxRegime",
    "kind": "rule",
    "title": "Regra — TaxRegime",
    "content": "Perfil · quadrante Empresa (CNPJ). Tipos e regras puras, usados pelo servidor e pela tela.\nRegra do produto (17/11/2026): o CNPJ SEMPRE passa pela consulta na Receita; o que a Receita devolve entra\nbloqueado (só o suporte altera). Só ficam abertos os campos que a Receita não informa: inscrição municipal e,\nquando ela não traz, e-mail, telefone, nome fantasia e (para quem não é do Simples) o regime tributário.",
    "source_path": "src/lib/company-profile.shared.ts",
    "audience": [],
    "content_hash": "4f8022e47e4b867d033bef519ba04d51"
  },
  {
    "doc_key": "rule:TEAM",
    "kind": "rule",
    "title": "Regra — TEAM",
    "content": "Ação da equipe (02/11/2026): nunca \"Autor não registrado\". O nome de quem\n gravou (`manual_created_by`/`cleaning_done_by`); sem ele, ou sem perfil, \"Equipe\".",
    "source_path": "src/lib/reservation-journey.functions.ts",
    "audience": [],
    "content_hash": "6a51ac0ea4aff905f371434f2a8b9faf"
  },
  {
    "doc_key": "rule:teamAlreadyAnswered",
    "kind": "rule",
    "title": "Regra — teamAlreadyAnswered",
    "content": "Falas da equipe (não notas) depois do pedido e o veredito \"já respondeu este assunto?\". Sem fala da equipe ⇒\n`not_answered` sem modelo. Nunca lança (erro ⇒ `unknown`).",
    "source_path": "src/lib/guest-ai-decision.server.ts",
    "audience": [],
    "content_hash": "ccdf49b71bc2d77f9a43299bd75fc0f1"
  },
  {
    "doc_key": "rule:teamOrNegotiationBlock",
    "kind": "rule",
    "title": "Regra — teamOrNegotiationBlock",
    "content": "Diretriz do titular (07/11/2026): pausa humana, atendente, chamado aberto, problema ou negociação NÃO\nsuspendem os registros nos cards — uma situação não tem a ver com a outra. Só exige o estado da conversa.",
    "source_path": "src/lib/guest-ai/ops/policy.ts",
    "audience": [],
    "content_hash": "84d07ae09ad73ab493098fa0c07251fa"
  },
  {
    "doc_key": "rule:TELA_CHEIA_CLASS",
    "kind": "rule",
    "title": "Regra — TELA_CHEIA_CLASS",
    "content": "TELA CHEIA NO CELULAR (pedido explícito, 22/11/2026 — mockups \"TelaCheia-01/02\"): toda janela com\ninformação ELÁSTICA (listas que crescem: KPIs do Dashboard, listas do Financeiro, registros e pendências\ndo imóvel…) ocupa o aparelho inteiro abaixo de `lg` — sem margens, sem raio, sem sombra, cabeçalho no\ntopo e o \"X\" de canto. No computador (lg+) nada muda. A regra ANTICORTE continua valendo: a lista\ntermina sempre num card inteiro e o rodapé fica colado embaixo (o espaço que sobra fica entre os dois).",
    "source_path": "src/lib/tela-cheia.ts",
    "audience": [],
    "content_hash": "9d3fffbd67a92d9b0240b59a7d358147"
  },
  {
    "doc_key": "rule:templateSimilarity",
    "kind": "rule",
    "title": "Regra — templateSimilarity",
    "content": "Semelhança (Jaccard) entre duas mensagens do anfitrião. Mensagem programada da conta muda só o nome do hóspede\ne as datas; fala humana escrita na hora quase nunca se repete assim em outra conversa.",
    "source_path": "src/lib/channex-messages.server.ts",
    "audience": [],
    "content_hash": "709408a123a0bf87a3c168c3bddfb02f"
  },
  {
    "doc_key": "rule:TENANT_ACCESS_DENIED_MESSAGE",
    "kind": "rule",
    "title": "Regra — TENANT_ACCESS_DENIED_MESSAGE",
    "content": "ESCOPO MULTI-TENANT EM CÓDIGO (Fase 47, 13/12/2026 — defesa em profundidade contra IDOR).\n\nO RLS do banco já recorta tarefas, imóveis e lançamentos por conta. Estas checagens repetem a MESMA regra no\nservidor, ANTES de qualquer escrita/leitura sensível, para que um UUID de outro anfitrião seja recusado mesmo\nse uma política do banco for afrouxada por engano:\n - as linhas são localizadas com o cliente de serviço (só colunas de dono/escopo, nunca dados), para que a\n decisão não dependa do próprio RLS que está sendo reforçado;\n - a autorização usa as funções oficiais do banco com a sessão do usuário (`user_can_access_property`,\n `is_account_member`, `member_sees_all_properties`, `has_role`), espelhando a política\n \"Account can manage tasks\" (titular OU membro ativo que enxerga o imóvel; sem imóvel, membro com acesso a\n todos os imóveis);\n - qualquer id inexistente, de outra conta ou fora do recorte do membro recusa a operação INTEIRA com a mesma\n frase (sem diferenciar \"não existe\" de \"não é seu\");\n - falha ao consultar = recusa (fail-closed), com frase simples.\nLeitura (detalhe financeiro) aceita também o administrador do SaaS, como a política \"SaaS admin reads all\";\nescrita nunca, como o RLS de escrita.",
    "source_path": "src/lib/tenant-scope.server.ts",
    "audience": [],
    "content_hash": "47d236b55091786700d6c0b9ac61068d"
  },
  {
    "doc_key": "rule:tenantScope",
    "kind": "rule",
    "title": "Regra — tenantScope",
    "content": "ESCOPO MULTI-TENANT (Fase 47, 13/12/2026): antes de qualquer escrita, as tarefas (e os vínculos de uma tarefa\nnova) são conferidas contra a conta autorizada, em código, além do RLS. UUID de outro anfitrião ⇒\n\"Acesso negado: recurso não pertence à sua conta.\" e nada é gravado.",
    "source_path": "src/lib/tasks.functions.ts",
    "audience": [],
    "content_hash": "cc6c1f825713317fadaa9f296d9870bd"
  },
  {
    "doc_key": "rule:ThemeToggle",
    "kind": "rule",
    "title": "Regra — ThemeToggle",
    "content": "Botão claro/escuro do sistema (08/10/2026).\n\nNÃO cria tema novo: usa o que já existia — a classe `dark` no <html> e a\nchave `sg-theme` no localStorage.\n\nTEMA FIXADO ATÉ A PESSOA TROCAR (pedido explícito, 08/10/2026): a escolha\nfica em `sg-theme` e o script de `__root.tsx` a aplica no <html> ANTES da\nprimeira pintura, em todo acesso — por isso o sistema abre já no tema certo,\nsem \"piscar\" no outro. Sem escolha salva, vale o tema do aparelho.\n\nO ícone troca só por CSS (variante `dark:`), nunca por estado do React: um\nestado iniciado em \"claro\" e corrigido depois do carregamento faria o ícone\nerrado aparecer por um instante em quem usa o tema escuro.\n\nMesmo tamanho do botão de menu do cabeçalho (alvo 44px, ícone 20px).",
    "source_path": "src/components/ThemeToggle.tsx",
    "audience": [],
    "content_hash": "1b44633a41a3c4f87b940271ef69d1e6"
  },
  {
    "doc_key": "rule:THIRD_PERSON_HOST",
    "kind": "rule",
    "title": "Regra — THIRD_PERSON_HOST",
    "content": "ANFITRIÃO EM TERCEIRA PESSOA (06/12/2026, diretiva do titular, caso Pedro · Studio 102: \"aguardando a confirmação do\nanfitrião aqui pela plataforma. Assim que ele aceitar...\"). A IA é a voz da hospedagem: o anfitrião/proprietário\nnunca aparece como um terceiro que decide; bastidores só como \"nossa equipe interna\" / \"nossa equipe\".",
    "source_path": "src/lib/guest-ai/validation/commitment-text.ts",
    "audience": [],
    "content_hash": "5d7704887f874741b9b1e9fa9c00e76f"
  },
  {
    "doc_key": "rule:timeToMinutes",
    "kind": "rule",
    "title": "Regra — timeToMinutes",
    "content": "Lógica de janela de horário (check-in/check-out) usada pelo seletor de\nhorário do HÓSPEDE no guia (novo, 24/09/2026 — mockup \"Previsão — seletor\nde horário do hóspede\").\n\nEspelha, de propósito, o mesmo algoritmo já usado no editor de previsão do\npainel (`PredictedEditor` em `OperationWorkspace.tsx`: `allowedWindowPhrase`\n/ `isTimeWithin`) — inclusive o tratamento de janela que \"vira a noite\"\n(ex.: checkout liberado às 23:00 da véspera, limite às 15:00). Vive num\narquivo à parte (em vez de importar direto do componente do painel) para\nnão acoplar uma tela pública ao arquivo do dashboard — mas qualquer ajuste\nna regra de janela feito ali precisa ser espelhado aqui também.",
    "source_path": "src/lib/time-window.ts",
    "audience": [],
    "content_hash": "ed7b56a55cbb4d0f1c52cd3a6f0b8a11"
  },
  {
    "doc_key": "rule:TIPOS_DE_TEXTO",
    "kind": "rule",
    "title": "Regra — TIPOS_DE_TEXTO",
    "content": "CAMPO DE UMA LINHA SEGUE A DIGITAÇÃO (pedido explícito, 08/10/2026):\n\"toda vez que tiver um campo digitável inline, ou seja, que continue em uma\nlinha única, o visor da tela deve acompanhar a digitação — se a escrita for\nmaior que a largura do campo, o usuário deve conseguir ver sempre a parte\nfinal da escrita\".\n\nÉ uma regra GLOBAL, num lugar só: vale para todo `<input>` de texto do\nsistema, atual ou futuro, sem cada tela precisar lembrar dela. O navegador já\ncostuma rolar sozinho, mas falha justamente onde mais dói — celulares com o\nteclado aberto, campos com `padding` reservado para botão (o \"x\" de limpar\nda busca) e entrada por ditado/autocorreção. Aqui garantimos o resultado.\n\nSÓ SEGUE QUANDO O CURSOR ESTÁ NO FIM do texto. Se a pessoa tocou no meio da\npalavra para corrigir uma letra, o campo NÃO pode pular para o final — isso\ntiraria da tela justamente o trecho que ela está editando.\n\nNada de regra de negócio: só a rolagem horizontal do próprio campo.",
    "source_path": "src/lib/inline-field-follow.ts",
    "audience": [],
    "content_hash": "557e3ea1f016610a89936f3d64d4ea4b"
  },
  {
    "doc_key": "rule:toggleRow",
    "kind": "rule",
    "title": "Regra — toggleRow",
    "content": "Regra de abertura: a tela SEMPRE abre tudo recolhido e só uma seção fica\naberta por vez; dentro da seção ativa, quantas linhas quiser podem ficar abertas.",
    "source_path": "src/lib/playbook-build.ts",
    "audience": [],
    "content_hash": "b5a08f4025a8c30197e44a4d2ef4cd29"
  },
  {
    "doc_key": "rule:TOOLS_AND_INVESTIGATION",
    "kind": "rule",
    "title": "Regra — TOOLS_AND_INVESTIGATION",
    "content": "Investigação e uso das ferramentas (02/12/2026, diretiva do titular: sem teto artificial de tamanho; o roteiro\ncresce em PRINCÍPIOS de raciocínio, nunca em casos ou listas de proibições). Quando usar cada ferramenta e como\npesar o retorno; a lista do que cada uma faz está na descrição dela, que chega ao modelo junto.",
    "source_path": "src/lib/guest-ai/system-prompt.ts",
    "audience": [],
    "content_hash": "e6e7d0e3b0a7ca22dfa1f7d4718cd35e"
  },
  {
    "doc_key": "rule:toolSpecsFor",
    "kind": "rule",
    "title": "Regra — toolSpecsFor",
    "content": "Ferramentas oferecidas ao modelo neste turno. Sem cidade nem coordenadas do imóvel não há como consultar\nnada com segurança ⇒ nenhuma. Sem coordenadas, só a busca de lugares (sem distância).",
    "source_path": "src/lib/guest-ai/tools/registry.ts",
    "audience": [],
    "content_hash": "6446a03dc018032605d813af79798f02"
  },
  {
    "doc_key": "rule:TrailDialog",
    "kind": "rule",
    "title": "Regra — TrailDialog",
    "content": "JANELA DA TRILHA. A versão de 20/10/2026 tinha altura FIXA e deixava um vão\nvazio abaixo dos botões nos passos curtos (print de 23/10/2026). Agora (mockups\n0m–0o, aprovados em 23/10/2026) a altura ACOMPANHA O CONTEÚDO, com teto de 90%\nda tela (`max-h-[90dvh]`); só o miolo rola, e quando rola vale a regra\nANTICORTE (aplicada pela base `Dialog` + `data-clip-row` nas linhas das\nlistas). Cabeçalho (título em 1 linha + subtítulo) e botões ficam fixos.",
    "source_path": "src/components/dashboard/TrailParts.tsx",
    "audience": [],
    "content_hash": "37934d5e9429f25bfc2c68d05faaacc3"
  },
  {
    "doc_key": "rule:TrailSituation",
    "kind": "rule",
    "title": "Regra — TrailSituation",
    "content": "Situação de SERVIÇO que usa esta mesma trilha (Manutenção, Danos, Outro e as\ncriadas pelo usuário). Sem situação (ou \"cleaning\") a trilha é a Nova\nlimpeza de sempre, com 6 perguntas; com situação são 5 — sai o \"tipo de\nlimpeza\" — e o fim cria o serviço em vez da limpeza.",
    "source_path": "src/components/dashboard/ManualCleaningButton.tsx",
    "audience": [],
    "content_hash": "cefd58b45afc2fe65e8adbf459bb5633"
  },
  {
    "doc_key": "rule:transcribeAssistantAudio",
    "kind": "rule",
    "title": "Regra — transcribeAssistantAudio",
    "content": "Transcreve um áudio gravado no painel (pedido explícito, 07/09/2026).\n\nO áudio não vira anexo nem fica guardado: ele é convertido em texto e esse\ntexto entra na conversa como a pergunta da pessoa. Assim ditar \"abre uma\npendência de manutenção no 105, chuveiro pingando\" percorre exatamente o\nmesmo caminho de quem digitou — inclusive o cartão de confirmação antes de\ngravar. Falar vira só outra forma de escrever, não um segundo fluxo com\nregras próprias.\n\nMesmo endpoint de transcrição que os detalhes do imóvel já usam.",
    "source_path": "src/lib/assistant.functions.ts",
    "audience": [],
    "content_hash": "be9890b721f66bc4228625c302f59ca2"
  },
  {
    "doc_key": "rule:transcribeAudio",
    "kind": "rule",
    "title": "Regra — transcribeAudio",
    "content": "Converte áudio em texto. Recebe bytes, não base64: quem chama já tem o\nformato mais barato à mão (o guia tem o arquivo, o painel decodifica uma\nvez só) e evita uma cópia extra em memória para cada áudio.",
    "source_path": "src/lib/llm/transcribe.server.ts",
    "audience": [],
    "content_hash": "02b59ad68787e9d1c1e603b6c263328d"
  },
  {
    "doc_key": "rule:transcribeRecordAudio",
    "kind": "rule",
    "title": "Regra — transcribeRecordAudio",
    "content": "DITADO nos campos de título e descrição — o prestador fala, vira texto.\n\nUsa a MESMA transcrição das duas IAs (src/lib/llm/transcribe.server.ts), pelo\nmesmo motivo de sempre: falar tem que valer o mesmo que digitar. O áudio do\nditado é usado e descartado; áudio que a pessoa queira GUARDAR entra como\nmídia da situação, pelo botão \"+\".",
    "source_path": "src/lib/reservation-records.functions.ts",
    "audience": [],
    "content_hash": "5466f9ea3e08cdabbfbabcc320fb53aa"
  },
  {
    "doc_key": "rule:TRAVEL_CONTEXT",
    "kind": "rule",
    "title": "Regra — TRAVEL_CONTEXT",
    "content": "TEMPO DE TRAJETO NÃO É HORÁRIO (decisão do titular, 03/12/2026): \"leva 20 minutos de carro\", \"cerca de 1h 20 min\na pé\" é estimativa de deslocamento (Google, trânsito normal), não compromisso de horário. Na oração com contexto de\ntrajeto, as durações saem antes de extrair horários — \"1h de carro\" deixa de virar \"01:00\" e não conta como\npermissão de entrada antecipada nem como divergência de horário. Fora de contexto de trajeto, nada muda.",
    "source_path": "src/lib/guest-ai/validation/commitment-text.ts",
    "audience": [],
    "content_hash": "99c7e2b48b320e23fb301cd5260e3aaa"
  },
  {
    "doc_key": "rule:trimSeries",
    "kind": "rule",
    "title": "Regra — trimSeries",
    "content": "REGRA DE TODOS OS DASHBOARDS: gráficos por dia mostram só do primeiro ao\núltimo dia COM dado dentro do período filtrado. Sem nenhum dado, devolve\na série inteira (o gráfico mostra o vazio do período).",
    "source_path": "src/lib/trim-series.ts",
    "audience": [],
    "content_hash": "443ba6bfbef19f3a74586192e3dc9034"
  },
  {
    "doc_key": "rule:trySendAsPreferredSender",
    "kind": "rule",
    "title": "Regra — trySendAsPreferredSender",
    "content": "Tenta enviar pela conta escolhida. Retorna o id da mensagem no Airbnb, ou\nnull quando o envio direto não se aplica/falha (o chamador usa a Channex).",
    "source_path": "src/lib/airbnb-direct-sender.server.ts",
    "audience": [],
    "content_hash": "0c9ea6e70993306d9db1653c1af4243f"
  },
  {
    "doc_key": "rule:TURN_AUTO_CALL_MAX_MS",
    "kind": "rule",
    "title": "Regra — TURN_AUTO_CALL_MAX_MS",
    "content": "Teto de cada chamada da tentativa ELÁSTICA (`auto`). Auditoria de 10/11/2026 à noite: em perguntas difíceis\n(cancelamento, adiar datas) o Flash em `auto` pensou 23–35 s e não entregou nada, mesmo com a cadeia em 30 s.\nPassou do teto ⇒ a chamada é cancelada e o turno refaz com raciocínio `low`, que responde em poucos segundos.\n12/11/2026 (caso Gilmar): 12 s cortava turnos densos, que levam 8–13 s; o teto passou a 20 s.",
    "source_path": "src/lib/guest-ai/turn/generate.server.ts",
    "audience": [],
    "content_hash": "7181e6a6cde2de6bf8c65aab7efa6234"
  },
  {
    "doc_key": "rule:TURN_HEDGE_CEILING_FACTOR",
    "kind": "rule",
    "title": "Regra — TURN_HEDGE_CEILING_FACTOR",
    "content": "Folga do teto SÓ para a corrida protegida (09/11/2026). O pior caso reservado é por BYTES (limite superior de\ntokens: ~3-4× o real em português), então Titular + Reserva passavam de US$ 0,15 por pouco e a corrida NUNCA\ndisparava nos turnos grandes (stage_timeout de 09:41, 7 de 8 timeouts). A folga de 25% só vale para disparar o\nReserva; o custo REAL é medido depois e o Reserva só corre quando o Titular demora.",
    "source_path": "src/lib/guest-ai/turn/generator.server.ts",
    "audience": [],
    "content_hash": "06ef2b78c74e13e63bea26b011f2278b"
  },
  {
    "doc_key": "rule:TURN_HEDGE_MIN_DELAY_MS",
    "kind": "rule",
    "title": "Regra — TURN_HEDGE_MIN_DELAY_MS",
    "content": "CORRIDA PROTEGIDA (08/11/2026). O Titular é o cérebro principal; se não responder em `hedgeDelayMs`, o Reserva\ndispara EM PARALELO com o mesmo pedido e vale a primeira resposta válida (a outra é cancelada). Antes, o Reserva\nsó entrava depois que o Titular estourava o prazo — e aí já não sobrava tempo (5 de 5 turnos em estadia com\n`stage_timeout` em 08/11). Custo: o Reserva é ~4× mais barato; só dispara quando o Titular demora.",
    "source_path": "src/lib/guest-ai/turn/generator.server.ts",
    "audience": [],
    "content_hash": "ecafc01330f133a574d18a753fef87ce"
  },
  {
    "doc_key": "rule:TURN_MAX_COST_USD",
    "kind": "rule",
    "title": "Regra — TURN_MAX_COST_USD",
    "content": "Controle de custos — teto POR TURNO fixo (US$ 1,00 desde 14/11/2026; protege contra uma chamada desgovernada) e teto\nDIÁRIO POR ANÚNCIO E POR CONTA (15/11/2026; ver `TURN_DEFAULT_LISTING_DAILY_COST_USD`): não existe mais teto global entre\ncontas nem caminho \"sem teto\".",
    "source_path": "src/lib/guest-ai/turn/contracts.ts",
    "audience": [],
    "content_hash": "a09502a147c9d8c1595f0174c77e4ee6"
  },
  {
    "doc_key": "rule:TURN_REASONING_EFFORT",
    "kind": "rule",
    "title": "Regra — TURN_REASONING_EFFORT",
    "content": "RACIOCÍNIO 100% ELÁSTICO (ajuste fino do PR #11, 07/11/2026): não existe tabela de esforço por assunto.\nA IA chama o modelo em `auto` — o parâmetro de esforço não é enviado e o próprio modelo dosa a\nprofundidade do pensamento em cada situação. O guarda-corpo financeiro é EXTERNO ao modelo:\n - teto de custo por turno (`TURN_MAX_COST_USD`, US$ 1,00), conferido no pior caso ANTES da rede;\n - teto de saída (`TURN_MAX_OUTPUT_TOKENS`; os tokens de raciocínio contam como saída), com recuo para\n `TURN_MIN_OUTPUT_TOKENS` quando o teto cheio não cabe no teto de custo do turno;\n - teto diário por anúncio/conta (`turnListingDailyCostUsd`).",
    "source_path": "src/lib/guest-ai/turn/contracts.ts",
    "audience": [],
    "content_hash": "69895ca90858568084785cf123da0c54"
  },
  {
    "doc_key": "rule:TURN_RPC_FUNCTIONS",
    "kind": "rule",
    "title": "Regra — TURN_RPC_FUNCTIONS",
    "content": "IA (diretriz de 05/11/2026) — ÚNICA porta de escrita do módulo, de LISTA FECHADA: só as RPCs de\nGERAÇÃO da migration `20261105150000_guest_ai_turns` (EXECUTE só service_role). As ações do\natendente (editar, descartar, enviar) NÃO passam por aqui: correm com o cliente da SESSÃO do usuário\n(removidas com o cartão de sugestão em 10/11/2026). Só o adaptador `turn/store.server.ts` usa esta porta.",
    "source_path": "src/lib/guest-ai/data/client.server.ts",
    "audience": [],
    "content_hash": "1be49f92e6a836e6e4d54c7167e66959"
  },
  {
    "doc_key": "rule:TURN_TOOL_ROUND_RESERVE_TOKENS",
    "kind": "rule",
    "title": "Regra — TURN_TOOL_ROUND_RESERVE_TOKENS",
    "content": "Reserva de tokens de entrada para a 2ª chamada (pedido de ferramenta + resultados), usada só na decisão\nPRÉVIA de oferecer ferramentas. Antes da 2ª chamada o custo é recalculado EXATO; se não couber, os\nresultados viram `indisponivel` (a IA responde sem números) e o teto do turno nunca é ultrapassado.",
    "source_path": "src/lib/guest-ai/turn/generator.server.ts",
    "audience": [],
    "content_hash": "2c043922bd78ed7289a1ab3f7ef11419"
  },
  {
    "doc_key": "rule:turnInputTokenBound",
    "kind": "rule",
    "title": "Regra — turnInputTokenBound",
    "content": "Limite SUPERIOR de tokens de entrada: bytes UTF-8 de todo o conteúdo + moldura (em BPE por bytes cada\ntoken cobre ≥ 1 byte, logo tokens ≤ bytes). Prompt ilegível ⇒ 0 (o orçamento então bloqueia).",
    "source_path": "src/lib/guest-ai/turn/generator.server.ts",
    "audience": [],
    "content_hash": "7e701bb4ca76d6538e46802aa274e2aa"
  },
  {
    "doc_key": "rule:UndoEntry",
    "kind": "rule",
    "title": "Regra — UndoEntry",
    "content": "Padrão único de feedback de ação no produto:\n- mensagem informativa no topo da tela (toast do sonner, 5s)\n- botão \"Desfazer\" DESTACADO, também por 5s\n\nUse `notifyAction(\"Check-out confirmado.\", () => desfazer())`. Sem função de\ndesfazer, só a mensagem do topo aparece.\n\nDESFAZER EM QUALQUER AÇÃO (pedido explícito, 17/09/2026): \"precisa mostrar\no botão 'Desfazer' sobre QUALQUER AÇÃO realizada, por 5 segundos, de forma\ndestacada\". Mockup aprovado com um ajuste do cliente: o botão leva SÓ a\npalavra \"Desfazer\" — nada de nome de imóvel ou detalhe da ação (a mensagem\ncontinua no topo). Borda em gradiente da marca e uma linha que esvazia nos\n5 segundos, para a pessoa ver quanto tempo ainda tem.\n\nNo celular ele fica centralizado logo ACIMA do menu inferior (antes ficava\nno canto, por cima do menu e do botão flutuante do assistente).\n\n`onExpire` roda quando os 5s acabam sem ninguém desfazer — é onde mora a\nlimpeza definitiva de algo que precisou ficar guardado para o desfazer\nfuncionar (ex.: o arquivo de um registro excluído). Uma nova ação no meio\nda janela encerra a anterior: o desfazer antigo sai de cena e o `onExpire`\ndele roda na hora.",
    "source_path": "src/components/UndoActionBar.tsx",
    "audience": [],
    "content_hash": "b7164ca7a11a0f168cd181db7980f22c"
  },
  {
    "doc_key": "rule:UndoInput",
    "kind": "rule",
    "title": "Regra — UndoInput",
    "content": "DESFAZER a decisão (botão \"Desfazer\", 5s — pedido explícito, 17/09/2026).\nDevolve a limpeza para \"aguardando aprovação\" exatamente como estava:\nse tinha virado normal, volta a ser completa com o valor pedido.",
    "source_path": "src/lib/cleaning-approval.functions.ts",
    "audience": [],
    "content_hash": "4f205ac7e85e15f15c155c1faa6572fa"
  },
  {
    "doc_key": "rule:uniqueStoragePaths",
    "kind": "rule",
    "title": "Regra — uniqueStoragePaths",
    "content": "Caminhos de arquivo a assinar, sem repetição (Fase 5, 08/12/2026): o mesmo arquivo citado por mais de um\nregistro é pedido UMA vez ao storage; cada registro continua recebendo a sua URL pelo mapa caminho → URL.",
    "source_path": "src/lib/finance-entry.functions.ts",
    "audience": [],
    "content_hash": "a9acf49faae20176dc812e3e8c415387"
  },
  {
    "doc_key": "rule:unitFormHash",
    "kind": "rule",
    "title": "Regra — unitFormHash",
    "content": "Etapa 2.1B — hash de auditoria de uma forma de unidade recusada: SHA-256 (Web Crypto, sem dependência nova) da forma\ncanônica, truncado em 12 hex. Serve só para ver repetição entre tentativas/turnos; nunca para recuperar o nome.",
    "source_path": "src/lib/guest-ai/turn/generate.server.ts",
    "audience": [],
    "content_hash": "1a61b31fe9ef5fbcc088dbf37b267d6b"
  },
  {
    "doc_key": "rule:UnitHandleTableLike",
    "kind": "rule",
    "title": "Regra — UnitHandleTableLike",
    "content": "Tabela de handles opacos da TENTATIVA (v7): chave canônica `(tenantId, prop:<properties.id>)` ⇒ `uN`. Uma por\ntentativa e por conta; nunca persistida nem compartilhada. Handle de outra conta ⇒ `null` (fail-closed).",
    "source_path": "src/lib/guest-ai/orchestrator/contracts.ts",
    "audience": [],
    "content_hash": "0f60099bde60d3de57f2d65ec423b7de"
  },
  {
    "doc_key": "rule:unitPromptItems",
    "kind": "rule",
    "title": "Regra — unitPromptItems",
    "content": "Etapa 2.1B · Fase 2 — itens do bloco `<unidades_do_turno>` ANTES da composição: registro v7 provisório com o que o\nprompt vai levar (calendário e complexo do contexto, dossiês carregados; sem evidência de ferramenta, ainda não\nconsultada). Só informa handles e níveis ao modelo; quem valida é o registro FINAL da tentativa.",
    "source_path": "src/lib/guest-ai/turn-chain.ts",
    "audience": [],
    "content_hash": "112e30198dce0eb39f43b9746960cf2f"
  },
  {
    "doc_key": "rule:UNSCOPED_CHANNEL_OWNERS",
    "kind": "rule",
    "title": "Regra — UNSCOPED_CHANNEL_OWNERS",
    "content": "Canais Airbnb (Channex) que pertencem a esta conta do sistema. A chave da Channex enxerga os\ncanais de TODOS os clientes: qualquer leitura/ação que lista canais precisa passar por aqui\npara um cliente nunca ver nem usar a conta Airbnb de outro.\n`null` = sem restrição (só a conta fundadora, que já operava com todos os canais antes do\ncadastro por conta existir).",
    "source_path": "src/lib/airbnb-accounts.server.ts",
    "audience": [],
    "content_hash": "815e499ca0282dfcf2dbffa93b9edc5d"
  },
  {
    "doc_key": "rule:UNTITLED",
    "kind": "rule",
    "title": "Regra — UNTITLED",
    "content": "TÍTULO E DESCRIÇÃO a partir do ÚNICO campo de texto que existe.\n\nO banco guarda um `body` só — o que a pessoa digita junto com a mídia — e\no nome do arquivo. Não há dois campos. Então a PRIMEIRA LINHA do texto vira\ntítulo e o RESTO vira descrição. É reversível: no dia em que existir um campo\npróprio de título, ele simplesmente passa na frente daqui.\n\nREGRA DA CASA (pedido explícito, 10/09/2026): \"todo e qualquer registro\nprecisa ter um título curto e uma descrição sobre o assunto... deve-se\npriorizar mostrar o título e não o nome do arquivo na página principal\".\nPor isso o NOME DO ARQUIVO NUNCA vira título aqui — ele é identificador\n(CASACHARM-01), não assunto, e vive na meta do visualizador. Sem título\ngravado a linha diz \"Sem título\", que é a verdade e cobra o preenchimento.",
    "source_path": "src/components/dashboard/RecordsWorkspace.tsx",
    "audience": [],
    "content_hash": "9b0c205a1bbe5cfa06404953b651c945"
  },
  {
    "doc_key": "rule:updateManualBlock",
    "kind": "rule",
    "title": "Regra — updateManualBlock",
    "content": "ALTERAR O PERÍODO (e o motivo) DE UM BLOQUEIO MANUAL EXISTENTE (03/11/2026).\n\nMesmas travas de `createManualBlock`: o novo [from, to) é revalidado contra reserva ativa no banco E na\nChannex (gêmeos inclusos) antes de gravar e de novo depois — se uma reserva entrou no meio-tempo, o bloqueio\nvolta EXATAMENTE como estava e a chamada falha. Só mexe em linha `source='manual'` + `status='blocked'`:\nreserva de hóspede nunca é alterada por aqui. Bloqueios vizinhos/sobrepostos viram um só (como na criação).\n`push: false` = grava e devolve na hora; a tela chama `syncBlockAvailability` em seguida (fecha as noites novas\ne REABRE as que saíram do bloqueio, pois a disponibilidade é recalculada do banco).",
    "source_path": "src/lib/manual-blocks.server.ts",
    "audience": [],
    "content_hash": "b9d447104e1b46d1aa27c68c32fc8e6a"
  },
  {
    "doc_key": "rule:updateRecordText",
    "kind": "rule",
    "title": "Regra — updateRecordText",
    "content": "EDITAR o texto de uma situação já gravada (decisão do cliente, 10/09/2026:\n\"pode manter 'Sem título informado', mas com a possibilidade do\nusuário/prestador editar posteriormente\").\n\nEscreve sempre na LINHA PRINCIPAL do grupo, mesmo que o id recebido seja o\nde uma mídia secundária — quem edita clica no que está vendo, não no que\nestá no banco. O título da pendência acompanha, senão o Kanban continua\ndizendo \"Dano/incidente registrado\" para sempre.",
    "source_path": "src/lib/reservation-records.functions.ts",
    "audience": [],
    "content_hash": "86984cd0a2defd2f6039fb8f38f266a1"
  },
  {
    "doc_key": "rule:uploadPendingAttachments",
    "kind": "rule",
    "title": "Regra — uploadPendingAttachments",
    "content": "ENVIO DOS ANEXOS DE PENDÊNCIA EM REDE MÓVEL (08/12/2026, Fase 1 de performance).\nAntes: fotos brutas (5-15 MB), `supabase.storage.upload` sem prazo (no Android a promessa podia ficar pendurada\npara sempre) e um arquivo por vez. Agora:\n - foto é comprimida no aparelho (`comprimirImagem`: 1920px, 0,80); falhou, vai o original;\n - o arquivo sobe por `enviarMidia` (cão de guarda de silêncio de 45 s, até 3 tentativas, token renovado);\n - o vínculo no servidor (`attachFn`) tem prazo (`chamarServidor`, uma tentativa: é INSERT, não idempotente);\n - até `ANEXOS_EM_PARALELO` arquivos ao mesmo tempo; a falha de um não derruba os outros.\nNenhuma promessa fica pendurada: tudo termina em enviado ou falhou.",
    "source_path": "src/components/dashboard/TaskAttachments.tsx",
    "audience": [],
    "content_hash": "f69f51f77b35ded56a319de149943ecd"
  },
  {
    "doc_key": "rule:upsertNodes",
    "kind": "rule",
    "title": "Regra — upsertNodes",
    "content": "Sincroniza definições do Registry com a tabela (upsert por slug).\nNenhum nó é apagado — compatibilidade total com o que já existe.\n\nO upsert é feito em ondas por profundidade do slug para que o `parent_id`\ndos filhos sempre encontre o pai já persistido (herança garantida).",
    "source_path": "src/lib/permissions/permission.repository.server.ts",
    "audience": [],
    "content_hash": "696f9de4c742c8c978e7d4f5ff8ca7bd"
  },
  {
    "doc_key": "rule:useAccessEnv",
    "kind": "rule",
    "title": "Regra — useAccessEnv",
    "content": "O QUE UMA CONSULTA DE PERMISSÃO PRECISA SABER ANTES DE SAIR.\n\n1. `sessionReady` — só consulta com o token já no navegador. Antes, a\n consulta saía no primeiro render (ao abrir o painel ou ao voltar de um\n refresh) SEM cabeçalho de autorização; o servidor respondia 401, a falha\n era engolida e a pessoa via \"Você não tem acesso a esta área\" por 30 s.\n2. `accountOwnerId` — a empresa ativa. Faz parte da chave de cache e do\n pedido: a decisão é por empresa.",
    "source_path": "src/lib/permissions/useAccessEnv.ts",
    "audience": [],
    "content_hash": "0d8a943aa6f38c34ec6e8c17a8f76499"
  },
  {
    "doc_key": "rule:useCleaningProviderName",
    "kind": "rule",
    "title": "Regra — useCleaningProviderName",
    "content": "Nome do prestador atribuído a esta limpeza (null = ainda \"?\"). Usado na\njanela de limpezas para não repetir o nome quando quem concluiu é o próprio\nprestador (07/11/2026).",
    "source_path": "src/components/dashboard/CleaningProviderAvatar.tsx",
    "audience": [],
    "content_hash": "65647b9b738c73fd621cbe42f1033b13"
  },
  {
    "doc_key": "rule:useConversationStay",
    "kind": "rule",
    "title": "Regra — useConversationStay",
    "content": "Cabeçalho da conversa aberta: busca a reserva da PRÓPRIA conversa (não depende da lista), na hora em que ela\nabre, e se atualiza com a conversa (tempo real invalida a chave) e a cada poucos segundos.",
    "source_path": "src/components/handoff/useConversationStay.ts",
    "audience": [],
    "content_hash": "7440cffc511bcc5e792c8ffcbe6b9fc3"
  },
  {
    "doc_key": "rule:useIntegrationStatusQueries",
    "kind": "rule",
    "title": "Regra — useIntegrationStatusQueries",
    "content": "Status das integrações (ClickSign, Google Agenda, Bancos e Asaas PJ), com cache quente.\nO Administrativo chama este hook ao abrir QUALQUER aba, então quando a pessoa toca em\n\"Integrações\" os dados já estão no cache e a aba abre instantânea (pedido 08/11/2026).",
    "source_path": "src/components/admin-pages/IntegracoesPage.tsx",
    "audience": [],
    "content_hash": "b8a797d9718a20a6e60033439279e6b6"
  },
  {
    "doc_key": "rule:useIsLg",
    "kind": "rule",
    "title": "Regra — useIsLg",
    "content": "`true` a partir de `lg` (1024px). Os gráficos da Financeiro crescem no\n desktop (mockups 09/11/2026); no celular continuam do tamanho de sempre.",
    "source_path": "src/components/dashboard/cleaning-chart-shared.tsx",
    "audience": [],
    "content_hash": "cfa366818e645ed8e7ff95a3b0943be5"
  },
  {
    "doc_key": "rule:useOverlayLayer",
    "kind": "rule",
    "title": "Regra — useOverlayLayer",
    "content": "Registra a camada enquanto o NÓ estiver de fato no DOM (ref de callback,\nnão efeito: árvores ocultas/pré-carregadas reconectam efeitos sem que a\njanela esteja visível — isso deixava o véu preso na tela).\nDevolve [idRef, ref] — combine `ref` com o ref encaminhado do componente.",
    "source_path": "src/lib/global-overlay-store.ts",
    "audience": [],
    "content_hash": "fbb9f38821b46b3541c8da3bc303ef69"
  },
  {
    "doc_key": "rule:useRestorableState",
    "kind": "rule",
    "title": "Regra — useRestorableState",
    "content": "Igual ao `useState`, mas o valor volta após recarregar a página.\n`key` precisa ser único na página (inclua o tipo/instância da janela quando o mesmo\ncomponente aparece mais de uma vez). Só aceita valores serializáveis em JSON.",
    "source_path": "src/lib/window-restore.ts",
    "audience": [],
    "content_hash": "a97c8fe057552da7ba7ab47f3d107bdb"
  },
  {
    "doc_key": "rule:useScreenshotActions",
    "kind": "rule",
    "title": "Regra — useScreenshotActions",
    "content": "A captura virou HOOK (09/09/2026) porque ela deixou de ter um botão só.\n\nCom as ações das telas indo para a linha do título, \"tirar um print\" perdeu\no botão fixo e virou duas linhas dentro do menu de filtros — mas continua\nexistindo como botão próprio nos popups de indicador e no tooltip da\nLimpeza, que não têm linha de título. Duas superfícies, uma lógica: era isso\nou duplicar `html-to-image`, `toast` e o estado de ocupado em dois lugares.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "2e82de9931708dccf490fb14ed3f6d93"
  },
  {
    "doc_key": "rule:useTelaCheiaAberta",
    "kind": "rule",
    "title": "Regra — useTelaCheiaAberta",
    "content": "UMA PÁGINA NUNCA FICA SOBRE OUTRA (regra de 05/12/2026). Enquanto uma tela cheia está montada, o `<html>` ganha\n`data-tela-cheia` (contador, para telas cheias aninhadas) e, no celular, o CSS esconde a página de baixo\n(`[data-app-shell]`) e trava a rolagem do documento: arrastar a tela para baixo não revela mais o painel.\nSó conta abaixo de 768px (`md`): em tablet e computador a janela é flutuante e o atributo não deve existir.",
    "source_path": "src/components/ui/tela-cheia-top.tsx",
    "audience": [],
    "content_hash": "b220d41681f2c7000409817cb76ee47c"
  },
  {
    "doc_key": "rule:useUnsyncedProperties",
    "kind": "rule",
    "title": "Regra — useUnsyncedProperties",
    "content": "Consulta ÚNICA de imóveis sem integração, compartilhada pelo aviso obrigatório\n(SyncRequiredGate) e pela faixa de alerta (SyncAlertBanner): mesma chave de cache,\nentão abrir as duas não gera uma segunda consulta.",
    "source_path": "src/components/stakeholders/useUnsyncedProperties.ts",
    "audience": [],
    "content_hash": "bdde6cce845c11bec8a7f216e5014e44"
  },
  {
    "doc_key": "rule:useWholeCardsMaxHeight",
    "kind": "rule",
    "title": "Regra — useWholeCardsMaxHeight",
    "content": "REGRA GLOBAL DE JANELAS (09/10/2026): a janela cresce/encolhe com o\nconteúdo e só para no teto de 75% da TELA (contando o cabeçalho da própria\njanela). Passou disso: a lista rola e termina num card INTEIRO (anticorte).\n\nNÃO existe mais limite de \"N cards visíveis\" — ele fez as janelas de\nCheckouts/Check-ins/Fila de Limpeza voltarem a abrir curtas (2 cards),\nignorando os 75%. O teto é só a altura da tela.",
    "source_path": "src/components/dashboard/OperationWorkspace.tsx",
    "audience": [],
    "content_hash": "dedd792a0f2ba58f065cf8aed5eabdc6"
  },
  {
    "doc_key": "rule:UUID_RE",
    "kind": "rule",
    "title": "Regra — UUID_RE",
    "content": "Convenção da esteira: nem todo card tem log de verdade. Reserva sem\nformulário preenchido carrega um `logId` sintético (\"ical:<id>\", nome histórico),\nque só serve como chave de tela. Mandar isso para `markNoShow` — que valida\nuuid — daria erro de validação; o identificador utilizável nesse caso é o\n`reservationId`. Estas duas funções são o filtro.",
    "source_path": "src/lib/assistant/tools.server.ts",
    "audience": [],
    "content_hash": "3d1f15e37e8e62b4ccf7078f3c235c90"
  },
  {
    "doc_key": "rule:V7_KEYS",
    "kind": "rule",
    "title": "Regra — V7_KEYS",
    "content": "Etapa 2.1B · Fase 2 — contrato v7 (07/12/2026): exige TODAS as chaves v6 + estas. Só é pedido ao modelo com a chave\n`GUEST_AI_UNIT_REFS_V7` ligada; com ela desligada a cadeia exige a v6 e uma v7 vira `version_mismatch`.",
    "source_path": "src/lib/guest-ai/orchestrator/decision.ts",
    "audience": [],
    "content_hash": "a53b3abf12a0cb1e1bec589cb6d83c71"
  },
  {
    "doc_key": "rule:validatePricing",
    "kind": "rule",
    "title": "Regra — validatePricing",
    "content": "Confere se a ferramenta de pricing já enviou diárias para os anúncios ATIVOS da conta\n(próximos 30 dias). Só leitura. O Full só pode ser liberado com `checked > 0` e `missing === 0`:\nconta sem nenhum anúncio para conferir NÃO libera o Full. Anúncio sem tarifa na Channex\n(sem rate plan) conta como faltando.",
    "source_path": "src/lib/channex-mode.server.ts",
    "audience": [],
    "content_hash": "93ede28c8487b193eb45afa175605e3c"
  },
  {
    "doc_key": "rule:validateStayMemoryOutput",
    "kind": "rule",
    "title": "Regra — validateStayMemoryOutput",
    "content": "Valida a saída do modelo contra os ids realmente enviados. Lança `StayMemoryOutputError` se a estrutura\nprincipal não existir; itens inválidos são descartados (nunca \"corrigidos\" com invenção).",
    "source_path": "src/lib/guest-memory/contracts.ts",
    "audience": [],
    "content_hash": "47ed0b7c040c2d5de2aa51c5c2fff9a0"
  },
  {
    "doc_key": "rule:verifiedActor",
    "kind": "rule",
    "title": "Regra — verifiedActor",
    "content": "Identidade VERIFICADA do autor.\n\nAntes o token era apenas decodificado em base64 — qualquer pessoa poderia\nforjar `sub`/`email` e gravar rastro em nome de outro usuário. Agora o token\né validado pelo serviço de autenticação; se não for válido, o evento entra\ncomo visitante anônimo.",
    "source_path": "src/lib/trail.functions.ts",
    "audience": [],
    "content_hash": "45d0d9a247b1539b9f81ac2c1ae800cb"
  },
  {
    "doc_key": "rule:verifyEventDates",
    "kind": "rule",
    "title": "Regra — verifyEventDates",
    "content": "Confere no conteúdo real da fonte a data de cada item classificado como\n\"evento\". Só sobrevive o que tem data explícita e ainda não passou — nada de\ninferência. Sem confirmação, o item é descartado (nunca vira \"talvez\").",
    "source_path": "src/lib/city-news.functions.ts",
    "audience": [],
    "content_hash": "afca04ac8ec6f48953cefe9f6bcb2692"
  },
  {
    "doc_key": "rule:View",
    "kind": "rule",
    "title": "Regra — View",
    "content": "Etapa 4 do passo a passo (board 8.1 a 8.8): escolher os anúncios de todas as contas conectadas, o proprietário\n(um para todos, trocando só nas exceções), importar (nada é cobrado) e, no Modo Full, os bloqueios manuais (iCal)\ne a conexão da ferramenta de precificação, que avança sozinha quando todos os anúncios recebem as diárias.",
    "source_path": "src/components/onboarding/StepImportar.tsx",
    "audience": [],
    "content_hash": "1d490351e0d2dc842b3a8fa373d84893"
  },
  {
    "doc_key": "rule:visiblePropertyIds",
    "kind": "rule",
    "title": "Regra — visiblePropertyIds",
    "content": "Recorte por residência (escopo PROPERTY).\n\nRegra do produto: um membro da equipe só enxerga as residências que ele\natende. Se nenhuma residência estiver marcada para ele, ele não vê NENHUMA —\nlistas, cards, calendário e indicadores ficam zerados.\n\nRetorna:\n - `null` quando não há recorte (titular da conta): enxerga tudo da conta.\n - `string[]` (possivelmente vazio) com os IDs permitidos.\n\n`tenantId` = conta ativa. Obrigatório para quem participa de várias\nempresas: o recorte sempre é o da conta aberta.",
    "source_path": "src/lib/permissions/property-scope.server.ts",
    "audience": [],
    "content_hash": "9080195521b4f0f61acccbf0949d381d"
  },
  {
    "doc_key": "rule:VISUAL_CATEGORIES",
    "kind": "rule",
    "title": "Regra — VISUAL_CATEGORIES",
    "content": "VISÃO DE INCIDENTES — diagnóstico visual estruturado (Etapa 2 da IA Guest, 07/11/2026). Puro.\n\nArquitetura (decisão do titular, 07/11/2026): as fotos do hóspede já vão ANEXADAS à mesma chamada\nmultimodal da IA (`turn/generator.server.ts`, `attachVision`). O diagnóstico é preenchido pelo\npróprio modelo nessa chamada, no campo `visualDiagnosis` da decisão (contrato v6): nenhuma chamada\nextra, nenhum custo ou espera a mais. Este módulo define o schema, o parse estrito e as redes de\nsegurança de comportamento:\n - `parseVisualDiagnosis`: valida o objeto (enums fechados, tetos de tamanho); inválido ⇒ recusa;\n - `reconcileVisualDiagnosis`: diagnóstico sem foto no turno é descartado (o modelo não pode\n \"ver\" o que não recebeu);\n - `stripRoboticAck`: remove do início da resposta a frase de recibo (\"recebi sua foto\"…), se o\n modelo escorregar, sem tocar no resto do texto;\n - `diagnosisNeedsTeam` / `diagnosisUrgency`: incidente que exige a equipe sempre vira\n encaminhamento, com urgência coerente com a gravidade.\n\nPrivacidade: nada daqui é persistido nem registrado em log. O texto do diagnóstico não é exibido ao\nhóspede (a resposta é o `reply`) e não chega ao armazenamento da sugestão; só sinais fechados\n(encaminhamento e urgência) seguem adiante. Fotos nunca liberam credenciais: a política D9 é aplicada\npelo sistema, independentemente do que a imagem mostre.",
    "source_path": "src/lib/guest-ai/vision/analyzer.ts",
    "audience": [],
    "content_hash": "7e90fd9b60d48470b7b728e597348cc8"
  },
  {
    "doc_key": "rule:warmed",
    "kind": "rule",
    "title": "Regra — warmed",
    "content": "Aquece o cache do navegador com as imagens que vão aparecer primeiro, para\nque, quando o cartão pintar, o arquivo já esteja baixado e decodificado.",
    "source_path": "src/lib/stable-media-url.ts",
    "audience": [],
    "content_hash": "85629ce720378d6b45bdff223a0c9a5a"
  },
  {
    "doc_key": "rule:WatchdogRow",
    "kind": "rule",
    "title": "Regra — WatchdogRow",
    "content": "VIGIA DE ENCAMINHAMENTOS SEM RESPOSTA (14/11/2026). O encaminhamento da IA é silencioso: o hóspede não recebe\naviso, e a equipe recebe UM push. Sem este vigia, um push perdido deixa o hóspede esperando indefinidamente.\nRegra: conversa `needs_human` com `handoff_at` cuja ÚLTIMA fala (fora nota interna) é do hóspede ⇒\n - ≥ GUEST_AI_WATCHDOG_REMIND_MIN (padrão 10): novo push de urgência alta (1º lembrete);\n - ≥ GUEST_AI_WATCHDOG_ESCALATE_MIN (padrão 30): segundo aviso (escalonamento).\nCada etapa dispara UMA vez (colunas `handoff_reminded_at` / `handoff_escalated_at`). Nunca fala com o hóspede,\n(23/11/2026, caso Roberto/Studio 101) Também cobre conversa já ASSUMIDA (`assigned`) cuja última fala é do hóspede\ne cujo turno da IA para essa mensagem falhou, foi recusado ou pediu a equipe: ali ninguém era avisado de novo. O\ntempo conta da mensagem do hóspede, e cada nova mensagem sem resposta reabre um lembrete e um escalonamento.\nnunca muda o status da conversa, nunca lança. Desligável com GUEST_AI_WATCHDOG=off.",
    "source_path": "src/lib/handoff-watchdog.server.ts",
    "audience": [],
    "content_hash": "5b48c3ad4d90c90c1bac532e0b404c8d"
  },
  {
    "doc_key": "rule:WHATSAPP_STANDBY_REASON",
    "kind": "rule",
    "title": "Regra — WHATSAPP_STANDBY_REASON",
    "content": "WHATSAPP EM STANDBY (10/11/2026, decisão do titular): a integração de terceiros (Sinch) foi removida e o canal\nvolta só pela Cloud API oficial da Meta, em etapa futura. Até lá, todo envio devolve este resultado controlado\n(nunca lança, nunca falha em silêncio) e a tela mostra o aviso abaixo. Tabelas de chat (canal `whatsapp`) e o\nmapeamento de sessões ficam intactos.",
    "source_path": "src/lib/whatsapp-standby.ts",
    "audience": [],
    "content_hash": "ba692c6c59d7f692d38a70d6ac377019"
  },
  {
    "doc_key": "rule:WINDOW_FOOT_BUTTONS",
    "kind": "rule",
    "title": "Regra — WINDOW_FOOT_BUTTONS",
    "content": "BOTÕES DO RODAPÉ DE JANELA (regra de 02/12/2026, sistema inteiro): mesma largura (meio a meio com 2, largura\ntotal com 1), 40px de altura e a mesma fonte; o secundário com contorno e o principal com o degradê da marca.\nAção destrutiva mantém a cor dela, no mesmo tamanho.",
    "source_path": "src/components/ui/dialog.tsx",
    "audience": [],
    "content_hash": "a950ddf8cb1450aa47c7cfa1e3d2502a"
  },
  {
    "doc_key": "rule:WINDOW_FOOT_ROW",
    "kind": "rule",
    "title": "Regra — WINDOW_FOOT_ROW",
    "content": "RODAPÉ DE JANELA (regra de 02/12/2026): botões com a MESMA largura (meio a meio quando forem 2; largura\ntotal quando for 1), 40px de altura e a mesma fonte; o secundário com contorno e o principal com degradê.",
    "source_path": "src/components/ds/PropertyCover.tsx",
    "audience": [],
    "content_hash": "4ba45cd1ed07e8ef1bb5a8c994300024"
  },
  {
    "doc_key": "rule:WINDOW_HEADER_CLASS",
    "kind": "rule",
    "title": "Regra — WINDOW_HEADER_CLASS",
    "content": "CABEÇALHO PADRÃO DAS JANELAS (mesmo do \"+ registro\", Regra 5 de 14/11/2026): faixa de 48px, título\nManrope 14px negrito em UMA linha, subtítulo 12px, margem esquerda de 16px e filete embaixo.\nO \"X\" (ou o \"‹ Voltar\") fica no canto direito, por isso o recuo `pr-14` (`pr-24` com o Voltar).",
    "source_path": "src/components/dashboard/window-header.ts",
    "audience": [],
    "content_hash": "702cf1361db5f60a108de20cee15b82a"
  },
  {
    "doc_key": "rule:WINDOW_TABS_TRACK",
    "kind": "rule",
    "title": "Regra — WINDOW_TABS_TRACK",
    "content": "ABAS DE JANELA — regra do sistema inteiro (aprovada em 02/12/2026, \"Proposta F\" da ficha do proprietário).\n\nDentro de janelas (fichas, diálogos, telas cheias abertas por cima de uma página) as abas NÃO usam a barra de\nmenu das páginas (`ds-tabs` / `ds-segmented`). Usam este modelo: trilho arredondado cinza-claro de ponta a\nponta, abas divididas por igual e a aba ativa como uma pílula clara com leve relevo (`ds-3d` + `bg-card`).\nContadores ficam numa pílula pequena ao lado do rótulo. As páginas continuam com a barra própria delas.\n\nAnti-corte: as abas dividem a largura quando cabem; quando não cabem, o trilho rola na horizontal (com encaixe\nno início de cada aba), sem espremer nem cortar rótulos.",
    "source_path": "src/components/ds/WindowTabs.tsx",
    "audience": [],
    "content_hash": "ac18a91e21b60da09d33918bda949b8d"
  },
  {
    "doc_key": "rule:WindowBody",
    "kind": "rule",
    "title": "Regra — WindowBody",
    "content": "Área que rola: mesma grade e mesmo espaçamento da janela (`gap: inherit`), encolhe quando a janela bate\nno teto de altura e só então mostra a barra — que fica do tamanho desta área.",
    "source_path": "src/components/ui/window-body.tsx",
    "audience": [],
    "content_hash": "3c491c90d5c5c4deccf3f1044e2a7cea"
  },
  {
    "doc_key": "rule:windowTitle",
    "kind": "rule",
    "title": "Regra — windowTitle",
    "content": "TÍTULO DE JANELA COM AS INICIAIS MAIÚSCULAS (regra de 18/11/2026, vale para todas as janelas):\n\"check-ins pendentes\" → \"Check-ins Pendentes\", \"FILA DE LIMPEZA\" → \"Fila de Limpeza\". As palavras de\nligação (de, da, do, e, em…) ficam minúsculas, menos quando abrem o título.",
    "source_path": "src/components/dashboard/wide-window.ts",
    "audience": [],
    "content_hash": "66dfb142ba2a9e3df0984d4998c0ef4a"
  },
  {
    "doc_key": "rule:withAvailability",
    "kind": "rule",
    "title": "Regra — withAvailability",
    "content": "Liga um estado de disponibilidade a um dossiê emitido — só do MESMO imóvel (nunca reaproveita\na disponibilidade de outro). Devolve um NOVO dossiê emitido; o original não muda.",
    "source_path": "src/lib/guest-ai/dossier/registry.ts",
    "audience": [],
    "content_hash": "0f79d1ee9eb1e861b13c7e79fb174339"
  },
  {
    "doc_key": "rule:withinBounds",
    "kind": "rule",
    "title": "Regra — withinBounds",
    "content": "Mesma regra do formulário do guia (`withinTimeBounds`): sem limite configurado, aquele lado é livre.\nJanela que atravessa a meia-noite (máximo menor que o mínimo, ex.: 15:00–02:00) vale dos dois lados.",
    "source_path": "src/lib/guest-ai/ops/policy.ts",
    "audience": [],
    "content_hash": "221a0b2591bda3c8f1b316dc797510b7"
  },
  {
    "doc_key": "rule:withPets",
    "kind": "rule",
    "title": "Regra — withPets",
    "content": "Pets (01/12/2026): a Channex não manda; a reserva do Airbnb (`guest_details.number_of_pets`) sim. Sem a ocupação\nda Channex, usa a do Airbnb inteira.",
    "source_path": "src/lib/guest-ai/data/cancellation-terms.server.ts",
    "audience": [],
    "content_hash": "8f6d07ef77f65a1a8f791c64d4537391"
  },
  {
    "doc_key": "rule:WORDS",
    "kind": "rule",
    "title": "Regra — WORDS",
    "content": "PALAVRA RELATIVA NO LUGAR DA DATA (regra global de 23/11/2026): Hoje, Amanhã, Ontem, Anteontem e Depois de\nAmanhã substituem a data quando couberem; fora dessa janela de ±2 dias, a data \"dd/mm/aaaa\". Quem desenha\nmostra a palavra SEMPRE em negrito e na cor do status (ver `RelDay`, `src/components/handoff/stay-view.tsx`).\nDatas no fuso de São Paulo. Puro: sem relógio próprio quando `today` é informado.",
    "source_path": "src/lib/relative-day.ts",
    "audience": [],
    "content_hash": "7132cbf1a71d71727efa347636e0fc32"
  },
  {
    "doc_key": "rule:writeAuditLog",
    "kind": "rule",
    "title": "Regra — writeAuditLog",
    "content": "Grava uma linha de auditoria. Devolve `true` quando gravou; `false` (com aviso no log) quando não.\n`client` só existe para teste; em produção usa o service role.",
    "source_path": "src/lib/audit-log.server.ts",
    "audience": [],
    "content_hash": "d92e89e83662c2a628487670cc08c7fd"
  }
];
