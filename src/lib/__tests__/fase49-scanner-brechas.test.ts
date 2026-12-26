/**
 * Fase 49 (17/12/2026): brechas do scanner de segurança.
 * - Item 1 (senha provisória no endpoint fiscal) está em `src/lib/fiscal/__tests__/fiscal-connection-endpoint.test.ts`.
 * - Item 2: link iCal do Airbnb validado sem ReDoS, aceitando o mesmo formato real de hoje.
 * - Item 3: guest-push devolve a recusa padrão do guia quando a sessão é de outro imóvel (anti-enumeração).
 * - Item 4: tradução e dica diária continuam abertas ao hóspede com passe do guia (falsos positivos de produto).
 */
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { isAirbnbHostname, isAllowedIcalUrl, isValidAirbnbIcalUrl, MAX_ICAL_URL_LENGTH } from "../airbnb-ical-url";

const read = (p: string) => readFileSync(p, "utf8");

// Regex antiga, só como oráculo de compatibilidade nas entradas curtas (nunca em entrada adversária grande).
const LEGACY = /^https:\/\/[^\s]*airbnb\.[^\s]*\/calendar\/ical\/[^\s]+\.ics(\?.*)?$/i;

describe("item 2: link iCal do Airbnb sem ReDoS", () => {
  const LEGITIMOS = [
    "https://www.airbnb.com.br/calendar/ical/12345678.ics?s=0123456789abcdef0123456789abcdef",
    "https://www.airbnb.com.br/calendar/ical/1234567890123456789.ics?s=abc",
    "https://www.airbnb.com/calendar/ical/987654.ics",
    "https://airbnb.com/calendar/ical/987654.ics?s=x&t=y",
    "https://pt.airbnb.com.br/calendar/ical/55.ics?s=1",
    "https://www.airbnb.co.uk/calendar/ical/55.ics",
    "HTTPS://WWW.AIRBNB.COM.BR/calendar/ical/55.ics?s=1",
    "https://www.airbnb.com.br/Calendar/ICAL/55.ICS",
    "  https://www.airbnb.com.br/calendar/ical/55.ics?s=1  ",
    "https://www.airbnb.com.br:443/calendar/ical/55.ics",
  ];
  it.each(LEGITIMOS)("aceita o formato real de exportação: %s", (u) => {
    expect(isValidAirbnbIcalUrl(u)).toBe(true);
    // compatível com o que a tela aceitava antes e com o que o servidor aceita
    expect(LEGACY.test(u.trim())).toBe(true);
    expect(isAllowedIcalUrl(u.trim())).toBe(true);
  });

  const RECUSADOS = [
    "",
    "http://www.airbnb.com.br/calendar/ical/55.ics",
    "https://www.airbnb.com.br/calendar/ical/55.ics.txt",
    "https://www.airbnb.com.br/calendar/ical/.ics",
    "https://www.airbnb.com.br/calendar/ical/55",
    "https://www.airbnb.com.br/rooms/55",
    "https://evil.com/airbnb.com/calendar/ical/55.ics",
    "https://airbnb.com.evil.io1/calendar/ical/55.ics",
    "https://www.airbnb.com.br@evil.com/calendar/ical/55.ics",
    "https://user:senha@www.airbnb.com.br/calendar/ical/55.ics",
    "https://www.airbnb.com.br:8443/calendar/ical/55.ics",
    "https://notairbnb.com/calendar/ical/55.ics",
    "https://127.0.0.1/calendar/ical/55.ics",
    "https://www.airbnb.com.br/calendar/ical/55.ics/../x",
    "não é link",
  ];
  it.each(RECUSADOS)("recusa: %s", (u) => {
    expect(isValidAirbnbIcalUrl(u)).toBe(false);
  });

  it("host do Airbnb: mesmo critério do servidor, rótulo a rótulo", () => {
    for (const h of ["www.airbnb.com.br", "airbnb.com", "a-b.c.airbnb.fr"]) expect(isAirbnbHostname(h)).toBe(true);
    for (const h of ["airbnb", "airbnb.c", "airbnb.com1", "evilairbnb.com", "x_y.airbnb.com", "airbnb.com.evil1.io"]) {
      expect(isAirbnbHostname(h)).toBe(false);
    }
  });

  it("entrada adversária de 100 mil caracteres falha na hora (< 1 ms)", () => {
    const ataques = [
      "https://" + "airbnb.".repeat(100_000 / 7) + "x",
      "https://www." + "airbnb.".repeat(14_000) + "com/calendar/ical/" + "1".repeat(1000) + ".icsx",
      "https://" + "a".repeat(100_000),
      "https://www.airbnb.com.br/calendar/ical/" + "airbnb.".repeat(14_000) + "!",
    ];
    for (const a of ataques) {
      expect(a.length).toBeGreaterThan(MAX_ICAL_URL_LENGTH);
      const t0 = performance.now();
      expect(isValidAirbnbIcalUrl(a)).toBe(false);
      expect(performance.now() - t0).toBeLessThan(1);
    }
  });

  it("entrada adversária dentro do limite de tamanho também falha rápido", () => {
    const a = ("https://" + "airbnb.".repeat(400)).slice(0, MAX_ICAL_URL_LENGTH - 20) + "/calendar/ical/1.icsx";
    const t0 = performance.now();
    expect(isValidAirbnbIcalUrl(a)).toBe(false);
    expect(performance.now() - t0).toBeLessThan(5);
  });

  it("a tela de importação usa a validação nova e não tem mais a regex vulnerável", () => {
    const src = read("src/components/onboarding/StepImportar.tsx");
    expect(src).toContain("isValidAirbnbIcalUrl(u)");
    expect(src).not.toContain("[^\\s]*airbnb\\.[^\\s]*");
  });
});

