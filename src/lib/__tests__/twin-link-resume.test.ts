/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** RELIGAÇÃO DE GÊMEO (M3.39, A7): a queda em cada passo não deixa o par "pronto" nem o anúncio desligado para sempre. */
const h = vi.hoisted(() => ({
  link: null as any,
  plans: [] as any,
  calls: [] as string[],
  failPost: 0,
  syncOk: true as any,
  publishOk: true,
  alerts: [] as any[],
  raw: null as any,
  rawError: null as any,
  channels: [] as string[],
  cached: [] as any[],
  readError: null as Error | null,
}));

vi.mock("@/integrations/supabase/client.server", () => ({
  supabaseAdmin: {
    from: (table: string) => {
      let patch: any = null;
      let list = false;
      let before = "";
      const b: any = {
        select: () => b,
        eq: () => b,
        is: () => b,
        order: () => b,
        lt: (_k: string, v: string) => ((before = v), b),
        limit: () => ((list = true), b),
        maybeSingle: () => b,
        update: (p: any) => ((patch = p), b),
        then: (ok: any, no: any) =>
          Promise.resolve()
            .then(() => {
              if (table !== "channex_twin_links") return { data: h.raw, error: h.rawError };
              if (patch) return (Object.assign(h.link, patch), { data: null, error: null });
              const due = !h.link.last_sync_at && h.link.updated_at < before;
              return { data: list ? (due ? [{ ...h.link }] : []) : { ...h.link }, error: null };
            })
            .then(ok, no),
      };
      return b;
    },
  },
}));
vi.mock("@/lib/airbnb-lock.server", () => ({
  LockNotAcquiredError: class extends Error {},
  withAirbnbLock: (_k: string, _w: number, fn: any) => fn(),
}));
vi.mock("@/lib/channex-channel-cache.server", () => ({
  getChannelCached: async () => ({ data: { attributes: { rate_plans: h.cached } } }),
  refreshChannel: async (id: string) => {
    h.channels.push(id);
    if (h.readError) throw h.readError;
    return { attributes: { rate_plans: h.plans } };
  },
}));
vi.mock("@/lib/channex-mapping.server", () => ({
  syncTwinPair: async () => (
    h.calls.push("calendário"),
    { ok: typeof h.syncOk === "function" ? h.syncOk() : h.syncOk }
  ),
  publishListing: async () => (h.calls.push("publicar"), h.publishOk),
}));
vi.mock("@/lib/channex-messages-app.server", () => ({ syncMessagesApp: async () => undefined }));
vi.mock("@/lib/ari-alert.server", () => ({
  alertStuckSend: async (_d: any, a: any) => void h.alerts.push(a),
}));

import { linkTwinListing, resumeTwinLinks } from "@/lib/channex-twins.server";

