# MEP Project Engineer — MCP Server (Vercel)

"ตัวเราอีกคน" ใช้ได้กับทุกโครงการ มีทั้ง **หน้าแชท** (เปิดผ่านมือถือ/คอม) และ **MCP** (ต่อเข้า Claude)

## มีอะไรบ้าง
| ประเภท | ชื่อ | ทำอะไร |
|---|---|---|
| Tool | get_mep_standard | คืนมาตรฐานการทำงานทั้งหมด |
| Tool | calc_manpower | สรุป Manpower แยก Trade x วัน |
| Tool | calc_cost_control | Budget / Committed / Actual / % Used และแจ้งเตือนเมื่อเกิน 80% |
| Tool | calc_payment_claim | งวดเบิก: Retention, เงินล่วงหน้า, VAT, ยอดสุทธิ |
| Tool | verify_sub_payment | ตรวจยอดเบิกของ Sub เทียบกับงานจริง |
| Prompt | mep_project_engineer | เรียกใช้ตัวเราอีกคน โดยระบุโครงการและงาน |
| Resource | mep://standard | มาตรฐานงาน (markdown) |

แก้มาตรฐานได้ที่ `lib/skill.ts` แล้ว push ระบบจะ deploy ใหม่ให้อัตโนมัติ

## Deploy ขึ้น Vercel
1. แตกไฟล์ zip แล้ว push ขึ้น GitHub repo ใหม่
2. ไปที่ vercel.com → Add New → Project → Import repo นั้น (Framework จะตรวจเจอเป็น Next.js เอง)
3. Settings → Environment Variables เพิ่ม
   - `ACCESS_KEY` = รหัสลับยาวๆ (ใช้ทั้งหน้าแชทและ MCP)
   - `ANTHROPIC_API_KEY` = API key จาก console.anthropic.com (สำหรับหน้าแชท)
   - `CLAUDE_MODEL` (ไม่ใส่ก็ได้) ค่าเริ่มต้น `claude-sonnet-5-5`
4. กด Deploy

## หน้าแชท
เปิด `https://<ชื่อโปรเจกต์>.vercel.app` → กด 🔑 ใส่รหัส ACCESS_KEY ครั้งเดียว → ถามได้เลย
ประวัติแชทเก็บไว้ในเบราว์เซอร์ของแต่ละคน กด ↺ เพื่อเริ่มใหม่

## MCP
URL ของ MCP:
```
https://<ชื่อโปรเจกต์>.vercel.app/api/mcp?key=<ACCESS_KEY>
```

## ต่อเข้า Claude
Settings → Connectors → Add custom connector → วาง URL ด้านบน

ทีมที่ต้องการใช้ด้วย ก็ใส่ URL เดียวกันได้เลย ส่ง key ให้เฉพาะคนในทีมเท่านั้น

## ทดสอบในเครื่อง
```
npm install
ACCESS_KEY=test npm run dev
npx @modelcontextprotocol/inspector   # ใส่ http://localhost:3000/api/mcp?key=test
```

## เชื่อม LINE (ส่งคำถามจากหน้าแชทเข้า LINE ของเรา)
1. ไปที่ developers.line.biz → สร้าง Provider → สร้าง **Messaging API channel** (ได้ LINE OA มา 1 บัญชี)
2. แท็บ Basic settings → คัดลอก **Channel secret**
3. แท็บ Messaging API → กด Issue **Channel access token (long-lived)**
4. ใส่ใน Vercel → Environment Variables:
   - `LINE_CHANNEL_SECRET` = Channel secret
   - `LINE_CHANNEL_ACCESS_TOKEN` = Channel access token
   - `OWNER_NAME` = ชื่อที่ให้ AI เรียกเรา เช่น `พี่ชิษณุพงศ์`
   - `LINE_NOTIFY` = `all` (ส่งทุกคำถาม, ค่าเริ่มต้น) หรือ `escalate` (ส่งเฉพาะเรื่องที่ต้องคุยกับเรา/ด่วน)
   - `NEXT_PUBLIC_LINE_URL` (ไม่ใส่ก็ได้) = ลิงก์ LINE ส่วนตัว เช่น `https://line.me/ti/p/~yourid` จะมีปุ่ม LINE สีเขียวบนหน้าแชท
5. Redeploy → ในแท็บ Messaging API ตั้ง **Webhook URL** = `https://<ชื่อโปรเจกต์>.vercel.app/api/line` แล้วเปิด Use webhook
6. ใช้ LINE ของเรา **แอดเพื่อน LINE OA** (สแกน QR ในแท็บ Messaging API) แล้วพิมพ์อะไรก็ได้ → บอทจะตอบ **userId** กลับมา
7. ใส่ `LINE_OWNER_USER_ID` = userId นั้น → Redeploy → ทักอีกครั้งจะขึ้น "✅ เชื่อมต่อแล้ว"

แนะนำปิด Auto-reply และ Greeting message ใน LINE Official Account Manager เพื่อไม่ให้ข้อความซ้ำ
บัญชี LINE OA ฟรีมีโควตาส่งข้อความรายเดือนจำกัด ถ้าคนถามเยอะให้ใช้ `LINE_NOTIFY=escalate`
