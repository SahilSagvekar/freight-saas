/**
 * One small door to an AI model, used to read carrier rate sheets. Anthropic (Claude), OpenAI or Google (Gemini),
 * chosen by AI_PROVIDER or by whichever key is set. Plain fetch, no SDK. Nothing here runs unless a key is set.
 */
export type AiProvider = "anthropic" | "openai" | "gemini";
export type AiFile = { mimeType: string; base64: string };

export class AiError extends Error {}

export function aiProvider(): AiProvider | null {
  const forced = process.env.AI_PROVIDER?.toLowerCase();
  if (forced === "anthropic" && process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (forced === "openai" && process.env.OPENAI_API_KEY) return "openai";
  if (forced === "gemini" && process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.ANTHROPIC_API_KEY) return "anthropic";
  if (process.env.OPENAI_API_KEY) return "openai";
  if (process.env.GEMINI_API_KEY) return "gemini";
  return null;
}

export const aiConfigured = () => aiProvider() !== null;

const TIMEOUT_MS = 120_000;

async function post(url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS) });
  const text = await res.text();
  if (!res.ok) {
    // Error bodies from both providers are JSON with a message; never include the request (it holds the key header only, but be safe).
    let message = text.slice(0, 300);
    try {
      const j = JSON.parse(text) as { error?: { message?: string } };
      message = j.error?.message ?? message;
    } catch {
      /* keep raw */
    }
    throw new AiError(`The AI service refused the request (${res.status}): ${message}`);
  }
  try {
    return JSON.parse(text);
  } catch {
    throw new AiError("The AI service sent back something unreadable.");
  }
}

/**
 * Asks the model to fill `schema` from the instructions, the text and (optionally) one file such as a PDF.
 * Returns the parsed JSON object. Throws AiError with a message fit to show staff.
 */
export async function extractJson(opts: { instructions: string; text?: string; file?: AiFile; schema: object }): Promise<unknown> {
  const provider = aiProvider();
  if (!provider) throw new AiError("AI reading isn't set up on this server. Ask your provider to add ANTHROPIC_API_KEY, OPENAI_API_KEY or GEMINI_API_KEY, or use the CSV template.");

  if (provider === "anthropic") {
    const content: unknown[] = [];
    if (opts.file) content.push(opts.file.mimeType === "application/pdf" ? { type: "document", source: { type: "base64", media_type: "application/pdf", data: opts.file.base64 } } : { type: "image", source: { type: "base64", media_type: opts.file.mimeType, data: opts.file.base64 } });
    content.push({ type: "text", text: `${opts.text ? `Sheet contents:\n\n${opts.text}\n\n` : ""}Extract the data and call the save tool.` });
    const json = (await post(
      "https://api.anthropic.com/v1/messages",
      { "x-api-key": process.env.ANTHROPIC_API_KEY!, "anthropic-version": "2023-06-01" },
      {
        model: process.env.AI_MODEL || "claude-sonnet-5-5",
        max_tokens: 16_000,
        system: opts.instructions,
        tools: [{ name: "save", description: "Save the extracted data.", input_schema: opts.schema }],
        tool_choice: { type: "tool", name: "save" },
        messages: [{ role: "user", content }],
      },
    )) as { content?: { type: string; input?: unknown }[]; stop_reason?: string };
    const call = json.content?.find((c) => c.type === "tool_use");
    if (!call?.input) throw new AiError(json.stop_reason === "max_tokens" ? "The sheet is too big to read in one go. Split it into smaller files." : "The AI didn't return any rates.");
    return call.input;
  }

  if (provider === "openai") {
    const content: unknown[] = [];
    if (opts.file) {
      const url = `data:${opts.file.mimeType};base64,${opts.file.base64}`;
      content.push(opts.file.mimeType === "application/pdf" ? { type: "file", file: { filename: "sheet.pdf", file_data: url } } : { type: "image_url", image_url: { url } });
    }
    content.push({ type: "text", text: `${opts.text ? `Sheet contents:\n\n${opts.text}\n\n` : ""}Answer with JSON matching this schema:\n${JSON.stringify(opts.schema)}` });
    const json = (await post(
      "https://api.openai.com/v1/chat/completions",
      { authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
      {
        model: process.env.AI_MODEL || "gpt-4.1",
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: `${opts.instructions}\n\nReply with a single JSON object.` },
          { role: "user", content },
        ],
      },
    )) as { choices?: { message?: { content?: string }; finish_reason?: string }[] };
    const out = json.choices?.[0]?.message?.content ?? "";
    if (!out) throw new AiError(json.choices?.[0]?.finish_reason === "length" ? "The sheet is too big to read in one go. Split it into smaller files." : "The AI didn't return any rates.");
    try {
      return JSON.parse(out);
    } catch {
      throw new AiError("The AI's answer wasn't valid JSON. Try again, or use the CSV template.");
    }
  }

  const parts: unknown[] = [];
  if (opts.file) parts.push({ inline_data: { mime_type: opts.file.mimeType, data: opts.file.base64 } });
  parts.push({ text: `${opts.instructions}\n\nAnswer with JSON matching this schema:\n${JSON.stringify(opts.schema)}\n\n${opts.text ? `Sheet contents:\n\n${opts.text}` : ""}` });
  const model = process.env.AI_MODEL || "gemini-2.5-flash";
  const json = (await post(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    { "x-goog-api-key": process.env.GEMINI_API_KEY! },
    { contents: [{ role: "user", parts }], generationConfig: { responseMimeType: "application/json", temperature: 0 } },
  )) as { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[] };
  const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  if (!text) throw new AiError(json.candidates?.[0]?.finishReason === "MAX_TOKENS" ? "The sheet is too big to read in one go. Split it into smaller files." : "The AI didn't return any rates.");
  try {
    return JSON.parse(text);
  } catch {
    throw new AiError("The AI's answer wasn't valid JSON. Try again, or use the CSV template.");
  }
}
