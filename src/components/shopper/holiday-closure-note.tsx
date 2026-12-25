import { isPhoneLineOpen } from "@/lib/leasing/contact";
import { useI18n } from "@/lib/i18n/context";
import { cn } from "@/lib/utils";

/** Shown near Apply / quote / contact forms while the phone line is closed. */
export function HolidayClosureNote({ className }: { className?: string }) {
  const { t } = useI18n();
  if (isPhoneLineOpen()) return null;
  return (
    <p className={cn("text-[12px] leading-relaxed text-fg-muted", className)}>{t("holidayClosureNote")}</p>
  );
}
