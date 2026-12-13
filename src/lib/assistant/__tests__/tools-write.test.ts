import { describe, expect, it } from "vitest";
import type { PendingAction } from "@/lib/assistant-types";
import { buildWriteAssistantTools, editableDossierFields, dossierWillBeOverwritten } from "../tools-write.server";

const PID = "11111111-1111-4111-8111-111111111111";
const OWNER = "22222222-2222-4222-8222-222222222222";

function ctx(ownerContact: string | null = OWNER) {
  const prepared: { current: PendingAction | null } = { current: null };
  const supabase = {
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle: async () => ({ data: { id: PID, name: "Studio 101", owner_contact_id: ownerContact } }) }),
      }),
    }),
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const c = { supabase, userId: "u", propertyIds: [PID], prepared } as any;
  const tools = buildWriteAssistantTools(c);
  const run = (n: string, a: Record<string, unknown>) => tools.find((t) => t.name === n)!.execute(a);
  return { prepared, run };
}

describe("ferramentas de escrita do Copiloto", () => {
  it("bloqueio manual só prepara, nunca grava", async () => {
    const { prepared, run } = ctx();
    const r = (await run("preparar_bloqueio_manual", { propertyId: PID, de: "2026-12-10", ate: "2026-12-12" })) as { pronto?: boolean };
    expect(r.pronto).toBe(true);
    expect(prepared.current?.action.kind).toBe("manual_block");
  });
  it("recusa período invertido e imóvel fora do acesso", async () => {
    const { run } = ctx();
    expect(await run("preparar_bloqueio_manual", { propertyId: PID, de: "2026-12-12", ate: "2026-12-10" })).toHaveProperty("erro");
    expect(await run("preparar_bloqueio_manual", { propertyId: "x", de: "2026-12-10", ate: "2026-12-12" })).toHaveProperty("erro");
  });
  it("despesa vira lançamento a pagar com categoria e fornecedor na descrição", async () => {
    const { prepared, run } = ctx();
    await run("preparar_lancar_despesa", { propertyId: PID, valor: 150.5, vencimento: "2026-12-20", categoria: "manutenção", fornecedor: "João" });
    const a = prepared.current!.action;
    expect(a.kind).toBe("ledger_expense");
    if (a.kind === "ledger_expense") {
      expect(a.payload.direction).toBe("payable");
      expect(a.payload.description).toContain("manutenção");
      expect(a.payload.description).toContain("João");
      expect(a.payload.ownerId).toBe(OWNER);
    }
  });
  it("despesa sem proprietário vinculado é recusada; valor inválido também", async () => {
    expect(await ctx(null).run("preparar_lancar_despesa", { propertyId: PID, valor: 10, vencimento: "2026-12-20", categoria: "x" })).toHaveProperty("erro");
    expect(await ctx().run("preparar_lancar_despesa", { propertyId: PID, valor: 0, vencimento: "2026-12-20", categoria: "x" })).toHaveProperty("erro");
  });
  it("Dossiê nunca aceita campo secreto", async () => {
    const keys = editableDossierFields().map((f) => f.key);
    for (const k of ["codigo_do_portao", "codigo_da_porta", "senha_do_wi_fi"]) expect(keys).not.toContain(k);
    const { prepared, run } = ctx();
    expect(await run("preparar_atualizacao_dossie", { propertyId: PID, campo: "senha_do_wi_fi", valor: "x" })).toHaveProperty("erro");
    expect(prepared.current).toBeNull();
  });
  it("Dossiê aceita campo permitido e avisa quando o anúncio manda", async () => {
    const { prepared, run } = ctx();
    await run("preparar_atualizacao_dossie", { propertyId: PID, campo: "como_chegar", valor: "Entrada pela lateral" });
    expect(prepared.current?.action.kind).toBe("dossier_update");
    expect(dossierWillBeOverwritten("como_chegar")).toBe(true);
    expect(prepared.current?.preview.some((p) => p.label === "Atenção")).toBe(true);
  });
});

import { buildPdf, buildXlsx } from "../export-files";
const AUTOR = { userName: "Ana", userEmail: "ana@exemplo.com", generatedAt: "13/12/2026 14:00" };
describe("arquivos de exportação", () => {
  it("xlsx começa com assinatura de zip e traz o conteúdo", () => {
    const b = buildXlsx([{ nome: "A/B:C", colunas: ["x"], linhas: [["ção", 1]] }], AUTOR);
    expect(Array.from(b.slice(0, 4))).toEqual([0x50, 0x4b, 0x03, 0x04]);
    expect(new TextDecoder().decode(b)).toContain("sheet1.xml");
  });
  it("pdf tem cabeçalho e fim válidos, com acento e parênteses escapados", () => {
    const s = new TextDecoder("latin1").decode(buildPdf("Título (x)", [{ texto: "ação" }], "hoje", AUTOR));
    expect(s.startsWith("%PDF-1.4")).toBe(true);
    expect(s.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(s).toContain("Título \\(x\\)");
  });
});

describe("remoção de bloqueio manual", () => {
  function ctxBlocks(rows: Array<Record<string, unknown>>) {
    const prepared: { current: PendingAction | null } = { current: null };
    const chain: Record<string, unknown> = {};
    const q = () => chain;
    for (const m of ["select", "eq", "gte", "lte", "order"]) chain[m] = q;
    chain.limit = () => ({ ...chain, then: (r: (v: unknown) => void) => r({ data: rows, error: null }) });
    chain.maybeSingle = async () => ({ data: { id: PID, name: "Studio 101", owner_contact_id: OWNER } });
    const supabase = { from: () => chain };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tools = buildWriteAssistantTools({ supabase, userId: "u", propertyIds: [PID], prepared } as any);
    return { prepared, run: (a: Record<string, unknown>) => tools.find((t) => t.name === "preparar_remover_bloqueio_manual")!.execute(a) };
  }
  it("um bloqueio ⇒ prepara a remoção", async () => {
    const { prepared, run } = ctxBlocks([{ id: "b1", checkin_date: "2026-12-10", checkout_date: "2026-12-12", raw_summary: "Reforma" }]);
    await run({ propertyId: PID });
    expect(prepared.current?.action.kind).toBe("manual_block_remove");
  });
  it("vários ⇒ lista para perguntar, sem preparar", async () => {
    const { prepared, run } = ctxBlocks([
      { id: "b1", checkin_date: "2026-12-10", checkout_date: "2026-12-12", raw_summary: null },
      { id: "b2", checkin_date: "2026-12-20", checkout_date: "2026-12-22", raw_summary: null },
    ]);
    const r = (await run({ propertyId: PID })) as { bloqueios?: unknown[] };
    expect(r.bloqueios?.length).toBe(2);
    expect(prepared.current).toBeNull();
  });
});
