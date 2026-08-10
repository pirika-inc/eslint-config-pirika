import jsxA11y from "eslint-plugin-jsx-a11y";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

import {
  createSharedConfig,
  eslintConfigPrettier,
  ignorePatterns,
  jsFallbackConfig,
} from "./shared.js";

export { ignorePatterns };

/** React 固有ルール */
const reactRules = {
  // React Compiler の診断を含む。旧 eslint-plugin-react-compiler の後継
  ...reactHooks.configs["recommended-latest"].rules,

  // js/ts で JSX を書いてはいけない
  "react/jsx-filename-extension": ["error", { extensions: [".jsx", ".tsx"] }],
  // 関数コンポーネントはアロー式に統一する
  "react/function-component-definition": [
    "error",
    { namedComponents: "arrow-function", unnamedComponents: "arrow-function" },
  ],
  // PropTypes は使わない (TypeScript で保証されるため)
  "react/prop-types": "off",
  // 外部にライブラリとして提供しないためデフォルト値は要求しない
  "react/require-default-props": "off",

  // --- 関数コンポーネント時代のベストプラクティス (airbnb から継承) ---
  "react/button-has-type": "error",
  "react/jsx-boolean-value": "error",
  "react/jsx-curly-brace-presence": ["error", { props: "never", children: "never" }],
  "react/jsx-fragments": "error",
  "react/jsx-no-constructed-context-values": "error",
  "react/jsx-no-script-url": "error",
  "react/jsx-no-useless-fragment": "error",
  "react/jsx-pascal-case": "error",
  "react/no-array-index-key": "error",
  "react/no-danger": "warn",
  "react/no-invalid-html-attribute": "error",
  "react/no-unstable-nested-components": "error",
  "react/self-closing-comp": "error",
  "react/style-prop-object": "error",
  "react/void-dom-elements-no-children": "error",

  // jsx-a11y recommended には含まれないが airbnb にはあったため維持する
  "jsx-a11y/control-has-associated-label": "error",
  "jsx-a11y/lang": "error",
};

/**
 * React プロジェクト用の ESLint 設定を生成する
 * @param {object}   [options]
 * @param {string}    options.tsconfigRootDir 利用側の import.meta.dirname
 * @param {string}   [options.project]        import 解決用 tsconfig (既定: "tsconfig.json")
 * @param {string[]} [options.files]          適用対象 (既定: ["**\/*.{ts,tsx}"])
 * @param {string[]} [options.ignores]        無視パターン (既定: ignorePatterns)
 * @returns {import('eslint').Linter.Config[]}
 */
export const createConfig = ({
  tsconfigRootDir,
  project = "tsconfig.json",
  files = ["**/*.{ts,tsx}"],
  ignores = ignorePatterns,
} = {}) => [
  { ignores },
  ...createSharedConfig({
    tsconfigRootDir,
    project,
    files,
    globalDefs: { ...globals.browser, ...globals.es2021 },
  }),
  jsxA11y.flatConfigs.recommended,
  react.configs.flat.recommended,
  // React 17+ の新 JSX 変換。react-in-jsx-scope / jsx-uses-react を off にする
  react.configs.flat["jsx-runtime"],
  {
    files,
    settings: { react: { version: "detect" } },
    plugins: { "react-hooks": reactHooks },
    rules: reactRules,
  },
  jsFallbackConfig,
  eslintConfigPrettier,
];

export default createConfig;
