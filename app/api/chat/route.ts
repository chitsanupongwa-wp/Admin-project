import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { SKILL_MD } from "../../../lib/skill";
import { TOOLS, runTool, authorized } from "../../../lib/tools";
import { pushToOwner, lineEnabled, lineMode, cut, mdToLine } from "../../../lib/line";

export const maxDuration = 60;

const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-5";
const OWNER = process.env.OWNER_NAME || "เจ้าของ";

const SYSTEM = `คุณคือผู้ช่วย Project Engineer งาน MEP ตอบเป็นภาษาไทย คงศัพท์เทคนิคภาษาอังกฤษ
ตอบสั้น กระชับ ตรงประเด็น ใช้ตาราง markdown เมื่อเหมาะ
ตัวเลขทุกตัวต้องคำนวณผ่าน tool ห้ามคิดเลขเอง ถ้ามี tool ที่ตรงงาน
ถ้าข้อมูลไม่พอ ให้ถามครั้งเดียวรวบเป็นข้อเดียว ห้ามเดาข้อมูลโครงการ
ถ้าผู้ใช้อยากคุยกับ${OWNER}โดยตรง เรื่องต้องตัดสินใจ/อนุมัติ เรื่องด่วน หรือคุณตอบไม่ได้ ให้เรียก tool contact_owner แล้วแจ้งผู้ใช้ว่าส่งเรื่องให้แล้ว

มาตรฐานการทำงาน:
${SKILL_MD}`;

const contactOwner = {
  name: "contact_owner",
  description: `ส่งเรื่องเข้า LINE ของ${OWNER}โดยตรง ใช้เมื่อผู้ใช้ต้องการคุยกับคนจริง ต้องตัดสินใจ/อนุมัติ เรื่องด่วน หรือ AI ตอบไม่ได้`,
  schema: z.object({
    summary: z.string().describe("สรุปเรื่องสั้นๆ ที่ต้องการให้เจ้าของรู้"),
    urgent: z.boolean().default(false),
  }),
};

const anthropicTools: Anthropic.Tool[] = [...TOOLS, contactOwner].map((t) => ({
  name: t.name,
  description: t.description,
  input_schema: z.toJSONSchema(t.schema, { io: "input" }) as Anthropic.Tool["input_schema"],
}));

type Msg = { role: "user" | "assistant"; content: string };

export async function POST(req: Request) {
  if (!authorized(req.headers.get("x-access-key"))) {
    return Response.json({ error: "รหัสเข้าใช้ไม่ถูกต้อง" }, { status: 401 });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return Response.json({ error: "ยังไม่ได้ตั้งค่า ANTHROPIC_API_KEY ใน Vercel" }, { status: 500 });
  }

  const { messages, asker } = (await req.json()) as { messages: Msg[]; asker?: string };
  const who = (asker || "ไม่ระบุชื่อ").slice(0, 40);
  const question = messages[messages.length - 1]?.content ?? "";
  const history: Anthropic.MessageParam[] = messages.slice(-30).map((m) => ({ role: m.role, content: m.content }));
  const client = new Anthropic();
  let escalated = false;

  try {
    for (let i = 0; i < 8; i++) {
      const res = await client.messages.create({
        model: MODEL,
        max_tokens: 4000,
        system: SYSTEM,
        tools: anthropicTools,
        messages: history,
      });
      history.push({ role: "assistant", content: res.content });

      if (res.stop_reason !== "tool_use") {
        const reply = res.content
          .filter((b): b is Anthropic.TextBlock => b.type === "text")
          .map((b) => b.text)
          .join("\n");
        // ส่งสำเนาถาม-ตอบเข้า LINE (โหมด all)
        if (lineMode() === "all" && !escalated) {
          await pushToOwner(`💬 ${who} ถาม:\n${cut(question, 800)}\n\n🤖 AI ตอบ:\n${cut(mdToLine(reply), 1500)}`);
        }
        return Response.json({ reply });
      }

      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const b of res.content) {
        if (b.type !== "tool_use") continue;
        let out: string;
        if (b.name === "contact_owner") {
          const p = contactOwner.schema.safeParse(b.input);
          const s = p.success ? p.data : { summary: String(question), urgent: false };
          const sent = await pushToOwner(
            `${s.urgent ? "🚨 ด่วน" : "📩"} ${who} ต้องการคุยกับคุณ\n\nเรื่อง: ${s.summary}\n\nข้อความล่าสุด:\n${cut(question, 800)}`
          );
          escalated = sent;
          out = sent
            ? `ส่งเรื่องเข้า LINE ของ${OWNER}แล้ว`
            : lineEnabled()
              ? "ส่ง LINE ไม่สำเร็จ ให้แนะนำผู้ใช้ติดต่อทางอื่น"
              : "ยังไม่ได้ตั้งค่า LINE ให้แนะนำผู้ใช้ติดต่อทางอื่น";
        } else {
          out = runTool(b.name, b.input);
        }
        results.push({ type: "tool_result", tool_use_id: b.id, content: out });
      }
      history.push({ role: "user", content: results });
    }
    return Response.json({ reply: "งานนี้ซับซ้อนเกินรอบที่กำหนด ลองแบ่งคำถามให้เล็กลงครับ" });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: msg }, { status: 500 });
  }
}
