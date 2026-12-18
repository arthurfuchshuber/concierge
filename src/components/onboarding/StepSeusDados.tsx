import * as React from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Building2, Calendar, IdCard, Loader2, Mail, Phone, RefreshCw, User } from "lucide-react";
import { toast } from "sonner";
import { HintField, LockedField, MiniSwitch, ReadonlyRows, SelectField } from "@/components/onboarding/fields";
import { PrimaryButton } from "@/components/onboarding/ui";
import { InfoTitle } from "@/components/ds/InfoTitle";
import { getMyProfile, setMissingCpf, updateMyProfile } from "@/lib/profile.functions";
import { getMyCompany, lookupMyCompany, saveMyCompany, setMyCompanyChoice } from "@/lib/company-profile.functions";
import { TAX_REGIME_LABEL, type CompanyFieldKey, type CompanyLookupResult, type TaxRegime } from "@/lib/company-profile.shared";
import { formatBRPhone, formatCNPJ, formatCPF, isValidCPF, isValidEmail, onlyDigits } from "@/lib/masks";
import { friendlyErrorMessage } from "@/lib/friendly-error";
import { cn } from "@/lib/utils";

/**
 * ETAPA 1 · SEUS DADOS (board 3.1 a 3.8; espelho do Meu Perfil). Pessoa física obrigatória (nome, CPF, nascimento,
 * telefone; o e-mail do login vem travado). "Sou Empresa (CNPJ)" abre a empresa: o CNPJ é consultado sozinho na
 * Receita Federal ao completar os 14 dígitos; o que a Receita devolve entra travado; CNPJ inativo não avança e,
 * com a Receita fora do ar, não há plano B (os dados da empresa só vêm da Receita).
 */

const COUNTRIES = [
  { value: "BR", label: "+55" },
  { value: "PT", label: "+351" },
  { value: "US", label: "+1" },
  { value: "AR", label: "+54" },
  { value: "UY", label: "+598" },
  { value: "PY", label: "+595" },
  { value: "CL", label: "+56" },
  { value: "ES", label: "+34" },
];

const fmtDate = (v: string) => {
  const d = onlyDigits(v).slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
};
const isoFromBr = (v: string): string | null => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(v);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.getUTCDate() !== Number(m[1]) || d > new Date() || Number(m[3]) < 1900) return null;
  return iso;
};
const brFromIso = (v: string | null | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
};
const fmtCep = (v: string) => {
  const d = onlyDigits(v);
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : v;
};

type Lookup =
  | { phase: "idle" }
  | { phase: "validating" }
  | { phase: "error"; message: string }
  | { phase: "offline" }
  | { phase: "ok"; result: Extract<CompanyLookupResult, { ok: true }> };

const LOOKUP_ERROR: Record<string, string> = {
  invalid: "Confira o número do CNPJ: ele não existe.",
  not_found: "Não encontramos este CNPJ na Receita Federal.",
  inactive: "Este CNPJ não está ativo na Receita Federal.",
  in_use: "Este CNPJ já está em uso em outra conta.",
};

