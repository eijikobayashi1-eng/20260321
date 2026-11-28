/**
 * CSP統合チーム
 *  CSP01 コマ割り作成       … ネーム → B5原稿のコマ枠座標（mm）を自動計算
 *  CSP02 セリフ・フキダシ配置 … 日本式の読み順（右→左・上→下）で縦書きフキダシを自動配置
 *  CSP03 CSP最終出力管理    … ページ数・文字量・はみ出し等を検査し、最終レポートを出力
 *
 * 出力:
 *  04_csp/layout.json  … CSPマクロ／スクリプトで読み込むためのコマ枠・フキダシ座標データ
 *  04_csp/page_XX.svg  … ページごとのネームプレビュー（ブラウザで表示可）
 *  04_csp/index.html   … 全ページの一覧ビューア
 *  04_csp/final_report.md
 */
import type { Project } from "../project";
import type { Dialogue, Name, Panel } from "../schemas";

// B5 漫画原稿（mm）
const PAGE = { w: 182, h: 257 };
const FRAME = { x: 16, y: 18, w: 150, h: 220 }; // 基本枠
const GUTTER_X = 2; // 左右のコマ間
const GUTTER_Y = 5; // 上下のコマ間
const FONT = 3.4; // セリフ文字サイズ(mm)
const COL_CHARS = 10; // 縦書き1行の最大文字数
const BALLOON_MAX_CHARS = 25; // スタイルガイド：1フキダシ25字以内

export interface Rect { x: number; y: number; w: number; h: number }
export interface BalloonLayout extends Rect { dialogue: Dialogue; columns: string[] }
export interface PanelLayout { panelNumber: number; frame: Rect; balloons: BalloonLayout[]; panel: Panel }
export interface PageLayout { pageNumber: number; panels: PanelLayout[] }

// ── CSP01: コマ割り ─────────────────────────────────────────────
const WIDTH = { large: 1, medium: 0.5, small: 0.5 } as const;

export function layoutPage(panels: Panel[]): Rect[] {
  // 読み順にコマを行へ詰める（大ゴマは1行占有）
  const rows: Panel[][] = [];
  let cur: Panel[] = [];
  let used = 0;
  for (const p of panels) {
    const w = WIDTH[p.size];
    if (cur.length && used + w > 1.001) { rows.push(cur); cur = []; used = 0; }
    cur.push(p); used += w;
  }
  if (cur.length) rows.push(cur);

  const weight = (row: Panel[]) => (row.some((p) => p.size === "large") ? 1.6 : row.every((p) => p.size === "small") ? 0.8 : 1);
  const total = rows.reduce((a, r) => a + weight(r), 0);
  const usableH = FRAME.h - GUTTER_Y * (rows.length - 1);

  const rects: Rect[] = [];
  let y = FRAME.y;
  for (const row of rows) {
    const h = (usableH * weight(row)) / total;
    const sum = row.reduce((a, p) => a + WIDTH[p.size], 0);
    const usableW = FRAME.w - GUTTER_X * (row.length - 1);
    let right = FRAME.x + FRAME.w; // 右から左へ
    for (const p of row) {
      const w = (usableW * WIDTH[p.size]) / sum;
      rects.push({ x: right - w, y, w, h });
      right -= w + GUTTER_X;
    }
    y += h + GUTTER_Y;
  }
  return rects;
}

// ── CSP02: フキダシ配置 ─────────────────────────────────────────
function splitColumns(text: string): string[] {
  const cols: string[] = [];
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i += COL_CHARS) cols.push(chars.slice(i, i + COL_CHARS).join(""));
  return cols.length ? cols : [""];
}

export function placeBalloons(frame: Rect, dialogues: Dialogue[]): { balloons: BalloonLayout[]; overflow: boolean } {
  const balloons: BalloonLayout[] = [];
  let right = frame.x + frame.w - 2; // コマ右上から左へ並べる
  let top = frame.y + 2;
  let rowBottom = top;
  let overflow = false;
  for (const d of dialogues) {
    const columns = splitColumns(d.text);
    const w = columns.length * FONT * 1.25 + 5;
    const h = Math.min(Array.from(d.text).length, COL_CHARS) * FONT + 7;
    if (right - w < frame.x + 2) { // 1段目が埋まったら下の段へ
      right = frame.x + frame.w - 2;
      top = rowBottom + 2;
    }
    const b = { x: right - w, y: top, w, h, dialogue: d, columns };
    if (b.y + b.h > frame.y + frame.h || b.x < frame.x) overflow = true;
    balloons.push(b);
    rowBottom = Math.max(rowBottom, top + h);
    right -= w + 2;
  }
  return { balloons, overflow };
}

