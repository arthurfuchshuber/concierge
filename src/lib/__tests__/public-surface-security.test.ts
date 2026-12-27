/**
 * Fase 4 (08/12/2026): segurança das superfícies públicas.
 *
 *   - Crons `handoff-watchdog` e `pos-pausa` usam a guarda canônica (`verifyCronSecret`, tempo constante):
 *     sem `CRON_SECRET` ou com segredo errado ⇒ 401 padronizado; Bearer e `x-cron-secret` válidos passam.
 *   - Webhook de reservas da Channex compara o segredo com `safeEqual` (fail-closed).
 *   - Webhook do Asaas usa o `safeEqual` compartilhado (sem cópia local).
 *   - `/api/public/version` responde 429 acima de 120 chamadas/min por IP.
 *   - O limitador em memória expurga janelas vencidas a partir de 2.000 chaves.
 */
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const work = vi.hoisted(() => ({
  watchdog: vi.fn(async () => ({ checked: 1 })),
  sweep: vi.fn(async () => ({ resumed: 2 })),
  enqueue: vi.fn(async () => {}),
  drain: vi.fn(async () => {}),
  asaas: vi.fn(async () => {}),
}));

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (opts: unknown) => ({ options: opts }),
}));
vi.mock("@/lib/handoff-watchdog.server", () => ({ runHandoffWatchdog: work.watchdog }));
vi.mock("@/lib/post-pause-sweep.server", () => ({ runPostPauseSweep: work.sweep, releaseExpiredTakeovers: async () => ({ checked: 0, released: 0 }) }));
vi.mock("@/lib/channex-webhook.server", () => ({
  enfileirarWebhookChannex: work.enqueue,
  processarFilaChannex: work.drain,
}));
vi.mock("@/lib/asaas.server", () => ({ syncAsaas: work.asaas }));
// `safeEqual` real, só observado: prova que toda recusa passa pela comparação em tempo constante.
const eq = vi.hoisted(() => ({ calls: [] as Array<[string, string]> }));
vi.mock("@/lib/cron-auth.server", async (orig) => {
  const real = await orig<typeof import("@/lib/cron-auth.server")>();
  return {
    ...real,
    safeEqual: (a: string, b: string) => {
      eq.calls.push([a, b]);
      return real.safeEqual(a, b);
    },
  };
});
// ClickSign: segredo da conta lido do banco e auditoria de segurança observada.
const clicksign = vi.hoisted(() => ({
  secret: "ck-segredo-da-conta" as string | null,
  audit: vi.fn(async () => {}),
}));
vi.mock("@/integrations/supabase/client.server", () => {
  const q: Record<string, unknown> = {};
  q.select = () => q;
  q.eq = () => q;
  q.maybeSingle = async () => ({
    data: clicksign.secret ? { webhook_secret: clicksign.secret } : null,
    error: null,
  });
  return { supabaseAdmin: { from: () => q } };
});
vi.mock("@/lib/audit/platform.server", () => ({ auditSecurity: clicksign.audit }));

vi.stubGlobal("__APP_BUILD_ID__", "build-teste");

import { Route as WatchdogRoute } from "@/routes/api/public/cron.handoff-watchdog";
import { Route as PosPausaRoute } from "@/routes/api/public/cron.pos-pausa";
import { Route as RetomadaPausaRoute } from "@/routes/api/public/cron.retomada-pausa";
import { Route as ChannexRoute } from "@/routes/api/public/webhook-channex-reservas";
import { Route as AsaasRoute } from "@/routes/api/public/webhooks.asaas";
import { Route as VersionRoute } from "@/routes/api/public/version";
import { Route as ClicksignRoute } from "@/routes/api/public/clicksign-webhook";
import { verifyMalvoSignature } from "@/lib/malvo.server";
import { createHmac } from "node:crypto";
import {
  PUBLIC_RATE_PURGE_AT,
  __publicRateBucketCountForTests,
  __resetPublicRateForTests,
  allowPublicRate,
} from "@/lib/public-rate-limit.server";

