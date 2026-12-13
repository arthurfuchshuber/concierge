// MÁSCARAS DE DADOS PESSOAIS (Fase 48, 13/12/2026). Funções PURAS, usadas no servidor (mascaramento por
// padrão de CPF/CNPJ/Pix/banco para quem não tem `financial_view`) e na tela (`SensitiveMaskedField`).
// Toda máscara usa "*" e é idempotente: um valor já mascarado não é mascarado de novo.

const digitsOf = (v: string) => v.replace(/\D+/g, "");

/** Já veio mascarado do servidor? (qualquer "*" no valor) */
export function isMaskedValue(v: unknown): boolean {
  return typeof v === "string" && v.includes("*");
}

/** CPF `***.456.***-**` · CNPJ `**.123.***\/****-**` (só os 3 dígitos do meio). Outro formato vira `***`. */
export function maskTaxId(v: string | null | undefined): string | null {
  if (v == null || v === "") return v ?? null;
  if (isMaskedValue(v)) return v;
  const d = digitsOf(v);
  if (d.length === 11) return `***.${d.slice(3, 6)}.***-**`;
  if (d.length === 14) return `**.${d.slice(2, 5)}.***/****-**`;
  return "***";
}

/** Chave Pix: mantém os 3 primeiros e os 2 últimos caracteres. Curta demais vira só asteriscos. */
export function maskPixKey(v: string | null | undefined): string | null {
  if (v == null || v === "") return v ?? null;
  if (isMaskedValue(v)) return v;
  const s = String(v).trim();
  if (s.length <= 6) return "*".repeat(Math.max(5, s.length));
  return `${s.slice(0, 3)}${"*".repeat(Math.min(12, s.length - 5))}${s.slice(-2)}`;
}

/**
 * Banco: mantém só o nome do banco; agência e conta viram asteriscos.
 * Aceita texto ("Itaú · Ag. 1234 · CC 56789-0") ou objeto ({ bank/banco/name, agency/agencia, account/conta }).
 */
export function maskBank(v: unknown): unknown {
  if (v == null || v === "") return v ?? null;
  if (typeof v === "string") {
    if (isMaskedValue(v)) return v;
    const name = v.split(/[\d·|,;/-]|\bag(?:[eê]ncia|\.)?\b|\bc(?:onta|c)\b/i)[0]!.trim();
    return `${name || "Banco"} · ag. **** · conta ****`;
  }
  if (typeof v === "object" && !Array.isArray(v)) {
    const o = v as Record<string, unknown>;
    const name = o.bank ?? o.banco ?? o.bank_name ?? o.nome ?? o.name ?? null;
    return { banco: typeof name === "string" ? name : null, agencia: "****", conta: "****" };
  }
  return "****";
}

/** Telefone `(41) 9****-7838`: DDD e últimos 4 dígitos; o resto vira asterisco. */
export function maskPhone(v: string | null | undefined): string | null {
  if (v == null || v === "") return v ?? null;
  if (isMaskedValue(v)) return v;
  let d = digitsOf(v);
  if ((d.length === 12 || d.length === 13) && d.startsWith("55")) d = d.slice(2);
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d[2]}****-${d.slice(-4)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ****-${d.slice(-4)}`;
  if (d.length > 4) return `****${d.slice(-4)}`;
  return "****";
}

/** Documento genérico de hóspede (RG, passaporte…): mantém os 2 últimos caracteres. */
export function maskDocument(v: string | null | undefined): string | null {
  if (v == null || v === "") return v ?? null;
  if (isMaskedValue(v)) return v;
  const d = digitsOf(v);
  if (d.length === 11 || d.length === 14) return maskTaxId(v);
  const s = String(v).trim();
  return s.length <= 2 ? "**" : `${"*".repeat(Math.min(10, s.length - 2))}${s.slice(-2)}`;
}

/** Campos financeiros de um cadastro de proprietário/prestador que só `financial_view` vê inteiros. */
export const STAKEHOLDER_FINANCIAL_FIELDS = ["doc", "pix_key", "bank"] as const;

/** Devolve uma CÓPIA do cadastro com CPF/CNPJ, Pix e banco mascarados (campos ausentes ficam como estão). */
export function maskStakeholderFinancial<T extends Record<string, unknown>>(row: T): T {
  const out: Record<string, unknown> = { ...row };
  if ("doc" in out) out.doc = maskTaxId(out.doc as string | null);
  if ("pix_key" in out) out.pix_key = maskPixKey(out.pix_key as string | null);
  if ("bank" in out) out.bank = maskBank(out.bank);
  return out as T;
}
