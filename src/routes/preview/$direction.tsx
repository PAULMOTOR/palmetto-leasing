import { createFileRoute, notFound } from "@tanstack/react-router";
import { HomePage } from "@/components/home/home-page";
import { HOME_DIRECTION_META, isHomeDirection } from "@/lib/brand";

export const Route = createFileRoute("/preview/$direction")({
  beforeLoad: ({ params }) => {
    if (!isHomeDirection(params.direction)) throw notFound();
  },
  component: PreviewDirectionRoute,
  head: ({ params }) => {
    const meta = isHomeDirection(params.direction)
      ? HOME_DIRECTION_META[params.direction]
      : { name: "Preview", summary: "Homepage direction preview" };
    return {
      meta: [
        { title: `${meta.name} preview | Palmetto` },
        { name: "description", content: meta.summary },
        { name: "robots", content: "noindex, nofollow" },
      ],
    };
  },
});

function PreviewDirectionRoute() {
  const { direction } = Route.useParams();
  if (!isHomeDirection(direction)) return null;
  return <HomePage direction={direction} preview />;
}
