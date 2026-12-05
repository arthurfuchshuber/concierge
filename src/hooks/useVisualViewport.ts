import { useEffect, useState } from "react";

/**
 * Geometria da área REALMENTE visível da tela.
 *
 * Pedido explícito (08/09/2026, terceira vez): "ao abrir o teclado, ambos os
 * chats precisam fixar o cabeçalho na tela".
 *
 * POR QUE A PRIMEIRA E A SEGUNDA TENTATIVA FALHARAM
 *
 * A primeira usou `100dvh`, que não é respeitado por todos os navegadores. A
 * segunda calculava "quanto o teclado cobre" como
 * `window.innerHeight - visualViewport.height` e encolhia o painel por esse
 * tanto. Isso funciona no iOS, onde o teclado se sobrepõe à página sem mudar
 * `innerHeight` — e **não funciona no Android**, onde a janela encolhe sozinha
 * quando o teclado abre. Lá a conta dá zero, o hook devolvia zero e nada
 * acontecia. Os dois chats seguiram perdendo o cabeçalho no Android, que é
 * justamente o aparelho testado.
 *
 * O QUE ESTA VERSÃO FAZ
 *
 * Para de tentar adivinhar o teclado e passa a devolver a geometria da visual
 * viewport: onde ela começa (`top`) e qual a altura dela (`height`). Um painel
 * ancorado nesses dois números ocupa exatamente a área visível nos dois
 * sistemas — sem depender de qual estratégia o navegador escolheu. É a mesma
 * medida que o navegador usa para decidir o que mostrar.
 *
 * Fora do navegador, ou sem a API, devolve a janela inteira: o layout se
 * comporta como antes.
 */
export type ViewportBox = {
  /** Distância do topo da janela até o começo da área visível. */
  top: number;
  /** Altura da área visível, já sem o teclado. */
  height: number;
  /** Há teclado (ou algo grande) cobrindo a tela. */
  keyboardOpen: boolean;
  /** Pixels cobertos na parte de baixo — usado só onde o painel é ancorado
   * pelo rodapé (a janela do desktop). Lido aqui para nenhum componente
   * precisar tocar em `window` durante o render, o que quebraria no SSR. */
  covered: number;
};

function read(): ViewportBox {
  if (typeof window === "undefined") return { top: 0, height: 0, keyboardOpen: false, covered: 0 };
  const vv = window.visualViewport;
  if (!vv) return { top: 0, height: window.innerHeight, keyboardOpen: false, covered: 0 };
  return {
    top: Math.round(vv.offsetTop),
    height: Math.round(vv.height),
    covered: Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)),
    // Serve só para decisões cosméticas (área segura do aparelho, por exemplo).
    // O posicionamento NÃO depende deste sinal.
    keyboardOpen: window.innerHeight - vv.height - vv.offsetTop > 80 || vv.offsetTop > 8,
  };
}

export function useVisualViewport(): ViewportBox {
  const [box, setBox] = useState<ViewportBox>(() => read());

  useEffect(() => {
    const vv = typeof window !== "undefined" ? window.visualViewport : undefined;
    const update = () => setBox(read());
    update();
    if (vv) {
      vv.addEventListener("resize", update);
      vv.addEventListener("scroll", update);
    }
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      if (vv) {
        vv.removeEventListener("resize", update);
        vv.removeEventListener("scroll", update);
      }
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);

  return box;
}

/**
 * Estilo pronto para um overlay de tela cheia que precisa respeitar o teclado.
 * Substitui `fixed inset-0`: mesma ideia, mas colado na área visível de
 * verdade — é isso que mantém o cabeçalho do chat na tela.
 */
export function viewportOverlayStyle(box: ViewportBox): {
  position: "fixed";
  left: 0;
  right: 0;
  top: number;
  height: number;
} {
  return { position: "fixed", left: 0, right: 0, top: box.top, height: box.height };
}

// Travas ativas (o chat e o assistente podem pedir ao mesmo tempo). Só a primeira trava
// guarda o estado original e só a última destrava — assim uma troca rápida de uma janela
// para a outra não faz o `overflow` do body piscar.
let lockCount = 0;
let savedOverflow = "";
let savedPaddingRight = "";
let releaseTimer: number | null = null;
const RELEASE_DELAY_MS = 120;

function applyLock() {
  if (releaseTimer !== null) {
    window.clearTimeout(releaseTimer);
    releaseTimer = null;
    return; // ainda travado: religou antes de soltar, nada muda na tela
  }
  const body = document.body;
  savedOverflow = body.style.overflow;
  savedPaddingRight = body.style.paddingRight;
  // Compensa a barra de rolagem que some, para o layout não "pular" de lado.
  const scrollbar = window.innerWidth - document.documentElement.clientWidth;
  if (scrollbar > 0) body.style.paddingRight = `${scrollbar}px`;
  body.style.overflow = "hidden";
}
function releaseLock() {
  if (releaseTimer !== null) window.clearTimeout(releaseTimer);
  releaseTimer = window.setTimeout(() => {
    releaseTimer = null;
    document.body.style.overflow = savedOverflow;
    document.body.style.paddingRight = savedPaddingRight;
  }, RELEASE_DELAY_MS);
}

/**
 * Trava a rolagem da PÁGINA enquanto um overlay de chat está aberto.
 *
 * Segunda metade da correção do cabeçalho (a primeira é
 * `interactive-widget=resizes-content`, no meta viewport — ver __root.tsx).
 * Mesmo com o viewport encolhendo certo, o navegador ainda tenta rolar a
 * página para revelar o campo em foco. Como o overlay é `position: fixed`,
 * essa rolagem não move o overlay — mas move tudo atrás dele e, em alguns
 * aparelhos, arrasta o viewport visual junto. Travando o body, não há o que
 * rolar: o teclado abre, o overlay encolhe e o cabeçalho fica onde está.
 */
export function useLockBodyScroll(active: boolean): void {
  useEffect(() => {
    if (!active || typeof document === "undefined" || typeof window === "undefined") return;
    // Só no celular, onde o chat ocupa a tela inteira. No desktop os dois
    // painéis são janelas flutuantes: a página atrás continua sendo usada e
    // travar a rolagem dela deixaria o painel/lista congelados.
    const mq = window.matchMedia("(max-width: 767.98px)");
    let mine = false;
    const apply = () => {
      if (mq.matches && !mine) {
        mine = true;
        lockCount += 1;
        if (lockCount === 1) applyLock();
      } else if (!mq.matches && mine) {
        mine = false;
        lockCount -= 1;
        if (lockCount === 0) releaseLock();
      }
    };
    apply();
    mq.addEventListener("change", apply);
    return () => {
      mq.removeEventListener("change", apply);
      if (mine) {
        lockCount -= 1;
        if (lockCount === 0) releaseLock();
      }
    };
  }, [active]);
}
