// ส่งข้อความเข้า LINE ของเจ้าของผ่าน LINE Messaging API (LINE Official Account)
const API = (process.env.LINE_API_BASE || "https://api.line.me") + "/v2/bot/message";

export const lineEnabled = () =>
  !!process.env.LINE_CHANNEL_ACCESS_TOKEN && !!process.env.LINE_OWNER_USER_ID;

/** โหมดแจ้งเตือน: all = ส่งทุกคำถาม, escalate = ส่งเฉพาะเมื่อต้องการคุยกับเจ้าของ */
export const lineMode = () => (process.env.LINE_NOTIFY === "escalate" ? "escalate" : "all");

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n) + "…" : s);

async function call(path: string, body: unknown) {
  const res = await fetch(`${API}/${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.LINE_CHANNEL_ACCESS_TOKEN}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) console.error("LINE error", res.status, await res.text());
  return res.ok;
}

/** แปลง markdown เป็นข้อความอ่านง่ายใน LINE (ตาราง → บรรทัด) */
export function mdToLine(md: string): string {
  return md
    .split("\n")
    .filter((l) => !/^\s*\|?\s*:?-{3,}/.test(l))
    .map((l) => {
      l = l.replace(/\*\*/g, "").replace(/^#+\s*/, "▪ ");
      if (/^\s*\|/.test(l)) {
        const cells = l.split("|").map((c) => c.trim()).filter(Boolean);
        return cells.length ? `• ${cells[0]}: ${cells.slice(1).join(" | ")}` : "";
      }
      return l;
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}

/** ส่งข้อความหาเจ้าของ (ไม่ throw ถ้าส่งไม่สำเร็จ) */
export async function pushToOwner(text: string): Promise<boolean> {
  if (!lineEnabled()) return false;
  try {
    return await call("push", {
      to: process.env.LINE_OWNER_USER_ID,
      messages: [{ type: "text", text: cut(text, 4900) }],
    });
  } catch (e) {
    console.error("LINE push failed", e);
    return false;
  }
}

export async function replyLine(replyToken: string, text: string) {
  return call("reply", { replyToken, messages: [{ type: "text", text: cut(text, 4900) }] });
}

export { cut };
