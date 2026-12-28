import { forbidden, notFound, redirect } from "next/navigation";
import { PublicError } from "../http-error";
import { requireLabPermission } from "./session";
import type { Permission } from "./permissions";

export async function pageAccess<T>(operation: Promise<T>): Promise<T> {
  try {
    return await operation;
  } catch (error) {
    if (error instanceof PublicError) {
      if (error.status === 403) forbidden();
      if (error.status === 401) redirect("/login");
      if (error.status === 404) notFound();
    }
    throw error;
  }
}
export function requirePagePermission(permission: Permission) {
  return pageAccess(requireLabPermission(permission));
}
