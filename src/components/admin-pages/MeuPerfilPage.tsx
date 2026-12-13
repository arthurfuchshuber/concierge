import { useEffect, useRef, useState } from "react";
import { LockedHint } from "@/components/ds/LockedHint";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  getMyProfile,
  updateMyProfile,
  uploadMyAvatar,
  removeMyAvatar,
  requestEmailChange,
} from "@/lib/profile.functions";
import { Camera, Check, Clock, Loader2, Trash2, Mail, Lock, ShieldOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { auditRevokeOtherSessions } from "@/lib/data-protection.functions";
import { PANEL_SHELL } from "@/components/dashboard/panel-chrome";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ActionButton } from "@/components/admin-pages/admin-mobile-ui";
import { toast } from "sonner";
import { formatCPF } from "@/lib/masks";
import { useImpersonation } from "@/hooks/useImpersonation";
import { useAutosave } from "@/hooks/useAutosave";
import { UField, UHAIR, UINPUT, UINPUT_BARE, UROW } from "@/components/admin-pages/profile-fields";
import { CompanySection } from "@/components/admin-pages/CompanySection";
import { BiometricUnlockSetting } from "@/components/auth/BiometricUnlockSetting";
import { DateField } from "@/components/dashboard/CalendarWindow";
import { useMyPermissions } from "@/hooks/useMyPermissions";
import { useIsAdmin } from "@/hooks/useIsAdmin";


