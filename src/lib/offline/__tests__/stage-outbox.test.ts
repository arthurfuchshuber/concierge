import { describe, expect, it, vi } from "vitest";
import {
  cancelarEtapa,
  configurarEtapas,
  enfileirarEtapa,
  ehRecusaDefinitiva,
  etapasPendentes,
  processarEtapas,
  semPendentes,
} from "@/lib/offline/stage-outbox";

const base = { from: "cleaning" as const, rotulo: "Apê", reservationId: "r1" };

describe("stage-outbox", () => {
  it("mantém a conclusão na fila quando a internet falha e entrega depois", async () => {
    let online = false;
    let entregas = 0;
    configurarEtapas(async () => {
      if (!online) throw new Error("Failed to fetch");
      entregas += 1;
    });
    await enfileirarEtapa({ ...base, rowId: "a" });
    await processarEtapas();
    expect(etapasPendentes().has("a")).toBe(true);
    online = true;
    await processarEtapas();
    expect(etapasPendentes().has("a")).toBe(false);
    expect(entregas).toBe(1);
  });

  it("esconde das listas o card com conclusão pendente", async () => {
    configurarEtapas(async () => {
      throw new Error("Failed to fetch");
    });
    await enfileirarEtapa({ ...base, rowId: "b" });
    const out = semPendentes({ rows: [{ logId: "b" }, { logId: "c" }] });
    expect(out.rows.map((r) => r.logId)).toEqual(["c"]);
    expect(await cancelarEtapa("b")).toBe(true);
    expect(etapasPendentes().has("b")).toBe(false);
  });

  it("falha de rede nunca é recusa definitiva", () => {
    expect(ehRecusaDefinitiva(new Error("Failed to fetch"))).toBe(false);
    expect(ehRecusaDefinitiva(new Error("Card não encontrado"))).toBe(true);
  });
});

describe("desfazer durante o envio", () => {
  it("espera o servidor e pede reversão quando a conclusão já foi gravada", async () => {
    const mod = await import("@/lib/offline/stage-outbox");
    let soltar!: () => void;
    mod.configurarEtapas(() => new Promise<void>((r) => (soltar = r)));
    await mod.enfileirarEtapa({ rowId: "voo-1", from: "cleaning", rotulo: "x" });
    const desfez = mod.cancelarEtapa("voo-1");
    soltar();
    expect(await desfez).toBe(false);
    expect(mod.etapasPendentes().has("voo-1")).toBe(false);
  });
});

// Universalização (08/12/2026): toda transição do card passa pela fila. Cada teste usa um módulo novo
// (estado da fila é global ao módulo).
async function novaFila() {
  vi.resetModules();
  return import("@/lib/offline/stage-outbox");
}

