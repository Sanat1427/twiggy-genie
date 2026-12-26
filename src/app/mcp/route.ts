import { makeServer } from "@/mcp/server";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { identity, error } from "@/auth/session";
export async function POST(req: Request) {
  try {
    const id = await identity(req, true);
    const server = makeServer(id);
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    try {
      return await transport.handleRequest(req);
    } finally {
      await server.close();
    }
  } catch (e) {
    const x = error(e);
    return Response.json(x, {
      status: x.status,
      headers: { "WWW-Authenticate": "Bearer" },
    });
  }
}
export const GET = () =>
  new Response(null, { status: 405, headers: { Allow: "POST" } });
export const DELETE = GET;
