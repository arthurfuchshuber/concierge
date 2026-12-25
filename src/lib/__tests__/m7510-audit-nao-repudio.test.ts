/**
 * M7.5.10 · AUDIT-NONREPUDIATION (17/12/2026). Em produção `audit_logs` tem RLS ligada e só a política de SELECT de
 * admin: INSERT com a sessão da pessoa é recusado, e o supabase-js devolve `{ error }` sem lançar. Quatro lugares
 * gravavam com a sessão dentro de `try/catch` e perdiam a trilha sempre, em silêncio; o limite diário de imagens
 * contava essas linhas (com a sessão) e por isso nunca disparava. Oráculo:
 *  1. nenhuma gravação em `audit_logs` fora do gravador central (service role) e do dossiê (já no service role);
 *  2. a consolidação de decisão grava pelo admin mesmo com a sessão recusando (teste em guest-ai-decision-rule.test.ts);
 *  3. a contagem do limite de imagens lê pelo gravador central (service role), filtra pessoa e ação, e falha ⇒ null;
 *  4. a gravação do gravador central confere `{ error }` e nunca lança.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { countOwnGeneratedImagesLast24h, countRecentAuditActions, writeAssistantAudit, writeAuditLog } from "@/lib/audit-log.server";
import {
  deliverGeneratedImage,
  IMAGE_AUDIT_ACTION,
  IMAGE_DAILY_LIMIT,
  IMAGE_QUOTA_UNAVAILABLE,
  IMAGE_USE_NOT_RECORDED,
  imageQuotaRefusal,
} from "@/lib/assistant/tools-image.server";

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (name === "node_modules" || name === "__tests__" || name === "generated") continue;
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

describe("1) gravações em audit_logs só pelo service role", () => {
  it("nenhum INSERT direto em audit_logs fora do gravador central e do dossiê", () => {
    const allowed = new Set(["src/lib/audit-log.server.ts", "src/lib/guest-ai-learning/dossier.server.ts"]);
    const offenders = walk("src").filter((f) => {
      const rel = relative(".", f);
      if (allowed.has(rel)) return false;
      return /from\(\s*["']audit_logs["']\s*\)\s*\.(insert|upsert|update|delete)\(/.test(readFileSync(f, "utf8"));
    });
    expect(offenders).toEqual([]);
  });
  it("os 4 lugares corrigidos usam o gravador central", () => {
    for (const f of ["src/lib/assistant.functions.ts", "src/lib/assistant-run.server.ts", "src/lib/guest-ai-decision-rule.server.ts", "src/lib/assistant/tools-image.server.ts"])
      expect(readFileSync(f, "utf8"), f).toMatch(/(writeAuditLog|writeAssistantAudit)\(/);
    expect(readFileSync("src/lib/guest-ai-decision-rule.server.ts", "utf8")).toMatch(/await audit\(deps\.admin, /);
  });
});

// cliente falso de contagem: registra os filtros e devolve o que o teste mandar
function countClient(result: { count?: number | null; error?: unknown } | "throw") {
  const seen: Array<[string, unknown]> = [];
  const b: Record<string, unknown> = {
    select: (_c: string, o: unknown) => (seen.push(["select", o]), b),
    eq: (k: string, v: unknown) => (seen.push([k, v]), b),
    gte: (k: string, v: unknown) => {
      seen.push([k, v]);
      if (result === "throw") throw new Error("rede");
      return Promise.resolve({ count: result.count ?? null, error: result.error ?? null });
    },
  };
  return { seen, client: { from: (t: string) => (seen.push(["from", t]), b) } };
}

describe("3) limite diário de imagens", () => {
  const NOW = Date.parse("2026-12-17T12:00:00Z");
  it("conta só as imagens da própria pessoa nas últimas 24 h, pelo cliente do servidor", async () => {
    const c = countClient({ count: IMAGE_DAILY_LIMIT });
    expect(await countRecentAuditActions("u1", IMAGE_AUDIT_ACTION, 24 * 3600_000, c.client, NOW)).toBe(IMAGE_DAILY_LIMIT);
    expect(c.seen).toEqual([
      ["from", "audit_logs"],
      ["select", { count: "exact", head: true }],
      ["user_id", "u1"],
      ["action", IMAGE_AUDIT_ACTION],
      ["created_at", "2026-12-16T12:00:00.000Z"],
    ]);
  });
  it("erro do banco, contagem ausente ou exceção ⇒ null (a ferramenta recusa)", async () => {
    expect(await countRecentAuditActions("u1", IMAGE_AUDIT_ACTION, 24 * 3600_000, countClient({ error: { message: "x" } }).client, NOW)).toBeNull();
    expect(await countRecentAuditActions("u1", IMAGE_AUDIT_ACTION, 24 * 3600_000, countClient({ count: null }).client, NOW)).toBeNull();
    expect(await countRecentAuditActions("u1", IMAGE_AUDIT_ACTION, 24 * 3600_000, countClient("throw").client, NOW)).toBeNull();
  });
  it("20ª imagem permitida, 21ª recusada; contagem indisponível ⇒ recusa (nunca conta como zero)", () => {
    expect(IMAGE_DAILY_LIMIT).toBe(20);
    expect(imageQuotaRefusal(0)).toBeNull();
    expect(imageQuotaRefusal(19)).toBeNull(); // 19 já feitas ⇒ a 20ª passa
    expect(imageQuotaRefusal(20)).toMatch(/^Limite de 20 imagens por dia/); // 20 feitas ⇒ a 21ª é recusada
    expect(imageQuotaRefusal(null)).toBe(IMAGE_QUOTA_UNAVAILABLE);
    expect(imageQuotaRefusal(Number.NaN)).toBe(IMAGE_QUOTA_UNAVAILABLE);
  });
  it("a ferramenta usa a contagem do servidor, decide pela regra acima e entrega por deliverGeneratedImage", () => {
    const src = readFileSync("src/lib/assistant/tools-image.server.ts", "utf8");
    expect(src).toMatch(/const refusal = imageQuotaRefusal\(used\);\s*if \(refusal\) return \{ erro: refusal \};/);
    expect(src).toMatch(/return deliverGeneratedImage\(/);
    expect(src).toMatch(/LIMITAÇÃO CONHECIDA/);
    expect(src).not.toMatch(/sb\s*\.from\("audit_logs"\)/);
  });
});

describe("4) gravador central", () => {
  it("falha de gravação deixa sinal técnico (log estruturado com etiqueta, ação, tabela e id; sem conteúdo)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const rls = { from: () => ({ insert: async () => ({ error: { code: "42501", message: "row-level security" } }) }) };
      await writeAuditLog("decisao-humana", { action: "guest_ai_rule_promoted", user_id: "u1", table_name: "guest_ai_human_decision", record_id: "d1", metadata: { segredo: "não loga" } }, rls);
      expect(warn).toHaveBeenCalledTimes(1);
      const [msg, info] = warn.mock.calls[0]!;
      expect(msg).toBe("[decisao-humana] falha ao registrar auditoria");
      expect(info).toEqual({ action: "guest_ai_rule_promoted", table: "guest_ai_human_decision", recordId: "d1", error: "42501" });
    } finally {
      warn.mockRestore();
    }
  });
  it("recusa do banco ({ error }) vira false, sem lançar; sucesso vira true com as colunas reais", async () => {
    const rows: unknown[] = [];
    const rls = { from: () => ({ insert: async () => ({ error: { message: "row-level security" } }) }) };
    const ok = { from: () => ({ insert: async (r: unknown) => (rows.push(r), { error: null }) }) };
    const row = { action: "assistant_action_executed", user_id: "u1", table_name: "assistant_thread", record_id: "t1", metadata: { label: "x" } };
    const warn = console.warn;
    console.warn = () => {};
    try {
      expect(await writeAuditLog("t", row, rls)).toBe(false);
    } finally {
      console.warn = warn;
    }
    expect(await writeAuditLog("t", row, ok)).toBe(true);
    expect(rows).toEqual([{ action: "assistant_action_executed", user_id: "u1", entity_type: "assistant_thread", entity_id: "t1", metadata: { label: "x" } }]);
  });
});

// ---------------------------------------------------------------- interface estreita das exceções (d)/(e) (G6.4)
describe("4b) interface estreita do Assistente: identidade do servidor, ações e contagem fixas", () => {
  const NOW = Date.parse("2026-12-17T12:00:00Z");
  const sink = () => {
    const rows: Array<Record<string, unknown>> = [];
    return { rows, client: { from: () => ({ insert: async (r: unknown) => (rows.push(r as Record<string, unknown>), { error: null }) }) } };
  };
  const quiet = async <T,>(fn: () => Promise<T>) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      return await fn();
    } finally {
      warn.mockRestore();
    }
  };
  it("user_id vem só do contexto: um user_id enfiado na entrada é ignorado", async () => {
    const s = sink();
    const entry = { action: "data.export", table_name: "assistant_exports", record_id: "p", metadata: {}, user_id: "outra" } as never;
    expect(await writeAssistantAudit({ userId: "u1" }, "t", entry, s.client)).toBe(true);
    expect(s.rows).toEqual([{ action: "data.export", user_id: "u1", entity_type: "assistant_exports", entity_id: "p", metadata: {} }]);
  });
  it("ação fora da lista do Assistente ou contexto sem usuário ⇒ não grava", async () => {
    const s = sink();
    expect(await quiet(() => writeAssistantAudit({ userId: "u1" }, "t", { action: "guest_ai_rule_promoted" as never, table_name: "x", record_id: null }, s.client))).toBe(false);
    expect(await quiet(() => writeAssistantAudit({ userId: "" }, "t", { action: "data.export", table_name: "x", record_id: null }, s.client))).toBe(false);
    expect(await quiet(() => writeAssistantAudit(null as never, "t", { action: "data.export", table_name: "x", record_id: null }, s.client))).toBe(false);
    expect(s.rows).toEqual([]);
  });
  it("a contagem só lê imagens geradas da própria pessoa, 24 h; sem usuário ⇒ null sem consultar", async () => {
    const c = countClient({ count: 3 });
    expect(await countOwnGeneratedImagesLast24h({ userId: "u1" }, c.client, NOW)).toBe(3);
    expect(c.seen).toEqual([
      ["from", "audit_logs"],
      ["select", { count: "exact", head: true }],
      ["user_id", "u1"],
      ["action", "assistant_image_generated"],
      ["created_at", "2026-12-16T12:00:00.000Z"],
    ]);
    const none = countClient({ count: 0 });
    expect(await countOwnGeneratedImagesLast24h({ userId: "" }, none.client, NOW)).toBeNull();
    expect(none.seen).toEqual([]);
  });
});

// ---------------------------------------------------------------- consumo da cota depois da geração (parecer do GPT)
describe("3b) o consumo da cota é registrado logo depois da geração", () => {
  const NOW = Date.parse("2026-12-17T12:00:00Z");
  const IMG = { mime: "image/png", base64: "iVBORw0KGgoAAAANSUhEUg==" };
  /** Trilha em memória + contagem pelo mesmo caminho do servidor (countRecentAuditActions sobre ela). */
  function world(opts: { record?: "ok" | "fail" | "throw"; upload?: "ok" | "fail"; link?: "ok" | "fail" } = {}) {
    const trail: Array<{ user_id: string; action: string; created_at: string }> = [];
    const order: string[] = [];
    // a linha não traz identidade (interface estreita): quem grava é `writeAssistantAudit(ctx, …)` com o usuário do servidor
    const recordUse = async (row: { action: string; user_id?: never }) => {
      order.push("record");
      if (opts.record === "throw") throw new Error("rede");
      if (opts.record === "fail") return false;
      trail.push({ user_id: "u1", action: row.action, created_at: new Date(NOW).toISOString() });
      return true;
    };
    const storage = {
      upload: async () => (order.push("upload"), { error: opts.upload === "fail" ? { message: "x" } : null }),
      createSignedUrl: async () => (order.push("link"), { data: opts.link === "fail" ? null : { signedUrl: "https://assinado/x" } }),
    };
    const counter = {
      from: () => {
        const f: Record<string, unknown> = {};
        const q = {
          select: () => q,
          eq: (k: string, v: unknown) => ((f[k] = v), q),
          gte: async (_k: string, since: string) => ({
            count: trail.filter((r) => r.user_id === f["user_id"] && r.action === f["action"] && r.created_at >= since).length,
            error: null,
          }),
        };
        return q;
      },
    };
    const count = () => countRecentAuditActions("u1", IMAGE_AUDIT_ACTION, 24 * 3600_000, counter, NOW);
    const deliver = () => deliverGeneratedImage({ userId: "u1", image: IMG, model: "m", prompt: "uma casa", nowMs: NOW }, { storage, recordUse });
    return { trail, order, count, deliver };
  }
  it("tudo certo: registra ANTES de guardar e criar o link, entrega o link e a contagem sobe 1", async () => {
    const w = world();
    expect(await w.count()).toBe(0);
    expect(await w.deliver()).toEqual({ link: "https://assinado/x", validoPor: "7 dias", modelo: "m" });
    expect(w.order).toEqual(["record", "upload", "link"]);
    expect(await w.count()).toBe(1);
  });
  it("gerou e falhou ao guardar: erro explícito, consumo registrado, contagem sobe 1", async () => {
    const w = world({ upload: "fail" });
    expect(await w.deliver()).toEqual({ erro: "A imagem foi gerada, mas não consegui guardá-la. Tente de novo." });
    expect(w.order).toEqual(["record", "upload"]);
    expect(await w.count()).toBe(1);
  });
  it("gerou, guardou e falhou ao criar o link: erro explícito, consumo registrado, contagem sobe 1", async () => {
    const w = world({ link: "fail" });
    expect(await w.deliver()).toEqual({ erro: "A imagem foi gerada, mas não consegui criar o link." });
    expect(await w.count()).toBe(1);
  });
  it.each(["fail", "throw"] as const)("registro do consumo falhou (%s): não entrega como sucesso, não guarda nem cria link", async (mode) => {
    const w = world({ record: mode });
    const r = await w.deliver();
    expect(r).toEqual({ erro: IMAGE_USE_NOT_RECORDED });
    expect(w.order).toEqual(["record"]);
    expect(await w.count()).toBe(0);
  });
  it("20 entregas seguidas: a contagem chega a 20 e a regra recusa a 21ª", async () => {
    const w = world();
    for (let i = 0; i < 20; i += 1) {
      expect(imageQuotaRefusal(await w.count())).toBeNull();
      await w.deliver();
    }
    expect(await w.count()).toBe(20);
    expect(imageQuotaRefusal(await w.count())).toMatch(/^Limite de 20 imagens por dia/);
  });
  it("as frases de erro novas caem numa família conhecida de erro de ferramenta", async () => {
    const { classifyToolErrorMessage } = await import("@/lib/assistant/tool-errors");
    expect(classifyToolErrorMessage(IMAGE_USE_NOT_RECORDED)).toBe("falha_gravacao");
    expect(classifyToolErrorMessage(IMAGE_QUOTA_UNAVAILABLE)).toBe("falha_leitura");
  });
});
