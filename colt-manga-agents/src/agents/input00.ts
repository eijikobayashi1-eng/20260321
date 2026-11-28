/**
 * INPUT00 顧客情報収集エージェント（Step 0）
 * 打合せメモ・メール・ヒアリングシートなどの生テキストから体系図の6項目を整理する。
 * 不足項目があれば質問を作り、人間が答えた内容を足して再整理する（最大3往復）。
 */
import { generateJson } from "../llm";
import { human } from "../human";
import type { Project } from "../project";
import { ClientBriefSchema, type ClientBrief } from "../schemas";
import { briefToMarkdown } from "../render";

const ROLE = `あなたは INPUT00「顧客情報収集エージェント」です。
営業担当の打合せメモ・メール・ヒアリング回答から、漫画制作に必要な顧客情報を整理します。
- 書かれていないことを推測で埋めないこと。不明な項目は「不明」と書き、missingItems に顧客への質問文として入れる。
- 数値項目（ページ数・修正回数）が不明な場合は 0 を入れ、missingItems に質問を入れる。
- 曖昧な表現（「なるべく早く」「いい感じに」等）も確認が必要な項目として missingItems に入れる。
- 顧客情報が無いと後工程（STORY・WF1・WF2）が全て動けないため、正確さを最優先する。`;

export async function runInput00(project: Project, rawInput: string, maxRounds = 3): Promise<ClientBrief> {
  project.log("INPUT00", "顧客情報の整理を開始");
  let material = rawInput;
  let brief: ClientBrief | undefined;

  for (let round = 1; round <= maxRounds; round++) {
    brief = await generateJson(
      { agent: "INPUT00", role: ROLE, user: `## 顧客から得た情報\n${material}`, effort: "medium", maxTokens: 16000 },
      ClientBriefSchema,
    );
    if (brief.missingItems.length === 0 || round === maxRounds) break;

    console.log(`\n📥 INPUT00: 不足している情報が ${brief.missingItems.length} 件あります。分かる範囲で答えてください（不明ならEnter）。`);
    const answers: string[] = [];
    for (const q of brief.missingItems) {
      const a = await human.ask(q);
      if (a) answers.push(`Q: ${q}\nA: ${a}`);
    }
    if (answers.length === 0) break; // 誰も答えられない → 不足のまま次へ（MANGA00が判断）
    material += `\n\n## 追加ヒアリング（${round}回目）\n${answers.join("\n\n")}`;
  }

  project.state.brief = brief!;
  project.write("00_input/raw_input.md", material);
  project.write("00_input/client_brief.json", brief!);
  project.write("00_input/client_brief.md", briefToMarkdown(brief!));
  project.log("INPUT00", `顧客情報を確定（不足項目 ${brief!.missingItems.length}件）→ 00_input/client_brief.md`);
  return brief!;
}
