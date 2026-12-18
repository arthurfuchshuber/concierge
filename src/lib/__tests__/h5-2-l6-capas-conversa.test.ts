import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const reader = readFileSync("src/lib/handoff.functions.ts", "utf8");
const view = readFileSync("src/components/handoff/ConversationView.tsx", "utf8");
const doc = readFileSync("docs/api/API-LEITURA-V1.md", "utf8");
const fn = reader.slice(reader.indexOf("export const runGetHandoffConversation = "), reader.indexOf("export const runGetHandoffConversation = ") + 1500);

describe("H5.2 Onda 1J: L6 getHandoffConversation sem URL de foto", () => {
  it("O-LEI-1 o join não seleciona hero_image_url nem gallery_images", () => {
    expect(fn).not.toMatch(/hero_image_url|gallery_images/);
  });
  it("O-LEI-2/3 o join continua com os campos da autoridade e da tela", () => {
    expect(fn).toContain("properties:property_id(id, name, owner_id, owner_contact_id, slug, city)");
    expect(fn).toContain("requireMemberPermission(supabase, context.userId, ownerId, \"chat_view\")");
    expect(fn).toContain('assertFeature(supabase, context.userId, "humanHandoff"');
  });
  it("O-LEI-4 a tela não lê mais hero_image_url nem gallery_images", () => {
    expect(view).not.toMatch(/hero_image_url|gallery_images/);
  });
  it("O-UI-1 um só usePropertyCoverSets, com o id da conversa carregada", () => {
    expect([...view.matchAll(/usePropertyCoverSets\(/g)].length).toBe(1);
    expect(view).toMatch(/typeof conv\?\.property_id === "string" && conv\.property_id\.length > 0 \? conv\.property_id : null/);
    expect(view).toMatch(/usePropertyCoverSets\(useMemo\(\(\) => \(coverPropertyId \? \[coverPropertyId\] : \[\]\), \[coverPropertyId\]\)\)/);
  });
  it("O-UI-9b a tela descarta URL vazia e lê só o conjunto do próprio imóvel", () => {
    expect(view).toContain("coverSets.get(coverPropertyId) ?? []");
    expect(view).toContain(".filter((u) => u.trim().length > 0)");
  });
  it("O-UI-6 onCover deriva das fotos resolvidas e volta a sem capa quando todas falham", () => {
    expect(view).toContain("const onCover = coverUrls.length > 0 && failedCoverKey !== Array.from(new Set(coverUrls)).join(\"|\");");
    expect(view).toContain("onExhausted={setFailedCoverKey}");
  });
  it("O-DOC a documentação diz que a tela não traz mais a foto", () => {
    expect(doc).toContain("`hero_image_url` e `gallery_images` removidos em 18/12/2026");
  });
});
