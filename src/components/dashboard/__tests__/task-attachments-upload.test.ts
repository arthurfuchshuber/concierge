import { beforeEach, describe, expect, it, vi } from "vitest";

/** Anexos de pendência em rede móvel (08/12/2026): foto comprimida, envio com cão de guarda, paralelo limitado. */
const h = vi.hoisted(() => ({
  emVoo: 0,
  pico: 0,
  enviados: [] as Array<{ path: string; size: number }>,
  falharPath: null as null | RegExp,
  comprimir: vi.fn(async (b: Blob) => new Blob([new Uint8Array(10)], { type: b.type })),
}));
vi.mock("@/lib/image-compress", () => ({ comprimirImagem: h.comprimir }));
vi.mock("@/lib/media-upload", () => ({
  enviarMidia: async (p: { path: string; blob: Blob }) => {
    h.emVoo += 1;
    h.pico = Math.max(h.pico, h.emVoo);
    await new Promise((r) => setTimeout(r, 5));
    h.emVoo -= 1;
    h.enviados.push({ path: p.path, size: p.blob.size });
    return { ok: true };
  },
  chamarServidor: async (fn: () => Promise<unknown>) => fn(),
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

const { uploadPendingAttachments, ANEXOS_EM_PARALELO } = await import("@/components/dashboard/TaskAttachments");

const arq = (kind: "photo" | "video" | "audio" | "file", i: number) => ({
  key: `k${i}`,
  blob: new Blob([new Uint8Array(1000)], { type: kind === "photo" ? "image/jpeg" : "video/mp4" }),
  name: `f${i}`,
  mime: kind === "photo" ? "image/jpeg" : "video/mp4",
  kind,
});
const ctx = { propertyId: "p1", taskId: "t1", isResolution: false };

beforeEach(() => {
  h.emVoo = 0;
  h.pico = 0;
  h.enviados = [];
  h.comprimir.mockClear();
});

describe("uploadPendingAttachments", () => {
  it("comprime só fotos e grava o tamanho comprimido", async () => {
    const attach = vi.fn(async (a: { data: { sizeBytes: number } }) => ({ id: `id-${a.data.sizeBytes}` }));
    const r = await uploadPendingAttachments(attach as never, [arq("photo", 1), arq("video", 2)] as never, ctx);
    expect(r).toEqual({ sent: 2, failed: 0, ids: expect.arrayContaining(["id-10", "id-1000"]) });
    expect(h.comprimir).toHaveBeenCalledTimes(1);
  });

  it("falha na compressão manda o original", async () => {
    h.comprimir.mockRejectedValueOnce(new Error("sem canvas"));
    const attach = vi.fn(async () => ({ id: "x" }));
    const r = await uploadPendingAttachments(attach as never, [arq("photo", 1)] as never, ctx);
    expect(r.sent).toBe(1);
    expect(h.enviados[0]!.size).toBe(1000);
  });

  it("envia em paralelo, sem passar do limite", async () => {
    const attach = vi.fn(async () => ({ id: "x" }));
    const files = Array.from({ length: 7 }, (_, i) => arq("video", i));
    const r = await uploadPendingAttachments(attach as never, files as never, ctx);
    expect(r.sent).toBe(7);
    expect(h.pico).toBe(ANEXOS_EM_PARALELO);
  });

  it("a falha de um anexo não derruba os outros e nada fica pendurado", async () => {
    let n = 0;
    const attach = vi.fn(async () => {
      n += 1;
      if (n === 2) throw new Error("PRAZO");
      return { id: `id${n}` };
    });
    const r = await uploadPendingAttachments(attach as never, [arq("video", 1), arq("video", 2), arq("video", 3)] as never, ctx);
    expect(r.sent).toBe(2);
    expect(r.failed).toBe(1);
  });
});
