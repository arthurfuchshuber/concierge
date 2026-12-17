import { createFileRoute } from "@tanstack/react-router";
import { ApiInputError, amountField, apiHandlers, boolField, enumField, isoDateField, textField, uuidField } from "@/lib/public-api/handler.server";
import { LEDGER_DIRECTIONS, removeLedgerEntry, updateLedgerEntry } from "@/lib/public-api/write.server";

/** API v1: altera (PATCH) ou exclui (DELETE) um lançamento do financeiro do proprietário, pela rotina da tela. */
export const Route = createFileRoute("/api/public/v1/finance/entries/$id")({
  server: {
    handlers: apiHandlers({
      PATCH: {
        scope: "finance:write",
        run: async ({ db, caller, propertyIds, body, pathParams }) => {
          const patch = {
            ...(body["direction"] !== undefined ? { direction: enumField(body["direction"], "direction", LEDGER_DIRECTIONS) } : {}),
            ...(body["description"] !== undefined ? { description: textField(body["description"], "description", 160) } : {}),
            ...(body["amount"] !== undefined ? { amount: amountField(body["amount"], "amount") } : {}),
            ...(body["due_date"] !== undefined ? { dueDate: isoDateField(body["due_date"], "due_date") } : {}),
            ...(body["property_id"] !== undefined ? { propertyId: body["property_id"] === null ? null : uuidField(body["property_id"], "property_id") } : {}),
            ...(body["paid"] !== undefined ? { paid: boolField(body["paid"], "paid") } : {}),
          };
          if (Object.keys(patch).length === 0) throw new ApiInputError("Informe ao menos um campo para alterar.");
          return { data: await updateLedgerEntry(db, caller, propertyIds, uuidField(pathParams["id"], "id"), patch) };
        },
      },
      DELETE: {
        scope: "finance:write",
        run: async ({ db, caller, propertyIds, pathParams }) => ({ data: await removeLedgerEntry(db, caller, propertyIds, uuidField(pathParams["id"], "id")) }),
      },
    }),
  },
});
