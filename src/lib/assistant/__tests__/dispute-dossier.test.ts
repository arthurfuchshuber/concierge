import { describe, expect, it } from "vitest";
import { buildDisputeDossier } from "../dispute-dossier";

const base = {
  propertyName: "Studio 101",
  reservation: { checkin_date: "2026-12-01", checkout_date: "2026-12-04", guest_hint: null },
  tasks: [],
  expenses: [],
  motivo: "Dano no sofá",
  valorReivindicado: null,
};
const rec = (card_mode: string, kind = "photo") => ({ id: card_mode + kind, kind, card_mode, file_name: "a.jpg", body: null, created_at: "2026-12-01T10:00:00Z", created_by_name: "Ana" });

describe("dossiê de disputa", () => {
  it("aponta lacunas e deixa o valor para preencher quando falta", () => {
    const d = buildDisputeDossier({ ...base, records: [] });
    expect(d.lacunas.length).toBe(4);
    expect(d.rascunhoCentralDeResolucao).toContain("[PREENCHER");
  });
  it("separa check-in de check-out e soma despesas a pagar", () => {
    const d = buildDisputeDossier({
      ...base,
      records: [rec("checkin"), rec("checkout"), rec("cleaning")],
      expenses: [{ description: "sofá", amount: 300, due_date: "2026-12-05", direction: "payable" }],
      valorReivindicado: 300,
    });
    expect(d.evidencias.checkin.length).toBe(1);
    expect(d.evidencias.checkoutELimpeza.length).toBe(2);
    expect(d.evidencias.totalDespesas).toBe(300);
    expect(d.lacunas).toEqual([]);
    expect(d.rascunhoCentralDeResolucao).toContain("R$ 300,00");
  });
  it("M7.5.79: despesa e pendência não provadas como do caso ficam só nas evidências", () => {
    const d = buildDisputeDossier({
      ...base,
      records: [rec("checkin"), rec("checkout")],
      tasks: [{ id: "t1", title: "Trocar lâmpada da varanda", status: "pending", category: "maintenance", due_date: null }],
      expenses: [{ description: "conta de luz", amount: 187.5, due_date: "2026-12-02", direction: "payable" }],
      valorReivindicado: 300,
    });
    const texto = d.rascunhoCentralDeResolucao;
    expect(texto).not.toContain("lâmpada");
    expect(texto).not.toContain("187,50");
    expect(texto).not.toMatch(/despesa|pendência/i);
    expect(texto).toContain("Evidências a anexar:");
    expect(texto).toContain("Valor solicitado: R$ 300,00.");
    expect(d.evidencias.pendencias).toHaveLength(1);
    expect(d.evidencias.totalDespesas).toBe(187.5);
  });
});
