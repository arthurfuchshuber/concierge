/**
 * Indicador de rolagem SEMPRE VISÍVEL em toda janela/caixa que rola (pedido explícito do usuário).
 *
 * REGRA (29/11/2026, print do Calendário de Ocupação no iPhone): "qualquer barra de rolagem precisa ficar
 * sempre à mostra, COLADA na lateral da janela, do tooltip, da página ou do quadrante". Vale para:
 *   · caixas que rolam na VERTICAL — traço colado na borda DIREITA da área visível;
 *   · caixas que rolam na HORIZONTAL (ex.: os dias do calendário) — traço colado na borda de BAIXO;
 *   · a PÁGINA — traço colado na direita da tela, entre a barra fixa do topo e a barra fixa de baixo.
 *
 * Por quê: em celular (iOS/Android) e no emulador mobile do Chrome a barra nativa é "overlay" — o
 * `::-webkit-scrollbar` do styles.css é ignorado e a barra some (e a que aparece ao rolar fica recuada da
 * borda). Nesses ambientes a barra nativa é escondida (`html[data-scroll-indicators-active]`, styles.css) e
 * desenhamos o traço da barra global ("fio de seda", mesmos tokens `--scroll-thumb`/`--scroll-thumb-glow`).
 *
 * Em desktop com barra clássica (largura > 0) este módulo não faz nada: vale a barra global do styles.css.
 *
 * O traço é desenhado num overlay fixo no <body> (pointer-events: none), sem mexer no DOM do React nem no
 * layout. Ele segue só a parte VISÍVEL da caixa (recortada pela tela e pelos quadrantes que a contêm) e some
 * quando a caixa está coberta (janela aberta por cima).
 */

const CANDIDATES =
  '[class*="overflow-y-"], [class*="overflow-x-"], [class*="overflow-auto"], [class*="overflow-scroll"], [class*="sg-elegant-scroll"], [class*="sg-card-list"], [role="dialog"], [data-radix-scroll-area-viewport]';
const TRACK_MARGIN = 14; // mesma folga da barra global (cantos arredondados)
const THUMB_W = 2; // mesmo traço visível da barra global ("fio de seda": 2px)
const MIN_THUMB = 28;

type Box = { top: number; left: number; right: number; bottom: number };

function hasOverlayScrollbars(): boolean {
  const probe = document.createElement("div");
  probe.style.cssText = "position:absolute;top:-9999px;width:60px;height:60px;overflow:scroll;visibility:hidden";
  document.body.appendChild(probe);
  const overlay = probe.offsetWidth - probe.clientWidth === 0;
  probe.remove();
  return overlay;
}

function scrollsY(h: HTMLElement): boolean {
  if (h.scrollHeight - h.clientHeight <= 2) return false;
  const oy = getComputedStyle(h).overflowY;
  return oy === "auto" || oy === "scroll";
}

function scrollsX(h: HTMLElement): boolean {
  if (h.scrollWidth - h.clientWidth <= 2) return false;
  const ox = getComputedStyle(h).overflowX;
  return ox === "auto" || ox === "scroll";
}

/** Parte visível da caixa: recortada pela tela e por todo ancestral que recorta (overflow ≠ visible). */
function visibleBox(h: HTMLElement): Box | null {
  const r = h.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  const box: Box = {
    top: Math.max(r.top, 0),
    left: Math.max(r.left, 0),
    right: Math.min(r.right, window.innerWidth || r.right),
    bottom: Math.min(r.bottom, window.innerHeight || r.bottom),
  };
  for (let p = h.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const cs = getComputedStyle(p);
    if (cs.position === "fixed") break;
    if (cs.overflowX === "visible" && cs.overflowY === "visible") continue;
    const pr = p.getBoundingClientRect();
    box.top = Math.max(box.top, pr.top);
    box.left = Math.max(box.left, pr.left);
    box.right = Math.min(box.right, pr.right);
    box.bottom = Math.min(box.bottom, pr.bottom);
  }
  if (box.right - box.left < 8 || box.bottom - box.top < 8) return null;
  // COLADO NA MARGEM DO QUADRANTE (29/11/2026): a caixa que rola costuma ficar 1–4px para dentro do cartão que a
  // contém (respiro do contorno). O traço encosta na borda do cartão, não da caixa.
  let right = box.right;
  let bottom = box.bottom;
  let p = h.parentElement;
  for (let i = 0; p && i < 4 && p !== document.body; i++, p = p.parentElement) {
    const pr = p.getBoundingClientRect();
    const dr = pr.right - r.right;
    if (dr > 0 && dr <= 4 && pr.right <= (window.innerWidth || pr.right)) right = Math.max(right, pr.right);
    const db = pr.bottom - r.bottom;
    if (db > 0 && db <= 4 && pr.bottom <= (window.innerHeight || pr.bottom)) bottom = Math.max(bottom, pr.bottom);
  }
  // Só quando a borda da caixa está à vista (não recortada pela tela nem por um quadrante).
  if (box.right >= r.right - 0.5) box.right = Math.min(right, r.right + 4);
  if (box.bottom >= r.bottom - 0.5) box.bottom = Math.min(bottom, r.bottom + 4);
  return box;
}

