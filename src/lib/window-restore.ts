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
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";

const STORE_KEY = "ci-janelas";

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

function write(s: Store) {
  try {
    if (Object.keys(s).length) window.sessionStorage.setItem(STORE_KEY, JSON.stringify(s));
    else window.sessionStorage.removeItem(STORE_KEY);
  } catch {
    /* sem sessionStorage: só não restaura */
  }
}

/** Retrato do que estava aberto ANTES deste carregamento: cada chave é consumida uma vez. */
let snapshot: Store | null = typeof window === "undefined" ? null : read();
function takeFromSnapshot(key: string): { found: boolean; value?: unknown } {
  if (typeof window === "undefined") return { found: false };
  if (snapshot === null) snapshot = read();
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

function save(k: string, value: unknown, initial: unknown) {
  const s = read();
  if (JSON.stringify(value) === JSON.stringify(initial) || value === undefined) delete s[k];
  else s[k] = value;
  write(s);
}

/**
 * Igual ao `useState`, mas o valor volta após recarregar a página.
 * `key` precisa ser único na página (inclua o tipo/instância da janela quando o mesmo
 * componente aparece mais de uma vez). Só aceita valores serializáveis em JSON.
 */
export function useRestorableState<T>(key: string, initial: T): [T, Dispatch<SetStateAction<T>>] {
  const scope = useContext(ScopeCtx);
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
      // Desmontou (fechou a página/componente): não reabre em navegação futura.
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
