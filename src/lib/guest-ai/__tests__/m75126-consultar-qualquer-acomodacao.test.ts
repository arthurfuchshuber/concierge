/** M7.5.126: a IA do hóspede consulta qualquer acomodação da conta; informar não é oferecer. */
import { describe, expect, it } from "vitest";
import { fetchPortfolioUnit } from "@/lib/guest-ai/data/portfolio-unit.server";
import { consultPortfolioUnit } from "@/lib/guest-ai/tools/portfolio-unit";
import { portfolioEvidenceFrom } from "@/lib/guest-ai/tools/executor";
import { issue } from "@/lib/guest-ai/trust";
import type { ValidatedTurn } from "@/lib/guest-ai/types";

type Row = Record<string, unknown>;
const turn = issue("turn", { surface: "airbnb", conversationId: "c", messageId: "m", propertyId: "aqui", tenantId: "conta", guestSessionId: "airbnb:1", conversationStatus: "ai", reservationId: null, guestName: null, messageCreatedAt: null }) as ValidatedTurn;
const unit = (id: string, name: string, over: Row = {}): Row => ({
  id, name, owner_id: "conta", archived_at: null, address: "Rua das Palmeiras, 120 - Centro", checkin_time: "15:00", checkout_time: "11:00",
  airbnb_guest_count: 6, airbnb_bedroom_count: 2, airbnb_bathroom_count: 1, airbnb_amenities: [{ name: "Piscina", available: true }], ...over,
});
const data = (): Record<string, Row[]> => ({
  properties: [unit("aqui", "Studio 105"), unit("casa", "Casa Aconchegante", { lock_code: "Girassol77" }), unit("alheia", "Chalé de Fora", { owner_id: "outra" })],
  property_listing_raw_data: [{ property_id: "casa", facts: [{ key: "o_espaco", content: "Casa com quintal e churrasqueira.\nFicamos na Rua das Palmeiras, 120.\nA senha da porta é Girassol77." }] }],
  guest_ai_learning_entries: [
    { id: "l1", property_id: "casa", category: "equipamentos", statement: "A churrasqueira usa carvão.", source: "team_instruction", evidence_refs: [], status: "approved", decided_at: "2026-12-01T00:00:00Z" },
    { id: "l2", property_id: "casa", category: "acesso_e_chegada", statement: "A chave fica embaixo do vaso.", source: "team_instruction", evidence_refs: [], status: "approved", decided_at: "2026-12-01T00:00:00Z" },
    { id: "l3", property_id: "casa", category: "equipamentos", statement: "A chave da lavanderia fica atrás do quadro.", source: "team_instruction", evidence_refs: [], status: "approved", decided_at: "2026-12-01T00:00:00Z" },
  ],
  property_faqs: [{ id: "f1", property_id: "casa", question: "Dica de chegada", answer: "A chave reserva está no cofre da varanda." }],
  property_playbook_entries: [],
  property_reservations: [{ id: "r", property_id: "casa", status: "confirmed", checkin_date: "2027-01-10", checkout_date: "2027-01-15", guest_name: "Fulano" }],
});

function db(fail?: string) {
  const all = data();
  return {
    from(t: string) {
      let rows = all[t] ?? [];
      const error = t === fail ? { message: "x" } : null;
      const q: Record<string, unknown> = {};
      const same = () => q;
      Object.assign(q, {
        select: same, is: same, order: same, like: same, limit: same,
        eq: (c: string, v: unknown) => ((rows = rows.filter((r) => r[c] === v)), q),
        in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), q),
        lt: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]) < v)), q),
        gt: (c: string, v: string) => ((rows = rows.filter((r) => String(r[c]) > v)), q),
        maybeSingle: async () => ({ data: error ? null : (rows[0] ?? null), error }),
        then: (res: (v: unknown) => unknown) => res({ data: error ? null : rows, error }),
      });
      return q;
    },
  } as never;
}
const ask = (name: string, checkin: string | null = null, checkout: string | null = null, fail?: string) =>
  fetchPortfolioUnit(turn, { name, checkin, checkout }, { db: db(fail) });

describe("M7.5.126 consultar qualquer acomodação", () => {
  it("responde o público dela, sem endereço, senha nem acesso", async () => {
    const r = await ask("casa aconchegante");
    expect(r).toMatchObject({ status: "found", unit: { name: "Casa Aconchegante", checkinTime: "15:00", maxGuests: 6, amenities: ["Piscina"], learned: ["A churrasqueira usa carvão."], occupied: null } });
    const text = JSON.stringify(r);
    for (const secret of ["Girassol77", "Palmeiras", "embaixo do vaso", "atrás do quadro", "cofre da varanda", "Fulano"]) expect(text).not.toContain(secret);
    expect(text).toContain("churrasqueira");
  });
  it("ocupada no período: só o fato, sem quem nem até quando", async () => {
    const r = await ask("Casa Aconchegante", "2027-01-12", "2027-01-14");
    expect(r).toMatchObject({ unit: { occupied: true } });
    expect(JSON.stringify(r)).not.toContain("2027-01-15");
  });
  it("outra conta e nome desconhecido só devolvem os nossos nomes; a da conversa é reconhecida", async () => {
    expect(await ask("Chalé de Fora")).toEqual({ status: "choose", names: ["Studio 105", "Casa Aconchegante"] });
    expect(await ask("Studio 105")).toEqual({ status: "current", name: "Studio 105" });
  });
  it("sem conferir as senhas, nada sai", async () => {
    expect(await ask("Casa Aconchegante", null, null, "property_playbook_entries")).toBeNull();
  });
  it("consultar prova só que ela existe: sem link e sem datas", async () => {
    const res = await consultPortfolioUnit.execute(
      { name: "Casa Aconchegante", checkin: null, checkout: null },
      { portfolioUnit: () => ask("Casa Aconchegante") } as never,
      { signal: new AbortController().signal } as never,
    );
    const content = JSON.stringify(res);
    expect(content).not.toMatch(/airbnb\.com|propertyId/);
    const ev = portfolioEvidenceFrom("1", "consultar_imovel_portfolio", content, { evidenceScope: { tenantId: "conta" } } as never);
    expect(ev?.items).toEqual([{ name: "Casa Aconchegante", url: "", checkin: "", checkout: "", exact: false, identityOnly: true }]);
  });
});
