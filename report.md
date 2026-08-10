# eslint-config-pirika ESLint v9 対応 調査レポート

作成日: 2026-08-09 / 対象リポジトリ: `eslint-config-pirika`

現行の最新リリースは **v2.0.0**（npm `latest` / tag `2.0.0`）。ただし v2.0.0 は `main` にのみ入っており **`develop` へ backmerge されていない**（`develop` の `package.json` は `1.0.2` のまま）。
v2.0.0 の `index.js` / `react.js` / `prettier-config.js` は `develop` と**バイト単位で同一**（バージョン番号のみの変更）であり、本レポートのルール分析はそのまま有効である。

---

## 0. ブリーフ (前提の確定)

| 項目 | 内容 |
| --- | --- |
| 想定読者 | 本リポジトリと利用側リポジトリを触るエンジニア |
| 成果物レベル | 実装着手できる詳細度。目標ファイルの全文と利用側の移行手順まで含む |
| 公開範囲 | 公開 (本リポジトリは public のため、社外から閲覧可能) |
| 非掲載事項 | 社内の非公開リポジトリ名・内部パス・業務コード、顧客名、認証情報、本番環境の固有情報 |
| 用語 | 「旧設定」= v2.0.0 までの `.eslintrc` 形式 / 「新設定」= 本レポートが提案する flat config |
| 図形式 | 表とコードブロックのみ (図版なし) |
| 出力先 | 本リポジトリ直下の `report.md` |

> 注記: 本リポジトリは公開リポジトリのため、社内の非公開プロジェクト名は匿名化している。
> 本 config を利用している 5 プロジェクトを 利用側 A〜E、本 config を使わず独自に v9 移行済みの
> プロジェクトを 別系統 F、v9/v10 移行の参考にした社内の別プロジェクトを 参考 P / 参考 Q と表記する。
> 実測データはすべて実在のプロジェクトから取得したもので、対応表は社内の非公開リポジトリの issue に記載している。

本レポートのゴールは調査結果の確定まで。 実装 (ファイル書き換え) は別セッションで、本レポートの第 7〜9 章をそのまま手順書として実施する。

---

## 1. 結論サマリ

1. ESLint v9 (`^9.39.5`) を採用する。v10 は採用しない。 `eslint-plugin-react` と `eslint-plugin-jsx-a11y` が v10 非対応であることを peerDependencies から実測で確認した (§4)。
2. `eslint-config-airbnb` / `airbnb-base` は廃止する。 代替は `@eslint/js` recommended + `typescript-eslint` recommendedTypeChecked + 各プラグインの recommended + airbnb から選抜した実バグ検出系ルール。
3. `eslint-plugin-react-compiler` は採用しない。`eslint-plugin-react-hooks@^7` で置き換える。 v7 が React Compiler の診断ルールを全て吸収済みであることを実測で確認した (§5)。ユーザ要件「react compiler での最適化がかかるようにしたい」は v7 の `recommended-latest` で満たされる。
4. ルール数は 286 → 221。廃止 104 件はほぼ全てが (a) Prettier と役割が重なる整形系、(b) クラスコンポーネント時代の React ルール、(c) typescript-eslint v8 で改名/統合された旧ルール。新規 39 件のうち 17 件が react-hooks で、これは現状 1 件も有効になっていない 領域である (§6)。
5. パッケージは ESM + ファクトリ関数形式に作り替え、v3.0.0 の破壊的変更としてリリースする (§7)。
6. 実測した移行コスト: 利用側 C の複製で `eslint .` → 計 639 件が `--fix` 1 回で 97 件まで減る。残る 97 件のうち 56 件は `@typescript-eslint/no-empty-object-type` の 1 パターン (§10.3)。
   ただし `--fix` はビルドを壊しうる — 実測で `tsc --noEmit` が 0 エラーから 1 エラーになった。移行手順に型チェックを必須ステップとして組み込んでいる (§10.1)。
7. 提案する 3 ファイル構成 (`shared.js` / `index.js` / `react.js`) は 実際に組み立てて実リポジトリに適用するところまで検証済み (§8)。検証の過程で「型付きルールを `files` でスコープしないと `eslint .` が例外終了する」という致命的な問題を発見・修正している。

---

## 2. 現状分析

### 2.1 本リポジトリの構成

```
index.js           … 非 React 用 (airbnb-base ベース)
react.js           … React 用 (airbnb ベース)
prettier-config.js … Prettier 設定
bin/install-deps       … 非 React 用の peer 依存を npm install する CLI
bin/install-deps-react … React 用の peer 依存を npm install する CLI
```

### 2.2 利用側リポジトリ (実測)

| リポジトリ | 参照 | eslint | react | 備考 |
| --- | --- | --- | --- | --- |
| 利用側 A | `eslint-config-pirika/react` | 8 系 | 17 | |
| 利用側 B | `eslint-config-pirika/react` | ^8.27.0 | 18 | |
| 利用側 C | `eslint-config-pirika/react` | ^8.27.0 | 18 | 唯一 node_modules が存在し実測可能だった |
| 利用側 D | `eslint-config-pirika/react` | ^8.0.0 | 17 | クラスコンポーネントが残存。独自 override 多数 |
| 利用側 E | `eslint-config-pirika/react` | ^8.0.0 | 17 | |
| 別系統 F | 参照なし (独自 flat config) | ^9.39.4 | 19 | 既に v9 移行済み。react-hooks ^7.1.1 を使用 |

別系統 F は本 config を使わず独自に v9 flat config へ移行済み。移行後は本 config に寄せ直す候補だが、本レポートのスコープ外とする。

### 2.3 現状の有効ルール数 (実測)

利用側 C で `eslint --print-config` を実行して算出:

| 名前空間 | 有効ルール数 |
| --- | ---: |
| core | 135 |
| `@typescript-eslint` | 38 |
| `react` | 56 |
| `jsx-a11y` | 32 |
| `import` | 24 |
| `prefer-arrow` | 1 |
| 合計 | 286 |

重要な発見: `react-hooks` のルールが 1 件も有効になっていない。
`eslint-config-airbnb` は hooks ルールを別エントリ (`eslint-config-airbnb/hooks`) に分離しており、本 config はそれを読み込んでいない。つまり `rules-of-hooks` / `exhaustive-deps` は 現在まったく検査されていない。React を主対象とする共有 config としてこれは最大の穴であり、今回の移行で解消される。

### 2.4 既存の潜在バグ

`index.js` / `react.js` の `parserOptions` に以下がある:

```js
project: "./tsconfig.eslint.json",
tsConfigRootDir: __dirname,          // ← 誤り
```

- `__dirname` は eslint-config-pirika パッケージ自身のディレクトリを指すため、利用側の `tsconfig.eslint.json` ではなく本パッケージ配下を探しに行く。
- さらに typescript-eslint の正しいオプション名は `tsconfigRootDir` であり、`tsConfigRootDir` (大文字 C) は存在しないオプションなので黙って無視される。結果として実際には cwd 基準で解決され、たまたま動いていた。

新設定では `tsconfigRootDir` を利用側から渡すファクトリ形式にすることで、この 2 点を同時に解消する。

---

## 3. 参考実装の調査

### 3.1 参考プロジェクト P (社内の別 React プロジェクト)

本 config をベースに v9 flat config 化済み。新設定の雛形として最も近い。 ただし以下 2 点の不具合を実測で確認した。

