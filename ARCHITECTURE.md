# How Twiggy processes an order

One Next.js application exposes an interactive UI, a commerce API and a stateless MCP endpoint. All three use the same database. See [the setup and eval results](README.md).

```mermaid
flowchart TD
  Browser[Genie UI] --> Chat[Streaming chat route]
  Chat --> Parser[Gemini / Groq / guided intent]
  Chat --> Local[SDK in-memory client]
  Local --> Tools[Eight MCP tools]
  Remote[External assistant] --> HTTP[Bearer POST /mcp]
  HTTP --> Tools
  Browser --> API[Commerce routes]
  API --> Handler[Validated tool handler]
  Tools --> Handler
  Handler --> Service[Commerce transaction]
  Service --> DB[(Prisma database)]
  DB --> SSE[Order and cart updates]
  SSE --> Browser
```

## Data model

The [Prisma schema](prisma/base.prisma) defines the following relationships.

| Records | Relationship and purpose |
|---|---|
| User, Token | One user can hold multiple expiring sessions. The user also owns the profile, cart, chat state and version used to detect conflicting edits. |
| Restaurant, Dish | Each dish belongs to one restaurant. The city index narrows searches before menu filtering. |
| GroupCart, User | A user can belong to one active group. Each member keeps a personal cart. The host reviews the combined bill. |
| Preview, Purchase | A user can have multiple expiring previews. A unique preview reference on each purchase prevents two receipts for the same approval. The saved receipt preserves prices and items. |
| Attempt, Rate | Keyed records hold retry results and quota counters. Voice passes use a separate key prefix and are consumed once. |

## Trade-offs

- **One application and two database providers.** The shared schema keeps local SQLite setup simple and lets Vercel use Neon PostgreSQL. SQLite tests cannot reproduce every production concurrency or network condition.
- **JSON cart and receipt fields.** A snapshot makes it straightforward to compare a preview with the current bill and preserve past orders. Reporting across individual line items requires parsing JSON.
- **Stateless MCP and simulated delivery.** Independent authenticated HTTP calls work across serverless instances. Status is calculated from creation time, so a background worker is unnecessary. The displayed courier progress is a simulation.
- **Guided fallback.** Ordering can continue during provider outages, with narrower language coverage. Voice input depends on Groq. Users can still type when transcription is unavailable.

## Ownership and persistence

- [Sessions](src/auth/session.ts) use random opaque tokens with hashed storage and 24-hour expiry. Browser sessions use HttpOnly SameSite cookies. MCP requires bearer authorization. Guest users can browse and edit a personal cart. Commerce rejects both preview and placement without an account or an evaluation identity. Only the evaluation issuer creates reserved eval_ IDs, and these require bearer authentication. After login or signup, the service revalidates the guest cart before transferring it to an empty account cart, retires the guest token and requires a fresh checkout preview. Passwords use salted scrypt. Auth and evaluation routes use minute counters. Before wider public use, add managed abuse protection, cleanup of expired records and account recovery.
- [Schema](prisma/base.prisma) stores profile, cart, current conversational state and immutable receipts as JSON strings inside relational records. User versions protect cart updates. Token, order and approval lookups bind to the authenticated identity. All amounts are integer rupees, as supplied. Catalogue IDs stay unchanged. Local SQLite and hosted PostgreSQL use the same schema template.
- [Seed](scripts/seed.ts) verifies counts and references and drops every restaurant description before persistence. No raw restaurant prose is fed to models. Dish and venue names are rendered as text. Menu labels describe declared allergens only. They cannot predict kitchen cross-contact.
- [Catalogue rules](src/commerce/core.ts) use the profile city, is_open, dietary flags, exclusions and numeric filters. Jain requires both veg and jain_friendly. Eggetarian accepts veg and egg. Nonveg permits every declared type. Search ranks by restaurant rating and dish rating. Travel minutes equal the ceiling of great-circle kilometres times three, assuming 20 km/h. Add the slowest dish prep time. City coordinates are the fallback when no precise position is supplied. An address string alone does not geocode.

## Internal API

| Route | Purpose |
|---|---|
| POST /api/auth/signup, /api/auth/login, /api/auth/logout | Accounts and sessions |
| POST /api/auth/guest, /api/eval/token | Isolated guest cookie or test bearer |
| GET or PATCH /api/profile | Profile with optional lat and lng |
| GET /api/restaurants, /api/restaurants/{id}/menu | Search and eligible menu |
| POST /api/cart/items, GET /api/cart | Modify and read cart |
| POST /api/orders/preview, POST /api/orders | Challenge and placement |
| GET /api/orders, GET /api/orders/{id} | Recent orders and status |
| POST /api/orders/{id}/cancel | Cancel before PREPARING |
| POST /api/group | create, join, revoke or leave |
| POST /api/chat | Newline-delimited tool, text and final result events |
| GET /api/events | Reconnecting server-sent events for status and cart |

