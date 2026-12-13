// SANITIZAÇÃO DE DADOS PESSOAIS NAS FERRAMENTAS DO COPILOTO (Fase 48, 13/12/2026). PURA.
// O que as ferramentas de CONSULTA devolvem ao modelo passa por aqui: CPF/CNPJ, Pix, senhas/códigos e telefones
// completos saem mascarados (pela CHAVE do campo e, em texto livre, pelo FORMATO de CPF/CNPJ/telefone).
// Não se aplica a `consultar_credenciais_imovel`, que existe justamente para entregar os códigos à equipe
// autorizada (decisão de autonomia registrada no relatório da fase, não alterada em silêncio).
import { maskBank, maskDocument, maskPhone, maskPixKey, maskTaxId } from "@/lib/pii-mask";

const norm = (k: string) => k.toLowerCase().replace(/[^a-z0-9]/g, "");

const TAX_KEYS = new Set(["doc", "cpf", "cnpj", "cpfcnpj", "documento", "docnumber", "taxid", "document"]);
const PIX_KEYS = new Set(["pix", "pixkey", "chavepix"]);
const BANK_KEYS = new Set(["bank", "banco", "bankdata", "contabancaria", "agencia", "conta"]);
const SECRET_KEY = /(senha|password|passcode|passwd|secret|segredo|token|lockcode|gatecode|pincode|codigodeacesso|accesscode|doorcode)/;
const PHONE_KEY = /(phone|telefone|celular|whatsapp|fone)$/;

// Texto livre: só formatos inequívocos (evita estragar links, ids e valores).
const CPF_RE = /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g;
const CNPJ_RE = /\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g;
const PHONE_RE = /(?:\+?55[\s.-]?)?\(?\b\d{2}\)?[\s.-]?9?\d{4}[\s.-]\d{4}\b/g;

function redactText(s: string): string {
  if (/^https?:\/\//i.test(s)) return s;
  return s
    .replace(CNPJ_RE, (m) => maskTaxId(m) ?? "***")
    .replace(CPF_RE, (m) => maskTaxId(m) ?? "***")
    .replace(PHONE_RE, (m) => maskPhone(m) ?? "****");
}

function redactByKey(key: string, value: unknown): { hit: boolean; value: unknown } {
  const k = norm(key);
  if (value == null || value === "") return { hit: false, value };
  if (SECRET_KEY.test(k)) return { hit: true, value: "[oculto]" };
  if (typeof value === "string" || typeof value === "number") {
    const v = String(value);
    if (TAX_KEYS.has(k)) return { hit: true, value: maskTaxId(v) ?? maskDocument(v) };
    if (PIX_KEYS.has(k)) return { hit: true, value: maskPixKey(v) };
    if (PHONE_KEY.test(k)) return { hit: true, value: maskPhone(v) };
  }
  if (BANK_KEYS.has(k)) return { hit: true, value: maskBank(value) };
  return { hit: false, value };
}

/** Cópia profunda com CPF/CNPJ, Pix, banco, senhas/códigos e telefones mascarados. Não altera o original. */
export function redactPiiForModel<T>(value: T, depth = 0): T {
  if (depth > 12) return value;
  if (typeof value === "string") return redactText(value) as unknown as T;
  if (Array.isArray(value)) return value.map((v) => redactPiiForModel(v, depth + 1)) as unknown as T;
  if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const byKey = redactByKey(k, v);
      out[k] = byKey.hit ? byKey.value : redactPiiForModel(v, depth + 1);
    }
    return out as T;
  }
  return value;
}

type ExecutableTool = { name: string; execute: (args: Record<string, unknown>) => Promise<unknown> | unknown };

/** Envolve uma ferramenta de consulta: o resultado só chega ao modelo depois da sanitização. */
export function withPiiRedaction<T extends ExecutableTool>(tool: T): T {
  const run = tool.execute;
  return { ...tool, execute: async (args: Record<string, unknown>) => redactPiiForModel(await run(args)) };
}
