import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { useMyPermissions } from "@/hooks/useMyPermissions";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { Skeleton } from "@/components/ui/skeleton";
import { useServerFn } from "@tanstack/react-start";
import {
  CalendarDays,
  FileSignature,
  ChevronDown,
  Plug,
  Filter,
  Settings2,
  Landmark,
  Wallet,
  Bot,
  Eye,
  ReceiptText,
  KeyRound,
} from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { AirbnbAiPanel } from "@/components/admin-pages/AirbnbAiPanel";
import { FiscalPanel, FISCAL_STATUS_KEY, type FiscalView } from "@/components/admin-pages/FiscalPanel";
import { fiscalStatus } from "@/lib/fiscal/fiscal.functions";
import { ApiKeysPanel, API_KEYS_QUERY_KEY, type ApiKeysView } from "@/components/admin-pages/ApiKeysPanel";
import { listApiKeys } from "@/lib/api-keys.functions";
import { ClicksignPanel } from "@/components/admin-pages/ClicksignPanel";
import { GoogleCalendarPanel } from "@/components/admin-pages/GoogleCalendarPanel";
import { INTEGRATION_WINDOW_CLASS } from "@/components/admin-pages/integration-window";
import { AsaasPanel, BancosPanel, bankSummaryRows, useBankConnections } from "@/components/admin-pages/BancosPanel";
import { BtgPanel, useBtgConfig } from "@/components/admin-pages/BtgPanel";
import { asaasItem, isBtgItem, onlyBanks } from "@/lib/bank-account-label";
import { parseIntegrationsReturn, type BankReturn } from "@/lib/bank-return";
import { getMyGoogleCalendarStatus } from "@/lib/google-calendar.functions";
import { getMyClicksignConfig } from "@/lib/clicksign.functions";
import { getChannexStatus } from "@/lib/channex.functions";
import { getAccountIntegrationsStatus } from "@/lib/integrations-status.functions";
import { SearchActionRow } from "@/components/dashboard/SearchActionRow";
import { ActionButton } from "@/components/admin-pages/admin-mobile-ui";
import { cn } from "@/lib/utils";
import { useImpersonation } from "@/hooks/useImpersonation";
import { useRestorableState } from "@/lib/window-restore";

// ---------------------------------------------------------------------------
// Racional importado do Orks Tech: busca + filtros com contadores, cards
// compactos com expansividade única (apenas um aberto por vez), badges de
// status e ordenação Ativas → Não conectadas → Em breve. Só listamos
// integrações que o anfitrião conecta — módulos internos da plataforma
// (mapas, pagamentos, IA, e-mail) não aparecem aqui.
// ---------------------------------------------------------------------------

type StatusKey = "ativa" | "inativa" | "em_breve";

type IntegrationConfig = {
  key: string;
  nome: string;
  descricao: string;
  /** Linha curta sob o nome, nos cards (celular e computador). */
  subtitulo: string;
  categoria: "Comunicação" | "Operação" | "Documentos" | "Financeiro";
  icon: typeof FileSignature;
  detalhe: string;
};

