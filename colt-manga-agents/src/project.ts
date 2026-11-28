/**
 * 案件（プロジェクト）の状態と成果物の保存。
 * projects/<案件ID>/ に state.json と各エージェントの成果物を書き出す。
 * MANGA00 はこの state を見て「次にどのエージェントにつなぐか」を判断する。
 */
import fs from "fs";
import path from "path";
import { config } from "./config";
import type {
  BackgroundVisual,
  CharacterVisual,
  ClientBrief,
  Decision,
  Finishing,
  Name,
  StoryPlan,
  StoryQc,
} from "./schemas";

export interface ProjectState {
  id: string;
  createdAt: string;
  updatedAt: string;
  brief?: ClientBrief;
  storyPlan?: StoryPlan;
  name?: Name;
  storyQc?: StoryQc;
  /** WF1 営業提案書（Markdown） */
  proposal?: string;
  /** WF1 結果：受注 or 再提案 */
  wf1Decision?: Decision;
  /** WF2 稟議承認書（Markdown） */
  approvalDoc?: string;
  /** WF2 GATE：社内承認 or 差し戻し。approved=true になるまで VISUAL本制作・CSP は着手禁止 */
  wf2Decision?: Decision;
  visualSample?: { characters: CharacterVisual };
  visual?: { characters: CharacterVisual; backgrounds: BackgroundVisual; finishing: Finishing };
  csp?: { pages: number; reportPath: string; issues: string[] };
  /** 時系列の作業ログ（誰が何をしたか） */
  history: { at: string; agent: string; event: string }[];
}

export class Project {
  readonly dir: string;
  state: ProjectState;

  private constructor(dir: string, state: ProjectState) {
    this.dir = dir;
    this.state = state;
  }

  static create(id?: string): Project {
    const pid = id ?? new Date().toISOString().replace(/[-:T]/g, "").slice(0, 12);
    const dir = path.join(config.projectsDir, pid);
    if (fs.existsSync(path.join(dir, "state.json"))) {
      throw new Error(`案件 ${pid} は既に存在します`);
    }
    fs.mkdirSync(dir, { recursive: true });
    const now = new Date().toISOString();
    const p = new Project(dir, { id: pid, createdAt: now, updatedAt: now, history: [] });
    p.save();
    return p;
  }

  static load(id: string): Project {
    const dir = path.join(config.projectsDir, id);
    const file = path.join(dir, "state.json");
    if (!fs.existsSync(file)) throw new Error(`案件 ${id} が見つかりません（${file}）`);
    return new Project(dir, JSON.parse(fs.readFileSync(file, "utf8")));
  }

  static list(): string[] {
    if (!fs.existsSync(config.projectsDir)) return [];
    return fs.readdirSync(config.projectsDir).filter((d) => fs.existsSync(path.join(config.projectsDir, d, "state.json")));
  }

  log(agent: string, event: string): void {
    this.state.history.push({ at: new Date().toISOString(), agent, event });
    console.log(`▶ [${agent}] ${event}`);
    this.save();
  }

  save(): void {
    this.state.updatedAt = new Date().toISOString();
    fs.writeFileSync(path.join(this.dir, "state.json"), JSON.stringify(this.state, null, 2));
  }

  /** 成果物ファイルを書き出し、相対パスを返す */
  write(relPath: string, content: string | object): string {
    const file = path.join(this.dir, relPath);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof content === "string" ? content : JSON.stringify(content, null, 2));
    return relPath;
  }

  get gateOpen(): boolean {
    return this.state.wf2Decision?.approved === true;
  }

  /** MANGA00 に渡す現状サマリー */
  summary(): string {
    const s = this.state;
    const mark = (v: unknown) => (v ? "✅" : "⬜");
    const dec = (d?: Decision) => (d ? (d.approved ? `✅ 承認（${d.comment || "コメントなし"}）` : `❌ 差し戻し（${d.comment}）`) : "⬜ 未判断");
    return [
      `案件ID: ${s.id}`,
      `${mark(s.brief)} INPUT00 顧客情報${s.brief ? `（${s.brief.client.companyName} / 不足項目 ${s.brief.missingItems.length}件）` : ""}`,
      `${mark(s.storyPlan)} STORY01 企画${s.storyPlan ? `「${s.storyPlan.title}」` : ""}`,
      `${mark(s.name)} STORY02 ネーム${s.name ? `（${s.name.pages.length}ページ）` : ""}`,
      `${mark(s.storyQc?.passed)} STORY03 品質チェック${s.storyQc ? `（${s.storyQc.score}点 / ${s.storyQc.passed ? "合格" : "要修正"}）` : ""}`,
      `${mark(s.visualSample)} VISUAL サンプル（提案用1〜2点）`,
      `${mark(s.proposal)} WF1 営業提案書`,
      `   WF1 結果: ${dec(s.wf1Decision)}`,
      `${mark(s.approvalDoc)} WF2 稟議承認書`,
      `   WF2 GATE: ${dec(s.wf2Decision)}${this.gateOpen ? "" : " → VISUAL本制作・CSPは着手禁止"}`,
      `${mark(s.visual)} VISUAL01〜03 本制作`,
      `${mark(s.csp)} CSP01〜03 統合${s.csp ? `（未解決 ${s.csp.issues.length}件）` : ""}`,
    ].join("\n");
  }
}
