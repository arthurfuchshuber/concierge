/**
 * RECARREGAR = VOLTAR À ÚLTIMA TELA ABERTA (pedido do titular, 30/11/2026).
 *
 * `useRestorableState` substitui o `useState` do estado que abre uma janela (ou qual item,
 * aba ou detalhe está aberto nela). Enquanto o valor difere do inicial, ele fica guardado no
 * sessionStorage, por página. Ao RECARREGAR, cada janela relê o seu valor uma única vez e
 * reabre como estava — janela dentro de janela inclusive, porque cada nível guarda o seu.
 *
 * - Fechar a janela (valor volta ao inicial) apaga o registro.
 * - Sair da página/desmontar a janela apaga o registro (navegação normal não reabre nada).
 *   Recarregar não roda a desmontagem do React, então o registro sobrevive só ao reload.
 * - EXCEÇÃO (Fase 48.2, 13/12/2026): saída pela tela de bloqueio (reautenticação ou as 2 h)
 *   CONGELA o registro (`freezeWindowRestoreForReauth`): a desmontagem não apaga nada, e a volta
 *   pela entrada (carregamento completo na mesma aba) reabre a mesma tela, janelas e etapas.
 *   Se quem entrar de volta for outra pessoa, o registro congelado é descartado.
 * - App fechado de vez = sessionStorage zerado: nada volta (regra da primeira página do menu).
 * - Os dados de dentro da janela são relidos do servidor; guardamos só QUAL janela e QUAIS
 *   identificadores (ids, datas, filtros), nunca os números.
 */
import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { currentAuthUserIdSync } from "@/lib/auth-user-sync";

const STORE_KEY = "ci-janelas";
/** Marca de congelamento: a página está saindo para reautenticar (tela de bloqueio). */
const REAUTH_FLAG = "ci-reauthing";
/** Dono do registro congelado: outra pessoa entrando na mesma aba não herda as janelas. */
const REAUTH_OWNER = "ci-reauthing-owner";

type Store = Record<string, unknown>;

function read(): Store {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.sessionStorage.getItem(STORE_KEY);
    const v = raw ? JSON.parse(raw) : {};
    return v && typeof v === "object" ? (v as Store) : {};
  } catch {
    return {};
  }
}

/** Há algo guardado na aba? Evita ler/gravar à toa enquanto nenhuma janela está aberta. */
let hasAny = typeof window !== "undefined" && (() => {
  try {
    return window.sessionStorage.getItem(STORE_KEY) != null;
  } catch {
    return false;
  }
})();

function write(s: Store) {
  hasAny = Object.keys(s).length > 0;
  try {
    if (hasAny) window.sessionStorage.setItem(STORE_KEY, JSON.stringify(s));
    else window.sessionStorage.removeItem(STORE_KEY);
  } catch {
    /* silent — browser storage may be restricted */
  }
}

/** Retrato do que estava aberto ANTES deste carregamento: cada chave é consumida uma vez. */
let snapshot: Store | null = null;

/** Congela o registro das janelas: a desmontagem da página não apaga nada até a volta. */
export function freezeWindowRestoreForReauth(ownerId?: string | null) {
  try {
    window.sessionStorage.setItem(REAUTH_FLAG, "1");
    if (ownerId) window.sessionStorage.setItem(REAUTH_OWNER, ownerId);
    else window.sessionStorage.removeItem(REAUTH_OWNER);
  } catch {
    /* silent — browser storage may be restricted */
  }
}

/** Dono do congelamento ativo (ou null). */
export function reauthFreezeOwner(): string | null {
  try {
    if (window.sessionStorage.getItem(REAUTH_FLAG) !== "1") return null;
    return window.sessionStorage.getItem(REAUTH_OWNER);
  } catch {
    /* silent — browser storage may be restricted */
    return null;
  }
}

/** Encerra o congelamento (chamado na volta ao painel). Diz se havia um congelamento ativo. */
export function consumeReauthFreeze(): boolean {
  try {
    const active = window.sessionStorage.getItem(REAUTH_FLAG) === "1";
    window.sessionStorage.removeItem(REAUTH_FLAG);
    window.sessionStorage.removeItem(REAUTH_OWNER);
    return active;
  } catch {
    /* silent — browser storage may be restricted */
    return false;
  }
}

/** Esquece tudo o que estava guardado (registro, retrato deste carregamento e congelamento). */
export function discardWindowRestore() {
  snapshot = {};
  hasAny = false;
  try {
    window.sessionStorage.removeItem(STORE_KEY);
    window.sessionStorage.removeItem(REAUTH_FLAG);
    window.sessionStorage.removeItem(REAUTH_OWNER);
  } catch {
    /* silent — browser storage may be restricted */
  }
}

/** Primeiro retrato: um registro congelado por outra pessoa nunca reabre para quem entrou agora. */
function initialSnapshot(): Store {
  const owner = reauthFreezeOwner();
  const current = owner ? currentAuthUserIdSync() : null;
  if (owner && current && owner !== current) {
    discardWindowRestore();
    return {};
  }
  return read();
}

