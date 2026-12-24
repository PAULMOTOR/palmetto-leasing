import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n/context";

export function LegalPage({
  kicker,
  title,
  children,
}: {
  kicker: string;
  title: string;
  children: ReactNode;
}) {
  const { t, homePath } = useI18n();
  return (
    <div className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <p className="text-center text-[11px] tracking-[0.18em] text-fg-subtle uppercase">{kicker}</p>
      <h1 className="mt-2 text-center text-lg font-medium tracking-tight text-fg">{title}</h1>
      <div className="mt-8 space-y-5 text-sm leading-relaxed text-fg-muted">{children}</div>
      <p className="mt-10 text-center">
        <Link to={homePath} className="text-sm text-fg underline-offset-2 hover:underline">
          {t("backToInventory")}
        </Link>
      </p>
    </div>
  );
}
