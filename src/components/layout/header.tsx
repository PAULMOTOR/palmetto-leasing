import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { POWERED_BY_LINE } from "@/lib/brand";
import { CONTACT, telHref } from "@/lib/leasing/contact";

/**
 * Logo is absolutely centered on the same max-width axis as the inventory grid
 * (max-w 1280 + equal horizontal padding), so the palm trunk lines up with
 * the vertical center of the middle car tile on desktop 3-col layout.
 * Small optical nudge: the mark’s trunk sits slightly left of the PNG center.
 */
export function Header() {
  const [aboutOpen, setAboutOpen] = useState(false);
  const [leaseOpen, setLeaseOpen] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let lastY = window.scrollY;
    const onScroll = () => {
      const short = window.innerHeight <= 500;
      if (!short) {
        setHidden(false);
        lastY = window.scrollY;
        return;
      }
      const y = window.scrollY;
      if (y < 12) setHidden(false);
      else if (y > lastY + 6) setHidden(true);
      else if (y < lastY - 6) setHidden(false);
      lastY = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <header
      data-shopper-header=""
      className={`sticky top-0 z-40 border-b border-border bg-surface/95 shadow-[0_1px_0_rgba(0,0,0,0.03)] backdrop-blur-md transition-transform duration-[var(--motion-fast)] ${
        hidden ? "-translate-y-full" : "translate-y-0"
      }`}
    >
      <div className="relative mx-auto h-[4.75rem] max-w-[1280px] px-4 sm:h-[5.25rem] sm:px-6 short:h-12">
        <button
          type="button"
          onClick={() => setLeaseOpen(true)}
          className="absolute bottom-2.5 left-4 z-10 text-left text-[10px] font-medium tracking-[0.18em] text-fg-muted uppercase transition-colors hover:text-fg sm:bottom-3 sm:left-6 sm:text-[11px] short:bottom-3.5"
        >
          Why lease
        </button>

        {/* Dead-center of content column = center of middle inventory card */}
        <button
          type="button"
          onClick={() => setAboutOpen(true)}
          className="absolute bottom-2.5 left-1/2 z-10 flex -translate-x-1/2 flex-col items-center gap-1 transition-opacity duration-[var(--motion-quick)] hover:opacity-70 sm:bottom-3 short:bottom-1.5 short:flex-row short:gap-1.5"
          aria-label="About Palmetto"
        >
          <img
            src="/palmetto-logo.png"
            alt=""
            className="h-9 w-auto object-contain object-center sm:h-11 short:h-7"
            /* trunk is ~3.5% left of image center — nudge so trunk hits true page center */
            style={{ transform: "translateX(2px)" }}
            width={48}
            height={72}
          />
          <span className="text-[10px] font-medium tracking-[0.28em] text-fg uppercase sm:text-[11px] short:text-[10px]">
            Palmetto
          </span>
        </button>

        {/* Right cluster — does not affect logo centering */}
        <div className="absolute right-4 bottom-2.5 flex flex-col items-end gap-1.5 sm:right-6 sm:bottom-3 short:bottom-3.5">
          <a
            href={telHref()}
            className="text-[11px] font-medium tracking-[0.12em] text-fg-muted uppercase transition-colors hover:text-fg"
          >
            {CONTACT.phoneDisplay}
          </a>
          <a
            href="https://www.paulmotorleasing.com"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden text-[9px] tracking-[0.12em] text-fg-subtle uppercase transition-colors hover:text-fg sm:block short:hidden"
          >
            {POWERED_BY_LINE}
          </a>
        </div>
      </div>

      {aboutOpen && <AboutPalmettoDialog onClose={() => setAboutOpen(false)} />}
      {leaseOpen && <LeaseTheSmartWayDialog onClose={() => setLeaseOpen(false)} />}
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
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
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

        <div className="mb-5 flex flex-col items-center gap-2">
          <img
            src="/palmetto-logo.png"
            alt=""
            className="h-12 w-auto object-contain"
            width={48}
            height={72}
          />
          <p className="text-[11px] font-medium tracking-[0.28em] text-fg uppercase">Palmetto</p>
        </div>

        <h2
          id="about-palmetto-title"
          className="text-center text-base font-medium tracking-tight text-fg sm:text-lg"
        >
          What is Palmetto?
        </h2>
        <p className="mt-3 text-center text-sm leading-relaxed text-fg-muted">
          Palmetto provides lease finance for{" "}
          <span className="font-medium text-fg">luxury, exotic, and collector cars</span> for Canadian
          buyers, with <span className="font-medium text-fg">a fast credit review</span>.
        </p>
        <p className="mt-3 text-center text-sm leading-relaxed text-fg-muted">
          Browse inventory, run a live lease estimate, and apply without leaving the site.
        </p>

        <button
          type="button"
          onClick={onClose}
          className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-full bg-fg text-sm font-medium text-primary-fg transition-opacity hover:opacity-90"
        >
          Explore inventory
        </button>
      </div>
    </div>
    </DialogPortal>
  );
}

const SMART_LEASE_POINTS = [
  {
    lead: "You lock in today’s price instead of watching it run away.",
    rest: "In a rising market, waiting until you have the full cash amount often means paying more for the same car. Leasing lets you secure the vehicle now and still benefit if values keep climbing.",
  },
  {
    lead: "Your capital stays productive.",
    rest: "Paying cash ties the entire purchase price up in one car. A lease leaves most of that money free to stay invested elsewhere; often at a higher return than the lease cost. Over several years the opportunity-cost difference is usually substantial.",
  },
  {
    lead: "The same money can support a collection, not just one car.",
    rest: "Instead of putting the full price into a single vehicle, a properly structured lease lets many clients acquire several high-performance or collector cars and still keep flexibility to change vehicles when a better opportunity appears; while often building equity if residuals hold or rise.",
  },
];

function LeaseTheSmartWayDialog({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return (
    <DialogPortal>
    <div
      className="fixed inset-0 z-[200] overflow-y-auto overscroll-contain bg-black/40 px-4 py-[max(1rem,env(safe-area-inset-top))] backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lease-smart-title"
      onClick={onClose}
    >
      <div className="flex min-h-full items-start justify-center sm:items-center">
        <div
          className="relative my-4 w-full max-w-lg rounded-[var(--radius-xl)] border border-border bg-surface p-6 shadow-[var(--shadow-card-hover)] sm:my-8 sm:p-8"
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

          <h2
            id="lease-smart-title"
            className="pr-8 text-base font-bold tracking-tight text-fg sm:text-lg"
          >
            Why leasing exotic and collector cars is a smart, strategic move
          </h2>

          <ul className="mt-5 space-y-4">
            {SMART_LEASE_POINTS.map((p) => (
              <li key={p.lead} className="flex gap-2.5 text-sm leading-relaxed text-fg-muted">
                <span className="mt-[0.55em] size-1.5 shrink-0 rounded-full bg-fg" />
                <p>
                  <span className="font-bold text-fg">{p.lead}</span> {p.rest}
                </p>
              </li>
            ))}
          </ul>

          <button
            type="button"
            onClick={onClose}
            className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-full bg-fg text-sm font-medium text-primary-fg transition-opacity hover:opacity-90"
          >
            Browse inventory
          </button>
        </div>
      </div>
    </div>
    </DialogPortal>
  );
}
