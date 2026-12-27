/**
 * REGISTRO DE ATIVIDADE DA EQUIPE (Fase 51, 18/12/2026): peças PURAS, seguras para o navegador e para a API.
 *
 * - Tipos fechados (evento, área, origem) iguais aos aceitos pela tabela `account_user_activities`.
 * - Sanitização D9: nada de senha, código de fechadura/portão, PIN, Wi-Fi ou dado bancário no `summary` ou no
 *   `diff`. Só o FATO fica registrado ("Atualizou o código da fechadura").
 * - Métricas do resumo (dias ativos, total, áreas, último acesso e participação na equipe). Ações de IA e de
 *   automação NUNCA entram no denominador do esforço humano.
 */

export const ACTIVITY_EVENT_TYPES = [
  "login",
  "logout",
  "create",
  "update",
  "delete",
  "conclude",
  "reopen",
  "view_summary",
] as const;
export type ActivityEventType = (typeof ACTIVITY_EVENT_TYPES)[number];

export const ACTIVITY_AREAS = [
  "imoveis",
  "dossie",
  "acessos",
  "reservas",
  "checkin_checkout",
  "limpezas",
  "pendencias",
  "atendimento",
  "proprietarios",
  "prestadores",
  "financeiro",
  "documentos",
  "fiscal",
  "equipe",
  "integracoes",
  "api_keys",
  "auth",
] as const;
export type ActivityArea = (typeof ACTIVITY_AREAS)[number];

export const ACTIVITY_ORIGINS = ["web", "pwa", "api", "automation", "ai"] as const;
export type ActivityOrigin = (typeof ACTIVITY_ORIGINS)[number];

/** Origens que contam como esforço HUMANO da equipe. */
export const HUMAN_ORIGINS: readonly ActivityOrigin[] = ["web", "pwa", "api"];

export function isHumanOrigin(origin: string | null | undefined): boolean {
  return (HUMAN_ORIGINS as readonly string[]).includes(String(origin ?? ""));
}

export const ACTIVITY_AREA_LABELS: Record<ActivityArea, string> = {
  imoveis: "Imóveis",
  dossie: "Dossiê",
  acessos: "Acessos",
  reservas: "Reservas",
  checkin_checkout: "Check-in e Check-out",
  limpezas: "Limpezas",
  pendencias: "Pendências",
  atendimento: "Atendimento",
  proprietarios: "Proprietários",
  prestadores: "Prestadores de Serviço",
  financeiro: "Financeiro",
  documentos: "Documentos",
  fiscal: "Notas Fiscais",
  equipe: "Equipe",
  integracoes: "Integrações",
  api_keys: "Chaves de API",
  auth: "Entrada e Saída",
};

export const ACTIVITY_ORIGIN_LABELS: Record<ActivityOrigin, string> = {
  web: "Web",
  pwa: "App",
  api: "API",
  automation: "Automação",
  ai: "IA",
};

export function isActivityArea(value: unknown): value is ActivityArea {
  return typeof value === "string" && (ACTIVITY_AREAS as readonly string[]).includes(value);
}
export function isActivityOrigin(value: unknown): value is ActivityOrigin {
  return typeof value === "string" && (ACTIVITY_ORIGINS as readonly string[]).includes(value);
}

/** `{ campo: { before, after } }`; edição do cadastro guarda só o nome: `{ campo: { after: CHANGED } }`. */
export type ActivityDiff = Record<string, { before?: unknown; after: unknown }>;

export type UserActivityInput = {
  accountOwnerId: string;
  userId: string | null;
  userName?: string | null;
  userEmail?: string | null;
  eventType: ActivityEventType;
  area: ActivityArea;
  /** Slug da ação (ex.: `concluiu_limpeza`). */
  action: string;
  propertyId?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  /** Frase em português simples. Passa pela sanitização antes de gravar. */
  summary: string;
  diff?: ActivityDiff | null;
  /** Edição do cadastro (M7.5.75): só os NOMES do que mudou. Entram na frase e no `diff`, sem nenhum valor. */
  changedFields?: readonly string[] | null;
  /** A frase termina com esses nomes. */
  fieldsInSummary?: boolean;
  origin: ActivityOrigin;
  apiKeyId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
};

export const RESTRICTED = "[RESTRITO]";

/** Marca de "este campo mudou", no lugar do valor. */
export const CHANGED = "alterado";

/** Pedido de edição do cadastro sem uma das duas leituras: a linha existe, mas não afirma que algo mudou (M7.5.75). */
export const UNCONFIRMED_EDIT = {
  summary: "Pedido de edição enviado; não foi possível confirmar se houve mudança",
  diff: { confirmado: { after: "não" } },
} as const;

