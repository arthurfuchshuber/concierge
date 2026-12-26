// @vitest-environment node
/**
 * Regra do titular (26/12/2026): o guia e as funções dele só respondem a quem conferiu o código de uma reserva ativa,
 * sem "não compareceu". Banco em memória e comprovantes assinados de verdade; prova os dois lados: o hóspede com
 * reserva ativa usa tudo, e os demais não recebem nada.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ tables: {} as Record<string, Array<Record<string, unknown>>>, cookies: {} as Record<string, string>, preview: null as string | null }));

vi.mock("@tanstack/react-start", () => {
  const chain = { middleware: () => chain, inputValidator: () => chain, handler: (fn: unknown) => fn };
  return { createServerFn: () => chain, createServerOnlyFn: <T,>(fn: T) => fn, createMiddleware: () => ({ server: () => ({}) }) };
});
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (o: unknown) => ({ options: o }) }));
vi.mock("@tanstack/react-start/server", () => ({
  getRequest: () => new Request("https://app.test/"), getRequestIP: () => "203.0.113.7", getRequestHeader: () => "teste",
  getCookie: (n: string) => h.cookies[n], setCookie: (n: string, v: string) => void (h.cookies[n] = v), setResponseHeader: () => undefined,
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/guide-preview.server", () => ({ issueGuidePreviewProof: async (_s: string, t: string | null) => (t && t === h.preview ? {} : null) }));
vi.mock("@/lib/weather-provider.server", () => ({
  getWeatherNow: async () => ({ tempC: 25, code: 0, observedAt: "2026-12-26T15:00:00Z" }), getWeatherDays: async () => [],
}));
vi.mock("@/integrations/supabase/client.server", () => {
  const from = (table: string) => {
    const rows = (h.tables[table] ??= []);
    const filters: Array<(r: Row) => boolean> = [];
    let write: (() => Row[]) | null = null;
    const run = () => ({ data: structuredClone(write ? write() : rows.filter((r) => filters.every((f) => f(r)))), error: null });
    const one = async () => ({ data: run().data[0] ?? null, error: null });
    const q: Row = {
      select: () => q, order: () => q, limit: () => q, throwOnError: () => q,
      eq: (c: string, v: unknown) => { filters.push((r) => r[c] === v); return q; },
      is: (c: string, v: unknown) => { filters.push((r) => (r[c] ?? null) === v); return q; },
      gte: (c: string, v: string) => { filters.push((r) => String(r[c]) >= v); return q; },
      in: (c: string, v: unknown[]) => { filters.push((r) => v.includes(r[c])); return q; },
      or: (expr: string) => { const code = /ilike\.([A-Z0-9]+)/.exec(expr)![1]; filters.push((r) => r["guest_hint"] === code); return q; },
      insert: (v: Row) => { write = () => { const row = { id: `${table}-${rows.length + 1}`, ...v }; rows.push(row); return [row]; }; return q; },
      upsert: (v: Row) => { write = () => { rows.push({ ...v }); return [v]; }; return q; },
      maybeSingle: one, single: one,
      then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => Promise.resolve().then(run).then(ok, no),
    };
    return q;
  };
  return { supabaseAdmin: { from, storage: { from: () => ({ upload: async () => ({ error: null }) }) } } };
});

const fn = <T,>(f: unknown) => f as (a: { data: Row }) => Promise<T>;
const call = {
  enter: fn<{ ok: boolean }>((await import("@/lib/guide-access.functions")).recordGuideAccess),
  status: fn<{ noShow: boolean; checkinDone: boolean }>((await import("@/lib/guide-access.functions")).getGuideStayStatus),
  guide: fn<{ property: Row }>((await import("@/lib/guide.functions")).getPublicGuide),
  pass: fn<{ pass: string }>((await import("@/lib/guest-pass.functions")).issueGuestPass),
  weather: fn<Row | null>((await import("@/lib/live-weather.functions")).getLiveWeather),
  news: fn<Row | null>((await import("@/lib/city-news.functions")).getCityNews),
  tip: fn<Row | null>((await import("@/lib/daily-tip.functions")).getDailyTip),
  counts: fn<{ counts: Row }>((await import("@/lib/poi-engagement.functions")).getPoiEngagementCounts),
  react: fn<{ ok: boolean }>((await import("@/lib/poi-engagement.functions")).recordPoiEngagement),
  track: fn<{ ok: boolean }>((await import("@/lib/guide-analytics.functions")).trackGuideEvent),
};
const { __resetPublicRateForTests } = await import("@/lib/public-rate-limit.server");
type Post = (a: { request: Request }) => Promise<Response>;
const routePost = (m: unknown) => (m as { options: { server: { handlers: { POST: Post } } } }).options.server.handlers.POST;
const pushPost = routePost((await import("@/routes/api/public/guest-push")).Route);
const docPost = routePost((await import("@/routes/api/public/guest-doc-upload")).Route);

const PROP = "88888888-8888-4888-8888-888888888888";
const CODE = "HMABC12345";
const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
const stay = () => h.tables["property_reservations"]![0]!;
const noShow = () => void h.tables["guest_arrival_status"]!.push({ id: "m", property_id: PROP, kind: "checkin", status: "no_show", log_id: null, reservation_id: "r1" });
const enter = (code = CODE) => call.enter({ data: { slug: "casa", guest_name: "Ana Souza", reservation_code: code, checkin_date: day(-1) } });
const issue = (code: string | null = CODE) => call.pass({ data: { slug: "casa", guestName: "Ana Souza", reservationCode: code } });
const weather = (previewToken: string | null = null) => call.weather({ data: { propertyId: PROP, previewToken } });
const news = (previewToken: string | null = null) => call.news({ data: { slug: "casa", cityKey: "foz", previewToken } });
const push = async () => (await pushPost({ request: new Request("https://app.test/", { method: "POST", body: JSON.stringify({ action: "subscribe", slug: "casa", sessionId: "sessao-da-ana-1234567", endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "a", auth: "b" } }) }) })).status;
const doc = async (pass: string) => {
  const body = new FormData();
  body.append("slug", "casa");
  body.append("file", new File(["x"], "doc.pdf", { type: "application/pdf" }));
  return (await docPost({ request: new Request("https://app.test/", { method: "POST", body, headers: { "x-guest-pass": pass } }) })).status;
};
/** Tudo que o guia responde a este navegador agora. */
const answers = async (pass: string | null) => ({
  guide: (await call.guide({ data: { slug: "casa" } })).property["identificationRequired"] === false,
  weather: (await weather()) !== null,
  news: (await news()) !== null,
  tip: (await call.tip({ data: { propertyId: PROP, lang: "pt", pass } })) !== null,
  counts: Object.keys((await call.counts({ data: { slug: "casa" } })).counts).length > 0,
  react: (await call.react({ data: { slug: "casa", poi_key: "k", poi_type: "recommendation", event_type: "share", anon_id: "navegador-ana", guest_pass: pass } })).ok,
  push: (await push()) === 200,
});
const all = (v: boolean) => ({ guide: v, weather: v, news: v, tip: v, counts: v, react: v, push: v });

