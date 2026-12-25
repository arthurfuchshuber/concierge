import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/** Achado de segurança de 25/12/2026: membro da equipe via a situação da agenda do titular sem permissão de Integrações. */
describe("situação do Google Agenda de outra pessoa", () => {
  const src = readFileSync(resolve(__dirname, "../google-calendar.functions.ts"), "utf8");
  const body = src.slice(src.indexOf("export const getMyGoogleCalendarStatus"), src.indexOf("export const startGoogleCalendarConnect"));

  it("exige leitura de Integrações antes de ler a conexão de outra pessoa", () => {
    const guard = body.indexOf('enforce(context.userId, "integracoes.read"');
    const read = body.indexOf("getConnectionKeyForUser(ownerId");
    expect(body).toMatch(/if \(ownerId !== context\.userId\)/);
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(read);
  });
});
