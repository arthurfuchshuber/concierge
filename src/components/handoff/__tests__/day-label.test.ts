import { describe, expect, it } from "vitest";
import { dayIsoOf } from "@/lib/relative-day";
import { conversationDayLabel } from "../day-label";

// Caso real de 25/12/2026: mensagem às 21:25 de Brasília (00:25 UTC do dia 26) aparecia sob "Amanhã".
describe("rótulo do dia da conversa no fuso de São Paulo", () => {
  const HOJE = "2026-12-25";
  it("mensagem às 21h25 de Brasília (00:25 UTC do dia seguinte) é Hoje, não Amanhã", () => {
    expect(conversationDayLabel("2026-12-26T00:25:18.101Z", HOJE)).toBe("Hoje");
    expect(dayIsoOf("2026-12-26T00:25:18.101Z")).toBe("2026-12-25");
  });
  it("mensagem às 23h59 de Brasília ainda é Hoje; à 00h00 de Brasília já é Amanhã", () => {
    expect(conversationDayLabel("2026-12-26T02:59:59Z", HOJE)).toBe("Hoje");
    expect(conversationDayLabel("2026-12-26T03:00:00Z", HOJE)).toBe("Amanhã");
  });
  it("mensagem às 02h de Brasília (05h UTC) e à 21h do dia anterior são dias diferentes só no fuso certo", () => {
    expect(conversationDayLabel("2026-12-25T00:30:00Z", HOJE)).toBe("Ontem"); // 21h30 de 24/12 em Brasília
    expect(conversationDayLabel("2026-12-25T05:00:00Z", HOJE)).toBe("Hoje");
  });
  it("fora da janela de ±2 dias usa 'd de mês', com o ano quando for outro", () => {
    expect(conversationDayLabel("2026-12-20T15:00:00Z", HOJE)).toBe("20 de dezembro");
    expect(conversationDayLabel("2025-11-05T15:00:00Z", HOJE)).toBe("5 de novembro de 2025");
    expect(conversationDayLabel("2026-12-01T01:00:00Z", HOJE)).toBe("30 de novembro"); // 22h de 30/11 em Brasília
  });
});
