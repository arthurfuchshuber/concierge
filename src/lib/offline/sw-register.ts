/**
 * O REGISTRO DO CACHE OFFLINE — e o cuidado que ele exige (11/09/2026).
 *
 * REGRA DE OURO: não roubar o escopo de quem já está lá. Se já existe um
 * service worker registrado em "/", ele é um dos de push — e ele já carrega
 * `sw-cache.js` por dentro (`importScripts`). Registrar outro arquivo no mesmo
 * escopo criaria um registro NOVO e descartaria o antigo, levando junto a
 * inscrição de push da pessoa. Ou seja: quem tem notificação perderia a
 * notificação para ganhar cache. Não.
 *
 * Então só registramos quando o escopo está livre — o caso de quem nunca
 * ativou notificação, que é a maioria.
 *
 * E O BOTÃO DE DESLIGAMENTO. Service worker é a peça mais perigosa de um app
 * na web: mal configurado, ele serve a versão velha para sempre e a correção
 * que você publicar não chega em ninguém. Por isso existe `desligarOffline()`,
 * exposto em `window.desligarOffline` — em qualquer aparelho, abrindo o
 * console, uma chamada apaga os caches e remove o registro. Espero nunca
 * precisar; é justamente por isso que tem que existir antes.
 */

const CAMINHO = "/sw-cache.js";
const ESCOPO = "/";

function suportado(): boolean {
  return typeof navigator !== "undefined" && "serviceWorker" in navigator;
}

/** Manda o service worker que estiver no comando esvaziar os caches. */
export async function limparCachesDoNavegador(): Promise<void> {
  if (!suportado()) return;
  try {
    navigator.serviceWorker.controller?.postMessage({ tipo: "ci-limpar-cache" });
  } catch {
    /* silent — service worker controller may not be active */
  }
  // Direto também: se nenhum service worker estiver no comando, a mensagem
  // acima cai no vazio e os caches ficariam lá.
  try {
    if (typeof caches !== "undefined") {
      const nomes = await caches.keys();
      await Promise.all(nomes.filter((n) => n.startsWith("ci-")).map((n) => caches.delete(n)));
    }
  } catch {
    /* silent — cache storage API may fail or be restricted */
  }
}

/** Desliga tudo: caches fora, registro removido. Rede de segurança. */
export async function desligarOffline(): Promise<void> {
  await limparCachesDoNavegador();
  if (!suportado()) return;
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map((r) => r.unregister()));
  } catch {
    /* silent — service worker registrations may fail */
  }
}

/**
 * A CORRIDA QUE PRECISAVA SER ELIMINADA (11/09/2026).
 *
 * O registro do cache acontece no boot; o registro do push acontece quando a
 * pessoa toca em "Ativar". Normalmente há segundos entre um e outro — MENOS no
 * primeiro acesso do hóspede, onde a tela de notificações aparece logo na
 * abertura. Se as duas chamadas se cruzarem e a do cache resolver por último,
 * o script que fica valendo no escopo é o `sw-cache.js`, que não tem tratador
 * de `push`: a inscrição existiria e nenhuma notificação chegaria. Silencioso,
 * intermitente e quase impossível de reproduzir.
 *
 * Por isso quem vai registrar push ESPERA o registro do cache terminar. Os
 * dois fluxos de push chamam isto antes de `register()`.
 */
let registroEmAndamento: Promise<void> | null = null;

export function aguardarRegistroDeCache(): Promise<void> {
  // O `.catch` não é decoração: quem chama isto é o fluxo de ATIVAR
  // NOTIFICAÇÃO. Se esta promessa rejeitasse, o `await` lá estouraria e a
  // pessoa veria "Erro ao ativar notificações" por causa do cache — que não
  // tem nada a ver com push. O registro do cache nunca pode atrapalhar o
  // caminho feliz do botão Ativar.
  return (registroEmAndamento ?? Promise.resolve()).catch(() => { /* silent — offline cache registration must not block push activation */ });
}

export async function registrarCacheOffline(): Promise<void> {
  if (registroEmAndamento) return registroEmAndamento;
  ouvirTrocaDeVersao();
  registroEmAndamento = registrarAgora();
  return registroEmAndamento;
}

/**
 * TROCA DE VERSÃO DO SERVICE WORKER (08/12/2026).
 *
 * Quando um service worker novo assume (`controllerchange`) ou avisa que
 * entrou no comando (`ci-nova-versao-publicada`, enviado no `activate` de
 * `sw-cache.js`), a página recarrega uma vez — senão ela seguiria rodando o
 * JavaScript antigo sob o worker novo.
 *
 * Cuidados:
 *  - Só recarrega se a página JÁ estava sob um service worker ao abrir. Na
 *    primeira instalação o `clients.claim()` também dispara `controllerchange`,
 *    e recarregar aí seria uma recarga inútil logo no primeiro acesso.
 *  - Uma recarga por página (`recarregando`), nunca em laço.
 *  - Com a aba em segundo plano, espera ela voltar a ficar visível.
 * Complementa (não substitui) `useAppVersionWatcher` (`src/lib/app-version.ts`),
 * que compara a build do servidor e purga o HTML/arquivos guardados: o worker
 * só muda quando os bytes de `public/sw-*.js` mudam, a build muda a cada deploy.
 */