type Handler = (a: { request: Request }) => Promise<Response>;
const handler = (route: unknown, method: "GET" | "POST"): Handler =>
  (route as { options: { server: { handlers: Record<string, Handler> } } }).options.server.handlers[
    method
  ]!;

const ENV_KEYS = ["CRON_SECRET", "CHANNEX_WEBHOOK_SECRET", "ASAAS_WEBHOOK_SECRET"] as const;
const saved: Record<string, string | undefined> = {};
beforeEach(() => {
  for (const k of ENV_KEYS) saved[k] = process.env[k];
  vi.clearAllMocks();
  __resetPublicRateForTests();
});
afterEach(() => {
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  vi.useRealTimers();
});

const req = (url: string, method: string, headers: Record<string, string> = {}, body?: string) =>
  new Request(`https://app.test${url}`, { method, headers, body });

describe.each([
  {
    name: "handoff-watchdog",
    route: WatchdogRoute,
    url: "/api/public/cron/handoff-watchdog",
    job: () => work.watchdog,
  },
  {
    name: "pos-pausa",
    route: PosPausaRoute,
    url: "/api/public/cron/pos-pausa",
    job: () => work.sweep,
  },
  {
    name: "retomada-pausa",
    route: RetomadaPausaRoute,
    url: "/api/public/cron/retomada-pausa",
    job: () => work.sweep,
  },
])("cron $name", ({ route, url, job }) => {
  it("sem CRON_SECRET configurado: 401 padronizado mesmo com cabeçalho (fail-closed)", async () => {
    delete process.env["CRON_SECRET"];
    for (const method of ["GET", "POST"] as const) {
      const res = await handler(
        route,
        method,
      )({ request: req(url, method, { authorization: "Bearer qualquer" }) });
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: "Unauthorized cron caller" });
    }
    expect(job()).not.toHaveBeenCalled();
  });

  it("sem cabeçalho ou com segredo errado (inclusive prefixo do certo): 401 padronizado", async () => {
    process.env["CRON_SECRET"] = "segredo-do-cron-123";
    for (const headers of <Record<string, string>[]>[
      {},
      { authorization: "Bearer errado" },
      { "x-cron-secret": "segredo-do-cron-12" },
      { "x-cron-secret": "segredo-do-cron-1234" },
      { authorization: "segredo-do-cron-123" },
    ]) {
      const res = await handler(route, "POST")({ request: req(url, "POST", headers) });
      expect(res.status, JSON.stringify(headers)).toBe(401);
      expect(await res.json()).toEqual({ error: "Unauthorized cron caller" });
    }
    expect(job()).not.toHaveBeenCalled();
  });

  it("aceita Authorization: Bearer e x-cron-secret válidos", async () => {
    process.env["CRON_SECRET"] = "segredo-do-cron-123";
    const a = await handler(
      route,
      "POST",
    )({ request: req(url, "POST", { authorization: "Bearer segredo-do-cron-123" }) });
    const b = await handler(
      route,
      "GET",
    )({ request: req(url, "GET", { "x-cron-secret": "segredo-do-cron-123" }) });
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(job()).toHaveBeenCalledTimes(2);
  });
});