beforeEach(() => {
  vi.stubEnv("GUEST_PASS_SECRET", "segredo-de-teste");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "chave-de-teste");
  vi.stubEnv("SUPABASE_URL", "https://banco.test");
  __resetPublicRateForTests();
  h.cookies = {};
  h.preview = null;
  h.tables = {
    // A trava gravada como desligada: a regra vale do mesmo jeito.
    properties: [{ id: PROP, owner_id: "dono", slug: "casa", name: "Casa", published: true, access_mode: "public", require_access_gate: false, city: "Foz", country: "Brasil", lat: -25, lng: -54 }],
    property_reservations: [{ id: "r1", property_id: PROP, source: "channex", guest_hint: CODE, status: "confirmed", checkin_date: day(-1), checkout_date: day(2), raw_summary: "Reserved" }],
    guest_arrival_status: [],
    poi_engagement_events: [{ id: "e", property_id: PROP, poi_key: "k", event_type: "view" }],
    city_daily_news: [{ city_key: "foz", date: day(0), items: [{ title: "Show", date_start: day(1), date_end: day(1), event_date: day(1), startDate: day(1), endDate: day(1) }] }],
    property_daily_tips: [-1, 0, 1].map((n) => ({ property_id: PROP, date: day(n), content: { title: "Dica" } })),
  };
});

