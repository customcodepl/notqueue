import { defineConfig, globalIgnores } from "eslint/config";
import betterTailwind from "eslint-plugin-better-tailwindcss";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier/flat";
import tseslint from "typescript-eslint";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // Type-aware rules for async code: an unawaited promise can drop an
    // error or commit a transaction too early.
    files: ["**/*.{ts,tsx,mts}"],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { projectService: true },
    },
    rules: {
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/no-misused-promises": "error",
    },
  },
  {
    // Dates and times are displayed only through src/i18n/format.ts, which
    // requires the venue's timezone (CLAUDE.md "Time").
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/i18n/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "next-intl",
              importNames: ["useFormatter", "createFormatter", "useNow"],
              message: "Format dates and times with src/i18n/format.ts.",
            },
            {
              name: "next-intl/server",
              importNames: ["getFormatter", "getNow"],
              message: "Format dates and times with src/i18n/format.ts.",
            },
          ],
        },
      ],
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "NewExpression[callee.object.name='Intl'][callee.property.name=/^(DateTimeFormat|RelativeTimeFormat)$/]",
          message: "Format dates and times with src/i18n/format.ts.",
        },
        {
          selector:
            "CallExpression[callee.property.name=/^toLocale(Date|Time)?String$/]",
          message: "Format dates and times with src/i18n/format.ts.",
        },
      ],
    },
  },
  {
    // Design tokens only (DESIGN.md §3.2, ADR-0024): the theme in globals.css
    // defines only our colors and scales, so any other class is unknown, and
    // arbitrary values would bypass it. An exception needs an eslint-disable
    // comment with its reason (F-DESIGN-SYSTEM decision 7).
    files: ["src/**/*.{ts,tsx}"],
    plugins: { "better-tailwindcss": betterTailwind },
    settings: {
      "better-tailwindcss": { entryPoint: "src/app/globals.css" },
    },
    rules: {
      "better-tailwindcss/no-unknown-classes": "error",
      "better-tailwindcss/no-conflicting-classes": "error",
      "better-tailwindcss/no-duplicate-classes": "error",
      "better-tailwindcss/no-deprecated-classes": "error",
      "better-tailwindcss/no-concatenated-classes": "error",
      "better-tailwindcss/no-restricted-classes": [
        "error",
        {
          restrict: [
            {
              pattern: String.raw`^(?:.*:)?!?-?[\w-]+-\[.+\]!?$`,
              message:
                "Arbitrary values bypass the design tokens: use a token (DESIGN.md §3.2).",
            },
            {
              pattern: String.raw`^(?:.*:)?!?-?[\w-]+-\(.+\)!?$`,
              message:
                "Arbitrary variables bypass the design tokens: use a token (DESIGN.md §3.2).",
            },
            {
              pattern: String.raw`^(?:.*:)?\[.+\]$`,
              message:
                "Arbitrary properties bypass the design tokens: use a token or the ui components.",
            },
          ],
        },
      ],
    },
  },
  // Must stay last: turns off rules that conflict with Prettier.
  prettier,
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "coverage/**",
    "playwright-report/**",
    "test-results/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