/**
 * Chaves cujo VALOR nunca é gravado (D9 e dados bancários). O nome é normalizado (sem acento, camelCase →
 * snake_case) e quebrado em palavras: `lock_code`, `wifiPassword`, `gate`, `pix_key`, `senha_do_cofre`… Palavra
 * inteira evita falso alarme como `block` (contém "lock") ou `opinion` (contém "pin").
 */
const SENSITIVE_WORDS = new Set([
  "pass", "password", "passcode", "passwd", "senha", "secret", "segredo", "token", "pin", "code", "codigo", "cod",
  "wifi", "lock", "gate", "portao", "fechadura", "cofre", "safe", "alarm", "alarme", "key", "chave", "pix", "bank",
  "banco", "bancario", "bancaria", "agencia", "iban", "routing", "swift", "card", "cartao", "cvv", "cpf", "cnpj", "doc",
  "account_number", "conta_bancaria",
]);
const SENSITIVE_FRAGMENTS = ["password", "senha", "wifi", "fechadura", "cofre", "alarme", "codigo", "secret", "passcode", "pix"];

function normKey(key: string): string {
  return key
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
}

export function isSensitiveKey(key: string): boolean {
  const k = normKey(key);
  if (SENSITIVE_FRAGMENTS.some((f) => k.includes(f))) return true;
  if (k.includes("account_number") || k.includes("conta_bancaria") || k.includes("wi_fi")) return true;
  return k.split("_").some((w) => SENSITIVE_WORDS.has(w));
}

const MAX_VALUE_CHARS = 300;
const MAX_DIFF_KEYS = 40;

function safeValue(value: unknown, depth = 0): unknown {
  if (value === undefined) return null;
  if (value === null || typeof value === "boolean" || typeof value === "number") return value;
  if (typeof value === "string") return value.length > MAX_VALUE_CHARS ? `${value.slice(0, MAX_VALUE_CHARS)}…` : value;
  if (Array.isArray(value)) return depth > 2 ? `[${value.length} itens]` : value.slice(0, 20).map((v) => safeValue(v, depth + 1));
  if (typeof value === "object") {
    if (depth > 2) return "{…}";
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      out[k] = isSensitiveKey(k) ? RESTRICTED : safeValue(v, depth + 1);
    }
    return out;
  }
  return null;
}

/**
 * Sanitizador obrigatório do `diff`: valor de chave sensível vira `[RESTRITO]` (antes e depois); o resto é
 * cortado em tamanho e profundidade. Campos sem mudança real saem. Nunca lança.
 */
export function sanitizeActivityDiff(diff: unknown): ActivityDiff {
  const out: ActivityDiff = {};
  if (!diff || typeof diff !== "object" || Array.isArray(diff)) return out;
  let n = 0;
  for (const [key, change] of Object.entries(diff as Record<string, unknown>)) {
    if (key === "__proto__" || key === "constructor" || key === "prototype") continue;
    if (n >= MAX_DIFF_KEYS) break;
    const c = (change && typeof change === "object" && !Array.isArray(change) ? change : { before: null, after: change }) as {
      before?: unknown;
      after?: unknown;
    };
    const fixed = c.after === CHANGED || (key === "confirmado" && c.after === UNCONFIRMED_EDIT.diff.confirmado.after);
    if (fixed && !("before" in c)) {
      out[key] = { after: c.after }; // nome do campo ou marca do sistema: não há valor a proteger
    } else if (isSensitiveKey(key)) {
      out[key] = { before: RESTRICTED, after: RESTRICTED };
    } else {
      const before = safeValue(c.before);
      const after = safeValue(c.after);
      if (JSON.stringify(before) === JSON.stringify(after)) continue;
      out[key] = { before, after };
    }
    n += 1;
  }
  return out;
}

/**
 * O resumo é escrito pelo próprio sistema, mas pode citar um texto digitado (título de pendência, descrição).
 * Por segurança, sequências que parecem senha/código depois de palavras de acesso viram `[RESTRITO]`, e o texto
 * é cortado em 300 caracteres. O nome depois da palavra ("código da porta") é lido inteiro, para não ser cortado no meio.
 */
export function sanitizeActivitySummary(summary: string): string {
  const text = String(summary ?? "").replace(/\s+/g, " ").trim();
  const masked = text.replace(
    /\b(senha|password|c[óo]digo|code|pin|wi-?fi|fechadura|port[ãa]o|cofre|alarme|pix|ag[êe]ncia|conta)(\s*(?:d[aoe]s?\s+(?:(?:wi-fi|\p{L}+)(?!\p{L}|-fi)\s*|(?=\p{N})))?[:=é]?\s*)([^\s,;.]{3,})/giu,
    (_m, word: string, sep: string) => `${word}${sep}${RESTRICTED}`,
  );
  return masked.length > MAX_VALUE_CHARS ? `${masked.slice(0, MAX_VALUE_CHARS - 1)}…` : masked;
}

