import js from "@eslint/js";
import eslintConfigPrettier from "eslint-config-prettier";
import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";
import { importX } from "eslint-plugin-import-x";
import preferArrowFunctions from "eslint-plugin-prefer-arrow-functions";
import globals from "globals";
import tseslint from "typescript-eslint";

/** 共通の無視パターン */
export const ignorePatterns = [
  "**/build/**",
  "**/dist/**",
  "**/coverage/**",
  "**/node_modules/**",
  "**/public/**",
  "**/*.min.js",
  // 型情報を持たない設定ファイル群。型付き lint の対象外。
  // vite.config.ts 等は tsconfig の include に含まれないことが多く、
  // 含めると projectService がファイルを解決できずに fatal error になる
  "**/*.config.{js,cjs,mjs,ts,mts,cts}",
  "**/config.*.js",
  "**/.*rc.{js,cjs,mjs}",
  "**/*.setup.{js,cjs,mjs}",
];

/**
 * tsconfig に含まれない .js/.cjs/.mjs 向けの補助設定。
 * Node のグローバルを供給し、CommonJS のスクリプトを許容する
 */
export const jsFallbackConfig = {
  name: "pirika/js-fallback",
  files: ["**/*.{js,cjs,mjs}"],
  languageOptions: { globals: { ...globals.node } },
  rules: {
    // 設定ファイル・スクリプト類は CommonJS のままで良い
    "@typescript-eslint/no-require-imports": "off",
  },
};

/** 全プロジェクト共通のルール (React 非依存) */
export const sharedRules = {
  // --- pirika 固有 ---
  "no-use-before-define": "off",
  "@typescript-eslint/no-use-before-define": "error",
  "@typescript-eslint/explicit-member-accessibility": "error",
  // interface による空オブジェクト型は宣言マージ目的で使うため許容する
  "@typescript-eslint/no-empty-object-type": ["error", { allowInterfaces: "always" }],
  // enum が core no-shadow で誤検知されるため TS 版を使う
  "no-shadow": "off",
  "@typescript-eslint/no-shadow": "error",
  "@typescript-eslint/no-unused-vars": [
    "error",
    {
      argsIgnorePattern: "^_",
      varsIgnorePattern: "^_",
      caughtErrorsIgnorePattern: "^_",
    },
  ],
  "lines-between-class-members": ["error", "always", { exceptAfterSingleLine: true }],
  // Promise の戻りを捨てる呼び出しで使うため、式文の先頭の void のみ許可する
  "no-void": ["error", { allowAsStatement: true }],
  "prefer-arrow-functions/prefer-arrow-functions": [
    "error",
    {
      classPropertiesAllowed: false,
      disallowPrototype: true,
      returnStyle: "unchanged",
      singleReturnOnly: false,
    },
  ],

  // --- セキュリティ ---
  "no-caller": "error",
  "no-eval": "error",
  "no-extend-native": "error",
  "no-new-func": "error",
  "no-proto": "error",
  "no-script-url": "error",
  "@typescript-eslint/no-implied-eval": "error",

  // --- 実バグ検出 ---
  "array-callback-return": "error",
  "default-case-last": "error",
  eqeqeq: ["error", "always", { null: "ignore" }],
  "guard-for-in": "error",
  "no-await-in-loop": "warn",
  "no-constructor-return": "error",
  "no-multi-assign": "error",
  "no-promise-executor-return": "error",
  "no-return-assign": ["error", "always"],
  "no-self-compare": "error",
  "no-template-curly-in-string": "error",
  "no-unmodified-loop-condition": "error",
  "no-unreachable-loop": "error",
  "@typescript-eslint/return-await": "error",

  // --- モダン構文 ---
  "no-alert": "error",
  "no-console": ["warn", { allow: ["warn", "error"] }],
  "no-else-return": ["error", { allowElseIf: false }],
  "no-nested-ternary": "error",
  // redux reducer 等で state を書き換える実装があるため state のみ除外する
  "no-param-reassign": ["error", { props: true, ignorePropertyModificationsFor: ["state"] }],
  "no-var": "error",
  "object-shorthand": ["error", "always"],
  "prefer-const": "error",
  "prefer-template": "error",
  radix: "error",
  "@typescript-eslint/dot-notation": "error",
  "@typescript-eslint/no-useless-constructor": "error",

  // --- import ---
  // js/jsx/ts/tsx 以外 (svg 等) は import に拡張子が必要
  "import-x/extensions": [
    "error",
    "ignorePackages",
    { js: "never", jsx: "never", ts: "never", tsx: "never" },
  ],
  // TS コンパイラが同等の検査をする。`export =` 形式や `export as namespace` 形式の
  // .d.ts (react, redux-logger, typescript-fsa 等の CJS/UMD 系ライブラリ) で
  // デフォルトエクスポートと同名の named export が両方存在し誤検知するため無効化する
  "import-x/default": "off",
  "import-x/namespace": "off",
  "import-x/no-named-as-default": "off",
  "import-x/no-named-as-default-member": "off",
  "import-x/first": "error",
  "import-x/newline-after-import": "error",
  "import-x/no-absolute-path": "error",
  "import-x/no-mutable-exports": "error",
  "import-x/no-self-import": "error",
  "import-x/no-useless-path-segments": "error",
  // 既存コードへの影響が大きいため warn。移行時に --fix で一括整形する想定
  "import-x/order": [
    "warn",
    {
      groups: [["builtin", "external"], "internal", ["parent", "sibling", "index"]],
      "newlines-between": "always",
      alphabetize: { order: "asc", caseInsensitive: true },
    },
  ],
};

/**
 * 共通の flat config 断片を組み立てる
 * @param {object}   options
 * @param {string}   options.tsconfigRootDir 利用側の tsconfig 探索起点 (import.meta.dirname を渡す)
 * @param {string}   options.project         型付き lint と import 解決に使う tsconfig のパス
 * @param {object}   options.globalDefs      languageOptions.globals に展開するグローバル定義
 * @param {string[]} options.files           適用対象のファイルパターン
 * @returns {import('eslint').Linter.Config[]}
 */
export const createSharedConfig = ({ tsconfigRootDir, project, globalDefs, files }) => [
  js.configs.recommended,
  // 型付きルールは必ず files で絞る。tsconfig に含まれないファイル (設定ファイル等) に
  // 適用されると「型情報が無い」で ESLint 全体が例外終了するため
  ...tseslint.config({ files, extends: [...tseslint.configs.recommendedTypeChecked] }),
  importX.flatConfigs.recommended,
  importX.flatConfigs.typescript,
  {
    files,
    languageOptions: {
      globals: globalDefs,
      parserOptions: {
        // projectService は常に "tsconfig.json" という名前の設定ファイルを自動探索するため、
        // project で任意の名前の tsconfig (tsconfig.eslint.json 等) を渡せるよう classic
        // project モードを使う
        project,
        tsconfigRootDir,
      },
    },
    settings: {
      "import-x/resolver-next": [createTypeScriptImportResolver({ project })],
    },
    plugins: { "prefer-arrow-functions": preferArrowFunctions },
    rules: sharedRules,
  },
];

export { eslintConfigPrettier };
