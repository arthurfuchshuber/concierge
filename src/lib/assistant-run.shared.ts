/**
 * O formato de uma pergunta ao Assistente do Painel.
 *
 * Fica fora do arquivo `.server` porque quem valida é o servidor, mas quem
 * monta o corpo do pedido é a tela — e as duas pontas precisam concordar sem
 * que o navegador acabe importando código de servidor.
 */
import { z } from "zod";

export const AssistantAskInput = z.object({
  threadId: z.string().uuid().nullable().optional(),
  message: z.string().trim().min(1).max(2000),
  /**
   * RETOMADA (14/12/2026): id da pergunta JÁ gravada cuja resposta foi interrompida (app fechado, Worker encerrado).
   * Com ele, o turno não grava a pergunta de novo: confere que ela é desta pessoa e desta conversa e responde a ela.
   */
  existingUserMessageId: z.string().uuid().nullable().optional(),
  /** Ações preparadas que ainda esperam o toque nesta tela (ids dados pelo servidor), para o modelo poder corrigi-las. */
  openActionIds: z.array(z.string().uuid()).max(20).optional(),
  /** Rota em que a pessoa está — "onde eu marco isso?" depende disso. */
  currentPath: z.string().max(300).nullable().optional(),
  /**
   * Imagem anexada, como data URL (pedido explícito, 07/09/2026). Vai junto da
   * pergunta para o modelo olhar — um print da tela costuma explicar melhor
   * que qualquer descrição. Não é gravada em lugar nenhum.
   */
  imageDataUrl: z
    .string()
    .max(8_000_000)
    .regex(/^data:image\/(png|jpe?g|webp|gif);base64,/)
    .nullable()
    .optional(),
  /**
   * ARQUIVO ANEXADO À PERGUNTA (21/09/2026) — só a ficha, não o conteúdo.
   *
   * Pedido: "se um usuário interno mandar um vídeo pedindo para anexar a
   * alguma reserva ou alguma limpeza feita, ela tem que conseguir". O vídeo
   * NÃO sobe junto da pergunta: fica no aparelho enquanto a IA descobre a qual
   * estadia ele pertence, e só sobe na confirmação — pelo mesmo caminho da
   * tela de registros. O que vem aqui é o que o modelo precisa saber para
   * decidir: nome, tipo, tamanho e duração.
   */
  attachment: z
    .object({
      name: z.string().trim().min(1).max(300),
      mime: z.string().trim().min(1).max(150),
      sizeBytes: z.number().int().nonnegative(),
      kind: z.enum(["photo", "video", "audio", "file"]),
      durationMs: z.number().int().nonnegative().nullable().optional(),
    })
    .nullable()
    .optional(),
});

/** Mensagem que espera a vez enquanto a anterior é respondida. O id vem da tela: repetir o envio não grava duas. */
export const AssistantQueueInput = z.object({
  id: z.string().uuid(),
  threadId: z.string().uuid(),
  message: AssistantAskInput.shape.message,
});

/** Outra execução já responde a esta pergunta: a pessoa lê esta frase e a resposta chega pelo histórico. */
export const TURN_STILL_RUNNING = "A resposta desta pergunta ainda está sendo preparada.";

export type AssistantAskData = z.infer<typeof AssistantAskInput>;

/** O que o painel recebe enquanto o turno roda (SSE). */
export type AssistantEvent =
  | { type: "stage"; label: string }
  | { type: "delta"; text: string; step: number };
