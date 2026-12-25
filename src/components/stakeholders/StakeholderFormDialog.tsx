import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDateRow,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { DateField } from "@/components/dashboard/CalendarWindow";
import { UField, UINPUT_BARE, UROW } from "@/components/admin-pages/profile-fields";
import { CompanyFieldRow, EMPTY_COMPANY, fmtCep, type CompanyPhase } from "@/components/admin-pages/CompanySection";
import { HintField, LockedField, SearchSelect } from "@/components/onboarding/fields";
import { FOOT_BTN_PRIMARY, FOOT_BTN_SECONDARY, WINDOW_FOOT_ROW } from "@/components/ds/PropertyCover";
import { usePresence, useLiveState } from "@/hooks/usePresence";
import { PresenceAvatars } from "@/components/presence/PresenceAvatars";
import { FieldTypingBadge } from "@/components/presence/FieldTypingBadge";
import { StatusTrail } from "./owner-ui";
import { saveStakeholder } from "@/lib/stakeholders.functions";
import { normalizePixKey, type PixKeyType } from "@/lib/asaas.functions";
import { PIX_KEY_OPTIONS } from "@/lib/pix-key-options";
import { lookupStakeholderCompany } from "@/lib/company-profile.functions";
import {
  RECEITA_FIELDS,
  TAX_REGIME_LABEL,
  missingCompanyFields,
  situationChip,
  situationWord,
  type CompanyData,
  type CompanyFieldKey,
  type TaxRegime,
} from "@/lib/company-profile.shared";
import { formatBRPhone, formatCNPJ, formatCPF, isValidCPF } from "@/lib/masks";
import { isMaskedValue } from "@/lib/pii-mask";
import { TELA_CHEIA_CLASS } from "@/lib/tela-cheia";
import { cn } from "@/lib/utils";
import { type StakeholderKind } from "./constants";
import { CategoryPicker } from "./CategoryPicker";
import { AddressAutocomplete } from "./AddressAutocomplete";

export type StakeholderFormValues = {
  id: string | null;
  person_type: "pf" | "pj";
  name: string;
  trade_name: string;
  category: string;
  categories: string[];
  doc: string;
  birth_date: string;
  email: string;
  phone: string;
  cep: string;
  address: string;
  district: string;
  city: string;
  state: string;
  notes: string;
  status: "active" | "inactive";
  contract_start: string;
  contract_end: string;
  /** "É Empresa (CNPJ)": dados da empresa à parte dos dados pessoais (mockups de 01/12/2026). */
  is_company: boolean;
  company: CompanyData | null;
  /** Chave Pix de quem recebe: os pagamentos só saem para ela (24/12/2026). */
  pix_key?: string;
  pix_key_type?: PixKeyType | "";
};

export const emptyStakeholderForm: StakeholderFormValues = {
  id: null,
  person_type: "pf",
  name: "",
  trade_name: "",
  category: "outros",
  categories: [],
  doc: "",
  birth_date: "",
  email: "",
  phone: "",
  cep: "",
  address: "",
  district: "",
  city: "",
  state: "",
  notes: "",
  status: "active",
  contract_start: "",
  contract_end: "",
  is_company: false,
  company: null,
};

export function rowToStakeholderForm(row: Record<string, any>): StakeholderFormValues {
  const company =
    row.company && typeof row.company === "object" ? ({ ...EMPTY_COMPANY, ...row.company } as CompanyData) : null;
  return {
    id: row.id,
    person_type: (row.person_type as "pf" | "pj") ?? (row.doc_type === "cnpj" ? "pj" : "pf"),
    name: row.name ?? "",
    trade_name: row.trade_name ?? "",
    category: row.category ?? "outros",
    categories:
      Array.isArray(row.categories) && row.categories.length > 0
        ? (row.categories as string[])
        : row.category
          ? [row.category as string]
          : [],
    doc: row.doc ?? "",
    birth_date: row.birth_date ?? "",
    email: row.email ?? "",
    phone: row.phone ?? "",
    cep: row.cep ?? "",
    address: row.address ?? "",
    district: row.district ?? "",
    city: row.city ?? "",
    state: row.state ?? "",
    notes: row.notes ?? "",
    status: (row.status as "active" | "inactive") ?? "active",
    contract_start: row.contract_start ?? "",
    contract_end: row.contract_end ?? "",
    is_company: row.is_company === true && !!company,
    company,
    pix_key: row.pix_key ?? "",
    pix_key_type: row.pix_key_type ?? "",
  };
}