const INTEGRATIONS: IntegrationConfig[] = [
  {
    key: "airbnb_ai",
    nome: "IA no Airbnb",
    descricao: "Ligue ou desligue a IA por anúncio e escolha quem assina as respostas.",
    subtitulo: "Respostas aos hóspedes",
    categoria: "Comunicação",
    icon: Bot,
    detalhe:
      "Para cada anúncio conectado, decida se a IA responde aos hóspedes no chat do Airbnb ou se a equipe responde pessoalmente.",
  },
  {
    key: "clicksign",
    nome: "ClickSign",
    descricao: "Importe todos os contratos assinados e vincule a proprietários e hóspedes.",
    subtitulo: "Contratos digitais",
    categoria: "Documentos",
    icon: FileSignature,
    detalhe:
      "Informe a chave de API para importar o histórico completo de documentos. Cada contrato é vinculado automaticamente ao proprietário, prestador ou hóspede correspondente pelo CPF/CNPJ, e-mail ou nome do signatário.",
  },
  {
    key: "gcal",
    nome: "Google Agenda",
    descricao: "Sua agenda pessoal: chegadas, saídas, limpezas, gravações e transcrições.",
    subtitulo: "Agendas do Gmail",
    categoria: "Operação",
    icon: CalendarDays,
    detalhe:
      "Conecte a sua conta Google (OAuth). Cada pessoa conecta a própria agenda: importamos suas agendas, eventos e os arquivos de gravação e transcrição gerados pelo Google Meet vinculados a cada evento.",
  },
  {
    key: "bancos",
    nome: "Contas Bancárias PJ",
    descricao: "Contas bancárias da empresa conectadas via Open Finance.",
    subtitulo: "Contas da empresa",
    categoria: "Financeiro",
    icon: Landmark,
    detalhe:
      "Conecte as contas da empresa (pessoa jurídica) pelo Open Finance para importar saldos e transações, em modo somente leitura.",
  },
  {
    key: "bancos_pf",
    nome: "Contas Bancárias PF",
    descricao: "Suas contas bancárias pessoais conectadas via Open Finance.",
    subtitulo: "Suas contas pessoais",
    categoria: "Financeiro",
    icon: Landmark,
    detalhe:
      "Conecte as suas contas de pessoa física pelo Open Finance. Cada pessoa conecta as próprias contas e só ela as vê.",
  },
  {
    key: "asaas",
    nome: "Asaas PJ",
    descricao: "Extrato e transações da conta digital PJ.",
    subtitulo: "Extrato e transações",
    categoria: "Financeiro",
    icon: Wallet,
    detalhe:
      "Conta digital PJ do Asaas sincronizada automaticamente pela API: saldo, extrato e transações.",
  },
  {
    key: "btg",
    nome: "BTG Pactual Empresas",
    descricao: "Saldo, extrato, cobranças BolePix e pagamentos direto na conta da empresa.",
    subtitulo: "Cobranças e pagamentos",
    categoria: "Financeiro",
    icon: Landmark,
    detalhe:
      "Conexão oficial com o banco: saldo e extrato, cobranças por boleto e Pix, devolução de Pix, transferências e contas de consumo.",
  },
  {
    key: "fiscal",
    nome: "Notas Fiscais (NFS-e)",
    descricao: "Emita notas fiscais de serviço com o certificado A1 da sua empresa.",
    subtitulo: "Emissão de NFS-e",
    categoria: "Financeiro",
    icon: ReceiptText,
    detalhe: "Ative o módulo fiscal com o certificado digital A1 da empresa para emitir NFS-e pelo sistema.",
  },
  {
    key: "api_leitura",
    nome: "API do ConciergeIA",
    descricao: "Gere chaves para outros sistemas lerem e alterarem o que você liberar.",
    subtitulo: "Acesso para parceiros",
    categoria: "Operação",
    icon: KeyRound,
    detalhe:
      "Crie chaves de acesso escolhendo o que cada uma pode ler (imóveis, calendário, reservas, limpezas, pendências, bancos e valores), o que pode alterar (bloqueios, check-in e check-out, limpezas, pendências e dados do imóvel) e em quais imóveis.",
  },
];

// BTG: em espera por decisão do titular (24/12/2026). O conector continua pronto; para retomar, basta tirar daqui.
const COMING_SOON = new Set<string>(["btg"]);

// Cache quente: navegar entre as abas do Administrativo reaproveita o resultado sem piscar nem refetch.
const QUERY_STALE_MS = 5 * 60 * 1000;
const QUERY_GC_MS = 30 * 60 * 1000;

const STATUS_ORDER: Record<StatusKey, number> = { ativa: 0, inativa: 1, em_breve: 2 };

/** Situação escrita no card (28/12/2026): a equipe lê "Conectada" ou "Inativa", sem depender só da faixa lateral. */
const STATUS_LABEL: Record<StatusKey, string> = { ativa: "Conectada", inativa: "Inativa", em_breve: "Em breve" };

/**
 * INDIVIDUAL × EMPRESA (28/12/2026, regra do titular): o que é de cada pessoa, ela mesma conecta e cuida; o que é
 * da empresa, só titular, sócio ou administrador alteram, e o resto da equipe vê a situação.
 * De cada pessoa: as chaves da API do ConciergeIA (o painel aplica o teto dela), a Google Agenda (conta Google própria)
 * e as Contas Bancárias PF (29/12/2026: contas pessoais de quem conecta; ninguém mais as vê).
 */
const PERSONAL = new Set<string>(["api_leitura", "gcal", "bancos_pf"]);

