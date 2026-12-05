/**
 * 窓探索 `mansfield_window_1996`（SPEC §5.5.5、ADR-0023）
 *
 *   1. 原典の測定例で、MNJA と照合した値を返す
 *   2. 照合用オラクル（test/oracle/window.ts、別に書いた実装）と合成曲線600本で一致する
 *   3. 1996 付録の規則の要所（5% の下限、両側の判定、欠測段をまたぐこと、推定不能）
 *   4. 臨床の主値にも暫定主値にもならない
 */

import { describe, expect, it } from "vitest";
import { SYNTHETIC_FAMILIES, generateFamily, manualWorkedExample as fx } from "@mnread/fixtures";

import { analyze, buildCurve, estimateWindow, resolveItems, VARIANT_SPECS } from "../src/index.js";
import type { ItemStatus, SessionInput } from "../src/index.js";
import { estimateWindow as oracleWindow } from "./oracle/window.js";

const spec = VARIANT_SPECS["MNREAD-J"];

type Item = { chartLogMAR: number; status: string; timeSec: number | null; errorCount: number | null };

function sessionOf(items: readonly Item[], viewingDistanceCm = 30): SessionInput {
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

/** 速さ（cpm）の列から曲線を作る。null は未提示の段、0 は全文字を読み誤った段 */
function curveOf(speeds: readonly (number | null)[]) {
  const items: Item[] = speeds.map((v, i) => ({
    chartLogMAR: Math.round((1.3 - i * 0.1) * 10) / 10,
    status: v === null ? "unpresented_after_stop" : "read",
    timeSec: v === null ? null : v === 0 ? 10 : 1800 / v,
    errorCount: v === null ? null : v === 0 ? 30 : 0,
  }));
  return buildCurve(resolveItems(sessionOf(items), spec));
}

describe("原典の測定例", () => {
  const curve = buildCurve(resolveItems(sessionOf(fx.items, fx.session.viewingDistanceCm), spec));
  const r = estimateWindow(curve);

  it("CPS は 1.1（補正後 1.401）、窓は 1.3〜1.1。MNJA と同じ", () => {
    expect(r.estimate.estimable).toBe(true);
    expect(r.estimate.method).toBe("mansfield_window_1996");
    expect(r.estimate.cpsChartLogMAR).toBeCloseTo(1.1, 12);
    expect(r.estimate.cpsCorrectedLogMAR).toBeCloseTo(fx.expectedFullPrecision.cpsCorrectedLogMAR, 12);
    expect(r.plateau.map((p) => p.chartLogMAR)).toEqual([1.3, 1.2, 1.1]);
    expect(r.estimate.fit).toBeNull();
  });
});

describe("照合用オラクルとの一致（合成曲線600本）", () => {
  it("CPS と窓の点がすべて一致する", () => {
    let n = 0;
    for (const family of SYNTHETIC_FAMILIES) {
      for (const c of generateFamily(family, 40)) {
        const curve = buildCurve(
          resolveItems(sessionOf(c.items, c.viewingDistanceCm), spec),
        );
        const ours = estimateWindow(curve);
        const oracle = oracleWindow(curve, "mnja_1998");
        expect(ours.estimate.estimable, `${family}/${c.seed}`).toBe(oracle.estimable);
        expect(ours.estimate.cpsCorrectedLogMAR).toBe(oracle.cpsCorrectedLogMAR);
        expect([...ours.estimate.plateauItemIndices].sort()).toEqual(
          [...oracle.plateauItemIndices].sort(),
        );
        n += 1;
      }
    }
    expect(n).toBe(600);
  });
});

describe("1996 付録の規則の要所", () => {
  it("ばらつきがほぼ 0 でも、平均の5%の下限で帯の幅が保たれる", () => {
    // 1.96 SD だけなら最初の3段で窓が閉じる曲線（公式 iPad アプリとの違い）
    const r = estimateWindow(curveOf([300, 300, 299.5, 270, 268, 292, 266, 256, 240, 262, 246, 184, 208, 152]));
    expect(r.estimate.cpsChartLogMAR!).toBeLessThanOrEqual(0.4);
  });

  it("窓より大きい文字の側も遅くなければならない（両側の判定）", () => {
    // 大きい文字ほど遅い曲線（輪状暗点など）。最大の段を含む窓は外の速い点に負ける
    const r = estimateWindow(curveOf([150, 250, 300, 300, 300, 300, 120, 40, 10]));
    expect(r.estimate.estimable).toBe(true);
    expect(r.plateau[0]!.chartLogMAR).toBeLessThan(1.3);
    expect(r.estimate.cpsChartLogMAR).toBeCloseTo(0.8, 12);
  });

  it("欠測段をまたいで窓を作る（SDev 法との違い）", () => {
    const r = estimateWindow(curveOf([300, null, 300, null, 300, null, 300, null, 60, null, 10]));
    expect(r.estimate.estimable).toBe(true);
    expect(r.estimate.cpsChartLogMAR).toBeCloseTo(0.7, 12);
  });

  it("全範囲の窓は外が空なので常に採れる（測定点が3段以上あれば、ふつうは推定できる）", () => {
    const r = estimateWindow(curveOf([300, 100, 300, 100, 300, 100, 300, 100]));
    expect(r.estimate.estimable).toBe(true);
    expect(r.plateau).toHaveLength(8);
  });

  it("どの窓も外の点から分離できなければ推定不能（代わりの扱いはない）", () => {
    // 0 cpm の段が曲線を割る。0 cpm を含む窓は選ばれず、含まない窓は外に速い点が残る
    const r = estimateWindow(curveOf([300, 0, 300, 100, 300]));
    expect(r.estimate.estimable).toBe(false);
    expect(r.estimate.notEstimableReason).toContain("条件を満たす窓がない");
    expect(r.plateau).toEqual([]);
  });

  it("2点しかなければ推定不能", () => {
    expect(estimateWindow(curveOf([300, 200])).estimate.estimable).toBe(false);
  });
});

describe("参考値であって主値ではない（ADR-0006、ADR-0015、ADR-0023）", () => {
  it("SDev 法が推定不能でも、窓探索は暫定主値にならない", () => {
    // 欠測段が多く SDev 法は推定しないが、窓探索は推定できる曲線
    const items: Item[] = [300, null, 300, null, 300, null, 300, null, 60, null, 10].map((v, i) => ({
      chartLogMAR: Math.round((1.3 - i * 0.1) * 10) / 10,
      status: v === null ? "unpresented_after_stop" : "read",
      timeSec: v === null ? null : 1800 / v,
      errorCount: v === null ? null : 0,
    }));
    const out = analyze(sessionOf(items));
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    const win = out.result.cps.find((e) => e.method === "mansfield_window_1996")!;
    expect(win.estimable).toBe(true);
    expect(out.result.selection.cpsMethod).not.toBe("mansfield_window_1996");
    expect(out.result.cpsConversion).toBeNull();
  });
});
