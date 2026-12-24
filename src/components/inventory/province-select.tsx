import { useRef, type RefObject } from "react";
import { LEASE_PROVINCES } from "@/lib/leasing/tax";
import { cn } from "@/lib/utils";

export function ProvinceSelect({
  value,
  onChange,
  placeholder,
  required,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  required?: boolean;
}) {
  return (
    <label className="block text-left">
      <span className="mb-0.5 block text-[10px] tracking-wide text-fg-subtle uppercase">Province</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        className="h-9 w-full rounded-full border border-border bg-surface px-3 text-sm text-fg outline-none transition-[border-color,box-shadow] focus:border-accent focus:ring-2 focus:ring-accent/20"
        aria-label="Province"
      >
        <option value="">{placeholder}</option>
        {LEASE_PROVINCES.map((p) => (
          <option key={p.code} value={p.code}>
            {p.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ProvincePill({
  value,
  onChange,
  selectRef,
}: {
  value: string;
  onChange: (v: string) => void;
  selectRef?: RefObject<HTMLSelectElement | null>;
}) {
  const localRef = useRef<HTMLSelectElement>(null);
  const ref = selectRef ?? localRef;
  const chosen = Boolean(value);

  return (
    <div className="flex shrink-0 flex-col items-end">
      <span className="mb-1.5 text-[10px] tracking-[0.14em] text-fg-subtle uppercase">Province</span>
      <label className="relative inline-flex">
        <span
          className={cn(
            "inline-flex h-8 items-center rounded-full border bg-surface px-2.5 text-[12px] font-medium text-fg",
            chosen
              ? "border-border"
              : "border-accent/70 shadow-[0_0_0_3px_color-mix(in_oklab,var(--color-accent)_18%,transparent)]",
          )}
        >
          {chosen ? `${value} ▾` : "Choose province ▾"}
        </span>
        <select
          ref={ref}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 cursor-pointer opacity-0"
          aria-label="Province"
        >
          <option value="">Choose province</option>
          {LEASE_PROVINCES.map((p) => (
            <option key={p.code} value={p.code}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
