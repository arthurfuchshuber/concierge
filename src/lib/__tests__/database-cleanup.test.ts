import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * FASE 1.1 (05/12/2026) — expurgo das 24 tabelas da IA antiga e índices nas FKs vivas. Confere no texto da
 * migration que só as 24 saem, que as tabelas de auditoria/custo/IA atual nunca aparecem no drop, que o
 * LiveSync não assina mais nenhuma delas e que os 23 índices de FK são criados de forma idempotente.
 */
const root = process.cwd();
const sql = readFileSync(join(root, "supabase/migrations/20261205160000_drop_legacy_ai_tables_and_index_fks.sql"), "utf8");
const code = sql.replace(/--.*$/gm, "");
const live = readFileSync(join(root, "src/components/LiveSync.tsx"), "utf8").replace(/\/\/.*$/gm, "");
const arrayOf = (name: string) => {
  const m = code.match(new RegExp(`${name}\\s+text\\[\\]\\s*:=\\s*ARRAY\\s*\\[([\\s\\S]*?)\\]`));
  return m ? [...m[1]!.matchAll(/'([a-z_0-9]+)'/g)].map((x) => x[1]!) : [];
};

const LEGADAS = [
  "ai_agent_evaluations", "ai_agent_learning_metrics", "ai_agent_metrics", "ai_channel_connections",
  "ai_conversation_channels", "ai_conversation_summaries", "ai_conversations", "ai_global_intelligence",
  "ai_host_corrections", "ai_learning_impact_logs", "ai_memories", "ai_messages", "ai_operational_memory",
  "ai_prompt_change_candidates", "ai_tenant_knowledge", "ai_property_playbooks", "ai_learning_candidates",
  "ai_guest_memory", "ai_knowledge_gaps", "ai_precedents", "ai_human_escalations", "ai_agent_logs",
  "ai_proactive_actions", "ai_kb_chunks",
];
const SAGRADAS = ["ai_system_events", "ai_cost_ledger", "ai_system_docs", "ai_alerts", "ai_price_versions", "ai_usage_events"];

describe("Fase 1.1 — expurgo da IA antiga", () => {
  it("dropa exatamente as 24 tabelas legadas, com IF EXISTS", () => {
    const dropar = arrayOf("dropar");
    expect([...dropar].sort()).toEqual([...LEGADAS].sort());
    expect(new Set(dropar).size).toBe(24);
    expect(code).toMatch(/DROP TABLE IF EXISTS public\.%I CASCADE/);
  });

  it("nunca toca nas tabelas de auditoria, custo e IA atual", () => {
    for (const t of SAGRADAS) expect(code, t).not.toMatch(new RegExp(`\\b${t}\\b`));
    expect(code).not.toMatch(/\b(guest_ai_|assistant_threads|assistant_turn)\w*/);
    // assistant_messages só aparece no índice de FK, nunca num DROP
    expect(code).not.toMatch(/DROP[^;]*assistant_/i);
    expect(code.match(/DROP TABLE IF EXISTS/gi)).toHaveLength(1);
    expect(code.match(/ALTER PUBLICATION supabase_realtime DROP TABLE/gi)).toHaveLength(1);
  });

  it("tira da publicação do tempo real só tabelas que vão sair", () => {
    const sair = arrayOf("sair_da_publicacao");
    expect(sair.length).toBe(15);
    for (const t of sair) expect(LEGADAS).toContain(t);
  });

  it("o LiveSync não assina mais nenhuma tabela legada", () => {
    for (const t of LEGADAS) expect(live, t).not.toContain(`"${t}"`);
  });

  it("remove só funções órfãs das tabelas legadas", () => {
    const fns = arrayOf("orfas");
    expect(code).toMatch(/p\.proname = ANY \(orfas\)/);
    expect(fns.sort()).toEqual(["bump_memory_usage", "match_ai_kb_chunks", "match_ai_memories", "match_ai_precedents", "search_ai_kb_chunks_text", "search_ai_memories_text"]);
    expect(code).not.toMatch(/match_ai_system_docs|search_ai_system_docs_text/);
  });

  it("cria os 23 índices de FK nas tabelas vivas, idempotentes", () => {
    const idx = [...code.matchAll(/CREATE INDEX IF NOT EXISTS (\w+) ON public\.(\w+)/g)];
    expect(idx).toHaveLength(23);
    expect(new Set(idx.map((m) => m[1])).size).toBe(23);
    for (const m of idx) expect(LEGADAS).not.toContain(m[2]);
    expect(code).not.toMatch(/CREATE INDEX (?!IF NOT EXISTS)/);
  });
});