/** A caixa está à vista nesse ponto (nenhuma janela/véu por cima)? */
function seenAt(h: HTMLElement, x: number, y: number): boolean {
  if (typeof document.elementFromPoint !== "function") return true;
  const hit = document.elementFromPoint(x, y);
  return !hit || h === hit || h.contains(hit);
}

/** Barra fixa (cabeçalho/menu de baixo) que cobre este ponto da tela, se houver. */
function fixedBarAt(x: number, y: number): DOMRect | null {
  if (typeof document.elementFromPoint !== "function") return null;
  for (let el = document.elementFromPoint(x, y); el && el !== document.body; el = el.parentElement) {
    const pos = getComputedStyle(el).position;
    if (pos === "fixed" || pos === "sticky") return el.getBoundingClientRect();
  }
  return null;
}

function anyWindowOpen(): boolean {
  return !!document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]');
}

export function installScrollIndicators(): () => void {
  if (typeof document === "undefined") return () => {};
  // A sonda mede a barra nativa padrão (a global do styles.css é fina).
  const forced = document.documentElement.dataset.scrollIndicators === "on";
  // Celular/tablet (toque, sem mouse) SEMPRE usa o traço desenhado (29/11/2026): no iPhone a sonda podia medir a
  // calha de 8px do `::-webkit-scrollbar` global (que o iOS não pinta) e o módulo ficava desligado — sobrava só o
  // indicador nativo, que some e fica recuado da borda.
  const touch = typeof window.matchMedia === "function" && window.matchMedia("(hover: none) and (pointer: coarse)").matches;
  if (!forced && !touch && !hasOverlayScrollbars()) return () => {};
  document.documentElement.setAttribute("data-scroll-indicators-active", "");

  const layer = document.createElement("div");
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:2147483000;overflow:hidden";
  document.body.appendChild(layer);

  // Uma chave por caixa e por eixo ("y"/"x"); a página usa a chave `page`.
  const thumbs = new Map<string, HTMLDivElement>();
  const ids = new WeakMap<Element, number>();
  let nextId = 1;
  let tracked: Array<{ el: HTMLElement; y: boolean; x: boolean }> = [];
  let raf = 0;
  let scanTimer = 0;

  const keyOf = (el: Element, axis: "y" | "x") => {
    let id = ids.get(el);
    if (!id) {
      id = nextId++;
      ids.set(el, id);
    }
    return `${id}:${axis}`;
  };

  const thumbFor = (key: string): HTMLDivElement => {
    let t = thumbs.get(key);
    if (!t) {
      t = document.createElement("div");
      t.style.cssText = `position:absolute;left:0;top:0;width:${THUMB_W}px;border-radius:9999px;background:var(--scroll-thumb);box-shadow:inset 0 0 4px var(--scroll-thumb-glow)`;
      layer.appendChild(t);
      thumbs.set(key, t);
    }
    return t;
  };

  const scan = () => {
    const next: typeof tracked = [];
    document.querySelectorAll<HTMLElement>(CANDIDATES).forEach((el) => {
      const y = scrollsY(el);
      const x = scrollsX(el);
      if (y || x) next.push({ el, y, x });
    });
    tracked = next;
    schedule();
  };

  const scheduleScan = () => {
    window.clearTimeout(scanTimer);
    scanTimer = window.setTimeout(scan, 120);
  };

  const drawY = (key: string, box: Box, scrollTop: number, scrollH: number, clientH: number, used: Set<string>) => {
    const maxScroll = scrollH - clientH;
    if (maxScroll <= 2) return;
    const visH = box.bottom - box.top;
    const margin = Math.min(TRACK_MARGIN, Math.max(0, (visH - MIN_THUMB) / 2));
    const trackH = Math.max(visH - margin * 2, 12);
    const thumbH = Math.min(trackH, Math.max(MIN_THUMB, (clientH / scrollH) * trackH));
    const top = box.top + margin + (Math.min(Math.max(scrollTop, 0), maxScroll) / maxScroll) * Math.max(trackH - thumbH, 0);
    const t = thumbFor(key);
    t.style.display = "block";
    t.style.width = `${THUMB_W}px`;
    t.style.height = `${thumbH}px`;
    // COLADO na borda direita da área visível (antes ficava 3px para dentro).
    t.style.transform = `translate(${box.right - THUMB_W}px, ${top}px)`;
    used.add(key);
  };

  const drawX = (key: string, box: Box, scrollLeft: number, scrollW: number, clientW: number, used: Set<string>) => {
    const maxScroll = scrollW - clientW;
    if (maxScroll <= 2) return;
    const visW = box.right - box.left;
    const margin = Math.min(TRACK_MARGIN, Math.max(0, (visW - MIN_THUMB) / 2));
    const trackW = Math.max(visW - margin * 2, 12);
    const thumbW = Math.min(trackW, Math.max(MIN_THUMB, (clientW / scrollW) * trackW));
    const left = box.left + margin + (Math.min(Math.max(scrollLeft, 0), maxScroll) / maxScroll) * Math.max(trackW - thumbW, 0);
    const t = thumbFor(key);
    t.style.display = "block";
    t.style.width = `${thumbW}px`;
    t.style.height = `${THUMB_W}px`;
    // COLADO na borda de baixo da área visível.
    t.style.transform = `translate(${left}px, ${box.bottom - THUMB_W}px)`;
    used.add(key);
  };

  const paint = () => {
    raf = 0;
    const used = new Set<string>();
    for (const { el, y, x } of tracked) {
      if (!el.isConnected) continue;
      const box = visibleBox(el);
      if (!box) continue;
      if (y) {
        const midY = (box.top + box.bottom) / 2;
        if (seenAt(el, box.right - 6, midY)) drawY(keyOf(el, "y"), box, el.scrollTop, el.scrollHeight, el.clientHeight, used);
      }
      if (x) {
        const midX = (box.left + box.right) / 2;
        if (seenAt(el, midX, box.bottom - 6)) drawX(keyOf(el, "x"), box, el.scrollLeft, el.scrollWidth, el.clientWidth, used);
      }
    }
    // A PÁGINA: traço na direita da tela, entre a barra fixa do topo e a de baixo; some com janela aberta.
    const page = document.scrollingElement as HTMLElement | null;
    if (page && page.scrollHeight - window.innerHeight > 2 && !anyWindowOpen()) {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const topBar = fixedBarAt(w - 4, 1);
      const bottomBar = fixedBarAt(w - 4, h - 1);
      const box: Box = {
        top: topBar && topBar.top <= 1 ? topBar.bottom : 0,
        bottom: bottomBar && bottomBar.bottom >= h - 1 ? bottomBar.top : h,
        left: 0,
        right: w,
      };
      if (box.bottom - box.top > 40) drawY("page:y", box, window.scrollY, page.scrollHeight, h, used);
    }
    for (const [key, t] of thumbs) {
      if (!used.has(key)) {
        t.remove();
        thumbs.delete(key);
      }
    }
  };

  function schedule() {
    if (!raf) raf = requestAnimationFrame(paint);
  }

  const onScroll = () => schedule();
  document.addEventListener("scroll", onScroll, true);
  window.addEventListener("resize", scheduleScan);
  window.visualViewport?.addEventListener("resize", scheduleScan);
  const mo = new MutationObserver(scheduleScan);
  mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style", "data-state"] });
  const ro = new ResizeObserver(scheduleScan);
  ro.observe(document.body);
  scan();

  return () => {
    document.removeEventListener("scroll", onScroll, true);
    window.removeEventListener("resize", scheduleScan);
    window.visualViewport?.removeEventListener("resize", scheduleScan);
    mo.disconnect();
    ro.disconnect();
    window.clearTimeout(scanTimer);
    if (raf) cancelAnimationFrame(raf);
    layer.remove();
    document.documentElement.removeAttribute("data-scroll-indicators-active");
  };
}
