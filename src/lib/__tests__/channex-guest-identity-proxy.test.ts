/**
 * Identificador do hóspede pelo proxy da Channex (01/12/2026): desde 16/11 a reserva chega com o payload bruto
 * mascarado, e o `guest_id` do Airbnb passou a vir só pela leitura `reservations/<código>` do proxy.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  ensureReservationGuestId,
  fetchAirbnbGuestIdViaProxy,
  GUEST_ID_ABSENT_RETRY_MS,
  GUEST_ID_ERROR_RETRY_MS,
  GUEST_LOOKUP_VERSION,
  guestIdFromProxyResponse,
  guestPhoneDigits,
  keepKnownGuestId,
  repairMissingGuestIds,
} from "@/lib/channex-guest-identity.server";

const CHANNEL = "0f6c2a55-1b7e-4c11-9a3e-2d4f5b6c7d8e";
const NOW = Date.parse("2026-12-01T12:00:00Z");

function okResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

beforeEach(() => {
  process.env["CHANNEX_API_KEY"] = "chave-teste";
});
afterEach(() => {
  delete process.env["CHANNEX_API_KEY"];
});

describe("leitura da resposta do proxy", () => {
  it.each([
    [{ data: { reservation: { guest_id: 313538293 } } }, "airbnb:313538293"],
    [{ data: { data: { reservation: { guest_id: "313538293" } } } }, "airbnb:313538293"],
    [{ reservation: { guest_id: 42 } }, "airbnb:42"],
  ])("guest_id oficial ⇒ found (%#)", (body, id) => {
    expect(guestIdFromProxyResponse(body)).toMatchObject({ kind: "found", otaGuestId: id, phone: null });
  });
  it("reserva sem guest_id ⇒ absent; erro ou formato desconhecido ⇒ error", () => {
    expect(
      guestIdFromProxyResponse({ data: { reservation: { confirmation_code: "HMX" } } }),
    ).toEqual({ kind: "absent", phone: null, fields: ["confirmation_code"], temporaryPhone: null, reservation: { confirmation_code: "HMX" } });
    expect(guestIdFromProxyResponse({ data: { reservation: { guest_id: -1 } } })).toMatchObject({
      kind: "absent",
    });
    expect(guestIdFromProxyResponse({ errors: [{ title: "x" }] })).toEqual({ kind: "error" });
    expect(guestIdFromProxyResponse({ data: { error: "nope" } })).toEqual({ kind: "error" });
    expect(guestIdFromProxyResponse({ data: {} })).toEqual({ kind: "error" });
    expect(guestIdFromProxyResponse(null)).toEqual({ kind: "error" });
  });
});

describe("telefone do hóspede e nomes dos campos (01/12/2026)", () => {
  const res = (reservation: Record<string, unknown>) =>
    guestIdFromProxyResponse({
      data: { reservation: { guest_id: 5, has_temporary_phone_numbers: false, ...reservation } },
    });
  it("campo real do Airbnb: guest_phone_numbers (lista), número definitivo", () => {
    expect(res({ guest_phone_numbers: ["+55 45 99876-5432", "+1 415 555 0100"] })).toMatchObject({
      phone: "5545998765432",
      temporaryPhone: false,
    });
    expect(res({ guest_phone_numbers: [{ number: "+55 45 99876-5432" }] })).toMatchObject({ phone: "5545998765432" });
    expect(res({ guest_phone_numbers: [] })).toMatchObject({ phone: null });
  });
  it("número TEMPORÁRIO do Airbnb ou sem a marca ⇒ nenhum telefone (pode ser de repasse e reaproveitado)", () => {
    expect(res({ guest_phone_numbers: ["+55 45 99876-5432"], has_temporary_phone_numbers: true })).toMatchObject({
      phone: null,
      temporaryPhone: true,
    });
    expect(
      guestIdFromProxyResponse({ data: { reservation: { guest_id: 5, guest_phone_numbers: ["+55 45 99876-5432"] } } }),
    ).toMatchObject({ phone: null, temporaryPhone: null });
  });
  it("telefone só de campo do próprio hóspede, em dígitos", () => {
    expect(res({ guest_phone: "+55 (45) 99876-5432" })).toMatchObject({ phone: "5545998765432" });
    expect(res({ guest_phone_number: "0055 45 99876 5432" })).toMatchObject({ phone: "5545998765432" });
    expect(res({ guest: { phone: "+1 415 555 0100" } })).toMatchObject({ phone: "14155550100" });
    expect(res({ guest_details: { phone_number: 5545998765432 } })).toMatchObject({ phone: "5545998765432" });
  });
  it("phone solto da reserva (pode ser de outra pessoa), mascarado ou curto ⇒ sem telefone", () => {
    expect(res({ phone: "+55 45 99876-5432" })).toMatchObject({ phone: null });
    expect(res({ host: { phone: "+55 45 99876-5432" } })).toMatchObject({ phone: null });
    expect(res({ guest_phone: "+55 45 9****-5432" })).toMatchObject({ phone: null });
    expect(res({ guest_phone: "1234" })).toMatchObject({ phone: null });
    expect(guestPhoneDigits("xxx-xxx")).toBeNull();
  });
  it("nomes dos campos (1º nível e um nível dentro de objetos), nunca valores", () => {
    const out = res({ guest_phone: "+55 45 99876-5432", guest: { first_name: "Ana", phone: "x" }, list: [1] });
    expect(out).toMatchObject({
      fields: ["guest", "guest.first_name", "guest.phone", "guest_id", "guest_phone", "has_temporary_phone_numbers", "list"],
    });
    expect(JSON.stringify((out as { fields: string[] }).fields)).not.toContain("Ana");
  });
});

describe("chamada ao proxy", () => {
  it("POST no canal da reserva com endpoint reservations/<código> e método get; só o guest_id sai", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return okResponse({
        data: { reservation: { guest_id: 313538293, guest: { phone: "+55..." } } },
      });
    }) as unknown as typeof fetch;
    expect(await fetchAirbnbGuestIdViaProxy(CHANNEL, "hmabc12345", fetchImpl)).toMatchObject({
      kind: "found",
      otaGuestId: "airbnb:313538293",
      phone: null, // "+55..." não é telefone válido
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(
      `https://app.channex.io/api/v1/channels/${CHANNEL}/action/api_proxy`,
    );
    expect(calls[0]!.init.method).toBe("POST");
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      request: { endpoint: "reservations/HMABC12345", method: "get" },
    });
    expect((calls[0]!.init.headers as Record<string, string>)["user-api-key"]).toBe("chave-teste");
  });
  it("canal ou código inválido ⇒ absent sem ir à rede; sem chave ⇒ error sem ir à rede", async () => {
    let n = 0;
    const fetchImpl = (async () => (n++, okResponse({}))) as unknown as typeof fetch;
    expect(await fetchAirbnbGuestIdViaProxy("canal", "HMABC12345", fetchImpl)).toEqual({
      kind: "absent",
    });
    expect(await fetchAirbnbGuestIdViaProxy(CHANNEL, "1234567", fetchImpl)).toEqual({
      kind: "absent",
    });
    expect(await fetchAirbnbGuestIdViaProxy(CHANNEL, "HM../../x", fetchImpl)).toEqual({
      kind: "absent",
    });
    delete process.env["CHANNEX_API_KEY"];
    expect(await fetchAirbnbGuestIdViaProxy(CHANNEL, "HMABC12345", fetchImpl)).toEqual({
      kind: "error",
    });
    expect(n).toBe(0);
  });
  it("404 ⇒ absent; 5xx, rede e corpo inválido ⇒ error (nunca lança)", async () => {
    const f = (r: () => Promise<Response>) => r as unknown as typeof fetch;
    expect(
      await fetchAirbnbGuestIdViaProxy(
        CHANNEL,
        "HMABC12345",
        f(async () => okResponse({}, 404)),
      ),
    ).toEqual({ kind: "absent" });
    expect(
      await fetchAirbnbGuestIdViaProxy(
        CHANNEL,
        "HMABC12345",
        f(async () => okResponse({}, 502)),
      ),
    ).toEqual({ kind: "error" });
    expect(
      await fetchAirbnbGuestIdViaProxy(
        CHANNEL,
        "HMABC12345",
        f(async () => {
          throw new Error("rede");
        }),
      ),
    ).toEqual({ kind: "error" });
    expect(
      await fetchAirbnbGuestIdViaProxy(
        CHANNEL,
        "HMABC12345",
        f(async () => new Response("<html>", { status: 200 })),
      ),
    ).toEqual({ kind: "error" });
  });
});

describe("revisão mascarada não apaga o identificador conhecido", () => {
  it("mantém o identificador e o registro da busca anteriores; o novo, quando vem, prevalece", () => {
    const prev = {
      ota_guest_id: "airbnb:1",
      ota_guest_lookup: { at: "2026-12-01T00:00:00Z", result: "found" },
    };
    expect(keepKnownGuestId({ code: "HM1", ota_guest_id: null }, prev)).toEqual({
      code: "HM1",
      ...prev,
    });
    expect(keepKnownGuestId({ code: "HM1", ota_guest_id: "airbnb:2" }, prev)).toEqual({
      code: "HM1",
      ota_guest_id: "airbnb:2",
      ota_guest_lookup: prev.ota_guest_lookup,
    });
    expect(keepKnownGuestId({ code: "HM1", ota_guest_id: null }, null)).toEqual({
      code: "HM1",
      ota_guest_id: null,
    });
  });
  it("revisão sem telefone (mascarada) não apaga o telefone já conhecido; telefone novo prevalece", () => {
    const prev = { ota_guest_id: "airbnb:1", phones: ["5545998765432"] };
    expect(keepKnownGuestId({ ota_guest_id: null, phones: [] }, prev)).toMatchObject({
      ota_guest_id: "airbnb:1",
      phones: ["5545998765432"],
    });
    expect(keepKnownGuestId({ ota_guest_id: null, phones: ["5511999990000"] }, prev)).toMatchObject({
      phones: ["5511999990000"],
    });
  });
});

/** Banco falso: uma tabela de reservas com o mínimo que o módulo usa. */
function fakeDb(rows: Array<Record<string, unknown>>) {
  const updates: Array<{ id: string; guest_contacts: Record<string, unknown> }> = [];
  const admin = {
    from(table: string) {
      expect(table).toBe("property_reservations");
      const filters: Array<(r: Record<string, unknown>) => boolean> = [];
      let patch: Record<string, unknown> | null = null;
      const jsonNull = (col: string) => (r: Record<string, unknown>) => {
        const [c, k] = col.split("->>");
        const v = (r[c!] as Record<string, unknown> | null)?.[k!];
        return v === null || v === undefined;
      };
      const q = {
        select: () => q,
        update: (p: Record<string, unknown>) => ((patch = p), q),
        eq: (c: string, v: unknown) =>
          (filters.push((r) =>
            c.includes("->>")
              ? (r[c.split("->>")[0]!] as Record<string, unknown> | null)?.[c.split("->>")[1]!] === v
              : r[c] === v,
          ),
          q),
        // única expressão usada pelo reparo: sem identificador OU leitura de versão anterior
        or: () =>
          (filters.push((r) => {
            const g = (r["guest_contacts"] ?? {}) as Record<string, unknown>;
            const l = g["ota_guest_lookup"] as Record<string, unknown> | undefined;
            return !g["ota_guest_id"] || !l || Number(l["v"] ?? 0) < GUEST_LOOKUP_VERSION;
          }),
          q),
        ilike: (c: string) => (filters.push((r) => /airbnb/i.test(String(r[c] ?? ""))), q),
        is: (c: string) => (filters.push(jsonNull(c)), q),
        not: (c: string) => (filters.push((r) => !jsonNull(c)(r)), q),
        order: () => q,
        limit: async () => ({ data: rows.filter((r) => filters.every((f) => f(r))), error: null }),
        maybeSingle: async () => ({
          data: rows.find((r) => filters.every((f) => f(r))) ?? null,
          error: null,
        }),
        then(resolve: (v: unknown) => void) {
          // update(...).eq(...).is(...) é aguardado direto
          const hit = rows.filter((r) => filters.every((f) => f(r)));
          for (const r of hit) {
            Object.assign(r, patch);
            updates.push({
              id: String(r["id"]),
              guest_contacts: r["guest_contacts"] as Record<string, unknown>,
            });
          }
          resolve({ error: null });
        },
      };
      return q;
    },
  };
  return { admin, updates };
}

