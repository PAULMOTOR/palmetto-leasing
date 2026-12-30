import { HeadContent, Outlet, Scripts, createRootRoute } from "@tanstack/react-router";
import { Toaster } from "sonner";
import { AuthProvider } from "@/lib/auth/provider";
import { CreatedWithGrokBanner } from "@/components/created-with-grok-banner";
import { Shell } from "@/components/layout/shell";
import { ConsentBanner } from "@/components/consent/consent-banner";
import { AnalyticsBoot } from "@/components/analytics/analytics-boot";
import { ConsentProvider } from "@/lib/consent/context";
import { getVisitorConsentRegion } from "@/lib/consent/region.functions";
import { I18nProvider, useI18n } from "@/lib/i18n/context";
import { htmlLang } from "@/lib/i18n/locale";
import { hreflangLinks } from "@/lib/i18n/head";
import appCss from "../styles.css?url";

const APP_NAME = "Palmetto";
const host = import.meta.env.VITE_PUBLIC_HOSTNAME;
const ogImage = host ? `https://${host}/og.jpg` : undefined;

export const Route = createRootRoute({
  loader: () => getVisitorConsentRegion(),
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: `${APP_NAME} | Lease finance in Canada` },
      {
        name: "description",
        content:
          "Palmetto — luxury, exotic, and collector car leasing in Canada. Live quotes, plus applicable tax, and a fast credit review.",
      },
      { name: "apple-mobile-web-app-title", content: APP_NAME },
      { name: "theme-color", content: "#ececec" },
      ...(ogImage
        ? [
            { property: "og:image", content: ogImage },
            { property: "og:image:width", content: "1200" },
            { property: "og:image:height", content: "630" },
          ]
        : []),
    ],
    links: [
      { rel: "icon", type: "image/png", href: "/favicon-32.png", sizes: "32x32" },
      { rel: "icon", type: "image/x-icon", href: "/favicon.ico" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/__grok/manifest.webmanifest" },
      {
        rel: "preload",
        href: "/fonts/inter-latin.woff2",
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
      ...hreflangLinks("/", "/fr"),
    ],
  }),
  component: RootComponent,
});

function RootComponent() {
  const region = Route.useLoaderData();
  return (
    <I18nProvider>
      <RootDocument region={region} />
    </I18nProvider>
  );
}

function RootDocument({ region }: { region: ReturnType<typeof Route.useLoaderData> }) {
  const { locale } = useI18n();
  return (
    <html lang={htmlLang(locale)} suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <CreatedWithGrokBanner />
        <AuthProvider>
          <ConsentProvider region={region}>
            <AnalyticsBoot />
            <Shell>
              <Outlet />
            </Shell>
            <ConsentBanner />
          </ConsentProvider>
          <Toaster
            theme="light"
            position="bottom-right"
            toastOptions={{
              className: "border border-border bg-surface text-fg shadow-lg",
            }}
          />
        </AuthProvider>
        <Scripts />
      </body>
    </html>
  );
}
