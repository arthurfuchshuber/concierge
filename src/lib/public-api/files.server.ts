/**
 * ARQUIVOS DA API v1 (17/12/2026). As telas sobem a foto, o vídeo ou o áudio direto para o armazenamento e depois
 * chamam a rotina que registra o anexo (`appendSituationMedia`, `attachTaskRecord`, `attachCleaningRecord`,
 * `attachStaffMessage`). A API faz os mesmos dois passos: `POST /files` guarda o arquivo na pasta do imóvel (ou
 * da conversa) e devolve o caminho; a ação recebe esse caminho, e a própria rotina da tela confere a pasta.
 * Aqui só se guarda o arquivo: nenhuma tabela é gravada.
 */
import type { ApiCaller, ApiDb } from "./auth.server";
import { ApiInputError, ApiNotFoundError, requireScope } from "./handler.server";
import { audit } from "./write.server";

export const MAX_FILE_BYTES = 15 * 1024 * 1024;
export const MAX_FILE_BODY_BYTES = 21 * 1024 * 1024;

type Kind = "photo" | "video" | "audio" | "file";
type MimeRule = { ext: string; kind: Kind; sniff: (b: Uint8Array) => boolean };
const ascii = (b: Uint8Array, at: number, text: string) => [...text].every((c, i) => b[at + i] === c.charCodeAt(0));
const bytes = (b: Uint8Array, ...sig: number[]) => sig.every((v, i) => b[i] === v);
const isoMedia = (b: Uint8Array) => ascii(b, 4, "ftyp");

/** Lista fechada: o que as telas aceitam. O conteúdo tem de bater com o tipo declarado. */
export const FILE_TYPES: Readonly<Record<string, MimeRule>> = {
  "image/jpeg": { ext: "jpg", kind: "photo", sniff: (b) => bytes(b, 0xff, 0xd8, 0xff) },
  "image/png": { ext: "png", kind: "photo", sniff: (b) => bytes(b, 0x89, 0x50, 0x4e, 0x47) },
  "image/webp": { ext: "webp", kind: "photo", sniff: (b) => ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP") },
  "video/mp4": { ext: "mp4", kind: "video", sniff: isoMedia },
  "video/quicktime": { ext: "mov", kind: "video", sniff: isoMedia },
  "video/webm": { ext: "webm", kind: "video", sniff: (b) => bytes(b, 0x1a, 0x45, 0xdf, 0xa3) },
  "audio/webm": { ext: "webm", kind: "audio", sniff: (b) => bytes(b, 0x1a, 0x45, 0xdf, 0xa3) },
  "audio/mp4": { ext: "m4a", kind: "audio", sniff: isoMedia },
  "audio/mpeg": { ext: "mp3", kind: "audio", sniff: (b) => ascii(b, 0, "ID3") || (b[0] === 0xff && ((b[1] ?? 0) & 0xe0) === 0xe0) },
  "audio/ogg": { ext: "ogg", kind: "audio", sniff: (b) => ascii(b, 0, "OggS") },
  "application/pdf": { ext: "pdf", kind: "file", sniff: (b) => ascii(b, 0, "%PDF") },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function decodeFile(mime: unknown, base64: unknown): { rule: MimeRule; mime: string; data: Uint8Array } {
  if (typeof mime !== "string" || !FILE_TYPES[mime]) throw new ApiInputError(`O campo "mime" aceita: ${Object.keys(FILE_TYPES).join(", ")}.`);
  if (typeof base64 !== "string" || base64.length < 16 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new ApiInputError('Informe o arquivo em base64 no campo "content_base64".');
  }
  if (base64.length > Math.ceil((MAX_FILE_BYTES * 4) / 3) + 4) throw new ApiInputError("O arquivo passa de 15 MB.");
  const data = Uint8Array.from(Buffer.from(base64, "base64"));
  const rule = FILE_TYPES[mime] as MimeRule;
  if (data.length === 0 || data.length > MAX_FILE_BYTES) throw new ApiInputError("O arquivo passa de 15 MB.");
  if (!rule.sniff(data)) throw new ApiInputError('O conteúdo do arquivo não corresponde ao tipo informado em "mime".');
  return { rule, mime, data };
}

type Storage = { upload: (bucket: string, path: string, data: Uint8Array, mime: string) => Promise<void> };
async function cloudStorage(): Promise<Storage> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return {
    upload: async (bucket, path, data, mime) => {
      const { error } = await supabaseAdmin.storage.from(bucket).upload(path, data, { contentType: mime, upsert: false });
      if (error) throw new Error("public-api: file upload failed");
    },
  };
}

export async function uploadApiFile(
  input: { db: ApiDb; caller: ApiCaller; propertyIds: string[]; body: Record<string, unknown> },
  getStorage: () => Promise<Storage> = cloudStorage,
) {
  const { db, caller, body } = input;
  const purpose = body["purpose"];
  if (purpose !== "record" && purpose !== "chat") throw new ApiInputError('O campo "purpose" aceita: record, chat.');
  requireScope(caller, purpose === "chat" ? "chat:write" : "records:write");
  const visible = new Set(input.propertyIds);
  const { rule, mime, data } = decodeFile(body["mime"], body["content_base64"]);
  const id = crypto.randomUUID();

  let bucket: string;
  let path: string;
  let propertyId: string;
  if (purpose === "chat") {
    const conversationId = body["conversation_id"];
    if (typeof conversationId !== "string" || !UUID.test(conversationId)) throw new ApiInputError('Informe "conversation_id".');
    const { data: conv, error } = await db.from("property_chat_conversations").select("id, property_id").eq("id", conversationId).maybeSingle();
    if (error) throw new Error("public-api read failed");
    propertyId = String((conv as { property_id?: string } | null)?.property_id ?? "");
    if (!conv || !visible.has(propertyId)) throw new ApiNotFoundError("Conversa não encontrada.");
    bucket = "chat-attachments";
    path = `${propertyId}/${conversationId}/staff-${id}.${rule.ext}`;
  } else {
    propertyId = typeof body["property_id"] === "string" ? (body["property_id"] as string) : "";
    if (!UUID.test(propertyId)) throw new ApiInputError('Informe "property_id".');
    if (!visible.has(propertyId)) throw new ApiNotFoundError("Imóvel não encontrado.");
    bucket = "reservation-records";
    path = `${propertyId}/api/${id}.${rule.ext}`;
  }

  await (await getStorage()).upload(bucket, path, data, mime);
  await audit(caller, "api.file.upload", propertyId, { metadata: { purpose, mime, size_bytes: data.length } }, "storage");
  return {
    path,
    mime,
    size_bytes: data.length,
    kind: rule.kind,
    use_in:
      purpose === "chat"
        ? ["attachStaffMessage"]
        : ["appendSituationMedia", "attachTaskRecord", "attachCleaningRecord", "createRecordSituation"],
  };
}
