import { createServerFn } from "@tanstack/react-start";
import { parseNewExoticFrLive } from "./new-exotic";

export function newExoticFrLiveFromEnv(
  raw = typeof process !== "undefined" ? process.env.NEW_EXOTIC_FR_LIVE : "",
): boolean {
  return parseNewExoticFrLive(raw);
}

export const getNewExoticFrLive = createServerFn({ method: "GET" }).handler(async () => {
  return newExoticFrLiveFromEnv();
});