it("a rota da retomada só roda a varredura pós-pausa; o resto fica em pos-pausa", () => {
  const src = readFileSync(resolve(process.cwd(), "src/routes/api/public/cron.retomada-pausa.ts"), "utf8");
  expect(src.match(/run\w+\(/g)).toEqual(["runPostPauseSweep("]);
});

describe("crons sem comparação direta do segredo", () => {
  it.each(["cron.handoff-watchdog", "cron.pos-pausa", "cron.retomada-pausa"])(
    "%s usa verifyCronSecret e não compara com !==",
    (f) => {
      const src = readFileSync(resolve(process.cwd(), `src/routes/api/public/${f}.ts`), "utf8");
      expect(src).toContain("verifyCronSecret(request)");
      expect(src).toContain("unauthorizedCronResponse()");
      expect(src).not.toMatch(/given\s*!==\s*secret/);
      expect(src).not.toMatch(/process\.env\[["']CRON_SECRET["']\]/);
    },
  );
});

describe("webhook de reservas da Channex", () => {
  const url = "/api/public/webhook-channex-reservas";
  const post = handler(ChannexRoute, "POST");
  const body = JSON.stringify({ event: "booking" });

  it("sem CHANNEX_WEBHOOK_SECRET: 401 e nada entra na fila", async () => {
    delete process.env["CHANNEX_WEBHOOK_SECRET"];
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = await post({
      request: req(url, "POST", { "x-channex-webhook-secret": "x" }, body),
    });
    expect(res.status).toBe(401);
    expect(work.enqueue).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("segredo ausente, divergente, prefixo ou com sobra: 401 via safeEqual", async () => {
    process.env["CHANNEX_WEBHOOK_SECRET"] = "chx-segredo-abc";
    for (const headers of <Record<string, string>[]>[
      {},
      { "x-channex-webhook-secret": "" },
      { "x-channex-webhook-secret": "chx-segredo-abd" },
      { "x-channex-webhook-secret": "chx-segredo-ab" },
      { "x-channex-webhook-secret": "chx-segredo-abcd" },
    ]) {
      const res = await post({ request: req(url, "POST", headers, body) });
      expect(res.status, JSON.stringify(headers)).toBe(401);
    }
    expect(work.enqueue).not.toHaveBeenCalled();
  });

  it("segredo certo: 200, enfileira e drena", async () => {
    process.env["CHANNEX_WEBHOOK_SECRET"] = "chx-segredo-abc";
    const res = await post({
      request: req(url, "POST", { "x-channex-webhook-secret": "chx-segredo-abc" }, body),
    });
    expect(res.status).toBe(200);
    expect(work.enqueue).toHaveBeenCalledWith({ event: "booking" });
    expect(work.drain).toHaveBeenCalled();
  });

  it("o código compara com safeEqual, não com !==", () => {
    const src = readFileSync(
      resolve(process.cwd(), "src/routes/api/public/webhook-channex-reservas.ts"),
      "utf8",
    );
    expect(src).toContain("safeEqual(got, expected)");
    expect(src).not.toMatch(/got\s*!==\s*expected/);
  });
});

describe("webhook do Asaas", () => {
  const url = "/api/public/webhooks/asaas";
  const post = handler(AsaasRoute, "POST");

  it("usa o safeEqual compartilhado (sem cópia local)", () => {
    const src = readFileSync(
      resolve(process.cwd(), "src/routes/api/public/webhooks.asaas.ts"),
      "utf8",
    );
    expect(src).toMatch(/import \{ safeEqual \} from "@\/lib\/cron-auth\.server"/);
    expect(src).not.toMatch(/function safeEqual/);
  });

  it("sem segredo ou com token errado: 401; com token certo: sincroniza", async () => {
    delete process.env["ASAAS_WEBHOOK_SECRET"];
    expect(
      (await post({ request: req(url, "POST", { "asaas-access-token": "tok" }) })).status,
    ).toBe(401);
    process.env["ASAAS_WEBHOOK_SECRET"] = "asaas-tok-1";
    expect(
      (await post({ request: req(url, "POST", { "asaas-access-token": "asaas-tok-2" }) })).status,
    ).toBe(401);
    expect((await post({ request: req(url, "POST") })).status).toBe(401);
    expect(work.asaas).not.toHaveBeenCalled();
    expect(
      (await post({ request: req(url, "POST", { "asaas-access-token": "asaas-tok-1" }) })).status,
    ).toBe(200);
    expect(work.asaas).toHaveBeenCalledTimes(1);
  });
});

describe("/api/public/version com limite de taxa", () => {
  const get = handler(VersionRoute, "GET");
  const call = (ip: string) =>
    get({ request: req("/api/public/version", "GET", { "cf-connecting-ip": ip }) });

  it("120 chamadas por minuto passam; a 121ª responde 429", async () => {
    for (let i = 0; i < 120; i++) {
      const res = await call("203.0.113.7");
      expect(res.status).toBe(200);
    }
    expect(await (await call("203.0.113.7")).json()).toEqual({
      error: "Muitas requisições. Tente novamente em instantes.",
    });
    expect((await call("203.0.113.7")).status).toBe(429);
  });

  it("o limite é por IP e a janela reabre depois de 1 minuto", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));
    for (let i = 0; i < 120; i++) await call("203.0.113.8");
    expect((await call("203.0.113.8")).status).toBe(429);
    expect((await call("203.0.113.9")).status).toBe(200);
    vi.setSystemTime(new Date("2026-12-08T12:01:00.001Z"));
    const res = await call("203.0.113.8");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ buildId: "build-teste" });
    expect(res.headers.get("cache-control")).toContain("no-store");
  });
});

describe("expurgo de memória do limitador público", () => {
  it("o limiar de expurgo é 2.000 chaves", () => {
    expect(PUBLIC_RATE_PURGE_AT).toBe(2_000);
  });

  it("ao atingir o limiar, janelas vencidas saem e as vivas ficam", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));
    // 1.500 chaves de janela curta (vencem em 1 s) e 500 de janela longa (1 h).
    for (let i = 0; i < 1_500; i++) allowPublicRate(`curta:${i}`, 5, 1_000);
    for (let i = 0; i < 500; i++) allowPublicRate(`longa:${i}`, 5, 3_600_000);
    expect(__publicRateBucketCountForTests()).toBe(2_000);

    vi.setSystemTime(new Date("2026-12-08T12:00:05Z"));
    allowPublicRate("nova", 5, 60_000);
    // 1.500 vencidas expurgadas; ficam as 500 vivas + a nova.
    expect(__publicRateBucketCountForTests()).toBe(501);
    // As vivas continuam contando (a 6ª chamada estoura o máximo de 5).
    for (let i = 0; i < 4; i++) expect(allowPublicRate("longa:0", 5, 3_600_000)).toBe(true);
    expect(allowPublicRate("longa:0", 5, 3_600_000)).toBe(false);
  });

  it("abaixo do limiar nada é varrido (chaves vencidas só são reaproveitadas)", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));
    for (let i = 0; i < 100; i++) allowPublicRate(`k:${i}`, 1, 1_000);
    vi.setSystemTime(new Date("2026-12-08T12:00:05Z"));
    allowPublicRate("outra", 1, 1_000);
    expect(__publicRateBucketCountForTests()).toBe(101);
    // Chave vencida volta a valer como janela nova.
    expect(allowPublicRate("k:0", 1, 1_000)).toBe(true);
    expect(allowPublicRate("k:0", 1, 1_000)).toBe(false);
  });

  it("com muitas chaves vivas, o mapa não passa do que realmente está em uso", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-08T12:00:00Z"));
    for (let i = 0; i < 5_000; i++) {
      vi.setSystemTime(new Date(Date.parse("2026-12-08T12:00:00Z") + i * 10));
      allowPublicRate(`ip:${i}`, 30, 1_000); // cada janela dura 1 s = 100 chaves vivas por vez
    }
    expect(__publicRateBucketCountForTests()).toBeLessThanOrEqual(PUBLIC_RATE_PURGE_AT);
  });
});

