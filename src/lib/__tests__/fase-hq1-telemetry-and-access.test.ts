/**
 * FASE HQ-1 (12/12/2026) — World HQ executivo (`/admin/hq`).
 *
 * Trava: (1) portão de acesso só para admin do SaaS (cliente e servidor); (2) composição da telemetria viva a
 * partir de payloads simulados do tempo real, pelo núcleo puro E pelo hook com um canal falso; (3) nenhum segredo
 * ou credencial em texto puro; (4) isolamento do pacote (tudo do HQ sob demanda); (5) padrões de UI da fase.
 *
 * Roda nos DOIS executores: `npx vitest run` (jsdom do projeto) e `bun test` (sem DOM: o arquivo monta o jsdom
 * sozinho e importa a Testing Library depois disso; sem `vi.hoisted`/`vi.waitFor`, que o bun não tem).
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { createElement, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  HQ_WINDOW_MS,
  applyHqEvent,
  composeFromSnapshot,
  derive,
  emptyHqTelemetry,
  redactSecrets,
  type HqRealtimeEvent,
  type HqSnapshot,
} from "@/lib/hq/hq-telemetry";
import { HQ_DENIED_REDIRECT, guardHqAccess } from "@/lib/hq/hq-access";

if (typeof document === "undefined") {
  // jsdom não traz tipos no projeto: importado pelo nome em variável (só roda no `bun test`, sem DOM).
  const jsdomModule = "jsdom";
  const { JSDOM } = (await import(/* @vite-ignore */ jsdomModule)) as {
    JSDOM: new (html: string, opts: { url: string }) => { window: Window & typeof globalThis };
  };
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  const g = globalThis as Record<string, unknown>;
  for (const key of Object.getOwnPropertyNames(dom.window)) {
    if (!(key in g)) g[key] = (dom.window as unknown as Record<string, unknown>)[key];
  }
  g.window = dom.window;
  g.document = dom.window.document;
  g.IS_REACT_ACT_ENVIRONMENT = true;
}
const rtl = await import("@testing-library/react");
const { act, cleanup, render, renderHook, screen } = rtl;

async function waitFor(check: () => void, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  for (;;) {
    try {
      check();
      return;
    } catch (e) {
      if (Date.now() - start > timeoutMs) throw e;
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });
    }
  }
}