/**
 * Da empresa em que o sócio (co-titular) já altera de verdade: a rotina do servidor resolve a CONTA e aceita o sócio
 * (`resolveManagedAccountOwnerId`; Notas Fiscais pelo guarda fiscal, `authorizeFiscal`). Asaas e BTG ainda gravam na
 * conta de quem age, então ali só o titular altera (o servidor recusa os demais) até resolverem a conta.
 */
const PARTNER_CAN_MANAGE = new Set<string>(["bancos", "airbnb_ai", "clicksign", "fiscal"]);

/**
 * Integrações da empresa cuja janela a equipe pode abrir só para consulta. Entra aqui apenas a janela que, em
 * `readOnly`, não mostra campo de segredo, salvar nem desconectar, e cuja leitura aceita membro com vínculo ativo.
 * Bancos, Asaas e Notas Fiscais ficam fora: a janela traz saldos e dados da empresa.
 */
const TEAM_CAN_CONSULT = new Set<string>(["clicksign", "airbnb_ai"]);

/**
 * Status das integrações (ClickSign, Google Agenda, Bancos e Asaas PJ), com cache quente.
 * O Administrativo chama este hook ao abrir QUALQUER aba, então quando a pessoa toca em
 * "Integrações" os dados já estão no cache e a aba abre instantânea (pedido 08/11/2026).
 */
export function useIntegrationStatusQueries() {
  const { impersonation } = useImpersonation();
  const accountOwnerId = impersonation?.userId ?? null;
  const csFn = useServerFn(getMyClicksignConfig);
  const cs = useQuery({
    queryKey: ["clicksign-config", accountOwnerId],
    queryFn: () => csFn({ data: { ownerId: accountOwnerId } }),
    retry: false,
    staleTime: QUERY_STALE_MS,
    gcTime: QUERY_GC_MS,
  });

  const gcalFn = useServerFn(getMyGoogleCalendarStatus);
  const gcal = useQuery({
    queryKey: ["gcal-status", accountOwnerId],
    queryFn: () => gcalFn({ data: { ownerId: accountOwnerId } }),
    retry: false,
    staleTime: QUERY_STALE_MS,
    gcTime: QUERY_GC_MS,
  });

  // Bancos e Asaas PJ: status da conta em tela (mesma resolução das demais integrações).
  const banks = useBankConnections(true, accountOwnerId);
  // Contas Bancárias PF: sempre as de quem está logado, em qualquer conta em tela.
  const banksPf = useBankConnections(true, null, "pf");
  const channexFn = useServerFn(getChannexStatus);
  const channex = useQuery({
    queryKey: ["channex-status"],
    queryFn: () => channexFn(),
    retry: false,
    staleTime: QUERY_STALE_MS,
    gcTime: QUERY_GC_MS,
  });
  // Notas fiscais: titular ou sócio (28/12/2026). Contas sem o módulo respondem com erro, tratado como "não conectado" (nunca estoura).
  // A conta ativa pode ser a PRÓPRIA (o seletor grava o próprio id em "sg-impersonate"): isso continua sendo o titular.
  const { isOwner, isPartner } = useMyPermissions();
  const fiscalFn = useServerFn(fiscalStatus);
  const fiscal = useQuery({
    queryKey: FISCAL_STATUS_KEY,
    queryFn: () => fiscalFn({ data: {} }),
    enabled: isOwner || isPartner,
    retry: false,
    staleTime: QUERY_STALE_MS,
    gcTime: QUERY_GC_MS,
  });
  // O que está ligado na CONTA, só sim/não (28/12/2026): é o que mostra ativa/inativa para quem não pode
  // abrir os dados de cada integração. As consultas acima seguem valendo para quem gerencia.
  const summaryFn = useServerFn(getAccountIntegrationsStatus);
  const summary = useQuery({
    queryKey: ["integrations-status", accountOwnerId],
    queryFn: () => summaryFn({ data: { ownerId: accountOwnerId } }),
    retry: false,
    staleTime: QUERY_STALE_MS,
    gcTime: QUERY_GC_MS,
  });
  return { cs, gcal, banks, banksPf, channex, fiscal, summary };
}

