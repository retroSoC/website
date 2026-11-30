import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import next from "eslint-config-next/core-web-vitals";
import ts from "typescript-eslint";

export default defineConfig([
  globalIgnores([
    "**/node_modules/**",
    "packages/*/dist/**",
    "**/.next/**",
    "**/.medusa/**",
    "**/.source/**",
    "**/next-env.d.ts",
  ]),
  {
    files: ["**/*.mjs"],
    extends: [js.configs.recommended],
    languageOptions: {
      globals: {
        console: "readonly",
        fetch: "readonly",
        URL: "readonly",
        AbortSignal: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
      },
    },
  },
  {
    files: ["{apps,packages}/**/*.{ts,tsx,mts}"],
    extends: [ts.configs.recommended],
  },
  {
    files: ["apps/storefront/**/*.{ts,tsx,mjs}"],
    extends: [next],
    settings: { next: { rootDir: "apps/storefront/" } },
  },
]);
