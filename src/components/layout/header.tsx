import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "@tanstack/react-router";
import { X } from "lucide-react";
import { BRAND_NAME, BRAND_TAGLINE, POWERED_BY_LINE } from "@/lib/brand";
import { CONTACT, telHref } from "@/lib/leasing/contact";

export function Header() {
  const [aboutOpen, setAboutOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface/95 shadow-[0_1px_0_rgba(18,24,38,0.04)] backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-4 px-4 sm:h-[4.5rem] sm:px-6">
        <Link to="/" className="flex min-w-0 items-center gap-2.5" aria-label={`${BRAND_NAME} home`}>
          <img
            src="/palmetto-mark.svg"
            alt=""
            className="h-8 w-auto object-contain"
            width={24}
            height={32}
          />
          <span className="font-display text-lg tracking-tight text-fg sm:text-xl">{BRAND_NAME}</span>
        </Link>

        <nav className="hidden items-center gap-6 text-[13px] font-medium text-fg-muted md:flex">
          <Link to="/" className="transition-colors hover:text-fg">
            Quote
          </Link>
          <Link to="/inventory" className="transition-colors hover:text-fg">
            Inventory
          </Link>
          <Link to="/how-it-works" className="transition-colors hover:text-fg">
            How it works
          </Link>
          <button
            type="button"
            onClick={() => setAboutOpen(true)}
            className="transition-colors hover:text-fg"
          >
            About
          </button>
        </nav>

        <div className="flex items-center gap-3">
          <div className="hidden flex-col items-end sm:flex">
            <p className="text-[10px] tracking-[0.08em] text-fg-subtle">{POWERED_BY_LINE}</p>
            <a
              href={telHref()}
              className="text-[12px] font-medium tracking-wide text-fg-muted transition-colors hover:text-fg"
            >
              {CONTACT.phoneDisplay}
            </a>
          </div>
          <div className="flex max-w-[8.5rem] flex-col items-end sm:hidden">
            <p className="text-right text-[9px] leading-tight tracking-[0.04em] text-fg-subtle">
              {POWERED_BY_LINE}
            </p>
            <a href={telHref()} className="text-[11px] font-medium text-fg-muted">
              {CONTACT.phoneDisplay}
            </a>
          </div>
          <Link
            to="/"
            hash="quote"
            className="inline-flex h-10 items-center justify-center rounded-full bg-primary px-4 text-[13px] font-medium text-primary-fg transition-opacity hover:opacity-90"
          >
            Get a quote
          </Link>
        </div>
      </div>

      {aboutOpen && <AboutPalmettoDialog onClose={() => setAboutOpen(false)} />}
    </header>
  );
}

function DialogPortal({ children }: { children: React.ReactNode }) {
  if (typeof document === "undefined") return null;
  return createPortal(children, document.body);
}

function AboutPalmettoDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <DialogPortal>
      <div
        className="fixed inset-0 z-[200] flex items-center justify-center bg-ink/40 p-4 backdrop-blur-[2px]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="about-palmetto-title"
        onClick={onClose}
      >
        <div
          className="relative w-full max-w-md rounded-[var(--radius-xl)] border border-border bg-surface p-7 shadow-[var(--shadow-card-hover)] sm:p-8"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={onClose}
            className="absolute top-3 right-3 rounded-full p-1.5 text-fg-subtle transition-colors hover:bg-surface-2 hover:text-fg"
            aria-label="Close"
          >
            <X className="size-4" />
          </button>

          <p className="text-[11px] font-medium tracking-[0.22em] text-accent uppercase">{BRAND_NAME}</p>
          <h2
            id="about-palmetto-title"
            className="mt-2 font-display text-2xl tracking-tight text-fg"
          >
            Lease finance, not a dealership
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-fg-muted">{BRAND_TAGLINE}</p>
          <p className="mt-3 text-sm leading-relaxed text-fg-muted">
            Palmetto quotes the payment, takes the application, and stays with you through approval.
            The selling dealer keeps the sale. Every listing names the dealer who offers the car.
          </p>

          <button
            type="button"
            onClick={onClose}
            className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-full bg-primary text-sm font-medium text-primary-fg transition-opacity hover:opacity-90"
          >
            Continue
          </button>
        </div>
      </div>
    </DialogPortal>
  );
}