export function StepSeusDados({ email, onDone }: { email: string; onDone: () => void }) {
  const qc = useQueryClient();
  const profileFn = useServerFn(getMyProfile);
  const companyFn = useServerFn(getMyCompany);
  const lookupFn = useServerFn(lookupMyCompany);
  const updateFn = useServerFn(updateMyProfile);
  const cpfFn = useServerFn(setMissingCpf);
  const choiceFn = useServerFn(setMyCompanyChoice);
  const saveCompanyFn = useServerFn(saveMyCompany);

  const profile = useQuery({ queryKey: ["onb-profile"], queryFn: () => profileFn({ data: {} }), staleTime: 60_000 });
  const company = useQuery({ queryKey: ["onb-company"], queryFn: () => companyFn({ data: {} }), staleTime: 60_000 });

  const [name, setName] = React.useState("");
  const [cpf, setCpf] = React.useState("");
  const [birth, setBirth] = React.useState("");
  const [country, setCountry] = React.useState("BR");
  const [phone, setPhone] = React.useState("");
  const [isCompany, setIsCompany] = React.useState(false);
  const [cnpj, setCnpj] = React.useState("");
  const [lookup, setLookup] = React.useState<Lookup>({ phase: "idle" });
  const [tradeName, setTradeName] = React.useState("");
  const [cEmail, setCEmail] = React.useState("");
  const [cPhone, setCPhone] = React.useState("");
  const [municipal, setMunicipal] = React.useState("");
  const [regime, setRegime] = React.useState<TaxRegime | "">("");
  const [busy, setBusy] = React.useState(false);
  const loaded = React.useRef(false);

  // Preenche com o que já existe (o sistema reabre no passo em que a pessoa parou).
  React.useEffect(() => {
    if (loaded.current || !profile.data || !company.data) return;
    loaded.current = true;
    const p = profile.data.profile;
    setName(p?.full_name ?? "");
    setCpf(formatCPF(p?.cpf ?? ""));
    setBirth(brFromIso(p?.birth_date));
    setCountry(p?.phone_country || "BR");
    setPhone(p?.phone_country && p.phone_country !== "BR" ? (p?.phone ?? "") : formatBRPhone(p?.phone ?? ""));
    const c = company.data;
    if (c.isCompany) setIsCompany(true);
    if (c.company?.cnpj) {
      setCnpj(formatCNPJ(c.company.cnpj));
      setTradeName(c.company.tradeName);
      setCEmail(c.company.email);
      setCPhone(formatBRPhone(c.company.phone));
      setMunicipal(c.company.municipalRegistration);
      setRegime(c.company.taxRegime);
    }
  }, [profile.data, company.data]);

  const cpfLocked = onlyDigits(profile.data?.profile?.cpf ?? "").length === 11;
  const cnpjLocked = !!company.data?.company?.cnpj;

  // Consulta automática na Receita ao completar os 14 dígitos (sem botão).
  const cnpjDigits = onlyDigits(cnpj);
  const runLookup = React.useCallback(async (digits: string) => {
    setLookup({ phase: "validating" });
    try {
      const r = await lookupFn({ data: { cnpj: digits } });
      if (r.ok) {
        setLookup({ phase: "ok", result: r });
        setTradeName((v) => v || r.data.tradeName);
        setCEmail((v) => (r.locked.includes("email") ? r.data.email : v || r.data.email));
        setCPhone((v) => (r.locked.includes("phone") ? formatBRPhone(r.data.phone) : v || formatBRPhone(r.data.phone)));
        if (r.locked.includes("taxRegime")) setRegime(r.data.taxRegime);
      } else if (r.code === "unavailable") setLookup({ phase: "offline" });
      else setLookup({ phase: "error", message: LOOKUP_ERROR[r.code] ?? LOOKUP_ERROR.invalid });
    } catch {
      setLookup({ phase: "offline" });
    }
  }, [lookupFn]);
  React.useEffect(() => {
    if (!isCompany) return;
    if (cnpjDigits.length === 14) void runLookup(cnpjDigits);
    else setLookup({ phase: "idle" });
  }, [isCompany, cnpjDigits, runLookup]);

  const ok = lookup.phase === "ok" ? lookup.result : null;
  const locked = (k: CompanyFieldKey) => !!ok?.locked.includes(k);
  const needTrade = !!ok && !ok.data.tradeName;
  const needEmail = !!ok && !locked("email");
  const needPhone = !!ok && !locked("phone");
  const needRegime = !!ok && !locked("taxRegime");

  const birthIso = isoFromBr(birth);
  const phoneOk = country === "BR" ? onlyDigits(phone).length >= 10 : onlyDigits(phone).length >= 6;
  const personalOk = name.trim().length >= 3 && (cpfLocked || isValidCPF(cpf)) && !!birthIso && phoneOk;
  const companyOk =
    !isCompany ||
    (!!ok &&
      (!needTrade || tradeName.trim().length > 0) &&
      (!needEmail || isValidEmail(cEmail)) &&
      (!needPhone || onlyDigits(cPhone).length >= 10) &&
      (!needRegime || !!regime));
  const canContinue = personalOk && companyOk && !busy;

  async function submit() {
    if (!canContinue || !birthIso) return;
    setBusy(true);
    try {
      await updateFn({
        data: {
          full_name: name.trim(),
          birth_date: birthIso,
          phone: onlyDigits(phone),
          phone_country: country,
        },
      });
      if (!cpfLocked) await cpfFn({ data: { cpf: onlyDigits(cpf) } });
      if (!cnpjLocked) await choiceFn({ data: { isCompany } });
      if (isCompany && ok) {
        await saveCompanyFn({
          data: {
            cnpj: cnpjDigits,
            tradeName: tradeName.trim(),
            email: cEmail.trim(),
            phone: onlyDigits(cPhone),
            cep: ok.data.cep,
            street: ok.data.street,
            number: ok.data.number,
            city: ok.data.city,
            state: ok.data.state,
            taxRegime: (regime || null) as TaxRegime | null,
            municipalRegistration: onlyDigits(municipal),
          },
        });
      }
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["onb-profile"] }),
        qc.invalidateQueries({ queryKey: ["onb-company"] }),
        qc.invalidateQueries({ queryKey: ["my-profile"] }),
      ]);
      onDone();
    } catch (e) {
      toast.error(friendlyErrorMessage(e, "Não conseguimos salvar seus dados agora. Tente de novo."));
    } finally {
      setBusy(false);
    }
  }

  if (profile.isLoading || company.isLoading) {
    return (
      <div className="grid place-items-center py-16">
        <Loader2 className="size-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const cnpjField = (
    <div className="relative">
      {cnpjLocked ? (
        <LockedField icon={IdCard} value={formatCNPJ(cnpj)} title="Alteração apenas via suporte." />
      ) : (
        <HintField
          icon={IdCard}
          hint="Insira seu CNPJ"
          name="CNPJ"
          value={cnpj}
          onChange={(v) => setCnpj(formatCNPJ(v))}
          inputMode="numeric"
          maxLength={18}
          error={lookup.phase === "error"}
          right={lookup.phase === "validating" ? <Loader2 className="size-4 shrink-0 animate-spin text-accent" aria-hidden /> : undefined}
        />
      )}
    </div>
  );

  const companyTile = (
    <button
      type="button"
      disabled={cnpjLocked}
      aria-pressed={isCompany}
      onClick={() => setIsCompany((v) => !v)}
      className={cn(
        "flex h-[50px] w-full min-w-0 items-center gap-2.5 rounded-[14px] border px-3.5 text-left",
        "bg-[linear-gradient(135deg,color-mix(in_oklab,var(--accent)_7%,var(--card)),var(--card))]",
        isCompany ? "border-solid border-accent/35" : "border-dashed border-accent/35",
      )}
    >
      <Building2 className="size-[17px] shrink-0 text-accent" aria-hidden />
      <span className="min-w-0 flex-1 truncate text-[14px] font-bold">Sou Empresa (CNPJ)</span>
      <MiniSwitch on={isCompany} />
    </button>
  );

  return (
    <>
      <InfoTitle
        title="Seus Dados"
        info="Informe seus dados pessoais. Se você for uma empresa, ligue a chave e preencha o CNPJ; os dados da empresa vêm da Receita Federal."
        raw
      />
      <div className="grid gap-3">
        <HintField icon={User} hint="Insira seu nome completo" name="Nome completo" value={name} onChange={setName} autoComplete="name" maxLength={120} />
        <div className="grid gap-3 md:grid-cols-2">
          {cpfLocked ? (
            <LockedField icon={IdCard} value={formatCPF(cpf)} title="Alteração apenas via suporte." />
          ) : (
            <HintField
              icon={IdCard}
              hint="Insira seu CPF"
              name="CPF"
              value={cpf}
              onChange={(v) => setCpf(formatCPF(v))}
              inputMode="numeric"
              maxLength={14}
              error={onlyDigits(cpf).length === 11 && !isValidCPF(cpf)}
            />
          )}
          <HintField
            icon={Calendar}
            hint="Insira sua data de nascimento"
            name="Data de nascimento"
            value={birth}
            onChange={(v) => setBirth(fmtDate(v))}
            inputMode="numeric"
            maxLength={10}
            autoComplete="bday"
            error={birth.length === 10 && !birthIso}
          />
        </div>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-2.5">
            <SelectField name="País do telefone" value={country} onChange={setCountry} options={COUNTRIES} />
            <HintField
              icon={Phone}
              hint="Insira seu telefone"
              name="Telefone"
              value={phone}
              onChange={(v) => setPhone(country === "BR" ? formatBRPhone(v) : v.replace(/[^\d\s-]/g, "").slice(0, 20))}
              inputMode="tel"
              autoComplete="tel-national"
            />
          </div>
          <LockedField icon={Mail} value={email} title="E-mail do login." />
        </div>
      </div>

      <div className="h-px bg-foreground/[0.08]" />

      <div className="grid gap-3">
        {isCompany ? (
          <div className="grid gap-3 md:grid-cols-2">
            {companyTile}
            {cnpjField}
          </div>
        ) : (
          companyTile
        )}
        {isCompany && lookup.phase === "validating" ? (
          <p className="text-center text-[12.5px] text-muted-foreground">Consultando a Receita Federal…</p>
        ) : null}
        {isCompany && lookup.phase === "error" ? (
          <p role="alert" className="-mt-1 text-[13px] font-medium leading-[1.45] text-destructive">
            {lookup.message}
          </p>
        ) : null}
        {isCompany && lookup.phase === "offline" ? (
          <div role="alert" className="relative grid gap-1 rounded-[14px] bg-warning/10 px-4 py-3 text-[13px] leading-[1.45] md:pr-36">
            <span className="flex items-center gap-2 font-bold text-warning">
              <AlertTriangle className="size-4 shrink-0" />
              Não conseguimos consultar a Receita Federal.
            </span>
            <span className="text-foreground/80">
              Os dados da empresa só podem vir da Receita. Tente de novo em instantes, ou desligue a chave e cadastre a empresa depois no seu Perfil.
            </span>
            <button
              type="button"
              onClick={() => void runLookup(cnpjDigits)}
              className="mt-1 inline-flex w-fit items-center gap-1.5 text-[12.5px] font-bold text-accent md:absolute md:right-4 md:top-3 md:mt-0"
            >
              <RefreshCw className="size-3.5" />
              Tentar de novo
            </button>
          </div>
        ) : null}
        {isCompany && ok ? (
          <>
            <ReadonlyRows
              rows={
                [
                  ["Razão social", ok.data.legalName],
                  ...(ok.data.tradeName ? ([["Nome fantasia", ok.data.tradeName]] as Array<[string, string]>) : []),
                  ...(locked("email") ? ([["E-mail", ok.data.email]] as Array<[string, string]>) : []),
                  ...(locked("phone") ? ([["Telefone", formatBRPhone(ok.data.phone)]] as Array<[string, string]>) : []),
                  ["Endereço", [ok.data.street, ok.data.number].filter(Boolean).join(", ")],
                  ["Cidade", [ok.data.city, ok.data.state, fmtCep(ok.data.cep)].filter(Boolean).join(" · ")],
                  ...(locked("taxRegime") && ok.data.taxRegime
                    ? ([["Regime tributário", TAX_REGIME_LABEL[ok.data.taxRegime as TaxRegime]]] as Array<[string, string]>)
                    : []),
                ] as Array<[string, string]>
              }
            />
            {needTrade || needEmail || needPhone ? (
              <div className="grid gap-3 md:grid-cols-2">
                {needTrade ? <HintField icon={Building2} hint="Insira o nome fantasia" name="Nome fantasia" value={tradeName} onChange={setTradeName} maxLength={120} /> : null}
                {needEmail ? <HintField icon={Mail} hint="Insira o e-mail da empresa" name="E-mail da empresa" value={cEmail} onChange={setCEmail} inputMode="email" maxLength={160} /> : null}
                {needPhone ? (
                  <HintField icon={Phone} hint="Insira o telefone da empresa" name="Telefone da empresa" value={cPhone} onChange={(v) => setCPhone(formatBRPhone(v))} inputMode="tel" />
                ) : null}
              </div>
            ) : null}
            <div className={cn("grid gap-3", needRegime && "md:grid-cols-2")}>
              <HintField
                hint="Insira a inscrição municipal (se houver)"
                name="Inscrição municipal"
                value={municipal}
                onChange={(v) => setMunicipal(onlyDigits(v).slice(0, 20))}
                inputMode="numeric"
              />
              {needRegime ? (
                <SelectField
                  name="Regime tributário"
                  value={regime}
                  onChange={(v) => setRegime(v as TaxRegime)}
                  placeholder="Selecione o regime tributário"
                  options={[
                    { value: "lucro_presumido", label: TAX_REGIME_LABEL.lucro_presumido },
                    { value: "lucro_real", label: TAX_REGIME_LABEL.lucro_real },
                  ]}
                />
              ) : null}
            </div>
          </>
        ) : null}
      </div>

      <div className="grid gap-3">
        <PrimaryButton disabled={!canContinue} loading={busy} onClick={submit}>
          Continuar
        </PrimaryButton>
        <p className="text-center text-[11px] leading-[1.5] text-muted-foreground">
          Ao prosseguir, você concorda com nossos{" "}
          <a href="/termos" target="_blank" rel="noopener noreferrer" className="underline">
            Termos de Uso
          </a>{" "}
          e{" "}
          <a href="/privacidade" target="_blank" rel="noopener noreferrer" className="underline">
            Política de Privacidade
          </a>
          .
        </p>
      </div>
    </>
  );
}
