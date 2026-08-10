// リリース前の smoke test。
// report.md §12 のリスク1「型付きルールが files 未指定だと eslint . が例外終了する」と
// リスク2c「tsconfig の include 外のファイルで projectService が fatal error になる」を
// 検出するため、実際に ESLint を fixture プロジェクトへ適用して確認する。
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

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
    // tsconfig の include ("src") に含まれないルート直下の設定ファイル。
    // vite.config.ts 等の実例に相当する
    writeFileSync(join(dir, "vite.config.ts"), "export default { plugins: [] };\n");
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

    // eslint . (グロブ無し) が例外終了しないことを確認する。
    // fixture 自体の lint 違反は無視してよいが、パースエラー等の fatal メッセージ
    // (exit code はプロセスクラッシュ時の 2 だけでなく、ファイル単位の fatal でも
    // 通常の lint 違反と同じ 1 になる) は見逃さないよう JSON 出力を検査する
    const lintAll = spawnSync(ESLINT_BIN, [".", "-f", "json"], { cwd: dir, encoding: "utf8" });
    if (lintAll.error || (lintAll.status !== 0 && lintAll.status !== 1)) {
      throw new Error(`${name}: \`eslint .\` crashed:\n${lintAll.stderr || lintAll.stdout}`);
    }
    const results = JSON.parse(lintAll.stdout);
    const fatalMessages = results.flatMap((r) => r.messages.filter((m) => m.fatal));
    if (fatalMessages.length > 0) {
      throw new Error(
        `${name}: \`eslint .\` reported fatal errors:\n${fatalMessages.map((m) => m.message).join("\n")}`,
      );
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
