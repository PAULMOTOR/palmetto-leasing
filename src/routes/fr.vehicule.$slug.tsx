import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/fr/vehicule/$slug")({
  beforeLoad: ({ params, search }) => {
    throw redirect({
      to: "/fr/vehicle/$slug",
      params: { slug: params.slug },
      search: search as never,
    });
  },
});
