import { createServerFn, createServerOnlyFn } from "@tanstack/react-start";
import type { ScreenContext } from "@/lib/screen-routine";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { pausePatch } from "@/lib/chat/pause";
import type { HumanPausePatch } from "@/lib/chat/human-pause.server";

const AttachmentType = z.enum(["image", "audio", "video", "document"]);

const MAX_BYTES = 20 * 1024 * 1024; // 20 MB
const MAX_AUDIO_MS = 60_000;

/**
 * Creates a signed URL so the browser can read a private chat attachment.
 */
export const parseSignChatAttachmentUrl = (input: { path: string }) =>
    z.object({ path: z.string().min(3).max(500) }).parse(input);
export const signChatAttachmentUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseSignChatAttachmentUrl)
  .handler(async ({ data, context }) => runSignChatAttachmentUrl(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runSignChatAttachmentUrl = createServerOnlyFn(async (data: ReturnType<typeof parseSignChatAttachmentUrl>, context: ScreenContext) => {
    // Confere o acesso ao imóvel na hora (RLS do usuário) antes de assinar.
    const propertyId = data.path.split("/")[0] ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(propertyId)) throw new Error("Caminho de anexo inválido.");
    const { data: prop } = await context.supabase
      .from("properties")
      .select("id")
      .eq("id", propertyId)
      .maybeSingle();
    if (!prop) throw new Error("Sem acesso a este anexo.");
    // Sem link assinado: o arquivo é lido agora, com a RLS do usuário, e
    // entregue direto. Nenhum link reutilizável sobrevive à remoção do acesso.
    const { data: blob, error } = await context.supabase.storage
      .from("chat-attachments")
      .download(data.path);
    if (error || !blob) throw new Error("Não consegui carregar o anexo.");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) {
      bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    }
    return { base64: btoa(bin), mime: blob.type || "application/octet-stream" };
  });


/** Leva o arquivo já guardado ao chat do Airbnb. Recusa certa desfaz a pausa da IA; resultado incerto a mantém. */
const deliverAttachmentToAirbnb = createServerOnlyFn(
  async (
    threadId: string,
    data: { path: string; mime: string; name?: string | null; caption?: string | null },
    undoPause: () => Promise<unknown>,
  ): Promise<{ externalId: string | null; captionFailed: boolean }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { purgePendingChatForThread, sendChannexAttachment, sendChannexThreadMessage, toAirbnbPlainText } = await import("@/lib/channex-messages.server");
    let base64: string;
    try {
      await purgePendingChatForThread(supabaseAdmin, threadId);
      const { data: blob, error } = await supabaseAdmin.storage.from("chat-attachments").download(data.path);
      if (error || !blob) throw new Error("Não encontramos o arquivo. Envie de novo.");
      base64 = Buffer.from(await blob.arrayBuffer()).toString("base64");
    } catch (e) {
      await undoPause(); // nada saiu ainda
      throw e;
    }
    const { ProviderError } = await import("@/lib/provider-http.server");
    let id: string | null;
    try {
      id = await sendChannexAttachment(threadId, { base64, mime: data.mime, name: data.name?.trim() || (data.path.split("/").pop() ?? "arquivo") });
    } catch (e) {
      if (e instanceof ProviderError && !e.nothingHappened) {
        throw new Error("O Airbnb demorou a responder. Confira a conversa no Airbnb antes de enviar o arquivo de novo.");
      }
      await undoPause();
      if (e instanceof ProviderError && e.kind === "not_found") {
        throw new Error("O Airbnb só aceita arquivos em conversas com reserva. Nada foi enviado.");
      }
      throw new Error("O Airbnb não aceitou este arquivo. Nada foi enviado.");
    }
    const caption = toAirbnbPlainText(data.caption ?? "");
    let captionFailed = false;
    if (caption) {
      try {
        await sendChannexThreadMessage(threadId, caption);
      } catch (e) {
        // O arquivo já chegou: a legenda é o que faltou, e repetir tudo duplicaria o arquivo.
        captionFailed = true;
        console.error("[chat-attachments] legenda não entregue ao Airbnb", e instanceof Error ? e.name : "erro");
      }
    }
    return { externalId: id, captionFailed };
  },
);

/**
 * Persists a chat message row that points at an already-uploaded storage object.
 * The client uploads directly to storage under
 *   <property_id>/<conversation_id>/<uuid>.<ext>
 * (RLS lets any member of the property write there), then calls this fn.
 */
export const parseAttachStaffMessage = (input: {
      conversationId: string;
      path: string;
      attachmentType: "image" | "audio" | "video" | "document";
      mime: string;
      sizeBytes: number;
      durationMs?: number | null;
      name?: string | null;
      caption?: string | null;
      internalNote?: boolean;
    }) =>
      z
        .object({
          conversationId: z.string().uuid(),
          path: z.string().min(3).max(500),
          attachmentType: AttachmentType,
          mime: z.string().min(1).max(120),
          sizeBytes: z.number().int().nonnegative().max(MAX_BYTES),
          durationMs: z
            .number()
            .int()
            .nonnegative()
            .max(5 * 60_000)
            .optional()
            .nullable(),
          name: z.string().max(200).optional().nullable(),
          caption: z.string().max(2000).optional().nullable(),
          internalNote: z.boolean().optional(),
        })
        .parse(input);
