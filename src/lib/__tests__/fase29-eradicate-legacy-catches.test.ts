import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(resolve(__dirname, "../..", p), "utf8");

/** Arquivo → comentários canônicos que ele precisa ter (com a contagem mínima). */
const CANON: Record<string, Array<[string, number]>> = {
  "routes/g.$slug.explorar.tsx": [["/* silent — marketplace telemetry failure must never block link opening */", 1]],
  "lib/airbnb-direct-sender.server.ts": [["/* silent — response body may not be JSON */", 1]],
  "lib/trail.ts": [["/* silent — client-side analytics failure must never interrupt app */", 1]],
  "components/PushNotificationBanner.tsx": [["/* silent — browser storage may be restricted */", 2]],
  "components/GuestPushStep.tsx": [["/* silent — browser storage may be restricted */", 1]],
  "lib/guide-live.ts": [["/* silent — realtime channel cleanup on unmount */", 1]],
  "routes/__root.tsx": [
    ["/* silent — browser storage may be restricted */", 1],
    ["catch{/* silent — browser storage or matchMedia may be restricted */}", 1],
  ],
  "components/FloatingDock.tsx": [
    ["/* silent — browser storage may be restricted or corrupt */", 1],
    ["/* silent — browser storage may be restricted */", 1],
  ],
  "components/ThemeToggle.tsx": [["/* silent — browser storage may be restricted */", 1]],
  "components/stakeholders/AirbnbAccountFlow.tsx": [["/* silent — browser storage may be restricted */", 2]],
  "routes/_authenticated/admin.tsx": [["/* silent — browser storage may be restricted */", 1]],
  "lib/offline/idb.ts": [["/* silent — IndexedDB delete operation failure in restricted mode */", 2]],
};

const count = (src: string, needle: string) => src.split(needle).length - 1;

describe("Fase 29: comentários legados erradicados", () => {
  it.each(Object.keys(CANON))("%s sem /* noop */, /* ignore */ nem // ignore", (f) => {
    const src = read(f);
    expect(src).not.toContain("/* noop */");
    expect(src).not.toContain("/* ignore */");
    expect(src).not.toContain("// ignore");
  });

  it.each(Object.entries(CANON))("%s tem os comentários canônicos", (f, expected) => {
    const src = read(f);
    for (const [needle, min] of expected) expect(count(src, needle)).toBeGreaterThanOrEqual(min);
  });

  it("legados específicos não voltam", () => {
    expect(read("routes/__root.tsx")).not.toContain("catch { /* segue */ }");
    expect(read("routes/__root.tsx")).not.toContain("catch(e){}");
    expect(read("components/stakeholders/AirbnbAccountFlow.tsx")).not.toContain("/* sem armazenamento */");
    expect(read("lib/offline/idb.ts")).not.toContain("/* nada a fazer */");
    expect(read("components/FloatingDock.tsx")).not.toContain("/* idem */");
  });
});
