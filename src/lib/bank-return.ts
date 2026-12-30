// Volta do banco para o ConciergeIA (29/12/2026). Puro, serve à tela e ao servidor.
//
// Sem endereço de retorno registrado no token, a autorização do Open Finance termina numa página parada do Malvo
// ("Autorização concluída. Você já pode fechar esta janela") e, no celular, a janela que ficou aberta segue em
// "Continuar para a instituição" para sempre. Com `options.oauthRedirectUri` o Malvo devolve a pessoa a
// `/banco/retorno`, que avisa a tela de Integrações, fecha-se quando pode e, quando não pode, vira a própria tela
// de Integrações. O retorno é só um sinal de tela: quem conclui a conexão continua sendo o servidor (aviso do Malvo).
import type { BankScope } from "@/lib/bank-scope";

export const BANK_RETURN_PATH = "/banco/retorno";
export const BANK_RETURN_CHANNEL = "ci-banco-retorno";
/** Um retorno guardado só vale por este tempo (a janela do Malvo vive 30 min). */
export const BANK_RETURN_TTL_MS = 30 * 60_000;

export type BankReturnStatus = "SUCCESS" | "ERROR" | "CLOSED";
export type BankReturn = { scope: BankScope; status: BankReturnStatus; itemId: string | null; at: number };

const PROJECT_ID = "c6a061b9-4ae8-4241-9a99-3375bda32242";
const HOSTS = new Set(["conciergeia.app", "www.conciergeia.app", "sigmaconcierge.lovable.app"]);
const PROJECT_HOST = new RegExp(`^[a-z0-9-]+--${PROJECT_ID}\\.lovable\\.app$`);
const ITEM_ID = /^[A-Za-z0-9-]{1,100}$/;
const STATUSES: readonly string[] = ["SUCCESS", "ERROR", "CLOSED"];

const scopeOf = (v: string | null): BankScope | null => (v === "pf" || v === "pj" ? v : null);
const statusOf = (v: string | null): BankReturnStatus => (v && STATUSES.includes(v) ? (v as BankReturnStatus) : "CLOSED");
const itemOf = (v: string | null) => (v && ITEM_ID.test(v) ? v : null);

/**
 * Endereço do próprio app para onde o banco devolve a pessoa: o primeiro candidato (origem do pedido, página de
 * onde ele veio, endereço do pedido) que seja HTTPS e um endereço NOSSO. O Malvo recusa `http` e `localhost`, e um
 * endereço de fora nunca é registrado; sem candidato válido não se registra retorno (vale a página do Malvo).
 */
export function bankReturnOrigin(candidates: readonly (string | null | undefined)[]): string | null {
  for (const c of candidates) {
    if (!c) continue;
    let url: URL;
    try {
      url = new URL(c);
    } catch {
      /* silent — a malformed header is just not a candidate */
      continue;
    }
    if (url.protocol === "https:" && (HOSTS.has(url.hostname) || PROJECT_HOST.test(url.hostname))) return url.origin;
  }
  return null;
}

/** Endereço registrado no token. `itemId`, `status`, `message` e `malvoFlowId` são do Malvo: nunca entram aqui. */
export function bankReturnUrl(origin: string, scope: BankScope): string {
  return `${origin}${BANK_RETURN_PATH}?alcance=${scope}`;
}

/** Lê o retorno que o Malvo montou (`?alcance=pf&status=SUCCESS&itemId=…`). Sem alcance válido não é retorno nosso. */
export function parseBankReturn(search: string, now: number): BankReturn | null {
  const p = new URLSearchParams(search);
  const scope = scopeOf(p.get("alcance"));
  return scope ? { scope, status: statusOf(p.get("status")), itemId: itemOf(p.get("itemId")), at: now } : null;
}

/** Quando a página de retorno não consegue se fechar, ela vira a tela de Integrações com o resultado no endereço. */
export function integrationsReturnHref(r: Pick<BankReturn, "scope" | "status" | "itemId">): string {
  const p = new URLSearchParams({ banco: r.scope, resultado: r.status });
  if (r.itemId) p.set("item", r.itemId);
  return `/admin/integracoes?${p.toString()}`;
}

export function parseIntegrationsReturn(search: string, now: number): BankReturn | null {
  const p = new URLSearchParams(search);
  const scope = scopeOf(p.get("banco"));
  return scope ? { scope, status: statusOf(p.get("resultado")), itemId: itemOf(p.get("item")), at: now } : null;
}

function readStored(raw: string | null): BankReturn | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<BankReturn> | null;
    const scope = scopeOf(typeof v?.scope === "string" ? v.scope : null);
    if (!scope || typeof v?.at !== "number") return null;
    return { scope, status: statusOf(typeof v.status === "string" ? v.status : null), itemId: itemOf(typeof v.itemId === "string" ? v.itemId : null), at: v.at };
  } catch {
    /* silent — a corrupt stored value is just no return */
    return null;
  }
}

/** A página de retorno avisa as outras abas do app: canal entre abas e, para a aba que estava dormindo, o armazenamento. */
export function announceBankReturn(r: BankReturn): void {
  try {
    window.localStorage.setItem(BANK_RETURN_CHANNEL, JSON.stringify(r));
  } catch {
    /* silent — browser storage may be restricted */
  }
  try {
    const ch = new BroadcastChannel(BANK_RETURN_CHANNEL);
    ch.postMessage(r);
    ch.close();
  } catch {
    /* silent — BroadcastChannel unavailable in this browser; the stored value still reaches the other tab */
  }
}

/**
 * A tela que abriu a janela do banco escuta o retorno deste alcance, feito depois de `since`. Chega pelo canal entre
 * abas, pelo evento de armazenamento ou, se a aba dormia (celular), ao voltar para a frente. Cada retorno é
 * entregue uma vez só. Devolve a função que para de escutar.
 */
export function listenBankReturn(scope: BankScope, since: number, onReturn: (r: BankReturn) => void): () => void {
  let last = 0;
  const deliver = (r: BankReturn | null) => {
    if (!r || r.scope !== scope || r.at < since || r.at <= last) return;
    last = r.at;
    onReturn(r);
  };
  const fromStore = () => {
    try {
      deliver(readStored(window.localStorage.getItem(BANK_RETURN_CHANNEL)));
    } catch {
      /* silent — browser storage may be restricted */
    }
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === BANK_RETURN_CHANNEL) deliver(readStored(e.newValue));
  };
  const onVisible = () => {
    if (document.visibilityState === "visible") fromStore();
  };
  let ch: BroadcastChannel | null = null;
  try {
    ch = new BroadcastChannel(BANK_RETURN_CHANNEL);
    ch.onmessage = (e) => deliver(readStored(JSON.stringify(e.data)));
  } catch {
    /* silent — BroadcastChannel unavailable in this browser; storage and focus still deliver */
  }
  window.addEventListener("storage", onStorage);
  window.addEventListener("focus", fromStore);
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    ch?.close();
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("focus", fromStore);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