describe("ClickSign e Malvo usam o safeEqual canônico", () => {
  it.each([["src/routes/api/public/clicksign-webhook.ts"], ["src/lib/malvo.server.ts"]])(
    "%s importa safeEqual de @/lib/cron-auth.server e não tem cópia local",
    (file) => {
      const src = readFileSync(resolve(process.cwd(), file), "utf8");
      expect(src).toMatch(/import \{ safeEqual \} from "@\/lib\/cron-auth\.server"/);
      expect(src).not.toMatch(/function safeEqual/);
      expect(src).not.toMatch(/timingSafeEqual/);
    },
  );

  it("nenhuma rota pública nem integração mantém safeEqual próprio", () => {
    const files = [
      ...readdirSync(resolve(process.cwd(), "src/routes/api/public")).map(
        (f) => `src/routes/api/public/${f}`,
      ),
      "src/lib/malvo.server.ts",
      "src/lib/asaas.server.ts",
    ].filter((f) => /\.tsx?$/.test(f));
    const offenders = files.filter((f) =>
      /function safeEqual/.test(readFileSync(resolve(process.cwd(), f), "utf8")),
    );
    expect(offenders).toEqual([]);
  });
});

describe("webhook da ClickSign", () => {
  const OWNER = "a0000000-0000-4000-8000-000000000001";
  const post = handler(ClicksignRoute, "POST");
  const body = "nao-e-json"; // assinatura certa chega até o parse e devolve 400
  const sign = (b: string, secret = "ck-segredo-da-conta") =>
    createHmac("sha256", secret).update(b).digest("hex");
  const call = (hmac: string | null, owner = OWNER) =>
    post({
      request: req(
        `/api/public/clicksign-webhook?o=${owner}`,
        "POST",
        hmac === null ? {} : { "content-hmac": hmac },
        body,
      ),
    });

  beforeEach(() => {
    clicksign.secret = "ck-segredo-da-conta";
    eq.calls.length = 0;
  });

  it("assinatura certa (com ou sem prefixo sha256=) passa pela verificação", async () => {
    expect((await call(sign(body))).status).toBe(400);
    expect((await call(`sha256=${sign(body)}`)).status).toBe(400);
    expect(clicksign.audit).not.toHaveBeenCalled();
  });

  it("comprimento diferente e conteúdo errado são recusados da mesma forma, pelo safeEqual", async () => {
    const good = sign(body);
    const cases = {
      curta: good.slice(0, 32),
      longa: `${good}00`,
      "mesmo tamanho, 1 caractere": `${good.slice(0, -1)}${good.endsWith("0") ? "1" : "0"}`,
      "outro segredo": sign(body, "outro"),
    };
    const statuses: number[] = [];
    const bodies: string[] = [];
    for (const [nome, hmac] of Object.entries(cases)) {
      eq.calls.length = 0;
      const res = await call(hmac);
      statuses.push(res.status);
      bodies.push(await res.text());
      // Toda recusa compara pelo safeEqual (nenhum atalho por tamanho antes dele).
      expect(eq.calls, nome).toEqual([[hmac, good]]);
    }
    expect(new Set(statuses)).toEqual(new Set([401]));
    expect(new Set(bodies)).toEqual(new Set(["Invalid signature"]));
    expect(clicksign.audit).toHaveBeenCalledTimes(4);
  });

  it("sem cabeçalho, sem segredo da conta ou conta inválida: 401", async () => {
    expect((await call(null)).status).toBe(401);
    clicksign.secret = null;
    expect((await call(sign(body))).status).toBe(401);
    expect((await call(sign(body), "nao-uuid")).status).toBe(401);
  });
});

