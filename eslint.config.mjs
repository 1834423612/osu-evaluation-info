import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

export default defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([
    ".next/**",
    ".cache/**",
    ".next-rmp-dev/**",
    ".next-refactor/**",
    ".impeccable/**",
    ".taste-skill/**",
    "node_modules/**",
    "data/raw/**",
    ".planning-cache/**",
  ]),
]);
