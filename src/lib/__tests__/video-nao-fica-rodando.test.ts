import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** 28/12/2026: a otimização do vídeo não tinha prazo; codificador parado = vídeo "rodando" para sempre. */
const h = vi.hoisted(() => ({
  execute: (() => new Promise<void>(() => {})) as (c: { onProgress?: (p: number) => void }) => Promise<void>,
  cancel: vi.fn(async () => {}),
  out: new ArrayBuffer(1024),
}));

vi.mock("mediabunny", () => {
  class Input {
    async getPrimaryVideoTrack() {
      return { displayWidth: 3840, displayHeight: 2160 };
    }
    async computeDuration() {
      return 10;
    }
  }
  class BufferTarget {
    buffer = h.out;
  }
  class Output {
    target = new BufferTarget();
  }
  const Conversion = {
    init: async () => {
      const c = {
        isValid: true,
        onProgress: undefined as undefined | ((p: number) => void),
        cancel: h.cancel,
        execute: () => h.execute(c),
      };
      return c;
    },
  };
  return { Input, Output, BufferTarget, Conversion, BlobSource: class {}, Mp4OutputFormat: class {}, ALL_FORMATS: [] };
});

const { comprimirVideo, VIDEO_STALL_MS, VIDEO_TOTAL_MS } = await import("@/lib/video-compress");
const video = () => new Blob([new Uint8Array(9 * 1024 * 1024)], { type: "video/quicktime" });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", { VideoEncoder: class {} });
  h.cancel.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("otimização de vídeo com prazo", () => {
  it("codificador que não anda: cancela e devolve o original", async () => {
    h.execute = () => new Promise<void>(() => {});
    const blob = video();
    const p = comprimirVideo(blob);
    await vi.advanceTimersByTimeAsync(VIDEO_STALL_MS + 2_000);
    const r = await p;
    expect(r).toEqual({ blob, mime: "video/quicktime", compressed: false });
    expect(h.cancel).toHaveBeenCalled();
  });

  it("conversão que anda, mas não termina: desiste no prazo total", async () => {
    h.execute = (c) =>
      new Promise<void>(() => {
        let n = 0;
        setInterval(() => c.onProgress?.((n += 0.0001)), 5_000);
        setInterval(() => c.onProgress?.(Math.min(0.99, (n += 0.01))), 5_000);
      });
    const blob = video();
    const p = comprimirVideo(blob);
    await vi.advanceTimersByTimeAsync(VIDEO_TOTAL_MS - 5_000);
    expect(h.cancel).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10_000);
    expect((await p).compressed).toBe(false);
    expect(h.cancel).toHaveBeenCalled();
  });

  it("conversão que termina devolve o vídeo menor", async () => {
    h.execute = async (c) => {
      c.onProgress?.(1);
    };
    const r = await comprimirVideo(video());
    expect(r.compressed).toBe(true);
    expect(r.mime).toBe("video/mp4");
    expect(r.blob.size).toBe(1024);
    expect(h.cancel).not.toHaveBeenCalled();
  });
});
