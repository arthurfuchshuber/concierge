import { act, render, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider, QueryObserver, keepPreviousData } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Tempo real do painel (auditoria de lentidão, 02/11/2026):
 *  - um evento das tabelas ao vivo NÃO recarrega as consultas de "casca"
 *    (admin, assinatura, perfil, lista de clientes), que não dependem delas;
 *    voltar para a aba recarrega tudo;
 *  - o SIGNED_IN repetido da mesma pessoa, com o canal no ar, não refaz a
 *    assinatura das 38 tabelas.
 */

const h = vi.hoisted(() => ({
  subscribes: 0,
  statusCb: null as null | ((s: string) => void),
  /** Canal em grupos (04/12/2026): um callback de estado por canal assinado. */
  statusCbs: [] as Array<(s: string) => void>,
  changeCb: null as null | (() => void),
  authCb: null as null | ((event: string, session: unknown) => void),
  /** Como o cliente real: remover um canal dispara o callback dele com "CLOSED". */
  closeOnRemove: false,
  /** Chamadas do pulso (argumento recebido) e resposta atual. */
  pulseCalls: [] as unknown[],
  pulseReply: { pulse: "p" } as { pulse: string; counts?: string } | Promise<{ pulse: string; counts?: string }>,
}));

vi.mock("@/integrations/supabase/client", () => {
  const channel = () => {
    const ch: any = {
      on: (_t: string, _f: unknown, cb: () => void) => ((h.changeCb = cb), ch),
      subscribe: (cb: (s: string) => void) => {
        h.subscribes += 1;
        h.statusCb = cb;
        h.statusCbs.push(cb);
        ch.cb = cb;
        return ch;
      },
    };
    return ch;
  };
  return {
    supabase: {
      channel,
      removeChannel: (ch: any) => {
        if (h.closeOnRemove) ch?.cb?.("CLOSED");
      },
      realtime: { setAuth: () => {} },
      auth: {
        onAuthStateChange: (cb: (event: string, session: unknown) => void) => {
          h.authCb = cb;
          return { data: { subscription: { unsubscribe: () => {} } } };
        },
      },
    },
  };
});
vi.mock("@/lib/realtime-auth", () => ({ ensureRealtimeAuth: async () => {} }));
vi.mock("@/lib/change-pulse.functions", () => ({
  getChangePulse: (arg: unknown) => (h.pulseCalls.push(arg), h.pulseReply),
}));
vi.mock("@tanstack/react-start", () => ({ useServerFn: (fn: unknown) => fn }));

import { LiveSync, PULSE_TIMEOUT_MS, useFallbackInterval } from "@/components/LiveSync";

/** Todos os grupos do canal respondem "SUBSCRIBED" (callbacks de canais já trocados são ignorados pelo LiveSync). */
const allSubscribed = () => [...h.statusCbs].forEach((cb) => cb("SUBSCRIBED"));

function setup() {
  const qc = new QueryClient();
  const spy = vi.spyOn(qc, "invalidateQueries");
  render(
    <QueryClientProvider client={qc}>
      <LiveSync />
    </QueryClientProvider>,
  );
  return { spy, qc };
}

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
};

function predicateOf(spy: ReturnType<typeof vi.spyOn>) {
  const arg = spy.mock.calls.at(-1)?.[0] as { predicate?: (q: { queryKey: unknown[] }) => boolean } | undefined;
  return (key: string) => (arg?.predicate ? arg.predicate({ queryKey: [key] }) : true);
}

