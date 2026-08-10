# eslint-config-pirika

ピリカにおけるESLint共有設定

v3.0.0 から ESLint 9 の flat config に対応し、`eslint-config-airbnb` への依存を廃止した。旧バージョン (v2 以前、`.eslintrc` 形式) からの移行については[トラブルシューティング](#トラブルシューティング)を参照。

## 使用方法

### パッケージのインストール

```sh
$ npm install -D eslint-config-pirika eslint@^9 prettier
```

※ v3.0.0 からプラグイン一式は `eslint-config-pirika` の `dependencies` に含まれるため、利用側での追加インストールは不要。

### `eslint.config.js` の設定

```js
// eslint.config.js (Reactプロジェクトの場合)
import { createConfig } from "eslint-config-pirika/react";

export default createConfig({
  tsconfigRootDir: import.meta.dirname,
});
```

```js
// eslint.config.js (それ以外の場合)
import { createConfig } from "eslint-config-pirika";

export default createConfig({
  tsconfigRootDir: import.meta.dirname,
});
```

`createConfig()` が受け取るオプション:

| オプション | 既定値 | 説明 |
| --- | --- | --- |
| `tsconfigRootDir` | (必須) | 利用側の tsconfig 探索起点。`import.meta.dirname` を渡す |
| `project` | `"tsconfig.json"` | 型付き lint と import 解決に使う tsconfig のパス。lint 対象が tsconfig.json の `include` に収まらない場合は `tsconfig.eslint.json` 等を指定する |
| `files` | non-React: `["**/*.{ts,mts,cts}"]` / React: `["**/*.{ts,tsx}"]` | 適用対象のファイルパターン |
| `ignores` | 既定の無視パターン (`build`, `dist`, `node_modules` 等) | 無視パターンを上書きしたい場合に指定 |

### `.prettierrc.js` の設定

```js
import prettierConfig from "eslint-config-pirika/prettier-config";

export default { ...prettierConfig };
```

CJS のリポジトリでは `.prettierrc.cjs` から以下のように読み込む。

```js
const prettierConfig = require("eslint-config-pirika/prettier-config");

module.exports = { ...prettierConfig };
```

## 設定内容

### ESLint

ベースは `@eslint/js` の recommended と `typescript-eslint` の recommendedTypeChecked、各プラグインの recommended。かつては `eslint-config-airbnb` をベースにしていたが、flat config 未対応かつ長期未更新のため v3.0.0 で廃止した。airbnb のルールのうちセキュリティ・実バグ検出上価値の高いものは個別に引き継いでいる。

React 側は hooks + 関数コンポーネントを対象とし、クラスコンポーネント向けのルールは含まない。React Compiler の診断 (purity / immutability / preserve-manual-memoization 等) は `eslint-plugin-react-hooks@^7` の `recommended-latest` 経由で提供される (旧 `eslint-plugin-react-compiler` は使用しない)。

pirika 固有の変更点:

- `no-use-before-define`
    - 定義より前に使用できない (@typescript-eslint 側を使用)
- `@typescript-eslint/explicit-member-accessibility`
    - クラスの public/private は必ず書く
- `lines-between-class-members`
    - クラスメンバ間の空行は入れる。ただしフィールド宣言等1行のときは入れない。
- `no-void`
    - 式文の最初に書くものだけ許可(Promiseの戻りを取らない呼び出し時に使用する)
- `import-x/extensions`
    - js/jsx/ts/tsx 以外はimportに拡張子が必要(svg等)
- `react/jsx-filename-extension` (Reactのみ)
    - js/tsでJSXを書いてはいけない
- `react/react-in-jsx-scope` off (Reactのみ)
    - JSXで import React from "react" を書かなくてもいい (`react/configs.flat["jsx-runtime"]` が担当)
- `prefer-arrow-functions/prefer-arrow-functions`
    - なるべくアロー式での関数を書く
- `react/prop-types`, `react/require-default-props` off (Reactのみ)
    - PropTypesは使用しない(TypeScriptで保証されるから)
- `react/function-component-definition` (Reactのみ)
    - 関数コンポーネントはアロー式のみ許容

### 任意で有効化するルール

以下は既定では無効化しているが、リポジトリの方針に応じて個別に有効化してよい。

- `import-x/no-cycle`: 循環参照を検出するが、全ファイル走査のため lint 時間が大きく伸びる。

```js
// eslint.config.js
import { createConfig } from "eslint-config-pirika/react";

export default [
  ...createConfig({ tsconfigRootDir: import.meta.dirname }),
  { rules: { "import-x/no-cycle": "error" } },
];
```

### Prettier

- `trailingComma`
   - 末尾カンマを常に付ける
- `printWidth`
  - 行の最大桁数は120文字 (長めのidentifierを使用する場合のため)

## トラブルシューティング

### `eslint.config.js` を読み込んでくれない / `import.meta.dirname` が使えないと言われる

`createConfig()` は `import.meta.dirname` の利用を前提としており ESM である必要がある。利用側の `package.json` に `"type": "module"` が無いリポジトリでは、ファイル名を `eslint.config.js` ではなく `eslint.config.mjs` にすること。

### `Parsing error: ... was not found by the project service`

lint 対象のファイルが `project` で指定した tsconfig の `include` に含まれていない。多くは `tsconfig.json` が `src` 配下しか含んでおらず、lint 対象がそれより広い場合に起きる。以下のいずれかで対応する。

- lint 対象を広く含む tsconfig (`tsconfig.eslint.json` 等) を用意し、`createConfig({ project: "tsconfig.eslint.json" })` のように指定する
- 該当ファイルが型チェック不要な設定ファイル等であれば `ignores` に追加する

### `ERR_PACKAGE_PATH_NOT_EXPORTED: Package subpath './v4' is not defined`

`eslint-plugin-react-compiler` が併存しているサイン。`eslint-plugin-react-hooks@^7` が依存する `zod-validation-error` のバージョンと衝突するため、`npm uninstall eslint-plugin-react-compiler` で解消する。React Compiler の診断は `eslint-plugin-react-hooks@^7` に統合済みのため、`eslint-plugin-react-compiler` は不要。

### v2 以前 (`.eslintrc` 形式) からの移行

1. 旧依存を削除し、新しい依存を入れる。

   ```sh
   npm uninstall \
     eslint-config-airbnb eslint-config-airbnb-base eslint-config-react-app \
     eslint-plugin-prefer-arrow eslint-plugin-jsx-a11y eslint-plugin-react \
     eslint-plugin-react-hooks eslint-plugin-import eslint-config-prettier \
     eslint-plugin-react-compiler \
     @typescript-eslint/eslint-plugin @typescript-eslint/parser

   npm i -D eslint@^9.39.5 eslint-config-pirika@^3.0.0 prettier@^3
   ```

2. `.eslintrc.js` / `.eslintrc.cjs` / `.eslintignore` を削除し、上記の `eslint.config.js` (または `.mjs`) を作成する。`.eslintignore` の内容は `createConfig({ ignores: [...] })` に移す。
3. `npx eslint --fix .` を実行し、自動修正可能な差分を一括反映する。
4. **`npx tsc --noEmit` を必ず実行する。** `--fix` が型アサーションを誤って除去しビルドを壊すことがあるため、無検証でコミットしない。
5. `npx eslint .` で残りの手動対応が必要な項目を確認する。

## LICENSE

MIT
