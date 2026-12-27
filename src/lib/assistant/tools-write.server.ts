// FERRAMENTAS DE ESCRITA DO COPILOTO (02/12/2026, fase 2): bloqueio manual, despesa no livro-caixa e edição do Dossiê.
// Todas só PREPARAM: montam um `PendingAction` (cartão de confirmação) e nada é gravado aqui. Quem grava é a tela, na
// confirmação, pelas MESMAS server functions dos botões (permissão, Modo Full e RLS valem iguais).
// Nenhuma importa o cliente administrativo (`assistant-governance.test.ts` confere).
// (Comentários de linha de propósito: bloco longo em `src/lib/` entra na base do Assistente do Painel.)
import { canPostOwnerLedger, ownerLedgerDenied } from "./capabilities.server";
import { fromDbError } from "./tool-errors";
import type { AgentTool } from "@/lib/llm/gateway.server";
import type { AssistantToolContext } from "./tools.server";
import { COLUMN_FIELDS, ENTRY_FIELDS } from "@/lib/playbook-build";
import { PLAYBOOK_FIELDS } from "@/lib/playbook-catalog";
import { buildPdf, buildXlsx, type Cell, type ExportAuthor } from "./export-files";

const ISO = /^\d{4}-\d{2}-\d{2}$/;

const schema = (props: Record<string, unknown>, required: string[]) => ({
  type: "object",
  additionalProperties: false,
  properties: props,
  required,
});

// Campos do Dossiê que a IA pode propor alterar: editáveis pela tela, nunca secretos e nunca de acesso
// (código, senha, PIN, Wi-Fi). Quem quiser mexer em segredo faz pela tela.
const SECRET_COLUMN = /code|pass|senha|pin|wifi|wi_fi|token|key/i;

export function editableDossierFields() {
  return PLAYBOOK_FIELDS.filter((f) => {
    if (f.secret) return false;
    const col = COLUMN_FIELDS[f.key];
    if (col) return !SECRET_COLUMN.test(col.column);
    return ENTRY_FIELDS.has(f.key);
  }).map((f) => ({ key: f.key, label: f.label }));
}

// Campos que o anúncio manda: a próxima sincronização com o Airbnb pode sobrescrever a edição.
const LISTING_SOURCED = /maps_url|address_note|checkin|checkout|parking|elevator|apartment|in_condominium/i;

export function dossierWillBeOverwritten(key: string): boolean {
  const col = COLUMN_FIELDS[key]?.column ?? "";
  return LISTING_SOURCED.test(col);
}

const cellsSchema = { type: "array", items: { type: ["string", "number", "null"] } };

// Sobe o arquivo na pasta da PRÓPRIA pessoa (bucket privado) e devolve um link temporário de 24 h.
// Fase 48 (DLP): quem gerou (nome + e-mail da SESSÃO, nunca do modelo) vai no carimbo do arquivo.
async function exportAuthor(ctx: AssistantToolContext): Promise<ExportAuthor> {
  const generatedAt = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date());
  let userEmail = "e-mail não identificado";
  let userName = "Usuário";
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (ctx.supabase as any).auth.getUser();
    if (data?.user?.email) userEmail = String(data.user.email);
    const meta = (data?.user?.user_metadata ?? {}) as Record<string, unknown>;
    if (typeof meta.full_name === "string" && meta.full_name.trim()) userName = meta.full_name.trim();
  } catch {
    /* silent — the stamp falls back to a generic author; the export itself is still audited with the user id */
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: prof } = await (ctx.supabase as any).from("profiles").select("full_name").eq("id", ctx.userId).maybeSingle();
    if (prof?.full_name && String(prof.full_name).trim()) userName = String(prof.full_name).trim();
  } catch {
    /* silent — profile name is optional in the stamp */
  }
  return { userName, userEmail, generatedAt };
}

/** Download link lifetime: short, so a link outlives a revoked membership by minutes, not an hour. */
const EXPORT_LINK_TTL_S = 15 * 60;