const ROOT = path.resolve(__dirname, "../../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

const NOW = Date.parse("2026-12-12T18:00:00.000Z"); // 15:00 em Brasília
const iso = (msAgo: number) => new Date(NOW - msAgo).toISOString();

const ev = (
  table: string,
  row: Record<string, unknown>,
  eventType: HqRealtimeEvent["eventType"] = "INSERT",
): HqRealtimeEvent => ({
  table,
  eventType,
  new: eventType === "DELETE" ? null : row,
  old: eventType === "DELETE" ? row : { id: row.id },
});

const SNAPSHOT: HqSnapshot = {
  generatedAt: iso(0),
  lastGuestMessage: {
    conversationId: "conv-1",
    channel: "airbnb",
    content: "Oi! A que horas posso entrar?",
    createdAt: iso(60_000),
    propertyTitle: "Studio 101",
    repliedAt: null,
  },
  openCleaningIds: ["c1", "c2", "c2"],
  completedTodayIds: ["c9"],
  released: [{ id: "k1", releasedAt: iso(5 * 60_000) }],
  nextScheduledRelease: { date: "2026-12-13", time: "15:00", propertyTitle: "Casa Charmosa" },
  pendingDecisions: [
    {
      id: "d1",
      topic: "Entrada antecipada",
      conversationId: "conv-a",
      createdAt: iso(20 * 60_000),
    },
    { id: "d2", topic: "Late check-out", conversationId: "conv-b", createdAt: iso(2 * 60_000) },
  ],
};

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────
describe("HQ-1 · portão de acesso (só admin do SaaS)", () => {
  it("rejeita quem não é admin e manda para /admin/dashboard", async () => {
    expect(HQ_DENIED_REDIRECT).toBe("/admin/dashboard");
    const err = await guardHqAccess(async () => ({ isAdmin: false })).catch((e: unknown) => e);
    expect(
      (err as { isRedirect?: boolean }).isRedirect ?? (err as { options?: unknown }).options,
    ).toBeTruthy();
    expect(JSON.stringify((err as { options?: unknown }).options ?? err)).toContain(
      "/admin/dashboard",
    );
  });

  it("falha ao conferir o papel também redireciona (fail-closed)", async () => {
    const err = await guardHqAccess(async () => {
      throw new Error("rede caiu");
    }).catch((e: unknown) => e);
    expect(JSON.stringify((err as { options?: unknown }).options ?? err)).toContain(
      "/admin/dashboard",
    );
    const err2 = await guardHqAccess(async () => ({}) as { isAdmin: boolean }).catch(
      (e: unknown) => e,
    );
    expect(JSON.stringify((err2 as { options?: unknown }).options ?? err2)).toContain(
      "/admin/dashboard",
    );
  });

  it("deixa o admin passar", async () => {
    await expect(guardHqAccess(async () => ({ isAdmin: true }))).resolves.toBeUndefined();
  });

  it("a rota usa o portão no beforeLoad com has_role(admin)", () => {
    const src = read("src/routes/_authenticated/admin.hq.tsx");
    expect(src).toMatch(/createFileRoute\("\/_authenticated\/admin\/hq"\)/);
    expect(src).toMatch(
      /beforeLoad: async \(\) => \{\s*const \{ guardHqAccess \} = await import\("@\/lib\/hq\/hq-access"\);\s*await guardHqAccess\(\(\) => checkIsAdmin\(\)\);/,
    );
    expect(read("src/lib/admin-subs.functions.ts")).toMatch(
      /checkIsAdmin[\s\S]{0,300}has_role[\s\S]{0,80}_role: "admin"/,
    );
    expect(read("src/routeTree.gen.ts")).toContain("'/_authenticated/admin/hq'");
  });

  it("o servidor confere has_role(admin) ANTES de abrir o cliente administrativo", () => {
    const src = read("src/lib/hq/hq-telemetry.functions.ts");
    const handler = src.slice(src.indexOf("export const getHqTelemetrySnapshot"));
    expect(handler).toMatch(/requireSupabaseAuth/);
    const guard = handler.indexOf("await assertSaasAdmin(context.supabase, context.userId)");
    const admin = handler.indexOf("client.server");
    expect(guard).toBeGreaterThan(-1);
    expect(admin).toBeGreaterThan(guard);
    expect(src).toMatch(/rpc\("has_role", \{ _user_id: userId, _role: "admin" \}\)/);
    expect(src).toMatch(/if \(!data\) throw new Error/);
    // somente leitura e sem migration
    expect(src).not.toMatch(/\.(insert|update|upsert|delete)\(/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────
describe("HQ-1 · composição da telemetria (núcleo puro)", () => {
  it("fotografia inicial vira o estado das 4 estações", () => {
    const s = composeFromSnapshot(SNAPSHOT, NOW);
    expect(s.concierge).toMatchObject({
      status: "processing",
      activeChannel: "airbnb",
      propertyTitle: "Studio 101",
    });
    expect(s.concierge.lastMessage).toBe("Oi! A que horas posso entrar?");
    expect(s.vaultD9).toEqual({
      status: "releasing",
      credentialsUnlockedToday: 1,
      nextScheduledRelease: { date: "2026-12-13", time: "15:00", propertyTitle: "Casa Charmosa" },
    });
    expect(s.dispatchOperations).toEqual({ cleaningsInProgress: 2, completedToday: 1 });
    expect(s.governance).toEqual({
      hasPendingDecision: true,
      pendingCount: 2,
      lastDecisionTopic: "Late check-out",
      lastDecisionConversationId: "conv-b",
    });
  });

  it("concierge: hóspede → processando; resposta da IA na mesma conversa → respondido; 15 min parado → em espera", () => {
    let s = emptyHqTelemetry();
    expect(s.concierge.status).toBe("idle");
    s = applyHqEvent(
      s,
      ev("property_chat_messages", {
        id: "m1",
        conversation_id: "conv-9",
        sender_type: "guest",
        channel: "whatsapp",
        content: "Cheguei!",
        created_at: iso(0),
        is_internal_note: false,
      }),
      NOW,
      (c) => (c === "conv-9" ? "Loft Centro" : null),
    );
    expect(s.concierge).toMatchObject({
      status: "processing",
      lastMessage: "Cheguei!",
      activeChannel: "whatsapp",
      propertyTitle: "Loft Centro",
    });

    // resposta em OUTRA conversa não conta
    const other = applyHqEvent(
      s,
      ev("property_chat_messages", {
        id: "m2",
        conversation_id: "conv-x",
        sender_type: "ai",
        created_at: iso(0),
      }),
      NOW,
    );
    expect(other.concierge.status).toBe("processing");
    // nota interna não conta
    const note = applyHqEvent(
      s,
      ev("property_chat_messages", {
        id: "m3",
        conversation_id: "conv-9",
        sender_type: "human",
        is_internal_note: true,
        created_at: iso(0),
      }),
      NOW,
    );
    expect(note.concierge.status).toBe("processing");

    s = applyHqEvent(
      s,
      ev("property_chat_messages", {
        id: "m4",
        conversation_id: "conv-9",
        sender_type: "ai",
        channel: "whatsapp",
        content: "Bem-vindo!",
        created_at: iso(-1000),
      }),
      NOW,
    );
    expect(s.concierge.status).toBe("replied");
    expect(s.concierge.lastMessage).toBe("Cheguei!");

    expect(derive(s, NOW + HQ_WINDOW_MS + 1000).concierge.status).toBe("idle");
  });

  it("canal desconhecido cai em 'web' e mensagem fora de ordem não volta o estado", () => {
    let s = applyHqEvent(
      emptyHqTelemetry(),
      ev("property_chat_messages", {
        id: "a",
        conversation_id: "c",
        sender_type: "guest",
        channel: "guide",
        content: "x",
        created_at: iso(0),
      }),
      NOW,
    );
    expect(s.concierge.activeChannel).toBe("web");
    s = applyHqEvent(
      s,
      ev("property_chat_messages", {
        id: "b",
        conversation_id: "d",
        sender_type: "guest",
        channel: "airbnb",
        content: "velha",
        created_at: iso(60_000),
      }),
      NOW,
    );
    expect(s.concierge.lastMessage).toBe("x");
  });

  it("despacho: saída confirmada abre limpeza; finalizar fecha e conta no dia; evento repetido não conta duas vezes", () => {
    let s = composeFromSnapshot({ ...SNAPSHOT, openCleaningIds: [], completedTodayIds: [] }, NOW);
    const open = { id: "g1", kind: "checkout", status: "done", concluded_at: null };
    s = applyHqEvent(s, ev("guest_arrival_status", open, "UPDATE"), NOW);
    s = applyHqEvent(s, ev("guest_arrival_status", open, "UPDATE"), NOW);
    expect(s.dispatchOperations).toEqual({ cleaningsInProgress: 1, completedToday: 0 });
    s = applyHqEvent(
      s,
      ev("guest_arrival_status", { ...open, concluded_at: iso(1000) }, "UPDATE"),
      NOW,
    );
    expect(s.dispatchOperations).toEqual({ cleaningsInProgress: 0, completedToday: 1 });
    // concluída ontem (Brasília) não entra em "hoje"
    s = applyHqEvent(
      s,
      ev(
        "guest_arrival_status",
        { id: "g2", kind: "checkout", status: "done", concluded_at: "2026-12-12T02:30:00.000Z" },
        "UPDATE",
      ),
      NOW,
    );
    expect(s.dispatchOperations.completedToday).toBe(1);
    // check-in nunca vira limpeza
    s = applyHqEvent(
      s,
      ev(
        "guest_arrival_status",
        { id: "g3", kind: "checkin", status: "done", concluded_at: null },
        "UPDATE",
      ),
      NOW,
    );
    expect(s.dispatchOperations.cleaningsInProgress).toBe(0);
    // apagar o card tira das contas
    s = applyHqEvent(s, ev("guest_arrival_status", { id: "g1" }, "DELETE"), NOW);
    expect(s.dispatchOperations.completedToday).toBe(0);
  });

  it("cofre: liberação nas últimas 24 h conta; agora → 'releasing'; depois de 15 min volta a 'vigilant'", () => {
    let s = emptyHqTelemetry();
    s = applyHqEvent(
      s,
      ev(
        "guest_arrival_status",
        { id: "k9", kind: "checkin", status: "pending", credentials_released_at: iso(0) },
        "UPDATE",
      ),
      NOW,
    );
    expect(s.vaultD9).toMatchObject({ status: "releasing", credentialsUnlockedToday: 1 });
    s = applyHqEvent(
      s,
      ev(
        "guest_arrival_status",
        { id: "k8", kind: "checkin", credentials_released_at: iso(30 * 3_600_000) },
        "UPDATE",
      ),
      NOW,
    );
    expect(s.vaultD9.credentialsUnlockedToday).toBe(1);
    const later = derive(s, NOW + HQ_WINDOW_MS + 1);
    expect(later.vaultD9).toMatchObject({ status: "vigilant", credentialsUnlockedToday: 1 });
    expect(derive(s, NOW + 25 * 3_600_000).vaultD9.credentialsUnlockedToday).toBe(0);
  });

  it("governança: decisão pendente acende; decidida apaga; tópico = pedido mais recente", () => {
    let s = emptyHqTelemetry();
    s = applyHqEvent(
      s,
      ev("guest_ai_human_decisions", {
        id: "d1",
        kind: "late_checkout",
        status: "pending",
        conversation_id: "c1",
        created_at: iso(1000),
      }),
      NOW,
    );
    expect(s.governance).toMatchObject({
      hasPendingDecision: true,
      pendingCount: 1,
      lastDecisionTopic: "Late check-out",
      lastDecisionConversationId: "c1",
    });
    s = applyHqEvent(
      s,
      ev("guest_ai_human_decisions", {
        id: "d2",
        kind: "algo_novo",
        status: "pending",
        conversation_id: "c2",
        created_at: iso(0),
      }),
      NOW,
    );
    expect(s.governance).toMatchObject({ pendingCount: 2, lastDecisionTopic: "Decisão" });
    s = applyHqEvent(
      s,
      ev(
        "guest_ai_human_decisions",
        {
          id: "d2",
          kind: "algo_novo",
          status: "decided",
          conversation_id: "c2",
          created_at: iso(0),
        },
        "UPDATE",
      ),
      NOW,
    );
    s = applyHqEvent(
      s,
      ev(
        "guest_ai_human_decisions",
        { id: "d1", kind: "late_checkout", status: "expired" },
        "UPDATE",
      ),
      NOW,
    );
    expect(s.governance).toEqual({
      hasPendingDecision: false,
      pendingCount: 0,
      lastDecisionTopic: null,
      lastDecisionConversationId: null,
    });
  });

  it("evento de tasks ou tabela desconhecida não mexe no estado (só pede releitura)", () => {
    const s = composeFromSnapshot(SNAPSHOT, NOW);
    expect(applyHqEvent(s, ev("tasks", { id: "t1", status: "done" }, "UPDATE"), NOW)).toBe(s);
    expect(applyHqEvent(s, ev("properties", { id: "p1" }, "UPDATE"), NOW)).toBe(s);
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────
type Handler = (payload: Record<string, unknown>) => void;
const fake = {
  handlers: [] as Array<{ table: string; cb: (p: Record<string, unknown>) => void }>,
  status: null as null | ((s: string) => void),
  removed: 0,
  snapshot: null as unknown,
};

vi.mock("@/integrations/supabase/client", () => {
  const channel = () => {
    const ch = {
      on: (_t: string, filter: { table: string }, cb: Handler) => {
        fake.handlers.push({ table: filter.table, cb });
        return ch;
      },
      subscribe: (cb: (s: string) => void) => {
        fake.status = cb;
        return ch;
      },
    };
    return ch;
  };
  return {
    supabase: {
      channel,
      removeChannel: async () => {
        fake.removed += 1;
      },
    },
  };
});
vi.mock("@/lib/realtime-auth", () => ({ ensureRealtimeAuth: async () => undefined }));
vi.mock("@/lib/hq/hq-telemetry.functions", () => ({
  getHqTelemetrySnapshot: async () => fake.snapshot,
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));

describe("HQ-1 · hook useHqTelemetry com payloads simulados do tempo real", () => {
  beforeEach(() => {
    fake.handlers = [];
    fake.status = null;
    fake.removed = 0;
    fake.snapshot = {
      ...SNAPSHOT,
      generatedAt: new Date().toISOString(),
      lastGuestMessage: null,
      pendingDecisions: [],
      released: [],
    };
  });

  it("assina as 4 tabelas, fica 'live', compõe os eventos e solta o canal ao desmontar", async () => {
    const { useHqTelemetry, HQ_TABLES } = await import("@/lib/hq/use-hq-telemetry");
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: qc }, children);
    const { result, unmount } = renderHook(() => useHqTelemetry(), { wrapper });

    await waitFor(() => expect(fake.handlers.length).toBe(4));
    expect(fake.handlers.map((h) => h.table).sort()).toEqual([...HQ_TABLES].sort());
    expect(result.current.connection).toBe("connecting");
    act(() => fake.status?.("SUBSCRIBED"));
    expect(result.current.connection).toBe("live");

    await waitFor(() =>
      expect(result.current.telemetry.dispatchOperations.cleaningsInProgress).toBe(2),
    );

    const emit = (table: string, payload: Record<string, unknown>) =>
      act(() =>
        fake.handlers
          .filter((h) => h.table === table)
          .forEach((h) => h.cb({ table, schema: "public", ...payload })),
      );

    emit("property_chat_messages", {
      eventType: "INSERT",
      new: {
        id: "m1",
        conversation_id: "conv-7",
        sender_type: "guest",
        channel: "airbnb",
        content: "A senha da porta é 4821? Wi-Fi: CasaAzul123",
        created_at: new Date().toISOString(),
        is_internal_note: false,
      },
      old: {},
    });
    expect(result.current.telemetry.concierge.status).toBe("processing");
    expect(result.current.telemetry.concierge.activeChannel).toBe("airbnb");
    expect(JSON.stringify(result.current.telemetry)).not.toMatch(/4821|CasaAzul123/);

    emit("guest_ai_human_decisions", {
      eventType: "INSERT",
      new: {
        id: "dz",
        kind: "late_checkout",
        status: "pending",
        conversation_id: "conv-7",
        created_at: new Date().toISOString(),
        question_text: "Liberar até 14h?",
      },
      old: {},
    });
    expect(result.current.telemetry.governance).toMatchObject({
      hasPendingDecision: true,
      pendingCount: 1,
      lastDecisionTopic: "Late check-out",
    });

    emit("guest_arrival_status", {
      eventType: "UPDATE",
      new: {
        id: "c1",
        kind: "checkout",
        status: "done",
        concluded_at: new Date().toISOString(),
        lock_code: "9911",
        wifi_password: "segredo",
      },
      old: { id: "c1" },
    });
    expect(result.current.telemetry.dispatchOperations.cleaningsInProgress).toBe(1);
    expect(JSON.stringify(result.current.telemetry)).not.toMatch(/9911|segredo/);

    // queda do canal → offline
    act(() => fake.status?.("CHANNEL_ERROR"));
    expect(result.current.connection).toBe("offline");

    unmount();
    expect(fake.removed).toBeGreaterThan(0);
    qc.clear();
    cleanup();
  });

  it("toHqEvent ignora payload sem tabela ou tipo desconhecido", async () => {
    const { toHqEvent } = await import("@/lib/hq/use-hq-telemetry");
    expect(toHqEvent({ eventType: "INSERT", new: {} })).toBeNull();
    expect(toHqEvent({ table: "tasks", eventType: "TRUNCATE" })).toBeNull();
    expect(toHqEvent({ table: "tasks", eventType: "DELETE", new: {}, old: { id: "1" } })).toEqual({
      table: "tasks",
      eventType: "DELETE",
      new: null,
      old: { id: "1" },
    });
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────
describe("HQ-1 · nenhum segredo nem credencial em texto puro", () => {
  it.each([
    ["A senha é 4821", "4821"],
    ["senha: abc123", "abc123"],
    ["Wi-Fi: CasaAzul / senha CasaAzul2024", "CasaAzul2024"],
    ["o código do portão é 99887", "99887"],
    ["my password is hunter2", "hunter2"],
    ["la contraseña es Sol2025", "Sol2025"],
    ["door code 1357", "1357"],
    ["meu telefone 11 98765-4321", "98765"],
    ["PIN 2468", "2468"],
  ])("mascara %s", (text, secret) => {
    const out = redactSecrets(text);
    expect(out).not.toContain(secret);
    expect(out).toContain("•••");
  });

  it("não estraga mensagem comum e corta mensagens longas", () => {
    expect(redactSecrets("Chego às 15h com 2 pessoas")).toBe("Chego às 15h com 2 pessoas");
    const long = redactSecrets("a".repeat(400));
    expect(long.length).toBeLessThanOrEqual(140);
    expect(long.endsWith("…")).toBe(true);
  });

  it("a fotografia passa a mensagem pelo mascaramento de novo (defesa em profundidade)", () => {
    const s = composeFromSnapshot(
      { ...SNAPSHOT, lastGuestMessage: { ...SNAPSHOT.lastGuestMessage!, content: "senha 7777" } },
      NOW,
    );
    expect(s.concierge.lastMessage).not.toContain("7777");
  });

  it("servidor, hook e tela nunca leem colunas de credencial", () => {
    const files = [
      "src/lib/hq/hq-telemetry.functions.ts",
      "src/lib/hq/hq-telemetry.ts",
      "src/lib/hq/use-hq-telemetry.ts",
      "src/components/hq/WorldHqPage.tsx",
    ];
    for (const f of files) {
      const src = read(f);
      expect(src, f).not.toMatch(/\b(lock_code|gate_code|wifi_password|door_code|access_code)\b/);
    }
    const server = read("src/lib/hq/hq-telemetry.functions.ts");
    expect(server).toMatch(/content: redactSecrets\(/);
    // a fotografia nunca seleciona "*" (só colunas da lista fechada)
    expect(server).not.toMatch(/select\("\*"\)/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name)) out.push(p);
  }
  return out;
}

describe("HQ-1 · isolamento de desempenho (tudo sob demanda)", () => {
  it("a rota carrega a tela com React.lazy e não importa nada pesado do HQ de forma estática", () => {
    const src = read("src/routes/_authenticated/admin.hq.tsx");
    expect(src).toMatch(/lazy\(\(\) => import\("@\/components\/hq\/WorldHqPage"\)\)/);
    const statics = [...src.matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1]);
    expect(statics).not.toContain("@/components/hq/WorldHqPage");
    expect(
      statics.filter((s) => s.startsWith("@/lib/hq/") || s.startsWith("@/components/hq/")),
    ).toEqual([]);
  });

  it("nenhum outro arquivo do app importa o módulo do HQ", () => {
    const allowed = new Set(
      [
        "src/routes/_authenticated/admin.hq.tsx",
        "src/routeTree.gen.ts",
        "src/components/hq/WorldHqPage.tsx",
        "src/lib/hq/hq-telemetry.ts",
        "src/lib/hq/hq-telemetry.functions.ts",
        "src/lib/hq/use-hq-telemetry.ts",
        "src/lib/hq/hq-access.ts",
      ].map((f) => path.join(ROOT, f)),
    );
    // Fase HQ-2: os módulos do próprio HQ (src/components/hq, src/lib/hq) podem importar uns aos outros.
    const insideHq = (f: string) =>
      f.startsWith(path.join(ROOT, "src/components/hq") + path.sep) ||
      f.startsWith(path.join(ROOT, "src/lib/hq") + path.sep);
    const offenders = walk(path.join(ROOT, "src"))
      .filter(
        (f) => !allowed.has(f) && !insideHq(f) && !f.includes(`${path.sep}__tests__${path.sep}`),
      )
      .filter((f) =>
        /["']@\/(components\/hq|lib\/hq)\/|["']\.\.?\/(?:.*\/)?hq\//.test(readFileSync(f, "utf8")),
      );
    expect(offenders.map((f) => path.relative(ROOT, f))).toEqual([]);
  });

  it("o HQ não cria tabela nem migration (consome só o tempo real existente)", async () => {
    const { HQ_TABLES } = await import("@/lib/hq/use-hq-telemetry");
    expect([...HQ_TABLES]).toEqual([
      "property_chat_messages",
      "tasks",
      "guest_arrival_status",
      "guest_ai_human_decisions",
    ]);
    const live = read("src/components/LiveSync.tsx");
    for (const t of [
      "property_chat_messages",
      "tasks",
      "guest_arrival_status",
      "guest_ai_human_decisions",
    ])
      expect(live).toContain(`"${t}"`);
  });
});

// ─────────────────────────────────────────────────────────────────────────────────────────────────────────
describe("HQ-1 · padrões de UI", () => {
  it('todo <button> declara type="button", usa tokens semânticos e Sora', () => {
    const src = read("src/components/hq/WorldHqPage.tsx");
    const buttons = src.match(/<button\b[^>]*>/gs) ?? [];
    expect(buttons.length).toBeGreaterThan(0);
    for (const b of buttons) expect(b).toMatch(/type="button"/);
    expect(src).toContain("font-display");
    for (const t of ["bg-card", "text-foreground", "border-border", "text-muted-foreground"])
      expect(src).toContain(t);
    expect(src).not.toMatch(/\b(amber|emerald|rose|red|yellow|zinc|slate|gray)-\d{2,3}\b/);
    expect(src).not.toMatch(/#[0-9a-fA-F]{6}\b/);
    expect(src).not.toMatch(/Channex/);
    // anti-corte na margem direita
    expect(src).toMatch(/min-w-0 max-w-full overflow-x-clip/);
  });

  it("renderiza as 4 estações, o modo TV e o atalho da decisão pendente", async () => {
    const { WorldHqView } = await import("@/components/hq/WorldHqPage");
    const { RouterProvider, createMemoryHistory, createRootRoute, createRouter } =
      await import("@tanstack/react-router");
    window.scrollTo = (() => undefined) as typeof window.scrollTo; // jsdom não implementa; o roteador chama ao montar
    const telemetry = composeFromSnapshot(SNAPSHOT, Date.now() - 1000);
    const rootRoute = createRootRoute({
      component: () =>
        createElement(WorldHqView, { telemetry, connection: "live", hasError: false }),
    });
    const router = createRouter({
      routeTree: rootRoute,
      history: createMemoryHistory({ initialEntries: ["/"] }),
    });
    render(createElement(RouterProvider, { router } as never));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toBeTruthy());
    // Fase HQ-2: a cena das mesas vem sob demanda (React.lazy)
    await waitFor(() =>
      expect(screen.getByRole("heading", { level: 2, name: "Concierge Hóspede" })).toBeTruthy(),
    );

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "World HQ · Central de Inteligência Autônoma",
    );
    expect(screen.getByText("Conectado em tempo real")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Modo TV/ }).getAttribute("type")).toBe("button");
    for (const name of [
      "Concierge Hóspede",
      "Cofre D9 & Credenciais",
      "Despacho & Limpeza",
      "Diretoria & Governança",
    ]) {
      expect(screen.getByRole("heading", { level: 2, name })).toBeTruthy();
    }
    expect(screen.getByText("2 decisões aguardando 1 clique")).toBeTruthy();
    expect(screen.getByText("Abrir decisão").getAttribute("href")).toBe(
      "/admin/atendimento?conv=conv-b",
    );
    expect(screen.getByText(/Próxima liberação: 13\/12 · 15:00 · Casa Charmosa/)).toBeTruthy();
    expect(screen.getByText("“Oi! A que horas posso entrar?”")).toBeTruthy();
    cleanup();
  });

  it("sem decisão pendente a mesa fica calma e sem mensagem o balão some", async () => {
    const { WorldHqView } = await import("@/components/hq/WorldHqPage");
    render(
      createElement(WorldHqView, {
        telemetry: emptyHqTelemetry(),
        connection: "offline",
        hasError: true,
      }),
    );
    await waitFor(() =>
      expect(screen.getByText("Nenhuma decisão pendente. A IA segue no comando.")).toBeTruthy(),
    );
    expect(screen.getByText("Nenhuma mensagem de hóspede nos últimos 15 minutos.")).toBeTruthy();
    expect(screen.getByText(/Não conseguimos atualizar os números agora/)).toBeTruthy();
    expect(screen.queryByText("Abrir decisão")).toBeNull();
    cleanup();
  });
});
