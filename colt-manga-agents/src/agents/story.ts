/**
 * ストーリー生成チーム（先行起動チーム）
 *  STORY01 企画立案       … INPUT00の顧客情報 → 企画・キャラ・プロット
 *  STORY02 ネーム・コマ割り … 企画 → 全ページのコマ割り・セリフ
 *  STORY03 品質チェック    … 整合性・顧客要件・ブランド一貫性。不合格なら STORY02 に自動差し戻し
 */
import { config } from "../config";
import { generateJson } from "../llm";
import type { Project } from "../project";
import { NameSchema, StoryPlanSchema, StoryQcSchema, type Name, type StoryPlan, type StoryQc } from "../schemas";
import { nameToMarkdown, planToMarkdown } from "../render";

const STORY01 = `あなたは STORY01「企画立案エージェント」です。
顧客情報から、広告・PR漫画の企画（タイトル・ログライン・キャラクター・世界観・プロット）を設計します。
- 顧客の「伝えたいこと」「解決したい課題」を物語の核にする。requirementMapping で全要件への対応を示す。
- ページ数は顧客情報の指定に厳密に従う。
- キャラクターの外見は、後工程で画像生成AIに渡せるほど具体的に書く。`;

const STORY02 = `あなたは STORY02「ネーム・コマ割りエージェント」です。
企画を、全ページのネーム（コマ割り・カメラ・作画指示・セリフ）に変換します。
- 指定ページ数ちょうどで、全ページを省略せずに出力する。
- セリフはキャラクターの口調設定に従い、スタイルガイドの文字数ルールを守る。
- description は作画担当がそのまま描ける具体さで書く。`;

const STORY03 = `あなたは STORY03「ストーリー品質チェックエージェント」です。
ネームを厳しくレビューします。チェック観点:
1. 顧客要件との合致（伝えたいメッセージが読者に届くか、要件の漏れ）
2. 整合性（キャラの口調・外見・時系列・ページ数）
3. ブランド一貫性（コルトのスタイルガイド遵守、禁止事項）
4. 読みやすさ（1ページのコマ数、セリフ量、見せ場）
critical/major が1件でもあれば passed=false。fix には STORY02 がそのまま直せる具体的な指示を書く。`;

const briefJson = (p: Project) => JSON.stringify(p.state.brief, null, 2);

function requireBrief(p: Project) {
  if (!p.state.brief) throw new Error("顧客情報がありません。先に INPUT00 を実行してください。");
}

export async function runStory01(project: Project, feedback?: string): Promise<StoryPlan> {
  requireBrief(project);
  project.log("STORY01", feedback ? `企画を修正（指示: ${feedback}）` : "企画立案を開始");
  const prev = feedback && project.state.storyPlan ? `\n\n## 前回の企画\n${JSON.stringify(project.state.storyPlan, null, 2)}\n\n## 修正指示\n${feedback}` : "";
  const plan = await generateJson(
    { agent: "STORY01", role: STORY01, user: `## 顧客情報（INPUT00）\n${briefJson(project)}${prev}` },
    StoryPlanSchema,
  );
  project.state.storyPlan = plan;
  project.write("01_story/plan.json", plan);
  project.write("01_story/plan.md", planToMarkdown(plan));
  project.log("STORY01", `企画「${plan.title}」完成 → 01_story/plan.md（WF1へ進捗共有可能）`);
  return plan;
}

async function story02(project: Project, instructions?: string): Promise<Name> {
  const s = project.state;
  const prev = instructions && s.name ? `\n\n## 前回のネーム\n${JSON.stringify(s.name)}\n\n## 修正指示（必ず全て反映）\n${instructions}` : "";
  return generateJson(
    {
      agent: "STORY02",
      role: STORY02,
      user: `## 顧客情報\n${briefJson(project)}\n\n## 企画（STORY01）\n${JSON.stringify(s.storyPlan, null, 2)}${prev}`,
    },
    NameSchema,
  );
}

async function story03(project: Project): Promise<StoryQc> {
  const s = project.state;
  return generateJson(
    {
      agent: "STORY03",
      role: STORY03,
      user: `## 顧客情報\n${briefJson(project)}\n\n## 企画\n${JSON.stringify(s.storyPlan, null, 2)}\n\n## ネーム\n${JSON.stringify(s.name, null, 2)}`,
      effort: "high",
      maxTokens: 16000,
    },
    StoryQcSchema,
  );
}

/** STORY02 → STORY03 → （不合格なら）STORY02 修正 … を合格か上限まで繰り返す */
export async function runStoryName(project: Project, feedback?: string): Promise<StoryQc> {
  requireBrief(project);
  if (!project.state.storyPlan) await runStory01(project);

  let instructions = feedback;
  let qc: StoryQc | undefined;
  for (let i = 0; i <= config.maxStoryRevisions; i++) {
    project.log("STORY02", instructions ? `ネームを修正（${i === 0 ? "外部指示" : `自動修正 ${i}回目`}）` : "ネーム・コマ割りを作成");
    project.state.name = await story02(project, instructions);
    project.write("01_story/name.json", project.state.name);
    project.write("01_story/name.md", nameToMarkdown(project.state.storyPlan!, project.state.name));

    project.log("STORY03", "品質チェック");
    qc = await story03(project);
    project.state.storyQc = qc;
    project.write("01_story/qc.json", qc);
    project.log("STORY03", `${qc.score}点 / ${qc.passed ? "合格" : `要修正 ${qc.issues.length}件`}`);
    if (qc.passed) break;
    instructions = qc.issues
      .filter((x) => x.severity !== "minor")
      .map((x) => `- [${x.severity}] ${x.target}: ${x.description} → ${x.fix}`)
      .join("\n");
  }
  project.save();
  return qc!;
}