describe("LiveSync", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    h.subscribes = 0;
    h.statusCbs = [];
    h.statusCb = null;
    h.changeCb = null;
    h.authCb = null;
    h.closeOnRemove = false;
    h.pulseCalls = [];
    h.pulseReply = { pulse: "p" };
  });

  it("evento ao vivo recarrega a operação, mas não a casca", async () => {
    const { spy } = setup();
    await flush();
    spy.mockClear();
    act(() => h.changeCb!());
    act(() => {
      vi.advanceTimersByTime(130);
    });
    expect(spy).toHaveBeenCalledTimes(1);
    const live = predicateOf(spy);
    expect(live("dash-list")).toBe(true);
    expect(live("dash-occupancy")).toBe(true);
    expect(live("is-admin")).toBe(false);
    expect(live("my-subscription")).toBe(false);
    expect(live("admin-customers")).toBe(false);
  });

  it("voltar para a aba recarrega tudo, inclusive a casca", async () => {
    const { spy } = setup();
    await flush();
    spy.mockClear();
    act(() => {
      window.dispatchEvent(new Event("focus"));
      vi.advanceTimersByTime(130);
    });
    const all = predicateOf(spy);
    expect(all("is-admin")).toBe(true);
    expect(all("dash-list")).toBe(true);
  });

  it("SIGNED_IN repetido da mesma pessoa com o canal no ar não re-assina", async () => {
    setup();
    await flush();
    const grupos = h.subscribes; // uma assinatura por grupo de tabelas
    expect(grupos).toBeGreaterThan(1);
    act(() => allSubscribed());
    const session = { access_token: "t", user: { id: "u1" } };
    act(() => h.authCb!("SIGNED_IN", session)); // primeiro: registra a pessoa
    await flush();
    const before = h.subscribes;
    act(() => allSubscribed());
    act(() => h.authCb!("SIGNED_IN", session));
    act(() => h.authCb!("SIGNED_IN", session));
    await flush();
    expect(h.subscribes).toBe(before);
    // outra pessoa: refaz
    act(() => h.authCb!("SIGNED_IN", { access_token: "t2", user: { id: "u2" } }));
    await flush();
    expect(h.subscribes).toBe(before + grupos);
  });

  it("o CLOSED do canal antigo (removido ao reconectar) não vira um laço de reconexões", async () => {
    // Bug real (02/11/2026): remover o canal antigo dispara "CLOSED" nele; tratado como queda, agendava
    // outra conexão, que removia o canal atual, e assim por diante — a cada ~2 s o painel relia TODAS as
    // consultas (~23 mil chamadas por hora de uma só pessoa).
    h.closeOnRemove = true;
    const { spy } = setup();
    await flush();
    act(() => allSubscribed());
    act(() => h.authCb!("SIGNED_IN", { access_token: "t", user: { id: "u1" } }));
    await flush();
    act(() => allSubscribed());
    const before = h.subscribes;
    spy.mockClear();
    for (let i = 0; i < 20; i++) {
      await act(async () => {
        vi.advanceTimersByTime(1_000);
        await Promise.resolve();
        await Promise.resolve();
      });
      allSubscribed();
    }
    expect(h.subscribes).toBe(before);
    expect(spy).not.toHaveBeenCalled();
  });

  it("um grupo recusado (tabela fora da publicação) não derruba os demais nem a releitura ao vivo", async () => {
    const { spy } = setup();
    await flush();
    const cbs = [...h.statusCbs];
    expect(cbs.length).toBeGreaterThan(1);
    act(() => {
      cbs.slice(1).forEach((cb) => cb("SUBSCRIBED"));
      cbs[0]!("CHANNEL_ERROR");
    });
    spy.mockClear();
    // evento de qualquer grupo vivo continua recarregando a operação
    act(() => h.changeCb!());
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(spy).toHaveBeenCalled();
    // só o grupo recusado tenta de novo
    const before = h.subscribes;
    await act(async () => {
      vi.advanceTimersByTime(1_100);
    });
    expect(h.subscribes).toBe(before + 1);
  });

  it("evento de tabela mapeada relê só o que depende dela (chat não relê pendências nem registros)", async () => {
    const { spy } = setup();
    await flush();
    spy.mockClear();
    act(() => (h.changeCb as unknown as (p: unknown) => void)({ table: "property_chat_messages" }));
    act(() => {
      vi.advanceTimersByTime(130);
    });
    const live = predicateOf(spy);
    expect(live("handoff-list")).toBe(true);
    expect(live("dash-list")).toBe(true); // senha entregue no chat marca o card de chegada
    expect(live("cleaning-pendencies")).toBe(false);
    expect(live("account-records")).toBe(false);
    expect(live("dash-occupancy")).toBe(false);
    // consulta não classificada é sempre relida (seguro para telas novas); casca nunca
    expect(live("reservation-journey")).toBe(true);
    expect(live("is-admin")).toBe(false);
  });

  it("eventos acumulados somam as dependências; tabela desconhecida relê tudo", async () => {
    const { spy } = setup();
    await flush();
    spy.mockClear();
    const cb = h.changeCb as unknown as (p: unknown) => void;
    act(() => {
      cb({ table: "tasks" });
      cb({ table: "property_chat_messages" });
    });
    act(() => {
      vi.advanceTimersByTime(130);
    });
    let live = predicateOf(spy);
    expect(live("cleaning-pendencies")).toBe(true);
    expect(live("handoff-list")).toBe(true);
    expect(live("dash-occupancy")).toBe(false);
    spy.mockClear();
    act(() => cb({ table: "service_providers" }));
    act(() => {
      vi.advanceTimersByTime(130);
    });
    live = predicateOf(spy);
    expect(live("dash-occupancy")).toBe(true);
    expect(live("is-admin")).toBe(false);
  });

  it("pulso: 30 s com o canal saudável, 8 s sem ele; contagem só no pulso profundo", async () => {
    setup();
    await flush();
    expect(h.pulseCalls).toEqual([{ data: { deep: true } }]); // o primeiro pulso é profundo
    // canal ainda não saudável: 8 s
    await act(async () => {
      vi.advanceTimersByTime(8_000);
    });
    await flush();
    expect(h.pulseCalls.length).toBe(2);
    expect(h.pulseCalls[1]).toEqual({ data: { deep: false } });
    act(() => allSubscribed());
    // agenda já feita com 8 s; a seguinte passa a 30 s
    await act(async () => {
      vi.advanceTimersByTime(8_000);
    });
    await flush();
    const n = h.pulseCalls.length;
    await act(async () => {
      vi.advanceTimersByTime(29_000);
    });
    await flush();
    expect(h.pulseCalls.length).toBe(n);
    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });
    await flush();
    expect(h.pulseCalls.length).toBe(n + 1);
  });

  it("pulso profundo detecta exclusão (contagem mudou com a mesma data mais recente)", async () => {
    h.pulseReply = { pulse: "p", counts: "tasks:3" };
    const { spy } = setup();
    await flush();
    spy.mockClear();
    h.pulseReply = { pulse: "p" };
    for (let i = 0; i < 8; i++) {
      await act(async () => {
        vi.advanceTimersByTime(8_000);
      });
      await flush();
    }
    expect(spy).not.toHaveBeenCalled();
    h.pulseReply = { pulse: "p", counts: "tasks:2" };
    for (let i = 0; i < 3; i++) {
      await act(async () => {
        vi.advanceTimersByTime(8_000);
      });
      await flush();
    }
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    expect(spy).toHaveBeenCalled();
  });

  /** Avança o relógio em passos de 1 s, deixando as promessas resolverem entre eles. */
  const passar = async (segundos: number) => {
    for (let i = 0; i < segundos; i++) {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_000);
      });
    }
  };

  it("releitura periódica: no máximo 30 s com o canal saudável, 8 s sem ele", async () => {
    setup();
    await flush();
    const { result } = renderHook(() => useFallbackInterval());
    expect(result.current).toBe(8_000);
    act(() => allSubscribed());
    expect(result.current).toBe(30_000);
    act(() => h.statusCbs[0]!("CHANNEL_ERROR"));
    expect(result.current).toBe(8_000);
  });

  it("pulso que demora 14 s ainda vale: a mudança é percebida e a tela relê", async () => {
    const { spy } = setup();
    await flush();
    act(() => allSubscribed());
    h.pulseReply = new Promise((r) => setTimeout(() => r({ pulse: "p2" }), 8_000 + 14_000));
    spy.mockClear();
    await passar(21);
    expect(spy).not.toHaveBeenCalled();
    await passar(2);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["estoura o prazo", () => new Promise<never>(() => {}), PULSE_TIMEOUT_MS / 1_000],
    ["falha", () => Promise.reject(new Error("rede")), 0],
  ])("pulso que %s: a próxima verificação vem em 8 s, mesmo com o canal saudável", async (_n, resposta, duracao) => {
    setup();
    await flush();
    act(() => allSubscribed());
    await passar(8); // agenda feita antes de o canal ficar saudável
    const n = h.pulseCalls.length;
    await passar(29);
    expect(h.pulseCalls.length).toBe(n);
    const r = resposta();
    r.catch(() => { /* silent — the rejection is consumed later by the pulse */ });
    h.pulseReply = r;
    await passar(1);
    expect(h.pulseCalls.length).toBe(n + 1);
    h.pulseReply = { pulse: "p" };
    await passar(duracao + 7);
    expect(h.pulseCalls.length).toBe(n + 1);
    await passar(1);
    expect(h.pulseCalls.length).toBe(n + 2);
    // recuperou: volta a 30 s
    await passar(29);
    expect(h.pulseCalls.length).toBe(n + 2);
  });

  it("evento de guest_arrival_status relê a lista na tela e a carregada fora dela, mesmo com uma releitura em curso", async () => {
    const { qc } = setup();
    await flush();
    let versao = "antiga";
    const naTela = vi.fn(async () => {
      const v = versao;
      await new Promise((r) => setTimeout(r, 1_000));
      return v;
    });
    const foraDaTela = vi.fn(async () => versao);
    const obs = new QueryObserver(qc, { queryKey: ["dash-list", "checkin", "today"], queryFn: naTela, placeholderData: keepPreviousData });
    const sair = obs.subscribe(() => {});
    await qc.fetchQuery({ queryKey: ["dash-list", "checkin", "all"], queryFn: foraDaTela });
    // Restaurada do cache e ainda sem tela: não tem como ser relida e não pode virar erro.
    qc.setQueryData(["dash-list", "checkout", "all"], "cache");
    await passar(2);
    void obs.refetch(); // leitura que começou ANTES da mudança
    versao = "nova";
    act(() => (h.changeCb as unknown as (p: unknown) => void)({ table: "guest_arrival_status" }));
    await passar(3);
    expect(obs.getCurrentResult().data).toBe("nova");
    expect(qc.getQueryData(["dash-list", "checkin", "all"])).toBe("nova");
    expect(qc.getQueryState(["dash-list", "checkout", "all"])?.status).toBe("success");
    sair();
  });
});
