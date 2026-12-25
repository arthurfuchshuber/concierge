/**
 * Compilação de conferência (tarefa `compilacao` de .github/workflows/testes.yml).
 *
 * É a configuração da publicação (`vite.config.ts`) mais uma guarda: falha se um módulo do Node sobrar no pacote do
 * navegador. O Vite troca esses módulos por um objeto vazio (`__vite-browser-external`) e, na maior parte dos casos,
 * compila sem erro; o defeito só aparece no aparelho do usuário. Procurar esse nome nos arquivos gerados não basta,
 * porque a minificação o apaga: aqui a conferência é feita no grafo do pacote, depois do descarte do código sem uso.
 */
import type { ConfigEnv, Plugin, UserConfig } from "vite";
import base from "./vite.config";

function semModuloDoNodeNoNavegador(): Plugin {
  return {
    name: "conferir-pacote-do-navegador",
    apply: "build",
    applyToEnvironment: (ambiente) => ambiente.name === "client",
    generateBundle(_opcoes, pacote) {
      const noPacote = new Set(
        Object.values(pacote).flatMap((parte) => (parte.type === "chunk" ? parte.moduleIds : [])),
      );
      const achados = Object.values(pacote).flatMap((parte) =>
        parte.type !== "chunk"
          ? []
          : Object.entries(parte.modules)
              .filter(([id, m]) => id.includes("__vite-browser-external") && m.renderedLength > 0)
              .map(([id]) => {
                const info = this.getModuleInfo(id);
                const quem = [...(info?.importers ?? []), ...(info?.dynamicImporters ?? [])].filter(
                  (i) => noPacote.has(i),
                );
                return `${parte.fileName}: importado por ${quem.join(", ") || "módulo não identificado"}`;
              }),
      );
      if (achados.length) {
        this.error(
          `Módulo do Node no pacote do navegador (__vite-browser-external):\n${achados.join("\n")}`,
        );
      }
      this.info("Nenhum módulo do Node no pacote do navegador.");
    },
  };
}

export default async (ambiente: ConfigEnv): Promise<UserConfig> => {
  const config = await (typeof base === "function" ? base(ambiente) : base);
  return { ...config, plugins: [...(config.plugins ?? []), semModuloDoNodeNoNavegador()] };
};
