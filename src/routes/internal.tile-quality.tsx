import { createFileRoute } from "@tanstack/react-router";
import { loadTileQualityPreview } from "@/lib/images/quality-preview.functions";

function kb(n: number): string {
  return `${(n / 1024).toFixed(1)} KB`;
}

export const Route = createFileRoute("/internal/tile-quality")({
  loader: () => loadTileQualityPreview(),
  head: () => ({
    meta: [
      { title: "Tile quality review | Palmetto" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: TileQualityPage,
});

function TileQualityPage() {
  const data = Route.useLoaderData();
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 text-fg">
      <p className="text-[11px] tracking-[0.16em] text-fg-subtle uppercase">Internal review</p>
      <h1 className="mt-1 text-2xl font-medium">Studio tile quality comparison</h1>
      <p className="mt-2 max-w-3xl text-sm text-fg-muted">
        Original 1024 px JPEG next to the prebuilt AVIF and WebP copies, shown at the same
        display size. No crop, colour, or composite changes. Hidden from the shop and marked
        noindex. Source: {data.source}.
      </p>

      <div className="mt-8 space-y-10">
        {data.tiles.map((tile) => (
          <section key={tile.id} className="rounded-[var(--radius-xl)] border border-border bg-surface p-4">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-medium">{tile.label}</h2>
              <p className="text-[12px] text-fg-muted">{tile.note}</p>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <figure>
                <img
                  src={tile.originalSrc}
                  alt=""
                  width={356}
                  height={356}
                  className="h-[356px] w-[356px] max-w-full bg-white object-cover"
                />
                <figcaption className="mt-2 text-[12px] text-fg-muted">
                  Original JPEG · {kb(tile.originalBytes)} · large card 356 px
                </figcaption>
              </figure>
              <figure>
                <img
                  src={tile.avif1024Src}
                  alt=""
                  width={356}
                  height={356}
                  className="h-[356px] w-[356px] max-w-full bg-white object-cover"
                />
                <figcaption className="mt-2 text-[12px] text-fg-muted">
                  AVIF 1024 · {kb(tile.avif1024Bytes)} · same display size
                </figcaption>
              </figure>
              <figure>
                <img
                  src={tile.webp1024Src}
                  alt=""
                  width={356}
                  height={356}
                  className="h-[356px] w-[356px] max-w-full bg-white object-cover"
                />
                <figcaption className="mt-2 text-[12px] text-fg-muted">
                  WebP 1024 · {kb(tile.webp1024Bytes)} · same display size
                </figcaption>
              </figure>
            </div>
            <div className="mt-4 flex flex-wrap gap-6">
              <figure>
                <img
                  src={tile.originalSrc}
                  alt=""
                  width={172}
                  height={172}
                  className="h-[172px] w-[172px] bg-white object-cover"
                />
                <figcaption className="mt-2 text-[12px] text-fg-muted">
                  Original at grid 172 px
                </figcaption>
              </figure>
              <figure>
                <img
                  src={tile.avif600Src}
                  alt=""
                  width={172}
                  height={172}
                  className="h-[172px] w-[172px] bg-white object-cover"
                />
                <figcaption className="mt-2 text-[12px] text-fg-muted">
                  AVIF 600 at grid 172 px · {kb(tile.avif600Bytes)}
                </figcaption>
              </figure>
            </div>
          </section>
        ))}
      </div>

      {data.gallery ? (
        <section className="mt-10 rounded-[var(--radius-xl)] border border-border bg-surface p-4">
          <h2 className="text-lg font-medium">{data.gallery.label}</h2>
          <p className="mt-1 text-[12px] text-fg-muted">
            Original {data.gallery.originalWidth}×{data.gallery.originalHeight} ·{" "}
            {kb(data.gallery.originalBytes)}. Thumbnails and the lightbox use smaller delivery
            copies. The dealer original stays available as the fallback.
          </p>
          <div className="mt-4 flex flex-wrap items-end gap-6">
            <figure>
              <img
                src={data.gallery.originalSrc}
                alt=""
                className="h-14 w-14 object-cover"
              />
              <figcaption className="mt-2 max-w-[9rem] text-[12px] text-fg-muted">
                Original file in 56 px strip · {kb(data.gallery.originalBytes)}
              </figcaption>
            </figure>
            <figure>
              <img src={data.gallery.thumbSrc} alt="" className="h-14 w-14 object-cover" />
              <figcaption className="mt-2 max-w-[9rem] text-[12px] text-fg-muted">
                AVIF 360 thumb · {kb(data.gallery.thumbBytes)}
              </figcaption>
            </figure>
            <figure>
              <img
                src={data.gallery.mainSrc}
                alt=""
                className="max-h-[240px] max-w-full rounded-lg object-contain"
              />
              <figcaption className="mt-2 text-[12px] text-fg-muted">
                AVIF 1920 lightbox · {kb(data.gallery.mainBytes)}
              </figcaption>
            </figure>
          </div>
        </section>
      ) : null}
    </main>
  );
}
