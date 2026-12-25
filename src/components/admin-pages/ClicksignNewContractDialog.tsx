import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CalendarClock, FileText, IdCard, Mail, Phone, Plus, Trash2, User } from "lucide-react";
import { toast } from "sonner";
import { HintArea, HintField, SearchSelect } from "@/components/onboarding/fields";
import { IntegrationFormDialog, PARTY_LABEL, PartySelect, useParties, type PartyKind } from "@/components/admin-pages/IntegrationFormDialog";
import { uploadAndSendClicksignDocument } from "@/lib/clicksign-contracts.functions";
import { friendlyErrorMessage } from "@/lib/friendly-error";
import { formatBRPhone, formatCPF, isValidCPF, isValidEmail, onlyDigits } from "@/lib/masks";

const MAX_BYTES = 10 * 1024 * 1024;
const DAY = 86_400_000;
type SignerForm = { id: string; name: string; email: string; cpf: string; phone: string; auth: "email" | "whatsapp"; signAs: "party" | "contractor" | "witness" };
const newSigner = (over: Partial<SignerForm> = {}): SignerForm => ({ id: crypto.randomUUID(), name: "", email: "", cpf: "", phone: "", auth: "email", signAs: "party", ...over });

const isoDay = (ms: number) => new Date(ms).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
/** Fim do dia escolhido, no horário de Brasília, sem passar do limite de 90 dias do ClickSign. */
export function deadlineIso(day: string, now = Date.now()): string {
  return new Date(Math.min(Date.parse(`${day}T23:59:00-03:00`), now + 90 * DAY - 60_000)).toISOString();
}

export function signerProblem(s: { name: string; email: string; cpf: string; phone: string; auth: string }): string | null {
  if (!/^[^\d]+\s+[^\d]+$/.test(s.name.trim())) return "Informe nome e sobrenome de cada signatário.";
  if (!isValidEmail(s.email)) return "Informe um e-mail válido para cada signatário.";
  if (s.cpf && !isValidCPF(s.cpf)) return "Confira o CPF do signatário.";
  const phone = onlyDigits(s.phone);
  if (phone ? !/^\d{10,11}$/.test(phone) : s.auth === "whatsapp") return "Informe o telefone do signatário com DDD.";
  return null;
}

const readBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(new Error("Não foi possível ler este arquivo. Escolha o PDF de novo."));
    r.readAsDataURL(file);
  });

