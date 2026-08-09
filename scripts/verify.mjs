// リリース前の smoke test。
// report.md §12 のリスク1「型付きルールが files 未指定だと eslint . が例外終了する」を
// 検出するため、実際に ESLint を fixture プロジェクトへ適用して確認する。
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// ESLint の exit code: 0 = 問題なし, 1 = lint 違反あり (fixture 自体の違反は許容),
// 2 = 設定エラー等による fatal error (これだけが検証失敗)
const FATAL_EXIT_CODE = 2;

const ESLINT_BIN = join(process.cwd(), "node_modules", ".bin", "eslint");

const MIN_RULES = { base: 130, react: 200 };

const withFixture = (fn) => {
  const dir = mkdtempSync(join(tmpdir(), "pirika-verify-"));
  try {
    writeFileSync(join(dir, "package.json"), JSON.stringify({ type: "module" }));
    writeFileSync(
      join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          target: "ES2021",
          module: "ESNext",
          moduleResolution: "bundler",
          jsx: "react-jsx",
          strict: true,
          skipLibCheck: true,
        },
        include: ["src"],
      }),
    );
    mkdirSync(join(dir, "src"));
    writeFileSync(join(dir, "src", "index.ts"), "export const x = 1;\n");
    writeFileSync(join(dir, "src", "component.tsx"), "export const C = () => <div />;\n");
    return fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const countActiveRules = (config) =>
  Object.values(config.rules).filter((v) => {
    const severity = Array.isArray(v) ? v[0] : v;
    return severity !== "off" && severity !== 0;
  }).length;

const verify = (name, entry, probeFile) =>
  withFixture((dir) => {
    writeFileSync(
      join(dir, "eslint.config.mjs"),
      `import { createConfig } from ${JSON.stringify(entry)};\nexport default createConfig({ tsconfigRootDir: import.meta.dirname });\n`,
    );

    // eslint . (グロブ無し) が例外終了 (exit 2) しないことを確認する。
    // fixture 自体の lint 違反 (exit 1) は無視してよい
    const lintAll = spawnSync(ESLINT_BIN, ["."], { cwd: dir, encoding: "utf8" });
    if (lintAll.status === FATAL_EXIT_CODE) {
      throw new Error(`${name}: \`eslint .\` exited with a fatal error:\n${lintAll.stderr || lintAll.stdout}`);
    }

    const printConfig = spawnSync(ESLINT_BIN, ["--print-config", probeFile], {
      cwd: dir,
      encoding: "utf8",
    });
    if (printConfig.status !== 0) {
      throw new Error(`${name}: \`eslint --print-config\` failed:\n${printConfig.stderr}`);
    }

    const activeRuleCount = countActiveRules(JSON.parse(printConfig.stdout));
    if (activeRuleCount < MIN_RULES[name]) {
      throw new Error(
        `${name}: active rule count ${activeRuleCount} is below the expected minimum ${MIN_RULES[name]} (a config fragment may not be spread correctly)`,
      );
    }
    console.log(`[verify] ${name}: OK (${activeRuleCount} active rules, \`eslint .\` did not throw)`);
  });

verify("base", join(process.cwd(), "index.js"), "src/index.ts");
verify("react", join(process.cwd(), "react.js"), "src/component.tsx");