export const attachStaffMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(parseAttachStaffMessage)
  .handler(async ({ data, context }) => runAttachStaffMessage(data, context));

/** Corpo da função acima, fora do server function para a API do ConciergeIA (17/12/2026) chamar a MESMA rotina da tela. */
export const runAttachStaffMessage = createServerOnlyFn(async (data: ReturnType<typeof parseAttachStaffMessage>, context: ScreenContext) => {
    if (data.attachmentType === "audio" && (data.durationMs ?? 0) > MAX_AUDIO_MS) {
      throw new Error("Áudio acima do limite de 60 segundos.");
    }

    // Load conversation and verify caller has access to the property.
    const { data: conv, error: cErr } = await context.supabase
      .from("property_chat_conversations")
      .select(
        "id, property_id, guest_session_id, assigned_to, status, ai_paused, paused_until, last_message_at, properties:property_id(owner_id)",
      )
      .eq("id", data.conversationId)
      .maybeSingle();
    if (cErr || !conv) throw new Error("Conversa não encontrada.");

    // C0 (07/12/2026): anexar é falar com o hóspede (ou nota da equipe): exige `chat_respond` e o plano no servidor,
    // igual ao envio de texto. Antes só a RLS (acesso ao imóvel, sem `chat_respond`) decidia.
    const joined = (conv as { properties?: unknown }).properties;
    const ownerRow = (Array.isArray(joined) ? joined[0] : joined) as {
      owner_id?: string | null;
    } | null;
    const { requireChatRespondForConversation } = await import("@/lib/handoff.functions");
    await requireChatRespondForConversation(
      context.supabase,
      context.userId,
      data.conversationId,
      ownerRow?.owner_id ?? null,
    );

    // Path prefix must match the conversation's property + conversation.
    const expected = `${conv.property_id}/${data.conversationId}/`;
    if (!data.path.startsWith(expected)) {
      throw new Error("Caminho de anexo inválido.");
    }

    // Fase 59 (22/12/2026): em conversa do Airbnb o anexo precisa SAIR para o hóspede, e não só aparecer no painel.
    const session = String((conv as { guest_session_id?: string | null }).guest_session_id ?? "");
    const airbnbThread = !data.internalNote && session.startsWith("airbnb:") ? session.slice("airbnb:".length) : null;
    if (airbnbThread && conv.assigned_to && conv.assigned_to !== context.userId) {
      throw new Error("Esta conversa está sendo atendida por outro membro. Solicite acesso ou peça uma transferência.");
    }

    // C0 (07/12/2026): a IA é pausada ANTES de o anexo virar mensagem, conferindo a gravação; sem pausa, nada sai.
    // Antes a pausa vinha depois e o erro era ignorado. Falha ao gravar a mensagem desfaz a pausa.
    const { applyHumanPause, revertHumanPause } = await import("@/lib/chat/human-pause.server");
    const pause: HumanPausePatch | null = data.internalNote
      ? null
      : { last_message_at: new Date().toISOString(), ...pausePatch() };
    if (pause) await applyHumanPause(context.supabase, data.conversationId, pause);

    const delivered = airbnbThread
      ? await deliverAttachmentToAirbnb(airbnbThread, data, async () => {
          if (pause) await revertHumanPause(context.supabase, data.conversationId, conv as Record<string, unknown>, pause);
        })
      : null;

    // Insert message.
    const { data: inserted, error: iErr } = await context.supabase
      .from("property_chat_messages")
      .insert({
        conversation_id: data.conversationId,
        role: "assistant",
        content: delivered?.captionFailed ? "" : (data.caption ?? ""),
        sender_type: "human",
        ...(airbnbThread
          ? { sender_user_id: context.userId, channel: "airbnb" as never, external_id: delivered?.externalId ?? null, delivery_status: "sent" }
          : {}),
        is_internal_note: !!data.internalNote,
        attachment_path: data.path,
        attachment_type: data.attachmentType,
        attachment_mime: data.mime,
        attachment_size_bytes: data.sizeBytes,
        attachment_duration_ms: data.durationMs ?? null,
        attachment_name: data.name ?? null,
      })
      .select("id")
      .single();
    if (iErr || !inserted) {
      if (airbnbThread) throw new Error("O arquivo foi enviado ao hóspede, mas não apareceu aqui. Não envie de novo: confira no Airbnb.");
      if (pause)
        await revertHumanPause(
          context.supabase,
          data.conversationId,
          conv as Record<string, unknown>,
          pause,
        );
      throw new Error("Não consegui salvar o anexo.");
    }

    /* ÁUDIO DO ATENDENTE TAMBÉM É CONTEXTO (pedido explícito, 11/09/2026).
       Sem isto, o que o atendente combinou por áudio some para a IA: quando
       ela voltar a atender essa conversa, vai ler uma mensagem em branco no
       lugar da negociação inteira. Transcrever aqui custa uma vez; ler errado
       custa toda vez. Falha na transcrição não impede o envio. */
    if (data.attachmentType === "audio" || data.attachmentType === "video") {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { transcribeChatAttachment } = await import("@/lib/chat-audio.server");
      await transcribeChatAttachment(supabaseAdmin as never, {
        messageId: inserted.id as string,
        path: data.path,
        mime: data.mime,
      });
    }

    return { id: inserted.id, ...(delivered?.captionFailed ? { warning: "O arquivo foi enviado, mas o texto não. Envie o texto em outra mensagem." } : {}) };
  });