/** "Novo Contrato": envia um PDF ao ClickSign e dispara os links de assinatura. Montada só enquanto aberta. */
export function ClicksignNewContractDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const sendFn = useServerFn(uploadAndSendClicksignDocument);
  // O mesmo pedido leva sempre o mesmo número: tocar de novo após uma queda de rede não cria outro contrato.
  const [requestId] = useState(() => crypto.randomUUID());
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<PartyKind>("owner");
  const [partyId, setPartyId] = useState("");
  const [deadline, setDeadline] = useState(() => isoDay(Date.now() + 30 * DAY));
  const [message, setMessage] = useState("");
  const [signers, setSigners] = useState<SignerForm[]>(() => [newSigner()]);
  const parties = useParties(kind, true);
  const patch = (id: string, p: Partial<SignerForm>) => setSigners((l) => l.map((s) => (s.id === id ? { ...s, ...p } : s)));

  const problem = !file
    ? "Escolha o arquivo do contrato em PDF."
    : !partyId
      ? "Escolha de quem é o contrato."
      : !deadline || deadline < isoDay(Date.now())
        ? "Escolha um prazo a partir de hoje."
        : (signers.map(signerProblem).find(Boolean) ??
          (new Set(signers.map((s) => s.email.trim().toLowerCase())).size !== signers.length ? "Cada signatário precisa de um e-mail diferente." : null));

  const send = useMutation({
    mutationFn: async () =>
      sendFn({
        data: {
          requestId,
          fileName: file!.name.slice(0, 150),
          pdfBase64: await readBase64(file!),
          stakeholderType: kind,
          stakeholderId: partyId,
          deadlineAt: deadlineIso(deadline),
          message,
          signers: signers.map((s) => ({ name: s.name, email: s.email, documentation: onlyDigits(s.cpf), phone_number: onlyDigits(s.phone), auth: s.auth, sign_as: s.signAs })),
        },
      }),
    onSuccess: (r) => {
      if (r.notNotified.length) toast.warning(`Contrato criado, mas o link não chegou a ${r.notNotified.join(", ")}. Abra o contrato e reenvie o link.`);
      else toast.success(r.replayed ? "Este contrato já tinha sido enviado." : "Contrato enviado para assinatura.");
      onClose();
    },
    onError: (e) => toast.error(friendlyErrorMessage(e, "Não foi possível enviar o contrato. Tente novamente.")),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["clicksign-docs"] });
      void qc.invalidateQueries({ queryKey: ["clicksign-config"] });
      void qc.invalidateQueries({ queryKey: ["stakeholders"] });
    },
  });

  return (
    <IntegrationFormDialog
      open
      onClose={onClose}
      title="Novo Contrato"
      description="Cada signatário recebe o link para assinar pelo ClickSign."
      submitLabel="Enviar contrato"
      pending={send.isPending}
      onSubmit={() => (problem ? toast.error(problem) : send.mutate())}
    >
      <label className="relative flex h-[50px] min-w-0 cursor-pointer items-center gap-2.5 rounded-[14px] border border-dashed border-foreground/25 bg-card px-3.5 text-[14px] focus-within:border-foreground/50">
        <FileText className="size-[17px] shrink-0 text-[var(--faint)]" aria-hidden />
        <span className={file ? "min-w-0 flex-1 truncate font-medium" : "min-w-0 flex-1 truncate text-muted-foreground/80"}>{file?.name ?? "Contrato em PDF (até 10 MB)"}</span>
        <input
          type="file"
          accept="application/pdf"
          aria-label="Contrato em PDF"
          className="absolute inset-0 cursor-pointer opacity-0"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            if (f.type !== "application/pdf" && !/\.pdf$/i.test(f.name)) return void toast.error("Escolha um arquivo PDF.");
            if (f.size > MAX_BYTES) return void toast.error("O arquivo pode ter até 10 MB.");
            setFile(f);
          }}
        />
      </label>
      <SearchSelect
        name="Tipo de cadastro"
        value={kind}
        onChange={(v) => {
          setKind(v as PartyKind);
          setPartyId("");
        }}
        options={(["owner", "provider"] as const).map((k) => ({ value: k, label: PARTY_LABEL[k] }))}
      />
      <PartySelect
        kind={kind}
        value={partyId}
        parties={parties.data ?? []}
        loading={parties.isLoading}
        failed={parties.isError}
        onChange={(p) => {
          setPartyId(p.id);
          const cpf = p.doc && isValidCPF(p.doc) ? formatCPF(p.doc) : "";
          setSigners((l) => [{ ...l[0]!, name: p.name, email: p.email ?? "", cpf, phone: p.phone ? formatBRPhone(p.phone) : "" }, ...l.slice(1)]);
        }}
      />
      <HintField icon={CalendarClock} type="date" name="Prazo para assinar" hint="Prazo para assinar" value={deadline} onChange={setDeadline} />
      {signers.map((s, i) => (
        <fieldset key={s.id} className="grid min-w-0 gap-2 rounded-[14px] bg-foreground/[0.03] p-2.5">
          <legend className="sr-only">Signatário {i + 1}</legend>
          <div className="flex min-w-0 items-center justify-between gap-2 px-1">
            <span className="text-[12px] font-semibold">Signatário {i + 1}</span>
            {signers.length > 1 ? (
              <button type="button" aria-label={`Remover signatário ${i + 1}`} title="Remover" onClick={() => setSigners((l) => l.filter((x) => x.id !== s.id))} className="grid size-7 place-items-center text-muted-foreground hover:text-foreground">
                <Trash2 className="size-3.5" />
              </button>
            ) : null}
          </div>
          <HintField icon={User} name="Nome completo" hint="Nome completo" value={s.name} onChange={(v) => patch(s.id, { name: v })} maxLength={120} autoComplete="off" />
          <HintField icon={Mail} name="E-mail" hint="E-mail" value={s.email} onChange={(v) => patch(s.id, { email: v })} inputMode="email" maxLength={200} autoComplete="off" />
          <HintField icon={IdCard} name="CPF (opcional)" hint="CPF (opcional)" value={s.cpf} onChange={(v) => patch(s.id, { cpf: formatCPF(v) })} inputMode="numeric" autoComplete="off" />
          <HintField icon={Phone} name="Telefone com DDD" hint={s.auth === "whatsapp" ? "Telefone com DDD" : "Telefone com DDD (opcional)"} value={s.phone} onChange={(v) => patch(s.id, { phone: formatBRPhone(v) })} inputMode="tel" autoComplete="off" />
          <SearchSelect
            name="Como recebe o link"
            value={s.auth}
            onChange={(v) => patch(s.id, { auth: v as SignerForm["auth"] })}
            options={[
              { value: "email", label: "Recebe o link por e-mail" },
              { value: "whatsapp", label: "Recebe o link por WhatsApp" },
            ]}
          />
          <SearchSelect
            name="Assina como"
            value={s.signAs}
            onChange={(v) => patch(s.id, { signAs: v as SignerForm["signAs"] })}
            options={[
              { value: "party", label: "Assina como parte" },
              { value: "contractor", label: "Assina como contratante" },
              { value: "witness", label: "Assina como testemunha" },
            ]}
          />
        </fieldset>
      ))}
      {signers.length < 10 ? (
        <button type="button" onClick={() => setSigners((l) => [...l, newSigner()])} className="inline-flex h-9 items-center justify-center gap-1.5 text-[12.5px] font-semibold text-foreground/80 hover:text-foreground">
          <Plus className="size-3.5" /> Adicionar signatário
        </button>
      ) : null}
      <HintArea name="Mensagem" hint="Mensagem para os signatários (opcional)" value={message} onChange={setMessage} maxLength={300} />
    </IntegrationFormDialog>
  );
}
