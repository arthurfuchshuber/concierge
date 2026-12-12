import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { HqTelemetryState } from "@/lib/hq/hq-telemetry";
import { brasiliaHour, sceneLightFor, type SceneLight } from "@/lib/hq/hq-scene";
import { HqDesks } from "@/components/hq/hq-desks";

/**
 * WORLD HQ · FASE HQ-2 (12/12/2026) — cena da cobertura envidraçada no alto de um arranha-céu da orla de
 * Balneário Camboriú (pé-direito duplo, vidro canelado, montantes de latão escovado, piso de concreto polido com
 * veios de mármore escuro) e as 4 mesas operacionais por cima.
 *
 * Carregada SÓ sob demanda (`React.lazy` em `WorldHqPage`, que por sua vez já é sob demanda na rota `/admin/hq`).
 * A vista é uma ilustração vetorial própria (SVG, sem foto e sem download de imagem): nítida em qualquer tela,
 * inclusive 4K, e sem custo de rede. A luz muda com a hora de Brasília (`sceneLightFor`), recalculada a cada
 * minuto por um relógio LOCAL: a cena nunca consulta o banco.
 *
 * As cores da vista e do cenário são decorativas (céu, mar, prédios, latão) e por isso ficam aqui, fora dos
 * tokens; toda informação das mesas usa tokens semânticos (`hq-desks.tsx`).
 */

const W = 1600;
const H = 500;
const HORIZON = 318;
const SHORE = 404;

type Tower = { x: number; w: number; h: number; spire?: boolean };

/** Orla da Praia Central (arco suave) com os prédios mais altos ao centro-norte, como em BC. Determinístico. */
function buildTowers(): Tower[] {
  const out: Tower[] = [];
  let seed = 7;
  const rnd = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };
  for (let x = 190; x < 1440;) {
    const w = 16 + Math.round(rnd() * 22);
    const center = 1 - Math.abs((x - 980) / 820);
    const h = Math.round(58 + center * 120 + rnd() * 70);
    out.push({ x, w, h });
    x += w + 3 + Math.round(rnd() * 5);
  }
  // Torres gêmeas e o arranha-céu mais alto, com agulha.
  out.push({ x: 905, w: 30, h: 262 }, { x: 941, w: 30, h: 262 });
  out.push({ x: 1062, w: 26, h: 300, spire: true });
  out.push({ x: 1012, w: 24, h: 236 });
  return out;
}

function baseY(x: number): number {
  // a faixa de areia desenha um arco (a baía); os prédios acompanham
  const t = (x - 800) / 800;
  return SHORE - 6 + t * t * 18;
}

export function BcSkyline({ light }: { light: SceneLight }) {
  const towers = useMemo(buildTowers, []);
  const orbX = light.orb.x * W;
  const orbY = HORIZON - 12 - light.orb.y * 230;
  const night = light.phase === "noite" || light.phase === "madrugada";
  return (
    <svg
      role="img"
      aria-label={`Vista da orla de Balneário Camboriú (${light.label})`}
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMax slice"
      className="absolute inset-0 h-full w-full"
      data-phase={light.phase}
    >
      <defs>
        <linearGradient id="hq-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={light.skyTop} />
          <stop offset="100%" stopColor={light.skyHorizon} />
        </linearGradient>
        <linearGradient id="hq-sea" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={light.seaGlow} />
          <stop offset="100%" stopColor={light.sea} />
        </linearGradient>
        <radialGradient id="hq-orb">
          <stop offset="0%" stopColor={light.orb.color} stopOpacity="0.9" />
          <stop offset="100%" stopColor={light.orb.color} stopOpacity="0" />
        </radialGradient>
        <pattern id="hq-windows" width="7" height="9" patternUnits="userSpaceOnUse">
          <rect x="1.5" y="2" width="3" height="4" fill="#ffd9a0" />
        </pattern>
      </defs>

      <rect width={W} height={HORIZON + 2} fill="url(#hq-sky)" />
      {night
        ? Array.from({ length: 40 }, (_, i) => (
            <circle
              key={i}
              cx={(i * 397) % W}
              cy={18 + ((i * 131) % 170)}
              r={i % 5 === 0 ? 1.4 : 0.8}
              fill="#ffffff"
              opacity={0.55}
            />
          ))
        : null}
      <circle cx={orbX} cy={orbY} r={70} fill="url(#hq-orb)" />
      <circle cx={orbX} cy={orbY} r={light.orb.kind === "sol" ? 20 : 15} fill={light.orb.color} />

      {/* morros nas duas pontas da baía */}
      <path
        d={`M0 ${HORIZON + 6} C 90 210, 190 205, 330 ${HORIZON + 4} L 0 ${HORIZON + 8} Z`}
        fill={light.hills}
      />
      <path
        d={`M1250 ${HORIZON + 6} C 1380 215, 1500 190, ${W} 240 L ${W} ${HORIZON + 8} Z`}
        fill={light.hills}
      />

      {/* mar, reflexo e ilhota */}
      <rect y={HORIZON} width={W} height={H - HORIZON} fill="url(#hq-sea)" />
      <rect
        x={orbX - 40}
        y={HORIZON + 2}
        width={80}
        height={70}
        fill={light.orb.color}
        opacity={0.12}
      />
      <path d={`M300 ${HORIZON + 26} q 30 -18 62 0 z`} fill={light.hills} opacity={0.9} />
      {[0, 1, 2].map((i) => (
        <path
          key={i}
          d={`M${120 + i * 420} ${HORIZON + 40 + i * 12} q 60 -6 120 0 t 120 0`}
          stroke="#ffffff"
          strokeOpacity={0.18}
          strokeWidth={1.2}
          fill="none"
        />
      ))}

      {/* prédios da orla */}
      {towers.map((t, i) => {
        const y = baseY(t.x + t.w / 2) - t.h;
        return (
          <g key={i}>
            <rect x={t.x} y={y} width={t.w} height={t.h} fill={light.towers} />
            {light.windowsLit > 0 ? (
              <rect
                x={t.x}
                y={y}
                width={t.w}
                height={t.h}
                fill="url(#hq-windows)"
                opacity={light.windowsLit * (0.55 + ((i * 37) % 45) / 100)}
              />
            ) : (
              <rect
                x={t.x + t.w * 0.55}
                y={y}
                width={t.w * 0.45}
                height={t.h}
                fill="#ffffff"
                opacity={0.08}
              />
            )}
            {t.spire ? (
              <rect x={t.x + t.w / 2 - 1.5} y={y - 46} width={3} height={46} fill={light.towers} />
            ) : null}
          </g>
        );
      })}

      {/* faixa de areia e calçadão com postes acesos à noite */}
      <path
        d={`M0 ${SHORE + 30} Q 800 ${SHORE - 18} ${W} ${SHORE + 30} L ${W} ${H} L 0 ${H} Z`}
        fill="#d9c7a3"
        opacity={night ? 0.35 : 0.9}
      />
      {night
        ? Array.from({ length: 28 }, (_, i) => {
            const x = 140 + i * 48;
            return (
              <circle key={i} cx={x} cy={baseY(x) + 6} r={1.8} fill="#ffd28a" opacity={0.85} />
            );
          })
        : null}
    </svg>
  );
}

