import { createFileRoute } from "@tanstack/react-router";
import { unknownApiRoute } from "@/lib/public-api/handler.server";

/** API v1: endereço que não existe responde 404 em JSON, em qualquer método, no lugar da página do painel. */
export const Route = createFileRoute("/api/public/v1/$")({
  server: {
    handlers: {
      GET: unknownApiRoute,
      HEAD: unknownApiRoute,
      POST: unknownApiRoute,
      PUT: unknownApiRoute,
      PATCH: unknownApiRoute,
      DELETE: unknownApiRoute,
      OPTIONS: unknownApiRoute,
    },
  },
});
