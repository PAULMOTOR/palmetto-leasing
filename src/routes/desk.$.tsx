import { createFileRoute, redirect } from "@tanstack/react-router";

/** Nested dealer desk URLs (`/desk/:slug/...`) redirect home. */
export const Route = createFileRoute("/desk/$")({
  beforeLoad: () => {
    throw redirect({ href: "/", statusCode: 301 });
  },
});
