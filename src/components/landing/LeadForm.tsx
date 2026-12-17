import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { submitLandingLead, verifyLandingCode } from "@/lib/landing-leads.functions";

const PROPERTY_RANGES = ["1 a 5", "6 a 10", "11 a 30", "31 a 100", "Mais de 100"];
const CHALLENGES = [
  "Organização da operação",
  "Atendimento ao hóspede",
  "Gestão de informações",
  "Padronização",
  "Gestão de múltiplos imóveis",
  "Outro",
];

/** Telefone brasileiro: (00) 0000-0000 e (00) 00000-0000. */
function maskPhone(input: string): string {
  const d = input.replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/** Nome: só letras, espaços e acentos; cada palavra com inicial maiúscula. */
function maskName(input: string): string {
  return input
    .replace(/[^\p{L}\s'.-]/gu, "")
    .replace(/\s{2,}/g, " ")
    .replace(/(^|\s)(\p{L})/gu, (_m, sep: string, letter: string) => sep + letter.toUpperCase())
    .slice(0, 120);
}

function maskEmail(input: string): string {
  return input.replace(/\s/g, "").toLowerCase().slice(0, 160);
}

const EMAIL_RE = /^[^@\s]+@[^@\s.]+\.[^@\s]{2,}$/;

function Chevron() {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={{
        position: "absolute",
        right: "17px",
        top: "50%",
        marginTop: "-8px",
        pointerEvents: "none",
        color: "rgba(246,243,239,.7)",
      }}
    >
      <path d="m6 9 6 6 6-6"></path>
    </svg>
  );
}

/**
 * Formulário de demonstração (mockup da landing): o título de cada campo fica DENTRO do campo
 * (placeholder; nos seletores, a primeira opção). A lógica é a de sempre: máscaras, validação,
 * envio do contato e código de confirmação por e-mail.
 *
 * `layout`: "d" = computador (2 colunas), "c" = celular (campos em pares).
 */
export function LeadFormFields({ layout }: { layout: "d" | "c" }) {
  const send = useServerFn(submitLandingLead);
  const confirmCode = useServerFn(verifyLandingCode);
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [codeState, setCodeState] = useState<"idle" | "checking" | "ok">("idle");
  const [codeErr, setCodeErr] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [erros, setErros] = useState<{ name?: string; email?: string; whatsapp?: string }>({});
  const [form, setForm] = useState({
    name: "",
    company: "",
    propertiesCount: "",
    whatsapp: "",
    email: "",
    challenge: "",
  });

  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function onConfirmCode(e: React.FormEvent) {
    e.preventDefault();
    if (!challenge || codeState === "checking") return;
    if (!/^\d{6}$/.test(code.trim())) {
      setCodeErr("Digite os 6 números que enviamos para o seu e-mail.");
      return;
    }
    setCodeErr(null);
    setCodeState("checking");
    try {
      const r = await confirmCode({ data: { challenge, code: code.trim() } });
      const { savePass } = await import("@/lib/guest-pass-client");
      savePass("landing", r.pass);
      setCodeState("ok");
    } catch (err) {
      setCodeState("idle");
      setCodeErr((err as Error).message || "Código incorreto ou expirado.");
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (status === "sending") return;

    const digitos = form.whatsapp.replace(/\D/g, "");
    const novosErros: typeof erros = {};
    if (form.name.trim().length < 2) novosErros.name = "Informe seu nome.";
    if (!EMAIL_RE.test(form.email.trim())) novosErros.email = "Informe um e-mail válido.";
    if (digitos && (digitos.length < 10 || digitos.length > 11))
      novosErros.whatsapp = "Informe o DDD e o número completo.";
    setErros(novosErros);
    if (Object.keys(novosErros).length > 0) return;

    setStatus("sending");
    try {
      const r = await send({ data: { ...form, name: form.name.trim(), email: form.email.trim() } });
      setChallenge(r?.challenge ?? null);
      setStatus("done");
    } catch {
      setStatus("error");
    }
  }

  if (status === "done") {
    return (
      <div style={{ padding: layout === "d" ? "48px 0" : "28px 0", textAlign: "center" }}>
        <span
          className="okdot"
          style={{ width: "44px", height: "44px", margin: "0 auto" }}
          aria-hidden="true"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M20 6 9 17l-5-5"></path>
          </svg>
        </span>
        <p className="d" style={{ marginTop: "18px", fontSize: "19px", lineHeight: 1.5 }}>
          Recebemos seus dados. Em breve, entraremos em contato.
        </p>
        {challenge && codeState !== "ok" ? (
          <form
            onSubmit={onConfirmCode}
            style={{ margin: "22px auto 0", display: "grid", maxWidth: "320px", gap: "10px" }}
          >
            <div className="fld">
              <input
                className="inp2"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="Código enviado para o seu e-mail"
                aria-label="Código enviado para o seu e-mail (libera o chat)"
              />
            </div>
            {codeErr ? <span className="lead-err">{codeErr}</span> : null}
            <button
              type="submit"
              className="cta"
              disabled={codeState === "checking"}
              style={{ width: "100%" }}
            >
              {codeState === "checking" ? "Conferindo..." : "Confirmar código"}
            </button>
          </form>
        ) : null}
        {codeState === "ok" ? (
          <p className="mu" style={{ marginTop: "16px", fontSize: "14px" }}>
            E-mail confirmado. O chat já está liberado.
          </p>
        ) : null}
      </div>
    );
  }

  const nome = (
    <div className="fld" style={layout === "d" ? { gridColumn: "span 2" } : undefined}>
      <input
        className="inp2"
        required
        value={form.name}
        onChange={(e) => set("name")(maskName(e.target.value))}
        placeholder="Nome"
        aria-label="Nome"
        autoComplete="name"
      />
      {erros.name ? <p className="lead-err">{erros.name}</p> : null}
    </div>
  );
  const email = (
    <div className="fld">
      <input
        className="inp2"
        required
        type="email"
        value={form.email}
        onChange={(e) => set("email")(maskEmail(e.target.value))}
        placeholder="E-mail"
        aria-label="E-mail"
        autoComplete="email"
        inputMode="email"
      />
      {erros.email ? <p className="lead-err">{erros.email}</p> : null}
    </div>
  );
  const whatsapp = (
    <div className="fld">
      <input
        className="inp2"
        value={form.whatsapp}
        onChange={(e) => set("whatsapp")(maskPhone(e.target.value))}
        placeholder="WhatsApp"
        aria-label="WhatsApp"
        inputMode="tel"
        autoComplete="tel"
        maxLength={15}
      />
      {erros.whatsapp ? <p className="lead-err">{erros.whatsapp}</p> : null}
    </div>
  );
  const empresa = (
    <div className="fld">
      <input
        className="inp2"
        value={form.company}
        onChange={(e) => set("company")(e.target.value)}
        placeholder="Empresa"
        aria-label="Empresa"
        autoComplete="organization"
      />
    </div>
  );
  const imoveis = (
    <div className="fld">
      <select
        className={form.propertiesCount ? "inp2" : "inp2 is-empty"}
        value={form.propertiesCount}
        onChange={(e) => set("propertiesCount")(e.target.value)}
        aria-label="Imóveis"
      >
        <option value="">Imóveis</option>
        {PROPERTY_RANGES.map((r) => (
          <option key={r} value={r}>
            {r}
          </option>
        ))}
      </select>
      {form.propertiesCount ? null : (
        <span className="inp2-t" aria-hidden="true">
          Imóveis
        </span>
      )}
      <Chevron />
    </div>
  );
  const desafio = (
    <div className="fld" style={layout === "d" ? { gridColumn: "span 2" } : undefined}>
      <select
        className={form.challenge ? "inp2" : "inp2 is-empty"}
        value={form.challenge}
        onChange={(e) => set("challenge")(e.target.value)}
        aria-label="Principal desafio (opcional)"
      >
        <option value="">Principal desafio (opcional)</option>
        {CHALLENGES.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
      {form.challenge ? null : (
        <span className="inp2-t" aria-hidden="true">
          Principal desafio (opcional)
        </span>
      )}
      <Chevron />
    </div>
  );
  const erroEnvio =
    status === "error" ? (
      <p className="lead-err" style={layout === "d" ? { gridColumn: "span 2" } : undefined}>
        Não foi possível enviar agora. Tente novamente em instantes.
      </p>
    ) : null;
  const botao = (
    <button
      type="submit"
      className="cta"
      disabled={status === "sending"}
      style={
        layout === "d"
          ? { marginTop: "8px", width: "100%", padding: "0 28px" }
          : { marginTop: "4px", width: "100%", padding: "0 28px" }
      }
    >
      {status === "sending" ? "Enviando…" : "Agendar demonstração"}
    </button>
  );

  if (layout === "d") {
    return (
      <form
        onSubmit={onSubmit}
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          columnGap: "16px",
          rowGap: "16px",
        }}
      >
        {nome}
        {email}
        {whatsapp}
        {empresa}
        {imoveis}
        {desafio}
        {erroEnvio}
        <div style={{ gridColumn: "span 2" }}>{botao}</div>
      </form>
    );
  }
  return (
    <form onSubmit={onSubmit} style={{ display: "grid", gap: "10px" }}>
      {nome}
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
        {email}
        {whatsapp}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "10px" }}>
        {empresa}
        {imoveis}
      </div>
      {desafio}
      {erroEnvio}
      {botao}
    </form>
  );
}