if (typeof window !== "undefined") snapshot = initialSnapshot();
function takeFromSnapshot(key: string): { found: boolean; value?: unknown } {
  if (typeof window === "undefined") return { found: false };
  if (snapshot === null) snapshot = initialSnapshot();
  if (!(key in snapshot)) return { found: false };
  const value = snapshot[key];
  delete snapshot[key];
  return { found: true, value };
}

function fullKey(scope: string, key: string): string {
  const path = typeof window === "undefined" ? "" : window.location.pathname;
  return `${path}::${scope ? `${scope}/` : ""}${key}`;
}

/**
 * Escopo da janela: o mesmo componente pode aparecer no Kanban e dentro de uma janela
 * (ex.: card de check-in). Quem abre a janela envolve o conteúdo em `<RestoreScope>`, e
 * as chaves de dentro ficam únicas. Funciona através de portais (contexto do React).
 */
const ScopeCtx = createContext("");
export function RestoreScope({ name, children }: { name: string; children: ReactNode }) {
  const parent = useContext(ScopeCtx);
  return createElement(ScopeCtx.Provider, { value: parent ? `${parent}/${name}` : name }, children);
}

/** Só guarda o que volta igual do JSON (sem funções, arquivos, datas, Map/Set, elementos). */
function isPlain(v: unknown, depth = 0): boolean {
  if (depth > 12) return false;
  if (v === null || typeof v === "string" || typeof v === "boolean") return true;
  if (typeof v === "number") return Number.isFinite(v);
  if (Array.isArray(v)) return v.every((x) => isPlain(x, depth + 1));
  if (typeof v === "object") {
    const proto = Object.getPrototypeOf(v);
    if (proto !== Object.prototype && proto !== null) return false;
    return Object.values(v as Record<string, unknown>).every((x) => x === undefined || isPlain(x, depth + 1));
  }
  return false;
}

function save(k: string, value: unknown, initial: unknown) {
  // Caminho rápido: valor inicial e nada guardado → nem lê a memória da aba.
  if ((value === initial || value === undefined) && !hasAny) return;
  const s = read();
  if (!isPlain(value)) {
    // Valor que não sobrevive ao JSON: não restaura (nunca reabre uma janela quebrada).
    if (k in s) {
      delete s[k];
      write(s);
    }
    return;
  }
  // Só grava quando algo muda de fato: centenas de cards montando na tela não geram escrita nenhuma.
  if (JSON.stringify(value) === JSON.stringify(initial) || value === undefined) {
    if (!(k in s)) return;
    delete s[k];
  } else {
    if (k in s && JSON.stringify(s[k]) === JSON.stringify(value)) return;
    s[k] = value;
  }
  write(s);
}

/**
 * Igual ao `useState`, mas o valor volta após recarregar a página.
 * `key` precisa ser único na página (inclua o tipo/instância da janela quando o mesmo
 * componente aparece mais de uma vez). Só aceita valores serializáveis em JSON.
 */
export function useRestorableState<T>(
  key: string,
  initial: T,
  opts?: { perInstance?: boolean },
): [T, Dispatch<SetStateAction<T>>] {
  const ctxScope = useContext(ScopeCtx);
  // `perInstance`: o mesmo componente aparece várias vezes na página (ex.: um por linha);
  // o id do React é estável entre carregamentos com a mesma árvore.
  const reactId = useId();
  const scope = opts?.perInstance ? `${ctxScope}#${reactId}` : ctxScope;
  const [value, setValue] = useState<T>(initial);
  const initialRef = useRef(initial);
  const kRef = useRef<string | null>(null);

  // Restaura depois de montar (evita divergência com o HTML do servidor).
  useEffect(() => {
    const k = fullKey(scope, key);
    kRef.current = k;
    const got = takeFromSnapshot(k);
    // Depois dos efeitos de montagem da própria tela (ex.: "fechada → recolhe o card"),
    // para que o valor restaurado seja o último a valer.
    if (got.found) queueMicrotask(() => setValue(got.value as T));
    return () => {
      // Saindo para reautenticar (tela de bloqueio): NÃO apaga; o registro fica congelado
      // para reabrir a mesma tela logo depois da entrada.
      try {
        if (window.sessionStorage.getItem(REAUTH_FLAG) === "1") return;
      } catch {
        /* silent — browser storage may be restricted */
      }
      // Desmontou (fechou a página/componente): não reabre em navegação futura.
      if (!hasAny) return;
      const s = read();
      if (k in s) {
        delete s[k];
        write(s);
      }
    };
  }, [scope, key]);

  useEffect(() => {
    const k = kRef.current ?? fullKey(scope, key);
    save(k, value, initialRef.current);
  }, [scope, key, value]);

  const set = useCallback<Dispatch<SetStateAction<T>>>((v) => setValue(v), []);
  return [value, set];
}

/** Só para testes. */
export function __resetWindowRestore() {
  snapshot = null;
}
