/**
 * M7.1-CREDS-02 (22/12/2026): fronteira ÚNICA de ESCRITA de credenciais do imóvel.
 *
 * Incidente: o campo do código da fechadura ficou com o texto "[redacted]" (gravado pela API v1 em 18/12) e a IA do
 * hóspede perdeu a resposta inteira, porque a LEITURA já tratava máscara como "não cadastrado" mas nenhum ESCRITOR
 * recusava a máscara. Regra: uma máscara estrutural nunca é aceita como novo valor de credencial; o valor anterior
 * fica como está e o chamador recebe um erro explícito, em português simples, sem repetir o valor recebido.
 *
 * Reusa a detecção estrutural de `guest-ai/credential-value.ts` (sem lista nova de palavras). Vazio e null NÃO são
 * máscara: seguem o contrato de limpeza de cada escritor. Códigos curtos legítimos (0000, 1234, A1) passam.
 */
import { isPlaceholderCredentialValue } from "@/lib/guest-ai/credential-value";

/** Colunas de `properties` que guardam credencial (a mesma regra vale para qualquer escritor novo). */
export const CREDENTIAL_COLUMNS = ["lock_code", "gate_code", "pin_code", "wifi_password", "access_codes_pin"] as const;
export type CredentialColumn = (typeof CREDENTIAL_COLUMNS)[number];

const LABELS: Record<CredentialColumn, string> = {
  lock_code: "o código da fechadura",
  gate_code: "o código do portão",
  pin_code: "o PIN",
  wifi_password: "a senha do Wi-Fi",
  access_codes_pin: "o PIN de acesso",
};

export class CredentialWriteError extends Error {
  readonly columns: CredentialColumn[];
  constructor(columns: CredentialColumn[], reason: "mask" | "type") {
    const what = columns.map((c) => LABELS[c]).join(", ");
    super(
      reason === "mask"
        ? `O valor informado para ${what} parece um texto no lugar de um código. Informe o código real ou deixe o campo vazio. Nada foi alterado.`
        : `O valor informado para ${what} não está num formato aceito. Nada foi alterado.`,
    );
    this.name = "CredentialWriteError";
    this.columns = columns;
  }
}

export function isCredentialColumn(name: string): name is CredentialColumn {
  return (CREDENTIAL_COLUMNS as readonly string[]).includes(name);
}

/**
 * Confere os campos de credencial presentes num patch/linha de `properties`. Lança `CredentialWriteError` se algum
 * for máscara estrutural ou tiver tipo incompatível (número, objeto etc.). `undefined`, `null` e "" são aceitos.
 * Validação atômica: se UM campo é inválido, o chamador não deve gravar NENHUM.
 */
export function assertCredentialsWritable(values: Record<string, unknown> | null | undefined): void {
  if (!values) return;
  const masked: CredentialColumn[] = [];
  const badType: CredentialColumn[] = [];
  for (const col of CREDENTIAL_COLUMNS) {
    if (!(col in values)) continue;
    const v = values[col];
    if (v === undefined || v === null) continue;
    if (typeof v !== "string") {
      badType.push(col);
      continue;
    }
    if (isPlaceholderCredentialValue(v)) masked.push(col);
  }
  if (masked.length) throw new CredentialWriteError(masked, "mask");
  if (badType.length) throw new CredentialWriteError(badType, "type");
}

/**
 * Entradas de credencial "extras" do Dossiê (chave `custom:cred:*`): o texto da entrada é uma credencial e segue a
 * mesma regra. Outras entradas (texto livre) NÃO são tocadas: mensagem livre pode conter colchetes legitimamente.
 */
export function assertCredentialEntryWritable(isCredentialEntry: boolean, value: unknown): void {
  if (!isCredentialEntry) return;
  if (value === undefined || value === null) return; // omitido/null: contrato de limpeza do escritor, não é máscara
  if (typeof value !== "string") throw new CredentialWriteError(["lock_code"], "type");
  if (isPlaceholderCredentialValue(value)) throw new CredentialWriteError(["lock_code"], "mask");
}

/**
 * Para ESCRITORES AUTOMÁTICOS (importação/sincronização do anúncio): em vez de derrubar a sincronização inteira, o
 * campo de credencial que vier como máscara/tipo inválido simplesmente NÃO é gravado (o valor anterior fica) e os
 * demais campos seguem. Escritores manuais e a API usam `assertCredentialsWritable` (erro explícito ao chamador).
 */
export function withoutInvalidCredentials<T extends Record<string, unknown>>(values: T): T {
  const out: Record<string, unknown> = { ...values };
  for (const col of CREDENTIAL_COLUMNS) {
    if (!(col in out)) continue;
    try {
      assertCredentialsWritable({ [col]: out[col] });
    } catch {
      delete out[col];
    }
  }
  return out as T;
}
