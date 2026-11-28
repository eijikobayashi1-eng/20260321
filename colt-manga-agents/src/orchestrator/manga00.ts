/**
 * MANGA00 漫画制作管理エージェント（オーケストレーター）
 *
 * 各チームのエージェントを「道具（ツール）」として持ち、案件の状態を見ながら
 * 次にどのエージェントにつなぐかを Claude 自身が判断する司令塔。
 *   例）企画が固まった段階でキャラのサンプルを1〜2点作ってから WF1 に組み込む、など
 *
 * ただし次のルールは Claude の判断に任せず、コード側で強制する（安全装置）:
 *   - INPUT00（Step 0）が終わるまで他チームは動けない
 *   - WF2 GATE：顧客社内の承認（人間が記録）前は VISUAL本制作・CSP を実行できない
 *   - 受注・承認の判断は必ず人間が行う
 */
import Anthropic from "@anthropic-ai/sdk";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { config } from "../config";
import { fallbackParams, getClient, systemBlocks } from "../llm";
import type { Project } from "../project";
import { runInput00 } from "../agents/input00";
import { runStory01, runStoryName } from "../agents/story";
import { recordWf1Decision, recordWf2Decision, runProp01, runProp02 } from "../agents/approval";
import { runVisualFull, runVisualSample } from "../agents/visual";
import { runCsp } from "../agents/csp";

const ROLE = `あなたは MANGA00「漫画制作管理エージェント（オーケストレーター）」です。
コルトの漫画制作AIエージェントチーム全体の司令塔として、ツール（各エージェント）を順に起動し、案件を完成まで導きます。

## 標準の流れ（体系図）
Step 0: INPUT00 顧客情報収集
→ STORYチーム（先行起動）: STORY01 企画 → 企画が固まったら WF1 へ進捗共有
→ WF1 営業提案書（PROP01）→ 人間が結果を記録（受注 / 再提案）
→ STORY02/03 ネーム完成 → WF2 稟議承認書（PROP02）→ 人間が結果を記録（GATE: 承認 / 差し戻し）
→ VISUALチーム本制作 → CSP統合チーム → 完成

## あなたの判断ポイント
- 提案力を上げるため、WF1やWF2の前にキャラクターのサンプル（run_visual_sample）を作るかどうか。
  顧客が画風を重視している・初取引である等の場合は作ってから提案に組み込むのが有効。
- WF1で再提案になったら、コメントを踏まえて企画を直すか（run_story_plan に feedback）、提案書だけ直すか（run_wf1_proposal に feedback）。
- WF2で差し戻しになったら、指摘を run_story_name の feedback に渡してネームを直し、WF2を再提出する。
- STORY03が不合格のままなら、WF2に進む前に run_story_name を再実行するか判断する。
- INPUT00で不足項目が多い場合でも、進められる範囲で進め、不足は提案書・稟議書で確定させる。

## ルール
- 必ず get_status で状況を確認してから次の手を決める。
- 1回の応答で呼ぶツールは1つずつ（順番に依存関係があるため）。
- 受注・承認の判断は人間が行う。record_wf1_result / record_wf2_result を呼べば人間に確認される。
- 全工程が終わったら、成果物の場所と人間がやるべき次の作業を日本語で簡潔にまとめて終了する。`;

function safe(fn: () => Promise<string>) {
  return async () => {
    try {
      return await fn();
    } catch (e) {
      return `エラー: ${(e as Error).message}`;
    }
  };
}

