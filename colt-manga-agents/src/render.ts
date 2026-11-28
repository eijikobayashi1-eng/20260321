/** 成果物JSONを人が読めるMarkdownに変換する */
import type { BackgroundVisual, CharacterVisual, ClientBrief, Finishing, Name, StoryPlan } from "./schemas";

export function briefToMarkdown(b: ClientBrief): string {
  return `# 顧客情報シート（INPUT00）

| 項目 | 内容 |
|---|---|
| 社名 | ${b.client.companyName} |
| 業種・規模 | ${b.client.industry} / ${b.client.size} |
| 担当者 | ${b.client.contactPerson} |
| 伝えたいこと | ${b.needs.message} |
| 解決したい課題 | ${b.needs.problemToSolve} |
| ジャンル・世界観・トーン | ${b.theme.genre} / ${b.theme.worldview} / ${b.theme.tone} |
| ターゲット | ${b.target.ageRange}・${b.target.gender} / ${b.target.medium} / ${b.target.distributionFormat} |
| ページ数・納期・修正回数 | ${b.budgetSchedule.pages}P / ${b.budgetSchedule.deadline} / ${b.budgetSchedule.revisionRounds}回 |
| 予算 | ${b.budgetSchedule.budget} |
| 好みの画風 | ${b.styleReference.preferredStyle} |
| 参考 | ${b.styleReference.references.join("、") || "なし"} |
| 避けたい表現 | ${b.styleReference.avoid.join("、") || "なし"} |

## 顧客に確認が必要な項目
${b.missingItems.length ? b.missingItems.map((q) => `- [ ] ${q}`).join("\n") : "- なし（全項目そろっています）"}
`;
}

export function planToMarkdown(p: StoryPlan): string {
  return `# 企画書（STORY01）「${p.title}」

**ログライン**：${p.logline}

**伝えるメッセージ**：${p.keyMessage}

**ページ数**：${p.pageCount}P　**トーン**：${p.toneNotes}

## 世界観
${p.world}

## キャラクター
${p.characters.map((c) => `### ${c.name}（${c.role}）\n- 外見：${c.appearance}\n- 性格：${c.personality}\n- 口調：${c.speechStyle}`).join("\n\n")}

## プロット
${p.plotOutline.map((a) => `- **${a.act}**（${a.pages}）${a.summary}`).join("\n")}

## 顧客要件との対応
| 要件 | 企画での対応 |
|---|---|
${p.requirementMapping.map((r) => `| ${r.requirement} | ${r.howAddressed} |`).join("\n")}
`;
}

const KIND: Record<string, string> = { speech: "", thought: "（心の声）", narration: "【ナレーション】", sfx: "［効果音］" };

export function nameToMarkdown(plan: StoryPlan, name: Name): string {
  const pages = name.pages
    .map((pg) => {
      const panels = pg.panels
        .map((pn) => {
          const lines = pn.dialogues.map((d) => `  - ${KIND[d.kind]}${d.speaker ? `${d.speaker}「${d.text}」` : d.text}`).join("\n");
          return `- **コマ${pn.panelNumber}**（${pn.size === "large" ? "大" : pn.size === "medium" ? "中" : "小"}・${pn.shot}）${pn.description}\n${lines}`;
        })
        .join("\n");
      return `### P${pg.pageNumber}\n${panels}`;
    })
    .join("\n\n");
  return `# ネーム（STORY02）「${plan.title}」 全${name.pages.length}ページ\n\n${pages}\n`;
}

export function visualToMarkdown(v: { characters: CharacterVisual; backgrounds?: BackgroundVisual; finishing?: Finishing }): string {
  const parts = [
    `# プロンプトシート（VISUALチーム）\n\n> 使用AIは仮設定（Anifusion / Midjourney / CSP AI機能）。コードブロックをそのままコピーして使えます。`,
    `## VISUAL01 キャラクター（Anifusion・キャラLoRA）\n` +
      v.characters.sheets
        .map((c) => `### ${c.character}\n\`\`\`\n${c.anifusionPrompt}\n\`\`\`\nネガティブ:\n\`\`\`\n${c.negativePrompt}\n\`\`\`\n- 表情差分：${c.expressions.join("、")}\n- LoRAメモ：${c.loraNotes}`)
        .join("\n\n"),
  ];
  if (v.backgrounds)
    parts.push(
      `## VISUAL02 背景（Anifusion 背景LoRA ＋ Midjourney）\n` +
        v.backgrounds.backgrounds
          .map((b) => `### ${b.scene}（使用: ${b.usedOnPages.map((n) => `P${n}`).join("・")}）\nAnifusion:\n\`\`\`\n${b.anifusionPrompt}\n\`\`\`\nMidjourney:\n\`\`\`\n${b.midjourneyPrompt}\n\`\`\`\nネガティブ: \`${b.negativePrompt}\``)
          .join("\n\n"),
    );
  if (v.finishing)
    parts.push(
      `## VISUAL03 仕上げ・AI補正（CSP）\n| ページ | コマ | 作業 | CSP機能 | トーン・効果 |\n|---|---|---|---|---|\n` +
        v.finishing.tasks.map((t) => `| P${t.page} | ${t.panel} | ${t.task} | ${t.cspFeature} | ${t.tone} |`).join("\n"),
    );
  return parts.join("\n\n") + "\n";
}
