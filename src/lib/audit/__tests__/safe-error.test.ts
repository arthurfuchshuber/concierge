import { describe, expect, it } from "vitest";
import { z } from "zod";
import { safeErrorText } from "@/lib/audit/safe-error";

const FAKE = "valor-ficticio-XYZ";

describe("M5.3 · a falha na trilha não cita o valor recusado", () => {
  it("frase escrita no código continua legível", () => {
    for (const m of ["Imóvel não encontrado.", "Sem permissão para esta ação.", "O sistema demorou demais para salvar. Nada foi perdido — toque em salvar de novo."])
      expect(safeErrorText(new Error(m))).toBe(m);
    expect(safeErrorText(new Error("Unauthorized: No authorization header provided"))).toBe("Unauthorized: No authorization header provided");
  });

  it("validação da entrada: campo e regra, sem valor nem padrão", () => {
    const schema = z.object({ property: z.object({ lock_code: z.string().max(3) }), kind: z.enum(["a"]), list: z.array(z.string().uuid()) });
    const err = schema.safeParse({ property: { lock_code: FAKE }, kind: FAKE, list: [FAKE] }).error!;
    for (const e of [err, new Error(err.message)]) {
      const out = safeErrorText(e)!;
      expect(out).toContain("property.lock_code (too_big)");
      expect(out).toContain("list.[]");
      expect(out).not.toContain(FAKE);
    }
    // texto cortado no meio não vira JSON: fica só o tipo
    expect(safeErrorText(new Error(err.message.slice(0, 60)))).toBe("Entrada recusada");
  });

  it("banco, fornecedor e página de erro: código ou status, sem o conteúdo", () => {
    expect(safeErrorText({ code: "23505", message: `duplicate key value violates unique constraint "${FAKE}"` })).toBe("duplicate key value violates unique constraint … [23505]");
    expect(safeErrorText({ code: "22P02", message: `invalid input syntax for type uuid: "${FAKE}"` })).toBe("invalid input syntax for type uuid [22P02]");
    expect(safeErrorText(new Error(`Channex 422: {"errors":{"title":"${FAKE}"}}`))).toBe("Channex 422");
    expect(safeErrorText(new Error("<html>\r\n<head><title>502 Bad Gateway</title></head>"))).toBe("Resposta em página 502");
    expect(safeErrorText(new Error("<!DOCTYPE html>\n<p>x</p>"))).toBe("Resposta em página");
    expect(safeErrorText(new Error(`Não foi possível ler o vínculo da conta: ${FAKE}`))).toBe("Não foi possível ler o vínculo da conta");
  });

  it("nome entre aspas, e-mail, endereço e número longo saem", () => {
    const out = safeErrorText(new Error(`Falha em “${FAKE}” para pessoa@exemplo.test em https://exemplo.invalid/a código 12345678`));
    expect(out).toBe("Falha em … para … em … código …");
  });

  it("formas inesperadas nunca derrubam o registro", () => {
    expect(safeErrorText(null)).toBeNull();
    expect(safeErrorText({})).toBe("erro");
    expect(safeErrorText(new TypeError(""))).toBe("TypeError");
    for (const loose of [FAKE, `Channex 422: ${FAKE}`, 42]) expect(safeErrorText(loose)).toBe("erro sem descrição");
    expect(safeErrorText(new Error("a".repeat(500)))).toHaveLength(200);
  });
});