/** `diff` só com os nomes dos campos alterados. */
export function changedFieldsDiff(names: readonly string[]): ActivityDiff {
  return Object.fromEntries(names.map((n) => [n, { after: CHANGED }]));
}

const FIELDS_IN_SUMMARY = 4;
/** "Editou o cadastro do imóvel: Endereço, Cidade e mais 3". Os nomes são do sistema, por isso não passam pela máscara. */
export function summaryWithFields(summary: string, names: readonly string[]): string {
  if (names.length === 0) return summary;
  const rest = names.length - FIELDS_IN_SUMMARY;
  return `${summary}: ${names.slice(0, FIELDS_IN_SUMMARY).join(", ")}${rest > 0 ? ` e mais ${rest}` : ""}`.slice(0, MAX_VALUE_CHARS);
}

/** Diferença simples entre dois objetos, só das chaves pedidas. */
export function buildDiff(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown> | null | undefined,
  keys: readonly string[],
): ActivityDiff {
  const raw: Record<string, { before: unknown; after: unknown }> = {};
  for (const k of keys) {
    if (!after || !(k in after)) continue;
    raw[k] = { before: before ? (before[k] ?? null) : null, after: after[k] ?? null };
  }
  return sanitizeActivityDiff(raw);
}

// ─── Métricas ────────────────────────────────────────────────────────────────

export type ActivityMetricRow = {
  user_id: string | null;
  user_name?: string | null;
  user_email?: string | null;
  created_at: string;
  area: string;
  action?: string | null;
  summary?: string | null;
  origin: string;
};

export type UserActivityMetrics = {
  user_id: string | null;
  user_name: string | null;
  user_email: string | null;
  total_actions: number;
  active_days: number;
  by_area: Record<string, number>;
  last_activity_at: string | null;
  last_action: string | null;
  last_summary: string | null;
  /** Parte das ações HUMANAS da equipe no período (0–100, 1 casa). IA e automação = `null`. */
  team_share_pct: number | null;
  human: boolean;
};

/** Dia no fuso da operação (Brasília). */
export function operationDay(iso: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(iso));
}

/**
 * Agrupa por pessoa. Linhas de IA/automação formam grupos próprios (por origem) e não entram no denominador
 * da participação: a participação de cada pessoa = ações humanas dela ÷ ações humanas da equipe.
 */
export function summarizeActivities(rows: readonly ActivityMetricRow[]): {
  users: UserActivityMetrics[];
  team_human_actions: number;
  /** Dias de Brasília em que pelo menos uma PESSOA da equipe fez alguma ação (IA/automação não contam). */
  team_active_days: number;
  automated_actions: number;
} {
  type Acc = UserActivityMetrics & { days: Set<string> };
  const groups = new Map<string, Acc>();
  let teamHuman = 0;
  let automated = 0;
  const teamDays = new Set<string>();
  for (const r of rows) {
    const human = isHumanOrigin(r.origin);
    if (human) teamDays.add(operationDay(r.created_at));
    const key = human ? `u:${r.user_id ?? "sem"}` : `o:${r.origin}`;
    if (human) teamHuman += 1;
    else automated += 1;
    let g = groups.get(key);
    if (!g) {
      g = {
        user_id: human ? r.user_id : null,
        user_name: human ? (r.user_name ?? null) : ACTIVITY_ORIGIN_LABELS[r.origin as ActivityOrigin] ?? r.origin,
        user_email: human ? (r.user_email ?? null) : null,
        total_actions: 0,
        active_days: 0,
        by_area: {},
        last_activity_at: null,
        last_action: null,
        last_summary: null,
        team_share_pct: null,
        human,
        days: new Set(),
      };
      groups.set(key, g);
    }
    g.total_actions += 1;
    g.days.add(operationDay(r.created_at));
    g.by_area[r.area] = (g.by_area[r.area] ?? 0) + 1;
    if (!g.last_activity_at || r.created_at > g.last_activity_at) {
      g.last_activity_at = r.created_at;
      g.last_action = r.action ?? null;
      g.last_summary = r.summary ?? null;
      if (human && r.user_name) g.user_name = r.user_name;
      if (human && r.user_email) g.user_email = r.user_email;
    }
  }
  const users: UserActivityMetrics[] = [];
  for (const g of groups.values()) {
    const { days, ...rest } = g;
    rest.active_days = days.size;
    rest.team_share_pct = rest.human && teamHuman > 0 ? Math.round((rest.total_actions / teamHuman) * 1000) / 10 : null;
    users.push(rest);
  }
  users.sort((a, b) => Number(b.human) - Number(a.human) || b.total_actions - a.total_actions);
  return { users, team_human_actions: teamHuman, team_active_days: teamDays.size, automated_actions: automated };
}
