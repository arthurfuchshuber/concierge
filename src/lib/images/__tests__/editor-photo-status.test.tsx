// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { useRef, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PhotoStatusStrip } from "@/components/editor/PhotoStatusStrip";
import {
  IMAGE_FIELDS,
  createPhotoReloader,
  hasUnsavedNonImageEdits,
  imageFieldsFromRecord,
  isPhotoConflict,
  mergeImageFields,
  photoCounts,
  photoSlots,
  rebaseSavedProperty,
} from "@/lib/images/editor-photo-status";

afterEach(cleanup);

const EXT = "https://a.example/ext.jpg";
const prop = (over: Record<string, unknown> = {}) => ({
  hero_image_url: "h5img:H",
  gallery_images: ["h5img:G0", EXT, "h5img:G2", EXT],
  theme_images: { checkin: "", residencia: "", faq: "https://s/x?token=T#h5=Z", explore: "" },
  ...over,
});

describe("contagem e espaços", () => {
  it("conta hero+galeria+temas por ocorrência; externas e duplicadas contam; vazio não conta", () => {
    const p = prop();
    expect(photoSlots(p).map((s) => s.key)).toEqual(["hero", "gallery-0", "gallery-1", "gallery-2", "gallery-3", "theme-faq"]);
    expect(photoCounts(p)).toEqual({ total: 6, unavailable: 3 });
  });
  it("sem fotos indisponíveis: zero", () => {
    expect(photoCounts(prop({ hero_image_url: EXT, gallery_images: [EXT, EXT], theme_images: {} }))).toEqual({ total: 3, unavailable: 0 });
  });
});

describe("faixa de fotos (tela)", () => {
  const base = { isDirty: () => false, conflict: false, reloading: false, reloadFailed: false, onReload: () => {} };
  it("mostra a contagem em role=status e um texto por foto, sem depender de cor", () => {
    render(<PhotoStatusStrip property={prop()} {...base} />);
    expect(screen.getByRole("status").textContent).toContain("3 de 6 fotos estão temporariamente indisponíveis");
    const items = screen.getAllByRole("listitem");
    // a capa indisponível aparece (Foto 1); galeria e temas sempre; numeração do conjunto completo
    expect(items.map((i) => i.getAttribute("aria-label"))).toEqual([
      "Foto 1 de 6, temporariamente indisponível",
      "Foto 2 de 6, temporariamente indisponível",
      "Foto 3 de 6",
      "Foto 4 de 6, temporariamente indisponível",
      "Foto 5 de 6",
      "Foto 6 de 6",
    ]);
    expect(within(items[0]).getByText("Capa indisponível")).toBeTruthy();
    expect(within(items[1]).getByText("Indisponível")).toBeTruthy();
  });
  it("capa disponível não é repetida na faixa (só galeria e temas), com numeração completa", () => {
    render(<PhotoStatusStrip property={prop({ hero_image_url: EXT })} {...base} />);
    const items = screen.getAllByRole("listitem");
    expect(items).toHaveLength(5);
    expect(items[0].getAttribute("aria-label")).toBe("Foto 2 de 6, temporariamente indisponível");
    expect(screen.getByRole("status").textContent).toContain("2 de 6 fotos");
  });
  it("sem indisponíveis: nenhum aviso, nenhum botão de recarregar", () => {
    render(<PhotoStatusStrip property={prop({ hero_image_url: EXT, gallery_images: [EXT], theme_images: {} })} {...base} />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByText("Recarregar fotos")).toBeNull();
  });
  it("singular", () => {
    render(<PhotoStatusStrip property={prop({ hero_image_url: EXT, gallery_images: ["h5img:G"], theme_images: {} })} {...base} />);
    expect(screen.getByRole("status").textContent).toContain("1 de 2 fotos está temporariamente indisponível");
  });
  it("conflito: mensagem fixa e botão, mesmo sem fotos indisponíveis", () => {
    render(<PhotoStatusStrip property={prop({ hero_image_url: EXT, gallery_images: [EXT], theme_images: {} })} {...base} conflict />);
    expect(screen.getByRole("alert").textContent).toContain("Nada foi apagado");
    expect(screen.getByText("Recarregar fotos")).toBeTruthy();
  });
  it("sem alteração: recarregar chama direto; com alteração pede confirmação e cancelar não recarrega", async () => {
    const onReload = vi.fn();
    const { rerender } = render(<PhotoStatusStrip property={prop()} {...base} onReload={onReload} />);
    fireEvent.click(screen.getByText("Recarregar fotos"));
    expect(onReload).toHaveBeenCalledTimes(1);
    rerender(<PhotoStatusStrip property={prop()} {...base} isDirty={() => true} onReload={onReload} />);
    fireEvent.click(screen.getByText("Recarregar fotos"));
    expect(onReload).toHaveBeenCalledTimes(1);
    fireEvent.click(await screen.findByText("Cancelar"));
    expect(onReload).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText("Recarregar fotos"));
    const buttons = await screen.findAllByText("Recarregar fotos");
    fireEvent.click(buttons[buttons.length - 1]);
    expect(onReload).toHaveBeenCalledTimes(2);
  });
  it("falha de recarga: aviso e o botão continua", () => {
    render(<PhotoStatusStrip property={prop()} {...base} reloadFailed />);
    expect(screen.getByText(/Não conseguimos recarregar as fotos/)).toBeTruthy();
    expect(screen.getByText("Recarregar fotos")).toBeTruthy();
  });
});

