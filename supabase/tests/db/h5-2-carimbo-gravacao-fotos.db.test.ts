import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MIGRATIONS_DIR, psql, splitSql, startDb, stopDb } from "./harness";

/**
 * A trava das fotos (writeIfPhotosUnchanged) confia num fato do banco: TODA alteração da linha do imóvel troca o
 * `updated_at`, venha da tela, da sincronização do anúncio ou da API. Aqui o gatilho das migrations roda num Postgres real.
 */
const ID = "a0000000-0000-4000-8000-00000000f070";
const COLS: Record<string, string> = {
  hero_image_url: "'https://a.example/nova.jpg'",
  gallery_images: "ARRAY['https://a.example/nova.jpg']",
  theme_images: `'{"faq":"https://a.example/nova.jpg"}'::jsonb`,
  checkin_media: `'[{"url":"https://a.example/nova.jpg"}]'::jsonb`,
  gate_media: `'[{"url":"https://a.example/nova.jpg"}]'::jsonb`,
  lock_media: `'[{"url":"https://a.example/nova.jpg"}]'::jsonb`,
  brand_logo_url: "'https://a.example/nova.png'",
};
const touchStatements = () =>
  readdirSync(MIGRATIONS_DIR)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .flatMap((f) => splitSql(readFileSync(join(MIGRATIONS_DIR, f), "utf8")))
    .filter((s) => /\btrigger\b[^;]*\bproperties_touch\b/i.test(s));
const stamp = () => psql(`SELECT updated_at::text FROM public.properties WHERE id='${ID}'`).trim();

beforeAll(() => {
  startDb("");
  psql(`ALTER TABLE public.properties
          ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now(),
          ADD COLUMN IF NOT EXISTS hero_image_url text, ADD COLUMN IF NOT EXISTS brand_logo_url text,
          ADD COLUMN IF NOT EXISTS gallery_images text[] NOT NULL DEFAULT '{}',
          ADD COLUMN IF NOT EXISTS theme_images jsonb NOT NULL DEFAULT '{}', ADD COLUMN IF NOT EXISTS checkin_media jsonb NOT NULL DEFAULT '[]',
          ADD COLUMN IF NOT EXISTS gate_media jsonb NOT NULL DEFAULT '[]', ADD COLUMN IF NOT EXISTS lock_media jsonb NOT NULL DEFAULT '[]';
        INSERT INTO auth.users (id) VALUES ('${ID}');
        INSERT INTO public.properties (id, owner_id) VALUES ('${ID}', '${ID}');`);
  for (const s of touchStatements()) psql(`${s};`);
});
afterAll(stopDb);

describe("toda alteração de foto troca o carimbo do imóvel", () => {
  it.each(Object.entries(COLS))("%s", (col, value) => {
    const before = stamp();
    psql(`UPDATE public.properties SET ${col} = ${value} WHERE id='${ID}'`);
    expect(stamp()).not.toBe(before);
  });
  it("quem tenta gravar o carimbo antigo junto não consegue escondê-lo", () => {
    const before = stamp();
    psql(`UPDATE public.properties SET gallery_images = '{}', updated_at = '${before}' WHERE id='${ID}'`);
    expect(stamp()).not.toBe(before);
  });
  it("carimbo antigo não acerta a linha; o atual, com microssegundos, acerta", () => {
    const old = stamp();
    psql(`UPDATE public.properties SET gallery_images = ARRAY['x'] WHERE id='${ID}'`);
    const write = (s: string) =>
      psql(`WITH u AS (UPDATE public.properties SET hero_image_url='y' WHERE id='${ID}' AND updated_at='${s}' RETURNING 1) SELECT count(*) FROM u`).trim();
    expect(write(old)).toBe("0");
    expect(write(stamp())).toBe("1");
  });
});