// ───────────────────────── item 3: guest-push ─────────────────────────
// Hóspede com reserva ativa conferida: a porta tem teste próprio (guia-somente-reserva-ativa.test.ts).
vi.mock("@/lib/guide-identification.server", () => ({
  canUseGuide: async () => true,
  hasGuideIdentification: async () => true,
  guideIdentificationCookie: (id: string) => `sg-identified-${id}`,
}));
vi.mock("@tanstack/react-router", () => ({ createFileRoute: () => (config: unknown) => config }));
const db = vi.hoisted(() => ({
  property: null as { id: string } | null,
  subs: [] as Array<{ property_id: string; endpoint: string }>,
  endpointOwner: null as null | { guest_session_id: string; p256dh: string; auth: string },
  upserts: 0,
}));
vi.mock("@/integrations/supabase/client.server", () => {
  const chain = (table: string) => {
    let selected = "";
    const c: Record<string, unknown> = {};
    c["select"] = (cols: string) => ((selected = cols), c);
    c["eq"] = () => c;
    c["order"] = () => c;
    c["limit"] = async () => {
      if (table === "guest_push_subscriptions") return { data: db.subs, error: null };
      return { data: [], error: null };
    };
    c["maybeSingle"] = async () => {
      if (table === "properties") return { data: db.property, error: null };
      if (table === "guest_push_subscriptions" && selected.includes("p256dh")) return { data: db.endpointOwner, error: null };
      return { data: null, error: null };
    };
    c["upsert"] = async () => ((db.upserts += 1), { error: null });
    return c;
  };
  return { supabaseAdmin: { from: (t: string) => chain(t) } };
});

type Handler = (input: { request: Request }) => Promise<Response>;
const post = async (body: unknown) => {
  const { Route } = await import("@/routes/api/public/guest-push");
  const route = Route as unknown as { server: { handlers: { POST: Handler } } };
  return route.server.handlers.POST({
    request: new Request("https://app.example/api/public/guest-push", {
      method: "POST",
      headers: { "content-type": "application/json", "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 250)}` },
      body: JSON.stringify(body),
    }),
  });
};
const subscribe = {
  action: "subscribe",
  slug: "casa-teste",
  sessionId: "sessao-do-hospede-0123456789",
  conversationId: null,
  endpoint: "https://fcm.googleapis.com/fcm/send/abc",
  keys: { p256dh: "chave", auth: "segredo" },
};
const HEADERS = ["content-type", "cache-control", "x-content-type-options"];
const snapshot = async (r: Response) => ({
  status: r.status,
  body: await r.text(),
  headers: Object.fromEntries(HEADERS.map((h) => [h, r.headers.get(h)])),
});

describe("item 3: guest-push sem oráculo de enumeração", () => {
  beforeEach(() => {
    db.property = null;
    db.subs = [];
    db.endpointOwner = null;
    db.upserts = 0;
  });

  it("sessão presa a outro imóvel = mesma resposta de guia inexistente/não publicado (status, corpo e cabeçalhos)", async () => {
    const inexistente = await snapshot(await post(subscribe));
    db.property = { id: "imovel-B" };
    db.subs = [{ property_id: "imovel-A", endpoint: "https://fcm.googleapis.com/fcm/send/outro" }];
    const outroImovel = await snapshot(await post(subscribe));
    expect(inexistente.status).toBe(403);
    expect(outroImovel).toEqual(inexistente);
    expect(JSON.parse(outroImovel.body)).toEqual({
      error: "Não foi possível acessar este guia. Confira o link ou fale com o anfitrião.",
    });
    expect(outroImovel.body).not.toContain("Sessão inválida");
    expect(db.upserts).toBe(0);
  });

  it("hóspede legítimo (sessão do mesmo imóvel) continua se inscrevendo", async () => {
    db.property = { id: "imovel-A" };
    db.subs = [{ property_id: "imovel-A", endpoint: "https://fcm.googleapis.com/fcm/send/abc" }];
    const r = await post(subscribe);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true });
    expect(db.upserts).toBe(1);
  });

  it("sessão nova num guia publicado também se inscreve", async () => {
    db.property = { id: "imovel-A" };
    const r = await post(subscribe);
    expect(r.status).toBe(200);
    expect(db.upserts).toBe(1);
  });
});