const reservation = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: "r1",
  source: "channex",
  ota_name: "AirBNB",
  created_at: "2026-11-20T00:00:00Z",
  guest_contacts: { code: "HMABC12345", names: ["Ana"], ota_guest_id: null },
  raw_payload: { channel_id: CHANNEL, raw_message: "***" },
  ...over,
});
const proxyReturning = (body: unknown, status = 200) => {
  const calls: string[] = [];
  const fetchImpl = (async (_u: string, init: RequestInit) => {
    calls.push(String(init.body));
    return okResponse(body, status);
  }) as unknown as typeof fetch;
  return { fetchImpl, calls };
};

describe("garante o identificador de uma reserva", () => {
  it("busca, grava em guest_contacts sem tocar nos outros campos e registra a busca", async () => {
    const row = reservation();
    const { admin } = fakeDb([row]);
    const { fetchImpl } = proxyReturning({ data: { reservation: { guest_id: 313538293 } } });
    expect(await ensureReservationGuestId(admin, "r1", { fetchImpl, nowMs: NOW })).toMatchObject({
      kind: "found",
      otaGuestId: "airbnb:313538293",
    });
    expect(row.guest_contacts).toEqual({
      code: "HMABC12345",
      names: ["Ana"],
      ota_guest_id: "airbnb:313538293",
      ota_guest_lookup: {
        at: new Date(NOW).toISOString(),
        result: "found",
        v: GUEST_LOOKUP_VERSION,
        fields: ["guest_id"],
      },
    });
  });
  it("telefone do hóspede na resposta ⇒ gravado em phones na MESMA leitura (sem chamada extra)", async () => {
    const row = reservation();
    const { admin } = fakeDb([row]);
    const { fetchImpl, calls } = proxyReturning({
      data: { reservation: { guest_id: 8, guest_phone_numbers: ["+55 45 99876-5432"], has_temporary_phone_numbers: false } },
    });
    await ensureReservationGuestId(admin, "r1", { fetchImpl, nowMs: NOW });
    expect(calls).toHaveLength(1);
    expect(row.guest_contacts).toMatchObject({
      ota_guest_id: "airbnb:8",
      phones: ["5545998765432"],
      ota_guest_lookup: { temp_phone: false },
    });
  });
  it("reserva com identificador mas sem telefone (leitura antiga) é lida UMA vez para buscar o telefone", async () => {
    const row = reservation({
      guest_contacts: {
        code: "HMABC12345",
        ota_guest_id: "airbnb:8",
        ota_guest_lookup: { at: new Date(NOW - 60_000).toISOString(), result: "found" },
      },
    });
    const { admin } = fakeDb([row]);
    const { fetchImpl, calls } = proxyReturning({
      data: { reservation: { guest_id: 8, guest_phone_numbers: ["+55 45 99876-5432"], has_temporary_phone_numbers: false } },
    });
    expect(await ensureReservationGuestId(admin, "r1", { fetchImpl, nowMs: NOW })).toMatchObject({
      kind: "found",
      otaGuestId: "airbnb:8",
    });
    expect(row.guest_contacts).toMatchObject({
      ota_guest_id: "airbnb:8",
      phones: ["5545998765432"],
      ota_guest_lookup: { v: GUEST_LOOKUP_VERSION, result: "found" },
    });
    await ensureReservationGuestId(admin, "r1", { fetchImpl, nowMs: NOW + 1000 });
    expect(calls).toHaveLength(1);
  });
  it("sem telefone na resposta: lida uma vez na versão atual e não repete; identificador nunca é trocado", async () => {
    const row = reservation({ guest_contacts: { code: "HMABC12345", ota_guest_id: "airbnb:8" } });
    const { admin } = fakeDb([row]);
    const { fetchImpl, calls } = proxyReturning({ data: { reservation: { guest_id: 999 } } });
    expect((await ensureReservationGuestId(admin, "r1", { fetchImpl, nowMs: NOW })).kind).toBe("found");
    await ensureReservationGuestId(admin, "r1", { fetchImpl, nowMs: NOW + 1000 });
    expect(calls).toHaveLength(1);
    expect(row.guest_contacts).toMatchObject({ ota_guest_id: "airbnb:8" });
    expect((row.guest_contacts as Record<string, unknown>)["phones"]).toBeUndefined();
  });
  it("carga do histórico (`{ attributes }`) também tem canal e OTA", async () => {
    const row = reservation({
      ota_name: null,
      raw_payload: {
        id: "b1",
        type: "booking",
        attributes: { channel_id: CHANNEL, ota_name: "AirBNB" },
      },
    });
    const { admin } = fakeDb([row]);
    const { fetchImpl } = proxyReturning({ data: { reservation: { guest_id: 7 } } });
    expect((await ensureReservationGuestId(admin, "r1", { fetchImpl, nowMs: NOW })).kind).toBe(
      "found",
    );
  });
  it("já tem identificador e telefone, não é do Airbnb ou não é da Channex ⇒ não chama o proxy", async () => {
    for (const row of [
      reservation({
        guest_contacts: { code: "HMABC12345", ota_guest_id: "airbnb:9", phones: ["5545998765432"] },
      }),
      reservation({
        ota_name: "Booking.com",
        raw_payload: { channel_id: CHANNEL, ota_name: "Booking.com" },
      }),
      reservation({ source: "manual" }),
    ]) {
      const { admin } = fakeDb([row]);
      const { fetchImpl, calls } = proxyReturning({});
      await ensureReservationGuestId(admin, "r1", { fetchImpl, nowMs: NOW });
      expect(calls).toHaveLength(0);
    }
  });
  it("busca recente não se repete: sem identificador espera 7 dias; instabilidade espera 1 hora", async () => {
    for (const [result, wait] of [
      ["absent", GUEST_ID_ABSENT_RETRY_MS],
      ["error", GUEST_ID_ERROR_RETRY_MS],
    ] as const) {
      const row = reservation({
        guest_contacts: {
          code: "HMABC12345",
          ota_guest_id: null,
          ota_guest_lookup: {
            at: new Date(NOW - wait + 1000).toISOString(),
            result,
            v: GUEST_LOOKUP_VERSION,
          },
        },
      });
      const { admin } = fakeDb([row]);
      const { fetchImpl, calls } = proxyReturning({ data: { reservation: { guest_id: 1 } } });
      expect((await ensureReservationGuestId(admin, "r1", { fetchImpl, nowMs: NOW })).kind).toBe(
        result,
      );
      expect(calls).toHaveLength(0);
      expect(
        (await ensureReservationGuestId(admin, "r1", { fetchImpl, nowMs: NOW + 2000 })).kind,
      ).toBe("found");
      expect(calls).toHaveLength(1);
    }
  });
  it("instabilidade fica registrada como error e a reserva continua sem identificador", async () => {
    const row = reservation();
    const { admin } = fakeDb([row]);
    const { fetchImpl } = proxyReturning({}, 503);
    expect((await ensureReservationGuestId(admin, "r1", { fetchImpl, nowMs: NOW })).kind).toBe(
      "error",
    );
    expect(row.guest_contacts).toMatchObject({
      ota_guest_id: null,
      ota_guest_lookup: { result: "error" },
    });
  });
});