describe("Guia do hóspede: só com reserva ativa conferida", () => {
  it("quem conferiu uma reserva ativa usa o guia inteiro", async () => {
    expect((await enter()).ok).toBe(true);
    expect(await answers((await issue()).pass)).toEqual(all(true));
  });

  it("quem não conferiu código não recebe nada, mesmo com a trava desligada no cadastro", async () => {
    expect(await answers(null)).toEqual(all(false));
    await expect(issue(null)).rejects.toThrow("Informe o código da reserva");
    await expect(issue("HMERRADO99")).rejects.toThrow("não confere");
    expect((await enter("HMERRADO99")).ok).toBe(false);
  });

  it.each([
    ["não compareceu", noShow],
    ["cancelada", () => void (stay()["status"] = "cancelled")],
    ["encerrada", () => void Object.assign(stay(), { checkin_date: day(-6), checkout_date: day(-3) })],
  ])("reserva %s: quem já tinha entrado perde tudo na hora, mesmo guardando o passe", async (_n, change) => {
    await enter();
    const { pass } = await issue();
    expect(await doc(pass)).toBe(200);
    change();
    expect(await answers(pass)).toEqual(all(false));
    expect(await doc(pass)).toBe(401);
    await expect(issue()).rejects.toThrow("não confere");
    expect((await enter()).ok).toBe(false);
  });

  it("o guia aberto ainda recebe o aviso de não compareceu, e nada além dele", async () => {
    await enter();
    const { pass } = await issue();
    const status = () => call.status({ data: { slug: "casa", guest_pass: pass, checkin_date: day(-1) } });
    expect((await status()).noShow).toBe(false);
    noShow();
    expect(await status()).toMatchObject({ noShow: true, checkinDone: false, predictedCheckinTime: null });
  });

  it("desfazer o não compareceu devolve o acesso sem novo formulário", async () => {
    await enter();
    const { pass } = await issue();
    noShow();
    expect((await answers(pass)).guide).toBe(false);
    h.tables["guest_arrival_status"] = [];
    expect(await answers(pass)).toEqual(all(true));
  });

  it("o uso do guia só é contado para quem está hospedado", async () => {
    const track = () => call.track({ data: { slug: "casa", section: "home", sessionId: "sessao-ana" } });
    await track();
    expect(h.tables["guide_section_events"] ?? []).toHaveLength(0);
    await enter();
    await track();
    expect(h.tables["guide_section_events"]).toHaveLength(1);
  });

  it("a equipe continua vendo previsão e eventos na pré-visualização assinada; token falso não", async () => {
    h.preview = "token-do-painel";
    expect(await weather("token-do-painel")).not.toBeNull();
    expect(await news("token-do-painel")).not.toBeNull();
    expect(await weather("falso")).toBeNull();
  });
});

describe("Passe guardado no aparelho", () => {
  it("é trocado quando o hóspede volta com outra reserva, quando venceu ou é do formato antigo", async () => {
    const store: Record<string, string> = {};
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => void (store[k] = v) } });
    const { ensureGuidePass } = await import("@/lib/guest-pass-client");
    const { signGuestPass } = await import("@/lib/guest-pass.server");
    const K = "ci-pass:guide:casa";
    const good = signGuestPass(`guide:${PROP}`, "Ana", 1, true, CODE);
    store[K] = good;
    expect(await ensureGuidePass("casa", { name: "Ana", code: CODE.toLowerCase() })).toBe(good);
    for (const old of [signGuestPass(`guide:${PROP}`, "Ana", 1, true, "HMOUTRA999"), signGuestPass(`guide:${PROP}`, "Ana", -1, true, CODE), signGuestPass(`guide:${PROP}`, "Ana", 1, true)]) {
      store[K] = old;
      const got = await ensureGuidePass("casa", { name: "Ana", code: CODE });
      expect(got).toBeTruthy();
      expect(got).not.toBe(old);
    }
    vi.unstubAllGlobals();
  });
});
