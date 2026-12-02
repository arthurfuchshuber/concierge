/**
 * CATÁLOGO DINÂMICO DO DOSSIÊ (02/12/2026, diretiva do titular; GOVERNANCE.md Pilar 8) — PURO.
 *
 * O extrator das mensagens da equipe não conhece campos fixos: o que ele pode gravar é derivado, a cada mensagem, do
 * MESMO catálogo que a equipe edita na tela do Dossiê (`playbook-catalog.ts` + `COLUMN_FIELDS`/`ENTRY_FIELDS`/
 * `PLAYBOOK_PARTS` de `playbook-build.ts`/`playbook-parts.ts`) e das linhas personalizadas do imóvel
 * (`property_playbook_entries`, `custom:*`). Campo novo no Playbook ⇒ entra sozinho no catálogo do extrator.
 *
 * Regra de fronteira: a IA grava exatamente o que um humano pode editar no Dossiê. Fica fora o que vem do anúncio
 * (o anúncio é soberano e só leitura), as listas inteiras (checklist, contatos: trocar a lista apagaria itens) e o
 * modo de acesso (escolha de sistema, não dado informado na conversa).
 *
 * Dado cadastral legítimo sem campo (código do alarme, senha do portão dos fundos, ramal da portaria) vira LINHA
 * ESTRUTURADA nova (`novos_campos`): chave semântica `custom:<chave>` (segredo: `custom:cred:<chave>`, entregue só
 * pela D9), rótulo, valor, audiência e seção. A mesma chave numa mensagem futura atualiza a mesma linha.
 *
 * Validação só de integridade: valor não vazio e de tamanho plausível; tipos do banco (hora HH:MM, inteiro, sim/não,
 * centavos, minutos) convertidos como a própria tela converte. Nada presume como uma senha ou código é escrito.
 */
import { PLAYBOOK_FIELDS, PLAYBOOK_SECTIONS, type Audience } from "@/lib/playbook-catalog";
import { COLUMN_FIELDS, ENTRY_FIELDS, type PlaybookEntry } from "@/lib/playbook-build";
import { PLAYBOOK_PARTS } from "@/lib/playbook-parts";
import { CREDENTIAL_ENTRY_PREFIX } from "@/lib/guest-ai/data/projections";

export type SlotKind = "text" | "textarea" | "int" | "bool" | "time" | "money" | "duration";

export type SlotTarget = { table: "properties"; column: string } | { table: "entries"; fieldKey: string };

export interface DossierSlot {
  /** Identificador citado pelo modelo: `f:<campo>`, `f:<campo>#<parte>` ou a chave da linha personalizada. */
  id: string;
  label: string;
  section: number;
  audience: Audience;
  /** Segredo: valor nunca vai a log, evento nem nota (Pilar 1.6) e só chega ao hóspede pela D9. */
  secret: boolean;
  kind: SlotKind;
  target: SlotTarget;
}

const SECTION_TITLE = new Map(PLAYBOOK_SECTIONS.map((s) => [Number(s.num), s.title]));

export const isSecretEntryKey = (fieldKey: string) => fieldKey.startsWith(CREDENTIAL_ENTRY_PREFIX);

/** Monta o catálogo gravável: campos editáveis do Playbook + linhas personalizadas do imóvel. */
export function buildDossierCatalog(entries: readonly PlaybookEntry[] = []): DossierSlot[] {
  const out: DossierSlot[] = [];
  for (const f of PLAYBOOK_FIELDS) {
    const parts = PLAYBOOK_PARTS[f.key];
    if (parts) {
      for (const g of parts)
        for (const p of g.parts) {
          const label = g.title === f.label ? `${f.label} — ${p.label}` : `${g.title} — ${p.label}`;
          out.push({ id: `f:${f.key}#${p.id}`, label, section: f.section, audience: f.au, secret: f.secret, kind: p.kind, target: { table: "properties", column: p.column } });
        }
      continue;
    }
    const col = COLUMN_FIELDS[f.key];
    if (col) {
      if (col.kind === "access" || col.kind === "parts") continue;
      out.push({ id: `f:${f.key}`, label: f.label, section: f.section, audience: f.au, secret: f.secret, kind: col.kind, target: { table: "properties", column: col.column } });
      continue;
    }
    if (ENTRY_FIELDS.has(f.key))
      out.push({ id: `f:${f.key}`, label: f.label, section: f.section, audience: f.au, secret: f.secret, kind: "textarea", target: { table: "entries", fieldKey: `f:${f.key}` } });
  }
  for (const e of entries) {
    if (!e.field_key.startsWith("custom:")) continue;
    const secret = isSecretEntryKey(e.field_key);
    out.push({
      id: e.field_key,
      label: (e.custom_label ?? "").trim() || "Campo personalizado",
      section: e.section_num && e.section_num >= 1 && e.section_num <= 6 ? e.section_num : 5,
      audience: secret ? "G" : (e.custom_audience ?? "I"),
      secret,
      kind: "textarea",
      target: { table: "entries", fieldKey: e.field_key },
    });
  }
  return out;
}

