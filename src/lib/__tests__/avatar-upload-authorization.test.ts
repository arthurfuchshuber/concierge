import { describe, expect, it, vi, beforeEach } from "vitest";
import { encode } from "fast-png";
const state = vi.hoisted(() => ({ admin: false, uploads: 0, changes: 0, uploadedMime: "" }));
vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: <T,>(fn: T) => fn, createServerFn: () => {
  let validate: (input: unknown) => unknown;
  const chain = { middleware: () => chain, inputValidator: (v: (input: unknown) => unknown) => { validate=v; return chain; },
    handler: (h: (input: unknown) => unknown) => (input: {data: unknown}) => h({...input, data: validate(input.data)}) };
  return chain;
} }));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/account-scope.server", () => ({ resolveProfileOwnerId: (_db: unknown, user: string, owner?: string) => owner ?? user }));
vi.mock("@/integrations/supabase/client.server", () => ({ supabaseAdmin: {
  storage: { from: () => ({
    upload: (_path: string, _bytes: unknown, opts: {contentType: string}) => { state.uploads++; state.uploadedMime = opts.contentType; return {error: null}; },
    createSignedUrl: () => ({data: {signedUrl: "https://example.test/private-avatar"},error: null}),
    list: () => ({data: []}),
  }) },
  from: () => ({ update: () => { state.changes++; return {eq: () => ({error: null})}; } }),
} }));
const user = "00000000-0000-4000-8000-000000000001";
const other = "00000000-0000-4000-8000-000000000002";
async function upload(fileBase64: string, ownerId = user) {
  const {uploadMyAvatar} = await import("../profile.functions");
  return (uploadMyAvatar as unknown as (x: unknown) => Promise<unknown>)({data: {fileBase64, contentType: "image/png", ownerId}, context: {
    userId: user, supabase: {rpc: () => ({data: state.admin,error: null})},
  }});
}
beforeEach(() => { state.admin=false; state.uploads=0; state.changes=0; });
describe("avatar validation before persistence", () => {
  it("invalid bytes cannot reach storage or profiles", async () => {
    await expect(upload(Buffer.from("<html>malicious</html>").toString("base64"))).rejects.toThrow();
    expect(state.uploads).toBe(0); expect(state.changes).toBe(0);
  });
  it("ordinary users cannot replace another account avatar", async () => {
    const valid = encode({width: 1,height: 1,channels: 4,data: new Uint8Array(4).fill(255)});
    await expect(upload(Buffer.from(valid).toString("base64"), other)).rejects.toThrow("Apenas o titular");
    expect(state.uploads).toBe(0); expect(state.changes).toBe(0);
  });
  it("valid own avatar uses verified image MIME", async () => {
    const valid = encode({width: 1,height: 1,channels: 4,data: new Uint8Array(4).fill(255)});
    await upload(Buffer.from(valid).toString("base64"));
    expect(state.uploads).toBe(1); expect(state.uploadedMime).toBe("image/png");
  });
});
