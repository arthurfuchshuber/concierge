import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CLASSIFIED, TABLE_KEYS, keysForTables, shouldRefetch } from "@/lib/live-invalidation";
import { LIVE_TABLES } from "@/components/LiveSync";

const SRC = path.resolve(__dirname, "..", "..");
function walk(d: string, out: string[] = []): string[] {
  for (const n of readdirSync(d)) {
    const p = path.join(d, n);
    if (n === "generated" || n === "__tests__") continue;
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(n)) out.push(p);
  }
  return out;
}
const fonte = walk(SRC).map((f) => readFileSync(f, "utf8")).join("\n");

describe("invalidação seletiva do tempo real", () => {
  it("toda consulta classificada existe de verdade no app (nada de chave inventada)", () => {
    for (const k of CLASSIFIED) expect(fonte.includes(`"${k}"`), k).toBe(true);
  });
  it("toda tabela mapeada é assinada pelo LiveSync", () => {
    for (const t of Object.keys(TABLE_KEYS)) expect(LIVE_TABLES, t).toContain(t);
  });
  it("tabela desconhecida ou evento sem tabela relê tudo", () => {
    expect(keysForTables(["service_providers"])).toBeNull();
    expect(keysForTables([null])).toBeNull();
    expect(keysForTables(["tasks", undefined])).toBeNull();
  });
  it("consulta não classificada é sempre relida; classificada só quando a tabela a alimenta", () => {
    const k = keysForTables(["property_chat_messages"]);
    expect(shouldRefetch("reservation-journey", k)).toBe(true);
    expect(shouldRefetch("handoff-conv", k)).toBe(true);
    expect(shouldRefetch("dash-list", k)).toBe(true);
    expect(shouldRefetch("cleaning-pendencies", k)).toBe(false);
  });
  it("conversa com o Assistente (sinal de vida a cada 10 s) não relê o funil, só a própria conversa", () => {
    const k = keysForTables(["assistant_messages"]);
    expect(shouldRefetch("dash-list", k)).toBe(false);
    expect(shouldRefetch("assistant-thread", k)).toBe(true);
  });
  it("status de chegada e reservas releem tudo o que está classificado", () => {
    const k = keysForTables(["guest_arrival_status"])!;
    for (const c of CLASSIFIED) expect(k.has(c), c).toBe(true);
  });
});