export function manga00Tools(project: Project, rawInput: string) {
  const noArgs = z.object({});
  const fb = z.object({ feedback: z.string().optional().describe("修正指示（初回は省略）") });
  return [
    betaZodTool({
      name: "get_status",
      description: "案件の現在の進捗（各エージェントの完了状況・人間の判断結果・GATEの状態）を取得する",
      inputSchema: noArgs,
      run: async () => project.summary(),
    }),
    betaZodTool({
      name: "run_input00",
      description: "Step 0: INPUT00 顧客情報収集エージェント。営業メモから顧客情報を整理し、不足があれば人間に質問する",
      inputSchema: noArgs,
      run: safe(async () => {
        const b = await runInput00(project, rawInput);
        return `完了。社名=${b.client.companyName} / ${b.budgetSchedule.pages}P / 不足項目=${JSON.stringify(b.missingItems)}`;
      }),
    }),
    betaZodTool({
      name: "run_story_plan",
      description: "STORY01 企画立案。顧客情報から企画・キャラクター・プロットを作る（WF1の材料になる）",
      inputSchema: fb,
      run: async ({ feedback }) => safe(async () => {
        const p = await runStory01(project, feedback);
        return `完了。「${p.title}」${p.logline}（キャラ${p.characters.length}名）`;
      })(),
    }),
    betaZodTool({
      name: "run_story_name",
      description: "STORY02 ネーム・コマ割り → STORY03 品質チェック（不合格なら自動修正ループ）。WF2の前提",
      inputSchema: fb,
      run: async ({ feedback }) => safe(async () => {
        const qc = await runStoryName(project, feedback);
        return `完了。${project.state.name?.pages.length}ページ / 品質 ${qc.score}点 ${qc.passed ? "合格" : "不合格"}\n${qc.summary}\n残課題: ${qc.issues.map((i) => `[${i.severity}]${i.target} ${i.description}`).join(" / ") || "なし"}`;
      })(),
    }),
    betaZodTool({
      name: "run_visual_sample",
      description: "VISUAL01 提案用サンプル。主要キャラ1〜2名の画像生成プロンプトを作り、WF1/WF2資料に組み込めるようにする（GATE前でも可）",
      inputSchema: noArgs,
      run: safe(async () => {
        const v = await runVisualSample(project);
        return `完了。${v.sheets.map((s) => s.character).join("・")} のサンプル用プロンプトを作成`;
      }),
    }),
    betaZodTool({
      name: "run_wf1_proposal",
      description: "WF1 / PROP01 営業提案書を作成する（STORY01の企画が必要）",
      inputSchema: fb,
      run: async ({ feedback }) => safe(async () => {
        await runProp01(project, feedback);
        return "完了。02_approval/WF1_営業提案書.md を作成。次は record_wf1_result で顧客の反応を人間に記録してもらう";
      })(),
    }),
    betaZodTool({
      name: "record_wf1_result",
      description: "WF1 の結果（受注 / 再提案）を人間に確認して記録する",
      inputSchema: noArgs,
      run: safe(async () => {
        const d = await recordWf1Decision(project);
        return d.approved ? `受注。コメント: ${d.comment || "なし"}` : `再提案。理由: ${d.comment}`;
      }),
    }),
    betaZodTool({
      name: "run_wf2_approval",
      description: "WF2 / PROP02 稟議承認書を作成する（完成ネームが必要）。曖昧表現は自動検査・書き直しされる",
      inputSchema: noArgs,
      run: safe(async () => {
        const { vague } = await runProp02(project);
        return `完了。02_approval/WF2_稟議承認書.md を作成。${vague.length ? `⚠️曖昧表現が残存: ${vague.join("、")}` : "曖昧表現なし"}。次は record_wf2_result`;
      }),
    }),
    betaZodTool({
      name: "record_wf2_result",
      description: "WF2 GATE: 顧客社内の稟議結果（承認 / 差し戻し）を人間に確認して記録する。承認でVISUAL本制作が解禁される",
      inputSchema: noArgs,
      run: safe(async () => {
        const d = await recordWf2Decision(project);
        return d.approved ? `承認。GATE解除。コメント: ${d.comment || "なし"}` : `差し戻し。指摘: ${d.comment}`;
      }),
    }),
    betaZodTool({
      name: "run_visual_full",
      description: "VISUAL01〜03 本制作（キャラ・背景のプロンプトシート、仕上げ指示）。WF2承認後のみ実行可能",
      inputSchema: noArgs,
      run: safe(async () => {
        const v = await runVisualFull(project);
        return `完了。キャラ${v.characters.sheets.length}名 / 背景${v.backgrounds.backgrounds.length}場面 / 仕上げ指示${v.finishing.tasks.length}件`;
      }),
    }),
    betaZodTool({
      name: "run_csp",
      description: "CSP01〜03 統合（コマ枠・フキダシ配置データ、ネームプレビュー、最終チェック）。WF2承認後のみ実行可能",
      inputSchema: noArgs,
      run: safe(async () => {
        const c = await runCsp(project);
        return `完了。${c.pages}P。未解決: ${c.issues.join(" / ") || "なし"}`;
      }),
    }),
  ];
}

/** MANGA00（Claude）が判断しながら全工程を進める */
export async function runManga00(project: Project, rawInput: string, instruction?: string): Promise<string> {
  project.log("MANGA00", "オーケストレーター起動");
  const model = config.orchestratorModel;
  const runner = getClient().beta.messages.toolRunner({
    model,
    max_tokens: 16000,
    max_iterations: 60,
    system: systemBlocks(ROLE),
    tools: manga00Tools(project, rawInput),
    output_config: { effort: "medium" },
    ...fallbackParams(model),
    messages: [
      {
        role: "user",
        content: `案件ID ${project.state.id} の漫画制作を進めてください。${instruction ? `\n\n## 担当者からの指示\n${instruction}` : ""}`,
      },
    ],
  });

  for await (const message of runner) {
    for (const block of message.content) {
      if (block.type === "text" && block.text.trim()) console.log(`\n🧭 MANGA00: ${block.text.trim()}\n`);
      if (block.type === "tool_use") console.log(`🧭 MANGA00 → ${block.name} ${JSON.stringify(block.input) === "{}" ? "" : JSON.stringify(block.input)}`);
    }
  }
  const final = await runner.done();
  if (final.stop_reason === "refusal") throw new Error("MANGA00の処理が安全上の理由で停止しました");
  const text = final.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n");
  project.write("MANGA00_report.md", `# MANGA00 完了レポート\n\n${text}\n\n## 進捗\n\`\`\`\n${project.summary()}\n\`\`\`\n`);
  project.log("MANGA00", "終了 → MANGA00_report.md");
  return text;
}
