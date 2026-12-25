import { encode } from "fast-png";
import { beforeEach, describe, expect, it, vi } from "vitest";

// H5.1 (G4): a foto de perfil era gravada com o link de acesso (token). O banco guarda só o endereço; a tela segue recebendo o link curto.
const U = "00000000-0000-4000-8000-000000000001";
const BASE = "https://proj.supabase.co/storage/v1/object/sign/avatars/";
const s = vi.hoisted(() => ({ stored: null as string | null, files: new Set<string>(), n: 0 }));

vi.mock("@tanstack/react-start", () => ({
  createServerOnlyFn: <T,>(fn: T) => fn,
  createServerFn: () => {
    let validate = (i: unknown) => i;
    const chain = {
      middleware: () => chain,
      inputValidator: (v: (i: unknown) => unknown) => ((validate = v), chain),
      handler: (h: (i: unknown) => unknown) => (i: { data: unknown }) => h({ ...i, data: validate(i.data) }),
    };
    return chain;
  },
}));
vi.mock("@/integrations/supabase/auth-middleware", () => ({ requireSupabaseAuth: {} }));
vi.mock("@/lib/account-scope.server", () => ({ resolveProfileOwnerId: (_d: unknown, u: string) => u }));
vi.mock("@/integrations/supabase/client.server", () => {
  const storage = {
    from: () => ({
      upload: async (p: string) => (s.files.add(p), { error: null }),
      createSignedUrl: async (p: string) =>
        s.files.has(p) ? { data: { signedUrl: `${BASE}${p}?token=SEGREDO-${++s.n}` }, error: null } : { data: null, error: new Error("não existe") },
      list: async (f: string) => ({ data: [...s.files].map((p) => ({ name: p.slice(f.length + 1) })) }),
      remove: async (ps: string[]) => ps.forEach((p) => s.files.delete(p)),
    }),
  };
  const from = (t: string) => {
    const q: Record<string, unknown> = { then: (ok: (v: unknown) => unknown) => Promise.resolve({ count: 0, data: null, error: null }).then(ok) };
    for (const m of ["select", "eq", "neq"]) q[m] = () => q;
    q["maybeSingle"] = async () => ({ data: t === "profiles" ? { id: U, avatar_url: s.stored } : null, error: null });
    q["update"] = (r: { avatar_url: string | null }) => ((s.stored = r.avatar_url), q);
    return q;
  };
  return { supabaseAdmin: { storage, from, auth: { admin: { getUserById: async () => ({ data: { user: { email: "x@example.com" } }, error: null }) } } } };
});

import { getMyProfile, removeMyAvatar, uploadMyAvatar } from "../profile.functions";
import { storedAvatarUrl } from "../avatar-url.server";

const call = (fn: unknown, data: unknown) => (fn as (i: unknown) => Promise<any>)({ data, context: { userId: U, supabase: {} } });
const png = Buffer.from(encode({ width: 1, height: 1, channels: 4, data: new Uint8Array(4).fill(255) })).toString("base64");
const upload = () => call(uploadMyAvatar, { fileBase64: png, contentType: "image/png" });
const read = async () => (await call(getMyProfile, {})).profile.avatar_url as string | null;

beforeEach(() => {
  s.stored = null;
  s.files.clear();
});

describe("foto de perfil", () => {
  it("grava sem token, devolve o link de acesso e a releitura abre a foto", async () => {
    const r = await upload();
    expect(r.url).toContain("?token=");
    expect(s.stored).toBe(`${BASE}${[...s.files][0]}`);
    expect(await read()).toMatch(new RegExp(`^${s.stored!.replace(/[.]/g, "\\.")}\\?token=SEGREDO-`));
  });
  it("trocar apaga a anterior e abre a nova; remover limpa", async () => {
    s.files.add(`${U}/avatar-antiga.png`);
    await upload();
    expect(s.files.size).toBe(1);
    expect(await read()).toContain("?token=");
    await call(removeMyAvatar, {});
    expect([s.stored, s.files.size, await read()]).toEqual([null, 0, null]);
  });
  it("linha antiga, ainda com token, e foto externa do cadastro continuam abrindo", async () => {
    s.files.add(`${U}/avatar-1.png`);
    s.stored = `${BASE}${U}/avatar-1.png?token=VENCIDO`;
    expect(await read()).toMatch(/avatar-1\.png\?token=SEGREDO-/);
    s.stored = "https://lh3.googleusercontent.com/a/x=s96-c";
    expect(await read()).toBe(s.stored);
  });
  it("storedAvatarUrl tira só a consulta", () => {
    expect(storedAvatarUrl(`${BASE}${U}/a.png?token=T`)).toBe(`${BASE}${U}/a.png`);
  });
});
