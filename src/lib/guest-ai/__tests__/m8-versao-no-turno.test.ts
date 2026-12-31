import { execFileSync } from "node:child_process";
import { beforeEach, describe, expect, it, vi } from "vitest";

const st = vi.hoisted(() => ({ rpc: vi.fn(), insert: vi.fn() }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: { from: () => ({ insert: st.insert }) } }));

vi.mock("@/lib/guest-ai/data/client.server", async (orig) => ({ ...(await orig<object>()), getGuestAiTurnRpc: async () => ({ call: st.rpc }) }));

import { BEHAVIOR_KEYS, SCOPE_KEYS, guestAiVersion, withVersionMark } from "@/lib/guest-ai/turn/version-mark";

const base = await guestAiVersion({});

describe("M8 · versão da IA no turno", () => {
  it("mesma configuração, mesmo código curto; a geração do sistema vai à parte", async () => {
    expect(await guestAiVersion({})).toEqual(base);
    expect(base.code).toMatch(/^[0-9a-f]{12}$/);
    expect(base.build).toBe("dev");
  });

  it.each([...BEHAVIOR_KEYS])("mudar %s muda o código", async (key) => {
    expect((await guestAiVersion({ [key]: key === "GUEST_AI_MODEL" ? "valor" : ["GUEST_AI_STAY_CLAIMS", "GUEST_AI_RETRY_AT_END", "GUEST_AI_GROUPED_SHEET", "GUEST_AI_OFFICIAL_PAGE", "GUEST_AI_BUILDING_FACTS"].includes(key) ? "off" : "on" })).code).not.toBe(base.code);
  });

  it("chave que só escolhe imóvel ou teto não muda o código", async () => {
    expect((await guestAiVersion(Object.fromEntries(SCOPE_KEYS.map((k) => [k, "on"])))).code).toBe(base.code);
  });

  it("nunca copia o valor de uma chave, só o estado", async () => {
    const v = await guestAiVersion({ GUEST_AI_ROUTER: "segredo-colado-por-engano" });
    expect(v.keys["GUEST_AI_ROUTER"]).toBe("definida");
    expect(JSON.stringify(v)).not.toContain("segredo");
  });

  it("toda chave GUEST_AI_* lida no código está classificada: chave nova não passa sem decisão", () => {
    const out = execFileSync("grep", ["-rhoE", "--include=*.ts", "--exclude-dir=__tests__", String.raw`(\[|\(|_ENV = |_KEY = )"GUEST_AI_[A-Z0-9_]+"`, "src/lib", "src/routes"], { encoding: "utf8" });
    const used = new Set(out.match(/GUEST_AI_[A-Z0-9_]+/g));
    const known = new Set<string>([...BEHAVIOR_KEYS, ...SCOPE_KEYS]);
    expect(used.size).toBeGreaterThan(20);
    expect([...used].filter((k) => !known.has(k))).toEqual([]);
  });

  it("a marca vem primeiro e preserva o que o rastro já trazia", () => {
    const v = { code: "abc", build: "123" };
    expect(withVersionMark({ blocked_detail: "marca_antiga" }, v).blocked_detail).toBe("versao:abc, geracao:123, marca_antiga");
    expect(withVersionMark<{ blocked_detail?: string | null }>({}, v).blocked_detail).toBe("versao:abc, geracao:123");
  });
});

describe("M8 · dicionário das versões", () => {
  beforeEach(() => {
    vi.resetModules();
    st.insert.mockReset().mockResolvedValue({ error: null });
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    return () => vi.restoreAllMocks();
  });
  const load = async () => (await import("@/lib/guest-ai-version.server")).recordGuestAiVersion;

  it("grava uma vez por processo, com id estável e sem dado de conversa", async () => {
    const record = await load();
    await record(base);
    await record(base);
    expect(st.insert).toHaveBeenCalledTimes(1);
    expect(st.insert.mock.calls[0]![0]).toMatchObject({ event_type: "guest_ai.version", entity_id: base.code, metadata: { prompt: base.prompt, keys: base.keys }, conversation_id: null, property_id: null });
    vi.resetModules();
    await (await load())(base);
    expect(st.insert.mock.calls[1]![0].id).toBe(st.insert.mock.calls[0]![0].id);
  });

  it("repetida em outro processo conta como gravada; falha não lança e o turno seguinte tenta de novo", async () => {
    const record = await load();
    st.insert.mockResolvedValueOnce({ error: { code: "57014" } });
    await expect(record(base)).resolves.toBeUndefined();
    st.insert.mockResolvedValueOnce({ error: { code: "23505" } });
    await record(base);
    await record(base);
    expect(st.insert).toHaveBeenCalledTimes(2);
  });

  const row = { suggestion_id: "s1", autonomous: true, total_ms: 1, attempts: 1, retry_reason: null, final_kind: "reply", final_code: null, failed_stage: null, remaining_ms: 1, tool_rounds: null };

  it("o rastro de cada turno sai com a versão, mesmo que o dicionário falhe", async () => {
    st.rpc.mockReset().mockResolvedValue({ error: null });
    st.insert.mockRejectedValue(new Error("fora do ar"));
    const { defaultRecordTrace } = await import("@/lib/guest-ai/turn/generate.server");
    await defaultRecordTrace(row);
    expect(st.rpc).toHaveBeenCalledWith("guest_ai_record_trace", { p_trace: { ...row, blocked_detail: `versao:${(await guestAiVersion()).code}, geracao:dev` } });
    expect(st.insert).toHaveBeenCalledTimes(1);
  });

  it("cálculo da versão falhou: o rastro é gravado como antes, sem marca e sem dicionário", async () => {
    st.rpc.mockReset().mockResolvedValue({ error: null });
    vi.spyOn(globalThis.crypto.subtle, "digest").mockRejectedValue(new Error("indisponível"));
    const { defaultRecordTrace } = await import("@/lib/guest-ai/turn/generate.server");
    await defaultRecordTrace({ ...row, blocked_detail: "marca_antiga" });
    expect(st.rpc).toHaveBeenCalledWith("guest_ai_record_trace", { p_trace: { ...row, blocked_detail: "marca_antiga" } });
    expect(st.insert).not.toHaveBeenCalled();
  });
});
