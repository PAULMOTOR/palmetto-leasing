import { createFileRoute, redirect } from "@tanstack/react-router";

/** Dealer Control Centre retired — old desk links return to the shopper home. */
export const Route = createFileRoute("/desk")({
  beforeLoad: () => {
    throw redirect({ href: "/", statusCode: 301 });
  },
});
