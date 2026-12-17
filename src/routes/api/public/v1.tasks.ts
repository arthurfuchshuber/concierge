import { createFileRoute } from "@tanstack/react-router";
import { ApiInputError, apiHandlers, enumField, enumParam, intParam, isoDateField, optionalTextField, textField, uuidField } from "@/lib/public-api/handler.server";
import { readTasks } from "@/lib/public-api/read.server";
import { TASK_CATEGORIES, TASK_PRIORITIES, createTaskViaKey } from "@/lib/public-api/write.server";

/** API v1: pendências dos imóveis da chave. GET lista; POST cria pela mesma rotina da tela. */
export const Route = createFileRoute("/api/public/v1/tasks")({
  server: {
    handlers: apiHandlers({
      GET: {
        scope: "tasks:read",
        run: async ({ db, caller, propertyIds, params, finance }) => {
          const status = enumParam(params, "status", ["pending", "done", "canceled", "all"] as const) ?? "pending";
          const limit = intParam(params, "limit", 50, 1, 200);
          const offset = intParam(params, "offset", 0, 0, 100_000);
          const page = await readTasks(db, caller, propertyIds, { status, limit, offset }, finance);
          return { data: page.data, pagination: { limit, offset, has_more: page.hasMore } };
        },
      },
      POST: {
        scope: "tasks:write",
        status: 201,
        run: async ({ db, caller, propertyIds, body }) => {
          const show = body["in_cleaning_checklist"];
          if (show !== undefined && typeof show !== "boolean") throw new ApiInputError('O campo "in_cleaning_checklist" deve ser true ou false.');
          return {
            data: await createTaskViaKey(db, caller, propertyIds, {
              propertyId: uuidField(body["property_id"], "property_id"),
              title: textField(body["title"], "title", 200),
              description: optionalTextField(body["description"], "description", 1000),
              category: body["category"] === undefined ? "other" : enumField(body["category"], "category", TASK_CATEGORIES),
              priority: body["priority"] === undefined ? "medium" : enumField(body["priority"], "priority", TASK_PRIORITIES),
              dueDate: body["due_date"] == null ? null : isoDateField(body["due_date"], "due_date"),
              ...(show !== undefined ? { showInCleaning: show } : {}),
            }),
          };
        },
      },
    }),
  },
});
