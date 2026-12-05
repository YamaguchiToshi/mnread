/**
 * 照合用オラクル — 窓探索による CPS（MNJA と公式 iPad アプリ）
 *
 * 製品の実装ではなく、合成曲線で性能を測るための**比較対象**である（ADR-0014 と同じ
 * 扱い。`src/` には置かない）。算出法の中身と根拠は `docs/official-ipad-app.md`。
 *
 * - `mnja_1998`: Mansfield ほか 1996 付録の窓探索。MNJA と同じ規則であることは手元で
 *   照合済み（docs/official-ipad-app.md §1.2）。ln(cpm)、窓はチャート上で3段以上にわたり、
 *   両端の段は測定がある。窓の外の測定点は両側とも min(0.95·m, m − 2·s) 以下。
 *   平均最大の窓を採る。採れる窓がなければ推定不能。
 * - `ipad_app`: 公式 iPad アプリ（J/Jk v1.14・v1.17）の書き出し4件から逆算した規則。
 *   判定幅は 1.96·s だけ（5% の下限なし）、窓は測定点3点以上、採れる窓がなければ
 *   正の速度の全点を窓とする。書き出しで確かめられない細部（欠測段の扱い）は MNJA に
 *   揃えた。
 *
 * どちらも `buildCurve()` の出力をそのまま受け取る。0 cpm の点は ln = −∞ として
 * 窓の外では常に「遅い」点になり、窓の中に入ると平均が −∞ になって選ばれない。
 */

import type { CurvePoint } from "../../src/curve.js";

export type WindowRule = "mnja_1998" | "ipad_app";

export interface WindowResult {
  readonly rule: WindowRule;
  readonly estimable: boolean;
  readonly reason: string | null;
  readonly cpsCorrectedLogMAR: number | null;
  readonly cpsChartLogMAR: number | null;
  /** プラトーに含まれる items のインデックス */
  readonly plateauItemIndices: readonly number[];
  /** 採れる窓がなく全点を窓にしたか（ipad_app のみ） */
  readonly fellBack: boolean;
  /** MRS（幾何平均）。両規則とも exp(窓内 ln 速度の平均) */
  readonly mrsCpm: number | null;
}

function mean(xs: readonly number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}

function sampleSd(xs: readonly number[]): number {
  if (xs.length < 2) return Number.NaN;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}

function notEstimable(rule: WindowRule, reason: string): WindowResult {
  return {
    rule,
    estimable: false,
    reason,
    cpsCorrectedLogMAR: null,
    cpsChartLogMAR: null,
    plateauItemIndices: [],
    fellBack: false,
    mrsCpm: null,
  };
}

function fromWindow(rule: WindowRule, win: readonly CurvePoint[], fellBack: boolean): WindowResult {
  // CPS は窓のうち最も小さい文字
  const smallest = win.reduce((a, b) => (b.correctedLogMAR < a.correctedLogMAR ? b : a));
  return {
    rule,
    estimable: true,
    reason: null,
    cpsCorrectedLogMAR: smallest.correctedLogMAR,
    cpsChartLogMAR: smallest.chartLogMAR,
    plateauItemIndices: win.map((p) => p.itemIndex),
    fellBack,
    mrsCpm: Math.exp(mean(win.map((p) => Math.log(p.speedCpm)))),
  };
}

export function estimateWindow(curve: readonly CurvePoint[], rule: WindowRule): WindowResult {
  // チャートの段順（大きい文字から）。levelIndex は欠測段も数えた通し番号
  const points = [...curve].sort((a, b) => a.levelIndex - b.levelIndex);
  if (points.length === 0) return notEstimable(rule, "測定点がない");
  const ln = (p: CurvePoint): number => (p.speedCpm > 0 ? Math.log(p.speedCpm) : -Infinity);

  let best: { mean: number; win: CurvePoint[] } | null = null;

  for (let a = 0; a < points.length; a++) {
    for (let b = a + 1; b < points.length; b++) {
      const lo = points[a]!;
      const hi = points[b]!;
      const win = points.slice(a, b + 1);
      if (rule === "mnja_1998") {
        // 段の差で3段以上（両端は測定のある段。内側の欠測段は飛ばす）
        if (hi.levelIndex - lo.levelIndex < 2) continue;
      } else if (win.length < 3) {
        continue; // 測定点3点以上
      }
      const xs = win.map(ln);
      const m = mean(xs);
      if (!Number.isFinite(m)) continue; // 0 cpm を含む窓は選ばれない
      const s = sampleSd(xs);
      const limit =
        rule === "mnja_1998" ? Math.min(0.95 * m, m - 2 * s) : m - 1.96 * s;
      if (Number.isNaN(limit)) continue;
      const outside = [...points.slice(0, a), ...points.slice(b + 1)];
      // 窓の外のどれか1点でも閾値を超えたら不採用。窓が全範囲なら外は空で、
      // 1996 付録の規則では採れる。iPad アプリの逆算では、
      // 全範囲の窓は「採れる窓がない」ときの代わりの扱いとしてだけ現れる。
      if (outside.length === 0 && rule === "ipad_app") continue;
      if (outside.some((p) => ln(p) > limit)) continue;
      if (best === null || m > best.mean) best = { mean: m, win };
    }
  }

  if (best !== null) return fromWindow(rule, best.win, false);
  if (rule === "mnja_1998") return notEstimable(rule, "条件を満たす窓がない（MNJA は代わりの扱いを持たない）");

  const positive = points.filter((p) => p.speedCpm > 0);
  if (positive.length === 0) return notEstimable(rule, "正の速度の点がない");
  return fromWindow(rule, positive, true);
}
