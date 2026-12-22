/**
 * Um aviso do ClickSign (Fase 59): guarda o conteúdo inteiro no cofre bruto, atualiza o contrato e registra a mudança
 * na ficha de quem está vinculado. Repetir o mesmo aviso não cria nada de novo.
 */
export async function applyClicksignEvent(ownerId: string, payload: Record<string, unknown>): Promise<void> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { saveIntegrationRawRecords } = await import("@/lib/integration-raw.server");
  const doc = (payload["document"] ?? {}) as Record<string, unknown>;
  const key = typeof doc["key"] === "string" ? (doc["key"] as string) : null;

  const event = (payload["event"] ?? {}) as Record<string, unknown>;
  await saveIntegrationRawRecords(ownerId, "clicksign", [
    { entityType: "event", remoteId: `${key ?? "sem-documento"}:${String(event["name"] ?? "")}:${String(event["occurred_at"] ?? "")}`, payload },
    ...(key ? [{ entityType: "document", remoteId: key, payload: doc }] : []),
  ]);

  if (key) {
    const downloads = (doc["downloads"] as Record<string, unknown> | undefined) ?? {};
    const signersRaw = doc["signers"] ?? [];
    const signers = Array.isArray(signersRaw) ? signersRaw : [];

    const { mergeSigners } = await import("@/lib/clicksign.server");
    const { data: existing } = await supabaseAdmin
      .from("clicksign_documents")
      .select("id, status, signers, stakeholder_type, stakeholder_id")
      .eq("account_owner_id", ownerId)
      .eq("document_key", key)
      .maybeSingle();

    const values = {
      account_owner_id: ownerId,
      document_key: key,
      name: (doc["filename"] as string) ?? (doc["path"] as string) ?? "Documento ClickSign",
      status: (doc["status"] as string) ?? "unknown",
      signers: mergeSigners(existing?.signers, signers as Array<Record<string, unknown>>) as never,
      url_original: (downloads["original_file_url"] as string) ?? null,
      url_signed: (downloads["signed_file_url"] as string) ?? null,
      finished_at: (doc["finished_at"] as string) ?? null,
      ...(typeof doc["deadline_at"] === "string" ? { deadline_at: doc["deadline_at"] } : {}),
      raw: doc as never,
      synced_at: new Date().toISOString(),
    };

    if (existing) {
      await supabaseAdmin.from("clicksign_documents").update(values).eq("id", existing.id);
    } else {
      await supabaseAdmin.from("clicksign_documents").insert(values);
    }

    // Registra o evento na linha do tempo do cadastro vinculado.
    const stType = existing?.stakeholder_type as string | null;
    const stId = existing?.stakeholder_id as string | null;
    const prevStatus = (existing?.status as string | null) ?? null;
    if (stId && stType && stType !== "guest" && prevStatus !== values.status) {
      await supabaseAdmin.from("stakeholder_events").insert({
        account_owner_id: ownerId,
        stakeholder_type: stType,
        stakeholder_id: stId,
        kind: "clicksign",
        message: `Contrato "${values.name}" atualizado pelo ClickSign: ${prevStatus ?? "—"} → ${values.status}.`,
        metadata: {
          source: "clicksign_webhook",
          document_key: key,
          document_name: values.name,
          status: values.status,
          previous_status: prevStatus,
          signed_url: values.url_signed,
          finished_at: values.finished_at,
          at: new Date().toISOString(),
        } as never,
      });
    }
  }
}
