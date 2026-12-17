import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({ baseDirectory: __dirname });

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  { ignores: [".next/**", "node_modules/**", "out/**", "next-env.d.ts"] },
  {
    // Extension surfaces are classic scripts loaded together (devices.js
    // first); its EW_*/ew* globals are consumed by the other surfaces,
    // so per-file unused-var checks cannot see their uses.
    files: ["extension/**/*.js"],
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { varsIgnorePattern: "^(EW_|ew[A-Z])" },
      ],
    },
  },
  {
    // Extension capture tests are a Node CommonJS harness (run with
    // `node extension/everywidth-unblock/tests/fullpage-capture.test.js`),
    // not browser/Next code.
    files: ["extension/**/tests/**/*.js"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
      "@typescript-eslint/no-this-alias": "off",
    },
  },
];

export default eslintConfig;
