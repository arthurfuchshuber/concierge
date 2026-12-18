/**
 * CAMPOS DO DOSSIÊ QUE A API PODE LER E ALTERAR (17/12/2026). Puro: decide só PELO CATÁLOGO do Dossiê
 * (`playbook-catalog`, `playbook-build`, `playbook-parts`), sem lista paralela de campos, então um campo novo do
 * Dossiê aparece aqui sozinho.
 *
 * Nunca entram: campos secretos do catálogo, qualquer coluna de acesso (senhas, códigos, instruções de porta e
 * portão, Wi-Fi, modo e ponto de acesso, telefone do anfitrião) e chaves com "senha", "código", "PIN" ou
 * "fechadura" no nome. Valor em dinheiro (limpeza do imóvel) só muda com `finance:write`.
 */
import { COLUMN_FIELDS, ENTRY_FIELDS, LIST_FIELDS } from "@/lib/playbook-build";
import { PLAYBOOK_FIELDS } from "@/lib/playbook-catalog";
import { PLAYBOOK_PARTS } from "@/lib/playbook-parts";
import { FORBIDDEN_PROPERTY_COLUMNS } from "./projections";

const BLOCKED_COLUMNS = new Set<string>([...FORBIDDEN_PROPERTY_COLUMNS, "access_mode", "lock_label", "gate_label"]);
const BLOCKED_KEY = /senha|codigo|fechadura|(^|_)pin(_|$)/;

export type ApiFieldPart = { id: string; label: string; kind: "money" | "duration" | "time" | "bool" | "text"; column: string };
export type ApiFieldDef = {
  key: string;
  label: string;
  section: number | null;
  kind: "text" | "list" | "parts";
  /** `text`: coluna do imóvel (ausente = valor guardado na própria linha do Dossiê). */
  column?: string;
  valueType?: "text" | "bool" | "int";
  /** Fase 55: número inteiro com limites (mesmos da tela e da gravação). */
  min?: number;
  max?: number;
  step?: 1;
  /** Fase 55: lista fechada de opções (campo sim/não ou de escolha do Dossiê). */
  options?: Array<{ value: string; label: string }>;
  parts?: ApiFieldPart[];
};

/** Limite da gravação de número inteiro pela API (`write.server.ts`, `textValue`). */
const API_INT_MAX = 999;
const extrasOf = (col: { kind: string; options?: Array<{ value: string; label: string }>; min?: number; max?: number }) =>
  col.kind === "int"
    ? { min: col.min ?? 0, max: Math.min(col.max ?? API_INT_MAX, API_INT_MAX), step: 1 as const }
    : col.options
      ? { options: col.options }
      : {};

function build(): Map<string, ApiFieldDef> {
  const meta = new Map(PLAYBOOK_FIELDS.map((f) => [f.key, f]));
  const keys = new Set<string>([...Object.keys(PLAYBOOK_PARTS), ...Object.keys(COLUMN_FIELDS), ...ENTRY_FIELDS, ...LIST_FIELDS]);
  const out = new Map<string, ApiFieldDef>();
  for (const key of keys) {
    const m = meta.get(key);
    if (m?.secret || BLOCKED_KEY.test(key)) continue;
    const base = { key, label: m?.label ?? key, section: m?.section ?? null };
    const groups = PLAYBOOK_PARTS[key];
    if (groups) {
      const parts = groups.flatMap((g) => g.parts.map((d) => ({ id: d.id, label: `${g.title}: ${d.label}`, kind: d.kind, column: d.column })));
      if (parts.some((d) => BLOCKED_COLUMNS.has(d.column))) continue;
      out.set(key, { ...base, kind: "parts", parts });
      continue;
    }
    const col = COLUMN_FIELDS[key];
    if (col) {
      if (BLOCKED_COLUMNS.has(col.column)) continue;
      out.set(key, { ...base, kind: "text", column: col.column, valueType: col.kind === "bool" ? "bool" : col.kind === "int" ? "int" : "text", ...extrasOf(col) });
      continue;
    }
    if (LIST_FIELDS.has(key)) out.set(key, { ...base, kind: "list" });
    else if (ENTRY_FIELDS.has(key)) out.set(key, { ...base, kind: "text", valueType: "text" });
  }
  return out;
}

let cache: Map<string, ApiFieldDef> | null = null;
const defs = () => (cache ??= build());

export function apiEditableFields(): ApiFieldDef[] {
  return [...defs().values()].sort((a, b) => (a.section ?? 99) - (b.section ?? 99) || a.key.localeCompare(b.key));
}

export function apiFieldDef(key: string): ApiFieldDef | null {
  return defs().get(key) ?? null;
}

/** O campo existe no Dossiê, mas é de acesso/segredo: a API responde com a regra, não como "campo desconhecido". */
export function isProtectedField(key: string): boolean {
  if (defs().has(key)) return false;
  return key in COLUMN_FIELDS || ENTRY_FIELDS.has(key) || key in PLAYBOOK_PARTS || PLAYBOOK_FIELDS.some((f) => f.key === key && f.secret);
}

/** Colunas do imóvel que a API lê para mostrar os campos (nunca uma coluna de acesso). */
export function apiFieldColumns(): string[] {
  const cols = new Set<string>();
  for (const d of defs().values()) {
    if (d.column) cols.add(d.column);
    for (const p of d.parts ?? []) cols.add(p.column);
  }
  return [...cols].sort();
}

/**
 * DADOS DE ACESSO (decisão do titular, 17/12/2026: "sim, tudo, desde que seja cabível a escrita pelo ConciergeIA").
 * São exatamente os campos do Dossiê que ficaram FORA da lista comum acima por serem de acesso ou segredo e que o
 * Dossiê edita (coluna do imóvel ou linha própria). Saem só por `/properties/{id}/access`, com as permissões
 * `access:read` / `access:write`, nunca junto dos campos comuns. Derivado do catálogo: campo novo entra sozinho.
 */
function buildAccess(): Map<string, ApiFieldDef> {
  const meta = new Map(PLAYBOOK_FIELDS.map((f) => [f.key, f]));
  const out = new Map<string, ApiFieldDef>();
  for (const key of [...Object.keys(COLUMN_FIELDS), ...ENTRY_FIELDS]) {
    if (defs().has(key) || PLAYBOOK_PARTS[key]) continue;
    const m = meta.get(key);
    const col = COLUMN_FIELDS[key];
    out.set(key, {
      key,
      label: m?.label ?? key,
      section: m?.section ?? null,
      kind: "text",
      ...(col ? { column: col.column } : {}),
      valueType: col?.kind === "bool" ? "bool" : col?.kind === "int" ? "int" : "text",
      ...(col ? extrasOf(col) : {}),
    });
  }
  return out;
}

let accessCache: Map<string, ApiFieldDef> | null = null;
const accessDefs = () => (accessCache ??= buildAccess());

export function apiAccessFields(): ApiFieldDef[] {
  return [...accessDefs().values()].sort((a, b) => (a.section ?? 99) - (b.section ?? 99) || a.key.localeCompare(b.key));
}

export function apiAccessFieldDef(key: string): ApiFieldDef | null {
  return accessDefs().get(key) ?? null;
}
