/**
 * COLT_MOCK=1 のときに Claude の代わりに返すサンプル応答。
 * APIキーなしで全工程（ファイル出力・GATE・差し戻しループ）を確認するためのもの。
 */
let qcCalls = 0;

const chars = [
  { name: "早瀬ミナト", role: "主人公・入社2年目の設計担当", appearance: "short black hair, navy work jacket with company logo, safety glasses on head, 23 years old", personality: "まっすぐで負けず嫌い", speechStyle: "元気なタメ口寄りの敬語" },
  { name: "岩城ユウコ", role: "先輩・製造課リーダー", appearance: "long brown ponytail, grey work uniform, calm smile, 32 years old", personality: "冷静で面倒見が良い", speechStyle: "落ち着いた丁寧語" },
];

const page = (n: number) => ({
  pageNumber: n,
  panels: [
    { panelNumber: 1, size: n % 3 === 1 ? "large" : "medium", shot: n === 1 ? "引き" : "バスト", description: n === 1 ? "明るく清潔な工場の全景。最新の5軸加工機が並ぶ" : `P${n}の場面。ミナトが作業に取り組む`, characters: ["早瀬ミナト"],
      dialogues: n === 1 ? [{ speaker: "", text: "静岡・みどり精工", kind: "narration" }, { speaker: "早瀬ミナト", text: "今日から設計を任されます！", kind: "speech" }] : [{ speaker: "早瀬ミナト", text: "よし、やってみよう", kind: "speech" }] },
    { panelNumber: 2, size: "medium", shot: "アップ", description: "5軸加工機の操作パネル", characters: [], dialogues: [{ speaker: "", text: "ウィーン", kind: "sfx" }] },
    { panelNumber: 3, size: "small", shot: "バスト", description: "ユウコが図面を指さす", characters: ["岩城ユウコ"], dialogues: [{ speaker: "岩城ユウコ", text: "ここの公差、どう考える？", kind: "speech" }] },
    { panelNumber: 4, size: "small", shot: "アップ", description: "考え込むミナト", characters: ["早瀬ミナト"], dialogues: [{ speaker: "早瀬ミナト", text: "削り方を変えれば…", kind: "thought" }] },
  ],
});

