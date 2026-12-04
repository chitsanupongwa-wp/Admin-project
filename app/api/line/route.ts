// Webhook ของ LINE OA — ใช้หา LINE userId ของเจ้าของตอนตั้งค่า
// ทักข้อความอะไรก็ได้ไปที่ LINE OA แล้วบอทจะตอบ userId กลับมา
import { createHmac, timingSafeEqual } from "crypto";
import { replyLine } from "../../../lib/line";

export async function POST(req: Request) {
  const body = await req.text();
  const secret = process.env.LINE_CHANNEL_SECRET;
  if (!secret) return new Response("LINE_CHANNEL_SECRET not set", { status: 500 });

  const sig = req.headers.get("x-line-signature") ?? "";
  const expected = createHmac("sha256", secret).update(body).digest("base64");
  const ok = sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  if (!ok) return new Response("bad signature", { status: 401 });

  const { events = [] } = JSON.parse(body) as {
    events: { type: string; replyToken?: string; source?: { userId?: string } }[];
  };
  for (const ev of events) {
    if (ev.type === "message" && ev.replyToken && ev.source?.userId) {
      const isOwner = ev.source.userId === process.env.LINE_OWNER_USER_ID;
      await replyLine(
        ev.replyToken,
        isOwner
          ? "✅ เชื่อมต่อแล้ว คำถามจากหน้าแชทจะส่งมาที่นี่"
          : `LINE userId ของคุณคือ\n${ev.source.userId}\n\nนำไปใส่ LINE_OWNER_USER_ID ใน Vercel แล้ว Redeploy`
      );
    }
  }
  return new Response("ok");
}
