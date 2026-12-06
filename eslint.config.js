// ESLint (flat config). Kept deliberately small: rules that catch real bugs or enforce user rules.
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import jsxA11y from "eslint-plugin-jsx-a11y";
import globals from "globals";

const KEY_ENV = ["DREAMCATCHER_GROK_API_KEY", "XAI_API_KEY", "TF_LLM_API_KEY", "GROK_API_KEY"];

export default tseslint.config(
  { ignores: ["dist/**", "src-tauri/**", "crates/**", "node_modules/**", "references/**", "AppImage/**", "qa/**", "public/**"] },
  {
    files: ["src/**/*.{ts,tsx}", "scripts/**/*.{js,mjs,ts}", "*.config.{js,ts}"],
    languageOptions: {
      parser: tseslint.parser,
      ecmaVersion: 2022,
      sourceType: "module",
      globals: { ...globals.browser, ...globals.node },
    },
    plugins: { "react-hooks": reactHooks, "jsx-a11y": jsxA11y, "@typescript-eslint": tseslint.plugin },
    linterOptions: { reportUnusedDisableDirectives: "off" },
    rules: {
      // Hooks called conditionally are real bugs.
      "react-hooks/rules-of-hooks": "error",
      // User rule: development and tests never read cloud API keys from the environment.
      // The app's own keys live in the OS keyring via Settings (src-tauri/src/secrets.rs).
      "no-restricted-properties": [
        "error",
        ...KEY_ENV.map((k) => ({ object: "env", property: k, message: "Never read cloud API keys from the environment (user rule). Keys come from the OS keyring via Settings." })),
      ],
      "no-debugger": "error",
      "no-dupe-keys": "error",
      "no-unreachable": "error",
      "no-restricted-syntax": [
        "error",
        {
          selector: "FunctionDeclaration[id.name='isTauri']",
          message: "Import isTauri from \"@/lib/tauri\" instead of redeclaring it.",
        },
        {
          selector: "VariableDeclarator[id.name='isTauri']",
          message: "Import isTauri from \"@/lib/tauri\" instead of redeclaring it.",
        },
        {
          selector: "Literal[value='__TAURI_INTERNALS__']",
          message: "Use isTauri() from \"@/lib/tauri\" instead of checking __TAURI_INTERNALS__ directly.",
        },
      ],
    },
  },
  {
    files: ["src/lib/tauri.ts", "src/**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": "off",
    },
  },
);
