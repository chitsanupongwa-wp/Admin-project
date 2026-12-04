import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import { SKILL_MD } from "../../../lib/skill";
import { TOOLS, runTool, authorized } from "../../../lib/tools";

const handler = createMcpHandler(
  (server) => {
    server.registerResource(
      "mep-standard",
      "mep://standard",
      { title: "มาตรฐานงาน MEP Project Engineer", mimeType: "text/markdown" },
      async (uri) => ({ contents: [{ uri: uri.href, text: SKILL_MD }] })
    );

    server.registerPrompt(
      "mep_project_engineer",
      {
        title: "MEP Project Engineer",
        description: "ทำงานเอกสารหน้างาน MEP ตามมาตรฐานของชิษณุพงศ์ ใช้ได้ทุกโครงการ",
        argsSchema: z.object({
          project: z.string().describe("ชื่อโครงการ"),
          task: z.string().describe("งานที่ต้องการ เช่น daily report, manpower, payment claim"),
        }),
      },
      ({ project, task }) => ({
        messages: [
          {
            role: "user" as const,
            content: {
              type: "text" as const,
              text: `${SKILL_MD}\n\n---\nโครงการ: ${project}\nงาน: ${task}\nทำงานตามมาตรฐานด้านบน ถ้าข้อมูลไม่พอให้ถามครั้งเดียวรวบเป็นข้อเดียว`,
            },
          },
        ],
      })
    );

    for (const t of TOOLS) {
      server.registerTool(
        t.name,
        { title: t.title, description: t.description, inputSchema: t.schema },
        async (args: unknown) => ({ content: [{ type: "text" as const, text: runTool(t.name, args) }] })
      );
    }
  },
  { serverInfo: { name: "mep-project-engineer", version: "1.1.0" } }
);

async function guarded(req: Request) {
  if (!authorized(new URL(req.url).searchParams.get("key"))) {
    return new Response("Unauthorized", { status: 401 });
  }
  return handler(req);
}

export { guarded as GET, guarded as POST, guarded as DELETE };
