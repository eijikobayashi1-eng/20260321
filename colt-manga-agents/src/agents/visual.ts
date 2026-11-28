/**
 * ビジュアル生成チーム
 *  VISUAL01 キャラクター画像生成 … Anifusion（キャラLoRA）用プロンプト ※仮
 *  VISUAL02 背景・世界観生成     … Anifusion（背景LoRA）＋Midjourney 用プロンプト ※仮
 *  VISUAL03 描画仕上げ・AI補正   … CSP AI機能での仕上げ指示 ※仮
 *
 * Anifusion / Midjourney / CSP は現時点で外部から呼べる公開APIが無いため、
 * このチームは「そのまま貼り付けて使えるプロンプトシート・作業指示書」を出力し、
 * 画像生成の実行はスタッフが行う（ツール確定後に ImageGenerator を差し替えて自動化可能）。
 *
 * 【GATE】mode="full"（本制作）は WF2 承認後のみ。mode="sample"（提案用1〜2点）は承認前でも可。
 */
import { generateJson } from "../llm";
import type { Project } from "../project";
import { BackgroundVisualSchema, CharacterVisualSchema, FinishingSchema, type CharacterVisual } from "../schemas";
import { visualToMarkdown } from "../render";

const VISUAL01 = `あなたは VISUAL01「キャラクター画像生成エージェント」です。
Anifusion（コルト キャラLoRA適用）で使う英語プロンプトを、キャラクターごとに作成します。
- 外見を表す語句はキャラクターごとに固定し、全ページで同じ語句を使えるようにする（絵柄・顔の統一）。
- 画風は特定の作家名・作品名ではなく、LoRA名と一般的な画風用語で指定する。
- expressions にはネームで必要な表情差分を挙げる。`;

const VISUAL02 = `あなたは VISUAL02「背景・世界観生成エージェント」です。
ネームに登場する場面ごとに、背景画像のプロンプトを作ります（Anifusion 背景LoRA用と、補完用の Midjourney 用）。
同じ場所は1つにまとめ、usedOnPages に使用ページを列挙する。人物は背景に含めない。`;

const VISUAL03 = `あなたは VISUAL03「描画仕上げ・AI補正エージェント」です。
ネームの各コマについて、CSP（CLIP STUDIO PAINT）のAI機能・ツールで行う仕上げ作業
（線画補正、自動彩色/グレースケール、トーン、効果線、集中線など）を具体的に指示します。
見せ場（大ゴマ）を優先し、作業が不要なコマは省略してよい。`;

function ctx(project: Project): string {
  const s = project.state;
  return `## 顧客情報（参考スタイル・避けたい表現）\n${JSON.stringify(s.brief?.styleReference, null, 2)}\n\n## 企画\n${JSON.stringify(s.storyPlan, null, 2)}`;
}

/** 提案資料（WF1/WF2）に載せるための試験生成：主要キャラ1〜2名だけ */
export async function runVisualSample(project: Project): Promise<CharacterVisual> {
  const s = project.state;
  if (!s.storyPlan) throw new Error("サンプル作成には STORY01 の企画（キャラクター設定）が必要です");
  project.log("VISUAL01", "提案用サンプル（主要キャラ1〜2名）のプロンプトを作成");
  const characters = await generateJson(
    {
      agent: "VISUAL01",
      role: VISUAL01 + "\n今回は営業提案・稟議資料に載せる試験生成用です。主要キャラクター最大2名分だけ作成してください。",
      user: ctx(project),
      effort: "medium",
      maxTokens: 16000,
    },
    CharacterVisualSchema,
  );
  characters.sheets = characters.sheets.slice(0, 2);
  s.visualSample = { characters };
  project.write("03_visual/sample_characters.json", characters);
  project.write("03_visual/sample_characters.md", visualToMarkdown({ characters }));
  project.log("VISUAL01", "サンプル用プロンプト完成 → 03_visual/sample_characters.md");
  return characters;
}

export async function runVisualFull(project: Project) {
  const s = project.state;
  if (!project.gateOpen) {
    throw new Error("【GATE】WF2（稟議承認書）が顧客社内で承認されるまで、VISUAL本制作には着手できません。");
  }
  if (!s.name) throw new Error("ネームがありません");
  const nameJson = JSON.stringify(s.name);

  project.log("VISUAL", "VISUAL01（キャラ）・VISUAL02（背景）を並行実行");
  const [characters, backgrounds] = await Promise.all([
    generateJson({ agent: "VISUAL01", role: VISUAL01, user: `${ctx(project)}\n\n## ネーム\n${nameJson}` }, CharacterVisualSchema),
    generateJson({ agent: "VISUAL02", role: VISUAL02, user: `${ctx(project)}\n\n## ネーム\n${nameJson}` }, BackgroundVisualSchema),
  ]);
  project.log("VISUAL03", "仕上げ・AI補正の作業指示を作成");
  const finishing = await generateJson(
    { agent: "VISUAL03", role: VISUAL03, user: `## ネーム\n${nameJson}`, effort: "medium" },
    FinishingSchema,
  );

  s.visual = { characters, backgrounds, finishing };
  project.write("03_visual/visual.json", s.visual);
  project.write("03_visual/プロンプトシート.md", visualToMarkdown(s.visual));
  project.log("VISUAL", "プロンプトシート・仕上げ指示 完成 → 03_visual/プロンプトシート.md");
  return s.visual;
}
