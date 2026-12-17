import { createFileRoute } from "@tanstack/react-router";
import { ApiInputError, amountField, apiHandlers, boolField, enumField, enumParam, intParam, isoDateField, isoDateParam, textField, uuidField } from "@/lib/public-api/handler.server";
import { readLedger } from "@/lib/public-api/read.server";
import { LEDGER_DIRECTIONS, createLedgerEntry } from "@/lib/public-api/write.server";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** API v1: financeiro dos proprietários. GET lista os lançamentos; POST cria pela rotina da Ficha do Proprietário. */
export const Route = createFileRoute("/api/public/v1/finance/entries")({
  server: {
    handlers: apiHandlers({
      GET: {
        scope: "finance:read",
        run: async ({ db, caller, propertyIds, params }) => {
          const ownerId = params.get("owner_id") || null;
          if (ownerId && !UUID.test(ownerId)) throw new ApiInputError('O parâmetro "owner_id" é inválido.');
          const status = enumParam(params, "status", ["open", "paid", "all"] as const) ?? "all";
          const limit = intParam(params, "limit", 50, 1, 200);
          const offset = intParam(params, "offset", 0, 0, 100_000);
          const restricted = caller.propertyIds !== null || !!params.get("property_id");
          const page = await readLedger(db, caller, propertyIds, restricted, { ownerId, status, from: isoDateParam(params, "from"), to: isoDateParam(params, "to"), limit, offset });
          return { data: page.data, pagination: { limit, offset, has_more: page.hasMore } };
        },
      },
      POST: {
        scope: "finance:write",
        status: 201,
        run: async ({ db, caller, propertyIds, body }) => ({
          data: await createLedgerEntry(db, caller, propertyIds, {
            ownerId: uuidField(body["owner_id"], "owner_id"),
            direction: enumField(body["direction"], "direction", LEDGER_DIRECTIONS),
            description: textField(body["description"], "description", 160),
            amount: amountField(body["amount"], "amount"),
            dueDate: isoDateField(body["due_date"], "due_date"),
            propertyId: body["property_id"] == null ? null : uuidField(body["property_id"], "property_id"),
            paid: body["paid"] === undefined ? false : boolField(body["paid"], "paid"),
          }),
        }),
      },
    }),
  },
});
