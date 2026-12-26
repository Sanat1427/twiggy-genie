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
const coolDown = new Map<string, number>();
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
          process.env.GROQ_MODEL || "openai/gpt-oss-120b",
        ),
    },
  ];
  const attempts: string[] = [];
  const usage: {
    provider: string;
    model: string;
    input: number;
    output: number;
  }[] = [];
  const failures: string[] = [];
  const metrics = () => ({
    attempts,
    usage,
    failures,
    tokens: usage.reduce((sum, x) => sum + x.input + x.output, 0),
  });
  for (const provider of providers) {
    if (!provider.key) continue;
    if ((coolDown.get(provider.label) ?? 0) > Date.now()) {
      failures.push(provider.label + ":cooldown");
      continue;
    }
    attempts.push(provider.label);
    try {
      const model = provider.model();
      const response = await generateText({
        model,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(9000),
        system:
          "Interpret food requests in English or Hinglish. Call interpret once. Query is just a short dish or cuisine name, omit for generic meals. Allergens are exclusions. Use clarify for requests with no dish, cuisine or constraints. Diet, allergy or price constraints alone are sufficient for search. Do not infer an allergen from a dish name. Omit query for generic lunch, dinner, dessert, dietary and budget requests. Never approve a purchase. Use order for requests to add or order, search for browsing. Spicy means 4+, mild means 1-2.",
        prompt: JSON.stringify({ previous: context, current: text }),
        tools: {
          interpret: tool({
            description: "Extract food preferences for the commerce tools",
            inputSchema: plan,
          }),
        },
        toolChoice: "required",
      });
      usage.push({
        provider: provider.label,
        model: model.modelId,
        input: response.usage.inputTokens ?? 0,
        output: response.usage.outputTokens ?? 0,
      });
      const parsed = plan.safeParse(response.toolCalls[0]?.input);
      if (parsed.success)
        return {
          intent: parsed.data,
          provider: provider.label,
          ...metrics(),
        };
      failures.push(provider.label + ":invalid_response");
    } catch (e: any) {
      if (e.statusCode === 429 || e.statusCode >= 500)
        coolDown.set(
          provider.label,
          Date.now() +
            Math.min(
              60,
              Math.max(3, Number(e.responseHeaders?.["retry-after"]) || 5),
            ) *
              1000,
        );
      failures.push(provider.label + ":" + (e.statusCode ?? "unavailable"));
    }
  }
  return {
    intent: {} as Partial<z.infer<typeof plan>>,
    provider: "Guided",
    ...metrics(),
  };
}
