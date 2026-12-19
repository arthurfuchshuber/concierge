import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getPropertyCovers } from "@/lib/property-covers.functions";
import {
  CoverRenewal,
  newRenewalState,
  usableCover,
  usableCoverSet,
  type RenewalState,
  type CoverImage,
  type CoverRow,
} from "@/lib/images/cover-renewal";
import { PROPERTY_COVERS_KEY } from "@/lib/images/cover-persistence";
import { currentAuthUserIdSync } from "@/lib/auth-user-sync";
import { activeAccountIdSync } from "@/lib/active-account-sync";

const CHUNK = 50;

/** Estado das tentativas por chave, FORA do componente (remontar não zera o contador). Limpo ao trocar de identidade. */
const renewalStates = new Map<string, RenewalState>();
/** Só para testes: zera o registro de tentativas. */
export function resetCoverRenewalStates(): void {
  renewalStates.clear();
}

function stateFor(key: string, identityPrefix: string): RenewalState {
  for (const k of renewalStates.keys()) if (!k.startsWith(identityPrefix)) renewalStates.delete(k);
  let st = renewalStates.get(key);
  if (!st) renewalStates.set(key, (st = newRenewalState()));
  return st;
}

/**
 * Capas dos imóveis exibidos (H5.2, Onda 1, PR 1C). Consulta própria, só em memória (nunca persistida),
 * com renovação por agendador explícito. Nenhuma tela usa este hook ainda.
 * A capa nunca bloqueia a operação. Falha localizada de um imóvel ou vencimento = `null` (marcador de lugar).
 * Falha GLOBAL do lote é erro da consulta: o agendador tenta de novo com 30 s de intervalo e teto de 5.
 */
/** Quantas instâncias do hook usam cada chave: a consulta só é cancelada/removida quando a última sai. */
const KEY_USERS = new Map<string, number>();

/** Consulta, renovação e isolamento COMPARTILHADOS pelos dois hooks (uma única implementação). */
function useCoverRows(propertyIds: readonly string[]): CoverRow[] {
  return useCoverRowsFrom(propertyIds, useServerFn(getPropertyCovers), "team");
}

// Mesma máquina com a função de servidor escolhida pelo chamador (painel admin usa outra, com outra audiência).
// A chave do painel admin leva um sufixo próprio: nunca se mistura com a das telas da equipe.
export function useCoverRowsFrom(
  propertyIds: readonly string[],
  fn: (args: { data: { propertyIds: string[]; accountOwnerId?: string | null } }) => Promise<CoverRow[]>,
  source: "team" | "admin_panel",
): CoverRow[] {
  const qc = useQueryClient();
  const userId = currentAuthUserIdSync() ?? "anon";
  const accountId = activeAccountIdSync() ?? "own";
  // Chave estável por conteúdo: um novo array com os mesmos ids NÃO reinicia a consulta nem o agendador.
  const idsKey = [...new Set(propertyIds)].sort().join(",");
  const ids = useMemo(() => (idsKey ? idsKey.split(",") : []), [idsKey]);
  const key = useMemo(
    () => (source === "team" ? [PROPERTY_COVERS_KEY, userId, accountId, idsKey] : [PROPERTY_COVERS_KEY, userId, accountId, idsKey, source]) as readonly string[],
    [userId, accountId, idsKey, source],
  );
  // As linhas guardam a chave COMPLETA (usuário, conta, ids): nunca são devolvidas a outra identidade.
  const keyId = key.join("|");
  const [state, setState] = useState<{ keyId: string; rows: CoverRow[] }>({ keyId: "", rows: [] });
  const fnRef = useRef(fn);
  fnRef.current = fn;

  useEffect(() => {
    if (ids.length === 0) {
      setState({ keyId, rows: [] });
      return;
    }
    const controller = new CoverRenewal({
      state: stateFor(key.join("|"), `${PROPERTY_COVERS_KEY}|${userId}|${accountId}|`),
      now: () => Date.now(),
      setTimer: (f, ms) => setTimeout(f, ms),
      clearTimer: (h) => clearTimeout(h as ReturnType<typeof setTimeout>),
      // Uma consulta em voo por chave (react-query deduplica); lotes de até 50 ids.
      fetch: () =>
        qc.fetchQuery({
          queryKey: key,
          staleTime: 0,
          retry: false,
          queryFn: async () => {
            const out: CoverRow[] = [];
            for (let i = 0; i < ids.length; i += CHUNK)
              out.push(
                ...(await fnRef.current({
                  data: {
                    propertyIds: ids.slice(i, i + CHUNK),
                    // Só uma SUGESTÃO da conta aberta no painel; o servidor valida e decide a audiência.
                    accountOwnerId: accountId === "own" ? null : accountId,
                  },
                })),
              );
            return out;
          },
        }),
      onRows: (rows) => setState({ keyId, rows }),
    });
    const resume = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      controller.onResume();
    };
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    KEY_USERS.set(keyId, (KEY_USERS.get(keyId) ?? 0) + 1);
    controller.start();
    return () => {
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
      controller.dispose();
      // Troca de usuário, de conta ou de ids: cancela e remove as consultas desta chave (nada fica em memória).
      // Só quando nenhuma outra tela ainda usa a mesma chave (painel e janela abertos juntos).
      const left = (KEY_USERS.get(keyId) ?? 1) - 1;
      if (left > 0) {
        KEY_USERS.set(keyId, left);
        return;
      }
      KEY_USERS.delete(keyId);
      qc.cancelQueries({ queryKey: key, exact: true });
      qc.removeQueries({ queryKey: key, exact: true });
    };
  }, [qc, key, keyId, ids, userId, accountId]);

  // Linhas de outra identidade (ou de outros ids) nunca saem do hook, nem por uma renderização.
  return useMemo(() => (state.keyId === keyId ? state.rows : []), [state, keyId]);
}

export function usePropertyCovers(propertyIds: readonly string[]): Map<string, CoverImage | null> {
  const rows = useCoverRows(propertyIds);
  return useMemo(() => {
    const now = Date.now();
    return new Map(rows.map((r) => [r.propertyId, usableCover(r.cover, now)]));
  }, [rows]);
}

/**
 * Fotos de reserva (regra de 05/10/2026): principal + alternativas ainda válidas, na ordem. A tela tenta uma a
 * uma (`CoverImage`). Mesma consulta, renovação e isolamento do `usePropertyCovers`; só em memória.
 */
export function usePropertyCoverSets(propertyIds: readonly string[]): Map<string, CoverImage[]> {
  const rows = useCoverRows(propertyIds);
  return useMemo(() => {
    const now = Date.now();
    return new Map(rows.map((r) => [r.propertyId, usableCoverSet(r, now)]));
  }, [rows]);
}
