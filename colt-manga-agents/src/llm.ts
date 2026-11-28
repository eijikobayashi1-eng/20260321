/**
 * Claude 呼び出しの共通処理。
 *  - 全エージェント共通の知識（knowledge/*.md）をシステムプロンプトに入れ、プロンプトキャッシュを効かせる
 *  - 構造化出力（JSON）とテキスト出力（Markdown資料）の2種類
 *  - 長い出力に備えてストリーミング＋finalMessage()
 *  - 安全分類器で断られた場合はサーバー側フォールバックで別モデルが続行
 */
import fs from "fs";
import path from "path";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { config, FALLBACK_CAPABLE } from "./config";
import { mockJson, mockText } from "./mock";

type Effort = "low" | "medium" | "high" | "xhigh" | "max";

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!client) client = new Anthropic();
  return client;
}

/** knowledge/ 配下の .md を全部つなげる（スタッフが編集する共通ルール） */
export function loadKnowledge(): string {
  if (!fs.existsSync(config.knowledgeDir)) return "";
  return fs
    .readdirSync(config.knowledgeDir)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .map((f) => fs.readFileSync(path.join(config.knowledgeDir, f), "utf8"))
    .join("\n\n---\n\n");
}

export function systemBlocks(agentRole: string): Anthropic.Beta.BetaTextBlockParam[] {
  return [
    {
      type: "text",
      text:
        "あなたはコルト株式会社の漫画制作AIエージェントチームの一員です。" +
        "以下はチーム全員が守る共通ルールです。\n\n" +
        loadKnowledge(),
      // 共通ルールは全エージェントで同一 → キャッシュして2回目以降を安く速く
      cache_control: { type: "ephemeral" },
    },
    { type: "text", text: agentRole },
  ];
}

export function fallbackParams(model: string) {
  return FALLBACK_CAPABLE.has(model)
    ? { betas: ["server-side-fallback-2026-07-01"] as Anthropic.Beta.AnthropicBeta[], fallbacks: "default" as const }
    : {};
}

export interface CallOptions {
  /** ログ・モック用のエージェントID（例: "STORY01"） */
  agent: string;
  role: string;
  user: string;
  effort?: Effort;
  maxTokens?: number;
}

export class AgentError extends Error {}

async function run(opts: CallOptions, format?: ReturnType<typeof betaZodOutputFormat>): Promise<string> {
  const model = config.model;
  const stream = getClient().beta.messages.stream({
    model,
    max_tokens: opts.maxTokens ?? 64000,
    system: systemBlocks(opts.role),
    messages: [{ role: "user", content: opts.user }],
    output_config: { effort: opts.effort ?? "high", ...(format ? { format } : {}) },
    ...fallbackParams(model),
  });
  const msg = await stream.finalMessage();

  if (msg.stop_reason === "refusal") {
    throw new AgentError(`${opts.agent}: Claudeが生成を断りました（${msg.stop_details?.category ?? "不明"}）。入力内容を確認してください。`);
  }
  if (msg.stop_reason === "max_tokens") {
    throw new AgentError(`${opts.agent}: 出力が上限に達して途中で切れました。ページ数を減らすか maxTokens を増やしてください。`);
  }
  const text = msg.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
  const u = msg.usage;
  console.log(
    `   [${opts.agent}] ${msg.model} in=${u.input_tokens} cache_read=${u.cache_read_input_tokens ?? 0} out=${u.output_tokens}`,
  );
  return text;
}

/** JSON（スキーマ準拠）を生成する */
export async function generateJson<T>(opts: CallOptions, schema: z.ZodType<T>): Promise<T> {
  if (config.mock) return schema.parse(mockJson(opts.agent, opts.user));
  const text = await run(opts, betaZodOutputFormat(schema as never));
  return schema.parse(JSON.parse(text));
}

/** Markdownなどのテキスト資料を生成する */
export async function generateText(opts: CallOptions): Promise<string> {
  if (config.mock) return mockText(opts.agent, opts.user);
  return run(opts);
}

export { getClient };