describe("fila universal de etapas", () => {
  it("aceita check-in, check-out (estadia e saída), limpeza e 'Limpeza não será realizada' e repassa skipCleaning", async () => {
    const f = await novaFila();
    const enviados: Array<{ from: string; skipCleaning?: boolean }> = [];
    f.configurarEtapas(async (j) => {
      enviados.push({ from: j.from, ...(j.skipCleaning ? { skipCleaning: true } : {}) });
    });
    await f.enfileirarEtapa({ rowId: "u1", from: "checkin", rotulo: "x" });
    await f.enfileirarEtapa({ rowId: "u2", from: "stay", rotulo: "x" });
    await f.enfileirarEtapa({ rowId: "u3", from: "checkout", rotulo: "x" });
    await f.enfileirarEtapa({ rowId: "u4", from: "cleaning", cleaningType: "normal", rotulo: "x" });
    await f.enfileirarEtapa({ rowId: "u5", from: "checkout", skipCleaning: true, rotulo: "x" });
    await f.processarEtapas();
    expect(enviados).toEqual([
      { from: "checkin" },
      { from: "stay" },
      { from: "checkout" },
      { from: "cleaning" },
      { from: "checkout", skipCleaning: true },
    ]);
    expect(f.etapasPendentes().size).toBe(0);
  });

  it("dois toques no mesmo card são dois trabalhos e saem na ordem (check-in antes do check-out)", async () => {
    const f = await novaFila();
    let online = false;
    const enviados: string[] = [];
    f.configurarEtapas(async (j) => {
      if (!online) throw new Error("Failed to fetch");
      enviados.push(j.from);
    });
    await f.enfileirarEtapa({ rowId: "m1", from: "checkin", rotulo: "x" });
    await f.enfileirarEtapa({ rowId: "m1", from: "stay", rotulo: "x" });
    await f.processarEtapas();
    expect(enviados).toEqual([]);
    online = true;
    await f.processarEtapas();
    expect(enviados).toEqual(["checkin", "stay"]);
  });

  it("falha transitória interrompe a rodada: nada passa à frente de um trabalho não entregue", async () => {
    const f = await novaFila();
    const enviados: string[] = [];
    let falhar = true;
    f.configurarEtapas(async (j) => {
      if (j.rowId === "o1" && falhar) throw new Error("Failed to fetch");
      enviados.push(j.rowId);
    });
    await f.enfileirarEtapa({ rowId: "o1", from: "cleaning", rotulo: "limpeza anterior" });
    await f.enfileirarEtapa({ rowId: "o2", from: "checkin", rotulo: "check-in seguinte" });
    await f.processarEtapas();
    expect(enviados).toEqual([]);
    falhar = false;
    await f.processarEtapas();
    expect(enviados).toEqual(["o1", "o2"]);
  });

  it("reenvio depois de sucesso é inofensivo: o servidor devolve alreadyDone e o evento leva o resultado", async () => {
    const f = await novaFila();
    const eventos: unknown[] = [];
    f.ouvirEtapas((e) => e.tipo === "concluida" && eventos.push(e.resultado));
    f.configurarEtapas(async () => ({ ok: true, alreadyDone: true, doneAt: null, doneNote: "Confirmado pela IA" }));
    await f.enfileirarEtapa({ rowId: "i1", from: "checkout", rotulo: "x" });
    await f.processarEtapas();
    expect(eventos).toEqual([{ ok: true, alreadyDone: true, doneAt: null, doneNote: "Confirmado pela IA" }]);
  });

  it("sem permissão é recusa definitiva: sai da fila na hora e derruba as etapas seguintes do mesmo card", async () => {
    const f = await novaFila();
    const recusas: string[] = [];
    f.ouvirEtapas((e) => e.tipo === "recusada" && recusas.push(`${e.job.from}:${e.erro}`));
    let chamadas = 0;
    f.configurarEtapas(async () => {
      chamadas += 1;
      throw new Error("Sem permissão para esta ação.");
    });
    await f.enfileirarEtapa({ rowId: "p1", from: "checkout", skipCleaning: true, rotulo: "x" });
    await f.enfileirarEtapa({ rowId: "p1", from: "cleaning", rotulo: "x" });
    await f.processarEtapas();
    expect(chamadas).toBe(1);
    expect(f.etapasPendentes().size).toBe(0);
    expect(recusas).toEqual([
      "checkout:Sem permissão para esta ação.",
      "cleaning:etapa anterior recusada (Sem permissão para esta ação.)",
    ]);
    await f.processarEtapas();
    expect(chamadas).toBe(1);
  });

  it("falha ao validar permissões retenta, mas só até o teto", async () => {
    const f = await novaFila();
    let chamadas = 0;
    f.configurarEtapas(async () => {
      chamadas += 1;
      throw new Error("Não foi possível validar as permissões.");
    });
    await f.enfileirarEtapa({ rowId: "v1", from: "checkin", rotulo: "x" });
    for (let i = 0; i < f.MAX_TENTATIVAS_VALIDACAO + 3; i++) await f.processarEtapas();
    expect(chamadas).toBe(f.MAX_TENTATIVAS_VALIDACAO);
    expect(f.etapasPendentes().has("v1")).toBe(false);
  });

  it("aplica nas listas o efeito dos avanços pendentes (o card não volta numa recarga)", async () => {
    const f = await novaFila();
    f.configurarEtapas(async () => {
      throw new Error("Failed to fetch");
    });
    await f.enfileirarEtapa({ rowId: "ci", from: "checkin", rotulo: "x" });
    await f.enfileirarEtapa({ rowId: "st", from: "stay", rotulo: "x" });
    await f.enfileirarEtapa({ rowId: "co", from: "checkout", rotulo: "x" });
    await f.enfileirarEtapa({ rowId: "cl", from: "cleaning", rotulo: "x" });
    await f.enfileirarEtapa({ rowId: "sk", from: "stay", skipCleaning: true, rotulo: "x" });
    const linhas = ["ci", "st", "co", "cl", "sk", "outro"].map((logId) => ({ logId, status: "pending" }));
    const chegadas = f.aplicarPendentes("checkin", { rows: linhas });
    expect(chegadas.rows.map((r) => `${r.logId}:${r.status}`)).toEqual([
      "ci:done",
      "co:pending",
      "cl:pending",
      "outro:pending",
    ]);
    const saidas = f.semPendentes({ rows: linhas });
    expect(saidas.rows.map((r) => `${r.logId}:${r.status}`)).toEqual([
      "ci:pending",
      "st:done",
      "co:done",
      "outro:pending",
    ]);
  });

  it("desfazer universal: tira da fila a etapa pedida (ou a mais recente do card)", async () => {
    const f = await novaFila();
    f.configurarEtapas(async () => {
      throw new Error("Failed to fetch");
    });
    await f.enfileirarEtapa({ rowId: "d1", from: "checkin", rotulo: "x" });
    await f.enfileirarEtapa({ rowId: "d1", from: "stay", rotulo: "x" });
    expect(await f.cancelarEtapa("d1", { from: "checkin" })).toBe(true);
    expect(f.etapasPendentes().has("d1")).toBe(true);
    expect(await f.cancelarEtapa("d1")).toBe(true);
    expect(f.etapasPendentes().has("d1")).toBe(false);
    expect(await f.cancelarEtapa("d1")).toBe(false);
  });

  it("chave por card + etapa", async () => {
    const f = await novaFila();
    expect(f.chaveEtapa({ rowId: "r", from: "checkout" })).toBe("r|checkout");
    expect(f.chaveEtapa({ rowId: "r", from: "checkout", skipCleaning: true })).toBe("r|skip");
  });
});