let ouvindoVersao = false;
let recarregando = false;
/** Intervalo mínimo entre checagens de atualização do worker ao voltar para o app. */
export const INTERVALO_UPDATE_MS = 30_000;
let ultimaChecagem = 0;

export function recarregarPorVersaoNova(): void {
  if (recarregando) return;
  recarregando = true;
  const agora = () => window.location.reload();
  if (document.visibilityState === "visible") {
    agora();
    return;
  }
  const quandoVisivel = () => {
    if (document.visibilityState !== "visible") return;
    document.removeEventListener("visibilitychange", quandoVisivel);
    agora();
  };
  document.addEventListener("visibilitychange", quandoVisivel);
}

/** Pede ao navegador que confira se há service worker novo (no boot e ao voltar do segundo plano). */
export async function procurarAtualizacao(agora = Date.now()): Promise<void> {
  if (!suportado()) return;
  if (agora - ultimaChecagem < INTERVALO_UPDATE_MS) return;
  ultimaChecagem = agora;
  try {
    const reg = await navigator.serviceWorker.getRegistration(ESCOPO);
    await reg?.update();
  } catch {
    /* silent — offline or unready service worker retries on next event */
  }
}

function ouvirTrocaDeVersao(): void {
  if (ouvindoVersao || !suportado() || typeof window === "undefined") return;
  if (import.meta.env.DEV) return;
  ouvindoVersao = true;
  const jaControlada = !!navigator.serviceWorker.controller;
  try {
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (jaControlada) recarregarPorVersaoNova();
    });
    navigator.serviceWorker.addEventListener("message", (event: MessageEvent) => {
      const tipo = (event.data as { tipo?: unknown } | null)?.tipo;
      if (tipo === "ci-nova-versao-publicada" && jaControlada) recarregarPorVersaoNova();
    });
  } catch {
    /* silent — browser without service worker lifecycle events falls back to app version check */
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void procurarAtualizacao();
  });
}

async function registrarAgora(): Promise<void> {
  if (!suportado()) return;
  // Em desenvolvimento o service worker só atrapalha: ele guarda o bundle e
  // esconde a recarga a quente.
  if (import.meta.env.DEV) return;

  try {
    const existente = await navigator.serviceWorker.getRegistration(ESCOPO);
    if (existente) {
      // Já há alguém no escopo (um dos de push). Ele carrega o cache por
      // dentro; só pedimos que procure atualização do script (a cada abertura).
      ultimaChecagem = Date.now();
      void existente.update().catch(() => { /* silent — service worker update check is best effort */ });
      return;
    }
    await navigator.serviceWorker.register(CAMINHO, { scope: ESCOPO });
  } catch {
    /* silent — private mode or unsupported service worker proceeds without caching */
  }
}

/** Guarda a última rota aberta — a rede de segurança do "abriu em branco". */
const CHAVE_ROTA = "ci-ultima-rota";

/**
 * Só caminho interno do próprio app: uma barra só no início, sem "\\" nem caracteres de controle.
 * "//host" e "/\\host" são endereços de OUTRO site para o navegador e nunca são guardados nem retomados.
 */
export function rotaInternaSegura(caminho: string | null | undefined): caminho is string {
  return typeof caminho === "string" && /^\/(?![/\\])[^\\\u0000-\u001f]*$/.test(caminho);
}

export function lembrarRota(caminho: string): void {
  try {
    if (!rotaInternaSegura(caminho)) return;
    // A landing ("/") nunca é guardada: ela é justamente a tela que o atalho
    // do app abre sozinho, e guardá-la apagaria a última página de verdade.
    if (caminho && caminho !== "/auth" && caminho !== "/")
      window.localStorage.setItem(CHAVE_ROTA, caminho);
  } catch {
    /* silent — browser storage may be restricted */
  }
}

export function ultimaRota(): string | null {
  try {
    const salvo = window.localStorage.getItem(CHAVE_ROTA);
    return rotaInternaSegura(salvo) ? salvo : null;
  } catch {
    /* silent — browser storage may be restricted */
    return null;
  }
}

export function esquecerRota(): void {
  try {
    window.localStorage.removeItem(CHAVE_ROTA);
  } catch {
    /* silent — browser storage may be restricted */
  }
}
