/**
 * Push fora do caminho crítico do avanço de etapa (08/12/2026). Os avisos de `runAdvanceArrival` (equipe,
 * limpeza pronta, limpeza concluída, hóspede liberado) somavam 1,5–4 s no 4G antes da resposta. Agora:
 *  - dentro de uma requisição, a resposta não espera nenhum push (vão para o `waitUntil` do Worker, ou para a
 *    lista que `src/server.ts` drena depois do handler) — nunca promessa solta;
 *  - fora de requisição (scripts, testes), a promessa só resolve quando os avisos terminam;
 *  - a falha de um aviso não derruba a resposta nem os demais avisos.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createLifecycle, drainLifecycle, withRequestLifecycle } from "@/lib/background.server";

vi.mock("@/lib/ops-push.server", () => ({
  notifyStaffArrivalStep: vi.fn(),
  notifyCleaningReady: vi.fn(),
  notifyCleaningDone: vi.fn(),
  notifyGuestCheckinReleased: vi.fn(),
}));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {} }));

const { dispatchArrivalPushes } = await import("@/lib/dashboard.functions");

function adiado() {
  let soltar!: () => void;
  const p = new Promise<void>((r) => (soltar = r));
  return { p, soltar };
}

describe("dispatchArrivalPushes", () => {
  it("com waitUntil: devolve na hora e entrega a tarefa ao Worker", async () => {
    const entregues: Promise<unknown>[] = [];
    const store = createLifecycle((p) => entregues.push(p));
    const push = adiado();
    let fim = false;
    await withRequestLifecycle(store, () =>
      dispatchArrivalPushes([
        async () => {
          await push.p;
          fim = true;
        },
      ]),
    );
    expect(fim).toBe(false);
    expect(entregues).toHaveLength(1);
    push.soltar();
    await Promise.all(entregues);
    expect(fim).toBe(true);
  });

  it("sem waitUntil: devolve na hora e a requisição drena os avisos antes de encerrar", async () => {
    const store = createLifecycle(null);
    const push = adiado();
    let fim = false;
    await withRequestLifecycle(store, () =>
      dispatchArrivalPushes([
        async () => {
          await push.p;
          fim = true;
        },
      ]),
    );
    expect(fim).toBe(false);
    expect(store.pending).toHaveLength(1);
    push.soltar();
    await drainLifecycle(store);
    expect(fim).toBe(true);
  });

  it("fora de requisição: espera os avisos (nada fica órfão em script/cron)", async () => {
    let fim = false;
    await dispatchArrivalPushes([
      async () => {
        await new Promise((r) => setTimeout(r, 5));
        fim = true;
      },
    ]);
    expect(fim).toBe(true);
  });

  it("um push que falha não derruba os outros nem rejeita", async () => {
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const feitos: string[] = [];
    await expect(
      dispatchArrivalPushes([
        async () => {
          throw new Error("FCM fora");
        },
        async () => {
          feitos.push("cleaning-done");
        },
        () => {
          throw new Error("síncrono");
        },
        async () => {
          feitos.push("guest");
        },
      ]),
    ).resolves.toBeUndefined();
    expect(feitos).toEqual(["cleaning-done", "guest"]);
    expect(erro).toHaveBeenCalledWith("[advanceArrival] falha ao enviar push em background:", expect.any(Error));
    erro.mockRestore();
  });
});

describe("runAdvanceArrival (estático)", () => {
  const src = readFileSync(path.resolve(__dirname, "..", "dashboard.functions.ts"), "utf8");
  const corpo = src.slice(src.indexOf("export async function runAdvanceArrival("), src.indexOf("export const advanceArrival"));
  it("nenhum notify* é aguardado no corpo: todos passam por dispatchArrivalPushes", () => {
    const pushesStart = corpo.indexOf("const pushes:");
    expect(pushesStart).toBeGreaterThan(0);
    // Antes da lista de avisos não há nenhuma chamada de push.
    expect(corpo.slice(0, pushesStart)).not.toMatch(/notify(StaffArrivalStep|CleaningDone|CleaningReady|GuestCheckinReleased)\(/);
    // Cada aviso vive dentro de um `pushes.push(async () => …)`.
    for (const n of ["notifyStaffArrivalStep", "notifyCleaningDone", "notifyCleaningReady", "notifyGuestCheckinReleased"]) {
      const i = corpo.indexOf(`await ${n}(`);
      expect(i, n).toBeGreaterThan(pushesStart);
      expect(corpo.lastIndexOf("pushes.push(async () => {", i), n).toBeGreaterThan(pushesStart);
    }
    expect(corpo).toMatch(/await dispatchArrivalPushes\(pushes\)/);
    expect(corpo).not.toMatch(/void dispatchArrivalPushes/);
  });
});
