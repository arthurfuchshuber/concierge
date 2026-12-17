/**
 * ARQUIVOS DA API v1 (17/12/2026): `POST /files` só guarda o arquivo na pasta de um imóvel (ou conversa) da chave,
 * com a permissão do destino, e o conteúdo tem de bater com o tipo declarado. O anexo em si é registrado depois,
 * pela rotina da tela.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const audit = vi.hoisted(() => ({ write: vi.fn(async () => true) }));
vi.mock("@/lib/audit-log.server", () => ({ writeAuditLog: audit.write }));

import type { ApiCaller, ApiDb } from "../auth.server";
import { uploadApiFile } from "../files.server";
import { ApiInputError, ApiNotFoundError, ApiScopeError } from "../handler.server";

const OWNER = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const P1 = "11111111-1111-4111-8111-111111111111";
const PX = "33333333-3333-4333-8333-333333333333";
const CONV = "cccccccc-cccc-4ccc-8ccc-ccccccccccc1";
const CONV_X = "cccccccc-cccc-4ccc-8ccc-ccccccccccc2";
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1]).toString("base64");
const PDF = Buffer.from("%PDF-1.7 conteudo de teste").toString("base64");

const convs: Record<string, { id: string; property_id: string }> = { [CONV]: { id: CONV, property_id: P1 }, [CONV_X]: { id: CONV_X, property_id: PX } };
const db: ApiDb = {
  from: () => {
    let id = "";
    const q = { select: () => q, eq: (_c: string, v: string) => ((id = v), q), maybeSingle: async () => ({ data: convs[id] ?? null, error: null }) };
    return q;
  },
};
const stored: Array<{ bucket: string; path: string; mime: string; size: number }> = [];
const storage = async () => ({ upload: async (bucket: string, path: string, data: Uint8Array, mime: string) => void stored.push({ bucket, path, mime, size: data.length }) });
const caller = (scopes: string[]): ApiCaller => ({ keyId: "k1", ownerId: OWNER, scopes: scopes as ApiCaller["scopes"], propertyIds: null });
const send = (body: Record<string, unknown>, scopes = ["records:write", "chat:write"]) => uploadApiFile({ db, caller: caller(scopes), propertyIds: [P1], body }, storage);

beforeEach(() => {
  stored.length = 0;
  audit.write.mockClear();
});

describe("POST /files", () => {
  it("guarda o arquivo de registro na pasta do imóvel e devolve o caminho que a ação recebe", async () => {
    const res = await send({ purpose: "record", property_id: P1, mime: "image/jpeg", content_base64: JPEG });
    expect(res.path).toMatch(new RegExp(`^${P1}/api/[0-9a-f-]{36}\\.jpg$`));
    expect(res).toMatchObject({ mime: "image/jpeg", size_bytes: 16, kind: "photo" });
    expect(stored).toEqual([{ bucket: "reservation-records", path: res.path, mime: "image/jpeg", size: 16 }]);
    // A trilha guarda o destino e o tamanho, nunca o conteúdo.
    expect(JSON.stringify(audit.write.mock.calls)).not.toContain(JPEG);
  });

  it("anexo de atendimento vai para a pasta da conversa, no formato que a rotina da tela exige", async () => {
    const res = await send({ purpose: "chat", conversation_id: CONV, mime: "application/pdf", content_base64: PDF });
    expect(res.path.startsWith(`${P1}/${CONV}/staff-`)).toBe(true);
    expect(stored[0]?.bucket).toBe("chat-attachments");
  });

  it("imóvel ou conversa fora da chave não recebe arquivo", async () => {
    await expect(send({ purpose: "record", property_id: PX, mime: "image/jpeg", content_base64: JPEG })).rejects.toBeInstanceOf(ApiNotFoundError);
    await expect(send({ purpose: "chat", conversation_id: CONV_X, mime: "image/jpeg", content_base64: JPEG })).rejects.toBeInstanceOf(ApiNotFoundError);
    expect(stored).toHaveLength(0);
  });

  it("exige a permissão do destino", async () => {
    await expect(send({ purpose: "record", property_id: P1, mime: "image/jpeg", content_base64: JPEG }, ["chat:write"])).rejects.toBeInstanceOf(ApiScopeError);
    await expect(send({ purpose: "chat", conversation_id: CONV, mime: "image/jpeg", content_base64: JPEG }, ["records:write"])).rejects.toBeInstanceOf(ApiScopeError);
    expect(stored).toHaveLength(0);
  });

  it("recusa tipo fora da lista, conteúdo que não bate com o tipo e destino desconhecido", async () => {
    await expect(send({ purpose: "record", property_id: P1, mime: "text/html", content_base64: JPEG })).rejects.toBeInstanceOf(ApiInputError);
    await expect(send({ purpose: "record", property_id: P1, mime: "image/png", content_base64: JPEG })).rejects.toBeInstanceOf(ApiInputError);
    await expect(send({ purpose: "record", property_id: P1, mime: "image/jpeg", content_base64: "não é base64!" })).rejects.toBeInstanceOf(ApiInputError);
    await expect(send({ purpose: "outro", property_id: P1, mime: "image/jpeg", content_base64: JPEG })).rejects.toBeInstanceOf(ApiInputError);
    expect(stored).toHaveLength(0);
  });
});