## Ask, act and recover

[Genie](src/genie/chat.ts) handles approval words and order operations in code. [Model adapters](src/genie/intent.ts) extract a typed request. A provider never receives a checkout capability or performs a write. Provider failover therefore occurs before mutations. Guided mode supports common requests, menu filters and explicit buttons. It is limited on unfamiliar wording. An ambiguous quantity without a unique target prompts a question. A requested swap revalidates the replacement before changing the cart. Reorder suggestions use the signed-in user's delivered items and recheck today's menu in the delivery city. An affirmative reply to a remembered dish selects it for preview. Only a pending checkout confirmation can place an order. If a requested option is missing, Genie keeps hard constraints and waits for the user to select an alternative. A numeric response to a limit question reruns the prior search without changing the saved profile.

The UI shows compact tool names and streams results. Only the current choice set, clarification context and pending challenge persist across requests. Full transcripts remain in browser memory. Users should preview again after reloading. Voice capture uses getUserMedia and MediaRecorder. Audio is sent through /api/voice/transcribe to Groq. When recording starts, /api/voice/session checks the session if present and reserves user and IP quota in parallel. Each pass is short-lived, single-use, bound to the IP and session, and grants no commerce access. The browser trims silence, normalizes mono audio and packs two 16 kHz samples per byte using lossy IMA ADPCM. After Done the server atomically consumes the pass, validates the size (20 seconds maximum), expands to PCM and builds a WAV for one bounded Groq request. Older authenticated clients can still send PCM with inline quota checks. Server-Timing reports authorization, audio preparation and the Groq round trip separately. These durations exclude browser and network overhead outside the handler. The app does not persist audio. Provider failures leave the draft intact for retry or typing. Only reviewed text enters chat when the user submits. Speech recognition writes to the composer for review. Meal prompts vary by India time.

[External MCP](src/app/mcp/route.ts) creates a per-request SDK server. [Genie's SDK client](src/mcp/local.ts) connects to the same registrations through a linked transport, avoiding an authenticated network loop. [Tool contracts](src/mcp/tools.ts) validate structured results. The guided web controls call the same validated handlers over REST.

## Why confirmation lives in code

[Checkout](src/commerce/service.ts) issues a random challenge with a five-minute lifetime. Its digest, owner, stage and snapshot are stored server-side. The snapshot binds the bill to group membership and cart versions. A budget approval permits a single preview and never changes the profile. An ordinary preview creates the first checkout capability. Above ₹2,000 that capability can only mint a second challenge.

Placement checks eligibility again, consumes the capability conditionally, writes one uniquely linked purchase and clears the affected carts in a serializable transaction. Edits, foreign users, expiration and replay fail. If a client loses the response after placement, check order history before trying again. The server can enforce this sequence. External assistants remain responsible for presenting the bill and obtaining actual human consent.

Group invites use expiring hashed random links. Each user owns their lines. A shared item must satisfy all current members. The host owns the final order, destination and combined budget. Personal profiles are not included in group responses. Group changes invalidate prior previews. Simulated order stages advance every 45 seconds by default, calculated from persisted creation time. Change ORDER_STEP_SECONDS for demonstrations. The order response exposes estimated_delivery_at and eta_seconds based on the original preparation and travel estimate. simulation_seconds is the separate demo clock. Terminal states have no remaining time. Cancellation is terminal. Streams reconnect after short windows, with polling as fallback.

## Design references

[Swiggy MCP](https://github.com/Swiggy/swiggy-mcp-server-manifest) informed dish-first search, [Zomato MCP](https://github.com/Zomato/mcp-server-manifest) informed reorder prompts, [FitOrder](https://github.com/ayushhagarwal/fitorder-swiggy-mcp) informed substitution choices and [Vercel Chatbot](https://github.com/vercel/chatbot) informed inline results. Use [MCP Inspector](https://github.com/modelcontextprotocol/inspector) to reproduce client checks.

## Safety across turns

The commerce transaction combines the active personal cart rules with the next request. It takes the union of allergens, the stricter diet and the minimum price and delivery limits. Both the saved profile and the resulting rules must pass. Changes are checked against the complete cart before commit. Shared dishes also pass each member’s restrictions. A single MCP add may contain up to ten dishes, so a failing line rolls back the entire set. Group subtotals use numbered members. The host alone can check out.

Genie streams tool start and completion events separately so counts and latency do not expose credentials. The interpreter has a nine-second timeout per provider and an instance-local cooldown after HTTP 429 or 5xx. A failed edit due to diet or limits clears the pending chat confirmation. Changing the memory cutoff invalidates outstanding previews through the user version. The history query ignores older purchases without deleting receipts.

The weather hint uses a fixed city coordinate and a three-second deadline. It never selects or adds an item. The client falls back to time-of-day suggestions. The health route checks aggregate catalogue counts only.