```js
plugins: {
  "import-x": importPlugin,
  "jsx-a11y": jsxA11y,        // ← 登録だけ
  ...
},
rules: {
  ...react.configs.recommended.rules,      // react は展開されている
  ...reactHooks.configs.recommended.rules, // react-hooks も展開されている
  // jsxA11y.flatConfigs.recommended.rules と importPlugin.flatConfigs.* は展開されていない
}
```

`grep` で確認したところ、`jsxA11y.` / `importPlugin.flatConfigs` の参照は `plugins:` ブロック内にしか存在しない。

> つまり 参考 P では a11y ルールと import ルールが 1 件も動いていない。

ユーザ要件で a11y は必須のため、ここは 参考 P を踏襲せず修正する。

### 3.2 参考プロジェクト Q (社内の別 React プロジェクト)

ESLint `^10.8.0` へ移行済み。ただし `eslint-plugin-react` / `eslint-plugin-jsx-a11y` / `eslint-plugin-react-hooks` を一切使っていない (React プロジェクトであるにもかかわらず)。

これは「v10 に上げるには react 系プラグインを捨てるしかない」という社内での実証であり、§4 の結論を裏付ける。react/a11y を必須とする本 config が v10 に行けないことの直接の証拠として扱える。

---

## 4. なぜ v9 で止めるのか (v10 ブロッカーの実測)

`npm view <pkg> peerDependencies` の実測結果:

| パッケージ | 最新版 | eslint peer 範囲 | v10 可否 | 最終更新 |
| --- | --- | --- | :---: | --- |
| `eslint-plugin-react` | 7.37.5 | `^3 \|\| … \|\| ^8 \|\| ^9.7` | ✗ | 2025-04 |
| `eslint-plugin-jsx-a11y` | 6.10.2 | `^3 \|\| … \|\| ^8 \|\| ^9` | ✗ | 2024-10 |
| `eslint-plugin-react-hooks` | 7.1.1 | `… \|\| ^9.0.0 \|\| ^10.0.0` | ✓ | 2026-08 |
| `typescript-eslint` | 8.66.0 | `^8.57.0 \|\| ^9.0.0 \|\| ^10.0.0` | ✓ | 2026-08 |
| `eslint-plugin-import-x` | 4.17.1 | `^8.57.0 \|\| ^9.0.0 \|\| ^10.0.0` | ✓ | 2026-06 |
| `eslint-plugin-prefer-arrow-functions` | 3.10.1 | `^8.57.0 \|\| ^9.0.0 \|\| ^10.0.0` | ✓ | 2026-07 |
| `eslint-config-prettier` | 10.1.8 | `>=7.0.0` | ✓ | 2025-07 |

ブロッカーは `eslint-plugin-react` と `eslint-plugin-jsx-a11y` の 2 つのみであることを確認した (ユーザ提示の 2 件と一致。他に追加のブロッカーは見つからなかった)。

上流 issue の状況 (2026-08-09 時点):