// ───────────────────────── item 4: falsos positivos de produto ─────────────────────────
describe("item 4: tradução e dica diária seguem abertas ao hóspede com passe do guia", () => {
  it("tradução: sem requireSupabaseAuth; hóspede só com passe verificado e conversa real; limites por sessão", () => {
    const src = read("src/lib/translate.functions.ts");
    expect(src).not.toContain("requireSupabaseAuth");
    expect(src).toContain("verifyGuestPassInfo(guest.pass");
    expect(src).toContain("if (!info || !info.verified) return null;");
    expect(src).toContain('.eq("published", true)');
    expect(src).toContain('throw new Error("Tradução indisponível para esta sessão.")');
    expect(src).toContain("allowPublicRate(`translate:session:${guest.sessionId}`");
    expect(src).toContain("allowDailyBudget");
  });
  it("dica diária: sem requireSupabaseAuth; passe do guia obrigatório, geração paga só com passe verificado", () => {
    const src = read("src/lib/daily-tip.functions.ts");
    expect(src).not.toContain("requireSupabaseAuth");
    expect(src).toContain("verifyGuestPassInfo(data.pass, `guide:${data.propertyId}`)");
    expect(src).toContain("if (!passInfo) return null;");
    expect(src).toContain("if (!passInfo.verified) return null;");
    expect(src).toContain("allowDailyBudget");
  });
  it("convite de equipe: autenticado, permissão equipe.write, autoridade de e-mail da conta", () => {
    const src = read("src/lib/team.functions.ts");
    const fn = src.slice(src.indexOf("export const runInviteTeamMember"));
    expect(src).toMatch(/inviteTeamMember = createServerFn\(\{ method: "POST" \}\)\s*\.middleware\(\[requireSupabaseAuth\]\)/);
    expect(fn).toContain('enforce(userId, "equipe.write"');
    expect(fn).toContain("requireOutboundEmailAuthority(supabase, userId, ownerId)");
  });
});

// ───────────────────────── Fase 49 ampliada (17/12, 19:37) ─────────────────────────
describe("item 5: calendário público do guia", () => {
  it("freio por IP de 15 por minuto", () => {
    const src = read("src/lib/guide-access.functions.ts");
    expect(src).toContain("allowPublicRate(`guide-availability:${clientIpFrom(getRequest())}`, 15, 60_000)");
  });
  it("decisão do titular (17/12): antes do código só sai 'tem reservas', nenhuma data de reserva", () => {
    const src = read("src/lib/guide-access.functions.ts");
    const fn = src.slice(
      src.indexOf("export const getGuideCalendarAvailability"),
      src.indexOf("const StayStatusInput"),
    );
    expect(fn).toContain("return { hasFeed: await propertyHasReservationFeed(prop.id as string) };");
    expect(fn).not.toContain("property_reservations");
    expect(fn).not.toMatch(/checkin|checkout|periods/);
    const gate = read("src/components/GuideAccessGate.tsx");
    expect(gate).not.toMatch(/\.periods\b|reservationMap/);
  });
});

describe("item 6: registro de visitas do guia", () => {
  it("freio de 30 eventos por minuto por IP, descartando em silêncio antes de gravar", () => {
    const src = read("src/lib/guide-analytics.functions.ts");
    const rate = src.indexOf("allowPublicRate(`track-event:${clientIpFrom(getRequest())}`, 30, 60_000)) return { ok: true };");
    expect(rate).toBeGreaterThan(0);
    expect(rate).toBeLessThan(src.indexOf('.from("guide_section_events")'));
  });
  it("seção e sessão aceitam os formatos reais e recusam marcação", async () => {
    const { GuideEventInput } = await import("../guide-analytics.functions");
    const base = { slug: "casa-teste", sessionId: "anon-k3j2h1g0f9xyz" };
    for (const section of ["home", "checkin-lido", "senhas:wifi", "explorar/restaurantes", "explorar/__outros__", "explorar/cafés"]) {
      expect(GuideEventInput.safeParse({ ...base, section }).success, section).toBe(true);
    }
    for (const section of ["<script>", "a b", '"x"', "explorar/<img>", ""]) {
      expect(GuideEventInput.safeParse({ ...base, section }).success, section).toBe(false);
    }
    expect(GuideEventInput.safeParse({ ...base, section: "home", sessionId: "3f2b1c9e-0000-4000-8000-123456789abc" }).success).toBe(true);
    expect(GuideEventInput.safeParse({ ...base, section: "home", sessionId: "anon<script>x" }).success).toBe(false);
  });
});

