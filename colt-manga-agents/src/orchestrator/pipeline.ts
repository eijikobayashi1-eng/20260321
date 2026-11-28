/**
 * 固定パイプライン（MANGA00の判断を使わず、体系図の標準フローをそのまま順に実行）。
 * 動作確認・デモ（COLT_MOCK=1）や、毎回同じ流れで良い案件向け。
 */
import type { Project } from "../project";
import { runInput00 } from "../agents/input00";
import { runStory01, runStoryName } from "../agents/story";
import { recordWf1Decision, recordWf2Decision, runProp01, runProp02 } from "../agents/approval";
import { runVisualFull, runVisualSample } from "../agents/visual";
import { runCsp } from "../agents/csp";

export async function runPipeline(project: Project, rawInput: string, opts: { sample?: boolean } = {}) {
  const s = project.state;
  if (!s.brief) await runInput00(project, rawInput);
  if (!s.storyPlan) await runStory01(project);
  if (opts.sample && !s.visualSample) await runVisualSample(project);

  // WF1（受注まで再提案を繰り返す。最大3回）
  for (let i = 0; i < 3 && !s.wf1Decision?.approved; i++) {
    await runProp01(project, s.wf1Decision?.comment);
    const d = await recordWf1Decision(project);
    if (!d.approved && i === 2) throw new Error("3回再提案しても受注に至りませんでした。担当者が方針を判断してください。");
  }

  // ネーム → WF2 GATE（差し戻しなら STORY で修正して再提出。最大3回）
  if (!s.name) await runStoryName(project);
  for (let i = 0; i < 3 && !project.gateOpen; i++) {
    if (s.wf2Decision && !s.wf2Decision.approved) await runStoryName(project, s.wf2Decision.comment);
    await runProp02(project);
    await recordWf2Decision(project);
  }
  if (!project.gateOpen) throw new Error("WF2が承認されていないため、VISUAL以降に進めません。");

  await runVisualFull(project);
  await runCsp(project);
  project.log("MANGA00", "全工程完了");
}
