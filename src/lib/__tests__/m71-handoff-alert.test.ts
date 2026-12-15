import { describe, expect, it } from "vitest";
import { OPEN_HANDOFF_WINDOW_MS, planHandoffAlert, readOpenHandoff } from "@/lib/handoff-alert";

const NOW = Date.parse("2026-12-15T01:44:05Z");
const ago = (ms: number) => new Date(NOW - ms).toISOString();

describe("M7.1 Guest F3: um alerta por problema aberto", () => {
  it("sem chamado anterior: alerta normal com horário de agora", () => {
    const p = planHandoffAlert(null, "high", NOW);
    expect(p).toEqual({
      push: true,
      urgency: "high",
      handoffAt: new Date(NOW).toISOString(),
      sameOpenHandoff: false,
    });
  });

  it("caso do chuveiro: chamado alto aberto há 1 min, novo turno alto ⇒ sem novo push, mantém horário", () => {
    const prev = { status: "needs_human", handoff_at: ago(60_000), handoff_urgency: "high" };
    const p = planHandoffAlert(prev, "high", NOW);
    expect(p.push).toBe(false);
    expect(p.sameOpenHandoff).toBe(true);
    expect(p.handoffAt).toBe(prev.handoff_at);
    expect(p.urgency).toBe("high");
  });

  it("urgência subiu (normal → alta) ⇒ novo push com a urgência nova", () => {
    const prev = { status: "needs_human", handoff_at: ago(5 * 60_000), handoff_urgency: "normal" };
    const p = planHandoffAlert(prev, "high", NOW);
    expect(p.push).toBe(true);
    expect(p.urgency).toBe("high");
    expect(p.handoffAt).toBe(prev.handoff_at);
  });

  it("urgência nunca é rebaixada num chamado aberto", () => {
    const prev = { status: "needs_human", handoff_at: ago(60_000), handoff_urgency: "high" };
    const p = planHandoffAlert(prev, "normal", NOW);
    expect(p.push).toBe(false);
    expect(p.urgency).toBe("high");
  });

  it("chamado antigo (fora da janela) ⇒ alerta de novo", () => {
    const prev = {
      status: "needs_human",
      handoff_at: ago(OPEN_HANDOFF_WINDOW_MS + 1),
      handoff_urgency: "high",
    };
    expect(planHandoffAlert(prev, "high", NOW).push).toBe(true);
  });

  it("borda da janela ainda conta como o mesmo chamado", () => {
    const prev = {
      status: "needs_human",
      handoff_at: ago(OPEN_HANDOFF_WINDOW_MS),
      handoff_urgency: "normal",
    };
    expect(planHandoffAlert(prev, "normal", NOW).push).toBe(false);
  });

  it.each(["ai", "resolved", "assigned", null])(
    "conversa com status %s ⇒ alerta normal",
    (status) => {
      const prev = { status, handoff_at: ago(60_000), handoff_urgency: "high" };
      expect(planHandoffAlert(prev, "high", NOW).push).toBe(true);
    },
  );

  it("horário ilegível ou no futuro ⇒ trata como chamado novo (na dúvida avisa)", () => {
    expect(
      planHandoffAlert(
        { status: "needs_human", handoff_at: "x", handoff_urgency: "high" },
        "high",
        NOW,
      ).push,
    ).toBe(true);
    expect(
      planHandoffAlert(
        { status: "needs_human", handoff_at: null, handoff_urgency: "high" },
        "high",
        NOW,
      ).push,
    ).toBe(true);
    expect(
      planHandoffAlert(
        { status: "needs_human", handoff_at: ago(-60_000), handoff_urgency: "high" },
        "high",
        NOW,
      ).push,
    ).toBe(true);
  });

  it("urgência anterior nula com nova normal ⇒ mesmo chamado, sem push, grava normal", () => {
    const p = planHandoffAlert(
      { status: "needs_human", handoff_at: ago(1000), handoff_urgency: null },
      "normal",
      NOW,
    );
    expect(p.push).toBe(false);
    expect(p.urgency).toBe("normal");
  });
});

describe("readOpenHandoff", () => {
  const client = (result: unknown, throws = false) => ({
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => {
            if (throws) throw new Error("rede");
            return result;
          },
        }),
      }),
    }),
  });

  it("lê os três campos", async () => {
    const r = await readOpenHandoff(
      client({
        data: {
          status: "needs_human",
          handoff_at: "2026-12-15T00:00:00Z",
          handoff_urgency: "high",
        },
        error: null,
      }),
      "c1",
    );
    expect(r).toEqual({
      status: "needs_human",
      handoff_at: "2026-12-15T00:00:00Z",
      handoff_urgency: "high",
    });
  });

  it("erro, ausência ou exceção ⇒ null (chamado novo)", async () => {
    expect(await readOpenHandoff(client({ data: null, error: { message: "x" } }), "c1")).toBeNull();
    expect(await readOpenHandoff(client({ data: null, error: null }), "c1")).toBeNull();
    expect(await readOpenHandoff(client(null, true), "c1")).toBeNull();
    expect(await readOpenHandoff({}, "c1")).toBeNull();
  });
});

describe("ligação nos dois canais (Airbnb e chat do guia)", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const fs = require("node:fs") as typeof import("node:fs");
  const read = (p: string) => fs.readFileSync(p, "utf8");
  it.each([
    ["src/lib/channex-messages.server.ts", /if \(plan\.push\) try \{/],
    ["src/routes/api/public/guide-chat.ts", /if \(!body\.demo && plan\.push\) try \{/],
  ])("%s lê o chamado aberto, grava o plano e só avisa quando o plano manda", (file, gate) => {
    const src = read(file);
    expect(src).toMatch(/readOpenHandoff\(/);
    expect(src).toMatch(/planHandoffAlert\(prevConv, urgency, Date\.now\(\)\)/);
    expect(src).toMatch(/handoff_urgency: plan\.urgency/);
    expect(src).toMatch(/handoff_at: plan\.handoffAt/);
    expect(src).toMatch(gate);
  });
});