describe("100% da reserva do Airbnb (01/12/2026)", () => {
  it("guarda a reserva bruta e grava fatos do Dossiê classificados; senha e repasse vão só ao restrito", async () => {
    const row = reservation();
    const { admin } = fakeDb([row]);
    const { fetchImpl } = proxyReturning({
      data: {
        reservation: {
          guest_id: 8,
          confirmation_code: "HMABC12345",
          guest_details: { number_of_adults: 2, number_of_pets: 1 },
          check_in_datetime: "2026-12-10T15:00:00-03:00",
          estimated_flight_number: "G3 1450",
          suggested_door_code: "4321",
          payout_amount: 380,
        },
      },
    });
    await ensureReservationGuestId(admin, "r1", { fetchImpl, nowMs: NOW });
    expect(row["ota_reservation"]).toMatchObject({ suggested_door_code: "4321", payout_amount: 380 });
    expect(row["ota_reservation_at"]).toBe(new Date(NOW).toISOString());
    const facts = row["ota_reservation_facts"] as { facts: Array<{ key: string; value: string }>; occupancy: unknown };
    expect(facts.facts.map((f) => f.key)).toEqual(expect.arrayContaining(["extra_check_in_datetime", "extra_estimated_flight_number"]));
    expect(JSON.stringify(facts)).not.toContain("4321");
    expect(JSON.stringify(facts)).not.toContain("380");
    expect(facts.occupancy).toMatchObject({ adults: 2, pets: 1 });
    expect(row["ota_reservation_restricted"]).toMatchObject({
      credential: { "airbnb.suggested_door_code": "4321" },
      financial: { "airbnb.payout_amount": 380 },
    });
  });
  it("instabilidade do proxy: os fatos são refeitos com a última reserva do Airbnb já guardada", async () => {
    const row = reservation({ ota_reservation: { guest_id: 8, status_type: "accept" } });
    const { admin } = fakeDb([row]);
    const { fetchImpl } = proxyReturning({}, 503);
    await ensureReservationGuestId(admin, "r1", { fetchImpl, nowMs: NOW, force: true });
    const facts = row["ota_reservation_facts"] as { facts: Array<{ key: string }> };
    expect(facts.facts.map((f) => f.key)).toContain("extra_status_type");
    expect(row["ota_reservation"]).toEqual({ guest_id: 8, status_type: "accept" });
  });
});

