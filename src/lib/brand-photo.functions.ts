import { existsSync } from "node:fs";
import { createServerFn } from "@tanstack/react-start";

export const heritageFamilyPhotoAvailable = createServerFn({ method: "GET" }).handler(async () => {
  return (
    existsSync("public/brand/pmc-family.jpg") ||
    existsSync("brand/pmc-family.jpg")
  );
});
