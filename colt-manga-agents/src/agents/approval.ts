/**
 * 制作承認チーム
 *  WF1 / PROP01 営業提案書エージェント … 顧客情報＋STORYの企画方向性 → 提案資料
 *  WF2 / PROP02 稟議承認書エージェント … 顧客情報＋完成ネーム → 顧客社内の上司が稟議で読む承認資料（GATE）
 * WF2 は「曖昧表現・TBD・未定は記載禁止」をコードで検査し、見つかれば自動で書き直させる。
 */
import { generateText } from "../llm";
import { human } from "../human";
import type { Project } from "../project";
import { nameToMarkdown } from "../render";

const PROP01 = `あなたは PROP01「営業提案書エージェント」（WF1）です。
顧客情報とストーリーチームの企画方向性を組み合わせ、受注を目指す具体的な営業提案書をMarkdownで作成します。
必ず次の章立てにする:
1. ご提案の背景（顧客の課題の理解）
2. 制作実績・スタイルサンプル（コルトの強み。サンプル画像がある場合はプロンプト概要を記載）
3. 企画方向性・世界観の概要（STORYより）
4. 制作フロー・スケジュール概要
5. 費用見積もり・コルトの差別化ポイント（LoRAによる画風統一、プロの監修、稟議資料の事前作成）
6. 想定Q&A・FAQ
数字は顧客情報にあるものだけを使い、不明なものは「お打合せで確定」と明記する。`;

const PROP02 = `あなたは PROP02「稟議承認書エージェント」（WF2 / GATE）です。
顧客企業の担当者が、社内の上司に稟議を通すための制作承認書をMarkdownで作成します。
承認者（上司）は制作会議に一度も出ていない前提で、この資料だけで判断できるようにする。
必ず次の章立てにする:
1. ネーム全ページ（コマ割り・セリフ入り）— 上司が全話を読める状態で、提供されたネームを省略せず掲載
2. キャラクター設定書（＋試験生成サンプルがあればそのプロンプト）
3. 世界観・テーマ定義書（顧客要件との対応表を明示）
4. スケジュール・ページ数・費用内訳
5. 修正対応範囲（承認後に変更できる範囲／できない範囲を明記）
6. リスク事項（ここで確定しないとやり直しが発生する項目）
7. 承認欄（承認者・日付・判断を記入する欄）
【厳守】「TBD」「未定」「検討中」「調整中」「要確認」「後日」などの曖昧表現は一切使わない。
情報が足りない項目は、コルトからの具体的な提案値を書き「本承認をもって確定」と明記する。差し戻しゼロを目指す。`;

/** WF2 で禁止の曖昧表現 */
export const VAGUE_WORDS = ["TBD", "未定", "検討中", "調整中", "要確認", "後日", "追って", "おそらく", "と思われ", "予定です（仮）"];

export function findVagueWords(text: string): string[] {
  return VAGUE_WORDS.filter((w) => text.includes(w));
}

function context(project: Project): string {
  const s = project.state;
  const parts = [`## 顧客情報（INPUT00）\n${JSON.stringify(s.brief, null, 2)}`];
  if (s.storyPlan) parts.push(`## 企画（STORY01）\n${JSON.stringify(s.storyPlan, null, 2)}`);
  if (s.visualSample) parts.push(`## キャラクター試験生成サンプル（VISUAL）\n${JSON.stringify(s.visualSample.characters, null, 2)}`);
  return parts.join("\n\n");
}

export async function runProp01(project: Project, feedback?: string): Promise<string> {
  const s = project.state;
  if (!s.brief) throw new Error("WF1には INPUT00 の顧客情報が必要です");
  if (!s.storyPlan) throw new Error("WF1は STORY01 の企画方向性が固まってから起動します");
  project.log("PROP01", feedback ? `営業提案書を再提案（${feedback}）` : "営業提案書を作成");
  const prev = feedback && s.proposal ? `\n\n## 前回の提案書\n${s.proposal}\n\n## 再提案の指示\n${feedback}` : "";
  s.proposal = await generateText({ agent: "PROP01", role: PROP01, user: context(project) + prev });
  project.write("02_approval/WF1_営業提案書.md", s.proposal);
  s.wf1Decision = undefined;
  project.log("PROP01", "営業提案書 完成 → 02_approval/WF1_営業提案書.md");
  return s.proposal;
}

export async function runProp02(project: Project): Promise<{ doc: string; vague: string[] }> {
  const s = project.state;
  if (!s.brief || !s.storyPlan || !s.name) throw new Error("WF2はネーム完成後（STORY02/03の後）に起動します");
  if (s.storyQc && !s.storyQc.passed) {
    console.log("⚠️  STORY03 が不合格のままです。稟議書に進みますが、差し戻しリスクがあります。");
  }
  project.log("PROP02", "稟議承認書を作成");
  const user = `${context(project)}\n\n## 完成ネーム（STORY02・全ページ）\n${nameToMarkdown(s.storyPlan, s.name)}`;
  let doc = await generateText({ agent: "PROP02", role: PROP02, user });

  let vague = findVagueWords(doc);
  if (vague.length > 0) {
    project.log("PROP02", `曖昧表現を検出（${vague.join("・")}）→ 自動で書き直し`);
    doc = await generateText({
      agent: "PROP02",
      role: PROP02,
      user: `${user}\n\n## 書き直し対象の稟議書\n${doc}\n\n## 指示\n次の曖昧表現が含まれています: ${vague.join("、")}\n具体的な値・提案値に置き換え、資料全文を出力し直してください。`,
    });
    vague = findVagueWords(doc);
  }
  s.approvalDoc = doc;
  s.wf2Decision = undefined;
  project.write("02_approval/WF2_稟議承認書.md", doc);
  project.log("PROP02", `稟議承認書 完成 → 02_approval/WF2_稟議承認書.md${vague.length ? `（⚠️ 曖昧表現が残存: ${vague.join("・")}）` : ""}`);
  return { doc, vague };
}

/** WF1 の結果（受注 / 再提案）を人間が記録 */
export async function recordWf1Decision(project: Project) {
  const d = await human.decide("WF1 営業提案の結果（顧客の反応）", "受注 → STORY継続・WF2へ", "再提案 → WF1に差し戻し");
  project.state.wf1Decision = { ...d, decidedAt: new Date().toISOString() };
  project.log("人間", `WF1: ${d.approved ? "受注" : "再提案"}${d.comment ? `（${d.comment}）` : ""}`);
  return project.state.wf1Decision;
}

/** WF2 GATE（社内承認 / 差し戻し）を人間が記録 */
export async function recordWf2Decision(project: Project) {
  const d = await human.decide("WF2 稟議の結果（顧客社内の承認）", "社内承認 → VISUALチームへ", "差し戻し → STORYで修正 → WF2再提出");
  project.state.wf2Decision = { ...d, decidedAt: new Date().toISOString() };
  project.log("人間", `WF2 GATE: ${d.approved ? "承認（VISUAL着手解禁）" : "差し戻し"}${d.comment ? `（${d.comment}）` : ""}`);
  return project.state.wf2Decision;
}
