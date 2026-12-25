import { createFileRoute, redirect } from "@tanstack/react-router";

/** Dealer portal retired — old links return to the shopper home. */
export const Route = createFileRoute("/portal/dealer")({
  beforeLoad: () => {
    throw redirect({ href: "/", statusCode: 301 });
  },
});
