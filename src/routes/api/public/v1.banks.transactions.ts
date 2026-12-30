import { createFileRoute } from "@tanstack/react-router";
import { ApiInputError, addDays, apiReadHandlers, daysBetween, intParam, isoDateParam, todayIso } from "@/lib/public-api/handler.server";
import { readBankTransactions } from "@/lib/public-api/read.server";

const MAX_DAYS = 366;

/** API v1: extrato das contas conectadas, do mais novo para o mais antigo. Só leitura. */
export const Route = createFileRoute("/api/public/v1/banks/transactions")({
  server: {
    handlers: apiReadHandlers("banks:read", async ({ db, caller, params }) => {
      const to = isoDateParam(params, "to") ?? todayIso();
      const from = isoDateParam(params, "from") ?? addDays(to, -30);
      const span = daysBetween(from, to);
      if (span < 0 || span > MAX_DAYS) throw new ApiInputError(`O período deve ter no máximo ${MAX_DAYS} dias ("to" igual ou depois de "from").`);
      const accountId = params.get("account_id");
      if (accountId && accountId.length > 100) throw new ApiInputError('O parâmetro "account_id" é inválido.');
      const limit = intParam(params, "limit", 100, 1, 200);
      const offset = intParam(params, "offset", 0, 0, 100_000);
      const page = await readBankTransactions(db, caller, { from, to, accountId: accountId || null, limit, offset });
      return { range: { from, to }, data: page.data, pagination: { limit, offset, has_more: page.hasMore } };
    }, undefined, { personal: true }),
  },
});