const NOW = Date.parse("2026-12-27T00:00:00Z");
const OLD = { id: "m-velho", rate_plan_id: "antigo", settings: { listing_id: "G" } };
const NEW = { id: "m-novo", rate_plan_id: "proprio", settings: { listing_id: "G" } };
const MAIN = { id: "m-principal", rate_plan_id: "principal", settings: { listing_id: "P" } };
const again = () => linkTwinListing({ channelId: "C", primaryListingId: "P", twinListingId: "G" });
async function run<T>(p: Promise<T>): Promise<T> {
  const g = p.then(
    (v) => ({ v }),
    (e) => ({ e }),
  ) as Promise<any>;
  await vi.advanceTimersByTimeAsync(120_000);
  const r = await g;
  if ("e" in r) throw r.e;
  return r.v;
}
/** Rodadas do cron, com 3 minutos entre elas. */
async function rounds(n: number) {
  for (let i = 0; i < n; i++) {
    vi.setSystemTime(Date.now() + 3 * 60_000);
    await resumeTwinLinks();
  }
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.stubEnv("CHANNEX_API_KEY", "teste");
  vi.spyOn(console, "error").mockImplementation(() => {});
  Object.assign(h, {
    calls: [],
    failPost: 0,
    syncOk: true,
    publishOk: true,
    alerts: [],
    raw: { channex_channel_id: "C" },
    rawError: null,
    channels: [],
    cached: [],
    readError: null,
    plans: [MAIN, OLD],
  });
  h.link = {
    status: "active",
    channel_id: "C",
    property_id: "I",
    primary_listing_id: "P",
    primary_channex_property_id: "PP",
    twin_listing_id: "G",
    twin_channex_property_id: "GP",
    twin_rate_plan_id: "proprio",
    last_sync_at: null,
    last_error: null,
    created_at: new Date(NOW).toISOString(),
    updated_at: new Date(NOW).toISOString(),
  };
  vi.stubGlobal("fetch", async (_u: string, init?: any) => {
    h.calls.push(init?.method === "DELETE" ? "desligar" : "ligar");
    if (init?.method === "DELETE") h.plans = [MAIN];
    else if (h.failPost-- > 0) return new Response("fora", { status: 500 });
    else h.plans = [MAIN, NEW];
    return new Response("{}");
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("unir de novo um par que parou no meio", () => {
  it("par terminado: nada é refeito", async () => {
    h.link.last_sync_at = "2026-10-11T00:00:00Z";
    expect(await run(again())).toEqual({ alreadyLinked: true });
    expect(h.calls).toEqual([]);
  });
  it("parou antes de desligar: confere o calendário e só então religa", async () => {
    expect(await run(again())).toMatchObject({ alreadyLinked: false });
    expect(h.calls).toEqual(["calendário", "desligar", "ligar", "publicar", "calendário"]);
    expect(h.link).toMatchObject({ last_error: null, last_sync_at: expect.any(String) });
  });
  it("parou depois de desligar: só liga de novo", async () => {
    h.plans = [MAIN];
    await run(again());
    expect(h.calls).toEqual(["calendário", "ligar", "publicar", "calendário"]);
  });
  it("calendário não confirmado: o anúncio não é desligado", async () => {
    h.syncOk = false;
    await expect(run(again())).rejects.toThrow("não confirmou o calendário");
    expect(h.calls).toEqual(["calendário"]);
    expect(h.link.last_sync_at).toBeNull();
  });
  it("conta sem a lista de anúncios: nada é feito", async () => {
    h.plans = undefined;
    await expect(run(again())).rejects.toThrow("Não foi possível ler esta conta");
    expect(h.calls).toEqual([]);
  });
  it("já estava na unidade certa: termina sem publicar um anúncio que o anfitrião pode ter ocultado", async () => {
    h.plans = [MAIN, NEW];
    await run(again());
    expect(h.calls).toEqual(["calendário"]);
    expect(h.link.last_sync_at).toBeTruthy();
  });
});

describe("união nova", () => {
  /** A cópia guardada ainda mostra os dois anúncios ligados; toda chamada à plataforma fica registrada. */
  const requests: string[] = [];
  beforeEach(() => {
    requests.length = 0;
    h.link.status = "removed";
    h.cached = [MAIN, OLD];
    vi.stubGlobal("fetch", async (u: string, init?: any) => {
      requests.push(init?.method ?? "GET");
      const path = u.split("/api/v1")[1]!;
      if (path.startsWith("/channels?"))
        return new Response(JSON.stringify({ data: [{ id: "C", attributes: { channel: "AirBNB" } }] }));
      if (path.startsWith("/rate_plans/")) {
        const rel = { room_type: { data: { id: "RT" } }, property: { data: { id: "PP" } } };
        return new Response(JSON.stringify({ data: { relationships: rel } }));
      }
      if (init?.method === "POST") return new Response("fora", { status: 500 });
      return new Response(JSON.stringify({ data: {} }));
    });
  });
  const wrote = () => requests.filter((m) => m !== "GET");

  it("cópia velha com o principal, mas a conta ao vivo sem ele: erro e nada é criado", async () => {
    h.plans = [OLD];
    await expect(run(again())).rejects.toThrow("nada foi alterado");
    expect(wrote()).toEqual([]);
    expect(h.calls).toEqual([]);
  });
  it("leitura ao vivo fora do ar ou sem a lista: erro e nada é criado", async () => {
    h.readError = new Error("fora do ar");
    await expect(run(again())).rejects.toThrow("fora do ar");
    h.readError = null;
    h.plans = undefined;
    await expect(run(again())).rejects.toThrow("Não foi possível ler esta conta");
    expect(wrote()).toEqual([]);
  });
  it("principal ligado ao vivo: segue para criar a unidade do gêmeo", async () => {
    await expect(run(again())).rejects.toThrow("500"); // a criação é recusada de propósito
    expect(h.channels).toEqual(["C"]);
    expect(wrote()).toEqual(["POST"]);
  });
});

describe("conta e calendário", () => {
  it("par gravado com a conta velha: usa a atual do anúncio principal e corrige o par", async () => {
    h.raw = { channex_channel_id: "ATUAL" };
    await run(again());
    expect(new Set(h.channels)).toEqual(new Set(["ATUAL"]));
    expect(h.link).toMatchObject({ channel_id: "ATUAL", last_sync_at: expect.any(String) });
  });
  it("sem cadastro do principal e conta velha no par: não cria vínculo na conta errada", async () => {
    h.raw = null;
    h.plans = [{ id: "m-outro", rate_plan_id: "x", settings: { listing_id: "OUTRO" } }];
    await expect(run(again())).rejects.toThrow("nada foi alterado");
    expect(h.calls).toEqual([]);
    expect(h.link.last_sync_at).toBeNull();
  });
  it("principal ausente, gêmeo já na unidade certa e publicação pendente: não publica nem conclui", async () => {
    h.plans = [NEW];
    h.link.last_error = "Falta publicar o anúncio gêmeo no Airbnb. Tente de novo em 1 minuto.";
    await expect(run(again())).rejects.toThrow("nada foi alterado");
    expect(h.calls).toEqual([]);
    expect(h.link.last_sync_at).toBeNull();
    // Continua pendente: quando a conta estiver certa, a retomada publica.
    h.plans = [MAIN, NEW];
    await run(again());
    expect(h.calls).toEqual(["publicar", "calendário"]);
  });
  it("sem cadastro do principal e conta certa no par: termina a união", async () => {
    h.raw = null;
    h.plans = [MAIN];
    await run(again());
    expect(h.calls).toEqual(["calendário", "ligar", "publicar", "calendário"]);
    expect(h.link.last_sync_at).toBeTruthy();
  });
  it("sem conseguir ler a conta atual, nada é feito", async () => {
    h.rawError = { message: "banco fora" };
    await expect(run(again())).rejects.toThrow("conferir a conta");
    expect(h.calls).toEqual([]);
    expect(h.channels).toEqual([]);
  });
  it("publicado sem calendário confirmado: não termina, e a rodada seguinte só confere o calendário", async () => {
    h.syncOk = () => h.calls.filter((c) => c === "calendário").length === 1;
    await expect(run(again())).rejects.toThrow("calendário ainda não foi confirmado");
    expect(h.link.last_sync_at).toBeNull();
    h.calls = [];
    h.syncOk = true;
    await rounds(1);
    expect(h.calls).toEqual(["calendário"]);
    expect(h.link).toMatchObject({ last_error: null, last_sync_at: expect.any(String) });
  });
});

describe("retomada automática", () => {
  it("falha ao ligar: o cron liga, publica e termina", async () => {
    h.failPost = 1;
    await expect(run(again())).rejects.toThrow("500");
    expect(h.link.last_sync_at).toBeNull();
    h.calls = [];
    await rounds(3);
    expect(h.calls).toEqual(["calendário", "ligar", "publicar", "calendário"]);
    expect(h.link).toMatchObject({ last_error: null, last_sync_at: expect.any(String) });
  });
  it("um passo por rodada, sem esperar dentro do cron", async () => {
    await rounds(1);
    expect(h.calls).toEqual(["calendário", "desligar"]);
    await rounds(1);
    expect(h.calls.slice(2)).toEqual(["calendário", "ligar"]);
    await rounds(1);
    expect(h.calls.slice(4)).toEqual(["publicar", "calendário"]);
    await rounds(2);
    expect(h.calls).toHaveLength(6);
  });
  it("par mexido há pouco é da pessoa que está na tela", async () => {
    await resumeTwinLinks();
    expect(h.calls).toEqual([]);
  });
  it("publicação recusada continua pendente e avisa a equipe depois de 30 minutos", async () => {
    h.publishOk = false;
    await rounds(5);
    expect(h.alerts).toEqual([]);
    await rounds(6);
    expect(h.link.last_sync_at).toBeNull();
    expect(h.alerts[0]).toMatchObject({ key: "gemeo:G", propertyId: "I" });
    h.publishOk = true;
    await rounds(1);
    expect(h.link.last_sync_at).toBeTruthy();
  });
});