export function MeuPerfilPage() {
  // Dados da empresa são da conta: só o titular (ou o admin do SaaS) altera (18/11/2026).
  const { isOwner } = useMyPermissions();
  const { isAdmin } = useIsAdmin();
  const getFn = useServerFn(getMyProfile);
  const updateFn = useServerFn(updateMyProfile);
  const uploadFn = useServerFn(uploadMyAvatar);
  const removeFn = useServerFn(removeMyAvatar);
  const emailFn = useServerFn(requestEmailChange);
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const { impersonation } = useImpersonation();
  const accountOwnerId = impersonation?.userId ?? null;

  const q = useQuery({
    queryKey: ["account-profile", accountOwnerId],
    queryFn: () => getFn({ data: { ownerId: accountOwnerId } }),
    staleTime: 0,
    refetchOnMount: "always",
  });

  const [fullName, setFullName] = useState("");
  const [tradeName, setTradeName] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [email, setEmail] = useState("");
  const [emailOriginal, setEmailOriginal] = useState("");
  const [phone, setPhone] = useState("");
  const [phoneCountry, setPhoneCountry] = useState("");
  const [uploading, setUploading] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const revokeAuditFn = useServerFn(auditRevokeOtherSessions);

  // Fase 48: derruba as sessões dos outros aparelhos (esta continua) e registra na auditoria.
  async function revokeOthers() {
    setRevoking(true);
    try {
      const { error } = await supabase.auth.signOut({ scope: "others" });
      if (error) throw error;
      try {
        await revokeAuditFn();
      } catch (err) {
        console.warn("[revoke-sessions] auditoria não registrada", { error: (err as Error).message });
      }
      toast.success("Pronto! Os outros aparelhos foram desconectados.");
    } catch {
      toast.error("Não foi possível encerrar as outras sessões agora. Tente de novo.");
    } finally {
      setRevoking(false);
    }
  }

  useEffect(() => {
    if (!q.data) return;
    const p = q.data.profile;
    setFullName(p?.full_name ?? "");
    setTradeName(p?.trade_name ?? "");
    setBirthDate(p?.birth_date ?? "");
    setJobTitle(p?.job_title ?? "");
    setEmail(q.data.email ?? "");
    setEmailOriginal(q.data.email ?? "");
    setPhone(p?.phone ?? "");
    setPhoneCountry(p?.phone_country ?? "");
  }, [q.data]);

  const save = useMutation({
    mutationFn: async () =>
      updateFn({
        data: {
          full_name: fullName.trim(),
          trade_name: tradeName.trim() || null,
          birth_date: birthDate,
          job_title: jobTitle.trim() || null,
          phone: phone.trim() || null,
          phone_country: phoneCountry.trim() || null,
          ownerId: accountOwnerId,
        },
      }),
    onSuccess: async () => {
      toast.success("Perfil atualizado");
      if (email && email !== emailOriginal) {
        try {
          await emailFn({ data: { email, ownerId: accountOwnerId } });
          toast.info("Enviamos um link de confirmação para o novo e-mail.");
          setEmailOriginal(email);
        } catch (e) {
          toast.error("Perfil salvo, mas falhou ao alterar e-mail: " + (e as Error).message);
        }
      }
      qc.invalidateQueries({ queryKey: ["account-profile", accountOwnerId] });
    },
    onError: (e) => toast.error((e as Error).message),
  });

  async function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
      toast.error("Use PNG, JPG ou WEBP.");
      return;
    }
    if (file.size > 3 * 1024 * 1024) {
      toast.error("Arquivo maior que 3MB.");
      return;
    }
    setUploading(true);
    try {
      const b64 = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => {
          const s = (r.result as string) || "";
          resolve(s.split(",")[1] ?? "");
        };
        r.onerror = () => reject(r.error);
        r.readAsDataURL(file);
      });
      await uploadFn({
        data: {
          fileBase64: b64,
          contentType: file.type as "image/png" | "image/jpeg" | "image/webp",
          ownerId: accountOwnerId,
        },
      });
      await qc.invalidateQueries({ queryKey: ["account-profile", accountOwnerId] });
      toast.success("Foto atualizada");
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setUploading(false);
    }
  }

  async function onRemoveAvatar() {
    try {
      await removeFn({ data: { ownerId: accountOwnerId } });
      await qc.invalidateQueries({ queryKey: ["account-profile", accountOwnerId] });
      toast.success("Foto removida");
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  const avatar = q.data?.profile?.avatar_url ?? null;
  const cpfDigits = q.data?.profile?.cpf ?? "";

  const canSave =
    fullName.trim().length > 0 &&
    /^\d{4}-\d{2}-\d{2}$/.test(birthDate) &&
    new Date(birthDate) <= new Date();

  // Salvamento instantâneo (mesma regra do editor de guia): qualquer alteração
  // válida é persistida sozinha, sem depender do botão "Salvar".
  const autosave = useAutosave(
    { fullName, tradeName, birthDate, jobTitle, phone, phoneCountry },
    async (v) => {
      await updateFn({
        data: {
          full_name: v.fullName.trim(),
          trade_name: v.tradeName.trim() || null,
          birth_date: v.birthDate,
          job_title: v.jobTitle.trim() || null,
          phone: v.phone.trim() || null,
          phone_country: v.phoneCountry.trim() || null,
          ownerId: accountOwnerId,
        },
      });
      qc.invalidateQueries({ queryKey: ["account-profile", accountOwnerId] });
    },
    { enabled: canSave && !q.isLoading, delay: 300 },
  );


  if (q.isLoading) {
    return (
      <div className="p-8 flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Carregando…
      </div>
    );
  }

  return (
    <>

    {/* CELULAR — mockups "Meu Perfil" e "Meu Perfil · novo e-mail pendente" (aprovados 05/11/2026). */}
    <div className="ds-stack lg:max-w-[760px]">
      {/* Meu Perfil no celular — direção E (aprovada em 05/11/2026): tudo numa tela, campos sem caixa. */}
      <section className={`${PANEL_SHELL} px-4 pb-[18px] pt-4`}>
          <div className="flex items-center gap-3">
          {avatar ? (
            <Popover>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  aria-label="Alterar, remover ou adicionar foto (PNG, JPG ou WEBP · até 3MB)"
                  title="Foto: PNG, JPG ou WEBP · até 3MB"
                  disabled={uploading}
                  className="relative grid size-11 shrink-0 cursor-pointer place-items-center overflow-hidden rounded-full text-accent-foreground"
                >
                  <img src={avatar} alt="Foto de perfil" className="absolute inset-0 size-full object-cover" />
                  <span className="absolute inset-0 bg-black/40" />
                  <span className="relative">
                    {uploading ? <Loader2 className="size-5 animate-spin" /> : <Camera className="size-5" strokeWidth={2} />}
                  </span>
                </button>
              </PopoverTrigger>
              <PopoverContent align="start" className="w-auto min-w-[10rem] p-1.5">
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="ds-overlay-item flex w-full items-center gap-2 px-2.5 text-left hover:bg-foreground/[0.06]"
                >
                  <Camera className="size-3.5" /> Trocar foto
                </button>
                <button
                  type="button"
                  onClick={onRemoveAvatar}
                  className="ds-overlay-item flex w-full items-center gap-2 px-2.5 text-left text-destructive hover:bg-destructive/10"
                >
                  <Trash2 className="size-3.5" /> Remover foto
                </button>
              </PopoverContent>
            </Popover>
          ) : (
            <button
              type="button"
              aria-label="Alterar, remover ou adicionar foto (PNG, JPG ou WEBP · até 3MB)"
              title="Foto: PNG, JPG ou WEBP · até 3MB"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-full bg-accent text-accent-foreground"
            >
              {uploading ? <Loader2 className="size-5 animate-spin" /> : <Camera className="size-5" strokeWidth={2} />}
            </button>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 items-center gap-2">
              <div className="min-w-0 truncate font-display text-[14px] font-bold leading-[1.3]">
                {fullName || "—"}
              </div>
            </div>
            <div className="mt-px truncate text-[12px] text-muted-foreground">{emailOriginal || email}</div>
          </div>
        </div>

        <div className={`mb-1 mt-4 border-t ${UHAIR}`} />

        <div className="flex flex-col gap-3">
          <UField label="Nome Completo" required>
            <input
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              maxLength={120}
              className={UINPUT}
              placeholder="Como aparece nos documentos"
            />
          </UField>
          <div className="grid grid-cols-1 gap-[18px]">
            {/* Campo bloqueado (13/12/2026): sem cadeado; só a cor discreta e, ao clicar, o motivo. */}
            <UField label="Número do CPF">
              <LockedHint message="Alteração apenas via suporte.">
                <div aria-disabled="true" className={`${UROW} text-[13px] font-normal text-muted-foreground`}>
                  <span className="min-w-0 truncate">{cpfDigits ? formatCPF(cpfDigits) : "—"}</span>
                </div>
              </LockedHint>
            </UField>
            {/* Mockup: o ícone do calendário fica dentro da linha; tocar em qualquer ponto abre o seletor. */}
            <UField label="Nascimento" required>
              {/* Calendário padrão do sistema (janela "Ir para", 18/11/2026) no lugar do seletor nativo. */}
              <DateField
                value={birthDate}
                onChange={setBirthDate}
                title="Escolher Nascimento"
                max={new Date().toISOString().slice(0, 10)}
                ariaLabel="Nascimento"
                className={`${UROW} rounded-none border-x-0 border-t-0 bg-transparent px-0 shadow-none`}
              />
            </UField>
          </div>
          <UField label="Cargo" optional>
            <input
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              maxLength={80}
              className={UINPUT}
              placeholder="Ex.: Gerente de Reservas"
            />
          </UField>
        </div>

        <div className="mt-3 flex flex-col gap-3">
          <UField label="Telefone">
            <div className={UROW}>
              <input
                value={phoneCountry}
                onChange={(e) => setPhoneCountry(e.target.value)}
                maxLength={8}
                className={`${UINPUT_BARE} w-[58px] flex-none`}
                placeholder="BR +55"
                aria-label="País / DDI"
              />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                maxLength={30}
                className={UINPUT_BARE}
                placeholder="(11) 98888-7766"
                aria-label="Telefone"
              />
            </div>
          </UField>
          <UField
            label="E-mail"
            badge={
              email !== emailOriginal ? (
                <span
                  title="Não Confirmado"
                  aria-label="Não Confirmado"
                  className="grid size-3.5 place-items-center rounded-full bg-warning/15 text-warning"
                >
                  <Clock className="size-[9px]" strokeWidth={2.8} />
                </span>
              ) : (
                <span
                  title="Verificado"
                  aria-label="Verificado"
                  className="grid size-3.5 place-items-center rounded-full bg-success/15 text-success"
                >
                  <Check className="size-[9px]" strokeWidth={2.8} />
                </span>
              )
            }
          >
            <div className={UROW}>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={UINPUT_BARE}
                placeholder="voce@exemplo.com"
                aria-label="E-mail"
              />
            </div>
            {email !== emailOriginal && (
              <>
                <p className="mt-2 text-[11.5px] font-medium leading-[1.45] text-[var(--faint)]">
                  Enviaremos um link para confirmar o novo e-mail. Até lá, o atual continua valendo.
                </p>
                <div className="mt-2.5 flex min-w-0 items-center gap-1.5">
                  <ActionButton
                    kind="primary"
                    full
                    icon={save.isPending ? <Loader2 className="size-3 animate-spin" /> : <Mail className="size-3" strokeWidth={2.2} />}
                    disabled={!canSave || save.isPending}
                    onClick={() => save.mutate()}
                  >
                    Confirmar Novo E-mail
                  </ActionButton>
                  <ActionButton onClick={() => setEmail(emailOriginal)}>Descartar</ActionButton>
                </div>
              </>
            )}
          </UField>
        </div>
      </section>

      {/* Somos uma Empresa (CNPJ): chave + quadrante Empresa (mockups 17/11/2026). */}
      <CompanySection ownerId={accountOwnerId} readOnly={!(isOwner || isAdmin)} />

      {/* Fase 48: Segurança de Acesso — encerra a sessão em todos os OUTROS aparelhos e navegadores. */}
      <section className={`${PANEL_SHELL} px-4 pb-[18px] pt-4`} aria-labelledby="seguranca-acesso">
        <div id="seguranca-acesso" className="text-[13.5px] font-bold leading-tight">
          Segurança de Acesso
        </div>
        {/* Fase 48.3: biometria do aparelho para destrancar a tela bloqueada (some sem suporte). */}
        <BiometricUnlockSetting />
        <div className="mt-3 flex">
          <ActionButton
            kind="danger"
            full
            disabled={revoking}
            icon={revoking ? <Loader2 className="size-3 animate-spin" /> : <ShieldOff className="size-3" strokeWidth={2.2} />}
            onClick={revokeOthers}
          >
            Encerrar Outras Sessões Ativas
          </ActionButton>
        </div>
        <p className="mt-2.5 text-center text-[11.5px] font-medium leading-[1.45] text-[var(--faint)]">
          <Lock className="mr-1 inline size-3 align-[-1px]" aria-hidden />
          Você continua conectado neste aparelho; os outros precisarão entrar de novo.
        </p>
      </section>

      {/* O "Salvo" saiu a pedido; só aparece o que exige atenção. */}
      {autosave.status === "saving" ? (
        <p className="inline-flex items-center justify-center gap-1 text-[11px] font-bold text-muted-foreground">
          <Loader2 className="size-3 animate-spin" /> Salvando…
        </p>
      ) : autosave.status === "error" ? (
        <p className="text-center text-[11px] font-bold text-destructive">Falha ao salvar</p>
      ) : null}

      <input
        ref={fileRef}
        type="file" aria-label="Upload de foto de perfil"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={onPickFile}
      />
    </div>
    </>
  );
}
