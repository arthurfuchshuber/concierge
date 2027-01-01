import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as P from "@/lib/guest-ai/data/projections";
import { PENDING_MIGRATION_COLUMNS, REAL_COLUMNS } from "./helpers/real-columns";

const ROOT = path.resolve(__dirname, "..");

function sources(dir = ROOT): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (name === "__tests__") return [];
    if (statSync(full).isDirectory()) return sources(full);
    return full.endsWith(".ts") ? [full] : [];
  });
}
const rel = (f: string) => path.relative(ROOT, f).split(path.sep).join("/");
const read = (f: string) => readFileSync(f, "utf8");
/** Remove comentários para não confundir a varredura com a documentação. */
const code = (f: string) => read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

describe("F0 · fronteira de dados (varredura estática do módulo guest-ai/)", () => {
  const files = sources();

  it("há arquivos a varrer", () => expect(files.length).toBeGreaterThan(10));

  it("D13/R6 · o módulo guest-ai é somente leitura: nenhuma escrita, RPC ou função interna de autorização", () => {
    const write = /\.(insert|update|upsert|delete|rpc)\s*\(/;
    const internal = /internal_set_checkin_credentials_release|internal_set_late_checkout|conciergeia\.internal_actor/;
    // IA (diretriz de 05/11/2026): a ÚNICA escrita é o RPC de GERAÇÃO de sugestões, só em
    // client.server.ts e só pela lista FECHADA TURN_RPC_FUNCTIONS (EXECUTE só service_role). Nenhum
    // insert/update/upsert/delete. As ações do atendente correm com o cliente da sessão, fora do módulo.
    expect(files.filter((f) => write.test(code(f))).map(rel)).toEqual(["data/client.server.ts"]);
    const client = code(path.join(ROOT, "data/client.server.ts"));
    expect(client).not.toMatch(/\.(insert|update|upsert|delete)\s*\(/);
    expect(client.match(/\.rpc\s*\(/g)).toHaveLength(1);
    expect(client).toMatch(/if \(!\(TURN_RPC_FUNCTIONS as readonly string\[\]\)\.includes\(fn\)\) return/);
    // 16/11/2026: + guest_ai_record_trace (rastro da geração: só números e códigos fechados, EXECUTE só service_role)
    // 26/12/2026: + guest_ai_reserve_handoff (reserva de custo da passagem entre modelos, EXECUTE só service_role)
    expect(client).toMatch(/TURN_RPC_FUNCTIONS = \["guest_ai_claim_turn", "guest_ai_turn_state", "guest_ai_store_turn", "guest_ai_purge_turns", "guest_ai_record_trace", "guest_ai_reserve_handoff"\] as const/);
    // nenhuma porta de lease ou Shadow existe nesta entrega
    expect(files.filter((f) => /LEASE_RPC_FUNCTIONS|SHADOW_RPC_FUNCTIONS|LeaseRpc|ShadowRpc/.test(code(f))).map(rel)).toEqual([]);
    // porta da IA: só o adaptador e o serviço de geração
    expect(files.filter((f) => /getGuestAiTurnRpc|turnRpcFrom|GuestAiTurnRpc/.test(code(f))).map(rel).sort()).toEqual(["data/client.server.ts", "turn/generate.server.ts", "turn/store.server.ts"]);
    expect(files.filter((f) => internal.test(code(f))).map(rel)).toEqual([]);
  });

  it("Visão · storage só pela porta restrita, e só a leitura de fotos a usa (caminho do anexo fica em data/)", () => {
    expect(files.filter((f) => /getGuestAiAttachmentStorage|attachmentStorageFrom/.test(code(f))).map(rel).sort()).toEqual([
      "data/client.server.ts",
      "data/guest-images.server.ts",
    ]);
    expect(files.filter((f) => /\.storage\.from\(/.test(code(f))).map(rel)).toEqual(["data/client.server.ts"]);
    expect(files.filter((f) => /GUEST_IMAGE_MESSAGE_COLUMNS|attachment_path/.test(code(f))).map(rel).sort()).toEqual([
      "data/guest-images.server.ts",
      "data/projections.ts",
    ]);
  });

  it("só data/client.server.ts importa o cliente administrativo", () => {
    const offenders = files.filter((f) => /supabaseAdmin|integrations\/supabase\/client\.server/.test(code(f)));
    expect(offenders.map(rel)).toEqual(["data/client.server.ts"]);
  });

  it("nenhum select('*') nem select() vazio em guest-ai/", () => {
    const offenders = files.filter((f) => /\.select\(\s*(["'`]\s*\*|\))/.test(code(f)));
    expect(offenders.map(rel)).toEqual([]);
  });

  it("nomes de colunas de segredo só aparecem em projections.ts e credentials.server.ts", () => {
    const re = new RegExp(`["'\`](${P.SENSITIVE_PROPERTY_COLUMNS.join("|")})["'\`]`);
    const offenders = files.filter((f) => re.test(code(f))).map(rel).sort();
    expect(offenders).toEqual(["data/credentials.server.ts", "data/projections.ts"]);
  });

  it("a lista de credenciais só é usada por credentials.server.ts", () => {
    const offenders = files.filter((f) => /PROPERTY_CREDENTIAL_COLUMNS/.test(code(f))).map(rel).sort();
    expect(offenders).toEqual(["data/credentials.server.ts", "data/projections.ts"]);
  });

  it("F0/F1 (data, context, policy, slot, trust, types) não têm LLM, embeddings, rede nem gateway", () => {
    const re = /lib\/llm|guest-ai\/llm|ai\.gateway|openai|anthropic|generativelanguage|embedTexts|embedOne|runAgent|chatText|chatJson|\bfetch\(/i;
    // B3.3: shadow-exec usa o Gateway (gerador emitido). IA (05/11): gerador ligado ao Gateway + registro de modelos.
    // Tool calling (07/11/2026): ferramentas de consulta (Google Places / rotas) em tools/.
    const f2b = /^(llm|orchestrator|validation|shadow|shadow-exec|turn|tools)\//;
    expect(files.filter((f) => !f2b.test(rel(f)) && re.test(code(f))).map(rel)).toEqual([]);
  });

  it("F2-B · B1: só o gerador da IA chama o Gateway; demais módulos novos usam apenas tipos/registro de llm/", () => {
    const runtime = files.filter((f) => /guest-ai\/llm\/gateway\.server|generateGuestLlm/.test(code(f)) && !rel(f).startsWith("llm/"));
    // IA (05/11/2026): o gerador da IA é o ÚNICO chamador do Gateway (uma chamada por sugestão, custo por turno limitado).
    // Bastidores (08/11/2026): o extrator dos sinais operacionais é o 2º chamador (Reserva, contexto mínimo, custo ≤ US$ 0,01).
    expect(runtime.map(rel).sort()).toEqual(["turn/generator.server.ts", "turn/ops-extractor.server.ts", "turn/presence-reader.server.ts", "turn/silence-reread.server.ts", "turn/surroundings-reader.server.ts"]);
    // M7.5.13 (19/12/2026): 3º chamador, o leitor de evidência de presença (modo sombra, Reserva, contexto mínimo).
    // fora de llm/, nada de rede direta nem de outro provedor — exceto os transportes das ferramentas
    // (Google Maps; clima/voos desde a Etapa 3, 08/11/2026)
    expect(files.filter((f) => !rel(f).startsWith("llm/") && /\bfetch\(|ai\.gateway|openai\.com|anthropic\.com/.test(code(f))).map(rel).sort()).toEqual([
      "tools/external-http.server.ts",
      "tools/google-maps.server.ts",
    ]);
  });

  it("F2-B · B1: orchestrator/validation/shadow não acessam banco, credenciais, canais de envio nem tabelas legadas", () => {
    const LEGACY = /\b(ai_agent_evaluations|ai_agent_learning_metrics|ai_agent_logs|ai_agent_metrics|ai_channel_connections|ai_conversation_channels|ai_conversation_summaries|ai_conversations|ai_messages|ai_global_intelligence|ai_guest_memory|ai_host_corrections|ai_human_escalations|ai_kb_chunks|ai_knowledge_gaps|ai_learning_candidates|ai_learning_impact_logs|ai_memories|ai_operational_memory|ai_precedents|ai_proactive_actions|ai_prompt_change_candidates|ai_property_playbooks|ai_tenant_knowledge|ai_usage_events|chat_message_feedback|host_behavior|host_faqs|host_knowledge)\b/;
    const scoped = files.filter((f) => /^(orchestrator|validation|shadow)\//.test(rel(f)));
    // nesta entrega: orchestrator/ (capabilities, case-ownership, contracts, decision) + validation/ (3)
    expect(scoped.length).toBeGreaterThanOrEqual(7);
    for (const f of scoped) {
      const c = code(f);
      expect(c, rel(f)).not.toMatch(/supabase|getGuestAiDb|client\.server|\.from\(\s*["'`]/);
      expect(c, rel(f)).not.toMatch(/fetchSensitiveCredentials|credentials\.server|issueCredentialGrant|PROPERTY_CREDENTIAL_COLUMNS|SENSITIVE_PROPERTY_COLUMNS/);
      expect(c, rel(f)).not.toMatch(/deliverToAirbnbThread|sinch|property_chat_messages|sendHandoffPush|sendGuestReplyPush|handoff\.server/i);
      expect(c, rel(f)).not.toMatch(LEGACY);
      expect(c, rel(f)).not.toMatch(/\btools\s*:|tool_choice|function_call/);
    }
    // a única porta para o banco no caminho do turno é o Context Engine F1 (via loader de contexto)
    const ctxLoader = code(path.join(ROOT, "context/conversation-context.server.ts"));
    expect(ctxLoader).toMatch(/credentials: "skip"/);
    expect(ctxLoader).not.toMatch(LEGACY);
  });

  // 10/11/2026: o titular ligou a condução autônoma — o slot deixa de ser `return null` fixo, mas segue
  // DESLIGADO por padrão (só `GUEST_AI_AUTONOMOUS=on`) e sem acesso direto ao gateway nem ao banco.
  it("slot: desligado por padrão (sem GUEST_AI_AUTONOMOUS=on devolve null)", async () => {
    const { requestGuestAiReply } = await import("@/lib/guest-ai/slot.server");
    for (const env of [{}, { GUEST_AI_AUTONOMOUS: "ON" }, { GUEST_AI_AUTONOMOUS: "true" }, { GUEST_AI_AUTONOMOUS: " on" }])
      await expect(requestGuestAiReply({ surface: "guide_chat" as never, conversationId: "c", messageId: "m" }, { env })).resolves.toBeNull();
  });

  it("F2-A · gateway isolado: rede só no transporte do Lovable; sem src/lib/llm; sem banco, contexto ou credenciais", () => {
    const llm = files.filter((f) => rel(f).startsWith("llm/"));
    expect(llm.map(rel).sort()).toEqual([
      "llm/contracts.ts",
      "llm/errors.ts",
      "llm/gateway.server.ts",
      "llm/models.ts",
      "llm/providers/lovable-gateway.server.ts",
      "llm/providers/types.ts",
      "llm/telemetry.ts",
    ]);
    // M7.2 · 7.2.10-A1: o transporte subiu para a fundação comum (`@/lib/ai-core`); em guest-ai/llm ficou só a
    // reexportação, e nenhuma rede. A fronteira do transporte é conferida no teste da fundação (ai-core).
    expect(llm.filter((f) => /\bfetch\(|ai\.gateway/.test(code(f))).map(rel)).toEqual([]);
    for (const f of llm) {
      const c = code(f);
      expect(c, rel(f)).not.toMatch(/@\/lib\/llm|lib\/llm\/|guest-ai\/(data|context|policy)|credentials|CredentialGrant|supabase|slot\.server|\.\.\/(data|context|policy)\//);
      // Tool calling (07/11/2026): o gateway só TRANSPORTA ferramentas (declaração, chamadas, resultados);
      // não executa nem registra nenhuma — isso fica em tools/. Continua sem enviar a canais.
      expect(c, rel(f)).not.toMatch(/sinch|whatsapp|channex|airbnb/i);
      expect(c, rel(f)).not.toMatch(/guest-ai\/tools|executeToolCalls|GUEST_TOOLS/);
    }
  });

  it("Tool calling · tools/ só consulta: sem banco, credenciais, canais nem escrita; rede só no transporte do Maps", () => {
    const tools = files.filter((f) => rel(f).startsWith("tools/"));
    expect(tools.map(rel).sort()).toEqual([
      "tools/contracts.ts",
      "tools/executor.ts",
      "tools/external-http.server.ts",
      "tools/flights.ts",
      "tools/google-maps.server.ts",
      "tools/google-places.ts",
      "tools/google-routes.ts",
      // busca com o Google (31/12): puro; a rede segue no transporte externo
      "tools/google-search.ts",
      // transporte público (31/12): puro; a rede segue no transporte do Maps
      "tools/google-transit.ts",
      "tools/listing-read.ts",
      "tools/portfolio-search.ts",
      "tools/portfolio-unit.ts",
      "tools/registry.ts",
      "tools/same-guest.ts",
      "tools/surroundings.ts",
      "tools/weather.ts",
      "tools/web-search.ts",
    ]);
    for (const f of tools) {
      const c = code(f);
      expect(c, rel(f)).not.toMatch(/supabase|getGuestAiDb|client\.server|\.from\(\s*["'`]|guest-ai\/(data|context|policy)\//);
      expect(c, rel(f)).not.toMatch(/fetchSensitiveCredentials|credentials|CredentialGrant|PROPERTY_CREDENTIAL_COLUMNS|wifi|lock_code|gate_code|pin_code/i);
      expect(c, rel(f)).not.toMatch(/sinch|channex|sendHandoffPush|sendGuestReplyPush|property_chat_messages/i);
      expect(c, rel(f)).not.toMatch(/\.(insert|update|upsert|delete|rpc)\(/);
      expect(c, rel(f)).not.toMatch(/generateGuestLlm|gateway\.server/);
    }
    expect(tools.filter((f) => /\bfetch\(/.test(code(f))).map(rel).sort()).toEqual([
      "tools/external-http.server.ts",
      "tools/google-maps.server.ts",
    ]);
  });

  it("F2-A · o slot não importa o gateway e, desligado, devolve fallback humano (null)", async () => {
    const slot = code(path.join(ROOT, "slot.server.ts"));
    expect(slot).not.toMatch(/llm|generateGuestLlm|buildGuestContext/);
    const { requestGuestAiReply } = await import("@/lib/guest-ai/slot.server");
    // IA autônoma DESLIGADA explícita: o teste não pode herdar `GUEST_AI_AUTONOMOUS=on` do ambiente real
    await expect(requestGuestAiReply({ surface: "guide_chat" as never, conversationId: "c", messageId: "m" }, { env: {} })).resolves.toBeNull();
  });

  it("o slot não importa nem expõe cliente de banco", () => {
    const slot = code(path.join(ROOT, "slot.server.ts"));
    expect(slot).not.toMatch(/supabase/i);
  });

  it("a política (policy/) não importa a camada de dados nem acessa banco/relógio", () => {
    for (const f of files.filter((x) => rel(x).startsWith("policy/"))) {
      const c = code(f);
      // `.from("tabela")` = consulta ao banco (Array.from não conta).
      expect(c, rel(f)).not.toMatch(/guest-ai\/data|client\.server|\.from\(\s*["'`]/);
      expect(c, rel(f)).not.toMatch(/Date\.now\(|new Date\(\)/);
    }
  });
});

describe("F0 · projeções explícitas", () => {
  const sensitive = new Set<string>(P.SENSITIVE_PROPERTY_COLUMNS);
  const nonCredential: Record<string, readonly string[]> = {
    PROPERTY_SCOPE_COLUMNS: P.PROPERTY_SCOPE_COLUMNS,
    PROPERTY_PUBLIC_COLUMNS: P.PROPERTY_PUBLIC_COLUMNS,
    PROPERTY_OPERATIONAL_COLUMNS: P.PROPERTY_OPERATIONAL_COLUMNS,
    PROPERTY_DOSSIER_COLUMNS: P.PROPERTY_DOSSIER_COLUMNS,
  };
  for (const [name, list] of Object.entries(nonCredential)) {
    it(`${name} não contém nenhuma coluna sensível`, () => {
      expect(list.filter((c) => sensitive.has(c))).toEqual([]);
    });
  }
  it("as senhas existem somente em PROPERTY_CREDENTIAL_COLUMNS", () => {
    for (const c of ["lock_code", "gate_code", "wifi_password", "pin_code"]) {
      expect(P.PROPERTY_CREDENTIAL_COLUMNS).toContain(c);
    }
  });
  it("nenhuma projeção usa '*' e `cols()` recusa '*' e lista vazia", () => {
    for (const [k, v] of Object.entries(P)) {
      if (Array.isArray(v)) expect(v, k).not.toContain("*");
    }
    expect(() => P.cols(["*"])).toThrow();
    expect(() => P.cols([])).toThrow();
    expect(P.cols(["id", "name"])).toBe("id, name");
  });
  it("todas as colunas projetadas existem no banco real (snapshot de 02/11/2026)", () => {
    const map: Array<[string, readonly string[]]> = [
      ["properties", [...P.PROPERTY_SCOPE_COLUMNS, ...P.PROPERTY_PUBLIC_COLUMNS, ...P.PROPERTY_OPERATIONAL_COLUMNS, ...P.PROPERTY_DOSSIER_COLUMNS, ...P.PROPERTY_CREDENTIAL_COLUMNS]],
      ["property_chat_conversations", P.CONVERSATION_COLUMNS],
      ["property_chat_messages", P.MESSAGE_COLUMNS],
      ["property_chat_messages", P.GUEST_IMAGE_MESSAGE_COLUMNS],
      ["property_reservations", P.RESERVATION_COLUMNS],
      ["guest_arrival_status", P.ARRIVAL_STATUS_COLUMNS],
      ["guide_access_logs", P.ACCESS_LOG_COLUMNS],
      ["property_listing_raw_data", P.LISTING_COLUMNS],
      ["property_faqs", P.FAQ_COLUMNS],
      ["property_checkout_items", P.CHECKOUT_ITEM_COLUMNS],
      ["property_emergency_contacts", P.EMERGENCY_COLUMNS],
      ["property_manual_items", P.MANUAL_DOSSIER_COLUMNS],
      ["property_playbook_entries", P.ENTRY_COLUMNS],
      ["guest_ai_learning_entries", P.LIVING_DOCUMENT_COLUMNS],
    ];
    for (const [table, list] of map) {
      const real = new Set([...(REAL_COLUMNS[table] ?? []), ...(PENDING_MIGRATION_COLUMNS[table] ?? [])]);
      expect(list.filter((c) => !real.has(c)), table).toEqual([]);
    }
  });
  it("nenhuma coluna pendente de migration: as do R6 já estão no snapshot de produção", () => {
    expect(PENDING_MIGRATION_COLUMNS).toEqual({});
    for (const c of ["late_checkout_time", "late_checkout_approved_at", "late_checkout_by"]) expect(REAL_COLUMNS["guest_arrival_status"]).toContain(c);
  });
  it("a projeção de reservas não traz contatos (PII) nem valores financeiros", () => {
    expect(P.RESERVATION_COLUMNS).not.toContain("guest_contacts");
    expect(P.RESERVATION_COLUMNS).not.toContain("amount");
  });
});