// ── SVG プレビュー ──────────────────────────────────────────────
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function balloonSvg(b: BalloonLayout): string {
  const { kind } = b.dialogue;
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
  let shape: string;
  if (kind === "narration") shape = `<rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" fill="#fff" stroke="#000" stroke-width="0.4"/>`;
  else if (kind === "sfx") shape = "";
  else shape = `<ellipse cx="${cx}" cy="${cy}" rx="${b.w / 2 + 1}" ry="${b.h / 2 + 1}" fill="#fff" stroke="#000" stroke-width="0.4"${kind === "thought" ? ' stroke-dasharray="1.2 0.8"' : ""}/>`;
  const size = kind === "sfx" ? FONT * 1.6 : FONT;
  const weight = kind === "sfx" ? "bold" : "normal";
  const startX = b.x + b.w - 2.5 - FONT / 2;
  const cols = b.columns
    .map((c, i) => `<text x="${(startX - i * FONT * 1.25).toFixed(2)}" y="${(b.y + 3.5).toFixed(2)}" font-size="${size}" font-weight="${weight}" writing-mode="tb" style="writing-mode:vertical-rl" font-family="'Hiragino Mincho ProN','Yu Mincho','Noto Serif JP',serif">${esc(c)}</text>`)
    .join("");
  return shape + cols;
}

export function pageSvg(page: PageLayout, title: string): string {
  const panels = page.panels
    .map((p) => {
      const f = p.frame;
      const desc = `${p.panel.shot}｜${p.panel.description}`;
      return [
        `<rect x="${f.x.toFixed(2)}" y="${f.y.toFixed(2)}" width="${f.w.toFixed(2)}" height="${f.h.toFixed(2)}" fill="#fff" stroke="#000" stroke-width="0.8"/>`,
        `<text x="${(f.x + 1.5).toFixed(2)}" y="${(f.y + 4).toFixed(2)}" font-size="3" fill="#C2410C" font-weight="bold">${p.panelNumber}</text>`,
        `<foreignObject x="${(f.x + 1.5).toFixed(2)}" y="${(f.y + f.h - 14).toFixed(2)}" width="${(f.w - 3).toFixed(2)}" height="13"><div xmlns="http://www.w3.org/1999/xhtml" style="font-size:2.2px;line-height:1.35;color:#888;font-family:sans-serif;overflow:hidden;height:13px">${esc(desc)}</div></foreignObject>`,
        ...p.balloons.map(balloonSvg),
      ].join("\n");
    })
    .join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${PAGE.w} ${PAGE.h}" width="${PAGE.w * 3}" height="${PAGE.h * 3}">
<rect width="${PAGE.w}" height="${PAGE.h}" fill="#f6f6f6"/>
<rect x="${FRAME.x}" y="${FRAME.y}" width="${FRAME.w}" height="${FRAME.h}" fill="none" stroke="#9ec5fe" stroke-width="0.3" stroke-dasharray="2 1"/>
<text x="${PAGE.w / 2}" y="${PAGE.h - 7}" font-size="3.5" text-anchor="middle" fill="#666">${esc(title)} — P${page.pageNumber}</text>
${panels}
</svg>`;
}

function indexHtml(title: string, pages: number[]): string {
  const imgs = [...pages].reverse() // 右綴じ：右ページから
    .map((n) => `<figure><img src="page_${String(n).padStart(2, "0")}.svg" alt="P${n}"><figcaption>P${n}</figcaption></figure>`)
    .join("\n");
  return `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} ネーム</title>
