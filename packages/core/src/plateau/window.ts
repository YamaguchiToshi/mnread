/**
 * 窓探索による臨界文字サイズ（`mansfield_window_1996`）— 参考値（SPEC §5.5.5、ADR-0023）
 *
 * Mansfield, Legge & Bane (1996) IOVS 37:1492 の付録 "Calculating Critical Print Size and
 * Maximum Reading Rate" の規則。旧公式解析ツール MNJA（SPEC §1.1 順位3）が同じ規則で CPS を
 * 求めていることは照合済みで、過去の MNJA の記録と突き合わせるために併記する。
 * 臨床の主値にも暫定主値にもしない（ADR-0006、ADR-0015）。
 *
 *   速さ    = ln(cpm)。0 cpm は −∞ として扱い、窓の外では常に「遅い」点になる
 *   窓      = チャート上で連続する3段以上の区間。両端の段は測定があること
 *             （内側の欠測段は飛ばす。SDev 法と違い、欠測段をまたぐ）
 *   条件    = 窓の外の測定点が、大きい文字の側・小さい文字の側とも
 *             窓の平均 m − max(2·s, 0.05·m) 以下（s は窓内 ln 速度の標本SD）
 *   選択    = 条件を満たす窓のうち m が最大のもの（同値なら先に見つかった窓）
 *   CPS     = その窓の最小の文字サイズ
 *   推定不能 = 条件を満たす窓がない（1996 付録も MNJA も代わりの扱いを持たない）
 *
 * 平均の 5% の下限は ln(cpm) の平均にかかるので、速度の単位（cpm）に依存する。
 * MNJA も cpm で計算しているので、そのまま写す。
 */

import type { CurvePoint } from "../curve.js";
import type { CpsEstimate } from "../types.js";

const METHOD = "mansfield_window_1996" as const;

/** 判定幅の SD 倍数（1996 付録の「2 × stdev」）。 */
export const WINDOW_SD_MULTIPLIER = 2;
/** 判定幅の下限（ln 速度の平均に対する割合。1996 付録の「0.05 × mean」）。 */
export const WINDOW_MIN_FRACTION = 0.05;
/** 窓がチャート上で占める最小の段数。 */
export const WINDOW_MIN_LEVELS = 3;

export interface WindowResult {
  readonly estimate: CpsEstimate;
  /** CPS を決めた窓の点。推定不能なら空 */
  readonly plateau: readonly CurvePoint[];
}

function lnSpeed(p: CurvePoint): number {
  return p.speedCpm > 0 ? Math.log(p.speedCpm) : -Infinity;
}

function notEstimable(reason: string): WindowResult {
  return {
    estimate: {
      method: METHOD,
      estimable: false,
      notEstimableReason: reason,
      cpsChartLogMAR: null,
      cpsCorrectedLogMAR: null,
      extrapolated: false,
      plateauItemIndices: [],
      fit: null,
    },
    plateau: [],
  };
}

export function estimateWindow(curve: readonly CurvePoint[]): WindowResult {
  // チャートの段順（大きい文字から）。levelIndex は欠測段も数えた通し番号
  const points = [...curve].sort((a, b) => a.levelIndex - b.levelIndex);
  if (points.length < WINDOW_MIN_LEVELS) {
    return notEstimable(`測定点が ${points.length} 点しかない（窓には3段以上が要る）`);
  }
  const ln = points.map(lnSpeed);

  let bestMean = -Infinity;
  let best: readonly [number, number] | null = null;

  for (let a = 0; a < points.length; a += 1) {
    for (let b = a + 1; b < points.length; b += 1) {
      if (points[b]!.levelIndex - points[a]!.levelIndex < WINDOW_MIN_LEVELS - 1) continue;
      const xs = ln.slice(a, b + 1);
      const m = xs.reduce((s, x) => s + x, 0) / xs.length;
      if (!Number.isFinite(m)) continue; // 0 cpm を含む窓は選ばない
      const s = Math.sqrt(xs.reduce((acc, x) => acc + (x - m) ** 2, 0) / (xs.length - 1));
      const limit = m - Math.max(WINDOW_SD_MULTIPLIER * s, WINDOW_MIN_FRACTION * m);
      let separated = true;
      for (let i = 0; i < points.length && separated; i += 1) {
        if (i >= a && i <= b) continue;
        if (ln[i]! > limit) separated = false;
      }
      if (!separated) continue;
      if (m > bestMean) {
        bestMean = m;
        best = [a, b];
      }
    }
  }

  if (best === null) {
    return notEstimable("条件を満たす窓がない（窓の外にも同じくらい速い点がある）");
  }

  const plateau = points.slice(best[0], best[1] + 1);
  const cps = plateau[plateau.length - 1]!; // 段順なので末尾が最小の文字
  return {
    estimate: {
      method: METHOD,
      estimable: true,
      notEstimableReason: null,
      cpsChartLogMAR: cps.chartLogMAR,
      cpsCorrectedLogMAR: cps.correctedLogMAR,
      extrapolated: false,
      plateauItemIndices: plateau.map((p) => p.itemIndex),
      fit: null,
    },
    plateau,
  };
}
