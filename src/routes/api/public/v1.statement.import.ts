import { createFileRoute } from "@tanstack/react-router";
import { StatementFileError } from "@/lib/channel-statement-file.server";
import { importAirbnbStatement, type StatementDb } from "@/lib/channel-statement.server";
import {
  ApiInputError,
  ApiRuleError,
  apiHandlers,
  boolField,
  isoDateField,
  textField,
} from "@/lib/public-api/handler.server";

const MAX_CSV_BODY_BYTES = 8 * 1024 * 1024;

/** `covers`: { from, to, totals: { BRL: 123.45 } }, o período e o total que o canal mostra. Opcional. */
function coverageField(raw: unknown) {
  if (raw === undefined || raw === null) return null;
  const c = raw as { from?: unknown; to?: unknown; totals?: unknown };
  const from = isoDateField(c.from, "covers.from");
  const to = isoDateField(c.to, "covers.to");
  const totals = Object.entries(
    (c.totals && typeof c.totals === "object" ? c.totals : {}) as Record<string, unknown>,
  );
  if (
    from > to ||
    totals.length === 0 ||
    totals.some(([k, v]) => !/^[A-Z]{3}$/.test(k) || typeof v !== "number" || !Number.isFinite(v))
  )
    throw new ApiInputError(
      'O campo "covers" precisa de "from", "to" e "totals", com o total de cada moeda.',
    );
  return { from, to, totals: Object.fromEntries(totals) as Record<string, number> };
}

/** API v1: importa o arquivo de ganhos pagos de um perfil do Airbnb e devolve a conferência. */
export const Route = createFileRoute("/api/public/v1/statement/import")({
  server: {
    handlers: apiHandlers({
      POST: {
        scope: "finance:write",
        maxBodyBytes: MAX_CSV_BODY_BYTES,
        run: async ({ db, caller, body }) => {
          // O arquivo é do perfil inteiro: chave de alguns imóveis não pode gravar linhas dos outros.
          if (caller.propertyIds !== null)
            throw new ApiRuleError(
              "O extrato é da conta inteira: use uma chave com acesso a todos os imóveis.",
            );
          const profileKey = textField(body["profile_key"], "profile_key", 80);
          if (!/^\d+$/.test(profileKey))
            throw new ApiInputError('O campo "profile_key" é o número do perfil no Airbnb.');
          if (typeof body["csv"] !== "string" || !body["csv"].trim())
            throw new ApiInputError('Envie o conteúdo do arquivo no campo "csv".');
          try {
            return {
              data: await importAirbnbStatement(db as StatementDb, {
                accountOwnerId: caller.ownerId,
                profileKey,
                profileLabel: textField(body["profile_label"], "profile_label", 120),
                csv: body["csv"],
                coverage: coverageField(body["covers"]),
                dryRun:
                  body["dry_run"] === undefined ? false : boolField(body["dry_run"], "dry_run"),
              }),
            };
          } catch (e) {
            if (e instanceof StatementFileError) throw new ApiInputError(e.message);
            throw e;
          }
        },
      },
    }),
  },
});
