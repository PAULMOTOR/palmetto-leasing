import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { CONTACT, isPhoneLineOpen, telHref } from "@/lib/leasing/contact";

export const Route = createFileRoute("/how-it-works")({
  component: HowItWorksPage,
  head: () => ({
    meta: [
      { title: "How it works | Palmetto Leasing" },
      {
        name: "description",
        content:
          "Lease a luxury, exotic, or collector car in Canada with Palmetto. Browse, get a live quote, and apply online for a fast credit review.",
      },
    ],
  }),
});

const STEPS = [
  {
    n: "01",
    title: "Browse",
    body: "Explore photographed luxury, exotic, and collector cars available to lease across Canada.",
  },
  {
    n: "02",
    title: "Quote",
    body: "Choose term, cash down, and kilometres. See a live monthly payment, plus applicable tax.",
  },
  {
    n: "03",
    title: "Apply",
    body: "Submit a short application online. Palmetto reviews credit and follows up with next steps.",
  },
  {
    n: "04",
    title: "Drive",
    body: "Palmetto arranges Canada-wide leasing and delivery.",
  },
];

function HowItWorksPage() {
  const phoneOpen = isPhoneLineOpen();
  return (
    <div className="mx-auto max-w-lg px-4 py-14 sm:px-6">
      <p className="text-center text-[11px] tracking-[0.18em] text-fg-subtle uppercase">
        Palmetto
      </p>
      <h1 className="mt-2 text-center text-lg font-medium tracking-tight">How it works</h1>
      <p className="mt-3 text-center text-sm leading-relaxed text-fg-muted">
        A straightforward path for Canadian buyers who want to lease a special car without leaving
        Palmetto.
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
        {phoneOpen ? (
          <>
            Questions? Call{" "}
            <a href={telHref()} className="font-medium text-fg hover:underline">
              {CONTACT.phoneDisplay}
            </a>
            .
          </>
        ) : (
          "Questions? Apply or request a quote online."
        )}
      </p>
      <div className="mt-6 flex justify-center">
        <Button asChild variant="outline">
          <Link to="/">Browse inventory</Link>
        </Button>
      </div>
    </div>
  );
}
