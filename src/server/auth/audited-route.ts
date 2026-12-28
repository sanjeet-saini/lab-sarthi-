import { type NextRequest } from "next/server";
import { getSession, SESSION_COOKIE } from "./session";
import { actingContext } from "./acting-context";
import { fail } from "../http";
export function auditedRoute<T>(handle: (request: NextRequest) => Promise<T>) {
  return async (request: NextRequest) => {
    try {
      if (!request.cookies?.get(SESSION_COOKIE)) return await handle(request);
      const ctx = await getSession();
      if (!ctx?.impersonatedBy) return await handle(request);
      const isJson = request.headers
        .get("content-type")
        ?.includes("application/json");
      const body = isJson ? await request.clone().json() : {};
      const action =
        typeof body.action === "string" ? body.action.slice(0, 60) : "write";
      return await actingContext.run(
        {
          actor: ctx.impersonatedBy,
          target: ctx.user.id,
          labId: ctx.user.labId,
          action: request.nextUrl.pathname + "." + action,
        },
        () => handle(request),
      );
    } catch (error) {
      return fail(error);
    }
  };
}
