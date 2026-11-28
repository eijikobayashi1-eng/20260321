#!/usr/bin/env node
/**
 * コルト 漫画制作AIエージェント CLI
 *
 *   npm run manga -- new <営業メモ.md> [--id 案件ID]   案件を作成し MANGA00 に全工程を任せる
 *   npm run manga -- run <案件ID> ["指示"]              既存案件の続きを MANGA00 に任せる
 *   npm run manga -- pipeline <営業メモ.md>              固定フローで実行（MANGA00の判断なし）
 *   npm run manga -- step <エージェント> <案件ID>        エージェントを1つだけ実行
 *   npm run manga -- status <案件ID>                    進捗を表示
 *   npm run manga -- list                               案件一覧
 *   npm run demo                                        APIを使わないデモ（サンプル案件で全工程）
 *
 * オプション: --yes  人間の確認をすべて「承認」で自動回答（デモ用）
 */
import fs from "fs";
import path from "path";
import { config } from "./config";
import { human } from "./human";
import { Project } from "./project";
import { runManga00 } from "./orchestrator/manga00";
import { runPipeline } from "./orchestrator/pipeline";
import { runInput00 } from "./agents/input00";
import { runStory01, runStoryName } from "./agents/story";
import { recordWf1Decision, recordWf2Decision, runProp01, runProp02 } from "./agents/approval";
import { runVisualFull, runVisualSample } from "./agents/visual";
import { runCsp } from "./agents/csp";

const STEPS: Record<string, (p: Project) => Promise<unknown>> = {
  INPUT00: (p) => runInput00(p, readRaw(p)),
  STORY01: (p) => runStory01(p),
  STORY02: (p) => runStoryName(p), // STORY02→03 をセットで実行
  PROP01: (p) => runProp01(p),
  WF1RESULT: (p) => recordWf1Decision(p),
  PROP02: (p) => runProp02(p),
  WF2RESULT: (p) => recordWf2Decision(p),
  VISUALSAMPLE: (p) => runVisualSample(p),
  VISUAL: (p) => runVisualFull(p),
  CSP: (p) => runCsp(p),
};

function readRaw(p: Project): string {
  const f = path.join(p.dir, "00_input/raw_input.md");
  if (!fs.existsSync(f)) throw new Error(`営業メモがありません: ${f}`);
  return fs.readFileSync(f, "utf8");
}

function usage(): never {
  console.log(fs.readFileSync(__filename, "utf8").split("*/")[0].replace(/^#!.*\n\/\*\*?/, "").replace(/^ \* ?/gm, ""));
  process.exit(1);
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--yes")) human.autoApprove = true;
  const idIdx = args.indexOf("--id");
  const id = idIdx >= 0 ? args[idIdx + 1] : undefined;
  const pos = args.filter((a, i) => !a.startsWith("--") && (idIdx < 0 || i !== idIdx + 1));
  const [cmd, a1, a2] = pos;

  if (!config.mock && !["status", "list", undefined].includes(cmd) && !process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    console.warn("⚠️  ANTHROPIC_API_KEY が設定されていません（ant auth login 済みなら無視してOK）。APIを使わずに試すには: npm run demo");
  }
  console.log(`🤖 モデル: ${config.mock ? "（モック）" : `${config.model} / MANGA00: ${config.orchestratorModel}`}\n`);

  switch (cmd) {
    case "new":
    case "pipeline": {
      if (!a1) usage();
      const raw = fs.readFileSync(a1, "utf8");
      const p = Project.create(id);
      p.write("00_input/raw_input.md", raw);
      console.log(`📁 案件 ${p.state.id} を作成: ${p.dir}\n`);
      if (cmd === "new") await runManga00(p, raw);
      else await runPipeline(p, raw, { sample: true });
      console.log(`\n${p.summary()}\n\n📁 成果物: ${p.dir}`);
      break;
    }
    case "run": {
      if (!a1) usage();
      const p = Project.load(a1);
      await runManga00(p, readRaw(p), a2);
      console.log(`\n${p.summary()}`);
      break;
    }
    case "step": {
      const fn = a1 && STEPS[a1.toUpperCase()];
      if (!fn || !a2) {
        console.log(`エージェント: ${Object.keys(STEPS).join(", ")}`);
        process.exit(1);
      }
      const p = Project.load(a2);
      await fn(p);
      p.save();
      console.log(`\n${p.summary()}`);
      break;
    }
    case "status":
      if (!a1) usage();
      console.log(Project.load(a1).summary());
      break;
    case "list":
      console.log(Project.list().join("\n") || "（案件なし）");
      break;
    case "demo": {
      human.autoApprove = true;
      const raw = fs.readFileSync(path.resolve(__dirname, "..", "examples", "sample_input.md"), "utf8");
      const p = Project.create(id ?? `demo-${Date.now()}`);
      p.write("00_input/raw_input.md", raw);
      await runPipeline(p, raw, { sample: true });
      console.log(`\n${p.summary()}\n\n📁 成果物: ${p.dir}\n👀 ネームプレビュー: ${path.join(p.dir, "04_csp/index.html")}`);
      break;
    }
    default:
      usage();
  }
}

main().catch((e) => {
  console.error(`\n❌ ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
