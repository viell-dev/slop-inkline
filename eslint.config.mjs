// @ts-check
import obsidianmd from "eslint-plugin-obsidianmd";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig(
  globalIgnores([
    ".npm-cache/",
    ".obsidian-cache/",
    "coverage/",
    "dist/",
    "docs/.vitepress/dist/",
    "docs/.vitepress/cache/",
    "test-results/",
  ]),
  // The rules Obsidian's community directory review applies, to every file.
  obsidianmd.configs.recommended,
  {
    files: ["**/*.{ts,mts}"],
    extends: [
      tseslint.configs.strictTypeChecked,
      tseslint.configs.stylisticTypeChecked,
    ],
    rules: {
      // strictTypeChecked turns this back on. The recommended config runs
      // obsidianmd/no-misused-promises in its place, the same rule without
      // Obsidian's chaining then counted as a Promise, as the review does;
      // both together report every real Promise twice.
      "@typescript-eslint/no-misused-promises": "off",
      // Obsidian deprecates instanceOf from 1.16, where instanceof works across
      // windows too. In the older versions manifest.json allows, instanceof is
      // false for a popout window's nodes and events, so the plugin keeps
      // instanceOf. Remove this once minAppVersion is 1.16.0 or later. It is
      // named without its package, as the rule does not find the package of a
      // method called with ?. after a value that may be missing.
      "@typescript-eslint/no-deprecated": ["error", { allow: ["instanceOf"] }],
    },
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ["**/*.{js,mjs}"],
    extends: [tseslint.configs.disableTypeChecked],
  },
  // Each notice the plugin shows is marked as Inkline's, so that styles.css
  // keeps its English in order in a right-to-left interface (#267).
  {
    files: ["src/**/*.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "NewExpression[callee.name='Notice']:not(CallExpression[callee.name='markNotice'] > NewExpression)",
          message:
            "Show a notice as markNotice(new Notice(…)), from src/notices.ts, so that its English keeps its order in a right-to-left interface.",
        },
      ],
    },
  },
  // src/notes/ builds on src/vault/, and the editor and the library build on
  // both. Neither imports what builds on it, so that no module there imports
  // one that imports it back (#488). This is the core rule, which the
  // recommended config turns off for typescript-eslint's of the same name:
  // options given here to that one would replace the imports the recommended
  // config restricts with it, rather than add to them.
  {
    files: ["src/vault/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["../notes/*", "../editor/*", "../library/*"],
              message:
                "src/vault/ is what src/notes/, the editor, and the library build on, so it imports none of them.",
            },
          ],
        },
      ],
    },
  },
  {
    files: ["src/notes/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              group: ["../editor/*", "../library/*"],
              message:
                "src/notes/ is what the editor and the library build on, so it imports neither of them.",
            },
          ],
        },
      ],
    },
  },
  // Development tools run in Node.js, not in Obsidian.
  {
    files: ["scripts/**", "test/**", "docs/.vitepress/**", "*.{js,mjs}"],
    languageOptions: { globals: globals.node },
    rules: {
      // Wraps no-console to point at Obsidian's logging guideline.
      "obsidianmd/rule-custom-message": "off",
      "no-console": "off",
      "obsidianmd/no-nodejs-modules": "off",
      "import/no-nodejs-modules": "off",
    },
  },
  // Scripts call GitHub's API with Node.js's own fetch, as Obsidian's
  // requestUrl does not exist there.
  {
    files: ["scripts/**"],
    rules: { "no-restricted-globals": "off" },
  },
  // The documentation site's theme runs in the reader's browser, not in
  // Obsidian: it reads the list of the guide's versions with fetch, and has
  // no popout windows to find a document in.
  {
    files: ["docs/.vitepress/theme/**"],
    languageOptions: { globals: globals.browser },
    rules: {
      "no-restricted-globals": "off",
      "obsidianmd/prefer-active-doc": "off",
    },
  },
);
