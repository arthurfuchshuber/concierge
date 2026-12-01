/**
 * Estratégia de recomendações (07/11/2026): conhecimento amplo + consultas em tempo real (Google Places /
 * rotas), Explorar do anfitrião fora do prompt, ancoragem no imóvel (sem bairro abstrato), funil de
 * proximidade e postura consultiva. Distância em metros/km só do trajeto real consultado; tempo nunca escrito.
 */
import { describe, expect, it } from "vitest";
import { formatForChannel } from "@/lib/guest-ai/turn/channel-format";

describe("formato por canal das recomendações", () => {
  const text = "**Pizzaria Bella** — a 300 m\n### Opções\n[Maps](https://maps.google.com/?q=bella)";
  it("Airbnb: sem Markdown e sem links", () => {
    const out = formatForChannel(text, "airbnb");
    expect(out).not.toMatch(/\*|#|https?:/);
    expect(out).toContain("Pizzaria Bella");
  });
  it("WhatsApp: negrito nativo e link utilizável", () => {
    const out = formatForChannel(text, "whatsapp");
    expect(out).toContain("*Pizzaria Bella*");
    expect(out).not.toContain("**");
    expect(out).toContain("https://maps.google.com/?q=bella");
  });
});