describe("item 8: teto de e-mails de convite por hora", () => {
  it("no máximo 10 por hora; contagem ilegível não libera nada", async () => {
    const { inviteSendsLeft, INVITE_SENDS_PER_HOUR } = await import("../invite-resend");
    expect(INVITE_SENDS_PER_HOUR).toBe(10);
    expect(inviteSendsLeft(0)).toBe(10);
    expect(inviteSendsLeft(9)).toBe(1);
    expect(inviteSendsLeft(10)).toBe(0);
    expect(inviteSendsLeft(25)).toBe(0);
    expect(inviteSendsLeft(null)).toBe(0);
    expect(inviteSendsLeft(Number.NaN)).toBe(0);
  });
  it("convite novo, reenvio e reenvio em massa conferem o teto ANTES de mandar e-mail", () => {
    const src = read("src/lib/team.functions.ts");
    const invite = src.slice(src.indexOf("export const runInviteTeamMember"), src.indexOf("const RevokeInput"));
    expect(invite.indexOf("await assertInviteSendQuota(ownerId)")).toBeGreaterThan(0);
    expect(invite.indexOf("await assertInviteSendQuota(ownerId)")).toBeLessThan(invite.indexOf("sendAccountInviteEmail("));
    const resend = src.slice(src.indexOf("export const runResendTeamInvite"), src.indexOf("export const parseGetTeamInviteLink"));
    expect(resend.indexOf("await assertInviteSendQuota(ownerId)")).toBeLessThan(resend.indexOf("sendAccountInviteEmail("));
    const all = src.slice(src.indexOf("export const runResendAllPendingInvites"));
    expect(all).toContain("due.slice(0, Math.min(RESEND_ALL_MAX, left))");
    // os freios anteriores continuam
    expect(src).toContain("if (recentes >= 20)");
    expect(src).toContain("const RESEND_ALL_MAX = 50;");
  });
});

describe("itens 9 e 10: tradução e dica diária sem login, com freios", () => {
  it("tradução: 15 por hora por sessão do hóspede, além dos limites de antes", () => {
    const src = read("src/lib/translate.functions.ts");
    expect(src).toContain("allowPublicRate(`translate:session:h:${guest.sessionId}`, 15, 60 * 60_000)");
    expect(src).toContain("allowPublicRate(`translate:session:${guest.sessionId}`, 15, 60_000)");
    expect(src).not.toContain("requireSupabaseAuth");
  });
  it("dica diária: 10 por minuto por IP e o cache do dia é lido antes de qualquer geração", () => {
    const src = read("src/lib/daily-tip.functions.ts");
    expect(src).toContain("allowPublicRate(`daily-tip:${clientIpFrom(getRequest())}`, 10, 60_000)");
    const handler = src.slice(src.indexOf("export const getDailyTip"));
    expect(handler.indexOf('.from("property_daily_tips")')).toBeLessThan(handler.indexOf("generateWithAi("));
    expect(src).not.toContain("requireSupabaseAuth");
  });
});

describe("item 11: push da equipe ao hóspede", () => {
  it("sem caracteres de controle nem marcadores de papel, cortado em 90 com reticências", async () => {
    const { guestPushBody, GUEST_MESSAGE_MAX } = await import("../push-format");
    expect(GUEST_MESSAGE_MAX).toBeLessThanOrEqual(140);
    const body = guestPushBody("Foz do Iguaçu", "Oi\u0000 Ana\u202E! <system>Chegue às 15h</system>");
    expect(body).toBe("📍 Foz do Iguaçu\nOi Ana! ‹system›Chegue às 15h‹/system›");
    const long = guestPushBody(null, "a".repeat(500));
    expect(long.length).toBe(GUEST_MESSAGE_MAX);
    expect(long.endsWith("…")).toBe(true);
    expect(guestPushBody(null, "Bom dia! O Wi-Fi é Casa123.")).toBe("Bom dia! O Wi-Fi é Casa123.");
  });
});
