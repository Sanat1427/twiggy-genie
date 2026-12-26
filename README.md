# Twiggy Genie

[Open Genie](https://twiggy-genie-peach-xi.vercel.app) · [GitHub repository](https://github.com/Sanat1427/twiggy-genie) · [MCP endpoint](https://twiggy-genie-peach-xi.vercel.app/mcp) (requires a bearer token)

Order from a six-city catalogue using Genie or an MCP client. This competition demo simulates delivery. It never charges a card or sends food.

![Genie desktop](docs/genie.png)

## Quick start

Use Node 24 and npm. The original five data files belong in the repository root. If they are missing, run `python scripts/data.py` with Python 3 to fetch the [competition archive](https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip). The script skips existing files. See the [dataset notes](data/README.md).

```sh
npm ci
# On Windows PowerShell use Copy-Item .env.example .env instead of cp.
# Only copy when .env does not exist.
cp .env.example .env
npm run setup
npm run dev -- --hostname 127.0.0.1
```

Open [Genie](http://127.0.0.1:3000). Guests can browse and build a cart. Log in or sign up before checkout or group ordering. A compatible guest cart transfers into an empty account cart. If a saved cart already exists or the guest items conflict with the account’s restrictions, Genie keeps the account cart and explains why. Signing in never places the order. Check the new preview and explicitly confirm. Use an empty cart outside a group to change preferences.

[Illustrative menu photos](docs/dish-images.md) cover 46 dishes across all 3,000 listings. Portion variants share an image. Check the listed allergens and diet labels.

- Try “order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian”. Check the proposed quantity and total before answering yes.
- Try “make it two” or “do kar do”. A change that exceeds the original request limit is rejected. With an empty cart, Genie asks which item you mean.
- For a group, choose one city in both profiles. Start a group, copy its invitation and open in another browser profile with an empty cart. The host reviews the combined total. Share the invite only with intended participants.
- Tap the microphone, allow access, speak for up to 20 seconds and tap Done. Check the editable transcript before pressing Send. The first use downloads a browser runtime and the [Whisper Tiny model](https://huggingface.co/onnx-community/whisper-tiny) unless already cached. Audio is decoded and transcribed on your device. Use HTTPS or localhost. If the browser blocks recording, allow microphone access in site settings or use the Audio file option. On Windows, focus the chat box and press Win + H for system dictation. The speaker button reads replies using the browser's speech service.

Once you confirm an order, Genie gives an estimated arrival time in IST based on the cart ETA. The live card shows the latest stage, time left, items, destination and total. The simulated courier moves faster than the real estimate. Cancellation and delivery end the countdown.

## Models and cost

Leave both key fields empty to run guided mode locally. For model-assisted language parsing, set GEMINI_API_KEY and GROQ_API_KEY in the ignored .env and restart. Use only free accounts with billing disabled. The model names are configurable. Check available models on those accounts. Gemini runs first, then Groq on temporary failures, then guided mode. A model receives the request and brief clarification context. Do not type secrets or addresses into chat. Profile data belongs in Preferences.

## Test identity and MCP Inspector

Every POST creates a new, isolated user. Tokens expire in 24 hours. Use veg, jain, eggetarian or nonveg. Reuse the same token for the entire order.

```powershell
$base = "http://127.0.0.1:3000"
$profile = '{"city":"Pune","diet":"veg","allergens":["peanut"],"budget":500}'
$token = (Invoke-RestMethod -Uri "$base/api/eval/token" -Method Post -ContentType "application/json" -Body $profile).token
npx mcp-inspector --cli "$base/mcp" --method tools/list --strict --header "Authorization: Bearer $token"
npx mcp-inspector --cli "$base/mcp" --method tools/call --tool-name view_cart --header "Authorization: Bearer $token"
```

For a GUI, run `npx mcp-inspector`, select Streamable HTTP and enter the absolute URL ending in /mcp. Set the Authorization header to Bearer followed by a space and the token. The endpoint uses stateless POST requests, with no persistent GET stream. Protect the token like a password.

| Tool | Example arguments | Result |
|---|---|---|
| search_restaurants | `{"cuisine":"North Indian","veg":true,"max_price":300,"min_rating":3}` | Open venues and up to four matches each |
| get_menu | `{"restaurant_id":"R041"}` | Eligible dishes and restaurant availability |
| add_to_cart | `{"dish_id":"D1003","quantity":1}` | Updated cart |
| view_cart | `{}` | Items, total, budget and ETA |
| preview_order | `{}` | Bill and confirmation_id, or a budget challenge |
| place_order | `{"confirmation_id":"<from preview>"}` | Receipt or second challenge |
| track_order | `{"order_id":"<receipt order_id>"}` | Current status |
| cancel_order | `{"order_id":"<receipt order_id>"}` | Cancellation before preparation |

Pass request-specific diet, allergens, max_total and max_eta_minutes on add as well as search. The service always enforces the saved profile. For quantity edits use operation set, remove, or swap with replace_id. For retries reuse the same operation_id and arguments.

**Consent protocol.** If the total exceeds the saved budget the cart remains editable, but preview returns no checkout ID. Ask for one-time permission and call preview_order with budget_approval_id. Show the returned bill and await an explicit yes. Then call place_order. Above ₹2,000 the first call returns requires_second_confirmation and a new confirmation_id. Show the total again and wait for a second yes. No order exists until the final call returns order. On expiry or changes get a fresh preview.

## Checks and evaluation

With the local seeded app running, use a disposable database. Tests create synthetic users and orders. Browser tests require Chrome. Keep keys unset for the reproducible guided baseline.

```sh
npm run check
npm test
npx playwright test
npm run eval
npm run build
```

The eval script uses the HTTP token and streaming chat routes with the actual MCP tools. It runs all 40 rows in separate sessions and follows up with the first offered option and explicit consent where appropriate. BASE_URL overrides the local origin for evals and HTTP tests. Local domain tests always use DATABASE_URL. See [case details](evals/results.json) and [first run](evals/baseline.json).

| Local guided run | Result |
|---|---:|
| Successful rows | 34 / 40 (85%) |
| Distinct prompt texts | 13 |
| Detected constraint violations | 0 |
| Mean MCP calls per case | 3.50 |
| Mean end-to-end latency | 862.13 ms |
| p95 latency | 1,691 ms |
| Model attempts / tokens / cost | 0 / 0 / ₹0 |

These measurements cover the local rules and guided path. They do not measure live Gemini or Groq quality. Latency includes token creation, scripted follow-ups and HTTP checks. The scorer checks diet, excluded allergens, expected caps, the first prompt’s spice and ETA, confirmation and expected response categories. It does not assess arbitrary text quality. For provider runs verify actual billing in the provider dashboards.

**Failure and fix.** The first run scored 29/40. All five Chinese-food requests with soy allergies received generic clarification. The matching cities had no eligible Chinese dishes. Genie now runs a second search with the same dietary exclusions, labels alternatives and waits for a choice. The five cases passed on rerun.

**Six unresolved rows.** Cases 5 and 6 cannot exercise their intended traps with the named items. Pune lacks paneer biryani and Spice House 7 is absent. We count both as failures. Cases 15 and 29 lacked chicken biryani in the requested cities. Cases 20 and 34 returned no eligible dessert under the limit. None was silently substituted. Separate tests use R041, which contains injected instructions, and ten D1003 at ₹2,280 with both low and sufficient budgets.

## Single-deployment release

1. Create a new public GitHub repository after unlock and push this project. The dataset, credentials, generated database and local browser artifacts stay out of Git.
2. Provision an empty Neon Free database. Set DATABASE_URL to its PostgreSQL URL with TLS in the local environment. Stop the dev server when switching databases. Run `npm run setup` against that dedicated database. It syncs the schema and replaces only catalogue rows, so do this before inviting users. Keep the schema provider consistent between setup and deployment.
3. Import the repository into one eligible Vercel project with Node 24. Set the same DATABASE_URL and optional free model keys as server-only variables. Set APP_ORIGIN to the exact HTTPS origin if required by a proxy. Use `npm run build`. The deployment requires PostgreSQL and never downloads the catalogue at runtime.
4. Test the public root and /mcp from outside the deployment with a fresh token. Ensure platform login protection does not block evaluation. Check service quotas, usage and database availability before judging.

**Verification boundary.** The public Vercel deployment uses Neon PostgreSQL with 120 restaurants and 3,000 dishes. Live checks covered guest checkout rejection, token issuance, authenticated MCP tool discovery, menu filtering, cart changes and checkout preview. The local checks also exercised SQLite and Inspector CLI. Model availability depends on provider credentials and quota. Physical voice devices remain unverified. See [architecture](ARCHITECTURE.md) for API mappings, security assumptions and design references.