/** Fachada de vidro canelado com montantes de latão e a linha do mezanino (pé-direito duplo). */
function GlassFacade({ warmth }: { warmth: number }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0">
      <div className="absolute inset-0 bg-[repeating-linear-gradient(90deg,rgba(255,255,255,0.07)_0px,rgba(255,255,255,0.07)_2px,transparent_2px,transparent_13px)]" />
      {[0, 25, 50, 75, 100].map((left) => (
        <span
          key={left}
          className="absolute inset-y-0 w-[3px] -translate-x-1/2 bg-[linear-gradient(180deg,#e2c48e,#a67c3d,#e2c48e)] opacity-80"
          style={{ left: `${left}%` }}
        />
      ))}
      <span className="absolute inset-x-0 top-[46%] h-[3px] bg-[linear-gradient(90deg,#a67c3d,#e2c48e,#a67c3d)] opacity-70" />
      <span className="absolute inset-x-0 top-0 h-[6px] bg-[linear-gradient(90deg,#a67c3d,#e2c48e,#a67c3d)] opacity-80" />
      <div
        className="absolute inset-x-0 bottom-0 h-1/2"
        style={{
          background: `linear-gradient(0deg, rgba(255,176,96,${(warmth * 0.28).toFixed(3)}), transparent)`,
        }}
      />
    </div>
  );
}

function brasiliaClock(nowMs: number): string {
  const h = brasiliaHour(nowMs);
  return `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.round((h % 1) * 60) % 60).padStart(2, "0")}`;
}

export default function PenthouseScene({
  telemetry,
  tvMode = false,
}: {
  telemetry: HqTelemetryState;
  tvMode?: boolean;
}) {
  // Relógio LOCAL (sem rede): a luz da vista acompanha a hora de Brasília.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  const light = sceneLightFor(now);
  const floor: CSSProperties = {
    background:
      "repeating-linear-gradient(115deg, transparent 0 46px, color-mix(in oklab, var(--foreground) 5%, transparent) 46px 47px), linear-gradient(180deg, color-mix(in oklab, var(--foreground) 10%, var(--background)), color-mix(in oklab, var(--foreground) 4%, var(--background)))",
  };

  return (
    <div
      data-hq-scene
      data-phase={light.phase}
      className={`relative isolate mt-4 w-full min-w-0 max-w-full overflow-hidden mx-auto 2xl:max-w-[1920px] rounded-[22px] border border-border bg-card ${
        tvMode ? "flex flex-1 flex-col" : ""
      }`}
    >
      {/* vista: pé-direito duplo envidraçado */}
      <div
        className={`relative w-full overflow-hidden ${
          tvMode
            ? "h-[36vh] shrink-0"
            : "h-[170px] sm:h-[220px] md:h-[280px] xl:h-[340px] 2xl:h-[520px]"
        }`}
      >
        <BcSkyline light={light} />
        <GlassFacade warmth={light.interiorWarmth} />
        <p className="absolute bottom-2 left-3 right-3 min-w-0 break-words text-[10.5px] uppercase tracking-[0.18em] text-white/85 drop-shadow sm:left-5">
          Balneário Camboriú · {brasiliaClock(now)} em Brasília
        </p>
      </div>

      {/* piso de concreto polido com veios de mármore e as 4 mesas */}
      <div
        className={`relative min-w-0 px-3 pb-5 pt-4 sm:px-5 md:px-8 md:pb-8 md:[perspective:2200px] ${tvMode ? "flex-1" : ""}`}
        style={floor}
      >
        <span
          aria-hidden
          className="absolute inset-x-0 top-0 h-[3px] bg-[linear-gradient(90deg,#a67c3d,#e2c48e,#a67c3d)] opacity-70"
        />
        <div className="relative mx-auto grid w-full min-w-0 max-w-[1680px] gap-4 md:grid-cols-2 md:gap-6 md:origin-top md:[transform:rotateX(4deg)] 2xl:gap-8">
          <HqDesks telemetry={telemetry} />
        </div>
      </div>
    </div>
  );
}
