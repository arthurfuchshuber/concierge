import { createFileRoute } from "@tanstack/react-router";
import { MAX_FILE_BODY_BYTES, uploadApiFile } from "@/lib/public-api/files.server";
import { apiHandlers } from "@/lib/public-api/handler.server";

/**
 * API v1: guarda uma foto, vídeo, áudio ou PDF na pasta do imóvel (ou da conversa) e devolve o caminho, para a
 * ação que registra o anexo. A permissão depende do destino e é conferida antes de qualquer leitura do arquivo.
 */
export const Route = createFileRoute("/api/public/v1/files")({
  server: {
    handlers: apiHandlers({
      POST: {
        scope: null,
        status: 201,
        maxBodyBytes: MAX_FILE_BODY_BYTES,
        run: async ({ db, caller, propertyIds, body }) => ({ data: await uploadApiFile({ db, caller, propertyIds, body }) }),
      },
    }),
  },
});