describe("recarga só das fotos", () => {
  const record = (over: Record<string, unknown> = {}) => ({
    name: "Novo nome do servidor",
    hero_image_url: "https://s/new.jpg?token=T#h5=A",
    gallery_images: ["https://s/g.jpg?token=T#h5=B"],
    theme_images: { faq: "https://s/f.jpg?token=T#h5=C" },
    checkin_media: [{ url: "https://s/c.jpg?token=T", kind: "image" }],
    gate_media: [],
    lock_media: [],
    brand_logo_url: "",
    ...over,
  });
  it("troca só os campos de foto; o resto mantém a MESMA referência", () => {
    const cur = { name: "Digitado", instructions: { a: 1 }, ...prop(), checkin_media: [], gate_media: [], lock_media: [], brand_logo_url: "" };
    const next = mergeImageFields(cur, record());
    expect(next.name).toBe("Digitado");
    expect(next.instructions).toBe(cur.instructions);
    expect(next.hero_image_url).toContain("new.jpg");
    for (const k of IMAGE_FIELDS) expect(Object.keys(next)).toContain(k);
    expect(Object.keys(next).sort()).toEqual(Object.keys({ ...cur, ...imageFieldsFromRecord(record()) }).sort());
  });
  it("edição não salva fora das fotos conta; troca de fotos sozinha não conta", () => {
    const saved = { p: JSON.stringify({ name: "A", ...imageFieldsFromRecord({}) }), m: "[]" };
    const cur = { p: JSON.stringify({ name: "A", ...imageFieldsFromRecord(record()) }), m: "[]" };
    expect(hasUnsavedNonImageEdits(saved, cur)).toBe(false);
    expect(hasUnsavedNonImageEdits(saved, { ...cur, p: JSON.stringify({ name: "B", ...imageFieldsFromRecord({}) }) })).toBe(true);
    expect(hasUnsavedNonImageEdits(saved, { ...cur, m: '["x"]' })).toBe(true);
    expect(hasUnsavedNonImageEdits(null, cur)).toBe(false);
  });
  it("rebase: o último gravado passa a ter as fotos novas e preserva o resto", () => {
    const out = JSON.parse(rebaseSavedProperty(JSON.stringify({ name: "A", hero_image_url: "x" }), imageFieldsFromRecord(record())));
    expect(out.name).toBe("A");
    expect(out.hero_image_url).toContain("new.jpg");
  });

  it("reloader: falha não aplica; outro imóvel não aplica; resposta antiga é descartada", async () => {
    const apply = vi.fn();
    let cur = "p1";
    const resolvers: Array<(v: { property?: Record<string, unknown> | null }) => void> = [];
    const r = createPhotoReloader({
      fetchFresh: () => new Promise((res) => resolvers.push(res)),
      currentId: () => cur,
      apply,
    });
    const first = r("p1");
    const second = r("p1");
    resolvers[1]({ property: record({ hero_image_url: "NEWER" }) });
    resolvers[0]({ property: record({ hero_image_url: "OLDER" }) });
    expect((await second).status).toBe("applied");
    expect((await first).status).toBe("stale");
    expect(apply).toHaveBeenCalledTimes(1);
    expect(apply.mock.calls[0][0].hero_image_url).toBe("NEWER");

    apply.mockClear();
    const other = r("p1");
    cur = "p2";
    resolvers[2]({ property: record() });
    expect((await other).status).toBe("other_property");
    cur = "p1";
    const failing = createPhotoReloader({ fetchFresh: async () => { throw new Error("x"); }, currentId: () => "p1", apply });
    expect((await failing("p1")).status).toBe("failed");
    const empty = createPhotoReloader({ fetchFresh: async () => ({ property: null }), currentId: () => "p1", apply });
    expect((await empty("p1")).status).toBe("failed");
    expect(apply).not.toHaveBeenCalled();
  });

  it("conflito de gravação é reconhecido pela mensagem do servidor", () => {
    expect(isPhotoConflict(new Error("As fotos deste imóvel foram alteradas por outra pessoa. Recarregue a página e tente de novo."))).toBe(true);
    expect(isPhotoConflict(new Error("outro erro"))).toBe(false);
  });
});

