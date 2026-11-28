# コルト 漫画制作AIエージェントチーム

「コルト AIエージェントエコシステム 体系図（2026-09-23版）」を実際に動くプログラムにしたものです。
営業の打合せメモを渡すと、**MANGA00（オーケストレーター）** が各チームのエージェントを順に起動し、顧客情報の整理からネーム・提案書・稟議書・画像生成プロンプト・CSP用のコマ割りデータまで作ります。

```
👤 大野社長＋コルトスタッフ（承認・判断）
        │
📥 INPUT00 ──→ 🧭 MANGA00（司令塔）
 Step 0             │
   ┌────────────────┼────────────────┬──────────────┐
📚 STORY01〜03   📋 WF1 営業提案書   🎨 VISUAL01〜03  ⚙️ CSP01〜03
 (先行起動)        WF2 稟議承認書      ↑               ↑
                    └── GATE（承認前は着手禁止）─┘
```

## エージェント一覧

| ID | 役割 | 実装 | 出力（`projects/<案件ID>/`） |
|---|---|---|---|
| MANGA00 | 司令塔。状況を見て次のエージェントを選ぶ | Claude＋ツール呼び出し | `MANGA00_report.md` |
| INPUT00 | 顧客情報の6項目を整理し、不足は人に質問 | Claude（構造化出力） | `00_input/client_brief.md` |
| STORY01 | 企画・キャラクター・プロット | Claude | `01_story/plan.md` |
| STORY02 | ネーム・コマ割り・セリフ（全ページ） | Claude | `01_story/name.md` |
| STORY03 | 品質チェック。不合格なら STORY02 へ自動差し戻し | Claude | `01_story/qc.json` |
| PROP01 (WF1) | 営業提案書 | Claude | `02_approval/WF1_営業提案書.md` |
| PROP02 (WF2) | 稟議承認書。「TBD・未定」等をコードで検査し、見つかれば自動で書き直す | Claude＋検査 | `02_approval/WF2_稟議承認書.md` |
| VISUAL01〜03 | キャラ・背景の画像生成プロンプト、CSPでの仕上げ指示 | Claude | `03_visual/プロンプトシート.md` |
| CSP01〜03 | コマ枠・フキダシの座標計算、ネームのプレビュー、最終チェック | プログラム | `04_csp/index.html`, `layout.json`, `final_report.md` |

### 体系図のルールはプログラムで守らせています
- **Step 0**：INPUT00 が終わるまで、ほかのチームは動けません。
- **WF2 GATE**：人が「社内承認」を記録するまで、VISUAL本制作とCSPは実行できません（エラーで止まります）。
- 受注するか、承認するかは**必ず人が判断**します（MANGA00が確認を求めてきます）。
- 承認前に作れるのは提案用のサンプル（主要キャラ1〜2名）だけです。MANGA00 は「サンプルを作ってから提案に入れる」かどうかも判断します。

## 使い方

```bash
cd colt-manga-agents
npm install
```

**まずはAPIを使わずに全工程を試す（デモ）**
```bash
npm run demo
```
→ `projects/demo-…/04_csp/index.html` をブラウザで開くと、ネームのプレビュー（右→左に読む）が見られます。

**本番（Claude APIを使う）**
```bash
export ANTHROPIC_API_KEY=sk-ant-...
npm run manga -- new examples/sample_input.md        # MANGA00 に全部任せる
npm run manga -- status <案件ID>                     # 進捗確認
npm run manga -- run <案件ID> "WF2の差し戻し対応をして"   # 続きを指示して再開
npm run manga -- pipeline examples/sample_input.md   # 判断なしで標準の順番どおりに実行
npm run manga -- step PROP02 <案件ID>                # エージェントを1つだけ実行
```
途中で「受注しましたか？」「稟議は通りましたか？」とターミナルで質問されます。`y`/`n` と、差し戻しの場合はその理由を入力してください。理由はそのまま修正指示としてエージェントに渡ります。

## コルトのノウハウを育てる（REASON 03）
`knowledge/` フォルダのMarkdownは、**全エージェントが毎回読み込む共通ルール**です。
- `colt-style.md` … 画風・コマ割り・禁止事項などのスタイルガイド
- `corrections.md` … プロが直した理由を1行ずつ追記していく場所

プログラムを触らなくても、ここを書き換えるだけでエージェントの出力が変わります。

## 設定（使用AIはすべて仮設定）
| 環境変数 | 既定値 | 説明 |
|---|---|---|
| `COLT_MODEL` | `claude-sonnet-5-5` | 各エージェントのモデル（体系図の「Claude（Sonnet）」） |
| `COLT_MODEL_MANGA00` | `COLT_MODEL` と同じ | MANGA00 だけ変える場合（例：`claude-opus-5-5`） |
| `COLT_PROJECTS_DIR` | `./projects` | 成果物の保存先 |
| `COLT_MOCK` | なし | `1` でAPIを使わない |
| `COLT_AUTO_APPROVE` | なし | `1` で人の確認をすべて「承認」にする（デモ用） |

## 今後の拡張ポイント
- **画像の自動生成**：Anifusion・Midjourney・CSPは、外部から呼び出せる公開APIが確認できなかったため、現在は「コピーして使えるプロンプトシート」までの出力です。使うツールが決まり、APIが使えるようになれば `src/agents/visual.ts` に組み込めます。
- **CSPへの取り込み**：`04_csp/layout.json` には、コマ枠とフキダシの位置（mm単位、B5原稿）が入っています。CSPのマクロやスクリプトで読み込む部分は、使うCSPのバージョンが決まってから作ります。
- **作業ログ**：各案件の `state.json` の `history` に、どのエージェントや人が何をしたかが時系列で残ります。