const KIND_HINT: Record<SlotKind, string> = {
  text: "texto",
  textarea: "texto longo",
  int: "número inteiro",
  bool: "true/false",
  time: "hora HH:MM",
  money: "valor em centavos (inteiro)",
  duration: "minutos (múltiplo de 30)",
};

/** Catálogo como o modelo o lê: uma linha por campo, agrupado por seção. */
export function renderCatalogForPrompt(slots: readonly DossierSlot[]): string {
  const bySection = new Map<number, DossierSlot[]>();
  for (const s of slots) bySection.set(s.section, [...(bySection.get(s.section) ?? []), s]);
  return [...bySection.keys()]
    .sort((a, b) => a - b)
    .map((n) => {
      const lines = bySection.get(n)!.map((s) => `- ${s.id} | ${s.label} | ${s.audience}${s.secret ? " segredo" : ""} | ${KIND_HINT[s.kind]}`);
      return `[${n}. ${SECTION_TITLE.get(n) ?? "Outros"}]\n${lines.join("\n")}`;
    })
    .join("\n");
}

const TEXT_MAX: Record<"text" | "textarea", number> = { text: 2_000, textarea: 20_000 };

/** Converte o valor do modelo para o tipo do campo. Só integridade: vazio ou impossível ⇒ null. */
export function coerceSlotValue(slot: Pick<DossierSlot, "kind">, raw: unknown): string | number | boolean | null {
  if (raw == null) return null;
  const v = String(raw).trim();
  if (!v) return null;
  switch (slot.kind) {
    case "text":
    case "textarea":
      return v.length <= TEXT_MAX[slot.kind] ? v : null;
    case "bool":
      return /^(true|sim|yes)$/i.test(v) ? true : /^(false|nao|não|no)$/i.test(v) ? false : null;
    case "int": {
      const n = Number(v);
      return Number.isInteger(n) && n >= 0 && n <= 999 ? n : null;
    }
    case "money": {
      const n = Number(v);
      return Number.isInteger(n) && n >= 0 && n <= 10_000_000 ? n : null;
    }
    case "duration": {
      const n = Number(v);
      return Number.isInteger(n) && n >= 30 && n <= 480 && n % 30 === 0 ? n : null;
    }
    case "time": {
      const m = v.match(/^(\d{1,2})\s*(?:h|:)?\s*(\d{2})?\s*h?$/i);
      if (!m) return null;
      const h = Number(m[1]);
      const min = m[2] ? Number(m[2]) : 0;
      return h <= 23 && min <= 59 ? `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}` : null;
    }
  }
}

const fold = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Chave semântica estável de uma linha nova: o mesmo rótulo volta para a mesma linha. */
export function customKeyFor(label: string, secret: boolean): string {
  const slug = fold(label).replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "campo";
  return `${secret ? CREDENTIAL_ENTRY_PREFIX : "custom:"}${slug}`;
}

/** Mesmo rótulo (sem acento, caixa e pontuação)? Evita linha duplicada ao lado de uma que a equipe já criou. */
export const sameLabel = (a: string, b: string) => fold(a).replace(/[^a-z0-9]+/g, " ").trim() === fold(b).replace(/[^a-z0-9]+/g, " ").trim();

/** Valor como aparece na auditoria: segredo nunca aparece (Pilar 1.6). */
export const auditValue = (secret: boolean, value: unknown): string | null =>
  value == null || value === "" ? null : secret ? "[protegido]" : String(value);
