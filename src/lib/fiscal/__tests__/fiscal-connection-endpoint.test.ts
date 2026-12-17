import { describe, expect, it, vi } from "vitest";
import { handleSaveConnection, type ConnectionEndpointDeps } from "../connection-endpoint";

const req = (body: unknown, auth: string | null = "Bearer jwt") =>
  new Request("https://x/api/fiscal-connection", { method: "POST", headers: { ...(auth ? { authorization: auth } : {}), "content-type": "application/json" }, body: JSON.stringify(body) });
const ok = { environment: "homologation", token: "TOKEN-DE-TESTE-1234" };
const mk = (over: Partial<ConnectionEndpointDeps> = {}) => {
  const save = vi.fn(async () => ({ id: "c1", fingerprint: "abc123", webhookSecret: "seg" }));
  const deps: ConnectionEndpointDeps = { userIdFromBearer: async () => "u1", authorize: async () => ({ save }), ...over };
  return { deps, save };
};

describe("cadastro do token sem interface", () => {
  it("sem Bearer ou com JWT inválido: 401 e nada salvo", async () => {
    const { deps, save } = mk({ userIdFromBearer: async () => null });
    expect((await handleSaveConnection(req(ok, null), deps)).status).toBe(401);
    expect((await handleSaveConnection(req(ok), deps)).status).toBe(401);
    expect(save).not.toHaveBeenCalled();
  });
  it("quem não é titular recebe 403 e nada é salvo", async () => {
    const save = vi.fn();
    const { deps } = mk({ authorize: async () => { throw Object.assign(new Error("x"), { httpStatus: 403 }); } });
    expect((await handleSaveConnection(req(ok), deps)).status).toBe(403);
    expect(save).not.toHaveBeenCalled();
  });
  it("entrada inválida: 400 (inclui campos extras)", async () => {
    const { deps, save } = mk();
    expect((await handleSaveConnection(req({ environment: "x", token: "curto" }), deps)).status).toBe(400);
    expect((await handleSaveConnection(req({ ...ok, extra: 1 }), deps)).status).toBe(400);
    expect(save).not.toHaveBeenCalled();
  });
  it("titular: salva, devolve só id/impressão/caminho do webhook, sem cache e sem o token", async () => {
    const { deps, save } = mk();
    const res = await handleSaveConnection(req(ok), deps);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    expect(text).not.toContain(ok.token);
    expect(JSON.parse(text)).toEqual({ id: "c1", fingerprint: "abc123", webhookPath: "/api/public/webhooks/fiscal/c1/seg" });
    expect(save).toHaveBeenCalledWith(ok);
  });

  // Fase 49 (lov_finding_a270ff1a18893b38): a rota de API não passa pelo `requirePasswordChanged` global.
  const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const jwt = (claims: Record<string, unknown>) => `Bearer ${b64url({ alg: "HS256", typ: "JWT" })}.${b64url({ sub: "u1", ...claims })}.assinatura`;
  it.each([
    ["app_metadata", { app_metadata: { must_change_password: true } }],
    ["user_metadata", { user_metadata: { must_change_password: true } }],
  ])("senha provisória pendente (%s): 403 password_change_required, sem validar token, sem autorizar e sem salvar", async (_n, claims) => {
    const userIdFromBearer = vi.fn(async () => "u1");
    const authorize = vi.fn(async () => ({ save: vi.fn() }));
    const { deps, save } = mk({ userIdFromBearer, authorize });
    const res = await handleSaveConnection(req(ok, jwt(claims)), deps);
    expect(res.status).toBe(403);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ error: "password_change_required", message: "Troque a senha temporária antes de continuar." });
    expect(userIdFromBearer).not.toHaveBeenCalled();
    expect(authorize).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });
  it.each([
    ["sem marcação", {}],
    ["marcação false", { app_metadata: { must_change_password: false }, user_metadata: { must_change_password: false } }],
    ["marcação em texto", { app_metadata: { must_change_password: "true" } }],
  ])("JWT %s: segue o fluxo normal e salva", async (_n, claims) => {
    const { deps, save } = mk();
    const res = await handleSaveConnection(req(ok, jwt(claims)), deps);
    expect(res.status).toBe(200);
    expect(save).toHaveBeenCalledWith(ok);
  });
  it("senha provisória com token que não valida: continua recusado (403 do gate, nunca 200)", async () => {
    const { deps, save } = mk({ userIdFromBearer: async () => null });
    const res = await handleSaveConnection(req(ok, jwt({ app_metadata: { must_change_password: true } })), deps);
    expect(res.status).toBe(403);
    expect(save).not.toHaveBeenCalled();
  });
});
