import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { makeServer } from "./server";
import { Tool, Problem } from "@/commerce/core";
export async function localClient(id: string) {
  const server = makeServer(id);
  const client = new Client({ name: "Genie", version: "1.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  await client.connect(b);
  return {
    async call(name: Tool, args: any): Promise<any> {
      const result = await client.callTool({
        name,
        arguments: JSON.parse(JSON.stringify(args)),
      });
      if (result.isError) {
        let detail;
        try {
          detail = JSON.parse((result.content as any)[0].text);
        } catch {}
        throw new Problem(
          detail?.code || "INVALID",
          detail?.message || "Please check the requested dish and quantity.",
        );
      }
      return result.structuredContent;
    },
    close: () => client.close(),
  };
}
