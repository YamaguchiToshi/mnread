/**
 * 窓探索オラクル（MNJA・公式 iPad アプリ）の妥当性
 *
 * 製品の算出法ではなく、合成曲線での測定（`pnpm --filter @mnread/core report:window`）に
 * 使う比較対象である。ここで固定するのは、オラクルが照合済みの値を返すことだけ。
 *
 *   1. 原典の測定例で、MNJA と照合した CPS・MRS を返す（docs/official-ipad-app.md §1.4）
 *   2. ばらつきがほぼ 0 のプラトーで、5% の下限の有無が CPS を分ける
 *      （公式アプリの書き出し v1.17 Jk で見た現象。docs/official-ipad-app.md §2.3）
 *
 * MNJA との全面照合（合成曲線600本で CPS・MRS とも不一致 0）は 2026-12-06 に手元で
 * 一度行った（docs/official-ipad-app.md §5）。
 */

import { describe, expect, it } from "vitest";
import { manualWorkedExample as fx } from "@mnread/fixtures";

import { buildCurve, resolveItems, VARIANT_SPECS } from "../src/index.js";
import type { ItemStatus, SessionInput } from "../src/index.js";
import { estimateWindow } from "./oracle/window.js";

const spec = VARIANT_SPECS["MNREAD-J"];

function sessionOf(
  items: readonly { chartLogMAR: number; status: string; timeSec: number | null; errorCount: number | null }[],
  viewingDistanceCm: number,
): SessionInput {
  return {
    variant: "MNREAD-J",
    chartVersion: "test",
    viewingDistanceCm,
    polarity: "black_on_white",
    eye: "both",
    sequenceDirection: "large_to_small",
    items: items.map((it) => ({
      chartLogMAR: it.chartLogMAR,
      status: it.status as ItemStatus,
      timeSec: it.timeSec,
      errorCount: it.errorCount,
      viewingDistanceCm: null,
    })),
  };
}

describe("原典の測定例 — MNJA と照合した値", () => {
  const curve = buildCurve(resolveItems(sessionOf(fx.items, fx.session.viewingDistanceCm), spec));

  it("MNJA: CPS 1.1（補正後 1.401）、プラトー 1.3〜1.1、MRS 411.6535 cpm", () => {
    const w = estimateWindow(curve, "mnja_1998");
    expect(w.estimable).toBe(true);
    expect(w.cpsChartLogMAR).toBeCloseTo(1.1, 10);
    expect(w.cpsCorrectedLogMAR).toBeCloseTo(fx.expectedFullPrecision.cpsCorrectedLogMAR, 10);
    expect(w.mrsCpm).toBeCloseTo(411.6535027932705, 9);
    expect(w.plateauItemIndices).toHaveLength(3);
  });

  it("公式アプリの規則も同じ窓を選ぶ", () => {
    const w = estimateWindow(curve, "ipad_app");
    expect(w.cpsChartLogMAR).toBeCloseTo(1.1, 10);
    expect(w.fellBack).toBe(false);
  });
});

describe("ばらつきがほぼ 0 のプラトー — 5% の下限が CPS を分ける", () => {
  // 最初の3行がほぼ同じ速さで、その後なだらかに落ちる曲線（30 文字、誤り 0）。
  // 速さ（cpm）→ 時間（秒）= 1800 / 速さ
  const speeds = [300, 300, 299.5, 270, 268, 292, 266, 256, 240, 262, 246, 184, 208, 152];
  const items = speeds.map((v, i) => ({
    chartLogMAR: Math.round((1.3 - i * 0.1) * 10) / 10,
    status: "read",
    timeSec: 1800 / v,
    errorCount: 0,
  }));
  const curve = buildCurve(resolveItems(sessionOf(items, 30), spec));

  it("公式アプリ（1.96 SD のみ）は最初の3行で窓を閉じる", () => {
    expect(estimateWindow(curve, "ipad_app").cpsChartLogMAR).toBeCloseTo(1.1, 10);
  });

  it("MNJA（max(2 SD, 平均の5%)）は帯の幅が保たれ、ずっと小さい文字まで窓が広がる", () => {
    const cps = estimateWindow(curve, "mnja_1998").cpsChartLogMAR!;
    expect(cps).toBeLessThanOrEqual(0.4);
  });
});