- [jsx-eslint/eslint-plugin-jsx-a11y#1075](https://github.com/jsx-eslint/eslint-plugin-jsx-a11y/issues/1075) — Open。2026-02-09 起票。メンテナからの回答・マイルストーンなし。関連 PR #1079 / #1081 が open。
- [jsx-eslint/eslint-plugin-react#3977](https://github.com/jsx-eslint/eslint-plugin-react/issues/3977) — Open。原因は `context.getFilename()` が v10 で削除されたこと (`contextOrFilename.getFilename is not a function`)。メンテナからの回答・時期の言及なし。

補足: `eslint-plugin-react` には `next` タグ (7.8.0-rc.0) が存在するが 2018 年公開の残骸であり、v10 対応版ではない。

判断: v9 系の最新 `^9.39.5` に固定する。 上記 2 プラグインが v10 対応したら v3 として上げる。

### 4.1 `@eslint/js` のバージョンに注意

`@eslint/js` の latest は 10.0.1 で peer が `eslint: ^10.0.0`。ESLint 9 を使う本 config では `@eslint/js@^9.39.5` を明示指定する必要がある (`^9` を付けずに入れると v10 が入り peer 警告になる)。参考 Q が `@eslint/js@^10.0.1` なのは v10 だからであり、そのまま真似してはいけない。

---

## 5. react-compiler の扱い (要件に対する代替提案)

ユーザ要件は「`eslint-plugin-react-compiler` も入れておき、react compiler での最適化がかかるようにしたい」。調査の結果、この要件はプラグインを入れ替えた方が良く満たされるため、代替を提案する。

### 5.1 実測

`eslint-plugin-react-compiler`:
- 最新 `19.1.0-rc.2` (2025-08 公開、以後更新なし)。latest タグが RC のまま約 1 年停滞。
- 提供ルールは `react-compiler/react-compiler` の 1 個のみ。

`eslint-plugin-react-hooks@7.1.1` (2026-08 公開) の提供ルール (実測):

```
capitalized-calls, component-hook-factories, config, error-boundaries,
exhaustive-deps, exhaustive-effect-dependencies, fbt, gating, globals, hooks,
immutability, incompatible-library, invariant, memo-dependencies,
memoized-effect-dependencies, no-deriving-state-in-effects,
preserve-manual-memoization, purity, refs, rule-suppression, rules-of-hooks,
set-state-in-effect, set-state-in-render, static-components, syntax, todo,
unsupported-syntax, use-memo, void-use-memo
```

`purity` / `immutability` / `preserve-manual-memoization` / `set-state-in-effect` / `static-components` / `refs` / `globals` / `error-boundaries` / `gating` / `config` はいずれも React Compiler の診断そのものである。`configs["recommended-latest"]` は以下 17 ルールを有効化する:

```
rules-of-hooks(error), exhaustive-deps(warn), static-components(error),
use-memo(error), void-use-memo(error), preserve-manual-memoization(error),
incompatible-library(warn), immutability(error), globals(error), refs(error),
set-state-in-effect(error), error-boundaries(error), purity(error),
set-state-in-render(error), unsupported-syntax(warn), config(error), gating(error)
```

### 5.2 判断

> `eslint-plugin-react-compiler` は採用せず、`eslint-plugin-react-hooks@^7` の `recommended-latest` を採用する。

理由:
- React Compiler の診断は react-hooks v7 に統合済みで、単独プラグイン (1 ルール) より カバレッジが広い。
- 単独プラグインは RC 停滞中。共有 config の依存に RC 版を載せると、利用側リポジトリ全てが RC に固定される。
- 社内先行事例 別系統 F が既に react-hooks `^7.1.1` + `set-state-in-effect` / `immutability` を使っており、社内の実績もこちら側にある。

これは要件の否定ではなく実現手段の置換である。「react compiler の最適化がかかるかを lint で検査する」という目的は満たされる。

### 5.3 補足: react-compiler と react-hooks を同居させると壊れる

調査中、両プラグインを同時にインストールしたところ react-hooks がロードできなくなった:

```
Error [ERR_PACKAGE_PATH_NOT_EXPORTED]:
Package subpath './v4' is not defined by "exports" in .../zod-validation-error/package.json
```

`npm ls` で原因を特定した:

```
├─┬ eslint-plugin-react-compiler@19.1.0-rc.2
│ └── zod-validation-error@3.5.4          ← ^3.0.3 を要求
└─┬ eslint-plugin-react-hooks@7.1.1
  └── zod-validation-error@4.0.2          ← ^3.5.0 || ^4.0.0 だが実装は /v4 を import
```

`eslint-plugin-react-compiler` が `zod-validation-error@^3.0.3` を要求するため npm が 3.5.4 に寄せ、react-hooks の宣言範囲 (`^3.5.0 || ^4.0.0`) も形式上は満たしてしまう。しかし react-hooks の実装は `zod-validation-error/v4` を import するため、3.x では存在しないサブパスを掴んで落ちる。

> これは §5.2 の判断 (react-compiler を採用しない) を追加で裏付ける。
> react-compiler を入れなければこの競合は発生しない。実際、react-compiler を除いた構成では `zod-validation-error@4.0.2` が素直に解決され、本レポートの全検証が問題なく通っている。

したがって本パッケージにも利用側にも `overrides` は不要。ただし移行時に react-compiler をアンインストールし忘れると踏むため、§10.1 の uninstall 対象に含めてある。

---

## 6. ルールの採用 / 廃止

### 6.1 全体の差分 (実測)

同一ファイル (`*.tsx`) に対する `eslint --print-config` の有効ルール集合を新旧で比較した。
`import/*` → `import-x/*` の名前空間変更と、core → `@typescript-eslint/*` への実装移管 (`no-shadow`, `no-throw-literal`→`only-throw-error`, `no-return-await`→`return-await` 等) は「同一ルール」として正規化済み。

| | 旧 | 新 |
| --- | ---: | ---: |
| core | 135 | 74 |
| `@typescript-eslint` | 38 | 49 |
| `react` | 56 | 35 |
| `jsx-a11y` | 32 | 33 |
| `import(-x)` | 24 | 12 |
| `react-hooks` | 0 | 17 |
| `prefer-arrow(-functions)` | 1 | 1 |
| 合計 | 286 | 221 |

廃止 104 件 / 新規 39 件。

### 6.2 廃止するルール

#### (a) core 60 件 — 整形系・好み系

```
arrow-body-style, block-scoped-var, camelcase, class-methods-use-this,
consistent-return, default-case, default-param-last, func-names, global-require,
grouped-accessor-pairs, lines-around-directive, max-classes-per-file, new-cap,
no-bitwise, no-buffer-constructor, no-class-assign, no-continue, no-extra-bind,
no-extra-label, no-inner-declarations, no-iterator, no-label-var, no-labels,
no-lone-blocks, no-lonely-if, no-loop-func, no-multi-str, no-new, no-new-object,
no-new-require, no-new-wrappers, no-octal-escape, no-path-concat, no-plusplus,
no-restricted-exports, no-restricted-globals, no-restricted-properties,
no-restricted-syntax, no-sequences, no-undef-init, no-underscore-dangle,
no-unneeded-ternary, no-useless-computed-key, no-useless-concat,
no-useless-rename, no-useless-return, no-with, one-var, operator-assignment,
prefer-arrow-callback, prefer-destructuring, prefer-exponentiation-operator,
prefer-numeric-literals, prefer-object-spread, prefer-regex-literals,
spaced-comment, strict, symbol-description, vars-on-top, yoda
```

廃止理由の内訳:
- Prettier と役割が重なる / 整形: `arrow-body-style`, `lines-around-directive`, `operator-assignment`, `spaced-comment`, `one-var`, `yoda`, `no-unneeded-ternary`
- TypeScript が同等以上に検査する: `block-scoped-var`, `consistent-return` (戻り値型)、`default-case` (網羅性チェック)、`no-undef-init`, `strict`, `new-cap`
- Node/CommonJS 時代の遺物: `global-require`, `no-buffer-constructor`, `no-new-require`, `no-path-concat`, `no-iterator`
- 賛否が分かれ実利が薄い (airbnb 固有色が強い): `no-plusplus`, `no-underscore-dangle`, `no-continue`, `no-bitwise`, `no-restricted-syntax` (`for...of` 禁止)、`camelcase`, `prefer-destructuring`, `class-methods-use-this`, `max-classes-per-file`

> `no-restricted-syntax` の廃止は特に効く。airbnb はこれで `for...of` / `for...in` を禁止しており、現代の TS では不要な制約。

#### (b) React 24 件 — クラスコンポーネント時代のルール

```
react/default-props-match-prop-types, react/destructuring-assignment,
react/forbid-foreign-prop-types, react/forbid-prop-types, react/jsx-no-bind,
react/jsx-props-no-spreading, react/jsx-uses-react,
react/no-access-state-in-setstate, react/no-arrow-function-lifecycle,
react/no-did-update-set-state, react/no-namespace,
react/no-redundant-should-component-update, react/no-this-in-sfc, react/no-typos,
react/no-unused-class-component-methods, react/no-unused-prop-types,
react/no-unused-state, react/no-will-update-set-state, react/prefer-es6-class,
react/prefer-exact-props, react/prefer-stateless-function, react/sort-comp,
react/state-in-constructor, react/static-property-placement
```

ユーザ方針「react 周りは hooks + function components をターゲットとする」に完全に沿う。
- `sort-comp` / `state-in-constructor` / `prefer-stateless-function` / `no-did-update-set-state` / `no-will-update-set-state` / `no-access-state-in-setstate` / `no-arrow-function-lifecycle` / `no-redundant-should-component-update` / `no-unused-class-component-methods` / `static-property-placement` / `prefer-es6-class` — クラス専用。関数コンポーネントでは無意味。
- `forbid-prop-types` / `forbid-foreign-prop-types` / `default-props-match-prop-types` / `no-unused-prop-types` / `prefer-exact-props` / `no-typos` — PropTypes 前提。TS では不要 (既に `react/prop-types` は off)。
- `jsx-uses-react` — `jsx-runtime` config が off にする (React 17+ の新 JSX 変換)。
- `jsx-props-no-spreading` / `destructuring-assignment` / `jsx-no-bind` — 利用側リポジトリで既に大量に off 指定されている実績があり (利用側 D, `利用側 C`)、維持コストに見合わない。

> 副次効果: 利用側 D の `react/destructuring-assignment` / `react/state-in-constructor` / `react/jsx-props-no-spreading` の override が全て不要になる。

#### (c) `@typescript-eslint` 8 件 — v8 で改名・統合済み

| 旧ルール | 新設定での扱い |
| --- | --- |
| `ban-types` | v8 で 3 分割 → `no-empty-object-type` / `no-unsafe-function-type` / `no-wrapper-object-types` (全て新規に有効) |
| `no-empty-interface` | → `no-empty-object-type` に統合 (有効) |
| `no-var-requires` | → `no-require-imports` に改名 (有効) |
| `no-loss-of-precision` | → core `no-loss-of-precision` に移管 (有効) |
| `adjacent-overload-signatures` | v8 で stylistic に移動。廃止 |
| `no-empty-function` | 実利が薄く誤検知が多い。廃止 |
| `no-inferrable-types` | 明示的型注釈を許容したいため 廃止 |
| `no-non-null-assertion` | v8 で strict に移動。`!` の使用是非は現場判断とし 廃止 |

つまり実質の機能低下は下 4 件のみ。

#### (d) `import-x` 12 件

```
default, namespace, no-named-as-default-member   … TS が同等検査。react 等の `export =` 形式 .d.ts で誤検知するため明示 off
no-amd, no-dynamic-require, no-import-module-exports,
no-webpack-loader-syntax, no-relative-packages       … CommonJS/webpack 時代の遺物
no-extraneous-dependencies                          … テストコードで誤検知し、利用側が既に override している
prefer-default-export                               … named export 推奨の現代的方針と衝突
no-named-default                                    … 実利が薄い
no-cycle                                            … 検査が重い (下記)
```

> `import-x/no-cycle` は現行 `利用側 C` で 実際に循環参照を 1 件検出している。ただし全ファイル走査で lint 時間が大きく伸びるため、既定では無効とし、必要なリポジトリが個別に有効化する方針とする (§9 の README に記載)。

#### (e) `jsx-a11y` — 廃止なし

`jsx-a11y` の recommended には airbnb にあった `control-has-associated-label` と `lang` が含まれないため、この 2 件を明示的に復活させる。結果 a11y は 32 → 33 件 と現状より増える。ユーザ要件「a11y は必ず残す」を満たす。

### 6.3 新規に有効になるルール 39 件

#### `react-hooks` 17 件 — 最大の獲得

§5.1 の `recommended-latest` 全 17 ルール。現状ゼロからの追加。`rules-of-hooks` / `exhaustive-deps` に加え React Compiler 診断一式が入る。

#### `@typescript-eslint` 12 件

```
no-array-delete, no-base-to-string, no-duplicate-enum-values,
no-duplicate-type-constituents, no-empty-object-type, no-redundant-type-constituents,
no-require-imports, no-unsafe-declaration-merging, no-unsafe-enum-comparison,
no-unsafe-function-type, no-unsafe-unary-minus, no-wrapper-object-types
```

typescript-eslint が v6 → v8 に上がることで recommended(-type-checked) に追加された実バグ検出系。

#### core 6 件

```
no-constant-binary-expression, no-empty-static-block, no-loss-of-precision,
no-unmodified-loop-condition, no-unused-private-class-members, valid-typeof
```

#### `react` 3 件 / `jsx-a11y` 1 件

```
react/display-name, react/jsx-key, react/no-direct-mutation-state
jsx-a11y/autocomplete-valid
```

`react/jsx-key` が新規に入るのは重要 (旧設定では有効でなかった)。

### 6.4 airbnb から明示的に引き継ぐルール (採用)

airbnb 廃止に伴い消えるが、実バグ検出・セキュリティ上の価値が高いものは新設定に明示的に書き戻す。

| 分類 | ルール |
| --- | --- |
| セキュリティ | `no-eval`, `@typescript-eslint/no-implied-eval`, `no-new-func`, `no-script-url`, `no-caller`, `no-proto`, `no-extend-native` |
| 実バグ検出 | `array-callback-return`, `default-case-last`, `eqeqeq`, `guard-for-in`, `no-await-in-loop`(warn), `no-constructor-return`, `no-multi-assign`, `no-promise-executor-return`, `no-return-assign`, `no-self-compare`, `no-template-curly-in-string`, `no-unmodified-loop-condition`, `no-unreachable-loop`, `@typescript-eslint/return-await` |
| モダン構文 | `no-alert`, `no-console`(warn), `no-else-return`, `no-nested-ternary`, `no-param-reassign`, `no-var`, `object-shorthand`, `prefer-const`, `prefer-template`, `radix`, `@typescript-eslint/dot-notation`, `@typescript-eslint/no-useless-constructor` |
| React (関数コンポーネント時代) | `react/button-has-type`, `react/jsx-boolean-value`, `react/jsx-curly-brace-presence`, `react/jsx-fragments`, `react/jsx-no-constructed-context-values`, `react/jsx-no-script-url`, `react/jsx-no-useless-fragment`, `react/jsx-pascal-case`, `react/no-array-index-key`, `react/no-danger`(warn), `react/no-invalid-html-attribute`, `react/no-unstable-nested-components`, `react/self-closing-comp`, `react/style-prop-object`, `react/void-dom-elements-no-children` |
| import | `import-x/extensions`, `import-x/first`, `import-x/newline-after-import`, `import-x/no-absolute-path`, `import-x/no-mutable-exports`, `import-x/no-self-import`, `import-x/no-useless-path-segments`, `import-x/order`(warn) |
| a11y | `jsx-a11y/control-has-associated-label`, `jsx-a11y/lang` |

### 6.5 pirika 固有ルール (全て維持)

| ルール | 判断 |
| --- | --- |
| `@typescript-eslint/no-use-before-define` | 維持 |
| `@typescript-eslint/explicit-member-accessibility` | 維持。利用側 D にクラスが残るため引き続き機能する |
| `lines-between-class-members` | 維持。同上 |
| `no-void` (`allowAsStatement`) | 維持 |
| `import-x/extensions` | 維持。README に記載の「svg 等は拡張子必須」の意図を保つ。参考 P は off にしているが本 config では引き継ぐ |
| `prefer-arrow/prefer-arrow-functions` | `prefer-arrow-functions/prefer-arrow-functions` に置換 (§7.2) |
| `react/jsx-filename-extension` | 維持 |
| `react/react-in-jsx-scope` off | 維持 (`react/configs.flat["jsx-runtime"]` が担当) |
| `react/function-component-definition` | 維持しつつ強化。旧: `["function-expression", "arrow-function"]` 両許容 → 新: `"arrow-function"` のみ。ユーザ方針「arrow-functions は必ず残す」と整合し、参考 P も同じ |
| `react/prop-types` / `react/require-default-props` off | 維持。ただし旧設定では `/*.tsx` override 限定だったのを 全ファイルに適用する (`.ts` に PropTypes を書くことはないため実害なし) |
| `@typescript-eslint/no-shadow` | 新規追加。利用側 D が独自に入れていたものを共通化 (enum 対応) |
| `@typescript-eslint/no-unused-vars` (`^_` 許容) | 新規追加。参考 P を踏襲 |
| `@typescript-eslint/no-empty-object-type` (`allowInterfaces: "always"`) | 新規追加。参考 P を踏襲 |

---

## 7. パッケージ設計の変更

### 7.1 flat config 化に伴う破壊的変更 → v3.0.0

| 項目 | v2.0.0 まで | v3.0.0 |
| --- | --- | --- |
| モジュール形式 | CJS (`module.exports`) | ESM (`"type": "module"`) |
| エントリ | `main` | `exports` マップ |
| 利用側の書き方 | `.eslintrc.js` の `extends` | `eslint.config.js` で `createConfig()` を呼ぶ |
| プラグイン供給 | `peerDependencies` + `bin/install-deps*` | `dependencies` (利用側は追加インストール不要) |
| `bin/install-deps*` | あり | 削除 |

ファクトリ関数形式を採用する理由: flat config では `tsconfigRootDir` を利用側の絶対パスで渡す必要がある (§2.4 の潜在バグの根本解決)。静的な配列を export すると解決できない。参考 P で実証済みの形式に揃える。

### 7.2 依存パッケージの置き換え表

| 旧 | 新 | 理由 |
| --- | --- | --- |
| `eslint >= 6` | `eslint ^9.39.5` (peer) | v10 は §4 のブロッカーにより不可 |
| `eslint-config-airbnb` / `-base` | 削除 | v9 flat config 非対応・長期未更新 |
| `@typescript-eslint/eslint-plugin` + `/parser` | `typescript-eslint ^8.66.0` | v8 の統合パッケージ。parser/plugin を個別指定しなくてよい |
| `eslint-plugin-import` | `eslint-plugin-import-x ^4.17.1` | 本家は flat config / v9 対応が遅い。import-x は v10 まで対応済み |
| `eslint-plugin-prefer-arrow` | `eslint-plugin-prefer-arrow-functions ^3.10.1` | 別パッケージ。旧 `prefer-arrow` は 2021 年以降未更新で flat config 非対応。オプション互換に注意 (`returnStyle` が新設、他は同名) |
| `eslint-plugin-react-compiler` | `eslint-plugin-react-hooks ^7.1.1` | §5 |
| (なし) | `@eslint/js ^9.39.5` | `^9` 固定が必須 (§4.1) |
| (なし) | `eslint-plugin-jsx-a11y ^6.10.2` | react.js のみ |
| (なし) | `eslint-plugin-react ^7.37.5` | react.js のみ |
| (なし) | `eslint-import-resolver-typescript ^4.4.5` | `import-x/no-unresolved` の TS 解決に必須 |
| (なし) | `globals ^17.9.0` | flat config には `env` がないため |
| `eslint-config-prettier >= 8.3.0` | `eslint-config-prettier ^10.1.8` | |
| `prettier >= 2.5.1` | `prettier >= 3` (peer) | |

### 7.3 想定 `package.json`

```jsonc
{
  "name": "eslint-config-pirika",
  "version": "3.0.0",
  "description": "eslint / prettier config for Pirika projects",
  "type": "module",
  "exports": {
    ".": "./index.js",
    "./react": "./react.js",
    "./prettier-config": {
      "require": "./prettier-config.cjs",
      "default": "./prettier-config.js"
    }
  },
  "files": [
    "index.js",
    "react.js",
    "shared.js",
    "prettier-config.js",
    "prettier-config.cjs"
  ],
  "engines": { "node": ">=20.11.0" },
  "peerDependencies": {
    "eslint": "^9.39.5",
    "prettier": ">=3",
    "typescript": ">=4.8.4 <6.1.0"
  },
  "peerDependenciesMeta": {
    "prettier":   { "optional": true },
    "typescript": { "optional": true }
  },
  "dependencies": {
    "@eslint/js": "^9.39.5",
    "eslint-config-prettier": "^10.1.8",
    "eslint-import-resolver-typescript": "^4.4.5",
    "eslint-plugin-import-x": "^4.17.1",
    "eslint-plugin-jsx-a11y": "^6.10.2",
    "eslint-plugin-prefer-arrow-functions": "^3.10.1",
    "eslint-plugin-react": "^7.37.5",
    "eslint-plugin-react-hooks": "^7.1.1",
    "globals": "^17.9.0",
    "typescript-eslint": "^8.66.0"
  }
}
```

- `bin` フィールドは削除。プラグインを `dependencies` にしたため `install-deps` 系スクリプトの役目は消える。
- `eslint-plugin-react-compiler` は 入れない (§5)。入れると react-hooks が壊れる (§5.3)。

---

## 8. 目標ファイルの内容

以下の 3 ファイル構成は実際に組み立てて検証済みである。 ESLint 9.39.5 + §7.2 の依存一式を実際にインストールし、`shared.js` / `index.js` / `react.js` に分割した状態で以下を確認した。

| 検証項目 | 結果 |
| --- | --- |
| `react.js` の `createConfig()` がロードでき有効ルール数が一致するか | 221 件 (§6.1 の想定と一致) |
| `index.js` (非 React) の `createConfig()` | 136 件 (core 74 / ts 49 / import-x 12 / prefer-arrow-functions 1、react・a11y を含まないことを確認) |
| 単一ファイル版と分割版で有効ルール集合が一致するか | 完全一致 |
| 利用側 C へ `eslint 'src//*.{ts,tsx}'` で適用 | error 80 / warning 553 |
| 同リポジトリへ `eslint .` (グロブ無し) で適用 | error 85 / warning 554 / 251 ファイル — 例外終了なし |

つまり以下のコードは机上案ではなく、実際に動作した構成の写しである。

> `eslint .` の検証は必須だった。 初版の構成は `eslint .` で即座に例外終了した:
>
> ```
> Error: Error while loading rule '@typescript-eslint/await-thenable':
> You have used a rule which requires type information, but don't have
> parserOptions set to generate type information for this file.
> Occurred while linting <利用側リポジトリ>/.eslintrc.cjs
> ```
>
> 原因は `tseslint.configs.recommendedTypeChecked` が `files` を持たないため、tsconfig に含まれない `.js` / `.cjs` にも型付きルールが適用されること。§10.1 の移行手順は `eslint --fix .` を指示するので、全利用側リポジトリが確実に踏む。
> 対策は以下 3 点で、いずれも検証済み:
> 1. 型付き config を `tseslint.config({ files, extends: [...] })` で `files` にスコープする
> 2. `ignorePatterns` に設定ファイル系のパターンを追加する (参考 P が持っていたもの)
> 3. `.js/.cjs/.mjs` 用に Node グローバルを供給する `jsFallbackConfig` を足す

### 8.1 `shared.js` (新規・内部共有)

```js
import js from "@eslint/js";
import eslintConfigPrettier from "eslint-config-prettier";
import { createTypeScriptImportResolver } from "eslint-import-resolver-typescript";
import { importX } from "eslint-plugin-import-x";
import preferArrowFunctions from "eslint-plugin-prefer-arrow-functions";
import globals from "globals";
import tseslint from "typescript-eslint";

/ 共通の無視パターン */
export const ignorePatterns = [
  "/build/",
  "/dist/",
  "/coverage/",
  "/node_modules/",
  "/public/",
  "/*.min.js",
  // 型情報を持たない設定ファイル群。型付き lint の対象外
  "/*.config.{js,cjs,mjs}",
  "/config.*.js",
  "/.*rc.{js,cjs,mjs}",
  "/*.setup.{js,cjs,mjs}",
];

/
 * tsconfig に含まれない .js/.cjs/.mjs 向けの補助設定。
 * Node のグローバルを供給し、CommonJS のスクリプトを許容する
 */
export const jsFallbackConfig = {
  name: "pirika/js-fallback",
  files: ["/*.{js,cjs,mjs}"],
  languageOptions: { globals: { ...globals.node } },
  rules: {
    // 設定ファイル・スクリプト類は CommonJS のままで良い
    "@typescript-eslint/no-require-imports": "off",
  },
};

/ 全プロジェクト共通のルール (React 非依存) */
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
  // TS コンパイラが同等の検査をする。`export =` 形式の .d.ts (react 等) で
  // 誤検知するため明示的に無効化する
  "import-x/default": "off",
  "import-x/namespace": "off",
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

/
 * 共通の flat config 断片を組み立てる
 * @param {object}   options
 * @param {string}   options.tsconfigRootDir 利用側の tsconfig 探索起点 (import.meta.dirname を渡す)
 * @param {string}   options.project         import 解決に使う tsconfig のパス
 * @param {object}   options.globalDefs      languageOptions.globals に展開するグローバル定義
 *                                           (モジュール直下の globals import と衝突しないよう別名にしている)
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
        // projectService を使うと利用側の tsconfig を自動で解決できる
        projectService: true,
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
```

### 8.2 `index.js` (非 React 用)

```js
import globals from "globals";

import {
  createSharedConfig,
  eslintConfigPrettier,
  ignorePatterns,
  jsFallbackConfig,
} from "./shared.js";

export { ignorePatterns };

/
 * 非 React プロジェクト用の ESLint 設定を生成する
 * @param {object}   [options]
 * @param {string}    options.tsconfigRootDir 利用側の import.meta.dirname
 * @param {string}   [options.project]        import 解決用 tsconfig (既定: "tsconfig.json")
 * @param {string[]} [options.files]          適用対象 (既定: ["\/*.{ts,mts,cts}"])
 * @param {string[]} [options.ignores]        無視パターン (既定: ignorePatterns)
 * @returns {import('eslint').Linter.Config[]}
 */
export const createConfig = ({
  tsconfigRootDir,
  project = "tsconfig.json",
  files = ["/*.{ts,mts,cts}"],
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
```

### 8.3 `react.js` (React 用)

```js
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

/ React 固有ルール */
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

/
 * React プロジェクト用の ESLint 設定を生成する
 * @param {object}   [options]
 * @param {string}    options.tsconfigRootDir 利用側の import.meta.dirname
 * @param {string}   [options.project]        import 解決用 tsconfig (既定: "tsconfig.json")
 * @param {string[]} [options.files]          適用対象 (既定: ["\/*.{ts,tsx}"])
 * @param {string[]} [options.ignores]        無視パターン (既定: ignorePatterns)
 * @returns {import('eslint').Linter.Config[]}
 */
export const createConfig = ({
  tsconfigRootDir,
  project = "tsconfig.json",
  files = ["/*.{ts,tsx}"],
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
```

> 順序が重要: `eslintConfigPrettier` は必ず最後。`react.configs.flat["jsx-runtime"]` は `react.configs.flat.recommended` の後。`jsFallbackConfig` は `.js` に対する上書きなので react/a11y の後に置く。

### 8.4 `prettier-config.js` / `prettier-config.cjs`

内容は現行から変更なし。ESM/CJS の両方を提供する。

```js
// prettier-config.js
export default {
  trailingComma: "all",
  printWidth: 120,
};
```

```js
// prettier-config.cjs
module.exports = {
  trailingComma: "all",
  printWidth: 120,
};
```

### 8.5 削除するファイル

- `bin/install-deps`
- `bin/install-deps-react`

---

## 9. README の更新方針

以下を差し替える。

1. インストール手順から `npx eslint-config-pirika-install-deps*` を削除し、`npm i -D eslint-config-pirika eslint@^9 prettier` のみにする。
2. `.eslintrc.js` の例を `eslint.config.js` に差し替える:

```js
// eslint.config.js (React プロジェクト)
import { createConfig } from "eslint-config-pirika/react";

export default createConfig({
  tsconfigRootDir: import.meta.dirname,
});
```

```js
// eslint.config.js (非 React プロジェクト)
import { createConfig } from "eslint-config-pirika";

export default createConfig({
  tsconfigRootDir: import.meta.dirname,
});
```

3. `.prettierrc.js` の例を ESM に:

```js
import prettierConfig from "eslint-config-pirika/prettier-config";

export default { ...prettierConfig };
```

4. 「設定内容」章を §6 の採用/廃止方針に沿って書き直す。特に以下を明記:
   - ベースが airbnb ではなくなったこと
   - React は hooks + 関数コンポーネントが対象で、クラスコンポーネント向けルールは含まないこと
   - React Compiler 診断は `eslint-plugin-react-hooks@7` 経由で提供されること
5. 「任意で有効化するルール」節を追加し、`import-x/no-cycle` の有効化例を記載する。
6. トラブルシューティング節を追加し、以下 2 点を記載する:
   - `package.json` に `"type": "module"` が無いリポジトリでは `eslint.config.js` ではなく `eslint.config.mjs` を使うこと (`import.meta.dirname` を使うため ESM である必要がある)
   - `ERR_PACKAGE_PATH_NOT_EXPORTED: ./v4` が出たら `eslint-plugin-react-compiler` が残っているサイン。`npm uninstall eslint-plugin-react-compiler` で解消する (§5.3)

---

## 10. 利用側リポジトリの移行手順

### 10.1 共通手順

```sh
# 1. 依存の入れ替え
npm uninstall \
  eslint-config-airbnb eslint-config-airbnb-base eslint-config-react-app \
  eslint-plugin-prefer-arrow eslint-plugin-jsx-a11y eslint-plugin-react \
  eslint-plugin-react-hooks eslint-plugin-import eslint-config-prettier \
  eslint-plugin-react-compiler \
  @typescript-eslint/eslint-plugin @typescript-eslint/parser

npm i -D eslint@^9.39.5 eslint-config-pirika@^3.0.0 prettier@^3
```

> `eslint-plugin-react-compiler` の削除は必須。残っていると react-hooks が壊れる (§5.3)。

```sh
# 2. 旧設定ファイルを削除し flat config を作成
rm .eslintrc.js .eslintrc.cjs .eslintignore   # 存在するもののみ
```

設定ファイル名に注意。 新設定は `import.meta.dirname` を使うため ESM として読まれる必要がある。利用側 `package.json` の `type` によってファイル名が変わる:

| リポジトリ | `package.json` の `type` | 作成するファイル |
| --- | --- | --- |
| 利用側 B | `module` | `eslint.config.js` |
| 利用側 C | `module` | `eslint.config.js` |
| 利用側 A | なし (CJS) | `eslint.config.mjs` |
| 利用側 D | なし (CJS) | `eslint.config.mjs` |
| 利用側 E | なし (CJS) | `eslint.config.mjs` |

`.eslintignore` の中身は `createConfig({ ignores: [...] })` に移す。

```sh
# 3. 自動修正を一括適用 (import-x/order と不要な eslint-disable が消える)
#    実測では 1 回で収束する (2 回目は差分ゼロ)
npx eslint --fix .
```

```sh
# 4. ★必須★ 型チェックを走らせて --fix が壊していないか確認する
npx tsc --noEmit
```

> `--fix` はビルドを壊しうる。 利用側 C の複製で実測したところ、`--fix` 前は `tsc --noEmit` が 0 エラーだったのに、`--fix` 後に TS2322 が 1 件発生した。
>
> 原因は `@typescript-eslint/no-unnecessary-type-assertion` の誤検知:
>
> ```ts
> let value: string | undefined;
> // ... 条件分岐で value に代入 ...
> if (!value) { throw new Error("..."); }   // ここで string に絞り込まれる
> run(() =>
>   // ↓ ESLint は「絞り込み済みだから不要」と判断して as string を削除した
>   send({ value: value as string }),
> );
> ```
>
> `value` は `let` かつアロー関数のクロージャに捕捉されているため、TypeScript はコールバック内部で絞り込みを破棄して `string | undefined` に戻す。ESLint 側の型解決はこの再拡大を考慮しないため、除去してはいけないアサーションを消してしまう。
>
> 対策: 移行 PR では `--fix` の差分を必ず `tsc --noEmit` で検証し、型エラーが出た箇所は手で戻す。`--fix` の結果を無検証でコミットしない。

```sh
# 5. 残りを確認
npx eslint .
```

### 10.2 手作業が必要な項目

| 事象 | 対応 |
| --- | --- |
| `Definition for rule 'import/xxx' was not found` | ソース中の `// eslint-disable-next-line import/xxx` を `import-x/xxx` に置換。廃止済みルール (`import/prefer-default-export` 等) を指すものは行ごと削除 |
| `.eslintrc` の `overrides` | flat config の `files` 付きオブジェクトに書き換え。§6.2(b) で廃止したルールの override はまるごと削除できる |
| `@typescript-eslint/no-empty-object-type` | `{}` 型を `object` / `Record<string, never>` / 具体型に置換。件数が多い場合はリポジトリ側で一時的に `"off"` にして段階対応 |

### 10.3 リポジトリ別の注意点

#### 利用側 C (実測済み)

新設定を実際に適用した結果 (`eslint 'src//*.{ts,tsx}'`):

| 件数 | 内訳 | 自動修正 |
| ---: | --- | :---: |
| 492 | `import-x/order` (warn) | ✓ 491 |
| 56 | `@typescript-eslint/no-empty-object-type` (error) | ✗ |
| 49 | 不要になった `eslint-disable` (warn) | ✓ 49 |
| 11 | `import-x/no-named-as-default` (warn) | ✗ |
| 7 | `@typescript-eslint/no-unused-vars` (error) | ✗ |
| 5 | `react/display-name` (error) | ✗ |
| 5 | `import/prefer-default-export` 未定義参照 (error) | ✗ (disable コメント削除) |
| 3 | `no-param-reassign` (error) | ✗ |
| 3 | `@typescript-eslint/no-unnecessary-type-assertion` (error) | ✓ 3 |
| 1 | `react/jsx-key` (error) | ✗ |
| 1 | `react-hooks/exhaustive-deps` (warn) | ✗ |

合計 error 80 / warning 553。

移行手順どおり `eslint .` (グロブ無し、251 ファイル) で実行した場合は error 85 / warning 554 (計 639)。差分は `src` 外の CommonJS スクリプト  で検出される core `no-unused-vars` 3 件と `no-useless-escape` 2 件で、`jsFallbackConfig` により型付きルールの例外は発生しない。

#### `--fix` の実測 (リポジトリの複製に対して実行)

| | error | warning | 計 |
| --- | ---: | ---: | ---: |
| `--fix` 前 | 85 | 554 | 639 |
| `--fix` 1 回後 | 84 | 13 | 97 |
| `--fix` 2 回後 | 84 | 13 | 97 (1 回で収束) |

542 件が 1 回の `--fix` で自動解消する。2 回目は差分ゼロなので、移行手順は `--fix` 1 回で足りる。

残る 97 件の内訳:

```
56  @typescript-eslint/no-empty-object-type      ← 最大の作業。`{}` 型の置換
11  import-x/no-named-as-default        (warn)
 9  @typescript-eslint/no-unused-vars
 5  react/display-name
 5  import/prefer-default-export        ← disable コメントの削除
 3  no-unused-vars (core, .cjs)
 3  no-param-reassign
 2  no-useless-escape (.cjs)
 1  import-x/order                      (warn) ← 自動修正できなかった 1 件
 1  react/jsx-key
 1  react-hooks/exhaustive-deps         (warn)
```

`@typescript-eslint/no-unused-vars` が 7 → 9 に増えている点に注意。import の並べ替えと型アサーション除去によって新たに未使用が露出するため、`--fix` は単純な減算にならない。

特筆すべきは React Compiler 系ルール (`purity` / `immutability` / `set-state-in-effect` / `static-components` 等) の違反が 0 件だったこと。既存コードは React Compiler と互換であり、導入の摩擦は小さい。`exhaustive-deps` も 1 件のみ。

主要な作業は `@typescript-eslint/no-empty-object-type` の 56 件 (redux container の `React.FC<{}>` 相当パターン)。まずリポジトリ側で `"off"` にして移行を通し、別 issue で解消するのが現実的。

#### 利用側 D

クラスコンポーネントが残るため最も差分が大きいと予想される (node_modules 未取得のため未実測)。既存 override のうち:

- 不要になる (ルール自体を廃止したため): `react/destructuring-assignment`, `react/state-in-constructor`, `react/jsx-props-no-spreading`, `import/no-extraneous-dependencies`, `no-shadow` / `@typescript-eslint/no-shadow` (共通設定に取り込み済み)
- 維持が必要: `jsx-a11y/label-has-associated-control`, `jsx-a11y/click-events-have-key-events`, `jsx-a11y/no-static-element-interactions` (いずれも recommended に含まれるため引き続き発火する)、redux-saga のコードに対する `@typescript-eslint/unbound-method`
- 新たに大量発生する見込み: `prefer-arrow-functions/prefer-arrow-functions` はクラスメソッドには効かないが、`react/function-component-definition` を `arrow-function` のみに絞ったため関数式で書かれたコンポーネントが違反になる

#### 利用側 A, 利用側 B, 利用側 E

いずれも `.eslintrc` に独自 override がなく、利用側 C と同傾向と予想される。node_modules 未取得のため未実測。移行前に §11 の手順で必ず実測すること。

#### 別系統 F

既に独自の v9 flat config で運用中。本 config への寄せ直しは別タスクとする。react-hooks は既に `^7.1.1` を使用しており、思想は一致している。

---

## 11. 検証レシピ

### 11.1 移行前後のルール集合を比較する

```sh
# 旧設定 (eslint 8 系のリポジトリで)
npx eslint --print-config src/App.tsx > /tmp/old.json

# 新設定
npx eslint --print-config src/App.tsx > /tmp/new.json

node -e '
const fs=require("fs");
const on=p=>Object.entries(JSON.parse(fs.readFileSync(p,"utf8")).rules)
  .filter(([,v])=>{const s=Array.isArray(v)?v[0]:v;return s!=="off"&&s!==0;})
  .map(([k])=>k);
const norm=x=>x.startsWith("import/")?"import-x/"+x.slice(7):x;
const o=new Set(on("/tmp/old.json").map(norm)), n=new Set(on("/tmp/new.json"));
console.log("old",o.size,"new",n.size);
console.log("removed:", [...o].filter(x=>!n.has(x)).sort().join(", "));
console.log("added:",   [...n].filter(x=>!o.has(x)).sort().join(", "));
'
```

### 11.2 違反件数のヒストグラムを取る

```sh
npx eslint 'src//*.{ts,tsx}' -f json > /tmp/res.json
node -e '
const m={};let e=0,w=0;
for(const f of require("/tmp/res.json"))for(const x of f.messages){
  const k=x.ruleId||"(stale eslint-disable)";
  m[k]=m[k]||{e:0,w:0,fix:0};
  x.severity===2?(m[k].e++,e++):(m[k].w++,w++);
  if(x.fix)m[k].fix++;
}
console.log("errors:",e,"warnings:",w);
console.log(Object.entries(m).sort((a,b)=>(b[1].e+b[1].w)-(a[1].e+a[1].w))
  .map(([k,v])=>`${v.e+v.w}\t(E${v.e}/W${v.w}, fixable ${v.fix})\t${k}`).join("\n"));
'
```

`--fix` 実行前後で 2 回取ると、手作業が必要な残件が正確に分かる。

### 11.3 本リポジトリ自体の検証

本パッケージには現状テストがない。最低限、リリース前に以下を確認する。

```sh
# 1. 両エントリがロードできること (createConfig(...).length は config 断片数であって
#    有効ルール数ではない。本調査では 15 だった。ルール数は下記の --print-config で数える)
node -e 'import("./react.js").then(m=>console.log(m.createConfig({tsconfigRootDir:process.cwd()}).length))'
node -e 'import("./index.js").then(m=>console.log(m.createConfig({tsconfigRootDir:process.cwd()}).length))'

# 2. 最小の TS/TSX プロジェクトに対して eslint --print-config で有効ルール数を数え、
#    eslint . (グロブ無し) が例外終了しないこと
#    (本調査では probe プロジェクトで検証済み。実装セッションでは scripts/verify.mjs として自動化した)
```

期待値 (本調査の実測値。`eslint --print-config` の出力から `rules` のうち off でないものを数えた数):

| エントリ | 有効ルール数 | 内訳 |
| --- | ---: | --- |
| `eslint-config-pirika/react` | 221 | core 74 / `@typescript-eslint` 49 / `react` 35 / `jsx-a11y` 33 / `react-hooks` 17 / `import-x` 12 / `prefer-arrow-functions` 1 |
| `eslint-config-pirika` | 136 | core 74 / `@typescript-eslint` 49 / `import-x` 12 / `prefer-arrow-functions` 1 |

この数値から乖離した場合は、いずれかの config 断片の展開漏れ (参考 P で起きたのと同種の事故、§3.1) を疑う。

> 実装セッションでの追記: 上記の期待値は実装後の `scripts/verify.mjs` および実際の利用側リポジトリ (open-data-page) への適用で確認済み。ただし §12 リスク2c で「未検証」としていた `projectService` の tsconfig 未対応ファイルへの適用は、open-data-page の `vite.config.ts` で実際に fatal error として再現した。原因は `project` オプションが import 解決 (`createTypeScriptImportResolver`) にしか渡されておらず `parserOptions` には渡っていなかったこと (`projectService: true` は常に `tsconfig.json` を自動探索し、`project` の値を見ない)。対応として `parserOptions` を `projectService: true` から classic `project` モードに変更し、`ignorePatterns` の設定ファイル用パターンに `.ts`/`.mts`/`.cts` を追加した。
>
> さらに open-data-page への draft PR 適用時、`import-x/no-named-as-default` が `redux-logger` / `typescript-fsa` / `react-google-charts` 等 (`export as namespace` 形式の UMD 型定義を持つ CJS ライブラリ) のデフォルトインポート全てで誤検知することが判明した。§6.2(d) で無効化済みの `import-x/no-named-as-default-member` と同根の問題のため、同様に無効化した。この結果、有効ルール数は `eslint-config-pirika/react` が 220 件、`eslint-config-pirika` が 135 件に変わっている (`import-x` が 12→11 件)。`scripts/verify.mjs` の `MIN_RULES` (200 / 130) はこの変更後も余裕を持って通る。

---

## 12. リスクと未確認事項

| # | 内容 | 影響度 | 対応 |
| --- | --- | :---: | --- |
| 1 | 型付きルールが `files` 未指定だと `eslint .` が例外終了する (§8 の囲み) | 高 | `tseslint.config({ files, extends })` でスコープ + `jsFallbackConfig`。対策済み・検証済み |
| 1b | `eslint-plugin-react-compiler` を消し忘れると react-hooks が壊れる (§5.3) | 中 | §10.1 の uninstall 対象に明記済み。踏んだ場合は `npm ls zod-validation-error` で診断 |
| 2 | `eslint-plugin-react` / `jsx-a11y` の v10 対応時期が未定 | 中 | v9 で固定。上流 issue #3977 / #1075 を定期ウォッチ |
| 2b | `--fix` が型アサーションを誤って除去しビルドを壊す (§10.1 の囲み) | 高 | 移行手順に `tsc --noEmit` を必須ステップとして組み込み済み |
| 2c | `projectService: true` は tsconfig の `include` 外の `.ts/.tsx` で `... was not found by the project service` を出す | 中 | 未検証 (node_modules がある 1 リポジトリでは発生せず)。全利用側に `tsconfig.eslint.json` が存在するのは「アプリの tsconfig が lint 対象を網羅していない」証拠なので、発生したら `createConfig({ project: "tsconfig.eslint.json" })` を渡すか `projectService: { allowDefaultProject: [...] }` を指定する。ファクトリは既に `project` を受け取れる |
| 3 | 5 つの利用側リポジトリのうち 4 つは node_modules 未取得で未実測 | 中 | §11.2 の手順で移行前に必ず実測。特に 利用側 D |
| 4 | `react-hooks` recommended-latest は React Compiler 診断を error で入れる | 中 | 利用側 C では 0 件だったが、他リポジトリで多発したら該当リポジトリ側で `warn` に落とす |
| 5 | `import-x/order` により初回に大きな差分が出る (利用側 C で 492 件) | 低 | `--fix` 一発。移行 PR とは別コミットに分けてレビュー負荷を下げる |
| 6 | `prettier-config` が ESM 化。CJS からの `require()` は `.cjs` 側で担保 | 低 | dual export で対応済み |
| 7 | `react/function-component-definition` を `arrow-function` のみに厳格化 | 低 | `--fix` 不可。関数式で書かれたコンポーネントを手で直す |
| 8 | typescript-eslint の TS peer 上限は `>=4.8.4 <6.1.0`。参考 Q は既に TS 6 系 | 低 | 利用側プロジェクト群 側は TS 4〜5 系のため当面問題なし。~~本パッケージの peerDependencies を `typescript: ">=5.0.0"` としていたが根拠のない過剰な制約だった~~ → 実装セッションで open-data-page (TS 4.9.5) への適用時に `npm install` が peer conflict で失敗することが判明し、typescript-eslint 本来のサポート範囲 `>=4.8.4 <6.1.0` に合わせて修正済み |

---

## 13. 実装タスク一覧 (次セッション用)

本リポジトリ側:

0. **前提**: `main` にのみ入っている v2.0.0 を `develop` へ backmerge する。現状 `develop` の `package.json` は `1.0.2` のままで、ここから 3.0.0 に上げると履歴が飛ぶ

1. `shared.js` を新規作成 (§8.1)
2. `index.js` を全面書き換え (§8.2)
3. `react.js` を全面書き換え (§8.3)
4. `prettier-config.js` を ESM 化 + `prettier-config.cjs` を追加 (§8.4)
5. `bin/install-deps`, `bin/install-deps-react` を削除
6. `package.json` を §7.3 の内容に更新 (version 3.0.0, type: module, exports, files, deps)
7. `README.md` を §9 の方針で更新
8. `.github/workflows/release.yaml` の更新 (下記の問題を確認済み)
   - `node-version: '16.x'` → Node 16 は EOL。ESM + `exports` マップ + `engines: >=20.11.0` の構成に合わせ 20.x 以上に上げる
   - `actions/checkout@v2` / `actions/setup-node@v2` は非推奨 → v4 へ
   - `npm ci` がコメントアウトされたままなので、publish 前の検証が何も走っていない。§11.3 の確認をこのワークフローに組み込む
9. §11.3 の検証を実施
10. 動作確認用の最小 fixture (`__fixtures__/`) を置き、CI で lint が通ることを確認する仕組みを検討

利用側 (本パッケージのリリース後、リポジトリごとに別 issue / 別 PR):

11. 利用側 C — 実測済み。最初の移行対象として推奨
12. 利用側 B
13. 利用側 A
14. 利用側 E
15. 利用側 D — 最も差分が大きい見込み。最後に実施