const digitsOf = (v: string) => v.replace(/\D+/g, "");
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Data no padrão "sem caixa": valor + calendário logo ao lado, só o fio embaixo (mockups de 01/12/2026). */
const UDATE = cn(UROW, "rounded-none border-x-0 border-t-0 bg-transparent px-0 shadow-none text-[14px]");

/** Mensagem de erro de um campo, logo abaixo do fio. */
function FieldError({ children }: { children?: string }) {
  return children ? <p className="mt-1 text-[11.5px] text-destructive">{children}</p> : null;
}

/** Linha do cartão de grupos: título 15px e selo à direita; abre logo abaixo. Sem ícone, legenda ou seta. */
function FormRow({
  id,
  title,
  titleExtra,
  trail,
  open,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  titleExtra?: React.ReactNode;
  trail?: React.ReactNode;
  open: boolean;
  onToggle?: () => void;
  children?: React.ReactNode;
}) {
  return (
    <div data-section={id} className="[&+&]:border-t [&+&]:border-foreground/[0.07]">
      <div
        role={onToggle ? "button" : undefined}
        tabIndex={onToggle ? 0 : undefined}
        aria-expanded={onToggle ? open : undefined}
        onClick={onToggle}
        onKeyDown={(e) => {
          if (!onToggle || (e.key !== "Enter" && e.key !== " ")) return;
          e.preventDefault();
          onToggle();
        }}
        className={cn("flex h-[62px] min-w-0 items-center gap-3", onToggle && "cursor-pointer")}
      >
        <span className="flex min-w-0 flex-1 items-center gap-3">
          <span className="truncate text-[15px] font-medium text-foreground">{title}</span>
          {titleExtra}
        </span>
        {trail}
      </div>
      {open && children ? <div className="flex flex-col gap-4 pb-[18px] pt-1">{children}</div> : null}
    </div>
  );
}

