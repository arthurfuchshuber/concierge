import { describe, expect, it, vi } from "vitest";
import { postViaChannexProxy } from "@/lib/airbnb-direct-sender.server";

process.env["CHANNEX_API_KEY"] = "test-key";
const go = async () => "go" as const;
const check = vi.fn(async () => "absent" as const);
const absent = { check, mayRetry: go };
/** Sem dúvida, a conversa não é procurada. */
const never = {
  check: async () => {
    throw new Error("não deveria conferir");
  },
  mayRetry: go,
};

describe("envio pelo proxy da Channex (conta do seletor Assinar como)", () => {
  it("usa o canal escolhido na rota e o contrato messages/post", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ data: { id: "33774558133", ids: ["33774558133"] } }), { status: 200 }));
    const id = await postViaChannexProxy("chan-sigma", "123", "Olá", never, f as unknown as typeof fetch);
    expect(id).toEqual({ status: "sent", id: "33774558133" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://app.channex.io/api/v1/channels/chan-sigma/action/api_proxy");
    expect(JSON.parse(String(init.body))).toEqual({
      request: { endpoint: "messages", method: "post", payload: { thread_id: 123, message: "Olá" } },
    });
  });
  it("mantém o texto recebido sem criar uma saudação de teste", async () => {
    const text = "Boa tarde, Juan! Sim, ao retornar você precisa desativar o alarme.";
    const f = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body.request.payload.message).toBe(text);
      return new Response(JSON.stringify({ data: { id: "78" } }), { status: 200 });
    });
    expect(await postViaChannexProxy("chan-sigma", "123", text, never, f)).toEqual({ status: "sent", id: "78" });
  });
  it("aceita o formato alternativo de resposta com message.id", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ data: { message: { id: 77 } } }), { status: 200 }));
    expect(await postViaChannexProxy("c", "1", "Olá", never, f)).toEqual({ status: "sent", id: "77" });
  });
  it("resposta sem ID não fabrica confirmação: confere e tenta uma vez só", async () => {
    check.mockClear();
    const f = vi.fn(async () => new Response("{}", { status: 200 }));
    expect(await postViaChannexProxy("c", "1", "Olá", absent, f, { delayMs: 0 })).toEqual({ status: "refused" });
    expect(f).toHaveBeenCalledTimes(2);
    expect(check).toHaveBeenCalledTimes(2);
  });
  it.each([
    ["queda de rede", async () => Promise.reject(new Error("rede"))],
    ["erro do servidor", async () => new Response("", { status: 502 })],
  ])("%s, e a mensagem está na conversa: enviada, sem repetir", async (_n, answer) => {
    const f = vi.fn(answer);
    expect(await postViaChannexProxy("c", "1", "Olá", { check: async () => ({ found: "m1" }), mayRetry: go }, f as unknown as typeof fetch, { delayMs: 0 })).toEqual({ status: "sent", id: "m1" });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("sem conseguir conferir a conversa: não repete", async () => {
    const f = vi.fn(async () => new Response("", { status: 502 }));
    const blind = { check: async () => "unreadable" as const, mayRetry: go };
    expect(await postViaChannexProxy("c", "1", "Olá", blind, f, { delayMs: 0 })).toEqual({ status: "unconfirmed" });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it.each([
    ["conversa mudou", "superseded" as const, { status: "superseded" }],
    ["sem licença ou sem tempo", "unconfirmed" as const, { status: "unconfirmed" }],
    ["o aviso chegou na última conferência", { found: "m9" }, { status: "sent", id: "m9" }],
  ])("%s antes da nova tentativa: nada mais sai", async (_n, verdict, result) => {
    const f = vi.fn(async () => new Response("", { status: 502 }));
    expect(await postViaChannexProxy("c", "1", "Olá", { check, mayRetry: async () => verdict }, f, { delayMs: 0 })).toEqual(result);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("recusa certa também confere a conversa antes de cada nova tentativa e antes da outra conta", async () => {
    const mayRetry = vi.fn(go);
    const f = vi.fn(async () => new Response("{}", { status: 422 }));
    expect(await postViaChannexProxy("c", "1", "Olá", { check, mayRetry }, f, { delayMs: 0 })).toEqual({ status: "refused" });
    expect([f.mock.calls.length, mayRetry.mock.calls.length]).toEqual([3, 3]);
  });
  it("recusa do proxy não conta como enviado", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 422 }));
    expect(await postViaChannexProxy("c", "1", "x", never, f as unknown as typeof fetch, { delayMs: 0 })).toEqual({ status: "refused" });
  });
  it("erro no corpo não conta como enviado", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ errors: { code: "x" } }), { status: 200 }));
    expect(await postViaChannexProxy("c", "1", "x", never, f as unknown as typeof fetch, { delayMs: 0 })).toEqual({ status: "refused" });
  });
  it("oscilação na 1ª tentativa ⇒ tenta de novo pela mesma conta e entrega", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(new Response("{}", { status: 502 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { id: "99" } }), { status: 200 }));
    expect(await postViaChannexProxy("chan-sigma", "1", "x", absent, f as unknown as typeof fetch, { delayMs: 0 })).toEqual({ status: "sent", id: "99" });
    expect(f).toHaveBeenCalledTimes(2);
    for (const c of f.mock.calls) expect(String(c[0])).toContain("/channels/chan-sigma/");
  });
  it("recusa persistente ⇒ 3 tentativas e então recusada", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 422 }));
    expect(await postViaChannexProxy("c", "1", "x", never, f as unknown as typeof fetch, { delayMs: 0 })).toEqual({ status: "refused" });
    expect(f).toHaveBeenCalledTimes(3);
  });
});