export function IntegracoesPage() {
  const { impersonation } = useImpersonation();
  const accountOwnerId = impersonation?.userId ?? null;
  const [q, setQ] = useState("");

  const { cs, gcal, banks, banksPf, channex, fiscal, summary } = useIntegrationStatusQueries();
  // As integrações são da conta: o resumo vale para todos; a consulta própria de cada uma só soma.
  const acct = summary.data;
  // Todos veem os cards; o que é da empresa, só titular, sócio ou administrador conecta, edita ou desconecta.
  const { isOwner, isPartner, myUserId } = useMyPermissions();
  const { isAdmin } = useIsAdmin();
  const canManage = isOwner || isAdmin;
  /** Quem mexe em cada integração: a pessoa nas suas; titular/administrador em tudo; o sócio onde o servidor já aceita. */
  const manages = (key: string) => canManage || PERSONAL.has(key) || (isPartner && PARTNER_CAN_MANAGE.has(key));
  const csActive = !!cs.data?.hasToken || !!acct?.clicksign;
  // Agenda pessoal: vale só a conexão de quem está logado, nunca a do titular.
  const gcalActive = !!gcal.data?.connected;
  const bankItems = onlyBanks(banks.data?.items ?? []);
  const bancosActive = bankItems.length > 0 || !!acct?.bancos;
  // Pessoal: vale só o que a própria pessoa conectou, nunca o resumo da conta.
  const bancosPfActive = (banksPf.data?.items ?? []).length > 0;
  const asaasRow = asaasItem(banks.data?.items ?? []);
  const asaasActive = !!asaasRow || !!acct?.asaas;
  // A conexão do BTG é da própria conta; em outra conta, o que se vê é o banco já espelhado no painel.
  const btg = useBtgConfig(!COMING_SOON.has("btg") && canManage && !accountOwnerId);
  const btgActive = (!!btg.data?.connected && !btg.data.needsReconnect) || (banks.data?.items ?? []).some((i) => isBtgItem(i.malvo_item_id)) || !!acct?.btg;
  const fiscalActive = !!fiscal.data?.companies.some((c) => c.status !== "Pendente") || !!acct?.fiscal;
  const airbnbActive = (channex.data?.imported ?? 0) > 0 || !!acct?.airbnb_ai;
  const [fiscalView, setFiscalView] = useRestorableState<FiscalView>("IntegracoesPage:IntegracoesPage:fiscalView", "main", { perInstance: true });
  // Titular da própria conta (inclui o admin que está na sua conta) ou sócio na conta dele. Os demais VEEM o card.
  const fiscalTitular = (isOwner || isPartner) && (!accountOwnerId || accountOwnerId === myUserId);
  // API do ConciergeIA (28/12/2026): qualquer pessoa da equipe gera chaves, limitadas ao que ela mesma pode na conta.
  const [apiView, setApiView] = useRestorableState<ApiKeysView>("IntegracoesPage:IntegracoesPage:apiView", "list", { perInstance: true });
  const apiKeysFn = useServerFn(listApiKeys);
  const apiKeys = useQuery({
    queryKey: [...API_KEYS_QUERY_KEY, accountOwnerId ?? "self"],
    queryFn: () => apiKeysFn({ data: { accountOwnerId } }),
    retry: false,
    staleTime: QUERY_STALE_MS,
    gcTime: QUERY_GC_MS,
  });
  const apiActive = !!apiKeys.data?.keys.some((k) => !k.revokedAt && (!k.expiresAt || Date.parse(k.expiresAt) > Date.now()));
  const bankRows = bankSummaryRows(banks.data?.items ?? [], banks.data?.accounts ?? []);
  const bankRowsPf = bankSummaryRows(banksPf.data?.items ?? [], banksPf.data?.accounts ?? []);
  // Todos os cards abrem recolhidos (pedido 10/11/2026): a lista de bancos só aparece ao tocar na seta.
  const [bancosOpen, setBancosOpen] = useRestorableState("IntegracoesPage:IntegracoesPage:bancosOpen", false, { perInstance: true });
  const [bancosPfOpen, setBancosPfOpen] = useRestorableState("IntegracoesPage:IntegracoesPage:bancosPfOpen", false, { perInstance: true });

  // Primeira carga: até cada consulta responder não sabemos se a integração está ativa.
  // Nunca declarar "inativa"/"Conectar" nesse intervalo (evita o flash e o layout shift).
  const mobileLoading =
    (cs.isLoading && !cs.data) || (gcal.isLoading && !gcal.data) || (banks.isLoading && !banks.data) || (banksPf.isLoading && !banksPf.data) || (summary.isLoading && !summary.data);

  const items = useMemo(
    () =>
      INTEGRATIONS.map((cfg) => {
        let statusKey: StatusKey = "inativa";
        if (COMING_SOON.has(cfg.key)) statusKey = "em_breve";
        else if (cfg.key === "clicksign") statusKey = csActive ? "ativa" : "inativa";
        else if (cfg.key === "gcal") statusKey = gcalActive ? "ativa" : "inativa";
        else if (cfg.key === "bancos") statusKey = bancosActive ? "ativa" : "inativa";
        else if (cfg.key === "bancos_pf") statusKey = bancosPfActive ? "ativa" : "inativa";
        else if (cfg.key === "airbnb_ai") statusKey = airbnbActive ? "ativa" : "inativa";
        else if (cfg.key === "asaas") statusKey = asaasActive ? "ativa" : "inativa";
        else if (cfg.key === "btg") statusKey = btgActive ? "ativa" : "inativa";
        else if (cfg.key === "fiscal") statusKey = fiscalActive ? "ativa" : "inativa";
        else if (cfg.key === "api_leitura") statusKey = apiActive ? "ativa" : "inativa";
        return { cfg, statusKey };
      })
        .sort(
          (a, b) =>
            STATUS_ORDER[a.statusKey] - STATUS_ORDER[b.statusKey] || a.cfg.nome.localeCompare(b.cfg.nome, "pt-BR"),
        ),
    [csActive, gcalActive, bancosActive, bancosPfActive, asaasActive, btgActive, fiscalActive, apiActive, airbnbActive],
  );

  // CELULAR — mockup "Proposta · Integrações" (05/11/2026): quadradinhos compactos, sem rótulos de seção;
  // a faixa verde da esquerda marca a conectada. 
  const [panel, setPanel] = useRestorableState<string | null>("IntegracoesPage:IntegracoesPage:panel", null, { perInstance: true });
  const mobileItems = items
        // Ativas primeiro; dentro de cada grupo, na ordem dos mockups: ClickSign, Google Agenda, Bancos, Asaas PJ.
    .sort((a, b) => STATUS_ORDER[a.statusKey] - STATUS_ORDER[b.statusKey] || INTEGRATIONS.indexOf(a.cfg) - INTEGRATIONS.indexOf(b.cfg))
    .filter(({ cfg }) => {
    const term = q.trim().toLowerCase();
    return !term || `${cfg.nome} ${cfg.descricao} ${cfg.categoria}`.toLowerCase().includes(term);
  });
  // Volta do login no BTG: mostra o resultado uma vez e limpa o endereço, para um recarregar não repetir o aviso.
  useEffect(() => {
    const url = new URL(window.location.href);
    const result = url.searchParams.get("btg");
    if (!result) return;
    url.searchParams.delete("btg");
    window.history.replaceState(window.history.state, "", url);
    if (result === "connected") toast.success("BTG Pactual conectado.");
    else if (result === "denied") toast.error("A autorização não foi concluída no BTG Pactual.");
    else toast.error("Não foi possível conectar o BTG Pactual. Tente novamente.");
    setPanel("btg");
  }, [setPanel]);
  // Volta do banco por ESTA aba (`/banco/retorno` não pôde se fechar): abre a janela de contas do alcance e entrega
  // o resultado a ela uma vez; o endereço é limpo para um recarregar não repetir.
  const [bankReturn, setBankReturn] = useState<BankReturn | null>(null);
  useEffect(() => {
    const r = parseIntegrationsReturn(window.location.search, Date.now());
    if (!r) return;
    const url = new URL(window.location.href);
    for (const k of ["banco", "resultado", "item"]) url.searchParams.delete(k);
    window.history.replaceState(window.history.state, "", url);
    setBankReturn(r);
    setPanel(r.scope === "pf" ? "bancos_pf" : "bancos");
  }, [setPanel]);
  // A janela só abre para quem pode abrir aquela integração (inclui o estado restaurado ao recarregar).
  const consults = (key: string) => TEAM_CAN_CONSULT.has(key) && items.some((i) => i.cfg.key === key && i.statusKey === "ativa");
  const panelCfg = INTEGRATIONS.find((i) => i.key === panel && !COMING_SOON.has(i.key) && (manages(i.key) || consults(i.key))) ?? null;

  return (
    <>
    <div className="ds-stack">
      <SearchActionRow
        value={q}
        onChange={setQ}
        placeholder="Buscar Integração…"
        actions={
          <span title="Filtros" className="grid w-12 place-items-center text-foreground/70">
            <Filter className="size-4" strokeWidth={1.8} />
          </span>
        }
      />
      <div className="grid grid-cols-2 items-start gap-2.5 lg:grid-cols-4" aria-busy={mobileLoading}>
        {mobileLoading
          ? mobileItems.map(({ cfg }) => <IntegrationSkeletonMobile key={cfg.key} />)
          : mobileItems.map(({ cfg, statusKey }) => {
          const act = statusKey === "ativa";
          // Lista de bancos no card: as contas da empresa (PJ) e, no card pessoal, as de quem está logado (PF).
          const isPf = cfg.key === "bancos_pf";
          const rows = cfg.key === "bancos" ? bankRows : isPf ? bankRowsPf : [];
          const canToggle = act && rows.length > 0;
          const open = canToggle && (isPf ? bancosPfOpen : bancosOpen);
          const manageable = manages(cfg.key);
          const consultable = !manageable && consults(cfg.key);
          return (
            <div
              key={cfg.key}
              className={cn(
                "relative min-h-[128px] min-w-0 rounded-[12px] border border-border/70 bg-card py-3.5 pl-[17px] pr-3.5 shadow-sm",
              )}
            >
              {act && <span aria-hidden className="edge-bar-b bg-success" />}
              {statusKey === "inativa" && (
                <span aria-hidden data-testid="inactive-strip" className="edge-bar-b bg-muted-foreground/30" />
              )}
              <div className="flex min-h-[99px] flex-col">
                <div className="min-w-0">
                  {/* O nome ocupa a linha inteira e quebra em duas linhas quando não cabe (29/12/2026): "PJ"/"PF" no fim do nome
                      é o que distingue os cards e nunca some atrás de reticências; a seta fica na linha da situação. */}
                  <div className="ds-card-title whitespace-normal! text-foreground">{cfg.nome}</div>
                  <div className="mt-[3px] min-h-[15px] truncate text-[11px] leading-[15px] text-muted-foreground">{cfg.subtitulo}</div>
                  <div
                    data-testid="integration-status"
                    className={cn(
                      "mt-1.5 flex min-w-0 items-center gap-1.5 text-[10.5px] font-semibold leading-[14px]",
                      act ? "text-success" : "text-muted-foreground",
                    )}
                  >
                    <span aria-hidden className={cn("size-1.5 flex-none rounded-full", act ? "bg-success" : "bg-muted-foreground/50")} />
                    <span className="min-w-0 flex-1 truncate">{STATUS_LABEL[statusKey]}</span>
                    {canToggle && (
                      <button
                        type="button"
                        aria-label={isPf ? (open ? "Recolher contas pessoais" : "Expandir contas pessoais") : open ? "Recolher bancos" : "Expandir bancos"}
                        aria-expanded={open}
                        onClick={() => (isPf ? setBancosPfOpen : setBancosOpen)((v) => !v)}
                        className="-mr-0.5 grid size-4 flex-none cursor-pointer place-items-center text-muted-foreground"
                      >
                        <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
                      </button>
                    )}
                  </div>
                </div>
                {open && (
                  <div className="mt-2.5 min-w-0 border-t border-border/60 pt-2">
                    {rows.map((r, i) => (
                      <div key={r.id} className={cn("min-w-0", i === 0 ? "pb-[9px] pt-0.5" : "border-t border-border/60 pb-0.5 pt-[9px]")}>
                        <div className="truncate text-[11.5px] font-bold leading-[15px] text-foreground">{r.name}</div>
                        {r.account && <div className="mt-0.5 truncate text-[10.5px] leading-[14px] tabular-nums text-muted-foreground">{r.account}</div>}
                      </div>
                    ))}
                  </div>
                )}
                {/* Visão do membro (28/12/2026): a situação fica escrita no card; quem não pode alterar não vê botão morto. */}
                <div className="mt-auto flex items-center gap-1.5 pt-2.5">
                  {statusKey === "em_breve" ? (
                    <ActionButton full disabled>
                      Em breve
                    </ActionButton>
                  ) : manageable ? (
                    act ? (
                      <ActionButton full icon={<Settings2 className="size-3" strokeWidth={2.2} />} onClick={() => setPanel(cfg.key)}>
                        Gerenciar
                      </ActionButton>
                    ) : (
                      <ActionButton kind="primary" full className="bg-primary text-primary-foreground hover:bg-primary/90" icon={<Plug className="size-3" strokeWidth={2.2} />} onClick={() => setPanel(cfg.key)}>
                        Conectar
                      </ActionButton>
                    )
                  ) : consultable ? (
                    <ActionButton full icon={<Eye className="size-3" strokeWidth={2.2} />} onClick={() => setPanel(cfg.key)}>
                      Consultar
                    </ActionButton>
                  ) : (
                    <div data-testid="owner-only-note" className="flex h-7 min-w-0 flex-1 items-center text-[10.5px] leading-[14px] text-muted-foreground">
                      <span className="truncate">{PARTNER_CAN_MANAGE.has(cfg.key) ? "Titular ou sócio altera" : "Só o titular altera"}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {/* Janelas das integrações (mockups aprovados, 08/11/2026): o próprio painel monta cabeçalho,
          botões suaves, lista com anticorte e rodapé. */}
      <Dialog open={!!panelCfg} onOpenChange={(v) => { if (!v) { setPanel(null); setFiscalView("main"); setApiView("list"); } }}>
        <DialogContent
          aria-describedby={undefined}
          className={INTEGRATION_WINDOW_CLASS}
          onBack={
            panelCfg?.key === "fiscal" && fiscalView !== "main"
              ? () => setFiscalView("main")
              : panelCfg?.key === "api_leitura" && apiView !== "list"
                ? () => setApiView("list")
                : undefined
          }
        >
          {panelCfg?.key === "gcal" ? (
            // Pessoal: quem abre cuida da própria agenda. Vincular eventos a cadastros segue com o titular.
            <GoogleCalendarPanel accountOwnerId={accountOwnerId} linkable={isOwner} inWindow />
          ) : panelCfg?.key === "clicksign" ? (
            <ClicksignPanel accountOwnerId={accountOwnerId} readOnly={!!accountOwnerId || !manages("clicksign")} inWindow />
          ) : panelCfg?.key === "bancos" ? (
            <BancosPanel inWindow readOnly={!manages("bancos")} ownerId={accountOwnerId} returned={bankReturn?.scope === "pj" ? bankReturn : null} />
          ) : panelCfg?.key === "bancos_pf" ? (
            // Pessoal: quem abre cuida das próprias contas, em qualquer conta em tela.
            <BancosPanel inWindow scope="pf" returned={bankReturn?.scope === "pf" ? bankReturn : null} />
          ) : panelCfg?.key === "airbnb_ai" ? (
            <AirbnbAiPanel readOnly={!manages("airbnb_ai")} />
          ) : panelCfg?.key === "fiscal" ? (
            <FiscalPanel view={fiscalView} setView={setFiscalView} readOnly={!fiscalTitular} />
          ) : panelCfg?.key === "api_leitura" ? (
            <ApiKeysPanel view={apiView} setView={setApiView} accountOwnerId={accountOwnerId} />
          ) : panelCfg?.key === "asaas" ? (
            <AsaasPanel inWindow readOnly={!canManage} ownerId={accountOwnerId} />
          ) : panelCfg?.key === "btg" ? (
            <BtgPanel inWindow readOnly={!canManage} ownerId={accountOwnerId} />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
    </>
  );
}

// Mesma casca e altura do card mobile real (sem faixa verde nem botão "Conectar").
function IntegrationSkeletonMobile() {
  return (
    <div
      data-testid="integration-skeleton"
      aria-hidden
      className="relative h-[128px] min-w-0 overflow-hidden rounded-[12px] border border-border/70 bg-card py-3.5 pl-[17px] pr-3.5 shadow-sm"
    >
      <div className="flex h-full flex-col">
        <div className="min-w-0">
          <Skeleton className="h-[14px] w-3/4 rounded-[4px]" />
          <Skeleton className="mt-1.5 h-[9px] w-1/2 rounded-[3px]" />
          <Skeleton className="mt-2.5 h-[9px] w-1/3 rounded-[3px]" />
        </div>
        <Skeleton className="mt-auto h-7 w-full rounded-[8px]" />
      </div>
    </div>
  );
}

