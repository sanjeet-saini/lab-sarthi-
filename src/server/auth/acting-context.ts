import { AsyncLocalStorage } from "node:async_hooks";
export const actingContext = new AsyncLocalStorage<{
  actor: string;
  target: string;
  labId: string | null;
  action: string;
}>();
