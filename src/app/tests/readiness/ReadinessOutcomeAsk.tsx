"use client";

import { useState } from "react";
import { toast } from "sonner";
import { apiFetch } from "@/lib/api-fetch";
import { usePostHog } from "@/lib/posthog";

/**
 * ถามผลสอบ มทส. จริง (ผ่าน/ไม่ผ่าน A2) — ข้อมูลเดียวที่ใช้ปรับเส้นตัดโซนของชุดวัดได้
 * โชว์เฉพาะคนที่เคยทำชุดวัดแล้วและยังไม่เคยแจ้ง · "ยังไม่ได้สอบ" = ซ่อนในรอบนี้ (ไม่บันทึก)
 */
export default function ReadinessOutcomeAsk() {
  const posthog = usePostHog();
  const [state, setState] = useState<"ask" | "saving" | "done" | "hidden">("ask");

  const report = async (passed: boolean) => {
    setState("saving");
    try {
      const res = await apiFetch("/api/tests/readiness/outcome", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passed }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || "บันทึกไม่สำเร็จ");
      posthog?.capture("readiness_outcome_reported", { passed });
      setState("done");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ");
      setState("ask");
    }
  };

  if (state === "hidden") return null;
  if (state === "done") {
    return (
      <div className="rounded-[20px] bg-[#E9F7DF] px-4 py-3 text-center text-[13px] font-semibold text-[#2F6B0A]">
        ขอบคุณที่บอกเรา ผลนี้ช่วยให้การเช็กความพร้อมแม่นขึ้นสำหรับทุกคน
      </div>
    );
  }

  const btn = "h-[40px] flex-1 rounded-[12px] border text-[14px] font-semibold disabled:opacity-50";
  return (
    <div className="rounded-[20px] border border-[#FFDB40] bg-[#FFFAE6] px-4 py-4">
      <p className="text-center text-[14px] font-semibold text-[#524924]">สอบ CEFR ของ มทส. จริงแล้วหรือยัง?</p>
      <p className="mt-1 text-center text-[12px] text-[#6C5F2D]">บอกผลเราหน่อย ใช้ปรับเส้นแบ่งโซนให้ตรงกับผลสอบจริง</p>
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={state === "saving"} onClick={() => void report(true)} className={`${btn} border-[#58CC02] bg-white text-[#2F6B0A]`}>
          ผ่าน A2
        </button>
        <button type="button" disabled={state === "saving"} onClick={() => void report(false)} className={`${btn} border-[#F28B8B] bg-white text-[#9B2C2C]`}>
          ยังไม่ผ่าน
        </button>
        <button type="button" disabled={state === "saving"} onClick={() => setState("hidden")} className={`${btn} border-[#E2E8F0] bg-white text-[#64748B]`}>
          ยังไม่ได้สอบ
        </button>
      </div>
    </div>
  );
}