export function mockJson(agent: string, _user: string): unknown {
  switch (agent) {
    case "INPUT00":
      return {
        client: { companyName: "株式会社みどり精工", industry: "金属部品加工", size: "従業員120名", contactPerson: "総務部 採用担当 佐藤様" },
        needs: { message: "最新設備と若手に任せる社風", problemToSolve: "理系学生の認知不足・説明会の集客" },
        theme: { genre: "お仕事漫画", worldview: "現代の静岡の精密加工工場", tone: "明るく少し熱い" },
        target: { ageRange: "20歳前後", gender: "男女", medium: "採用サイト・冊子", distributionFormat: "スマホ縦スクロール＋見開き冊子" },
        budgetSchedule: { pages: 8, deadline: "2027年2月末", revisionRounds: 2, budget: "80万円前後" },
        styleReference: { preferredStyle: "今風で清潔感のある絵", references: [], avoid: ["油まみれ・暗い工場", "怒鳴る上司"] },
        missingItems: [],
      };
    case "STORY01":
      return {
        title: "削り出せ、ミライ！",
        logline: "町工場のイメージを覆す最新設備の現場で、入社2年目の設計者が初めての大仕事に挑む。",
        keyMessage: "若手が設計から任される、最新設備のものづくり",
        characters: chars,
        world: "静岡の明るく清潔な精密加工工場。5軸加工機が並ぶ。",
        plotOutline: [
          { act: "起", summary: "ミナトに新規部品の設計が任される", pages: "P1-2" },
          { act: "承", summary: "試作で壁にぶつかる", pages: "P3-4" },
          { act: "転", summary: "ユウコの助言と5軸加工機で解決策を見出す", pages: "P5-6" },
          { act: "結", summary: "部品が完成し、仕事の誇りを語る", pages: "P7-8" },
        ],
        pageCount: 8,
        toneNotes: "明るく前向き。怒鳴る描写は入れない",
        requirementMapping: [
          { requirement: "町工場のイメージ刷新", howAddressed: "清潔で明るい工場を全景で見せる" },
          { requirement: "若手に任せる社風", howAddressed: "2年目の主人公が設計を担当" },
        ],
      };
    case "STORY02":
      return { pages: Array.from({ length: 8 }, (_, i) => page(i + 1)) };
    case "STORY03":
      qcCalls++;
      return qcCalls === 1
        ? { passed: false, score: 68, issues: [{ severity: "major", target: "P8", description: "採用メッセージが弱い", fix: "最終コマに主人公の決めゼリフを入れる" }], summary: "最終ページの訴求を強化すれば合格" }
        : { passed: true, score: 88, issues: [{ severity: "minor", target: "P3-コマ4", description: "心の声がやや長い", fix: "短くする" }], summary: "顧客要件を満たしている" };
    case "VISUAL01":
      return {
        sheets: chars.map((c) => ({
          character: c.name,
          anifusionPrompt: `colt_chara_v1, 1person, ${c.appearance}, clean line art, bright factory background, manga style`,
          negativePrompt: "lowres, bad hands, dirty, dark",
          expressions: ["笑顔", "真剣", "驚き"],
          loraNotes: "colt_chara_v1 強度0.8（仮）",
        })),
      };
    case "VISUAL02":
      return {
        backgrounds: [
          { scene: "工場フロア（5軸加工機エリア）", usedOnPages: [1, 2, 5, 6], anifusionPrompt: "colt_bg_v1, modern clean machining factory, 5-axis CNC machines, bright lighting, no people", midjourneyPrompt: "modern clean precision machining factory interior, bright, manga background --ar 3:2", negativePrompt: "people, dirt, oil" },
          { scene: "設計室", usedOnPages: [3, 4, 7, 8], anifusionPrompt: "colt_bg_v1, bright design office, CAD monitors, no people", midjourneyPrompt: "bright engineering design office with CAD screens, manga background --ar 3:2", negativePrompt: "people, clutter" },
        ],
      };
    case "VISUAL03":
      return { tasks: [{ page: 1, panel: 1, task: "全景の線画補正とグレースケール", cspFeature: "線画修正・自動彩色", tone: "明るめのグラデーショントーン" }, { page: 6, panel: 1, task: "見せ場の集中線", cspFeature: "集中線定規", tone: "集中線＋スピード線" }] };
    default:
      throw new Error(`mock: 未定義のエージェント ${agent}`);
  }
}

export function mockText(agent: string, _user: string): string {
  if (agent === "PROP01")
    return `# ご提案書：採用漫画「削り出せ、ミライ！」\n\n## 1. ご提案の背景\n理系学生への認知不足という課題に対し…\n\n## 2. 制作実績・スタイルサンプル\n…\n\n## 3. 企画方向性\n…\n\n## 4. 制作フロー\n…\n\n## 5. 費用見積もり\n80万円（税別）…\n\n## 6. 想定Q&A\n…\n`;
  if (agent === "PROP02")
    return `# 制作承認書（稟議用）：採用漫画「削り出せ、ミライ！」\n\n## 1. ネーム全ページ\n（STORY02のネーム全8ページを掲載）\n\n## 2. キャラクター設定書\n…\n\n## 3. 世界観・テーマ定義書\n…\n\n## 4. スケジュール・ページ数・費用内訳\n8P / 2027年2月26日納品 / 800,000円（税別）\n\n## 5. 修正対応範囲\n…\n\n## 6. リスク事項\n…\n\n## 7. 承認欄\n承認者：＿＿＿＿　日付：＿＿＿＿\n`;
  throw new Error(`mock: 未定義のエージェント ${agent}`);
}