async function storeExport(
  ctx: AssistantToolContext,
  ext: "xlsx" | "pdf",
  bytes: Uint8Array,
  titulo: string,
  rowCount = 0,
) {
  const slug = titulo.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "relatorio";
  const path = `${ctx.userId}/${new Date().toISOString().slice(0, 10)}-${slug}-${Date.now().toString(36)}.${ext}`;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const st = (ctx.supabase as any).storage.from("assistant-exports");
  const mime = ext === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf";
  const up = await st.upload(path, bytes, { contentType: mime, upsert: false });
  if (up.error) return { erro: "Não consegui guardar o arquivo agora. Tente de novo em instantes." };
  // Fase 48: toda exportação fica na trilha de auditoria (formato e quantidade de linhas, nunca o conteúdo).
  const { writeAssistantAudit } = await import("@/lib/audit-log.server");
  await writeAssistantAudit(ctx, "assistant-export", {
    action: "data.export",
    table_name: "assistant_exports",
    record_id: path,
    metadata: { format: ext, row_count: rowCount, title: titulo.slice(0, 120) },
  });
  const { data } = await st.createSignedUrl(path, EXPORT_LINK_TTL_S, { download: path.split("/").pop() });
  if (!data?.signedUrl) return { erro: "O arquivo foi gerado, mas não consegui criar o link de download." };
  return { arquivo: path.split("/").pop(), formato: ext, tamanhoKB: Math.max(1, Math.round(bytes.length / 1024)), link: data.signedUrl, validoPor: "15 minutos" };
}