describe("assinatura do Malvo", () => {
  const T = 1_700_000_000;
  const body = '{"type":"item.updated"}';
  const sign = (secret: string) =>
    createHmac("sha256", secret).update(`${T}.${body}`).digest("hex");

  beforeEach(() => {
    eq.calls.length = 0;
  });

  it("assinatura certa passa; com rotação de segredo também", async () => {
    const good = sign("whsec_certo");
    expect(await verifyMalvoSignature(body, `t=${T},v1=${good}`, ["whsec_certo"], T)).toBe(true);
    expect(
      await verifyMalvoSignature(body, `t=${T},v1=${good}`, ["whsec_velho", "whsec_certo"], T),
    ).toBe(true);
  });

  it("comprimento diferente e conteúdo errado são recusados, sempre pelo safeEqual", async () => {
    const good = sign("whsec_certo");
    for (const sig of [
      good.slice(0, 20),
      `${good}ab`,
      `${good.slice(0, -1)}${good.endsWith("0") ? "1" : "0"}`,
      sign("whsec_outro"),
    ]) {
      eq.calls.length = 0;
      expect(await verifyMalvoSignature(body, `t=${T},v1=${sig}`, ["whsec_certo"], T)).toBe(false);
      expect(eq.calls).toEqual([[sig, good]]);
    }
  });
});
