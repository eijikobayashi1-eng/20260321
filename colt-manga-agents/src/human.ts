/**
 * 人間（大野社長・コルトスタッフ）への問い合わせ。
 * --yes（COLT_AUTO_APPROVE=1）のときは確認をスキップして承認扱いにする（デモ用）。
 */
import readline from "readline/promises";
import { stdin, stdout } from "process";

export const human = {
  autoApprove: process.env.COLT_AUTO_APPROVE === "1",

  async ask(question: string, fallback = ""): Promise<string> {
    if (this.autoApprove || !stdin.isTTY) {
      console.log(`❓ ${question}\n   → （自動）${fallback || "回答なし"}`);
      return fallback;
    }
    const rl = readline.createInterface({ input: stdin, output: stdout });
    try {
      return (await rl.question(`❓ ${question}\n> `)).trim();
    } finally {
      rl.close();
    }
  },

  async decide(title: string, okLabel: string, ngLabel: string): Promise<{ approved: boolean; comment: string }> {
    console.log(`\n━━━━ 👤 人間の判断が必要です：${title} ━━━━`);
    const a = await this.ask(`[y] ${okLabel}  /  [n] ${ngLabel}`, "y");
    const approved = !a.toLowerCase().startsWith("n");
    const comment = await this.ask(
      approved ? "コメント（任意・Enterでスキップ）" : "差し戻し理由・修正指示を入力してください",
      approved ? "" : "（自動）",
    );
    return { approved, comment };
  },
};
