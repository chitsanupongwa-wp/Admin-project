"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

type Msg = { role: "user" | "assistant"; content: string };

const SUGGEST = [
  "ทำ Daily Report วันนี้ให้หน่อย",
  "สรุป Manpower: 1/12 AC 5 คน Duct 3 คน, 2/12 AC 4 คน",
  "คิดงวดเบิก: Duct สัญญา 1,000,000 งวดก่อน 40% สะสม 55%",
  "Sub เบิก Duct 60% แต่งานจริง 50% สัญญา 500,000 จ่ายไปแล้ว 40%",
];

const LINE_URL = process.env.NEXT_PUBLIC_LINE_URL;

const store = {
  get: (k: string) => { try { return localStorage.getItem(k) ?? ""; } catch { return ""; } },
  set: (k: string, v: string) => { try { localStorage.setItem(k, v); } catch {} },
};

export default function Chat() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState("");
  const [name, setName] = useState("");
  const [needKey, setNeedKey] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setKey(store.get("mep_key"));
    setName(store.get("mep_name"));
    if (!store.get("mep_name")) setNeedKey(true);
    try { setMsgs(JSON.parse(store.get("mep_chat") || "[]")); } catch {}
  }, []);
  useEffect(() => {
    store.set("mep_chat", JSON.stringify(msgs.slice(-40)));
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [msgs, busy]);

  async function send(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    const next: Msg[] = [...msgs, { role: "user", content: q }];
    setMsgs(next);
    setInput("");
    setBusy(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-access-key": key },
        body: JSON.stringify({ messages: next, asker: name }),
      });
      const data = await res.json();
      if (res.status === 401) setNeedKey(true);
      setMsgs([...next, { role: "assistant", content: data.reply ?? `⚠️ ${data.error}` }]);
    } catch (e) {
      setMsgs([...next, { role: "assistant", content: `⚠️ เชื่อมต่อไม่ได้: ${String(e)}` }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="wrap">
      <header>
        <div className="brand">
          <img src="/avatar.png" alt="" className="hav" />
          <div className="btxt">
          <b>MEP Project Engineer</b>
          <small>ผู้ช่วยงานเอกสารหน้างาน ทุกโครงการ</small>
          </div>
        </div>
        <div className="hbtn">
          {LINE_URL && (
            <a href={LINE_URL} target="_blank" rel="noreferrer" className="line">LINE</a>
          )}
          <button onClick={() => setNeedKey((v) => !v)} title="ชื่อและรหัสเข้าใช้">🔑</button>
          <button onClick={() => { setMsgs([]); store.set("mep_chat", "[]"); }} title="เริ่มใหม่">↺</button>
        </div>
      </header>

      {needKey && (
        <div className="keybar">
          <input
            placeholder="ชื่อของคุณ"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <input
            type="password"
            placeholder="รหัสเข้าใช้ (ACCESS_KEY)"
            value={key}
            onChange={(e) => setKey(e.target.value)}
          />
          <button onClick={() => { store.set("mep_key", key); store.set("mep_name", name); setNeedKey(false); }}>บันทึก</button>
        </div>
      )}

      <main>
        {msgs.length === 0 && (
          <div className="empty">
            <img src="/avatar.png" alt="" className="hero" />
            <p>สวัสดีครับ ถามได้เลย เช่น</p>
            {SUGGEST.map((s) => (
              <button key={s} className="chip" onClick={() => send(s)}>{s}</button>
            ))}
          </div>
        )}
        {msgs.map((m, i) => (
          m.role === "assistant" ? (
            <div key={i} className="arow">
              <img src="/avatar.png" alt="" className="mav" />
              <div className="msg assistant">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
              </div>
            </div>
          ) : (
            <div key={i} className="msg user">{m.content}</div>
          )
        ))}
        {busy && (
          <div className="arow">
            <img src="/avatar.png" alt="" className="mav" />
            <div className="msg assistant typing">กำลังคิด…</div>
          </div>
        )}
        <div ref={endRef} />
      </main>

      <form
        onSubmit={(e) => { e.preventDefault(); send(input); }}
      >
        <textarea
          rows={1}
          value={input}
          placeholder="พิมพ์คำถาม…"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send(input);
            }
          }}
        />
        <button disabled={busy || !input.trim()}>ส่ง</button>
      </form>
    </div>
  );
}
