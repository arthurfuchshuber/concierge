import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// Fase 34: janelas externas com "noopener,noreferrer" e catches com o
// comentário canônico `/* silent — <motivo> */`. Verificação por código-fonte:
// os alvos são utilitários internos e handlers inline, sem export testável
// por renderização.
const src = (p: string) => readFileSync(resolve(process.cwd(), p), "utf-8");

describe("Fase 34 — window.open com noopener,noreferrer", () => {
  const cases: Array<[string, number]> = [
    ["src/components/stakeholders/StakeholderDetailSheet.tsx", 2],
    ["src/components/admin-pages/ClicksignPanel.tsx", 1],
  ];
  it.each(cases)("%s não abre aba sem noreferrer", (file, expected) => {
    const s = src(file);
    expect(s).not.toMatch(/window\.open\([^;\n]*?"_blank",\s*"noopener"\s*\)/);
    const calls = s.match(/window\.open\([^;\n]*?"_blank",\s*"noopener,noreferrer"\s*\)/g) ?? [];
    expect(calls.length).toBe(expected);
  });
});

const CATCHES: Array<[string, string]> = [
  ["src/lib/fiscal/focus/client.ts", "malformed URL returns null"],
  ["src/lib/fiscal/focus/client.ts", "non-JSON response body preserved as raw text"],
  ["src/lib/stay-token-client.ts", "browser storage may be restricted"],
  ["src/lib/place-photo-sign.ts", "process.env may not be accessible in client bundle"],
  ["src/lib/airbnb-ical-url.ts", "malformed URL string returns false"],
  ["src/lib/site-url.ts", "malformed request URL returns null"],
  ["src/components/dashboard/PropertyMapsButton.tsx", "native share sheet dismissed or unsupported"],
  ["src/components/dashboard/VideoFrame.tsx", "browser storage may be restricted"],
  ["src/components/dashboard/cleaning-chart-shared.tsx", "malformed ISO string falls back to raw"],
  ["src/components/guide/HomeIntelligence.tsx", "date formatting failure falls back to dash"],
  ["src/components/stakeholders/StakeholderDetailSheet.tsx", "malformed ISO date string falls back to raw"],
  ["src/components/stakeholders/StakeholderDetailSheet.tsx", "malformed date string falls back to raw"],
  ["src/components/stakeholders/StakeholderDetailSheet.tsx", "malformed URL string falls back to raw"],
  ["src/components/stakeholders/StakeholderDirectory.tsx", "malformed date string falls back to raw"],
  ["src/lib/airbnb-photos.server.ts", "malformed URL returns raw string"],
  ["src/lib/airbnb-public-parse.ts", "malformed state JSON returns null"],
  ["src/lib/airbnb.functions.ts", "malformed URL string returns false"],
  ["src/lib/admin-ia-telemetry.ts", "invalid ISO timestamp falls back to dash"],
  ["src/lib/address-lookup.functions.ts", "address lookup failure allows manual input"],
  ["src/lib/airbnb-host-api.server.ts", "format lookup failure tries next format"],
  ["src/lib/channex-guest-identity.ts", "malformed JSON string returns null"],
  ["src/lib/channex-unmask.ts", "malformed JSON payload returns null"],
  ["src/lib/contract-extract.server.ts", "malformed contract URL returns false"],
  ["src/lib/daily-tip.functions.ts", "weather API fetch failure returns null"],
  ["src/lib/daily-tip.functions.ts", "tip generation failure returns null"],
  ["src/lib/geo-enrich.server.ts", "geocoding lookup failure returns null"],
  ["src/lib/geo-enrich.server.ts", "reverse geocoding lookup failure returns null"],
  ["src/lib/guest-access.server.ts", "malformed token payload returns null"],
  ["src/lib/guest-pass.server.ts", "malformed pass payload returns null"],
  ["src/lib/guest-pass-client.ts", "browser storage may be restricted"],
  ["src/lib/guest-pass-client.ts", "malformed pass token returns false"],
  ["src/lib/guest-pass-client.ts", "pass issuance failure returns null"],
  ["src/lib/guest-push-client.ts", "search params parsing failure returns false"],
  ["src/lib/guide-context.server.ts", "event parsing failure returns null"],
  ["src/lib/guide-preview.server.ts", "preview access check failure returns false"],
  ["src/lib/ical-blocks.server.ts", "malformed URL string returns false"],
  ["src/lib/image-compress.ts", "image compression failure falls back to raw blob"],
  ["src/lib/live-weather.functions.ts", "weather fetch failure returns null"],
  ["src/lib/maps.functions.ts", "malformed maps URL returns false"],
  ["src/lib/maps.functions.ts", "malformed URL returns raw string"],
  ["src/lib/maps.functions.ts", "malformed redirect URL returns raw string"],
  ["src/lib/maps.functions.ts", "short URL redirect resolution failure returns raw string"],
  ["src/lib/maps.functions.ts", "place details fetch failure returns null"],
  ["src/lib/maps.functions.ts", "malformed maps URL string returns false"],
  ["src/lib/media-upload.ts", "session retrieval failure returns null"],
  ["src/lib/properties.functions.ts", "malformed URL string returns false"],
  ["src/lib/property-access.functions.ts", "WhatsApp status lookup failure defaults to false"],
  ["src/lib/safe-json.ts", "malformed JSON string returns null"],
  ["src/lib/translate.functions.ts", "claims retrieval failure returns null"],
];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

describe("Fase 34 — catches canônicos", () => {
  it.each(CATCHES)("%s: /* silent — %s */ logo após o catch", (file, reason) => {
    // O comentário precisa estar DENTRO do catch (logo após a abertura),
    // não solto em outro ponto do arquivo.
    const re = new RegExp(`catch(?:\\s*\\(\\(?[^)]*\\)\\)?)?\\s*(?:=>\\s*)?\\{\\s*/\\* silent — ${esc(reason)} \\*/`);
    expect(src(file)).toMatch(re);
  });

  it("os comentários legados substituídos não voltaram", () => {
    expect(src("src/lib/fiscal/focus/client.ts")).not.toContain("corpo não-JSON preservado como texto");
    expect(src("src/lib/address-lookup.functions.ts")).not.toContain("// Silencioso:");
    expect(src("src/lib/airbnb-host-api.server.ts")).not.toContain("/* tenta o próximo formato */");
    expect(src("src/components/dashboard/PropertyMapsButton.tsx")).not.toContain("// Cancelado pelo usuário");
  });
});
