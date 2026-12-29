import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isOwnPropertyPath } from "../reservation-media.server";

const read = (p: string) => readFileSync(`src/lib/${p}`, "utf8");
const body = (src: string, start: string, len = 2600) => src.slice(src.indexOf(start), src.indexOf(start) + len);

describe("apontamentos de segurança de 26/12/2026 (segunda rodada)", () => {
  it("um arquivo só pertence ao registro quando está na pasta do imóvel do próprio registro", () => {
    const prop = "33333333-3333-4333-8333-333333333333";
    expect(isOwnPropertyPath(prop, `${prop}/a/b.jpg`)).toBe(true);
    expect(isOwnPropertyPath(prop, "44444444-4444-4444-8444-444444444444/a/b.jpg")).toBe(false);
    expect(isOwnPropertyPath(prop, `${prop}/../44444444-4444-4444-8444-444444444444/b.jpg`)).toBe(false);
    expect(isOwnPropertyPath(prop, null)).toBe(false);
  });

  it("o nome do hóspede no aviso de etapa só é lido de reserva ou registro do MESMO imóvel", () => {
    const fn = body(read("ops-push.server.ts"), "export async function notifyStaffArrivalStep", 2400);
    expect(fn.match(/\.eq\("property_id", opts\.propertyId\)/g)?.length).toBe(2);
  });

  it("cancelamentos pendentes exigem escrita em Cadastros antes de qualquer leitura", () => {
    const fn = body(read("stakeholders.functions.ts"), "export const runListPendingCancellations", 900);
    expect(fn.indexOf('enforce(userId, "stakeholders.write"')).toBeGreaterThan(-1);
    expect(fn.indexOf('enforce(userId, "stakeholders.write"')).toBeLessThan(fn.indexOf("promoteDueStages"));
  });

  it("imóveis sem sincronização: sem a permissão de vínculo a resposta sai vazia antes de ler os proprietários", () => {
    const fn = body(read("airbnb-account.functions.ts"), "export const runListUnsyncedProperties", 4200);
    const gate = fn.indexOf('checkAccess(context.userId, "tenant.stakeholders.proprietarios.imoveis"');
    expect(gate).toBeGreaterThan(-1);
    expect(gate).toBeLessThan(fn.indexOf('.from("property_owners")'));
  });

  it("foto de limpeza de outra pessoa só é excluída por quem pode editar a operação", () => {
    const fn = body(read("reservation-records.functions.ts"), "export const runDeleteReservationRecord", 2200);
    expect(fn).toContain('r.card_mode === "cleaning" && r.created_by !== context.userId');
    expect(fn.indexOf('"operation_edit"')).toBeGreaterThan(-1);
    expect(fn.indexOf('"operation_edit"')).toBeLessThan(fn.indexOf("comIrmasFora"));
  });
});
