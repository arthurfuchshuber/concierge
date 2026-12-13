import { SearchActionRow } from "@/components/dashboard/SearchActionRow";
import { useQuery } from "@tanstack/react-query";
import { periodColorClass } from "@/components/dashboard/card-colors";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import { Download, Mail, MessageCircle, Users, FileText, Car, Clock, Phone } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { listOwnerGuestForms, savePortariaEmail } from "@/lib/guide-access-admin.functions";
import { toast } from "sonner";
import { CopyButton } from "@/components/CopyButton";
import { SensitiveMaskedField } from "@/components/ds/SensitiveMaskedField";
import { openHandoffDock } from "@/lib/handoff-dock";
import { useImpersonation } from "@/hooks/useImpersonation";
import { PageHeader } from "@/components/ds/PageHeader";
import { EmptyState } from "@/components/ds/EmptyState";
import { LoadingListState } from "@/components/ds/LoadingState";
import { useRestorableState } from "@/lib/window-restore";


function fmt(iso: string) {
  try { return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }); }
  catch { /* silent — malformed ISO string falls back to raw */ return iso; }
}
function fmtDate(d: string) {
  try { const [y, m, day] = d.split("-"); return `${day}/${m}/${y}`; } catch { /* silent — malformed date string falls back to raw */ return d; }
}
/** Hoje no fuso do Brasil (YYYY-MM-DD) — usado só para decidir a cor da data. */
const todayISO = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

type Vehicle = { plate?: string | null; model?: string | null; color?: string | null };
type Document = { guest_name?: string | null; file_url?: string | null; doc_type?: string | null; doc_number?: string | null };
type Row = {
  id: string;
  guest_name: string;
  reservation_code: string | null;
  checkin_date: string;
  guest_phone: string | null;
  guest_phone_country: string | null;
  guest_arrival_time: string | null;
  guest_vehicles: Vehicle[] | null;
  guest_documents: Document[] | null;
  created_at: string;
  property_id: string;
  property_name: string | null;
  portaria_email: string | null;
  owner_name: string | null;
};

function buildEmailBody(r: Row) {
  const lines: string[] = [];
  lines.push(`Olá, seguem os dados do hóspede para o check-in em ${r.property_name ?? "nossa unidade"}.`);
  lines.push("");
  lines.push(`• Nome: ${r.guest_name}`);
  lines.push(`• Data de check-in: ${fmtDate(r.checkin_date)}`);
  if (r.guest_arrival_time) lines.push(`• Chegada prevista: ${r.guest_arrival_time}`);
  if (r.guest_phone) lines.push(`• Telefone: ${r.guest_phone_country ?? ""} ${r.guest_phone}`.trim());
  if (r.reservation_code) lines.push(`• Reserva: ${r.reservation_code}`);
  if (r.guest_vehicles && r.guest_vehicles.length > 0) {
    lines.push("");
    lines.push("Veículos:");
    r.guest_vehicles.forEach((v, i) => {
      const parts = [v.plate, v.model, v.color].filter(Boolean).join(" · ");
      lines.push(`  ${i + 1}. ${parts || "(sem detalhes)"}`);
    });
  }
  if (r.guest_documents && r.guest_documents.length > 0) {
    lines.push("");
    lines.push("Documentos:");
    r.guest_documents.forEach((d, i) => {
      lines.push(`  ${i + 1}. ${d.guest_name ?? r.guest_name}${d.doc_type ? ` (${d.doc_type})` : ""}${d.doc_number ? ` — ${d.doc_number}` : ""}`);
      if (d.file_url) lines.push(`     Arquivo: ${d.file_url}`);
    });
  }
  lines.push("");
  lines.push("Qualquer dúvida, estou à disposição.");
  return lines.join("\n");
}

