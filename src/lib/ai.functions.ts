import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const translateText = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) =>
    z
      .object({
        text: z.string().trim().min(1).max(2000),
        targetLang: z.string().trim().min(2).max(10),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const key = process.env["LOVABLE_API_KEY"];
    if (!key) return { text: null, error: "TRANSLATE_UNAVAILABLE" };

    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Lovable-API-Key": key,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          {
            role: "system",
            content:
              "You are a translator. Translate the user's text to the requested BCP-47 target language. Preserve @mentions (like @ABC123), #hashtags and URLs exactly. Return ONLY the translated text, no quotes, no notes.",
          },
          {
            role: "user",
            content: `Target language: ${data.targetLang}\n\nText:\n${data.text}`,
          },
        ],
      }),
    });

    if (res.status === 429) return { text: null, error: "TRANSLATE_RATE_LIMIT" };
    if (res.status === 402) return { text: null, error: "TRANSLATE_NO_CREDITS" };
    if (!res.ok) {
      console.error("translate gateway error", res.status, await res.text().catch(() => ""));
      return { text: null, error: "TRANSLATE_FAILED" };
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const out = json.choices?.[0]?.message?.content?.trim();
    if (!out) return { text: null, error: "TRANSLATE_FAILED" };
    return { text: out, error: null };
  });
