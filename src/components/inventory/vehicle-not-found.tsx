import { Link } from "@tanstack/react-router";
import { useI18n } from "@/lib/i18n/context";

export function VehicleNotFound() {
  const { t, homePath } = useI18n();
  return (
    <div className="mx-auto max-w-lg px-4 py-24 text-center">
      <p className="text-xs tracking-[0.14em] text-fg-subtle uppercase">404</p>
      <h1 className="mt-2 font-display text-2xl font-semibold tracking-tight text-fg">
        {t("vehicleNotAvailable")}
      </h1>
      <p className="mt-2 text-sm text-fg-muted">{t("vehicleGone")}</p>
      <Link
        to={homePath}
        className="mt-6 inline-flex h-11 items-center justify-center rounded-full bg-fg px-5 text-sm font-medium text-primary-fg"
      >
        {t("browseInventory")}
      </Link>
    </div>
  );
}
