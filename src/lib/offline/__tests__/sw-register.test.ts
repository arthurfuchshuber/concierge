// @vitest-environment jsdom
/**
 * Troca de versão do service worker (08/12/2026): recarrega a página quando um worker novo assume, só se ela já
 * estava sob um worker ao abrir (a primeira instalação não recarrega), uma vez só, e espera a aba ficar visível.
 * O `activate` de `sw-cache.js` avisa as abas abertas.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type SwFake = EventTarget & {
  controller: object | null;
  getRegistration: ReturnType<typeof vi.fn>;
  register: ReturnType<typeof vi.fn>;
};

let sw: SwFake;
let update: ReturnType<typeof vi.fn>;
let reload: ReturnType<typeof vi.fn>;
let visibilidade: DocumentVisibilityState = "visible";

async function boot(controlada: boolean) {
  vi.resetModules();
  vi.stubEnv("DEV", false);
  update = vi.fn(async () => undefined);
  sw = Object.assign(new EventTarget(), {
    controller: controlada ? {} : null,
    getRegistration: vi.fn(async () => (controlada ? { update } : undefined)),
    register: vi.fn(async () => ({ update })),
  });
  Object.defineProperty(navigator, "serviceWorker", { value: sw, configurable: true });
  const mod = await import("@/lib/offline/sw-register");
  await mod.registrarCacheOffline();
  return mod;
}

beforeEach(() => {
  visibilidade = "visible";
  Object.defineProperty(document, "visibilityState", { get: () => visibilidade, configurable: true });
  reload = vi.fn();
  Object.defineProperty(window, "location", { value: { ...window.location, reload }, configurable: true });
});
afterEach(() => vi.unstubAllEnvs());

describe("sw-register · troca de versão", () => {
  it("página já controlada: controllerchange recarrega uma vez só", async () => {
    await boot(true);
    sw.dispatchEvent(new Event("controllerchange"));
    sw.dispatchEvent(new Event("controllerchange"));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("mensagem ci-nova-versao-publicada também recarrega; outras mensagens não", async () => {
    await boot(true);
    sw.dispatchEvent(new MessageEvent("message", { data: { tipo: "outra" } }));
    expect(reload).not.toHaveBeenCalled();
    sw.dispatchEvent(new MessageEvent("message", { data: { tipo: "ci-nova-versao-publicada" } }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("primeira instalação (sem worker ao abrir) não recarrega", async () => {
    await boot(false);
    sw.dispatchEvent(new Event("controllerchange"));
    sw.dispatchEvent(new MessageEvent("message", { data: { tipo: "ci-nova-versao-publicada" } }));
    expect(reload).not.toHaveBeenCalled();
  });

  it("aba em segundo plano: espera voltar a ficar visível", async () => {
    await boot(true);
    visibilidade = "hidden";
    sw.dispatchEvent(new Event("controllerchange"));
    expect(reload).not.toHaveBeenCalled();
    visibilidade = "visible";
    document.dispatchEvent(new Event("visibilitychange"));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("procura atualização no boot e ao voltar do segundo plano (com intervalo mínimo)", async () => {
    const mod = await boot(true);
    expect(update).toHaveBeenCalledTimes(1);
    // Volta logo em seguida: dentro do intervalo mínimo, não refaz.
    document.dispatchEvent(new Event("visibilitychange"));
    await Promise.resolve();
    expect(update).toHaveBeenCalledTimes(1);
    await mod.procurarAtualizacao(Date.now() + mod.INTERVALO_UPDATE_MS + 1);
    expect(update).toHaveBeenCalledTimes(2);
  });
});

describe("sw-cache.js", () => {
  it("avisa todas as janelas abertas no activate, depois do claim", () => {
    const src = readFileSync(path.resolve(__dirname, "../../../../public/sw-cache.js"), "utf8");
    const act = src.slice(src.indexOf('addEventListener("activate"'), src.indexOf('addEventListener("fetch"'));
    const claim = act.indexOf("self.clients.claim()");
    const aviso = act.indexOf('postMessage({ tipo: "ci-nova-versao-publicada" })');
    expect(claim).toBeGreaterThan(0);
    expect(aviso).toBeGreaterThan(claim);
    expect(act).toMatch(/matchAll\(\{ type: "window" \}\)/);
  });
});
