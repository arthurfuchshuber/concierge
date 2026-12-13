import * as React from "react";
import { ArrowLeftRight, ChevronDown, LogOut, Menu, UserX, X } from "lucide-react";
import { toast } from "sonner";
import { useServerFn } from "@tanstack/react-start";
import { Link } from "@tanstack/react-router";
import conciergeLogo from "@/assets/concierge-logo.png";
import { ThemeToggle } from "@/components/ThemeToggle";
import { FloatingDock } from "@/components/FloatingDock";
import { BrandHeader } from "@/components/onboarding/BrandHeader";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { deleteMyAccount } from "@/lib/onboarding.functions";
import { friendlyErrorMessage } from "@/lib/friendly-error";
import { cn } from "@/lib/utils";
import type { StepIndex } from "@/components/onboarding/ui";

/**
 * Moldura do passo a passo (board 2.4/2.5, regras do titular de 11/12/2026): enquanto a conta não tem anúncio
 * ativo NÃO há menu (sidebar, barra inferior nem hambúrguer de navegação). No computador, um botão único de conta
 * ("Conectado como") com as opções por extenso; no celular, o botão de menu abre SÓ essas opções. Logo + nome no
 * mesmo lugar de sempre. O botão de ajuda fica do cadastro em diante, com os atalhos da etapa.
 */

/** Atalhos do chat do Assistente por etapa: nunca citam algo que a pessoa ainda não viu. */
export const CHIPS_ETAPA: Record<number, string[]> = {
  0: ["Por que pedem esses dados?", "Preciso cadastrar uma empresa?"],
  1: ["Quando vou ser cobrado?", "Meu cartão está seguro?"],
  2: ["Não consigo conectar o Airbnb", "O que é o Modo Leve?"],
  3: ["Não vejo todos os meus anúncios", "Posso importar só alguns?"],
  4: ["Como cadastro o acesso ao imóvel?", "O que é o guia do hóspede?"],
  5: ["O que acontece ao ativar?", "Quando começa a cobrança?"],
};

const ITEMS = [
  { key: "logout", icon: LogOut, label: "Sair e continuar depois", sub: "Seu progresso fica salvo; ao voltar, você continua de onde parou.", danger: false },
  { key: "switch", icon: ArrowLeftRight, label: "Trocar conta", sub: "Entrar com outro e-mail.", danger: false },
  { key: "delete", icon: UserX, label: "Cancelar e excluir conta", sub: "Cancela a assinatura e apaga seus dados.", danger: true },
] as const;
type ItemKey = (typeof ITEMS)[number]["key"];

function ItemBody({ it, big }: { it: (typeof ITEMS)[number]; big?: boolean }) {
  const Icon = it.icon;
  return (
    <span className={cn("flex items-start gap-3 text-left", it.danger && "text-destructive")}>
      <Icon className="mt-px size-[18px] shrink-0" aria-hidden />
      <span className="min-w-0">
        <span className="block text-[13.5px] font-bold">{it.label}</span>
        <span className={cn("block text-[11.5px] leading-[1.4]", it.danger ? "opacity-80" : "text-muted-foreground", big && "mt-0.5")}>{it.sub}</span>
      </span>
    </span>
  );
}

function initialsOf(email: string) {
  return (email || "?").slice(0, 2).toUpperCase();
}

