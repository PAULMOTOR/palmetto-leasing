import { createFileRoute, redirect } from "@tanstack/react-router";

/** Client area retired. */
export const Route = createFileRoute("/portal/client")({
  beforeLoad: () => {
    throw redirect({ href: "/", statusCode: 301 });
  },
});
