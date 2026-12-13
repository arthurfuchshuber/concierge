/**
 * DESBLOQUEIO POR BIOMETRIA (Fase 48.3, 13/12/2026).
 *
 * Usa o autenticador do próprio aparelho (Face ID, Touch ID, Windows Hello, biometria do Android) via
 * WebAuthn para destrancar a TELA BLOQUEADA POR INATIVIDADE sem recarregar a página.
 *
 * Alcance de segurança: a sessão continua válida no aparelho enquanto a tela está bloqueada (o bloqueio é
 * uma trava de tela, não um novo login). A biometria substitui só a digitação da senha nessa trava; por isso
 * a verificação é local (o navegador só devolve a asserção depois de o sensor confirmar a pessoa,
 * `userVerification: "required"`). Ela NÃO serve para entrar na conta nem para operações no servidor.
 *
 * O vínculo fica no `localStorage` do aparelho (`ci-bio:<userId>` = id da credencial), nunca no servidor.
 * Toda função engole falhas do navegador (sem suporte, cancelamento, tempo esgotado) e responde `false`.
 */

const KEY_PREFIX = "ci-bio:";

function storageKey(userId: string): string {
  return `${KEY_PREFIX}${userId}`;
}

function randomChallenge(): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(new ArrayBuffer(32));
  crypto.getRandomValues(bytes);
  return bytes;
}

function toBase64Url(buf: ArrayBuffer): string {
  let s = "";
  for (const b of new Uint8Array(buf)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(s: string): Uint8Array<ArrayBuffer> {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function storedCredentialId(userId: string): string | null {
  if (typeof window === "undefined" || !userId) return null;
  try {
    return window.localStorage.getItem(storageKey(userId));
  } catch {
    /* silent — browser storage may be restricted */
    return null;
  }
}

/** O navegador tem WebAuthn e o aparelho tem um autenticador biométrico (ou PIN do sistema) disponível. */
export async function isBiometricsAvailable(): Promise<boolean> {
  try {
    if (typeof window === "undefined" || typeof window.PublicKeyCredential === "undefined") return false;
    if (!navigator.credentials) return false;
    const check = window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable;
    if (typeof check !== "function") return false;
    return (await check.call(window.PublicKeyCredential)) === true;
  } catch {
    /* silent — WebAuthn support probe failed; treat as unavailable */
    return false;
  }
}

/** Há uma credencial biométrica registrada NESTE aparelho para esta pessoa. */
export function isBiometricsEnrolled(userId: string): boolean {
  return !!storedCredentialId(userId);
}

/** Registra o autenticador do aparelho para esta pessoa. `true` só quando o navegador criou a credencial. */
export async function registerBiometricCredential(user: { id: string; email: string }): Promise<boolean> {
  if (!user.id || !user.email) return false;
  try {
    const credential = (await navigator.credentials.create({
      publicKey: {
        challenge: randomChallenge(),
        rp: { name: "ConciergeIA", id: window.location.hostname },
        user: { id: new TextEncoder().encode(user.id), name: user.email, displayName: user.email },
        pubKeyCredParams: [
          { alg: -7, type: "public-key" },
          { alg: -257, type: "public-key" },
        ],
        authenticatorSelection: { authenticatorAttachment: "platform", userVerification: "required" },
        timeout: 60_000,
        attestation: "none",
      },
    })) as PublicKeyCredential | null;
    if (!credential?.rawId) return false;
    window.localStorage.setItem(storageKey(user.id), toBase64Url(credential.rawId));
    return true;
  } catch {
    /* silent — user cancelled, timed out or the browser refused the registration */
    return false;
  }
}

/** Pede o sensor e confirma a pessoa. `true` só quando o aparelho verificou a credencial registrada. */
export async function verifyBiometricCredential(userId: string): Promise<boolean> {
  const id = storedCredentialId(userId);
  if (!id) return false;
  try {
    const assertion = (await navigator.credentials.get({
      publicKey: {
        challenge: randomChallenge(),
        rpId: window.location.hostname,
        allowCredentials: [{ id: fromBase64Url(id), type: "public-key", transports: ["internal"] }],
        userVerification: "required",
        timeout: 60_000,
      },
    })) as PublicKeyCredential | null;
    if (!assertion?.rawId) return false;
    // Só vale a mesma credencial registrada para esta pessoa neste aparelho.
    return toBase64Url(assertion.rawId) === id;
  } catch {
    /* silent — user cancelled, timed out or the authenticator did not recognize the person */
    return false;
  }
}

/** Desfaz o vínculo deste aparelho (a credencial guardada no sistema do aparelho pode ser apagada por lá). */
export function removeBiometricCredential(userId: string): void {
  if (typeof window === "undefined" || !userId) return;
  try {
    window.localStorage.removeItem(storageKey(userId));
  } catch {
    /* silent — browser storage may be restricted */
  }
}
