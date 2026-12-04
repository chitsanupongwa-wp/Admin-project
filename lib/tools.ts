// เครื่องมือคำนวณ ใช้ร่วมกันทั้ง MCP (/api/mcp) และหน้าแชท (/api/chat)
import { z } from "zod";
import { SKILL_MD } from "./skill";

const r2 = (n: number) => Math.round(n * 100) / 100;
const fmt = (n: number) =>
  r2(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

type Tool<S extends z.ZodObject> = {
  name: string;
  title: string;
  description: string;
  schema: S;
  run: (args: z.infer<S>) => string;
};
const def = <S extends z.ZodObject>(t: Tool<S>) => t;

export const TOOLS = [
  def({
    name: "get_mep_standard",
    title: "อ่านมาตรฐานงาน MEP",
    description:
      "คืนมาตรฐานการทำงานของ Project Engineer MEP (report, manpower, cost control, shop drawing, MAS, drawing log, payment claim, sub payment)",
    schema: z.object({}),
    run: () => SKILL_MD,
  }),

  def({
    name: "calc_manpower",
    title: "สรุป Manpower",
    description: "รวมจำนวนแรงงานแยก Trade x วัน: รวมรายวัน, รวมต่อ Trade, เฉลี่ยต่อวัน",
    schema: z.object({
      project: z.string(),
      rows: z.array(z.object({ date: z.string(), trade: z.string(), workers: z.number().min(0) })).min(1),
    }),
    run: ({ project, rows }) => {
      const dates = [...new Set(rows.map((r) => r.date))].sort();
      const trades = [...new Set(rows.map((r) => r.trade))];
      const get = (d: string, t: string) =>
        rows.filter((r) => r.date === d && r.trade === t).reduce((s, r) => s + r.workers, 0);
      const head = `| Trade | ${dates.join(" | ")} | รวม | เฉลี่ย/วัน |\n|---|${dates.map(() => "---").join("|")}|---|---|`;
      const body = trades
        .map((t) => {
          const v = dates.map((d) => get(d, t));
          const sum = v.reduce((a, b) => a + b, 0);
          return `| ${t} | ${v.join(" | ")} | ${sum} | ${r2(sum / dates.length)} |`;
        })
        .join("\n");
      const daily = dates.map((d) => trades.reduce((s, t) => s + get(d, t), 0));
      const total = daily.reduce((a, b) => a + b, 0);
      return `## Manpower Report — ${project}\n\n${head}\n${body}\n| **รวม** | ${daily.join(" | ")} | **${total}** | ${r2(total / dates.length)} |`;
    },
  }),

  def({
    name: "calc_cost_control",
    title: "Project Cost Control",
    description: "คำนวณ Remaining, % Used และแจ้งเตือนรายการที่ใช้เกิน 80% หรือเกินงบ",
    schema: z.object({
      project: z.string(),
      items: z
        .array(
          z.object({
            item: z.string(),
            budget: z.number(),
            committed: z.number().default(0),
            actual: z.number().default(0),
          })
        )
        .min(1),
    }),
    run: ({ project, items }) => {
      let tb = 0, tc = 0, ta = 0;
      const lines = items.map((i) => {
        tb += i.budget; tc += i.committed; ta += i.actual;
        const used = Math.max(i.committed, i.actual);
        const pct = i.budget ? (used / i.budget) * 100 : 0;
        const flag = pct > 100 ? "🔴 เกินงบ" : pct >= 80 ? "🟡 ≥80%" : "";
        return `| ${i.item} | ${fmt(i.budget)} | ${fmt(i.committed)} | ${fmt(i.actual)} | ${fmt(i.budget - used)} | ${r2(pct)}% | ${flag} |`;
      });
      const tu = Math.max(tc, ta);
      return `## Cost Control — ${project}\n\n| รายการ | Budget | Committed | Actual | Remaining | % Used | หมายเหตุ |\n|---|---|---|---|---|---|---|\n${lines.join("\n")}\n| **รวม** | ${fmt(tb)} | ${fmt(tc)} | ${fmt(ta)} | ${fmt(tb - tu)} | ${r2(tb ? (tu / tb) * 100 : 0)}% | |\n\n*Remaining คิดจากค่าที่มากกว่าระหว่าง Committed กับ Actual*`;
    },
  }),

  def({
    name: "calc_payment_claim",
    title: "Monthly Payment Claim",
    description:
      "คำนวณงวดเบิกจาก BOQ: % สะสมงวดก่อน/งวดนี้, มูลค่างวดนี้, หัก Retention, หักเงินล่วงหน้า, VAT, ยอดสุทธิ",
    schema: z.object({
      project: z.string(),
      claim_no: z.string(),
      retention_pct: z.number().default(5),
      advance_deduct_pct: z.number().default(0),
      vat_pct: z.number().default(7),
      items: z
        .array(
          z.object({
            item: z.string(),
            contract_amount: z.number(),
            prev_pct: z.number().min(0).max(100),
            cum_pct: z.number().min(0).max(100),
          })
        )
        .min(1),
    }),
    run: ({ project, claim_no, retention_pct, advance_deduct_pct, vat_pct, items }) => {
      let tc = 0, tw = 0;
      const warn: string[] = [];
      const lines = items.map((i) => {
        const thisPct = i.cum_pct - i.prev_pct;
        if (thisPct < 0) warn.push(`${i.item}: % สะสมน้อยกว่างวดก่อน`);
        const val = (i.contract_amount * thisPct) / 100;
        tc += i.contract_amount; tw += val;
        return `| ${i.item} | ${fmt(i.contract_amount)} | ${r2(i.prev_pct)}% | ${r2(thisPct)}% | ${r2(i.cum_pct)}% | ${fmt(val)} |`;
      });
      const ret = (tw * retention_pct) / 100;
      const adv = (tw * advance_deduct_pct) / 100;
      const base = tw - ret - adv;
      const vat = (base * vat_pct) / 100;
      return (
        `## Payment Claim No. ${claim_no} — ${project}\n\n| รายการ | มูลค่าสัญญา | % สะสมงวดก่อน | % งวดนี้ | % สะสม | มูลค่างวดนี้ |\n|---|---|---|---|---|---|\n${lines.join("\n")}\n| **รวม** | ${fmt(tc)} | | | | **${fmt(tw)}** |\n\n` +
        `| สรุป | จำนวนเงิน |\n|---|---|\n| มูลค่างานงวดนี้ | ${fmt(tw)} |\n| หัก Retention ${retention_pct}% | -${fmt(ret)} |\n| หักเงินล่วงหน้า ${advance_deduct_pct}% | -${fmt(adv)} |\n| คงเหลือก่อน VAT | ${fmt(base)} |\n| VAT ${vat_pct}% | ${fmt(vat)} |\n| **ยอดเบิกสุทธิ** | **${fmt(base + vat)}** |` +
        (warn.length ? `\n\n⚠️ ${warn.join("; ")}` : "")
      );
    },
  }),

  def({
    name: "verify_sub_payment",
    title: "ตรวจยอดเบิก Subcontractor",
    description: "เทียบ % ที่ Sub เบิก กับ % งานจริงหน้างาน แล้วเสนอยอดที่ควรอนุมัติ (ใช้ค่าที่น้อยกว่า)",
    schema: z.object({
      subcontractor: z.string(),
      items: z
        .array(
          z.object({
            item: z.string(),
            sub_contract_amount: z.number(),
            claimed_cum_pct: z.number(),
            actual_cum_pct: z.number(),
            prev_paid_pct: z.number().default(0),
          })
        )
        .min(1),
    }),
    run: ({ subcontractor, items }) => {
      let tClaim = 0, tAppr = 0;
      const lines = items.map((i) => {
        const claim = (i.sub_contract_amount * (i.claimed_cum_pct - i.prev_paid_pct)) / 100;
        const apprPct = Math.min(i.claimed_cum_pct, i.actual_cum_pct);
        const appr = Math.max(0, (i.sub_contract_amount * (apprPct - i.prev_paid_pct)) / 100);
        tClaim += claim; tAppr += appr;
        const note =
          i.claimed_cum_pct > i.actual_cum_pct
            ? `เบิกเกินงานจริง ${r2(i.claimed_cum_pct - i.actual_cum_pct)}%`
            : "ตรงงานจริง";
        return `| ${i.item} | ${r2(i.claimed_cum_pct)}% | ${r2(i.actual_cum_pct)}% | ${fmt(claim)} | ${fmt(appr)} | ${note} |`;
      });
      return `## ตรวจยอดเบิก — ${subcontractor}\n\n| รายการ | % ที่เบิก (สะสม) | % งานจริง | ยอดที่ขอเบิก | ยอดแนะนำอนุมัติ | หมายเหตุ |\n|---|---|---|---|---|---|\n${lines.join("\n")}\n| **รวม** | | | **${fmt(tClaim)}** | **${fmt(tAppr)}** | ส่วนต่าง ${fmt(tClaim - tAppr)} |`;
    },
  }),
];

/** เรียก tool ตามชื่อ พร้อม validate input */
export function runTool(name: string, input: unknown): string {
  const t = TOOLS.find((x) => x.name === name);
  if (!t) return `ไม่พบ tool: ${name}`;
  const parsed = t.schema.safeParse(input ?? {});
  if (!parsed.success) return `ข้อมูลไม่ถูกต้อง: ${parsed.error.message}`;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return (t.run as (a: any) => string)(parsed.data);
}

/** ตรวจรหัสเข้าใช้ (ACCESS_KEY ใน Vercel) */
export function authorized(key: string | null): boolean {
  const k = process.env.ACCESS_KEY;
  return !k || key === k;
}
