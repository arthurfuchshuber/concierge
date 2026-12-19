import { describe, expect, it } from "vitest";
import { guideCompleteness } from "../guide-completeness";

/** O-UI-2 (Onda 3A): o score de completude não muda quando a foto deixa de vir no payload (hasHero). */
const base = { name: "Casa", tagline: "x", address: "R 1", city: "Foz", wifi_ssid: "w", checkin_time: "14:00", checkout_time: "11:00" };
// Cópia FIEL da regra anterior (presença de hero_image_url) para comparar.
const before = (p: typeof base & { hero_image_url?: string | null }) => {
  const checks = [!!p.name, !!p.tagline, !!p.hero_image_url, !!p.address, !!p.city, !!p.wifi_ssid, !!p.checkin_time, !!p.checkout_time];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
};

describe("guideCompleteness com hasHero", () => {
  const variants: Array<Partial<typeof base>> = [{}, { tagline: "" }, { address: "" }, { wifi_ssid: "" }, { city: "" , checkin_time: ""}, { name: "", tagline: "", address: "" }];
  it.each(variants)("score idêntico ao anterior (%j), com e sem foto", (over) => {
    const row = { ...base, ...over };
    for (const hero of ["https://x/y.jpg", "storage://property-images/o/a.jpg", null, ""]) {
      const hasHero = !!hero;
      expect(guideCompleteness({ ...row, hasHero }).score).toBe(before({ ...row, hero_image_url: hero }));
    }
  });
  it("hasHero manda quando existe, mesmo se a URL ainda não chegou; sem hasHero vale a URL (L1/L2)", () => {
    expect(guideCompleteness({ ...base, hasHero: true, hero_image_url: null }).score).toBe(100);
    expect(guideCompleteness({ ...base, hasHero: false, hero_image_url: "https://x/y.jpg" }).score).toBe(88);
    expect(guideCompleteness({ ...base, hero_image_url: "https://x/y.jpg" }).score).toBe(100);
    expect(guideCompleteness({ ...base }).score).toBe(88);
  });
  it("ausência de hero não é falha de resolução: hasHero true com cover null mantém o score", () => {
    expect(guideCompleteness({ ...base, hasHero: true }).label).toBe("Completo");
  });
});
