/**
 * Preenche o financeiro das reservas antigas com o CSV de transações pagas do Airbnb:
 *   bun scripts/backfill-airbnb-finance.ts <caminho-do-arquivo.csv> [--dry-run] [--overwrite] [--owner=<id da conta>]
 * Precisa de SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY (o Bun lê o `.env` sozinho).
 * Rode um arquivo por vez: o CSV de cada anfitrião traz o total das reservas dos anúncios dele.
 */
import { readFileSync } from "node:fs";
import { reconcileHistoricalReservationsFromCsv } from "../src/lib/airbnb-csv-payout-backfill.server";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--"));
const unknown = args.filter(
  (a) =>
    a.startsWith("--") && !["--dry-run", "--overwrite"].includes(a) && !a.startsWith("--owner="),
);
if (!file || unknown.length > 0) {
  if (unknown.length > 0) console.error(`Opção desconhecida: ${unknown.join(", ")}`);
  console.error(
    "Uso: bun scripts/backfill-airbnb-finance.ts <arquivo.csv> [--dry-run] [--overwrite] [--owner=<id da conta>]",
  );
  process.exit(2);
}

try {
  const r = await reconcileHistoricalReservationsFromCsv({
    csvContent: readFileSync(file, "utf8"),
    dryRun: args.includes("--dry-run"),
    overwrite: args.includes("--overwrite"),
    accountOwnerId:
      args.find((a) => a.startsWith("--owner="))?.slice("--owner=".length) || undefined,
  });
  console.log(r.dryRun ? "\nSIMULAÇÃO: nada foi gravado.\n" : "\nReconciliação concluída.\n");
  console.table({
    "Linhas no CSV": r.totalCsvRows,
    "Reservas localizadas": r.matchedReservations,
    [r.dryRun ? "Seriam atualizadas" : "Atualizadas"]: r.updatedReservations,
    "Já tinham valor": r.skippedAlreadyFilled,
    "Canceladas ou duplicadas": r.skippedNotConfirmed,
    "Falta o CSV do anfitrião": r.cohostShareOnlyCodes.length,
    "Valores que não fecham": r.inconsistentCodes.length,
    "Códigos não localizados": r.unmatchedCodes.length,
  });
  const list = (title: string, codes: string[]) =>
    codes.length > 0 && console.log(`${title}:\n  ${codes.join(", ")}\n`);
  list("Só a cota do coanfitrião no arquivo (falta o CSV do anfitrião)", r.cohostShareOnlyCodes);
  list("Valores que não fecham", r.inconsistentCodes);
  list("Códigos não localizados no sistema", r.unmatchedCodes);
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
