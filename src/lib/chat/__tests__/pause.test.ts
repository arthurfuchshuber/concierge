/**
 * A pausa com prazo, sob teste.
 *
 * A regra que estes casos travam é a que existe porque o contrário aconteceu:
 * conversa silenciada em 10/09 porque alguém clicou em "Assumir" e ninguém
 * lembrou de devolver. Como a expiração é preguiçosa (lida no uso, sem cron),
 * ela precisa estar certa nos dois sentidos — não soltar cedo demais, e não
 * prender para sempre.
 */
import { describe, it, expect, vi } from "vitest";
import {
  PAUSE_MINUTES,
  pausePatch,
  resumePatch,
  isPausedNow,
  minutesLeft,
  resolvePause,
} from "@/lib/chat/pause";

const AGORA = Date.parse("2026-09-11T12:00:00Z");
const emMinutos = (m: number) => new Date(AGORA + m * 60_000).toISOString();

describe("estado da pausa", () => {
  it("pausa por 10 minutos por padrão (15/11/2026; foram 60 entre 11 e 15/11)", () => {
    expect(PAUSE_MINUTES).toBe(10);
    const p = pausePatch();
    expect(p.ai_paused).toBe(true);
    const faltam = (new Date(p.paused_until).getTime() - Date.now()) / 60_000;
    expect(faltam).toBeGreaterThan(9);
    expect(faltam).toBeLessThanOrEqual(10);
  });

  it("continua calada enquanto o prazo não venceu", () => {
    expect(isPausedNow({ ai_paused: true, paused_until: emMinutos(10) }, AGORA)).toBe(true);
  });

  it("volta a falar assim que o prazo vence", () => {
    expect(isPausedNow({ ai_paused: true, paused_until: emMinutos(-1) }, AGORA)).toBe(false);
  });

  it("não existe pausa sem prazo: sem prazo conta como vencida", () => {
    expect(isPausedNow({ ai_paused: true, paused_until: null }, AGORA)).toBe(false);
  });

  it("conversa não pausada nunca é considerada calada", () => {
    expect(isPausedNow({ ai_paused: false, paused_until: emMinutos(30) }, AGORA)).toBe(false);
    expect(isPausedNow(null, AGORA)).toBe(false);
  });

  it("data corrompida não prende a IA para sempre", () => {
    expect(isPausedNow({ ai_paused: true, paused_until: "não é data" }, AGORA)).toBe(false);
  });

  it("conta os minutos que faltam, arredondando para cima", () => {
    expect(minutesLeft({ ai_paused: true, paused_until: emMinutos(28.2) }, AGORA)).toBe(29);
    expect(minutesLeft({ ai_paused: true, paused_until: emMinutos(-5) }, AGORA)).toBe(0);
    expect(minutesLeft({ ai_paused: true, paused_until: null }, AGORA)).toBeNull();
    expect(minutesLeft({ ai_paused: false, paused_until: emMinutos(9) }, AGORA)).toBeNull();
  });

  it("devolver limpa o prazo junto", () => {
    expect(resumePatch()).toEqual({ ai_paused: false, paused_until: null });
  });
});

describe("expiração preguiçosa", () => {
  type Linha = { ai_paused: boolean; paused_until: string | null };
  /** Uma linha, como está no banco AGORA; o UPDATE só casa se os filtros batem com ela. */
  function clientFalso(linha: Linha = { ai_paused: true, paused_until: null }, falhas: { gravar?: boolean; reler?: boolean } = {}) {
    const eq = vi.fn();
    const update = vi.fn();
    const from = vi.fn(() => {
      let patch: Partial<Linha> | null = null;
      const filtros: Array<[string, unknown]> = [];
      const casa = () => filtros.every(([c, v]) => c === "id" || linha[c as keyof Linha] === v);
      const q = {
        update: (p: Partial<Linha>) => (update(p), (patch = p), q),
        select: () => q,
        eq: (c: string, v: unknown) => (eq(c, v), filtros.push([c, v]), q),
        is: (c: string, v: unknown) => (filtros.push([c, v]), q),
        maybeSingle: async () => {
          if (falhas.reler) throw new Error("banco fora");
          return { data: { ...linha }, error: null };
        },
        then: (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) =>
          Promise.resolve()
            .then(() => {
              if (falhas.gravar) throw new Error("banco fora");
              if (!casa()) return { data: [], error: null };
              Object.assign(linha, patch);
              return { data: [{ id: "conv-1" }], error: null };
            })
            .then(ok, ko),
      };
      return q;
    });
    return { client: { from }, from, update, eq, linha };
  }
  const VENCIDA = "2026-12-26T20:00:00.123456+00:00";

  it("expirada: devolve a conversa à IA e grava isso no banco", async () => {
    const f = clientFalso({ ai_paused: true, paused_until: VENCIDA });
    const calada = await resolvePause(f.client, "conv-1", { ai_paused: true, paused_until: VENCIDA });
    expect(calada).toBe(false);
    // a hora vai como veio do banco, com os microssegundos
    expect(f.eq).toHaveBeenCalledWith("paused_until", VENCIDA);
    expect(f.linha).toEqual({ ai_paused: false, paused_until: null });
    expect(f.from).toHaveBeenCalledWith("property_chat_conversations");
    expect(f.update).toHaveBeenCalledWith({ ai_paused: false, paused_until: null });
    expect(f.eq).toHaveBeenCalledWith("id", "conv-1");
  });

  it("ainda no prazo: não escreve nada", async () => {
    const f = clientFalso();
    const calada = await resolvePause(f.client, "conv-1", {
      ai_paused: true,
      paused_until: new Date(Date.now() + 10 * 60_000).toISOString(),
    });
    expect(calada).toBe(true);
    expect(f.update).not.toHaveBeenCalled();
  });

  it("nunca pausada: não escreve nada", async () => {
    const f = clientFalso();
    expect(await resolvePause(f.client, "conv-1", { ai_paused: false })).toBe(false);
    expect(f.from).not.toHaveBeenCalled();
  });

  it("falha ao gravar não derruba o atendimento", async () => {
    const vencida = { ai_paused: true, paused_until: VENCIDA };
    for (const reler of [false, true])
      expect(await resolvePause(clientFalso({ ...vencida }, { gravar: true, reler }).client, "conv-1", vencida)).toBe(false);
  });

  it("M7.5.68: a equipe renovou a pausa depois da leitura ⇒ a nova fica e a IA segue calada", async () => {
    const nova = new Date(Date.now() + 10 * 60_000).toISOString();
    for (const lida of [VENCIDA, null])
      for (const falhas of [{}, { reler: true }, { gravar: true }]) {
        const f = clientFalso({ ai_paused: true, paused_until: nova }, falhas);
        expect(await resolvePause(f.client, "conv-1", { ai_paused: true, paused_until: lida })).toBe(true);
        expect(f.linha).toEqual({ ai_paused: true, paused_until: nova });
      }
  });

  it("M7.5.68: outro turno já limpou a mesma pausa ⇒ livre; pausa sem prazo também é limpa", async () => {
    const f = clientFalso({ ai_paused: false, paused_until: null });
    expect(await resolvePause(f.client, "conv-1", { ai_paused: true, paused_until: VENCIDA })).toBe(false);
    const g = clientFalso({ ai_paused: true, paused_until: null });
    expect(await resolvePause(g.client, "conv-1", { ai_paused: true, paused_until: null })).toBe(false);
    expect(g.linha.ai_paused).toBe(false);
  });
});