export function buildWriteAssistantTools(ctx: AssistantToolContext): AgentTool[] {
  const visible = new Set(ctx.propertyIds);
  const notVisible = { erro: "Imóvel não encontrado ou sem acesso." };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db = ctx.supabase as unknown as { from: (t: string) => any };

  // Falha de leitura não pode virar "imóvel fora do alcance": devolve o erro do contrato no lugar do imóvel.
  async function property(id: string) {
    const { data, error } = await db
      .from("properties")
      .select("id, name, owner_id, owner_contact_id")
      .eq("id", id)
      .maybeSingle();
    if (error) return fromDbError(error, "leitura", "o imóvel");
    return data as {
      id: string;
      name: string | null;
      owner_id: string | null;
      owner_contact_id: string | null;
    } | null;
  }

  return [
    {
      name: "preparar_bloqueio_manual",
      description:
        "Monta (SEM gravar) um bloqueio manual de datas num imóvel (origem manual, status bloqueado). Na confirmação o sistema grava e envia a disponibilidade ao Airbnb na hora. Só existe no Modo Full. Datas YYYY-MM-DD; `ate` é a última noite bloqueada. Conflito com reserva é recusado pelo sistema.",
      parameters: schema(
        {
          propertyId: { type: "string", description: "Id do imóvel." },
          de: { type: "string", description: "Primeira data bloqueada, YYYY-MM-DD." },
          ate: { type: "string", description: "Última data bloqueada, YYYY-MM-DD." },
          motivo: { type: ["string", "null"], description: "Motivo curto (até 200 caracteres; null se não houver)." },
        },
        ["propertyId", "de", "ate", "motivo"],
      ),
      execute: async (args) => {
        const id = String(args.propertyId ?? "");
        const de = String(args.de ?? "");
        const ate = String(args.ate ?? "");
        if (!visible.has(id)) return notVisible;
        if (!ISO.test(de) || !ISO.test(ate) || de > ate)
          return { erro: "Período inválido: use YYYY-MM-DD, com 'de' não depois de 'ate'." };
        const p = await property(id);
        if (!p) return notVisible;
        if ("erro" in p) return p;
        const note = String(args.motivo ?? "").trim().slice(0, 200) || null;
        const name = p.name ?? "Imóvel";
        const preview = [
          { label: "Imóvel", value: name },
          { label: "Bloquear", value: de === ate ? de : `${de} até ${ate}` },
          ...(note ? [{ label: "Motivo", value: note }] : []),
          { label: "Efeito", value: "Datas fechadas no calendário e enviadas ao Airbnb agora." },
        ];
        ctx.prepared.current = {
          action: { kind: "manual_block", payload: { propertyId: id, propertyName: name, from: de, to: ate, note } },
          confirmLabel: "Bloquear datas",
          preview,
        };
        return { pronto: true, resumo: preview };
      },
    },
    {
      name: "preparar_remover_bloqueio_manual",
      description:
        "Monta (SEM gravar) a remoção de UM bloqueio manual de datas, devolvendo as datas ao calendário e à fila de envio ao Airbnb. Só Modo Full. Sem `bloqueioId`, busca os bloqueios futuros do imóvel (filtrados por `de`/`ate` se vierem): se achar mais de um, devolve a lista para você perguntar qual; se achar um, prepara a remoção. Reservas de hóspede nunca são tocadas.",
      parameters: schema(
        {
          propertyId: { type: "string", description: "Id do imóvel." },
          bloqueioId: { type: ["string", "null"], description: "Id do bloqueio (quando já conhecido pela lista; senão null)." },
          de: { type: ["string", "null"], description: "Filtro: início do período, YYYY-MM-DD (null se não filtrar)." },
          ate: { type: ["string", "null"], description: "Filtro: fim do período, YYYY-MM-DD (null se não filtrar)." },
        },
        ["propertyId", "bloqueioId", "de", "ate"],
      ),
      execute: async (args) => {
        const id = String(args.propertyId ?? "");
        if (!visible.has(id)) return notVisible;
        const de = typeof args.de === "string" && ISO.test(args.de) ? args.de : null;
        const ate = typeof args.ate === "string" && ISO.test(args.ate) ? args.ate : null;
        const hoje = new Date().toISOString().slice(0, 10);
        let q = (db as unknown as { from: (t: string) => any }) // eslint-disable-line @typescript-eslint/no-explicit-any
          .from("property_reservations")
          .select("id, checkin_date, checkout_date, raw_summary")
          .eq("property_id", id)
          .eq("source", "manual")
          .eq("status", "blocked")
          .gte("checkout_date", de ?? hoje)
          .order("checkin_date", { ascending: true })
          .limit(30);
        if (ate) q = q.lte("checkin_date", ate);
        if (typeof args.bloqueioId === "string" && args.bloqueioId) q = q.eq("id", args.bloqueioId);
        const { data, error } = await q;
        if (error) return { erro: "Não consegui ler os bloqueios agora." };
        const rows = (data ?? []) as Array<{ id: string; checkin_date: string; checkout_date: string; raw_summary: string | null }>;
        if (!rows.length) return { erro: "Nenhum bloqueio manual futuro encontrado com esse filtro." };
        if (rows.length > 1)
          return {
            pergunta: "Há mais de um bloqueio: pergunte qual remover e chame de novo com `bloqueioId`.",
            bloqueios: rows.map((r) => ({ bloqueioId: r.id, de: r.checkin_date, ate: r.checkout_date, motivo: r.raw_summary })),
          };
        const b = rows[0]!;
        const p = await property(id);
        if (!p) return notVisible;
        if ("erro" in p) return p;
        const name = p.name ?? "Imóvel";
        const preview = [
          { label: "Imóvel", value: name },
          { label: "Liberar", value: b.checkin_date === b.checkout_date ? b.checkin_date : `${b.checkin_date} até ${b.checkout_date}` },
          ...(b.raw_summary ? [{ label: "Bloqueio", value: b.raw_summary }] : []),
          { label: "Efeito", value: "Datas reabertas no calendário e enviadas ao Airbnb agora." },
        ];
        ctx.prepared.current = {
          action: { kind: "manual_block_remove", payload: { propertyId: id, propertyName: name, blockId: b.id, from: b.checkin_date, to: b.checkout_date } },
          confirmLabel: "Liberar datas",
          preview,
        };
        return { pronto: true, resumo: preview };
      },
    },
    {
      name: "preparar_lancar_despesa",
      description:
        "Monta (SEM gravar) um lançamento no livro-caixa do proprietário do imóvel: despesa a pagar (padrão) ou valor a receber. A tabela não tem colunas de categoria nem fornecedor: eles vão escritos na descrição. Informe valor em reais, vencimento YYYY-MM-DD, categoria e fornecedor.",
      parameters: schema(
        {
          propertyId: { type: "string", description: "Id do imóvel." },
          valor: { type: "number", description: "Valor em reais (positivo)." },
          vencimento: { type: "string", description: "Vencimento, YYYY-MM-DD." },
          categoria: { type: "string", description: "Ex.: manutenção, limpeza, enxoval." },
          fornecedor: { type: ["string", "null"], description: "Quem recebe (null se não houver)." },
          descricao: { type: ["string", "null"], description: "Detalhe curto (null se não houver)." },
          tipo: { type: ["string", "null"], enum: ["a_pagar", "a_receber", null], description: "null = a_pagar." },
        },
        ["propertyId", "valor", "vencimento", "categoria", "fornecedor", "descricao", "tipo"],
      ),
      execute: async (args) => {
        const id = String(args.propertyId ?? "");
        if (!visible.has(id)) return notVisible;
        const amount = Number(args.valor);
        const dueDate = String(args.vencimento ?? "");
        if (!Number.isFinite(amount) || amount <= 0) return { erro: "Informe um valor maior que zero." };
        if (!ISO.test(dueDate)) return { erro: "Vencimento inválido: use YYYY-MM-DD." };
        const p = await property(id);
        if (!p) return notVisible;
        if ("erro" in p) return p;
        if (!p.owner_contact_id)
          return { erro: "Este imóvel não tem proprietário vinculado; o lançamento é feito no livro do proprietário. Vincule um proprietário primeiro." };
        // H6 F3-01: a mesma trava da gravação, perguntada antes. Leitura que falha não recusa.
        if (p.owner_id && (await canPostOwnerLedger(ctx, p.owner_id)) === "nao_pode") return ownerLedgerDenied();
        const categoria = String(args.categoria ?? "").trim();
        const fornecedor = String(args.fornecedor ?? "").trim();
        const detalhe = String(args.descricao ?? "").trim();
        const description = [categoria, fornecedor && `fornecedor ${fornecedor}`, detalhe]
          .filter(Boolean)
          .join(" · ")
          .slice(0, 160);
        const direction = args.tipo === "a_receber" ? "receivable" : "payable";
        const name = p.name ?? "Imóvel";
        const preview = [
          { label: "Imóvel", value: name },
          { label: direction === "payable" ? "A pagar" : "A receber", value: `R$ ${amount.toFixed(2).replace(".", ",")}` },
          { label: "Vencimento", value: dueDate },
          { label: "Descrição", value: description },
        ];
        ctx.prepared.current = {
          action: {
            kind: "ledger_expense",
            payload: { ownerId: p.owner_contact_id, propertyId: id, propertyName: name, direction, description, amount, dueDate },
          },
          confirmLabel: direction === "payable" ? "Lançar despesa" : "Lançar a receber",
          preview,
        };
        return { pronto: true, resumo: preview };
      },
    },
    {
      name: "preparar_atualizacao_dossie",
      description:
        "Monta (SEM gravar) a alteração de UM campo do Dossiê do imóvel. Só campos não secretos: senha, código e Wi-Fi ficam de fora (peça para a pessoa fazer pela tela). Texto lido com trecho protegido não é regravado por aqui: a pessoa edita na tela. Chave inválida devolve erro com a lista de campos permitidos. Campos vindos do anúncio podem ser sobrescritos na próxima sincronização com o Airbnb: o cartão avisa.",
      parameters: schema(
        {
          propertyId: { type: "string", description: "Id do imóvel." },
          campo: { type: "string", description: "Chave do campo do Dossiê (ex.: como_chegar, link_do_mapa)." },
          valor: { type: "string", description: "Novo valor (texto)." },
        },
        ["propertyId", "campo", "valor"],
      ),
      execute: async (args) => {
        const id = String(args.propertyId ?? "");
        if (!visible.has(id)) return notVisible;
        const key = String(args.campo ?? "");
        const value = String(args.valor ?? "").slice(0, 20000);
        const allowed = editableDossierFields();
        const field = allowed.find((f) => f.key === key);
        if (!field)
          return {
            erro: "Esse campo não pode ser alterado por aqui (secreto, inexistente ou só editável pela tela).",
            campos_permitidos: allowed.slice(0, 60),
          };
        const p = await property(id);
        if (!p) return notVisible;
        if ("erro" in p) return p;
        const name = p.name ?? "Imóvel";
        const preview = [
          { label: "Imóvel", value: name },
          { label: "Campo", value: field.label },
          { label: "Novo valor", value: value.length > 300 ? `${value.slice(0, 300)}…` : value || "(vazio)" },
        ];
        if (dossierWillBeOverwritten(key))
          preview.push({
            label: "Atenção",
            value: "Este dado também vem do anúncio no Airbnb; a próxima sincronização pode substituir a edição.",
          });
        ctx.prepared.current = {
          action: { kind: "dossier_update", payload: { propertyId: id, propertyName: name, rowId: `f:${key}`, label: field.label, value } },
          confirmLabel: "Atualizar Dossiê",
          preview,
        };
        return { pronto: true, resumo: preview };
      },
    },
    {
      name: "exportar_relatorio_excel",
      description:
        "Gera um arquivo .xlsx REAL para download a partir de dados que você JÁ consultou (nunca invente número). Cada aba tem colunas e linhas (texto ou número; valores em reais como número, não como texto). Devolve um link de 24 h: entregue-o como link em Markdown `[nome do arquivo](link)` e diga em uma linha o que há dentro.",
      parameters: schema(
        {
          titulo: { type: "string", description: "Título do relatório (vira o nome do arquivo)." },
          abas: {
            type: "array",
            description: "Planilhas do arquivo (até 20).",
            items: schema(
              { nome: { type: "string" }, colunas: { type: "array", items: { type: "string" } }, linhas: { type: "array", items: cellsSchema } },
              ["nome", "colunas", "linhas"],
            ),
          },
        },
        ["titulo", "abas"],
      ),
      execute: async (args) => {
        const abas = Array.isArray(args.abas) ? (args.abas as Array<{ nome?: unknown; colunas?: unknown; linhas?: unknown }>) : [];
        if (!abas.length) return { erro: "Informe ao menos uma aba com colunas e linhas." };
        const sheets = abas.slice(0, 20).map((a) => ({
          nome: String(a.nome ?? "Planilha"),
          colunas: (Array.isArray(a.colunas) ? a.colunas : []).map((c) => String(c)),
          linhas: (Array.isArray(a.linhas) ? a.linhas : []).map((l) => (Array.isArray(l) ? (l as Cell[]) : [])),
        }));
        const linhas = sheets.reduce((n, sh) => n + sh.linhas.length, 0);
        const out = await storeExport(ctx, "xlsx", buildXlsx(sheets, await exportAuthor(ctx)), String(args.titulo ?? "relatorio"), linhas);
        return out;
      },
    },
    {
      name: "exportar_relatorio_pdf",
      description:
        "Gera um arquivo .pdf REAL para download a partir de dados que você JÁ consultou (nunca invente número). Seções com título, texto corrido e/ou tabela (colunas + linhas). Só texto: sem imagens ou gráficos. Devolve um link de 24 h: entregue-o como link em Markdown `[nome do arquivo](link)`.",
      parameters: schema(
        {
          titulo: { type: "string", description: "Título do relatório." },
          secoes: {
            type: "array",
            description: "Seções do documento (até 60).",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                titulo: { type: ["string", "null"] },
                texto: { type: ["string", "null"] },
                colunas: { type: ["array", "null"], items: { type: "string" } },
                linhas: { type: ["array", "null"], items: cellsSchema },
              },
              required: ["titulo", "texto", "colunas", "linhas"],
            },
          },
        },
        ["titulo", "secoes"],
      ),
      execute: async (args) => {
        const secoes = Array.isArray(args.secoes) ? (args.secoes as Array<{ titulo?: string; texto?: string; colunas?: string[]; linhas?: Cell[][] }>) : [];
        if (!secoes.length) return { erro: "Informe ao menos uma seção." };
        const titulo = String(args.titulo ?? "Relatório");
        const quando = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" }).format(new Date());
        const linhas = secoes.reduce((n, sc) => n + (Array.isArray(sc.linhas) ? sc.linhas.length : 0), 0);
        return storeExport(ctx, "pdf", buildPdf(titulo, secoes, quando, await exportAuthor(ctx)), titulo, linhas);
      },
    },
  ];
}