describe("reparo contínuo", () => {
  it("completa as reservas sem identificador, até o limite, ignorando as que têm busca recente", async () => {
    const rows = Array.from({ length: 14 }, (_, i) =>
      reservation({
        id: `r${i}`,
        guest_contacts: { code: `HMABC1234${i % 10}${i}`, ota_guest_id: null },
      }),
    );
    rows[0]!.guest_contacts = {
      code: "HMABC12340",
      ota_guest_id: null,
      ota_guest_lookup: { at: new Date(NOW).toISOString(), result: "absent", v: GUEST_LOOKUP_VERSION },
    };
    rows[1]!.guest_contacts = {
      code: "HMABC12341",
      ota_guest_id: "airbnb:1",
      ota_guest_lookup: { at: new Date(NOW).toISOString(), result: "found", v: GUEST_LOOKUP_VERSION },
    };
    const { admin } = fakeDb(rows);
    const { fetchImpl, calls } = proxyReturning({ data: { reservation: { guest_id: 99 } } });
    const out = await repairMissingGuestIds(admin, { limit: 10, fetchImpl, nowMs: NOW });
    expect(out).toEqual({ checked: 10, found: 10, absent: 0, errors: 0 });
    expect(calls).toHaveLength(10);
    const again = await repairMissingGuestIds(admin, { limit: 10, fetchImpl, nowMs: NOW });
    expect(again.checked).toBe(2);
  });
  it("nada a reparar ⇒ nenhuma chamada à Channex", async () => {
    const { admin } = fakeDb([
      reservation({ guest_contacts: { code: "HMABC12345", ota_guest_id: "airbnb:1", phones: ["5545998765432"] } }),
      reservation({
        id: "r2",
        guest_contacts: {
          code: "HMABC12346",
          ota_guest_id: "airbnb:2",
          ota_guest_lookup: { at: new Date(NOW).toISOString(), result: "found", v: GUEST_LOOKUP_VERSION },
        },
      }),
    ]);
    const { fetchImpl, calls } = proxyReturning({});
    expect(await repairMissingGuestIds(admin, { fetchImpl, nowMs: NOW })).toEqual({
      checked: 0,
      found: 0,
      absent: 0,
      errors: 0,
    });
    expect(calls).toHaveLength(0);
  });
});
