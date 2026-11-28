/**
 * 各エージェントがやり取りする成果物のデータ型（Zodスキーマ）。
 * Claude の構造化出力（output_config.format）にもそのまま使う。
 * ※ 構造化出力は min/max などの制約に非対応のため、制約は説明文で伝える。
 */
import { z } from "zod";

// ── INPUT00: 顧客情報（体系図の6項目） ─────────────────────────────
export const ClientBriefSchema = z.object({
  client: z.object({
    companyName: z.string().describe("社名"),
    industry: z.string().describe("業種"),
    size: z.string().describe("規模（従業員数・売上など）"),
    contactPerson: z.string().describe("担当者名・部署"),
  }),
  needs: z.object({
    message: z.string().describe("漫画で何を伝えたいか"),
    problemToSolve: z.string().describe("解決したい課題"),
  }),
  theme: z.object({
    genre: z.string().describe("ジャンル"),
    worldview: z.string().describe("世界観"),
    tone: z.string().describe("トーン（明るい・シリアス等）"),
  }),
  target: z.object({
    ageRange: z.string().describe("年齢層"),
    gender: z.string().describe("性別"),
    medium: z.string().describe("媒体（Web・冊子・SNS等）"),
    distributionFormat: z.string().describe("配信形式（縦読み・見開き等）"),
  }),
  budgetSchedule: z.object({
    pages: z.number().describe("ページ数"),
    deadline: z.string().describe("納期"),
    revisionRounds: z.number().describe("修正回数"),
    budget: z.string().describe("予算"),
  }),
  styleReference: z.object({
    preferredStyle: z.string().describe("好みの画風"),
    references: z.array(z.string()).describe("参考作品・他社事例"),
    avoid: z.array(z.string()).describe("避けたい表現"),
  }),
  missingItems: z
    .array(z.string())
    .describe("情報が不足・曖昧で顧客に確認すべき項目（質問文の形で）。揃っていれば空配列"),
});
export type ClientBrief = z.infer<typeof ClientBriefSchema>;

// ── STORY01: 企画 ───────────────────────────────────────────────
export const CharacterSchema = z.object({
  name: z.string(),
  role: z.string().describe("物語上の役割"),
  appearance: z.string().describe("外見（髪型・服装・年齢感など画像生成に使える具体さで）"),
  personality: z.string(),
  speechStyle: z.string().describe("口調"),
});
export type Character = z.infer<typeof CharacterSchema>;

export const StoryPlanSchema = z.object({
  title: z.string(),
  logline: z.string().describe("一文で表した物語"),
  keyMessage: z.string().describe("読者に残したいメッセージ（顧客ニーズとの対応）"),
  characters: z.array(CharacterSchema),
  world: z.string().describe("舞台・世界観の定義"),
  plotOutline: z.array(z.object({ act: z.string(), summary: z.string(), pages: z.string() })),
  pageCount: z.number(),
  toneNotes: z.string(),
  requirementMapping: z
    .array(z.object({ requirement: z.string(), howAddressed: z.string() }))
    .describe("顧客要件と企画内容の対応表"),
});
export type StoryPlan = z.infer<typeof StoryPlanSchema>;

// ── STORY02: ネーム・コマ割り ──────────────────────────────────
export const DialogueSchema = z.object({
  speaker: z.string().describe("話者名。ナレーション・効果音は空文字"),
  text: z.string(),
  kind: z.enum(["speech", "thought", "narration", "sfx"]),
});
export type Dialogue = z.infer<typeof DialogueSchema>;

export const PanelSchema = z.object({
  panelNumber: z.number(),
  size: z.enum(["large", "medium", "small"]),
  shot: z.string().describe("カメラ（アップ・バスト・引き・俯瞰など）"),
  description: z.string().describe("絵の内容（作画指示）"),
  characters: z.array(z.string()),
  dialogues: z.array(DialogueSchema),
});
export type Panel = z.infer<typeof PanelSchema>;

export const NameSchema = z.object({
  pages: z.array(
    z.object({
      pageNumber: z.number(),
      panels: z.array(PanelSchema),
    }),
  ),
});
export type Name = z.infer<typeof NameSchema>;

// ── STORY03: 品質チェック ──────────────────────────────────────
export const StoryQcSchema = z.object({
  passed: z.boolean().describe("critical/majorの問題が無ければtrue"),
  score: z.number().describe("100点満点"),
  issues: z.array(
    z.object({
      severity: z.enum(["critical", "major", "minor"]),
      target: z.string().describe("該当箇所（例: P3-コマ2）"),
      description: z.string(),
      fix: z.string().describe("具体的な修正指示"),
    }),
  ),
  summary: z.string(),
});
export type StoryQc = z.infer<typeof StoryQcSchema>;

// ── VISUAL01〜03 ───────────────────────────────────────────────
export const CharacterVisualSchema = z.object({
  sheets: z.array(
    z.object({
      character: z.string(),
      anifusionPrompt: z.string().describe("英語のプロンプト"),
      negativePrompt: z.string(),
      expressions: z.array(z.string()).describe("表情差分の指定"),
      loraNotes: z.string().describe("適用するLoRA・学習データへの注意"),
    }),
  ),
});
export type CharacterVisual = z.infer<typeof CharacterVisualSchema>;

export const BackgroundVisualSchema = z.object({
  backgrounds: z.array(
    z.object({
      scene: z.string(),
      usedOnPages: z.array(z.number()),
      anifusionPrompt: z.string(),
      midjourneyPrompt: z.string(),
      negativePrompt: z.string(),
    }),
  ),
});
export type BackgroundVisual = z.infer<typeof BackgroundVisualSchema>;

export const FinishingSchema = z.object({
  tasks: z.array(
    z.object({
      page: z.number(),
      panel: z.number(),
      task: z.string().describe("仕上げ作業の内容"),
      cspFeature: z.string().describe("使うCSPのAI機能・ツール"),
      tone: z.string().describe("トーン・効果線の指定"),
    }),
  ),
});
export type Finishing = z.infer<typeof FinishingSchema>;

// ── 承認判断（人間） ───────────────────────────────────────────
export type Decision = { approved: boolean; comment: string; decidedAt: string };
