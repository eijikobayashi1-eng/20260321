import path from "path";

/**
 * 設定は環境変数で切り替える。使用AIは体系図どおり「仮設定」。
 *  COLT_MODEL         各エージェントのモデル（既定: claude-sonnet-5-5 ＝体系図の「Claude（Sonnet）」）
 *  COLT_MODEL_MANGA00 オーケストレーターだけ別モデルにしたい場合
 *  COLT_PROJECTS_DIR  成果物の保存先（既定: ./projects）
 *  COLT_MOCK=1        APIを呼ばずにサンプル応答で全工程を試す（デモ・動作確認用）
 */
export const config = {
  model: process.env.COLT_MODEL ?? "claude-sonnet-5-5",
  orchestratorModel: process.env.COLT_MODEL_MANGA00 ?? process.env.COLT_MODEL ?? "claude-sonnet-5-5",
  projectsDir: path.resolve(process.env.COLT_PROJECTS_DIR ?? "projects"),
  knowledgeDir: path.resolve(__dirname, "..", "knowledge"),
  mock: process.env.COLT_MOCK === "1",
  /** STORY02⇄STORY03 の自動修正ループ上限 */
  maxStoryRevisions: 2,
};

/** サーバー側フォールバック（安全分類器で断られた場合に別モデルで再実行）に対応するモデル */
export const FALLBACK_CAPABLE = new Set([
  "claude-sonnet-5-5",
  "claude-opus-5-5",
  "claude-opus-5",
  "claude-fable-5-1",
  "claude-fable-5-2",
]);
