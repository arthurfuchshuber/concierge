// @vitest-environment jsdom
// FASE 48.3 (13/12/2026): desbloqueio da tela bloqueada pela biometria do aparelho (WebAuthn).
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isBiometricsAvailable,
  isBiometricsEnrolled,
  registerBiometricCredential,
  removeBiometricCredential,
  verifyBiometricCredential,
} from "@/lib/biometrics";

const USER = { id: "00000000-0000-4000-8000-0000000000a1", email: "titular@example.com" };
const RAW_ID = new Uint8Array([1, 2, 3, 250, 251, 252]).buffer;
const ROOT = path.resolve(__dirname, "../../..");
const src = (p: string) => readFileSync(path.join(ROOT, p), "utf8");

const create = vi.fn();
const get = vi.fn();

function installWebAuthn(platform: boolean | "throws" = true) {
  const isUVPAA =
    platform === "throws" ? vi.fn().mockRejectedValue(new Error("boom")) : vi.fn().mockResolvedValue(platform);
  vi.stubGlobal("PublicKeyCredential", { isUserVerifyingPlatformAuthenticatorAvailable: isUVPAA });
  Object.defineProperty(window.navigator, "credentials", { value: { create, get }, configurable: true });
}

describe("biometrics — desbloqueio por biometria (Fase 48.3)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    create.mockReset();
    get.mockReset();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    Object.defineProperty(window.navigator, "credentials", { value: undefined, configurable: true });
  });

  it("detecção de suporte: só verdadeira com WebAuthn e autenticador de plataforma", async () => {
    vi.stubGlobal("PublicKeyCredential", undefined);
    expect(await isBiometricsAvailable()).toBe(false);
    installWebAuthn(false);
    expect(await isBiometricsAvailable()).toBe(false);
    installWebAuthn("throws");
    expect(await isBiometricsAvailable()).toBe(false);
    installWebAuthn(true);
    expect(await isBiometricsAvailable()).toBe(true);
  });

  it("registro: cria a credencial de plataforma com verificação obrigatória e guarda o vínculo local", async () => {
    installWebAuthn();
    create.mockResolvedValue({ rawId: RAW_ID });
    expect(isBiometricsEnrolled(USER.id)).toBe(false);
    expect(await registerBiometricCredential(USER)).toBe(true);
    expect(isBiometricsEnrolled(USER.id)).toBe(true);
    expect(window.localStorage.getItem(`ci-bio:${USER.id}`)).toBe("AQID-vv8");

    const opts = create.mock.calls[0][0].publicKey;
    expect(opts.challenge).toBeInstanceOf(Uint8Array);
    expect(opts.challenge.byteLength).toBe(32);
    expect(opts.rp).toEqual({ name: "ConciergeIA", id: window.location.hostname });
    expect(new TextDecoder().decode(opts.user.id)).toBe(USER.id);
    expect(opts.user.name).toBe(USER.email);
    expect(opts.user.displayName).toBe(USER.email);
    expect(opts.pubKeyCredParams).toEqual([
      { alg: -7, type: "public-key" },
      { alg: -257, type: "public-key" },
    ]);
    expect(opts.authenticatorSelection).toEqual({ authenticatorAttachment: "platform", userVerification: "required" });
  });

  it("registro cancelado ou recusado não marca o aparelho", async () => {
    installWebAuthn();
    create.mockRejectedValue(new DOMException("cancelado", "NotAllowedError"));
    expect(await registerBiometricCredential(USER)).toBe(false);
    create.mockResolvedValue(null);
    expect(await registerBiometricCredential(USER)).toBe(false);
    expect(isBiometricsEnrolled(USER.id)).toBe(false);
  });

  it("verificação com sucesso: pede a credencial registrada com verificação obrigatória", async () => {
    installWebAuthn();
    create.mockResolvedValue({ rawId: RAW_ID });
    await registerBiometricCredential(USER);
    get.mockResolvedValue({ rawId: RAW_ID });
    expect(await verifyBiometricCredential(USER.id)).toBe(true);
    const opts = get.mock.calls[0][0].publicKey;
    expect(opts.userVerification).toBe("required");
    expect(opts.challenge.byteLength).toBe(32);
    expect(Array.from(new Uint8Array(opts.allowCredentials[0].id))).toEqual([1, 2, 3, 250, 251, 252]);
  });

  it("verificação: cancelamento, falha, credencial diferente ou sem registro respondem false", async () => {
    installWebAuthn();
    expect(await verifyBiometricCredential(USER.id)).toBe(false);
    expect(get).not.toHaveBeenCalled();
    create.mockResolvedValue({ rawId: RAW_ID });
    await registerBiometricCredential(USER);
    get.mockRejectedValue(new DOMException("cancelado", "NotAllowedError"));
    expect(await verifyBiometricCredential(USER.id)).toBe(false);
    get.mockResolvedValue(null);
    expect(await verifyBiometricCredential(USER.id)).toBe(false);
    get.mockResolvedValue({ rawId: new Uint8Array([9, 9, 9]).buffer });
    expect(await verifyBiometricCredential(USER.id)).toBe(false);
  });

  it("remover desfaz o vínculo só desta pessoa", async () => {
    installWebAuthn();
    create.mockResolvedValue({ rawId: RAW_ID });
    await registerBiometricCredential(USER);
    window.localStorage.setItem("ci-bio:outra", "x");
    removeBiometricCredential(USER.id);
    expect(isBiometricsEnrolled(USER.id)).toBe(false);
    expect(isBiometricsEnrolled("outra")).toBe(true);
  });

  it("tela de bloqueio e Meu Perfil seguem a diretiva", () => {
    const overlay = src("src/components/auth/SessionLockOverlay.tsx");
    expect(overlay).toContain("Desbloquear com Biometria");
    expect(overlay).toContain("verifyBiometricCredential(userId)");
    expect(overlay).toContain("Identificação biométrica não reconhecida. Use sua senha ou entre novamente.");
    expect(overlay).toContain("isBiometricsEnrolled(userId)");
    const setting = src("src/components/auth/BiometricUnlockSetting.tsx");
    expect(setting).toContain("Desbloqueio por Biometria");
    expect(setting).toContain("Permite destrancar a sessão bloqueada usando Face ID, Touch ID ou Windows Hello neste aparelho.");
    expect(setting).toContain("Ativar Biometria");
    expect(setting).toContain("if (!available || !user) return null;");
    expect(src("src/components/admin-pages/MeuPerfilPage.tsx")).toContain("<BiometricUnlockSetting />");
  });
});
