import type * as React from "react";
import { Link } from "@tanstack/react-router";
import conciergeLogo from "@/assets/concierge-logo.png";

/**
 * Logo + nome SEMPRE no mesmo lugar em todas as telas (regra do titular, 11/12/2026): no computador como no
 * menu lateral (16 px da esquerda, 24 px do topo, logo 40 px); no celular no cabeçalho padrão de 60 px,
 * centralizado, com o espaço do botão de menu reservado. `mobileOnly`: o passo a passo desenha o próprio cabeçalho
 * do computador (com o menu da conta), no mesmo lugar.
 */
export function BrandHeader({
  left,
  right,
  mobileOnly,
}: {
  left?: React.ReactNode;
  right?: React.ReactNode;
  mobileOnly?: boolean;
}) {
  return (
    <>
      <header className="sticky top-0 z-20 flex h-[60px] items-center justify-between border-b border-border bg-background/85 px-3 backdrop-blur-xl md:hidden">
        <span className="flex w-11 shrink-0 justify-start">{left}</span>
        <Link to="/" className="inline-flex min-w-0 items-center gap-2.5">
          <img
            src={conciergeLogo}
            alt="ConciergeIA"
            className="size-9 shrink-0 rounded-lg object-contain"
          />
          <span className="font-display text-[18px] font-bold leading-none tracking-[-0.01em]">
            ConciergeIA
          </span>
        </Link>
        <span className="flex w-11 shrink-0 justify-end">{right}</span>
      </header>
      {mobileOnly ? null : (
        <header className="hidden items-center justify-between px-4 py-6 md:flex">
          <Link to="/" className="inline-flex min-w-0 items-center gap-2.5">
            <img
              src={conciergeLogo}
              alt="ConciergeIA"
              className="size-10 shrink-0 rounded-xl object-contain"
            />
            <span className="whitespace-nowrap font-display text-[20px] leading-none text-foreground">
              ConciergeIA
            </span>
          </Link>
          {right ? <div className="min-w-0">{right}</div> : null}
        </header>
      )}
    </>
  );
}
