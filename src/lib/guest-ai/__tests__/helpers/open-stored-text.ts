import type { StoredTextGuard } from "@/lib/guest-ai/data/credentials.server";

/** Imóvel sem nenhum valor cadastrado: a conversa passa inteira e toda frase pode ser guardada. */
export const OPEN_STORED_TEXT: StoredTextGuard = {
  clean: (messages) => messages.map((m) => m.text),
  storable: () => true,
};
