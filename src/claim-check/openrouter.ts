/**
 * OpenRouter chat completions for Claim Check's text-only steps (speakers,
 * claim extraction, checks), used when OPENROUTER_API_KEY is set. The model
 * is CLAIM_CHECK_MODEL. Checks add OpenRouter's web search plugin, which
 * stands in for Gemini's Google Search grounding.
 */

import { z } from "zod";

const ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_MODEL = "deepseek/deepseek-v4.1-flash-1017";
const WEB_RESULTS = 5;

export function useOpenRouter(): boolean {
  return Boolean(process.env.OPENROUTER_API_KEY);
}

/** The independent second checker; a different lab from the first. */
export function verifyModel(): string {
  return process.env.CLAIM_VERIFY_MODEL || "z-ai/glm-5.3";
}

export function openRouterModel(): string {
  return process.env.CLAIM_CHECK_MODEL || DEFAULT_MODEL;
}

const ResponseSchema = z.object({
  choices: z
    .array(
      z.object({
        message: z.object({
          content: z.string().nullable(),
          annotations: z
            .array(
              z.object({
                type: z.string(),
                url_citation: z
                  .object({ url: z.string(), title: z.string().optional() })
                  .optional(),
              }),
            )
            .optional(),
        }),
      }),
    )
    .min(1),
});

export interface Completion {
  text: string;
  citations: { title: string; uri: string }[];
}

export async function complete(
  prompt: string,
  options: { jsonSchema?: unknown; webSearch?: boolean; model?: string } = {},
): Promise<Completion> {
  const body: Record<string, unknown> = {
    model: options.model ?? openRouterModel(),
    messages: [{ role: "user", content: prompt }],
  };
  if (options.jsonSchema) {
    body.response_format = {
      type: "json_schema",
      json_schema: {
        name: "result",
        strict: false,
        schema: options.jsonSchema,
      },
    };
  }
  if (options.webSearch) {
    body.plugins = [{ id: "web", max_results: WEB_RESULTS }];
  }

  const response = await fetch(ENDPOINT, {
    method: "POST",
    headers: {
      authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
      "content-type": "application/json",
      "x-title": "dod-db Claim Check",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(180_000),
  });
  if (!response.ok) {
    throw new Error(
      `OpenRouter ${response.status}: ${(await response.text()).slice(0, 400)}`,
    );
  }
  const message = ResponseSchema.parse(await response.json()).choices[0]!
    .message;
  if (!message.content) throw new Error("Empty response");
  const citations = (message.annotations ?? []).flatMap(a =>
    a.url_citation
      ? [
          {
            title: a.url_citation.title ?? a.url_citation.url,
            uri: a.url_citation.url,
          },
        ]
      : [],
  );
  return { text: message.content, citations };
}
