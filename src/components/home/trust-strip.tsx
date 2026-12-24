const TRUST_ITEMS = [
  {
    title: "Secure application",
    body: "Apply online with credit consent. Your file stays on a controlled handoff.",
  },
  {
    title: "Transparent payment",
    body: "See the monthly from the live quote engine, plus applicable tax, before you apply.",
  },
  {
    title: "Plain-English terms",
    body: "Term, cash down, residual, kilometres, and APR stay visible on every quote.",
  },
  {
    title: "Human support",
    body: "A person follows up after you apply. Call if you want to talk the structure through.",
  },
] as const;

export function TrustStrip({ tone = "light" }: { tone?: "light" | "ink" }) {
  const ink = tone === "ink";
  return (
    <section
      aria-label="Why Palmetto"
      className={
        ink
          ? "grid gap-4 border-y border-white/10 py-8 sm:grid-cols-2 lg:grid-cols-4"
          : "grid gap-4 border-y border-border/80 py-8 sm:grid-cols-2 lg:grid-cols-4"
      }
    >
      {TRUST_ITEMS.map((item) => (
        <div
          key={item.title}
          className={
            ink
              ? "rounded-[var(--radius-lg)] border border-white/10 bg-white/5 px-4 py-4"
              : "rounded-[var(--radius-lg)] border border-border bg-surface px-4 py-4 shadow-[var(--shadow-card)]"
          }
        >
          <p
            className={
              ink
                ? "text-[11px] font-medium tracking-[0.16em] text-ivory/70 uppercase"
                : "text-[11px] font-medium tracking-[0.16em] text-accent uppercase"
            }
          >
            {item.title}
          </p>
          <p className={ink ? "mt-2 text-sm leading-relaxed text-ivory/80" : "mt-2 text-sm leading-relaxed text-fg-muted"}>
            {item.body}
          </p>
        </div>
      ))}
    </section>
  );
}