export function OnboardingShell({
  email,
  step,
  onSignOut,
  children,
}: {
  email: string;
  step: StepIndex;
  onSignOut: () => void | Promise<void>;
  children: React.ReactNode;
}) {
  const [drawer, setDrawer] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  function act(key: ItemKey) {
    setDrawer(false);
    if (key === "delete") setConfirmDelete(true);
    else void onSignOut();
  }

  return (
    <div className="min-h-dvh bg-background text-foreground">
      {/* Celular: cabeçalho padrão, o botão de menu abre só as opções da conta. */}
      <BrandHeader
        mobileOnly
        left={
          <button
            type="button"
            aria-label="Abrir menu"
            onClick={() => setDrawer(true)}
            className="grid size-10 place-items-center rounded-xl text-foreground hover:bg-secondary"
          >
            <Menu className="size-5" />
          </button>
        }
        right={<ThemeToggle />}
      />
      {/* Computador: logo e nome como no menu lateral (16 px da esquerda, 24 px do topo). */}
      <header className="relative hidden items-center justify-between border-b border-border bg-surface px-4 py-6 md:flex">
        <Link to="/admin" className="inline-flex min-w-0 items-center gap-2.5">
          <img src={conciergeLogo} alt="ConciergeIA" className="size-10 shrink-0 rounded-xl object-contain" />
          <span className="whitespace-nowrap font-display text-[20px] leading-none text-foreground">ConciergeIA</span>
        </Link>
        <div className="flex items-center gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex h-11 max-w-[320px] items-center gap-2.5 rounded-[12px] border border-border bg-card py-1 pl-1.5 pr-3 text-left shadow-sm transition-shadow data-[state=open]:shadow-[0_0_0_3px_color-mix(in_oklab,var(--accent)_25%,transparent)]"
              >
                <span className="grid size-[30px] shrink-0 place-items-center rounded-full bg-accent text-[11px] font-bold text-white">
                  {initialsOf(email)}
                </span>
                <span className="min-w-0 truncate text-[12.5px] font-semibold leading-[1.2]">{email}</span>
                <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={10} className="grid w-[340px] gap-0.5 rounded-[16px] p-1.5">
              {ITEMS.map((it) => (
                <DropdownMenuItem
                  key={it.key}
                  onSelect={() => act(it.key)}
                  className={cn("rounded-[12px] px-3 py-2.5", it.danger && "focus:bg-destructive/10")}
                >
                  <ItemBody it={it} />
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          <ThemeToggle className="size-11" />
        </div>
      </header>

      <Sheet open={drawer} onOpenChange={setDrawer}>
        <SheetContent side="left" className="flex w-[300px] flex-col gap-0 p-0 [&>button.absolute]:hidden">
          <div className="flex items-center justify-between border-b border-border px-4 py-6">
            <span className="inline-flex items-center gap-2.5">
              <img src={conciergeLogo} alt="" className="size-10 rounded-xl object-contain" />
              <span className="font-display text-[20px] leading-none">ConciergeIA</span>
            </span>
            <button
              type="button"
              aria-label="Fechar menu"
              onClick={() => setDrawer(false)}
              className="grid size-7 place-items-center rounded-lg border border-border text-muted-foreground"
            >
              <X className="size-3.5" />
            </button>
          </div>
          <SheetTitle className="sr-only">Sua conta</SheetTitle>
          <SheetDescription className="sr-only">Opções da conta enquanto o primeiro anúncio não é ativado.</SheetDescription>
          <div className="flex items-center gap-3 px-5 pb-2 pt-4">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-[12px] font-bold text-white">{initialsOf(email)}</span>
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-medium">Conectado como</div>
              <div className="break-all text-[11px] leading-[1.2] text-muted-foreground">{email}</div>
            </div>
          </div>
          <div className="grid gap-0.5 px-2 py-1">
            {ITEMS.map((it) => (
              <button key={it.key} type="button" onClick={() => act(it.key)} className="rounded-[12px] p-3 hover:bg-secondary">
                <ItemBody it={it} big />
              </button>
            ))}
          </div>
          <div className="flex-1" />
          <p className="border-t border-border px-5 py-4 text-[12px] leading-[1.5] text-muted-foreground">
            O menu completo aparece assim que o seu primeiro anúncio for ativado.
          </p>
        </SheetContent>
      </Sheet>

      <main>{children}</main>

      <DeleteAccountDialog open={confirmDelete} onOpenChange={setConfirmDelete} onDeleted={onSignOut} />
      {/* Botão de ajuda do cadastro em diante: antes de haver hóspedes, o toque abre o Assistente direto. */}
      <FloatingDock handoffAvailable={false} welcome suggestions={[...(CHIPS_ETAPA[Math.min(step, 5)] ?? []), "Preciso falar com uma pessoa"]} />
    </div>
  );
}

/** 2.5: confirmação de "Cancelar e excluir conta". */
function DeleteAccountDialog({
  open,
  onOpenChange,
  onDeleted,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onDeleted: () => void | Promise<void>;
}) {
  const [agree, setAgree] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const delFn = useServerFn(deleteMyAccount);
  React.useEffect(() => {
    if (!open) setAgree(false);
  }, [open]);

  async function run() {
    setBusy(true);
    try {
      await delFn();
      toast.success("Sua conta foi excluída.");
      onOpenChange(false);
      await onDeleted();
    } catch (e) {
      toast.error(friendlyErrorMessage(e, "Não conseguimos excluir sua conta agora. Tente de novo."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (busy ? undefined : onOpenChange(o))}>
      <DialogContent className="grid w-[min(400px,calc(100vw-2rem))] gap-4 p-6">
        <div className="grid justify-items-center gap-3 text-center">
          <span className="grid size-12 place-items-center rounded-[16px] bg-destructive/[0.12] text-destructive">
            <UserX className="size-6" />
          </span>
          <DialogTitle className="font-display text-[19px] font-bold leading-[1.25] md:text-[21px]">Exclusão da Conta</DialogTitle>
          <DialogDescription className="text-[13px] leading-[1.5]">
            Sua assinatura é cancelada na hora e nada mais será cobrado. Todos os seus dados no ConciergeIA são apagados e não dá para recuperar depois.
          </DialogDescription>
        </div>
        <label className="flex cursor-pointer items-start gap-2.5 rounded-[12px] bg-foreground/[0.05] px-3.5 py-3 text-[13px] font-semibold leading-[1.4]">
          <input
            type="checkbox"
            checked={agree}
            onChange={(e) => setAgree(e.target.checked)}
            className="mt-0.5 size-4 shrink-0 accent-[var(--destructive)]"
          />
          <span>Entendo que a exclusão não pode ser desfeita.</span>
        </label>
        <div className="grid gap-2">
          <button
            type="button"
            disabled={!agree || busy}
            onClick={run}
            className="flex h-[50px] items-center justify-center gap-2 rounded-[12px] bg-destructive px-4 text-[14px] font-extrabold text-destructive-foreground disabled:opacity-50"
          >
            <UserX className="size-4 shrink-0" />
            <span className="truncate">Cancelar e excluir conta</span>
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onOpenChange(false)}
            className="flex h-[46px] items-center justify-center rounded-[12px] bg-foreground/[0.05] text-[13px] font-bold text-foreground/85 shadow-[inset_0_0_0_1px_color-mix(in_oklab,var(--foreground)_12%,transparent)]"
          >
            Voltar
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
