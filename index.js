import globals from "globals";

import {
  createSharedConfig,
  eslintConfigPrettier,
  ignorePatterns,
  jsFallbackConfig,
} from "./shared.js";

export { ignorePatterns };

/**
 * 非 React プロジェクト用の ESLint 設定を生成する
 * @param {object}   [options]
 * @param {string}    options.tsconfigRootDir 利用側の import.meta.dirname
 * @param {string}   [options.project]        import 解決用 tsconfig (既定: "tsconfig.json")
 * @param {string[]} [options.files]          適用対象 (既定: ["**\/*.{ts,mts,cts}"])
 * @param {string[]} [options.ignores]        無視パターン (既定: ignorePatterns)
 * @returns {import('eslint').Linter.Config[]}
 */
export const createConfig = ({
  tsconfigRootDir,
  project = "tsconfig.json",
  files = ["**/*.{ts,mts,cts}"],
  ignores = ignorePatterns,
} = {}) => [
  { ignores },
  ...createSharedConfig({
    tsconfigRootDir,
    project,
    files,
    globalDefs: { ...globals.node, ...globals.es2021 },
  }),
  jsFallbackConfig,
  eslintConfigPrettier,
];

export default createConfig;
