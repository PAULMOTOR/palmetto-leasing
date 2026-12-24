import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { verifyAdminPin } from "@/lib/leasing/settings";

export const Route = createFileRoute("/login")({
  component: LoginPage,
  head: () => ({
    meta: [{ title: "Login | Palmetto" }],
  }),
});

function LoginPage() {
  const nav = useNavigate();
  const [username, setUsername] = useState("admin");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await verifyAdminPin({ data: { pin: password } });
      if (!res.ok) {
        toast.error("Invalid password");
        return;
      }
      sessionStorage.setItem("palmetto_admin_token", res.token);
      void nav({ to: "/admin" });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-4 py-12">
      <div className="relative rounded-[var(--radius-xl)] border border-border bg-surface px-6 py-8 shadow-[var(--shadow-card)] sm:px-8">
        <Link
          to="/"
          className="absolute top-3 right-3 grid size-9 place-items-center rounded-full text-fg-subtle transition-colors hover:bg-surface-2 hover:text-fg"
          aria-label="Close"
        >
          <span className="text-lg leading-none">×</span>
        </Link>

        <img
          src="/palmetto-logo.png"
          alt="Palmetto"
          className="mx-auto h-14 w-auto object-contain"
          width={56}
          height={84}
        />
        <p className="mt-2 text-center text-[10px] tracking-[0.28em] text-fg uppercase">Palmetto</p>
        <h1 className="mt-6 text-center text-lg font-medium tracking-tight">Admin login</h1>

        <form method="post" action="/login" onSubmit={onSubmit} className="mt-6 space-y-3" autoComplete="on">
          <div>
            <Label htmlFor="username">Username</Label>
            <Input
              id="username"
              name="username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              className="mt-1"
            />
          </div>
          <div>
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="mt-1"
            />
          </div>
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? "Unlocking…" : "Unlock admin"}
          </Button>
        </form>
      </div>
    </div>
  );
}
