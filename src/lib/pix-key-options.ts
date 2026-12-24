import type { PixKeyType } from "@/lib/asaas.functions";

/** Tipos de chave Pix na ordem e com os nomes das telas (pagamentos e ficha). */
export const PIX_KEY_OPTIONS: ReadonlyArray<{ value: PixKeyType; label: string }> = [
  { value: "CPF", label: "CPF" },
  { value: "CNPJ", label: "CNPJ" },
  { value: "EMAIL", label: "E-mail" },
  { value: "PHONE", label: "Telefone" },
  { value: "EVP", label: "Chave aleatória" },
];
