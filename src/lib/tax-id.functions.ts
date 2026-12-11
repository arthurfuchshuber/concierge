import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

// Valida CPF/CNPJ. Para CNPJ, consulta a Receita Federal via BrasilAPI
// (endpoint público que espelha dados oficiais). Para CPF, a Receita não
// expõe consulta pública — validamos apenas os dígitos verificadores
// oficiais (algoritmo da própria RF).

function onlyDigits(v: string) {
  return (v ?? "").replace(/\D+/g, "");
}

function isValidCPFDigits(d: string): boolean {
  if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
  const calc = (base: string, factor: number) => {
    let sum = 0;
    for (let i = 0; i < base.length; i++) sum += Number(base[i]) * (factor - i);
    const rest = (sum * 10) % 11;
    return rest === 10 ? 0 : rest;
  };
  return (
    calc(d.slice(0, 9), 10) === Number(d[9]) &&
    calc(d.slice(0, 10), 11) === Number(d[10])
  );
}

function isValidCNPJDigits(d: string): boolean {
  if (d.length !== 14 || /^(\d)\1{13}$/.test(d)) return false;
  const calc = (base: string) => {
    const weights =
      base.length === 12
        ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
        : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    let sum = 0;
    for (let i = 0; i < base.length; i++) sum += Number(base[i]) * weights[i];
    const rest = sum % 11;
    return rest < 2 ? 0 : 11 - rest;
  };
  return (
    calc(d.slice(0, 12)) === Number(d[12]) &&
    calc(d.slice(0, 13)) === Number(d[13])
  );
}

export type TaxIdCheck = {
  ok: boolean;
  kind: "cpf" | "cnpj";
  digits: string;
  formatted: string;
  name?: string | null;
  status?: string | null;
  error?: string;
  /** Aviso não bloqueante (ex.: Receita fora do ar, validado só pelos dígitos). */
  warning?: string;
};

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export const CNPJ_PRIMARY_TIMEOUT_MS = 5000;
export const CNPJ_SECONDARY_TIMEOUT_MS = 4000;
export const CNPJ_OFFLINE_WARNING =
  "Receita Federal temporariamente indisponível; validado pelos dígitos verificadores.";

function formatCnpj(d: string) {
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12, 14)}`;
}

type AuthorityAnswer =
  | { kind: "found"; name: string | null; situacao: string }
  | { kind: "not_found" }
  | { kind: "unavailable" };

async function askBrasilApi(d: string, fetchImpl: FetchLike): Promise<AuthorityAnswer> {
  try {
    const res = await fetchImpl(`https://brasilapi.com.br/api/cnpj/v1/${d}`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(CNPJ_PRIMARY_TIMEOUT_MS),
    });
    if (res.status === 404) return { kind: "not_found" };
    if (!res.ok) return { kind: "unavailable" };
    const json: any = await res.json();
    return {
      kind: "found",
      name: json?.razao_social ?? json?.nome_fantasia ?? null,
      situacao: String(json?.descricao_situacao_cadastral ?? json?.situacao ?? "").toUpperCase(),
    };
  } catch {
    /* silent — primary tax authority api timeout or failure falls back to ReceitaWS */
    return { kind: "unavailable" };
  }
}

async function askReceitaWs(d: string, fetchImpl: FetchLike): Promise<AuthorityAnswer> {
  try {
    const res = await fetchImpl(`https://receitaws.com.br/v1/cnpj/${d}`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(CNPJ_SECONDARY_TIMEOUT_MS),
    });
    if (res.status === 404) return { kind: "not_found" };
    if (!res.ok) return { kind: "unavailable" };
    const json: any = await res.json();
    if (String(json?.status ?? "").toUpperCase() === "ERROR") return { kind: "not_found" };
    return {
      kind: "found",
      name: json?.nome || json?.fantasia || null,
      situacao: String(json?.situacao ?? "").toUpperCase(),
    };
  } catch {
    /* silent — secondary tax authority api timeout or failure falls back to check digits */
    return { kind: "unavailable" };
  }
}

/**
 * Valida um CNPJ (só dígitos) contra a Receita: dígitos verificadores primeiro
 * (sem rede), depois BrasilAPI (5 s), ReceitaWS (4 s) e, se ambas falharem,
 * aceita pelos dígitos com `warning` — a queda de um serviço externo nunca
 * trava o cadastro.
 */
export async function checkCnpjWithAuthorities(
  d: string,
  fetchImpl: FetchLike = (input, init) => fetch(input, init),
): Promise<TaxIdCheck> {
  const kind = "cnpj" as const;
  const formatted = formatCnpj(d);
  if (!isValidCNPJDigits(d)) {
    return { ok: false, kind, digits: d, formatted, error: "CNPJ inválido." };
  }

  let answer = await askBrasilApi(d, fetchImpl);
  if (answer.kind === "unavailable") answer = await askReceitaWs(d, fetchImpl);

  if (answer.kind === "not_found") {
    return { ok: false, kind, digits: d, formatted, error: "CNPJ não encontrado na Receita Federal." };
  }
  if (answer.kind === "unavailable") {
    return {
      ok: true,
      kind,
      digits: d,
      formatted,
      name: null,
      status: "ATIVA",
      warning: CNPJ_OFFLINE_WARNING,
    };
  }
  const { name, situacao } = answer;
  if (situacao && situacao !== "ATIVA") {
    return {
      ok: false,
      kind,
      digits: d,
      formatted,
      name,
      status: situacao,
      error: `CNPJ encontrado, mas a situação cadastral é "${situacao}". Só é possível prosseguir com CNPJ ATIVO.`,
    };
  }
  return { ok: true, kind, digits: d, formatted, name, status: situacao || "ATIVA" };
}

export const validateTaxId = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { value: string }) => data)
  .handler(async ({ data, context }): Promise<TaxIdCheck> => {
    const d = onlyDigits(data.value);
    const kind: "cpf" | "cnpj" = d.length > 11 ? "cnpj" : "cpf";

    // Anti-duplicidade: outro painel já cadastrou este documento?
    const { data: existing } = await context.supabase
      .from("profiles")
      .select("id")
      .neq("id", context.userId)
      .eq("cpf", d)
      .limit(1)
      .maybeSingle();
    if (existing) {
      const formattedDup =
        kind === "cnpj"
          ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12, 14)}`
          : `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9, 11)}`;
      return {
        ok: false,
        kind,
        digits: d,
        formatted: formattedDup,
        error: `Este ${kind === "cnpj" ? "CNPJ" : "CPF"} já está cadastrado em outra conta. Cada painel precisa ter um documento único.`,
      };
    }

    if (kind === "cpf") {
      const formatted = `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9, 11)}`;
      if (!isValidCPFDigits(d)) {
        return { ok: false, kind, digits: d, formatted, error: "CPF inválido." };
      }
      // Receita Federal não expõe consulta pública de CPF. Validamos os
      // dígitos verificadores oficiais — mesmo algoritmo da RF.
      return { ok: true, kind, digits: d, formatted };
    }

    return checkCnpjWithAuthorities(d);
  });
