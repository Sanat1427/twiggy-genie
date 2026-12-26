import { generateText, tool } from "ai";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { z } from "zod";
const plan = z.object({
  action: z.enum(["search", "order", "clarify", "quantity", "swap"]),
  query: z.string().optional(),
  quantity: z.number().int().min(1).max(100).optional(),
  diet: z.enum(["veg", "eggetarian", "jain", "nonveg"]).optional(),
  allergens: z
    .array(
      z.enum([
        "peanut",
        "tree_nut",
        "dairy",
        "gluten",
        "egg",
        "soy",
        "shellfish",
      ]),
    )
    .optional(),
  max_total: z.number().positive().optional(),
  max_eta_minutes: z.number().positive().optional(),
  min_spice: z.number().optional(),
  max_spice: z.number().optional(),
});
export async function understand(text: string, context: string) {
  const providers = [
    {
      label: "Gemini",
      key: process.env.GEMINI_API_KEY,
      model: () =>
        createGoogleGenerativeAI({ apiKey: process.env.GEMINI_API_KEY })(
          process.env.GEMINI_MODEL || "gemini-3.1-flash-lite",
        ),
    },
    {
      label: "Groq",
      key: process.env.GROQ_API_KEY,
      model: () =>
        createGroq({ apiKey: process.env.GROQ_API_KEY })(
          process.env.GROQ_MODEL || "llama-3.3-70b-versatile",
        ),
    },
  ];
  const attempts: string[] = [];
  for (const provider of providers) {
    if (!provider.key) continue;
    attempts.push(provider.label);
    try {
      const response = await generateText({
        model: provider.model(),
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(12000),
        system:
          "Interpret food requests in English or Hinglish. Call interpret once. Query is just a short dish or cuisine name, omit for generic meals. Allergens are exclusions. Vague requests need clarification. Never approve a purchase. Use order for requests to add or order, search for browsing. Spicy means 4+, mild means 1-2.",
        prompt: JSON.stringify({ previous: context, current: text }),
        tools: {
          interpret: tool({
            description: "Extract food preferences for the commerce tools",
            inputSchema: plan,
          }),
        },
        toolChoice: "required",
      });
      const parsed = plan.safeParse(response.toolCalls[0]?.input);
      if (parsed.success)
        return {
          intent: parsed.data,
          provider: provider.label,
          attempts,
          tokens: response.usage.totalTokens || 0,
        };
      break;
    } catch (e: any) {
      if (e.statusCode === 400 || e.statusCode === 403 || e.statusCode === 422)
        break;
    }
  }
  return {
    intent: {} as Partial<z.infer<typeof plan>>,
    provider: "Guided",
    attempts,
    tokens: 0,
  };
}
