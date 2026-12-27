// O que a IA lê pode vir com trecho protegido trocado por uma marca. Gravar esse texto apagaria o original: a
// preparação é recusada e a pessoa edita na tela. Vale para toda ferramenta que prepara gravação.
import type { AgentTool } from "@/lib/llm/gateway.server";
import { BLOCK_MARKER, SECRET_MARKER } from "@/lib/guest-ai/secret-scrub";
import { toolError } from "./tool-errors";

const carriesMark = (v: unknown): boolean =>
  typeof v === "string"
    ? v.includes(SECRET_MARKER) || v.includes(BLOCK_MARKER)
    : v !== null && typeof v === "object" && Object.values(v).some(carriesMark);

export function withoutMaskedText(tool: AgentTool): AgentTool {
  return {
    ...tool,
    execute: async (args) =>
      carriesMark(args)
        ? toolError(
            "dados_invalidos",
            "O texto traz a marca de um trecho protegido, e gravá-lo apagaria o que está cadastrado. Se é edição de um texto que já existe, peça para a pessoa editar na tela; se é um texto novo, escreva sem esse trecho.",
          )
        : tool.execute(args),
  };
}
