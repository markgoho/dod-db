/**
 * Model calls for Claim Check: JSON out, with retries. Text prompts go to
 * OpenRouter when OPENROUTER_API_KEY is set; video prompts (a YouTube URL)
 * always go to Gemini, the only model here that can watch one.
 */

import type { ContentListUnion, GenerateContentConfig } from "@google/genai";
import { z } from "zod";
import { ai } from "../ai.js";
import { claimCheckModel } from "../config/models.js";
import { complete, useOpenRouter } from "./openrouter.js";

const ATTEMPTS = 3;

/**
 * Pull a JSON object out of a model's text answer: a fenced ```json block if
 * there is one, else the outermost braces. Used where a tool (Google Search)
 * rules out structured output.
 */
export function extractJson(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/.exec(text);
  const body = fenced?.[1] ?? text;
  const open = body.indexOf("{");
  const close = body.lastIndexOf("}");
  if (open === -1 || close <= open) {
    throw new Error("No JSON object in the model's answer");
  }
  return JSON.parse(body.slice(open, close + 1));
}

async function withRetries<T>(label: string, run: () => Promise<T>) {
  let lastError: unknown;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      return await run();
    } catch (error) {
      lastError = error;
      console.warn(
        `  ⚠️ ${label}: attempt ${attempt} failed: ${String(error).slice(0, 300)}`,
      );
      await Bun.sleep(2000 * attempt);
    }
  }
  throw lastError;
}

/** Structured output: the response must match `schema`. */
export async function generateStructured<T extends z.ZodType>(
  label: string,
  schema: T,
  contents: ContentListUnion,
  config: GenerateContentConfig = {},
): Promise<z.infer<T>> {
  return withRetries(label, async () => {
    if (typeof contents === "string" && useOpenRouter()) {
      const { text } = await complete(contents, {
        jsonSchema: z.toJSONSchema(schema),
      });
      return schema.parse(extractJson(text));
    }
    const response = await ai.models.generateContent({
      model: claimCheckModel,
      contents,
      config: {
        ...config,
        responseMimeType: "application/json",
        responseSchema: z.toJSONSchema(schema),
      },
    });
    if (!response.text) throw new Error("Empty response");
    return schema.parse(JSON.parse(response.text));
  });
}

export interface GroundedResult<T> {
  value: T;
  /** Pages Google Search returned for the answer, as {title, uri}. */
  webSources: { title: string; uri: string }[];
}

/** Google Search grounding, answer parsed from JSON in the text. */
export async function generateGrounded<T extends z.ZodType>(
  label: string,
  schema: T,
  contents: ContentListUnion,
  options: { model?: string } = {},
): Promise<GroundedResult<z.infer<T>>> {
  return withRetries(label, async () => {
    if (typeof contents === "string" && useOpenRouter()) {
      const { text, citations } = await complete(contents, {
        webSearch: true,
        model: options.model,
      });
      return { value: schema.parse(extractJson(text)), webSources: citations };
    }
    const response = await ai.models.generateContent({
      model: claimCheckModel,
      contents,
      config: { tools: [{ googleSearch: {} }] },
    });
    if (!response.text) throw new Error("Empty response");
    const value = schema.parse(extractJson(response.text));
    const chunks =
      response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
    const webSources = chunks.flatMap(chunk =>
      chunk.web?.uri
        ? [{ title: chunk.web.title ?? chunk.web.uri, uri: chunk.web.uri }]
        : [],
    );
    return { value, webSources };
  });
}

/**
 * Grounding links are redirects through Google; follow one hop to get the
 * real page, so the overlay can name a site a viewer can check.
 */
export async function resolveRedirect(uri: string): Promise<string> {
  if (!uri.includes("grounding-api-redirect")) return uri;
  try {
    const response = await fetch(uri, {
      method: "HEAD",
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
    return response.headers.get("location") ?? uri;
  } catch {
    return uri;
  }
}

/** Run `work` over `items`, at most `limit` at a time, keeping order. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  work: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = Array.from({ length: items.length });
  let next = 0;
  async function lane() {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index]!, index);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, lane),
  );
  return results;
}
