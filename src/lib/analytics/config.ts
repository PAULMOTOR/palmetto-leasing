function envId(name: string): string {
  const vite = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  const fromVite = vite?.[name];
  if (typeof fromVite === "string" && fromVite.trim()) return fromVite.trim();
  if (typeof process !== "undefined") {
    const fromProcess = process.env?.[name];
    if (typeof fromProcess === "string" && fromProcess.trim()) return fromProcess.trim();
  }
  return "";
}

export type AnalyticsConfig = {
  ga4Id: string;
  gadsId: string;
  gadsLabelApplySubmit: string;
  gadsLabelQuoteOpen: string;
  gadsLabelSaveQuote: string;
  gadsLabelNewExoticQuote: string;
  gadsLabelBuyInquiry: string;
  gadsLabelCall: string;
  gadsLabelWhatsapp: string;
  gadsApplyValue: string;
  clarityId: string;
};

export function readAnalyticsConfig(): AnalyticsConfig {
  return {
    ga4Id: envId("VITE_GA4_ID"),
    gadsId: envId("VITE_GADS_ID"),
    gadsLabelApplySubmit: envId("VITE_GADS_LABEL_APPLY_SUBMIT"),
    gadsLabelQuoteOpen: envId("VITE_GADS_LABEL_QUOTE_OPEN"),
    gadsLabelSaveQuote: envId("VITE_GADS_LABEL_SAVE_QUOTE"),
    gadsLabelNewExoticQuote: envId("VITE_GADS_LABEL_NEW_EXOTIC_QUOTE"),
    gadsLabelBuyInquiry: envId("VITE_GADS_LABEL_BUY_INQUIRY"),
    gadsLabelCall: envId("VITE_GADS_LABEL_CALL"),
    gadsLabelWhatsapp: envId("VITE_GADS_LABEL_WHATSAPP"),
    gadsApplyValue: envId("VITE_GADS_APPLY_VALUE"),
    clarityId: envId("VITE_CLARITY_ID"),
  };
}

export function analyticsTagsConfigured(config: AnalyticsConfig = readAnalyticsConfig()): boolean {
  return Boolean(config.ga4Id || config.gadsId || config.clarityId);
}
