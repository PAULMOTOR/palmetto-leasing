import { LEASE_PROVINCES } from "@/lib/leasing/tax";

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
