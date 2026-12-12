/**
 * WORLD HQ · FASE HQ-2 (12/12/2026) — regras PURAS da cena da cobertura (vista da orla de Balneário Camboriú).
 *
 * Nada aqui lê banco nem rede: a luz da cena vem só do relógio (fuso de Brasília) e o brilho de cada mesa vem da
 * telemetria que o hook já tem. Testável sem DOM.
 */
import type { HqConciergeStatus, HqTelemetryState } from "@/lib/hq/hq-telemetry";
import { HQ_TIME_ZONE } from "@/lib/hq/hq-telemetry";

export type ScenePhase = "madrugada" | "amanhecer" | "dia" | "entardecer" | "noite";

export interface SceneLight {
  phase: ScenePhase;
  /** Rótulo curto para leitores de tela e para a legenda da vista. */
  label: string;
  /** Céu: topo → horizonte. */
  skyTop: string;
  skyHorizon: string;
  /** Mar e reflexo. */
  sea: string;
  seaGlow: string;
  /** Silhueta dos prédios e dos morros. */
  towers: string;
  hills: string;
  /** Janelas acesas nos prédios (0 a 1). */
  windowsLit: number;
  /** Sol ou lua: posição horizontal e altura (0 a 1, 0 = horizonte) e cor. */
  orb: { kind: "sol" | "lua"; x: number; y: number; color: string };
  /** Véu de luz quente dentro da cobertura (0 a 1). */
  interiorWarmth: number;
}

/** Hora decimal (0–24) em Brasília. */
export function brasiliaHour(nowMs: number): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: HQ_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(nowMs));
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return (h % 24) + m / 60;
}

export function scenePhaseAt(hour: number): ScenePhase {
  if (hour < 5) return "madrugada";
  if (hour < 7) return "amanhecer";
  if (hour < 17) return "dia";
  if (hour < 19) return "entardecer";
  return "noite";
}

const PALETTE: Record<
  ScenePhase,
  Omit<SceneLight, "phase" | "orb" | "label"> & { orbColor: string }
> = {
  madrugada: {
    skyTop: "#05070f",
    skyHorizon: "#16203a",
    sea: "#060b18",
    seaGlow: "#1d2a4a",
    towers: "#0b1020",
    hills: "#070b14",
    windowsLit: 0.35,
    interiorWarmth: 0.55,
    orbColor: "#dfe6f5",
  },
  amanhecer: {
    skyTop: "#2b3a67",
    skyHorizon: "#f4a26b",
    sea: "#24375e",
    seaGlow: "#f2b387",
    towers: "#1c2238",
    hills: "#18221f",
    windowsLit: 0.25,
    interiorWarmth: 0.4,
    orbColor: "#ffd29a",
  },
  dia: {
    skyTop: "#3f8fd2",
    skyHorizon: "#bfe1f4",
    sea: "#1f6f9a",
    seaGlow: "#9fd3ea",
    towers: "#5b6b7d",
    hills: "#2f5a3c",
    windowsLit: 0,
    interiorWarmth: 0.15,
    orbColor: "#fff6d8",
  },
  entardecer: {
    skyTop: "#3a2c5c",
    skyHorizon: "#f08a4b",
    sea: "#2d3557",
    seaGlow: "#f3a264",
    towers: "#241f33",
    hills: "#1d2420",
    windowsLit: 0.45,
    interiorWarmth: 0.5,
    orbColor: "#ffb36b",
  },
  noite: {
    skyTop: "#070a16",
    skyHorizon: "#1b2547",
    sea: "#080d1d",
    seaGlow: "#27375f",
    towers: "#0d1224",
    hills: "#080c15",
    windowsLit: 0.85,
    interiorWarmth: 0.7,
    orbColor: "#e8edf8",
  },
};

const PHASE_LABEL: Record<ScenePhase, string> = {
  madrugada: "madrugada",
  amanhecer: "amanhecer",
  dia: "dia claro",
  entardecer: "entardecer",
  noite: "noite",
};

/** Luz da cena para o instante dado (o sol nasce ~5h30 e se põe ~19h no verão de Balneário Camboriú). */
export function sceneLightFor(nowMs: number): SceneLight {
  const hour = brasiliaHour(nowMs);
  const phase = scenePhaseAt(hour);
  const p = PALETTE[phase];
  const isSun = hour >= 5.5 && hour < 19;
  // Sol: arco de 5h30 a 19h. Lua: arco de 19h às 5h30 (passa da meia-noite).
  const t = isSun ? (hour - 5.5) / 13.5 : (hour >= 19 ? hour - 19 : hour + 5) / 10.5;
  const clamped = Math.min(1, Math.max(0, t));
  const y = Math.sin(clamped * Math.PI);
  return {
    phase,
    label: PHASE_LABEL[phase],
    skyTop: p.skyTop,
    skyHorizon: p.skyHorizon,
    sea: p.sea,
    seaGlow: p.seaGlow,
    towers: p.towers,
    hills: p.hills,
    windowsLit: p.windowsLit,
    interiorWarmth: p.interiorWarmth,
    orb: {
      kind: isSun ? "sol" : "lua",
      x: 0.08 + clamped * 0.84,
      y: Math.round(y * 100) / 100,
      color: p.orbColor,
    },
  };
}

export type DeskGlow = "warning" | "success" | "idle";

/** Holograma da Mesa 1: âmbar processando, verde respondido, apagado em espera. */
export function conciergeGlow(status: HqConciergeStatus): DeskGlow {
  return status === "processing" ? "warning" : status === "replied" ? "success" : "idle";
}

/** Brilho das 4 mesas a partir da telemetria real. */
export function deskGlows(t: HqTelemetryState): {
  concierge: DeskGlow;
  vault: DeskGlow;
  dispatch: DeskGlow;
  governance: DeskGlow;
} {
  return {
    concierge: conciergeGlow(t.concierge.status),
    vault: t.vaultD9.status === "releasing" ? "warning" : "success",
    dispatch:
      t.dispatchOperations.cleaningsInProgress > 0
        ? "warning"
        : t.dispatchOperations.completedToday > 0
          ? "success"
          : "idle",
    governance: t.governance.hasPendingDecision ? "warning" : "idle",
  };
}
