import { createServerFn } from "@tanstack/react-start";
import { consentRegionFromHeaders, type ConsentRegionPayload } from "./region";

const FALLBACK: ConsentRegionPayload = { country: "", region: "", requiresConsent: false };

/** Server-only geo read. Missing Vercel headers means no banner (outside listed regions). */
export const getVisitorConsentRegion = createServerFn({ method: "GET" }).handler(
  async (): Promise<ConsentRegionPayload> => {
    try {
      const { getRequest } = await import("@tanstack/react-start/server");
      const request = getRequest();
      if (!request) return FALLBACK;
      return consentRegionFromHeaders(request.headers);
    } catch {
      return FALLBACK;
    }
  },
);
