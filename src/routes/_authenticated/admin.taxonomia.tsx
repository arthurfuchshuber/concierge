import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import {
  useTaxonomy,
  TAXONOMY_QUERY_KEY,
} from "@/components/admin/TagPicker";
import {
  createPoiCategory,
  updatePoiCategory,
  deletePoiCategory,
  createPoiTag,
  updatePoiTag,
  deletePoiTag,
  mergePoiCategories,
  type PoiTag,
  type PoiCategory,
} from "@/lib/poi-taxonomy.functions";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ArrowLeft, ChevronDown, Lock, Plus, Trash2, Loader2 } from "lucide-react";
import { PageHeader, ActionBar } from "@/components/ds/PageHeader";
import { toast } from "sonner";
import { usePresence, useLiveState } from "@/hooks/usePresence";
import { PresenceAvatars } from "@/components/presence/PresenceAvatars";
import { FieldTypingBadge } from "@/components/presence/FieldTypingBadge";
import { useRestorableState } from "@/lib/window-restore";

export const Route = createFileRoute("/_authenticated/admin/taxonomia")({
  head: () => ({
    meta: [
      { title: "Taxonomia e Etiquetas | ConciergeIA" },
      { name: "description", content: "Gerenciamento de categorias e tags compartilhadas para pontos de interesse e guias." },
      { property: "og:title", content: "Taxonomia e Etiquetas | ConciergeIA" },
      { property: "og:description", content: "Gerenciamento de categorias e tags compartilhadas para pontos de interesse e guias." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TaxonomyPage,
});

function TaxonomyPage() {
  const qc = useQueryClient();
  const { data, isLoading } = useTaxonomy();
  const [openCats, setOpenCats] = useState<Record<string, boolean>>({});
  const [newCatOpen, setNewCatOpen] = useRestorableState("admin.taxonomia:TaxonomyPage:newCatOpen", false, { perInstance: true });
  // Recarregar reabre a janela: guarda só o id; o objeto vem da taxonomia relida do servidor.
  const [newTagInCatId, setNewTagInCatId] = useRestorableState<string | null>("admin.taxonomia:TaxonomyPage:newTagInCat", null, { perInstance: true });
  const [editTagId, setEditTagId] = useRestorableState<string | null>("admin.taxonomia:TaxonomyPage:editTag", null, { perInstance: true });
  const [editCatId, setEditCatId] = useRestorableState<string | null>("admin.taxonomia:TaxonomyPage:editCat", null, { perInstance: true });
  const newTagInCat = (data?.categories ?? []).find((c) => c.id === newTagInCatId) ?? null;
  const editTag = (data?.tags ?? []).find((t) => t.id === editTagId) ?? null;
  const editCat = (data?.categories ?? []).find((c) => c.id === editCatId) ?? null;
  const setNewTagInCat = (c: PoiCategory | null) => setNewTagInCatId(c?.id ?? null);
  const setEditTag = (t: PoiTag | null) => setEditTagId(t?.id ?? null);
  const setEditCat = (c: PoiCategory | null) => setEditCatId(c?.id ?? null);
  const [selectedCats, setSelectedCats] = useState<Set<string>>(new Set());
  const [mergeOpen, setMergeOpen] = useRestorableState("admin.taxonomia:TaxonomyPage:mergeOpen", false, { perInstance: true });
  const [merging, setMerging] = useState(false);

  const createCatFn = useServerFn(createPoiCategory);
  const updateCatFn = useServerFn(updatePoiCategory);
  const deleteCatFn = useServerFn(deletePoiCategory);
  const createTagFn = useServerFn(createPoiTag);
  const updateTagFn = useServerFn(updatePoiTag);
  const deleteTagFn = useServerFn(deletePoiTag);
  const mergeFn = useServerFn(mergePoiCategories);

  const invalidate = () => qc.invalidateQueries({ queryKey: TAXONOMY_QUERY_KEY });

  const toggleSel = (id: string) =>
    setSelectedCats((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const groups = (data?.categories ?? []).map((c) => ({
    cat: c,
    tags: (data?.tags ?? []).filter((t) => t.category_id === c.id),
  }));

  return (
    <div className="container mx-auto max-w-3xl p-4 sm:p-6 space-y-4">
      <Link to="/admin" className="ds-meta hover:text-foreground inline-flex items-center gap-1">
        <ArrowLeft className="size-3.5" /> Painel
      </Link>

      <PageHeader
        className="mt-3"
        title="Categorias & Tags"
        actions={
          <>
            {selectedCats.size >= 2 && (
              <Button size="sm" variant="outline" onClick={() => setMergeOpen(true)}>
                Unificar ({selectedCats.size})
              </Button>
            )}
            <Button size="sm" onClick={() => setNewCatOpen(true)}>
              <Plus className="size-3.5" /> Nova categoria
            </Button>
          </>
        }
      />

      {isLoading ? (
        <div className="ds-body">Carregando…</div>
      ) : (
        <div className="space-y-2">
          {groups.map(({ cat, tags }) => {
            const open = openCats[cat.id] ?? true;
            return (
              <div key={cat.id} className="rounded-xl border border-border/60 overflow-hidden">
                <div className="flex items-center gap-2 px-3.5 py-2.5 bg-muted/20">
                  <Checkbox
                    checked={selectedCats.has(cat.id)}
                    onCheckedChange={() => toggleSel(cat.id)}
                    aria-label={`Selecionar ${cat.label}`}
                  />
                  <button
                    type="button"
                    onClick={() => setOpenCats((s) => ({ ...s, [cat.id]: !open }))}
                    className="flex-1 flex items-center gap-2 text-left min-w-0"
                  >
                    <ChevronDown className={`size-4 text-muted-foreground transition-transform ${open ? "" : "-rotate-90"}`} />
                    <span
                      className="ds-card-title ds-editable truncate"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditCat(cat);
                      }}
                    >
                      {cat.label}
                    </span>
                    {cat.is_protected && <Lock className="size-3 text-muted-foreground/60 shrink-0" />}
                    <span className="ds-meta shrink-0">({tags.length})</span>
                  </button>
                  <Button size="sm" variant="ghost" onClick={() => setNewTagInCat(cat)}>
                    <Plus className="size-3.5" /> tag
                  </Button>
                </div>
                {open && (
                  <div className="divide-y divide-border/40">
                    {tags.length === 0 ? (
                      <div className="px-3.5 py-3 ds-meta">Nenhuma tag nesta categoria.</div>
                    ) : (
                      tags.map((tag) => (
                        <div key={tag.id} className="px-3.5 py-2 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setEditTag(tag)}
                            aria-label={`Editar tag ${tag.label}`}
                            className="ds-body min-w-0 flex-1 truncate text-left"
                          >
                            <span className="ds-editable">{tag.label}</span>
                          </button>
                          <code className="ds-meta text-muted-foreground/70">{tag.slug}</code>
                          {tag.is_protected && <Lock className="size-3 text-muted-foreground/60" />}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {newCatOpen && (
        <SimpleNewDialog
          title="Nova categoria"
          placeholder="Ex: Aventura"
          onClose={() => setNewCatOpen(false)}
          onSave={async (label) => {
            try {
              await createCatFn({ data: { label } });
              toast.success("Categoria criada");
              setNewCatOpen(false);
              invalidate();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Erro ao criar categoria");
            }
          }}
        />
      )}
      {newTagInCat && (
        <NewTagDialog
          categoryId={newTagInCat.id}
          categoryLabel={newTagInCat.label}
          onClose={() => setNewTagInCat(null)}
          onSave={async (payload) => {
            try {
              await createTagFn({ data: { ...payload, category_id: newTagInCat.id } });
              toast.success("Tag criada");
              setNewTagInCat(null);
              invalidate();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Erro ao criar tag");
            }
          }}
        />
      )}
      {editCat && (
        <EditCategoryDialog
          cat={editCat}
          onClose={() => setEditCat(null)}
          onSave={async (label) => {
            try {
              await updateCatFn({ data: { id: editCat.id, label } });
              toast.success("Categoria atualizada");
              setEditCat(null);
              invalidate();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Erro ao atualizar categoria");
            }
          }}
          onDelete={async () => {
            try {
              await deleteCatFn({ data: { id: editCat.id } });
              toast.success("Excluída");
              setEditCat(null);
              invalidate();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Erro");
            }
          }}
        />
      )}
      {editTag && (
        <EditTagDialog
          tag={editTag}
          categories={data?.categories ?? []}
          onClose={() => setEditTag(null)}
          onSave={async (patch) => {
            try {
              await updateTagFn({ data: { id: editTag.id, ...patch } });
              toast.success("Tag atualizada");
              setEditTag(null);
              invalidate();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Erro ao atualizar tag");
            }
          }}
          onDelete={async () => {
            try {
              await deleteTagFn({ data: { id: editTag.id } });
              toast.success("Excluída");
              setEditTag(null);
              invalidate();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Erro");
            }
          }}
        />
      )}
      {mergeOpen && (
        <MergeCategoriesDialog
          categories={(data?.categories ?? []).filter((c) => selectedCats.has(c.id))}
          saving={merging}
          onClose={() => setMergeOpen(false)}
          onConfirm={async (newLabel) => {
            setMerging(true);
            try {
              const res = await mergeFn({ data: { category_ids: Array.from(selectedCats), new_label: newLabel } });
              toast.success(`Unificadas em "${res.label}"`);
              setSelectedCats(new Set());
              setMergeOpen(false);
              invalidate();
            } catch (e) {
              toast.error(e instanceof Error ? e.message : "Erro ao unificar");
            } finally {
              setMerging(false);
            }
          }}
        />
      )}
    </div>
  );
}

function MergeCategoriesDialog({ categories, saving, onClose, onConfirm }: {
  categories: PoiCategory[];
  saving: boolean;
  onClose: () => void;
  onConfirm: (newLabel: string) => Promise<void>;
}) {
  const suggested = categories.map((c) => c.label).join(", ");
  const [label, setLabel] = useState(suggested);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle>Unificar Categorias</DialogTitle></DialogHeader>
        <DialogDescription className="ds-meta">
          As tags de todas as selecionadas serão movidas para uma única categoria.
          As categorias absorvidas serão excluídas (categorias padrão não podem ser absorvidas).
        </DialogDescription>
        <Label className="ds-meta">Nome da categoria unificada</Label>
        <Input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={120} />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={saving}>Cancelar</Button>
          <Button disabled={saving || !label.trim()} onClick={() => onConfirm(label.trim())}>
            {saving && <Loader2 className="size-3.5 animate-spin" />} Unificar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SimpleNewDialog({ title, placeholder, onClose, onSave }: {
  title: string; placeholder: string;
  onClose: () => void; onSave: (label: string) => Promise<void>;
}) {
  const [label, setLabel] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="sr-only">Criar uma nova categoria de pontos de interesse</DialogDescription>
        </DialogHeader>
        <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={placeholder} maxLength={60} />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button disabled={saving || !label.trim()} onClick={async () => { setSaving(true); try { await onSave(label.trim()); } finally { setSaving(false); } }}>
            {saving && <Loader2 className="size-3.5 animate-spin" />} Criar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditCategoryDialog({ cat, onClose, onSave, onDelete }: {
  cat: PoiCategory;
  onClose: () => void;
  onSave: (label: string) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [label, setLabel] = useState(cat.label);
  const [saving, setSaving] = useState(false);
  const presence = usePresence(`poi-category:${cat.id}`);
  useLiveState(presence, "form", { label }, (v) => setLabel(v.label));
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <div className="flex items-center justify-between gap-3">
            <DialogTitle>Editar Categoria</DialogTitle>
            <PresenceAvatars users={presence.users} />
          </div>
          <DialogDescription className="sr-only">Editar o nome da categoria selecionada</DialogDescription>
        </DialogHeader>
        <Input
          value={label}
          onChange={(e) => {
            setLabel(e.target.value);
            presence.broadcastTyping("label", e.target.value);
          }}
          onBlur={() => presence.broadcastFieldBlur("label")}
          maxLength={60}
        />
        <FieldTypingBadge typing={presence.typing["label"]} />
        {cat.is_protected && (
          <p className="ds-meta flex gap-1.5 items-start">
            <Lock className="size-3 mt-0.5" /> Categoria padrão — pode renomear, não pode excluir.
          </p>
        )}
        <DialogFooter className="flex sm:justify-between">
          {!cat.is_protected ? (
            <Button variant="destructive" size="sm" disabled={saving} onClick={async () => { setSaving(true); await onDelete(); setSaving(false); }}>
              <Trash2 className="size-3.5" /> Excluir
            </Button>
          ) : <div />}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button disabled={saving || !label.trim()} onClick={async () => { setSaving(true); await onSave(label.trim()); setSaving(false); }}>Salvar</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditTagDialog({ tag, categories, onClose, onSave, onDelete }: {
  tag: PoiTag;
  categories: PoiCategory[];
  onClose: () => void;
  onSave: (patch: { label?: string; category_id?: string; accepted_primary_types?: string[]; places_types?: string[]; query_variants?: string[]; min_reviews?: number }) => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [label, setLabel] = useState(tag.label);
  const [catId, setCatId] = useState(tag.category_id);
  const [showAi, setShowAi] = useRestorableState("admin.taxonomia:EditTagDialog:showAi", false, { perInstance: true });
  const [primary, setPrimary] = useState(tag.accepted_primary_types.join(", "));
  const [places, setPlaces] = useState(tag.places_types.join(", "));
  const [variants, setVariants] = useState(tag.query_variants.join(", "));
  const [minR, setMinR] = useState(tag.min_reviews);
  const [saving, setSaving] = useState(false);
  const presence = usePresence(`poi-tag:${tag.id}`);
  useLiveState(
    presence,
    "form",
    { label, catId, primary, places, variants, minR },
    (v) => {
      setLabel(v.label);
      setCatId(v.catId);
      setPrimary(v.primary);
      setPlaces(v.places);
      setVariants(v.variants);
      setMinR(v.minR);
    },
  );
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="flex items-center justify-between gap-3">
            <DialogTitle>Editar Tag</DialogTitle>
            <PresenceAvatars users={presence.users} />
          </div>
          <DialogDescription className="sr-only">Editar detalhes e raio de recomendação da tag</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label className="ds-meta">Nome</Label>
            <Input
              value={label}
              onChange={(e) => {
                setLabel(e.target.value);
                presence.broadcastTyping("label", e.target.value);
              }}
              onBlur={() => presence.broadcastFieldBlur("label")}
              maxLength={60}
            />
            <FieldTypingBadge typing={presence.typing["label"]} />
          </div>
          <div>
            <Label className="ds-meta">Categoria</Label>
            <Select
              value={catId}
              onValueChange={(v) => {
                setCatId(v);
                presence.broadcastTyping("category_id", categories.find((c) => c.id === v)?.label ?? v);
              }}
              onOpenChange={(open) => !open && presence.broadcastFieldBlur("category_id")}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.label}</SelectItem>)}
              </SelectContent>
            </Select>
            <FieldTypingBadge typing={presence.typing["category_id"]} />
          </div>
          <button type="button" onClick={() => setShowAi(!showAi)} className="ds-meta underline">
            {showAi ? "Ocultar" : "Mostrar"} mapeamento avançado (IA)
          </button>
          {showAi && (
            <div className="space-y-2 border-l-2 border-border pl-3">
              <p className="ds-meta">A IA usa esses dados para classificar pontos automaticamente nesta tag durante "Gerar com IA".</p>
              <div>
                <Input
                  value={primary}
                  onChange={(e) => {
                    setPrimary(e.target.value);
                    presence.broadcastTyping("accepted_primary_types", e.target.value);
                  }}
                  onBlur={() => presence.broadcastFieldBlur("accepted_primary_types")}
                  placeholder="Primary types (vírgula)"
                />
                <FieldTypingBadge typing={presence.typing["accepted_primary_types"]} />
              </div>
              <div>
                <Input
                  value={places}
                  onChange={(e) => {
                    setPlaces(e.target.value);
                    presence.broadcastTyping("places_types", e.target.value);
                  }}
                  onBlur={() => presence.broadcastFieldBlur("places_types")}
                  placeholder="Places types (vírgula)"
                />
                <FieldTypingBadge typing={presence.typing["places_types"]} />
              </div>
              <div>
                <Input
                  value={variants}
                  onChange={(e) => {
                    setVariants(e.target.value);
                    presence.broadcastTyping("query_variants", e.target.value);
                  }}
                  onBlur={() => presence.broadcastFieldBlur("query_variants")}
                  placeholder="Variantes de busca (vírgula)"
                />
                <FieldTypingBadge typing={presence.typing["query_variants"]} />
              </div>
              <div>
                <Input
                  type="number"
                  value={minR}
                  onChange={(e) => {
                    const v = Number(e.target.value) || 0;
                    setMinR(v);
                    presence.broadcastTyping("min_reviews", String(v));
                  }}
                  onBlur={() => presence.broadcastFieldBlur("min_reviews")}
                  placeholder="Mínimo de avaliações"
                />
                <FieldTypingBadge typing={presence.typing["min_reviews"]} />
              </div>
            </div>
          )}
          {tag.is_protected && (
            <p className="ds-meta flex gap-1.5 items-start">
              <Lock className="size-3 mt-0.5" /> Tag padrão — pode renomear e mudar categoria; não pode excluir (a IA usa o slug <code>{tag.slug}</code>).
            </p>
          )}
        </div>
        <DialogFooter className="flex sm:justify-between">
          {!tag.is_protected ? (
            <Button variant="destructive" size="sm" disabled={saving} onClick={async () => { setSaving(true); await onDelete(); setSaving(false); }}>
              <Trash2 className="size-3.5" /> Excluir
            </Button>
          ) : <div />}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>Cancelar</Button>
            <Button disabled={saving || !label.trim()} onClick={async () => {
              setSaving(true);
              try {
                await onSave({
                  label: label.trim(),
                  category_id: catId,
                  accepted_primary_types: primary.split(",").map((s) => s.trim()).filter(Boolean),
                  places_types: places.split(",").map((s) => s.trim()).filter(Boolean),
                  query_variants: variants.split(",").map((s) => s.trim()).filter(Boolean),
                  min_reviews: minR,
                });
              } finally { setSaving(false); }
            }}>Salvar</Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function NewTagDialog({ categoryId, categoryLabel, onClose, onSave }: {
  categoryId: string;
  categoryLabel: string;
  onClose: () => void;
  onSave: (payload: { label: string; accepted_primary_types: string[]; places_types: string[]; query_variants: string[]; min_reviews: number }) => Promise<void>;
}) {
  void categoryId;
  const [label, setLabel] = useState("");
  const [primary, setPrimary] = useState("");
  const [places, setPlaces] = useState("");
  const [variants, setVariants] = useState("");
  const [minR, setMinR] = useState(150);
  const [showAi, setShowAi] = useRestorableState("admin.taxonomia:NewTagDialog:showAi", false, { perInstance: true });
  const [saving, setSaving] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Nova tag em "{categoryLabel}"</DialogTitle>
          <DialogDescription className="sr-only">Criar uma nova tag na categoria selecionada</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Nome (ex: Cachoeira)" maxLength={60} />
          <button type="button" onClick={() => setShowAi(!showAi)} className="ds-meta underline">
            {showAi ? "Ocultar" : "Mostrar"} mapeamento avançado (IA)
          </button>
          {showAi && (
            <div className="space-y-2 border-l-2 border-border pl-3">
              <p className="text-[11px] text-muted-foreground">Preencha para a IA classificar pontos automaticamente nesta tag.</p>
              <Input value={primary} onChange={(e) => setPrimary(e.target.value)} placeholder="Primary types (vírgula)" />
              <Input value={places} onChange={(e) => setPlaces(e.target.value)} placeholder="Places types (vírgula)" />
              <Input value={variants} onChange={(e) => setVariants(e.target.value)} placeholder="Variantes de busca" />
              <Input type="number" value={minR} onChange={(e) => setMinR(Number(e.target.value) || 0)} placeholder="Mínimo de avaliações" />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button disabled={saving || !label.trim()} onClick={async () => {
            setSaving(true);
            try {
              await onSave({
                label: label.trim(),
                accepted_primary_types: primary.split(",").map((s) => s.trim()).filter(Boolean),
                places_types: places.split(",").map((s) => s.trim()).filter(Boolean),
                query_variants: variants.split(",").map((s) => s.trim()).filter(Boolean),
                min_reviews: minR,
              });
            } finally { setSaving(false); }
          }}>Criar</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