// Casca que reproduz a ligação da tela: formulário + faixa + recarga. Prova o fluxo completo sem a rota inteira.
function Harness(props: {
  fetchFresh: () => Promise<{ property?: Record<string, unknown> | null }>;
  save: () => void;
  dirty: boolean;
  conflictOnMount?: boolean;
  spy?: (f: Record<string, unknown>) => void;
}) {
  const [form, setForm] = useState<Record<string, unknown>>({ name: "Digitado", ...prop() });
  const [conflict, setConflict] = useState(!!props.conflictOnMount);
  const [failed, setFailed] = useState(false);
  props.spy?.(form);
  const ref = useRef(createPhotoReloader({
    fetchFresh: props.fetchFresh,
    currentId: () => "p1",
    apply: (fresh) => setForm((f) => mergeImageFields(f, fresh)),
  }));
  return (
    <div>
      <span data-testid="name">{String(form.name)}</span>
      <PhotoStatusStrip
        property={form as never}
        isDirty={() => props.dirty}
        conflict={conflict}
        reloading={false}
        reloadFailed={failed}
        onReload={async () => {
          setFailed(false);
          const r = await ref.current("p1");
          if (r.status === "applied") setConflict(false);
          if (r.status === "failed") setFailed(true);
        }}
      />
      <button onClick={props.save}>Salvar</button>
    </div>
  );
}

describe("fluxo completo da faixa (casca)", () => {
  const fresh = { property: { hero_image_url: "https://s/h.jpg?token=T#h5=A", gallery_images: ["https://s/g.jpg?token=T#h5=B"], theme_images: {}, name: "SERVIDOR" } };
  it("recarregar não chama salvar, só troca as fotos e mantém o que foi digitado", async () => {
    const save = vi.fn();
    render(<Harness fetchFresh={async () => fresh} save={save} dirty={false} />);
    fireEvent.click(screen.getByText("Recarregar fotos"));
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    expect(screen.getByTestId("name").textContent).toBe("Digitado");
    expect(save).not.toHaveBeenCalled();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });
  it("com alteração: cancelar deixa tudo como estava; confirmar troca só as fotos", async () => {
    const fetchFresh = vi.fn(async () => fresh);
    render(<Harness fetchFresh={fetchFresh} save={vi.fn()} dirty />);
    fireEvent.click(screen.getByText("Recarregar fotos"));
    fireEvent.click(await screen.findByText("Cancelar"));
    expect(fetchFresh).not.toHaveBeenCalled();
    expect(screen.getByRole("status").textContent).toContain("3 de 6");
    fireEvent.click(screen.getByText("Recarregar fotos"));
    const bs = await screen.findAllByText("Recarregar fotos");
    fireEvent.click(bs[bs.length - 1]);
    await waitFor(() => expect(screen.queryByRole("status")).toBeNull());
    expect(screen.getByTestId("name").textContent).toBe("Digitado");
  });
  it("falha na recarga preserva o estado inteiro e avisa", async () => {
    render(<Harness fetchFresh={async () => { throw new Error("rede"); }} save={vi.fn()} dirty={false} />);
    fireEvent.click(screen.getByText("Recarregar fotos"));
    await screen.findByText(/Não conseguimos recarregar/);
    expect(screen.getByRole("status").textContent).toContain("3 de 6");
    expect(screen.getByTestId("name").textContent).toBe("Digitado");
  });
  it("conflito persiste até recarregar com sucesso e não salva sozinho", async () => {
    const save = vi.fn();
    const f = vi.fn().mockRejectedValueOnce(new Error("x")).mockResolvedValue(fresh);
    render(<Harness fetchFresh={f} save={save} dirty={false} conflictOnMount />);
    fireEvent.click(screen.getByText("Recarregar fotos"));
    await screen.findByText(/Não conseguimos recarregar/);
    expect(screen.getByText(/mudaram enquanto você editava/)).toBeTruthy();
    fireEvent.click(screen.getByText("Recarregar fotos"));
    await waitFor(() => expect(screen.queryByText(/mudaram enquanto você editava/)).toBeNull());
    expect(save).not.toHaveBeenCalled();
  });
});

describe("ligação na tela do editor (fonte)", () => {
  const src = readFileSync("src/routes/_authenticated/admin.properties.$id.tsx", "utf8");
  it("conflito de gravação liga o aviso; recarga usa só mergeImageFields e nunca o salvar", () => {
    expect(src).toMatch(/if \(isPhotoConflict\(e\)\) setPhotoConflict\(true\)/);
    const fn = src.slice(src.indexOf("async function reloadPhotos()"), src.indexOf("async function reloadPhotos()") + 500);
    expect(fn).not.toMatch(/save\(|upsertProperty|invalidateQueries|setForm\(\s*\(?\s*emptyForm/);
    expect(src).toMatch(/mergeImageFields<typeof f\.property, MediaItem>\(f\.property, fresh\)/);
    expect(src).toMatch(/isDirty=\{\(\) => dirtyRef\.current \|\| hasUnsavedNonImageEdits\(/);
    expect(src).toMatch(/if \(r\.status === "applied"\) setPhotoConflict\(false\);\n\s+else if \(r\.status === "failed"\) setPhotoReloadFailed\(true\)/);
    expect(src).toMatch(/<PhotoStatusStrip/);
  });
});
