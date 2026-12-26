import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { advanceArrival } from "@/lib/dashboard.functions";
import { track } from "@/lib/trail";
import {
  carregarEtapas,
  configurarEtapas,
  ouvirEtapas,
  processarEtapas,
  type TrabalhoEtapa,
} from "@/lib/offline/stage-outbox";

/**
 * Mantém viva a fila de avanços de etapa guardada no aparelho (check-in,
 * check-out, liberado à limpeza, limpeza concluída, "Limpeza não será
 * realizada"): entrega ao abrir o painel, ao voltar a internet, ao voltar
 * para a aba e a cada 15 s.
 */
const NOME_ETAPA: Record<TrabalhoEtapa["from"], string> = {
  checkin: "check-in",
  stay: "check-out",
  checkout: "check-out",
  cleaning: "limpeza",
};
function nomeEtapa(job: TrabalhoEtapa): string {
  return job.skipCleaning ? "limpeza" : NOME_ETAPA[job.from];
}
const ehLimpeza = (job: TrabalhoEtapa) => nomeEtapa(job) === "limpeza";
export function StageOutboxRunner() {
  const qc = useQueryClient();

  useEffect(() => {
    configurarEtapas((job) =>
      advanceArrival({
        data: {
          ...(job.logId ? { logId: job.logId } : {}),
          ...(job.reservationId ? { reservationId: job.reservationId } : {}),
          from: job.from,
          ...(job.cleaningType ? { cleaningType: job.cleaningType } : {}),
          ...(job.skipCleaning ? { skipCleaning: true } : {}),
        },
      }),
    );
    const pos = { position: "top-center" as const };
    const refrescar = () => {
      for (const k of ["dash-list", "dash-eng", "dash-cleaning-stats", "dash-occupancy"]) {
        void qc.invalidateQueries({ queryKey: [k] });
      }
    };

    const sair = ouvirEtapas((e) => {
      if (e.tipo === "mudou") {
        // Reaplica o filtro de pendentes nas listas já carregadas.
        void qc.invalidateQueries({ queryKey: ["dash-list"] });
        return;
      }
      const id = `etapa-${e.job.rowId}`;
      if (e.tipo === "concluida") {
        refrescar();
        // A etapa já tinha sido concluída por outra pessoa/IA (tela desatualizada): o servidor não reescreve nada
        // e a tela avisa quem fez e quando, em vez de fingir que foi este toque.
        const r = e.resultado as { alreadyDone?: boolean; doneAt?: string | null; doneNote?: string | null } | undefined;
        if (r?.alreadyDone) {
          const hora = r.doneAt
            ? new Date(r.doneAt).toLocaleTimeString("pt-BR", {
                hour: "2-digit",
                minute: "2-digit",
                timeZone: "America/Sao_Paulo",
              })
            : null;
          toast.info(`${ehLimpeza(e.job) ? "Esta" : "Este"} ${nomeEtapa(e.job)} já estava ${ehLimpeza(e.job) ? "concluída" : "concluído"}`, {
            id,
            description: [e.job.rotulo, r.doneNote, hora ? `às ${hora}` : null].filter(Boolean).join(" · ") || undefined,
            ...pos,
          });
        } else if (e.job.tentativas > 0) {
          toast.success("Etapa sincronizada com a central", { id, description: e.job.rotulo, duration: 4000, ...pos });
        } else {
          toast.dismiss(id);
        }
      } else if (e.tipo === "pendente") {
        track({
          type: "stage_sync_pending",
          label: "Avanço de etapa aguardando conexão",
          category: "ERROR",
          severity: "warning",
          metadata: { rowId: e.job.rowId, from: e.job.from, tentativas: e.job.tentativas, erro: e.erro },
        });
        toast.message("Gravado no aparelho · sincronizando…", {
          id,
          description: `${e.job.rotulo} — será enviado sozinho assim que a internet estabilizar.`,
          duration: 6000,
          ...pos,
        });
      } else if (e.tipo === "recusada") {
        refrescar();
        track({
          type: "stage_sync_rejected",
          label: "Avanço de etapa recusado pelo servidor",
          category: "ERROR",
          severity: "error",
          metadata: { rowId: e.job.rowId, from: e.job.from, erro: e.erro },
        });
        toast.error(`Não foi possível concluir ${ehLimpeza(e.job) ? "a" : "o"} ${nomeEtapa(e.job)}`, {
          id,
          description: `${e.job.rotulo}: ${e.erro}`,
          duration: 8000,
          ...pos,
        });
      }
    });

    void carregarEtapas().then(() => processarEtapas());
    const tick = window.setInterval(() => void processarEtapas(), 15_000);
    const aoVoltar = () => {
      if (document.visibilityState === "visible") void processarEtapas();
    };
    const aoConectar = () => void processarEtapas();
    document.addEventListener("visibilitychange", aoVoltar);
    window.addEventListener("online", aoConectar);
    return () => {
      sair();
      window.clearInterval(tick);
      document.removeEventListener("visibilitychange", aoVoltar);
      window.removeEventListener("online", aoConectar);
    };
  }, [qc]);

  return null;
}