<style>body{margin:0;padding:16px;background:#e5e7eb;font-family:sans-serif}h1{font-size:18px;color:#1A3D7C}
.pages{display:flex;flex-wrap:wrap;flex-direction:row-reverse;gap:12px;justify-content:center}
figure{margin:0;background:#fff;padding:6px;box-shadow:0 1px 4px #0002}img{width:min(360px,90vw);display:block}figcaption{text-align:center;font-size:12px;color:#555}</style>
</head><body><h1>${esc(title)} — CSP統合チーム ネームプレビュー（右→左に読む）</h1><div class="pages">${imgs}</div></body></html>`;
}

// ── CSP01→02→03 実行 ───────────────────────────────────────────
export function buildLayout(name: Name): { pages: PageLayout[]; overflows: string[] } {
  const overflows: string[] = [];
  const pages = name.pages.map((pg) => {
    const rects = layoutPage(pg.panels);
    return {
      pageNumber: pg.pageNumber,
      panels: pg.panels.map((panel, i) => {
        const { balloons, overflow } = placeBalloons(rects[i], panel.dialogues);
        if (overflow) overflows.push(`P${pg.pageNumber}-コマ${panel.panelNumber}: フキダシがコマからはみ出します（セリフを減らすかコマを大きく）`);
        return { panelNumber: panel.panelNumber, frame: rects[i], balloons, panel };
      }),
    };
  });
  return { pages, overflows };
}

export async function runCsp(project: Project) {
  const s = project.state;
  if (!project.gateOpen) throw new Error("【GATE】WF2承認前のため、CSP統合には着手できません。");
  if (!s.name || !s.storyPlan) throw new Error("ネームがありません");
  const title = s.storyPlan.title;

  project.log("CSP01", "コマ割り（コマ枠座標）を計算");
  project.log("CSP02", "セリフ・フキダシを配置");
  const { pages, overflows } = buildLayout(s.name);

  project.write(
    "04_csp/layout.json",
    {
      unit: "mm",
      paper: { name: "B5", ...PAGE },
      baseFrame: FRAME,
      readingOrder: "right-to-left",
      pages: pages.map((p) => ({
        page: p.pageNumber,
        panels: p.panels.map((x) => ({
          panel: x.panelNumber,
          frame: x.frame,
          shot: x.panel.shot,
          description: x.panel.description,
          balloons: x.balloons.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h, kind: b.dialogue.kind, speaker: b.dialogue.speaker, text: b.dialogue.text })),
        })),
      })),
    },
  );
  for (const p of pages) project.write(`04_csp/page_${String(p.pageNumber).padStart(2, "0")}.svg`, pageSvg(p, title));
  project.write("04_csp/index.html", indexHtml(title, pages.map((p) => p.pageNumber)));

  project.log("CSP03", "最終品質チェック");
  const issues = [...overflows];
  const expected = s.brief?.budgetSchedule.pages;
  if (expected && expected !== pages.length) issues.push(`ページ数が顧客指定（${expected}P）と違います: ${pages.length}P`);
  pages.forEach((p, i) => {
    if (p.pageNumber !== i + 1) issues.push(`ページ番号が連番ではありません: ${p.pageNumber}`);
    if (p.panels.length === 0) issues.push(`P${p.pageNumber}: コマがありません`);
    if (p.panels.length > 8) issues.push(`P${p.pageNumber}: コマ数が多すぎます（${p.panels.length}）`);
    for (const x of p.panels)
      for (const b of x.balloons)
        if (b.dialogue.kind !== "sfx" && Array.from(b.dialogue.text).length > BALLOON_MAX_CHARS)
          issues.push(`P${p.pageNumber}-コマ${x.panelNumber}: 1フキダシ${BALLOON_MAX_CHARS}字超（${Array.from(b.dialogue.text).length}字）「${b.dialogue.text.slice(0, 15)}…」`);
  });
  const vChecklist = s.visual
    ? `- キャラ ${s.visual.characters.sheets.length}名・背景 ${s.visual.backgrounds.backgrounds.length}場面・仕上げ指示 ${s.visual.finishing.tasks.length}件（03_visual/プロンプトシート.md）`
    : "- ⚠️ VISUAL本制作の成果物がありません";
  const report = `# CSP最終出力レポート — ${title}

- 作成日時: ${new Date().toLocaleString("ja-JP")}
- ページ数: ${pages.length}P（B5・右綴じ）
- コマ数: ${pages.reduce((a, p) => a + p.panels.length, 0)}
- フキダシ数: ${pages.reduce((a, p) => a + p.panels.reduce((b, x) => b + x.balloons.length, 0), 0)}
${vChecklist}

## 検査結果（CSP03）
${issues.length ? issues.map((x) => `- ❌ ${x}`).join("\n") : "- ✅ 問題なし"}

## 次の作業（スタッフ）
1. 04_csp/index.html でネームプレビューを確認
2. 04_csp/layout.json をCSPのコマ枠・フキダシ作成マクロで読み込み
3. VISUALのプロンプトで生成した画像をコマに配置 → VISUAL03の指示で仕上げ
4. PSDレイヤー構成（枠線／セリフ／キャラ／背景／トーン）を確認して書き出し
`;
  const reportPath = project.write("04_csp/final_report.md", report);
  s.csp = { pages: pages.length, reportPath, issues };
  project.log("CSP03", `完了（未解決 ${issues.length}件）→ 04_csp/index.html / final_report.md`);
  return s.csp;
}
