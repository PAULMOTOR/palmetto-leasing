/**
 * Dealer Control Centre is retired. Shopper Apply still tags the dealer slug.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

test("dealer Control Centre pages and auth are gone", () => {
  assert.equal(existsSync(join(root, "src/routes/desk/$slug")), false);
  assert.equal(existsSync(join(root, "src/lib/desk")), false);
  assert.equal(existsSync(join(root, "src/lib/dealer/portal.ts")), false);
  assert.equal(existsSync(join(root, "src/lib/crm/partner.ts")), false);
  assert.equal(existsSync(join(root, "src/components/desk")), false);
  assert.equal(existsSync(join(root, "src/components/admin/dealer-people.tsx")), false);

  const login = read("src/routes/login.tsx");
  assert.doesNotMatch(login, /dealerPortalLogin|Enter control centre|DealerLoginForm/);
  assert.match(login, /Unlock admin/);
  assert.match(login, /verifyAdminPin/);

  const footer = read("src/components/layout/footer.tsx");
  assert.doesNotMatch(footer, /Dealer Login/);
  assert.doesNotMatch(footer, /dealerLogin/);
  assert.doesNotMatch(footer, /to="\/login"/);
  assert.match(footer, /languageFooter/);
  assert.match(footer, /pagePath\("privacy"\)/);
  assert.match(footer, /pagePath\("terms"\)/);
  assert.match(footer, /pagePath\("contact"\)/);

  const desk = read("src/routes/desk.tsx");
  const deskSplat = read("src/routes/desk.$.tsx");
  const portal = read("src/routes/portal/dealer.tsx");
  for (const src of [desk, deskSplat, portal]) {
    assert.match(src, /statusCode: 301/);
    assert.match(src, /href: "\/"/);
  }

  const vercel = read("vercel.json");
  assert.match(vercel, /"source": "\/desk"/);
  assert.match(vercel, /"source": "\/desk\/:path\*"/);
  assert.match(vercel, /"source": "\/portal\/dealer"/);
});

test("Apply handoff sends dealer slug on query and header", () => {
  const handoff = read("src/lib/crm/handoff.ts");
  assert.match(handoff, /searchParams\.set\("dealer"/);
  assert.match(handoff, /x-dealer-slug/);
});

test("owner admin unlock stays on /admin", () => {
  const admin = read("src/routes/admin.tsx");
  assert.match(admin, /verifyAdminPin/);
  assert.match(admin, /Unlock/);
  assert.match(admin, /defaultValue="admin"/);
  assert.doesNotMatch(admin, /Dealer login password/);
  assert.doesNotMatch(admin, /DealerPeople/);
});