export function StakeholderFormDialog({
  kind,
  open,
  onOpenChange,
  initial,
  accountOwnerId,
  onSaved,
}: {
  kind: StakeholderKind;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initial?: StakeholderFormValues | null;
  accountOwnerId?: string | null;
  onSaved?: (id: string, isNew: boolean, form: StakeholderFormValues) => void;
}) {
  const saveFn = useServerFn(saveStakeholder);
  const lookupFn = useServerFn(lookupStakeholderCompany);

  const [form, setForm] = useState<StakeholderFormValues>(emptyStakeholderForm);
  // Fora do `form` de propósito: a presença espelha o `form` entre as pessoas da sala, e a chave não pode chegar a quem só a vê mascarada.
  const [pix, setPix] = useState<{ type: PixKeyType | ""; key: string }>({ type: "", key: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [openSection, setOpenSection] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [loadingCep, setLoadingCep] = useState(false);
  const lastCep = useRef("");

  // Empresa (CNPJ): a MESMA consulta da Receita do Perfil (regra de 02/12/2026).
  const [cnpjMasked, setCnpjMasked] = useState("");
  const [phase, setPhase] = useState<CompanyPhase>("idle");
  const [situation, setSituation] = useState("");
  const [locked, setLocked] = useState<CompanyFieldKey[]>([]);
  const token = useRef(0);

  // Presença em tempo real: só existe sala para registros já salvos (com id).
  const presence = usePresence(form.id ? `stakeholder:${form.id}` : null);
  useLiveState(presence, "form", form, (v) => setForm(v), { enabled: !!form.id });

  // Reinicia só ao abrir ou ao trocar de registro (um `initial` recriado a cada render não fecha as linhas).
  const initialKey = initial?.id ?? (initial ? "new" : "none");
  useEffect(() => {
    if (!open) return;
    const start = initial ?? emptyStakeholderForm;
    const { pix_key: startKey = "", pix_key_type: startType = "", ...shared } = start;
    setForm(shared);
    setPix({ type: startType, key: startKey });
    setErrors({});
    setOpenSection(null);
    lastCep.current = "";
    token.current++;
    if (start.is_company && start.company?.cnpj) {
      setCnpjMasked(formatCNPJ(start.company.cnpj));
      setLocked(RECEITA_FIELDS.filter((k) => String(start.company?.[k] ?? "").trim() !== ""));
      setPhase("ok");
    } else {
      setCnpjMasked("");
      setLocked([]);
      setPhase("idle");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialKey]);

  const isProvider = kind === "provider";
  const singular = isProvider ? "Prestador" : "Proprietário";
  /** Prestadores: tudo obrigatório, exceto observações. */
  const req = isProvider;

  const set = (patch: Partial<StakeholderFormValues>) => setForm((p) => ({ ...p, ...patch }));
  const clearError = (k: string) =>
    setErrors((p) => {
      if (!p[k]) return p;
      const n = { ...p };
      delete n[k];
      return n;
    });
  const company = form.company ?? EMPTY_COMPANY;
  const setCompany = <K extends keyof CompanyData>(k: K, v: CompanyData[K]) =>
    setForm((p) => ({ ...p, company: { ...(p.company ?? EMPTY_COMPANY), [k]: v } }));

  function toggleCompany(on: boolean) {
    token.current++;
    setCnpjMasked("");
    setPhase("idle");
    setLocked([]);
    setSituation("");
    clearError("company");
    set({ is_company: on, company: on ? { ...EMPTY_COMPANY } : null });
    setOpenSection(on ? "empresa" : openSection === "empresa" ? null : openSection);
  }

  function onCnpjChange(raw: string) {
    const d = digitsOf(raw).slice(0, 14);
    setCnpjMasked(formatCNPJ(d));
    clearError("company");
    if (d.length !== 14) {
      token.current++;
      if (phase !== "idle") {
        setPhase("idle");
        setLocked([]);
        set({ company: { ...EMPTY_COMPANY } });
      }
      return;
    }
    const my = ++token.current;
    setPhase("loading");
    setLocked([]);
    set({ company: { ...EMPTY_COMPANY, cnpj: d } });
    lookupFn({ data: { cnpj: d } })
      .then((r) => {
        if (my !== token.current) return;
        if (r.ok) {
          set({ company: r.data });
          setLocked(r.locked);
          setPhase("ok");
        } else {
          setSituation(r.situation ?? "");
          setPhase(
            r.code === "inactive"
              ? "inactive"
              : r.code === "not_found"
                ? "not_found"
                : r.code === "invalid"
                  ? "invalid"
                  : "unavailable",
          );
        }
      })
      .catch(() => {
        if (my === token.current) setPhase("unavailable");
      });
  }

  async function handleCep(raw: string) {
    set({ cep: raw });
    if (raw.length !== 8 || lastCep.current === raw) return;
    lastCep.current = raw;
    setLoadingCep(true);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${raw}/json/`);
      const j = await res.json();
      if (j?.erro) return;
      setForm((p) => ({
        ...p,
        address: j.logradouro || p.address,
        district: j.bairro || p.district,
        city: j.localidade || p.city,
        state: j.uf || p.state,
      }));
    } catch {
      /* silent — CEP lookup failure allows manual input */
    } finally {
      setLoadingCep(false);
    }
  }

  // Fase 48: sem permissão financeira o CPF chega mascarado do servidor; fica só para leitura e é mantido ao salvar.
  const docMasked = isMaskedValue(form.doc);
  const doc = docMasked ? "" : digitsOf(form.doc);
  const docOk = docMasked || isValidCPF(doc);
  const pixMasked = isMaskedValue(pix.key);
  const phoneOk = digitsOf(form.phone).length >= 10;
  const emailOk = EMAIL_RE.test(form.email.trim());
  const companyMissing = useMemo(
    () => (form.is_company && phase === "ok" ? missingCompanyFields(company) : []),
    [form.is_company, phase, company],
  );

  // Selos das linhas ("● Completo" / "● Faltam dados" / "● Falta endereço").
  const dadosOk = isProvider
    ? !!form.name.trim() && docOk && !!form.birth_date && form.categories.length > 0
    : !!form.name.trim() && (!doc || isValidCPF(doc));
  const contatoOk = phoneOk && emailOk;
  const enderecoOk = isProvider
    ? digitsOf(form.cep).length === 8 &&
      !!form.address.trim() &&
      !!form.district.trim() &&
      !!form.city.trim() &&
      form.state.trim().length === 2
    : !!form.city.trim();
  const empresaOk = form.is_company && phase === "ok" && companyMissing.length === 0;
  const ok = (t: string) => <StatusTrail tone="ok">{t}</StatusTrail>;
  const at = (t: string) => <StatusTrail tone="at">{t}</StatusTrail>;

  async function submit() {
    const errs: Record<string, string> = {};
    if (!form.name.trim()) errs.name = "Nome obrigatório";
    if (doc && !isValidCPF(doc)) errs.doc = "CPF inválido";
    if (form.email.trim() && !emailOk) errs.email = "E-mail inválido";
    if (isProvider) {
      if (!doc && !docMasked) errs.doc = "CPF obrigatório";
      if (!form.birth_date) errs.birth_date = "Data de nascimento obrigatória";
      if (form.categories.length === 0) errs.category = "Selecione ao menos uma categoria";
      if (!phoneOk) errs.phone = "Telefone obrigatório";
      if (!form.email.trim()) errs.email = "E-mail obrigatório";
      if (digitsOf(form.cep).length !== 8) errs.cep = "CEP obrigatório";
      if (!form.address.trim()) errs.address = "Logradouro obrigatório";
      if (!form.district.trim()) errs.district = "Bairro obrigatório";
      if (!form.city.trim()) errs.city = "Cidade obrigatória";
      if (form.state.trim().length !== 2) errs.state = "Estado obrigatório";
    }
    if (form.is_company && !empresaOk) {
      errs.company =
        phase === "ok" ? "Preencha todos os dados da empresa." : "Informe um CNPJ ativo na Receita Federal.";
    }

    const pixKey = pix.key.trim();
    if (pixKey && !pixMasked) {
      if (!pix.type) errs.pix = "Escolha o tipo da chave Pix.";
      else if (!normalizePixKey(pix.type, pixKey)) errs.pix = "A chave Pix não combina com o tipo escolhido.";
      else if (pix.type === "CPF" && !docMasked && digitsOf(pixKey) !== doc) errs.pix = "A chave Pix do tipo CPF precisa ser o CPF desta ficha.";
    }

    setErrors(errs);
    const keys = Object.keys(errs);
    if (keys.length) {
      // Abre a linha do primeiro campo com erro (senão a mensagem fica escondida).
      const SECTION: Record<string, string> = {
        name: "dados",
        doc: "dados",
        birth_date: "dados",
        category: "dados",
        phone: isProvider ? "contato" : "dados",
        email: isProvider ? "contato" : "dados",
        company: "empresa",
        pix: "pagamento",
        cep: "endereco",
        address: "endereco",
        district: "endereco",
        city: "endereco",
        state: "endereco",
      };
      const first = keys[0]!;
      setOpenSection(SECTION[first] ?? "dados");
      toast.error(errs[first] ?? "Preencha todos os campos obrigatórios.");
      requestAnimationFrame(() => {
        document
          .querySelector<HTMLElement>(`[data-field="${first}"]`)
          ?.scrollIntoView({ block: "center", behavior: "smooth" });
      });
      return;
    }

    setSaving(true);
    try {
      const res = await saveFn({
        data: {
          kind,
          accountOwnerId,
          id: form.id ?? undefined,
          person_type: "pf",
          doc_type: "cpf",
          name: form.name.trim(),
          trade_name: form.trade_name.trim() || null,
          category: isProvider ? (form.categories[0] ?? "outros") : null,
          categories: isProvider ? form.categories : undefined,
          doc: docMasked ? form.doc : doc || null,
          birth_date: form.birth_date || null,
          email: form.email.trim() || null,
          phone: digitsOf(form.phone) || null,
          cep: digitsOf(form.cep) || null,
          address: form.address.trim() || null,
          district: form.district.trim() || null,
          city: form.city.trim() || null,
          state: form.state.trim().toUpperCase() || null,
          notes: form.notes.trim() || null,
          status: form.status,
          contract_start: form.contract_start || null,
          contract_end: form.contract_end || null,
          is_company: form.is_company,
          company: form.is_company ? company : null,
          ...(pixMasked ? {} : { pix_key: pixKey, pix_key_type: pixKey ? pix.type || null : null }),
        },
      });
      toast.success(form.id ? "Cadastro atualizado." : `Cadastro de ${singular.toLowerCase()} criado.`);
      onOpenChange(false);
      onSaved?.(res.id as string, !form.id, form);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  const toggle = (id: string) => setOpenSection(openSection === id ? null : id);

  /** Campo de texto "sem caixa" com presença (quem mais está digitando). */
  const text = (p: {
    k: "name" | "email" | "district" | "city" | "state";
    label: string;
    required?: boolean;
    placeholder?: string;
    maxLength?: number;
    readOnly?: boolean;
    inputMode?: "email" | "text";
    transform?: (v: string) => string;
  }) => (
    <div data-field={p.k} className="min-w-0">
      <UField label={p.label} required={p.required}>
        <div className={UROW}>
          <input
            value={form[p.k]}
            maxLength={p.maxLength ?? 160}
            placeholder={p.placeholder}
            readOnly={p.readOnly}
            inputMode={p.inputMode}
            aria-label={p.label}
            onChange={(e) => {
              const v = p.transform ? p.transform(e.target.value) : e.target.value;
              set({ [p.k]: v } as Partial<StakeholderFormValues>);
              clearError(p.k);
              presence.broadcastTyping(p.k, v);
            }}
            onBlur={() => presence.broadcastFieldBlur(p.k)}
            className={UINPUT_BARE}
          />
        </div>
      </UField>
      <FieldError>{errors[p.k]}</FieldError>
      <FieldTypingBadge typing={presence.typing[p.k]} />
    </div>
  );

  const phoneField = (
    <div data-field="phone" className="min-w-0">
      <UField label="Telefone / WhatsApp" required={req}>
        <div className={UROW}>
          <input
            value={formatBRPhone(form.phone)}
            inputMode="tel"
            placeholder="(00) 00000-0000"
            aria-label="Telefone / WhatsApp"
            onChange={(e) => {
              const v = digitsOf(e.target.value).slice(0, 11);
              set({ phone: v });
              clearError("phone");
              presence.broadcastTyping("phone", v);
            }}
            onBlur={() => presence.broadcastFieldBlur("phone")}
            className={UINPUT_BARE}
          />
        </div>
      </UField>
      <FieldError>{errors.phone}</FieldError>
      <FieldTypingBadge typing={presence.typing["phone"]} />
    </div>
  );
  const emailField = text({
    k: "email",
    label: "E-mail",
    required: req,
    placeholder: "email@exemplo.com",
    maxLength: 200,
    inputMode: "email",
    transform: (v) => v.replace(/\s+/g, "").toLowerCase(),
  });

  const dadosFields = (
    <>
      {text({ k: "name", label: "Nome completo", required: true, placeholder: `Nome do ${singular.toLowerCase()}` })}
      <div data-field="doc" className="min-w-0">
        <UField label="CPF" required={req}>
          <div className={UROW}>
            <input
              value={docMasked ? form.doc : formatCPF(form.doc)}
              readOnly={docMasked}
              title={docMasked ? "Você não tem permissão para ver ou alterar o CPF completo." : undefined}
              inputMode="numeric"
              placeholder="000.000.000-00"
              aria-label="CPF"
              onChange={(e) => {
                const v = digitsOf(e.target.value).slice(0, 11);
                set({ doc: v });
                clearError("doc");
                presence.broadcastTyping("doc", v);
              }}
              onBlur={() => {
                presence.broadcastFieldBlur("doc");
                if (doc && !isValidCPF(doc))
                  setErrors((p) => ({ ...p, doc: doc.length === 11 ? "CPF inválido" : "CPF incompleto" }));
              }}
              className={UINPUT_BARE}
            />
          </div>
        </UField>
        <FieldError>{errors.doc}</FieldError>
        <FieldTypingBadge typing={presence.typing["doc"]} />
      </div>
      <div data-field="birth_date" className="min-w-0">
        <UField label="Data de nascimento" required={req}>
          <DateField
            value={form.birth_date}
            title="Escolher Nascimento"
            max={new Date().toISOString().slice(0, 10)}
            placeholder="dd/mm/aaaa"
            onChange={(v) => {
              set({ birth_date: v });
              clearError("birth_date");
            }}
            className={UDATE}
          />
        </UField>
        <FieldError>{errors.birth_date}</FieldError>
      </div>
      {isProvider ? (
        <div data-field="category" className="min-w-0">
          <CategoryPicker
            value={form.categories}
            error={errors.category}
            onChange={(next) => {
              set({ categories: next });
              clearError("category");
            }}
          />
        </div>
      ) : (
        <>
          {phoneField}
          {emailField}
        </>
      )}
    </>
  );

  const pixLabel = PIX_KEY_OPTIONS.find((o) => o.value === pix.type)?.label;
  const pagamentoFields = (
    <div data-field="pix" className="flex min-w-0 flex-col gap-3">
      {pixMasked ? (
        <LockedField value={[pixLabel, pix.key].filter(Boolean).join(" · ")} title="Você não tem permissão para ver ou alterar a chave Pix." />
      ) : (
        <>
          <SearchSelect
            name="Tipo da chave Pix"
            value={pix.type}
            onChange={(v) => {
              setPix({ type: v as PixKeyType, key: "" });
              clearError("pix");
            }}
            // O CNPJ não entra: o pagamento por CNPJ é conferido com o documento da ficha, que aqui é sempre o CPF.
            options={PIX_KEY_OPTIONS.filter((o) => o.value !== "CNPJ" || pix.type === "CNPJ")}
          />
          <HintField
            name="Chave Pix"
            hint="Chave Pix"
            value={pix.key}
            error={!!errors.pix}
            maxLength={140}
            autoComplete="off"
            onChange={(key) => {
              setPix((p) => ({ ...p, key }));
              clearError("pix");
            }}
          />
        </>
      )}
      <FieldError>{errors.pix}</FieldError>
    </div>
  );

  const contratoFields = (
    <>
      <UField label="Situação">
        <div className={UROW}>
          <Select value={form.status} onValueChange={(v) => set({ status: v as "active" | "inactive" })}>
            <SelectTrigger className="h-full w-auto gap-1.5 border-0 bg-transparent px-0 text-[14px] shadow-none focus:ring-0 focus:ring-offset-0">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="rounded-[8px]">
              <SelectItem value="active">Ativo</SelectItem>
              <SelectItem value="inactive">Inativo</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </UField>
      <UField label="Início do contrato">
        <DateField
          value={form.contract_start}
          title="Escolher Início do contrato"
          placeholder="Selecionar data"
          clearable
          onChange={(v) => set({ contract_start: v })}
          className={UDATE}
        />
      </UField>
      <div className="min-w-0">
        <UField label="Fim do contrato">
          <DateField
            value={form.contract_end}
            title="Escolher Fim do contrato"
            placeholder="Sem data final"
            clearable
            onChange={(v) => set({ contract_end: v })}
            className={UDATE}
          />
        </UField>
        <p className="mt-3 text-[12px] text-muted-foreground">
          Sem data final, o contrato vale por tempo indeterminado.
        </p>
      </div>
    </>
  );

  const enderecoFields = (
    <>
      <div data-field="address" className="min-w-0">
        <AddressAutocomplete
          label="Logradouro"
          required={req}
          value={form.address}
          error={errors.address}
          cityHint={[form.city, form.state].filter(Boolean).join(" ")}
          onChange={(v) => {
            set({ address: v });
            clearError("address");
          }}
          onPick={(sug) => {
            setForm((p) => ({
              ...p,
              address: sug.address || p.address,
              district: sug.district || p.district,
              city: sug.city || p.city,
              state: sug.state || p.state,
              cep: sug.cep ? digitsOf(sug.cep) : p.cep,
            }));
            setErrors((p) => {
              const n = { ...p };
              for (const k of ["address", "district", "city", "state", "cep"]) delete n[k];
              return n;
            });
          }}
        />
      </div>
      <div className="grid grid-cols-2 gap-4 [&>*]:min-w-0">
        <div data-field="cep">
          <UField label="CEP" required={req}>
            <div className={UROW}>
              <input
                value={fmtCep(form.cep)}
                inputMode="numeric"
                placeholder="00000-000"
                aria-label="CEP"
                onChange={(e) => {
                  clearError("cep");
                  void handleCep(digitsOf(e.target.value).slice(0, 8));
                }}
                className={UINPUT_BARE}
              />
              {loadingCep && <Loader2 className="size-3.5 shrink-0 animate-spin text-muted-foreground" />}
            </div>
          </UField>
          <FieldError>{errors.cep}</FieldError>
        </div>
        {text({ k: "district", label: "Bairro", required: req, readOnly: true, maxLength: 120 })}
        {text({ k: "city", label: "Cidade", required: req, readOnly: true, maxLength: 120 })}
        {text({ k: "state", label: "Estado", required: req, readOnly: true, maxLength: 2 })}
      </div>
    </>
  );

  const notesField = (
    <UField label="Observações (opcional)">
      <textarea
        rows={3}
        maxLength={4000}
        value={form.notes}
        placeholder={`Observações sobre o ${singular.toLowerCase()}...`}
        aria-label="Observações"
        onChange={(e) => {
          set({ notes: e.target.value });
          presence.broadcastTyping("notes", e.target.value);
        }}
        onBlur={() => presence.broadcastFieldBlur("notes")}
        className="mt-1.5 block min-h-[72px] w-full resize-y border-0 border-b border-foreground/[0.07] bg-transparent p-0 pb-2 text-[14px] leading-[1.45] text-foreground outline-none placeholder:text-[var(--faint)] focus:border-foreground/40"
      />
    </UField>
  );

  // Erro da consulta do CNPJ (mesmas mensagens do Perfil).
  const cnpjNote =
    phase === "inactive"
      ? `Este CNPJ está ${situationWord(situation)} na Receita Federal. Informe um CNPJ ativo.`
      : phase === "not_found"
        ? "CNPJ não encontrado na Receita Federal. Confira os números."
        : phase === "invalid"
          ? "CNPJ inválido. Confira os números."
          : phase === "unavailable"
            ? "Não conseguimos consultar a Receita Federal agora. Os dados só entram pela consulta."
            : null;

  const row = (k: CompanyFieldKey, label: string, extra?: Partial<Parameters<typeof CompanyFieldRow>[0]>) => (
    <CompanyFieldRow
      phase={phase}
      locked={locked}
      label={label}
      k={k}
      value={String(company[k] ?? "")}
      onChange={(v) => setCompany(k, v as never)}
      {...extra}
    />
  );

  const empresaFields = (
    <>
      <div data-field="company" className="min-w-0">
        <UField label="CNPJ" required>
          {phase === "ok" ? (
            <div aria-disabled="true" className={`${UROW} cursor-not-allowed text-muted-foreground`}>
              <span className="min-w-0 flex-1 truncate">{formatCNPJ(company.cnpj)}</span>
              <span className="rounded-full bg-[rgba(127,183,154,0.16)] px-2 py-[3px] text-[10.5px] font-bold uppercase tracking-[0.04em] text-success">
                Ativa
              </span>
            </div>
          ) : (
            <div className={UROW}>
              <input
                value={cnpjMasked}
                onChange={(e) => onCnpjChange(e.target.value)}
                inputMode="numeric"
                placeholder="00.000.000/0000-00"
                className={UINPUT_BARE}
                aria-label="CNPJ"
                disabled={phase === "loading"}
              />
              {phase === "loading" ? (
                <span className="flex shrink-0 items-center gap-1.5 text-[11.5px] text-muted-foreground">
                  <Loader2 className="size-3.5 animate-spin" /> Consultando a Receita…
                </span>
              ) : phase === "inactive" ? (
                <span className="shrink-0 rounded-full bg-destructive/15 px-2 py-[3px] text-[10.5px] font-bold uppercase tracking-[0.04em] text-destructive">
                  {situationChip(situation)}
                </span>
              ) : phase === "unavailable" ? (
                <button
                  type="button"
                  onClick={() => onCnpjChange(cnpjMasked)}
                  className="shrink-0 rounded-full bg-warning/15 px-2 py-[3px] text-[10.5px] font-bold uppercase tracking-[0.04em] text-warning hover:bg-warning/25 transition-colors"
                >
                  Tentar de novo
                </button>
              ) : null}
            </div>
          )}
        </UField>
        {cnpjNote ? <p className="mt-1 text-[11.5px] text-destructive">{cnpjNote}</p> : null}
        <FieldError>{errors.company}</FieldError>
      </div>
      {row("legalName", "Razão social", { maxLength: 160 })}
      {row("tradeName", "Nome fantasia", { maxLength: 120 })}
      {row("email", "E-mail", { inputMode: "email", maxLength: 160, placeholder: "contato@empresa.com.br" })}
      {row("phone", "Telefone", {
        inputMode: "tel",
        placeholder: "(11) 3000-0000",
        format: (v) => formatBRPhone(v),
        onChange: (v) => setCompany("phone", digitsOf(v).slice(0, 11)),
      })}
      {row("cep", "CEP", {
        inputMode: "numeric",
        placeholder: "00000-000",
        format: fmtCep,
        onChange: (v) => setCompany("cep", digitsOf(v).slice(0, 8)),
      })}
      {row("street", "Rua", { maxLength: 160 })}
      {row("number", "Nº", { maxLength: 20 })}
      {row("city", "Cidade", { maxLength: 80 })}
      {row("state", "UF", {
        maxLength: 2,
        placeholder: "PR",
        onChange: (v) => setCompany("state", v.toUpperCase().slice(0, 2)),
      })}
      {/* A Receita não informa a inscrição municipal: é o único campo sempre aberto. */}
      <UField label="Inscrição municipal" required>
        {phase === "ok" ? (
          <div className={UROW}>
            <input
              value={company.municipalRegistration}
              onChange={(e) => setCompany("municipalRegistration", digitsOf(e.target.value).slice(0, 20))}
              inputMode="numeric"
              placeholder="Somente números — não consta na Receita"
              className={UINPUT_BARE}
              aria-label="Inscrição municipal"
            />
          </div>
        ) : (
          <div aria-disabled="true" className={`${UROW} text-[var(--faint)]`}>
            —
          </div>
        )}
      </UField>
      {row("taxRegime", "Regime tributário", {
        format: (v) => TAX_REGIME_LABEL[v as TaxRegime] ?? v,
        children: (
          <SearchableSelect<TaxRegime | "">
            value={company.taxRegime}
            onChange={(v) => setCompany("taxRegime", v)}
            className={UINPUT_BARE}
            aria-label="Regime tributário"
            placeholder="Selecione…"
            options={[
              { value: "", label: "Não informado" },
              ...(Object.keys(TAX_REGIME_LABEL) as TaxRegime[])
                .filter((r) => r !== "simples_nacional" && r !== "mei")
                .map((r) => ({ value: r, label: TAX_REGIME_LABEL[r] })),
            ]}
          />
        ),
      })}
    </>
  );

  const title = form.id ? `Editar ${singular}` : `Novo ${singular}`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Mockups de 01/12/2026 (Editar/Novo Proprietário e Prestador): tela cheia no celular, um cartão só com as
          linhas (título à esquerda, selo à direita) que abrem logo abaixo, e o rodapé Cancelar | Salvar. */}
      <DialogContent
        className={cn("w-[min(94vw,560px)] max-w-none gap-0 p-0 sm:max-w-[560px] sm:p-0", TELA_CHEIA_CLASS)}
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader className="space-y-0 px-5 pb-1 pt-5 text-left">
          <DialogDateRow />
          <div className="flex min-w-0 items-center gap-3">
            <DialogTitle className="min-w-0 flex-1 truncate font-display text-[18px] font-bold leading-7 tracking-[-0.02em]">
              {title}
            </DialogTitle>
            <PresenceAvatars users={presence.users} />
          </div>
          <DialogDescription className="sr-only">{title}</DialogDescription>
        </DialogHeader>

        <div className="px-5 pb-5 pt-4 max-md:p-0">
          <div className="ds-3d rounded-[14px] bg-card px-[14px]">
            <FormRow
              id="dados"
              title="Dados pessoais"
              trail={dadosOk ? ok("Completo") : at("Faltam dados")}
              open={openSection === "dados"}
              onToggle={() => toggle("dados")}
            >
              {dadosFields}
            </FormRow>

            <FormRow
              id="empresa"
              title="É Empresa (CNPJ)"
              titleExtra={
                <span onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} className="flex">
                  <Switch checked={form.is_company} onCheckedChange={toggleCompany} aria-label="É Empresa (CNPJ)" />
                </span>
              }
              trail={form.is_company ? (empresaOk ? ok("Completo") : at("Faltam dados")) : undefined}
              open={form.is_company && openSection === "empresa"}
              onToggle={form.is_company ? () => toggle("empresa") : undefined}
            >
              {empresaFields}
            </FormRow>

            <FormRow
              id="contrato"
              title={isProvider ? "Situação contratual" : "Contrato"}
              trail={ok("Completo")}
              open={openSection === "contrato"}
              onToggle={() => toggle("contrato")}
            >
              {contratoFields}
            </FormRow>

            {isProvider && (
              <FormRow
                id="contato"
                title="Contato"
                trail={contatoOk ? ok("Completo") : at("Faltam dados")}
                open={openSection === "contato"}
                onToggle={() => toggle("contato")}
              >
                {phoneField}
                {emailField}
              </FormRow>
            )}

            <FormRow
              id="pagamento"
              title="Chave Pix"
              trail={pix.key.trim() ? ok("Cadastrada") : undefined}
              open={openSection === "pagamento"}
              onToggle={() => toggle("pagamento")}
            >
              {pagamentoFields}
            </FormRow>

            <FormRow
              id="endereco"
              title="Endereço"
              trail={enderecoOk ? ok("Completo") : at("Falta endereço")}
              open={openSection === "endereco"}
              onToggle={() => toggle("endereco")}
            >
              {enderecoFields}
            </FormRow>

            <FormRow
              id="extras"
              title={isProvider ? "Extras" : "Observações"}
              open={openSection === "extras"}
              onToggle={() => toggle("extras")}
            >
              {notesField}
            </FormRow>
          </div>
        </div>

        <div data-window-foot className={WINDOW_FOOT_ROW}>
          <button type="button" onClick={() => onOpenChange(false)} className={FOOT_BTN_SECONDARY}>
            Cancelar
          </button>
          <button type="button" onClick={submit} disabled={saving || phase === "loading"} className={FOOT_BTN_PRIMARY}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : null}
            Salvar
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
