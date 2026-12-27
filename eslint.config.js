import js from "@eslint/js";
import globals from "globals";
export default [
  { ignores: ["dist/**"] },
  js.configs.recommended,
  { languageOptions: { globals: globals.node } },
  {
    files: ["client/**/*.js", "public/**/*.js", "preview.mjs"],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.serviceworker,
        lucide: "readonly",
      },
    },
  },
];
