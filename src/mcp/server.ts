import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { error } from "@/auth/session";
import { schemas, Tool } from "@/commerce/core";
import { outputs, descriptions, invoke } from "@/mcp/tools";
export function makeServer(id: string) {
  const server = new McpServer({ name: "twiggy", version: "1.0.0" });
  for (const name of Object.keys(schemas) as Tool[]) {
    server.registerTool(
      name,
      {
        description: descriptions[name],
        inputSchema: schemas[name] as any,
        outputSchema: outputs[name] as any,
      },
      async (args: any) => {
        try {
          const result = await invoke(id, name, args);
          return {
            content: [{ type: "text" as const, text: JSON.stringify(result) }],
            structuredContent: result,
          };
        } catch (e) {
          return {
            isError: true,
            content: [
              { type: "text" as const, text: JSON.stringify(error(e)) },
            ],
          };
        }
      },
    );
  }
  return server;
}