export function HospedesPage({ embedded = false }: { embedded?: boolean } = {}) {
  const listFn = useServerFn(listOwnerGuestForms);
  const saveFn = useServerFn(savePortariaEmail);
  const { impersonation } = useImpersonation();
  const activeAccountId = impersonation?.userId ?? null;
  const { data, isLoading, refetch } = useQuery({
    queryKey: ["owner-guest-forms", activeAccountId ?? "self"],
    queryFn: () => listFn({ data: { accountOwnerId: activeAccountId } }),
  });

  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useRestorableState<string | null>("HospedesPage:HospedesPage:expanded", null, { perInstance: true });
  const [sendOpen, setSendOpen] = useRestorableState<Row | null>("HospedesPage:HospedesPage:sendOpen", null, { perInstance: true });
  const [emailField, setEmailField] = useState("");
  const [saveDefault, setSaveDefault] = useState(false);

  const belongsToActiveAccount = !activeAccountId || data?.accountId === activeAccountId;
  const rows: Row[] = useMemo(
    () => (belongsToActiveAccount ? (data?.logs ?? []) : []) as Row[],
    [belongsToActiveAccount, data],
  );
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((r) => {
      const hay = [
        r.guest_name, r.property_name ?? "", r.reservation_code ?? "",
        r.guest_phone ?? "", r.checkin_date, r.guest_arrival_time ?? "",
        ...(r.guest_vehicles ?? []).flatMap((v) => [v.plate, v.model, v.color]).filter(Boolean) as string[],
        ...(r.guest_documents ?? []).flatMap((d) => [d.guest_name, d.doc_type, d.doc_number]).filter(Boolean) as string[],
      ].join(" ").toLowerCase();
      return hay.includes(q);
    });
  }, [rows, query]);

  function openSend(r: Row) {
    setSendOpen(r);
    setEmailField(r.portaria_email ?? "");
    setSaveDefault(false);
  }

  async function confirmSend() {
    if (!sendOpen) return;
    const to = emailField.trim();
    if (!to) { toast.error("Informe um email de destino."); return; }
    if (saveDefault && to !== (sendOpen.portaria_email ?? "")) {
      try {
        await saveFn({ data: { propertyId: sendOpen.property_id, email: to } });
        toast.success("Email da portaria salvo para este imóvel.");
        refetch();
      } catch { toast.error("Não foi possível salvar o email padrão."); }
    }
    const subject = `Hóspede ${sendOpen.guest_name} — Check-in ${fmtDate(sendOpen.checkin_date)}`;
    const body = buildEmailBody(sendOpen);
    const href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    window.location.href = href;
    setSendOpen(null);
  }

  return (
    <div className={embedded ? "w-full" : "px-6 lg:px-10 lg:pl-4 py-8 lg:py-10 max-w-7xl mx-auto w-full"}>
      {!embedded && (
        <div className="mb-8 pb-5 border-b border-border/60">
          <p className="ds-eyebrow mb-2">Formulários de primeiro acesso</p>
          <PageHeader
            title="Cadastro de Hóspedes"
          />
        </div>
      )}


      <div className="mb-2.5">
        <SearchActionRow
          value={query}
          onChange={setQuery}
          placeholder="Buscar por nome, guia, telefone, placa, documento…"
        />
      </div>

      {isLoading ? (
        <LoadingListState count={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Users}
          title={rows.length === 0 ? "Nenhum hóspede ainda" : "Nenhum hóspede encontrado"}
          description={
            rows.length === 0
              ? "Assim que um hóspede preencher o formulário de primeiro acesso, ele aparece aqui."
              : `Nenhum resultado para "${query}". Tente outro termo.`
          }
        />
      ) : (
        <div className="flex flex-col gap-[7px]">
          <p className="ds-meta px-1">{filtered.length} {filtered.length === 1 ? "registro" : "registros"}</p>
          {filtered.map((r) => {
              const isOpen = expanded === r.id;
              const hasExtras = (r.guest_vehicles && r.guest_vehicles.length > 0) || (r.guest_documents && r.guest_documents.length > 0) || r.guest_arrival_time;
              return (
                /* Card do mockup "Cadastro de Hóspedes" (01/12/2026): profundidade sem borda, sem seta (regra de
                   09/11/2026); tocar no card abre/fecha os detalhes. */
                <div key={r.id} className="ds-3d overflow-hidden rounded-[14px] bg-card">
                  <div
                    role="button"
                    tabIndex={0}
                    aria-expanded={isOpen}
                    aria-label={`Ações do hóspede ${r.guest_name}`}
                    onClick={() => setExpanded(isOpen ? null : r.id)}
                    onKeyDown={(e) => {
                      if (e.target !== e.currentTarget) return;
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setExpanded(isOpen ? null : r.id);
                      }
                    }}
                    className="grid w-full cursor-pointer items-center gap-3 px-3.5 pb-3.5 pt-3 text-left sm:grid-cols-[1.2fr_1fr_.8fr_.6fr]"
                  >
                    <div className="min-w-0 ds-card-lines">
                      <div className="ds-card-title truncate">{r.guest_name}</div>
                      <div className="ds-meta flex min-w-0 items-center gap-1.5">
                        <span className="min-w-0 truncate">{r.property_name ?? "—"}</span>
                        {r.reservation_code && (
                          <span className="inline-flex shrink-0 items-center gap-1" onClick={(e) => e.stopPropagation()}>
                            <span className="rounded-[5px] bg-foreground/[0.06] px-1.5 py-0.5 font-mono text-[10.5px] text-foreground/70">
                              {r.reservation_code}
                            </span>
                            <CopyButton value={r.reservation_code} size={11} />
                          </span>
                        )}
                      </div>
                      {r.owner_name ? <div className="truncate text-[13px] font-semibold text-muted-foreground">{r.owner_name}</div> : null}
                    </div>
                    <div className="ds-meta hidden min-w-0 select-none truncate sm:block">
                      <SensitiveMaskedField
                        value={r.guest_phone}
                        kind="phone"
                        entityType="guide_access_logs"
                        entityId={r.id}
                        field="guest_phone"
                        format={(v) => `${r.guest_phone_country ?? ""} ${v}`.trim()}
                        copyLabel="Telefone copiado"
                      />
                    </div>
                    {/* Data na cor de ESTADO, como em todo card do sistema (card-colors.ts). */}
                    <div className={`ds-meta hidden sm:block ${r.checkin_date >= todayISO ? periodColorClass({ kind: "checkin" }) : ""}`}>
                      Check-in {fmtDate(r.checkin_date)}
                    </div>
                    <div className="ds-meta whitespace-nowrap pr-2.5 text-right">{fmt(r.created_at)}</div>
                  </div>
                  {isOpen && (
                    <div className="mx-3.5 space-y-3 border-t border-foreground/[0.08] pb-4 pt-3.5">
                      {r.guest_arrival_time && (
                        <div className="flex items-center gap-2 text-[13px] text-muted-foreground">
                          <Clock className="size-4" /> Chegada prevista: <span className="font-medium text-foreground">{r.guest_arrival_time}</span>
                        </div>
                      )}
                      {r.guest_phone && (
                        <div className="flex select-none items-center gap-2 text-[13px] text-muted-foreground">
                          <Phone className="size-4" /> Telefone:{" "}
                          <SensitiveMaskedField
                            value={r.guest_phone}
                            kind="phone"
                            entityType="guide_access_logs"
                            entityId={r.id}
                            field="guest_phone"
                            format={(v) => `${r.guest_phone_country ?? ""} ${v}`.trim()}
                            copyLabel="Telefone copiado"
                            className="font-medium text-foreground"
                          />
                        </div>
                      )}
                      {r.reservation_code && (
                        <div className="flex items-center gap-1 text-[13px] text-muted-foreground">
                          Reserva: <span className="font-medium text-foreground">{r.reservation_code}</span>
                          <CopyButton value={r.reservation_code} size={11} />
                        </div>
                      )}

                      {r.guest_vehicles && r.guest_vehicles.length > 0 && (
                        <div className="flex items-start gap-2">
                          <Car className="mt-1.5 size-4 shrink-0 text-muted-foreground" />
                          <div className="min-w-0 flex-1 space-y-1.5">
                            {r.guest_vehicles.map((v, i) => (
                              <div key={i} className="rounded-[10px] bg-foreground/[0.04] px-3 py-2 text-xs text-foreground">
                                {[v.plate, v.model, v.color].filter(Boolean).join(" · ") || "(sem detalhes)"}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {r.guest_documents && r.guest_documents.length > 0 && (
                        <div className="flex items-start gap-2">
                          <FileText className="mt-1.5 size-4 shrink-0 text-muted-foreground" />
                          <div className="min-w-0 flex-1 space-y-1.5">
                            {r.guest_documents.map((d, i) => (
                              <div key={i} className="flex select-none flex-wrap items-center gap-2 rounded-[10px] bg-foreground/[0.04] px-3 py-2 text-xs text-foreground">
                                <span>{d.guest_name ?? r.guest_name}</span>
                                {d.doc_type && <span className="text-muted-foreground">· {d.doc_type}</span>}
                                {d.doc_number && (
                                  <span className="inline-flex items-center gap-1 text-muted-foreground">
                                    ·{" "}
                                    <SensitiveMaskedField
                                      value={d.doc_number}
                                      kind="document"
                                      entityType="guide_access_logs"
                                      entityId={r.id}
                                      field={`guest_document_${i}`}
                                      copyLabel="Documento copiado"
                                    />
                                  </span>
                                )}
                                {d.file_url && (
                                  <a href={d.file_url} target="_blank" rel="noopener noreferrer" className="ml-1 inline-flex items-center gap-1 text-accent hover:underline">
                                    <Download className="size-3.5" /> Baixar
                                  </a>
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {!hasExtras && (
                        <div className="text-[12.5px] italic text-muted-foreground">Nenhum dado opcional coletado.</div>
                      )}

                      {/* Ações numa barra única de duas metades (mockup "Registro aberto", 01/12/2026). */}
                      <div className="ds-3d flex h-11 overflow-hidden rounded-[12px] bg-card">
                        <button
                          type="button"
                          onClick={() =>
                            openHandoffDock({
                              propertyId: r.property_id,
                              phone: r.guest_phone,
                              reservationCode: r.reservation_code,
                              guestName: r.guest_name,
                            })
                          }
                          className="inline-flex min-w-0 flex-1 basis-0 items-center justify-center gap-2 text-[14px] font-semibold text-foreground transition-colors hover:bg-foreground/[0.03]"
                          title="Abrir chat (WhatsApp integrado, quando configurado)"
                        >
                          <MessageCircle className="size-4 shrink-0" /> <span className="truncate">Falar com Hóspede</span>
                        </button>
                        <span aria-hidden className="w-px bg-foreground/[0.1]" />
                        <button
                          type="button"
                          onClick={() => openSend(r)}
                          className="inline-flex min-w-0 flex-1 basis-0 items-center justify-center gap-2 text-[14px] font-semibold text-foreground transition-colors hover:bg-foreground/[0.03]"
                        >
                          <Mail className="size-4 shrink-0" /> <span className="truncate">Enviar para Portaria</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
        </div>
      )}

      {/* Janela do mockup "Enviar para Portaria" (01/12/2026), no padrão das janelas do sistema. */}
      <Dialog open={!!sendOpen} onOpenChange={(o) => !o && setSendOpen(null)}>
        <DialogContent className="w-[min(380px,calc(100vw-2rem))] gap-0 p-0">
          {sendOpen ? (
            <>
              <DialogHeader className="border-b border-[color-mix(in_oklab,var(--foreground)_7%,transparent)] px-4 pb-3 pt-3.5 pr-12">
                <DialogTitle className="truncate">Enviar para Portaria</DialogTitle>
                <DialogDescription className="truncate">
                  Hóspede {sendOpen.guest_name} · Check-in {fmtDate(sendOpen.checkin_date)}
                </DialogDescription>
              </DialogHeader>
              <div className="px-4 pb-4 pt-3.5">
                <label htmlFor="portaria-email" className="text-[13px] font-semibold text-muted-foreground">
                  Destinatário
                </label>
                <input
                  id="portaria-email"
                  type="email"
                  value={emailField}
                  onChange={(e) => setEmailField(e.target.value)}
                  placeholder="portaria@edificio.com"
                  className="mt-1.5 h-10 w-full border-0 border-b border-foreground/[0.14] bg-transparent px-0 text-[15px] focus:border-accent focus:outline-none"
                />
                <label className="mt-3.5 flex cursor-pointer items-center gap-2.5 text-[13px] text-foreground/80">
                  <Checkbox checked={saveDefault} onCheckedChange={(v) => setSaveDefault(v === true)} />
                  Salvar como email padrão da portaria deste imóvel
                </label>
                <p className="mt-3.5 text-[11.5px] leading-[17px] text-muted-foreground">
                  Abriremos seu programa de email com todos os dados já preenchidos. Anexe os documentos baixados, se
                  necessário, antes de enviar.
                </p>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setSendOpen(null)}>
                  Cancelar
                </Button>
                <Button onClick={confirmSend}>
                  <Mail /> Abrir Email
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
