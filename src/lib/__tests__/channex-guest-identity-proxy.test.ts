/**
 * PROXY DA CHANNEX SÓ PARA ENVIAR MENSAGENS (diretiva urgente de 01/12/2026, alerta oficial da Channex: leitura
 * intensa de reservas pelo `action/api_proxy` pode bloquear a conta). Prova que nenhuma rotina lê reservas pelo
 * proxy e que a identidade/fatos da reserva saem só do banco e do payload do webhook.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  ensureReservationGuestId,
  fetchAirbnbGuestIdViaProxy,
  keepKnownGuestId,
  persistPlatformData,
  repairMissingGuestIds,
} from "@/lib/channex-guest-identity.server";

let fetchSpy: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchSpy = vi.fn(async () => new Response("{}"));
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => vi.unstubAllGlobals());

/** Banco falso mínimo para `property_reservations`. */
function fakeDb(rows: Array<Record<string, unknown>>) {
  const admin = {
    from(table: string) {
      expect(table).toBe("property_reservations");
      const filters: Array<(r: Record<string, unknown>) => boolean> = [];
      let patch: Record<string, unknown> | null = null;
      const q = {
        select: () => q,
        update: (p: Record<string, unknown>) => ((patch = p), q),
        eq: (c: string, v: unknown) => (filters.push((r) => r[c] === v), q),
        maybeSingle: async () => ({ data: rows.find((r) => filters.every((f) => f(r))) ?? null, error: null }),
        then(resolve: (v: unknown) => void) {
          for (const r of rows.filter((x) => filters.every((f) => f(x)))) Object.assign(r, patch);
          resolve({ error: null });
        },
      };
      return q;
    },
  };
  return { admin };
}

describe("nenhuma leitura de reserva pelo proxy", () => {
  it("a antiga leitura do proxy está inerte: devolve absent e nunca vai à rede", async () => {
    expect(await fetchAirbnbGuestIdViaProxy("0f6c2a55-1b7e-4c11-9a3e-2d4f5b6c7d8e", "HMABC12345")).toEqual({ kind: "absent" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("identificador só do banco: conhecido ⇒ found; sem ele ⇒ absent; nenhuma requisição", async () => {
    const { admin } = fakeDb([
      { id: "r1", source: "channex", guest_contacts: { ota_guest_id: "airbnb:9" } },
      { id: "r2", source: "channex", guest_contacts: { code: "HMABC12345", ota_guest_id: null } },
    ]);
    expect(await ensureReservationGuestId(admin, "r1", { force: true })).toEqual({ kind: "found", otaGuestId: "airbnb:9" });
    expect(await ensureReservationGuestId(admin, "r2", { force: true })).toEqual({ kind: "absent" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("o reparo contínuo não lê nada da Channex", async () => {
    expect(await repairMissingGuestIds({} as never, { limit: 10 })).toEqual({ checked: 0, found: 0, absent: 0, errors: 0 });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("varredura do código: `api_proxy` só no envio de mensagens, e nenhuma leitura `reservations/` pelo proxy", () => {
    const files: string[] = [];
    const walk = (d: string) => {
      for (const n of readdirSync(d)) {
        const p = join(d, n);
        if (statSync(p).isDirectory()) {
          if (n !== "__tests__" && n !== "generated") walk(p);
        } else if (/\.(ts|tsx)$/.test(n)) files.push(p);
      }
    };
    walk(join(process.cwd(), "src"));
    const withProxy = files.filter((f) => /\}\/action\/api_proxy/.test(readFileSync(f, "utf8")));
    expect(withProxy.map((f) => f.replace(/\\/g, "/").split("/src/")[1])).toEqual(["lib/airbnb-direct-sender.server.ts"]);
    const sender = readFileSync(withProxy[0]!, "utf8");
    expect(sender).toMatch(/endpoint: "messages", method: "post"/);
    for (const f of files) expect(readFileSync(f, "utf8"), f).not.toMatch(/endpoint:\s*`reservations\//);
  });
});

describe("revisão mascarada não apaga o que já se sabe", () => {
  it("mantém identificador, telefones e registro histórico; o novo, quando vem, prevalece", () => {
    const prev = {
      ota_guest_id: "airbnb:1",
      phones: ["5545998765432"],
      ota_guest_lookup: { at: "2026-12-01T00:00:00Z", result: "found" },
    };
    expect(keepKnownGuestId({ code: "HM1", ota_guest_id: null, phones: [] }, prev)).toEqual({
      code: "HM1",
      ota_guest_id: "airbnb:1",
      phones: ["5545998765432"],
      ota_guest_lookup: prev.ota_guest_lookup,
    });
    expect(keepKnownGuestId({ code: "HM1", ota_guest_id: "airbnb:2", phones: ["5511999990000"] }, prev)).toMatchObject({
      ota_guest_id: "airbnb:2",
      phones: ["5511999990000"],
    });
    expect(keepKnownGuestId({ code: "HM1", ota_guest_id: null }, null)).toEqual({ code: "HM1", ota_guest_id: null });
  });
});

describe("fatos da estadia só do payload da revisão", () => {
  it("grava fatos e restrito a partir da revisão; não busca nem reaproveita reserva do Airbnb", async () => {
    const row: Record<string, unknown> = { id: "r1", ota_reservation: { guest_id: 8, status_type: "accept" } };
    const { admin } = fakeDb([row]);
    const res = await persistPlatformData(
      admin,
      "r1",
      { arrival_date: "2026-12-10", agent: "Airbnb", amount: "500.00", notes: "***" },
      Date.parse("2026-12-01T12:00:00Z"),
      { sentinel: false },
    );
    expect(res.ok).toBe(true);
    const facts = row["ota_reservation_facts"] as { facts: Array<{ key: string }> };
    expect(facts.facts.map((f) => f.key)).toEqual(["extra_agent"]);
    expect(row["ota_reservation_restricted"]).toMatchObject({ financial: { "channex.amount": "500.00" } });
    // a reserva do Airbnb guardada antes da diretiva não é usada nem tocada
    expect(JSON.stringify(facts)).not.toContain("status_type");
    expect(row["ota_reservation"]).toEqual({ guest_id: 8, status_type: "accept" });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  it("reserva do Airbnb que veio DENTRO do payload (raw_message não mascarado) também vira fatos, sem rede", async () => {
    const row: Record<string, unknown> = { id: "r1" };
    const { admin } = fakeDb([row]);
    const raw = JSON.stringify({ reservation: { guest_id: 8, status_type: "accept", suggested_door_code: "4321", guest_details: { number_of_adults: 2, number_of_pets: 1 } } });
    await persistPlatformData(admin, "r1", { attributes: { arrival_date: "2026-12-10", raw_message: raw } }, Date.now(), { sentinel: false });
    const facts = row["ota_reservation_facts"] as { facts: Array<{ key: string }>; occupancy: { pets: number } };
    expect(facts.facts.map((f) => f.key)).toContain("extra_status_type");
    expect(facts.occupancy.pets).toBe(1);
    expect(JSON.stringify(facts)).not.toContain("4321");
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
