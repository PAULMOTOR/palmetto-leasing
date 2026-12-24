import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { CONTACT, telHref } from "@/lib/leasing/contact";

export const Route = createFileRoute("/how-it-works")({
  component: HowItWorksPage,
  head: () => ({
    meta: [
      { title: "How it works | Palmetto" },
      {
        name: "description",
        content:
          "Buy from your dealer, lease through Palmetto. Get a live payment, review the terms, and apply online.",
      },
    ],
  }),
});

const STEPS = [
  {
    n: "01",
    title: "See the payment",
    body: "Start with a live monthly quote. Term, cash down, residual, kilometres, and APR stay visible, plus applicable tax.",
  },
  {
    n: "02",
    title: "Choose a dealer car",
    body: "Browse the marketplace. Each listing is offered by the selling dealer. Palmetto does not take the sale.",
  },
  {
    n: "03",
    title: "Apply securely",
    body: "Submit a short application with credit consent. Province is required and never inferred.",
  },
  {
    n: "04",
    title: "Lease through Palmetto",
    body: "After approval, Palmetto structures the lease. The dealer completes the vehicle sale.",
  },
];

function HowItWorksPage() {
  return (
    <div className="mx-auto max-w-lg px-4 py-14 sm:px-6">
      <p className="text-center text-[11px] tracking-[0.18em] text-accent uppercase">How it works</p>
      <h1 className="mt-2 text-center font-display text-3xl tracking-tight">
        Buy from your dealer. Lease through Palmetto.
      </h1>
      <p className="mt-3 text-center text-sm leading-relaxed text-fg-muted">
        See the payment first. The selling dealer keeps the sale.
      </p>
      <ol className="mt-10 space-y-4">
        {STEPS.map((s) => (
          <li
            key={s.n}
            className="rounded-[var(--radius-xl)] border border-border bg-surface px-5 py-4 shadow-[var(--shadow-card)]"
          >
            <p className="text-[11px] tracking-[0.16em] text-fg-subtle uppercase">{s.n}</p>
            <p className="mt-1 font-medium text-fg">{s.title}</p>
            <p className="mt-1 text-sm text-fg-muted">{s.body}</p>
          </li>
        ))}
      </ol>
      <p className="mt-8 text-center text-sm text-fg-muted">
        Questions? Call{" "}
        <a href={telHref()} className="font-medium text-fg hover:underline">
          {CONTACT.phoneDisplay}
        </a>
        .
      </p>
      <div className="mt-6 flex justify-center gap-3">
        <Button asChild>
          <Link to="/">Get a quote</Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/inventory">Browse inventory</Link>
        </Button>
      </div>
    </div>
  );
}
