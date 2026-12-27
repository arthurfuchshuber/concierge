/** Banco em memória e provedor falso dos testes do aprendizado da equipe (compartilhados). */
import type { LlmProvider, ProviderOutcome, ProviderRequest } from "@/lib/guest-ai/llm/providers/types";

type Row = Record<string, unknown>;

/** Banco em memória com o mínimo do PostgREST usado pelo módulo (+ RPCs de papel e de proposta). */
export function fakeAdmin(seed: { owner: string; ai_train?: string[]; admins?: string[] }) {
  const t: Record<string, Row[]> = {
    property_chat_conversations: [{ id: "c1", property_id: "p1" }],
    properties: [
      { id: "p1", owner_id: seed.owner, city: "Foz do Iguaçu", archived_at: null },
      { id: "p2", owner_id: seed.owner, city: "Foz do Iguacu", archived_at: null },
      { id: "p3", owner_id: seed.owner, city: "Curitiba", archived_at: null },
      { id: "p9", owner_id: "outro", city: "Foz do Iguaçu", archived_at: null },
    ],
    property_chat_messages: [
      { id: "g1", conversation_id: "c1", role: "user", sender_type: "guest", sender_user_id: null, content: "Onde fica o ferro de passar?", is_internal_note: false, created_at: "2026-11-10T10:00:00Z" },
      { id: "h1", conversation_id: "c1", role: "assistant", sender_type: "human", sender_user_id: "staff", content: "O ferro de passar fica na prateleira de cima do armário do corredor.", is_internal_note: false, created_at: "2026-11-10T10:01:00Z" },
    ],
    guest_ai_learning_entries: [],
    guest_ai_learning_events: [],
    audit_logs: [],
    ai_system_events: [],
    property_playbook_entries: [],
  };
  let seq = 0;
  const query = (table: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    let patch: Row | null = null;
    let order: { col: string; asc: boolean } | null = null;
    let lim = Infinity;
    let wantSelect = false;
    const run = () => {
      let rows = t[table]!.filter((r) => filters.every((f) => f(r)));
      if (patch) {
        for (const r of rows) Object.assign(r, patch);
        return wantSelect ? rows.map((r) => ({ id: r["id"] })) : null;
      }
      if (order) rows = [...rows].sort((a, b) => String(a[order!.col]).localeCompare(String(b[order!.col])) * (order!.asc ? 1 : -1));
      return rows.slice(0, lim);
    };
    const b: Record<string, unknown> = {
      select: () => ((wantSelect = true), b),
      eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), b),
      is: (c: string, v: unknown) => (filters.push((r) => (r[c] ?? null) === v), b),
      in: (c: string, v: unknown[]) => (filters.push((r) => v.includes(r[c])), b),
      like: (c: string, pattern: string) => (filters.push((r) => String(r[c] ?? "").startsWith(pattern.replace(/%$/, ""))), b),
      upsert: async (row: Row) => {
        const ex = t[table]!.find((r) => r["property_id"] === row["property_id"] && r["field_key"] === row["field_key"]);
        if (ex) Object.assign(ex, row);
        else t[table]!.push({ id: `pe${++seq}`, ...row });
        return { error: null };
      },
      contains: (c: string, v: unknown[]) => (filters.push((r) => v.every((x) => (r[c] as unknown[] | undefined)?.includes(x))), b),
      order: (c: string, o: { ascending: boolean }) => ((order = { col: c, asc: o.ascending }), b),
      limit: (n: number) => ((lim = n), b),
      update: (p: Row) => ((patch = p), b),
      insert: async (row: Row) => (t[table]!.push(row), { error: null }),
      maybeSingle: async () => ({ data: run()?.[0] ?? null }),
      then: (res: (v: unknown) => unknown) => res({ data: run(), error: null }),
    };
    return b;
  };
  const admin = {
    t,
    from: (table: string) => query(table),
    rpc: async (fn: string, a: Record<string, unknown>) => {
      if (fn === "has_role") return { data: (seed.admins ?? []).includes(String(a["_user_id"])) };
      if (fn === "has_member_permission") return { data: (seed.ai_train ?? []).includes(String(a["_user_id"])) };
      if (fn === "guest_ai_learning_propose") {
        const prop = t.properties!.find((p) => p["id"] === a["p_property_id"]);
        const dup = t.guest_ai_learning_entries!.some((e) => e["property_id"] === a["p_property_id"] && String(e["statement"]).toLowerCase() === String(a["p_statement"]).toLowerCase() && ["pending", "approved"].includes(String(e["status"])));
        if (dup) return { data: null, error: null };
        const id = `e${++seq}`;
        t.guest_ai_learning_entries!.push({ id, owner_id: prop?.["owner_id"], property_id: a["p_property_id"], category: a["p_category"], statement: a["p_statement"], source: a["p_source"], evidence_refs: a["p_evidence_refs"], status: "pending", decided_by: null, decided_at: null });
        return { data: id, error: null };
      }
      return { data: null, error: { message: "unknown" } };
    },
  };
  return admin;
}

export function provider(body: unknown): LlmProvider & { calls: number; seen: ProviderRequest[] } {
  const p = {
    id: "f",
    calls: 0,
    seen: [] as ProviderRequest[],
    async complete(req: ProviderRequest): Promise<ProviderOutcome> {
      p.calls += 1;
      p.seen.push(req);
      return { kind: "ok", text: JSON.stringify(body), finishReason: "stop", usage: { inputTokens: 300, outputTokens: 60, totalTokens: 360 }, requestId: "r" };
    },
  };
  return p;
}

