/**
 * 判読ゾーン（SPEC §5.8、ADR-0013）
 *
 * 患者・支援者向けレポートで文字サイズを「不可 / 努力 / 快適」の3帯に分ける。
 * **原典に規定がない本プロジェクト固有の裁定であり**（OPEN-7）、Phase 5 の
 * 実測較正対象である。
 *
 * 境界は RA と CPS の2点のみ。支援余裕 0.1 logMAR はここに入れない
 * （CPS〜CPS+0.1 では実際に最大読書速度が出ているため、「努力」に落とすと
 * 測定した事実と表示が食い違う）。余裕は `supportRange()` の推奨サイズ範囲
 * として別枠に出す。
 */

import { isNonStandardDistance, pointSizeAtDistance } from "./convert.js";
import type { CurvePoint } from "./curve.js";
import type {
  CpsEstimate,
  ReadingAcuityResult,
  ReadingZone,
  ReadingZoneId,
  ReadingZoneSet,
  ZoneSpeedRange,
} from "./types.js";

/**
 * 帯ごとの読む速さ（SPEC §5.8）を取るための点。
 *
 * `plateau` は主値の CPS を決めたプラトー P（MRS と同じ点の集合）。
 * `excludedItemIndices` は検者が外れ値として除外した点で、努力の帯の範囲に入れない。
 */
export interface ZoneSpeedSource {
  readonly curve: readonly CurvePoint[];
  readonly plateau: readonly CurvePoint[];
  readonly excludedItemIndices: readonly number[];
}

/**
 * 判読ゾーンを求める。
 *
 * CPS が推定不能、または RA が算出できない場合は `null` を返す。数値を出せない
 * ことを数値で表現しない（SPEC §5.5.4 と同じ規則）。
 *
 * RA > CPS の退化（誤りが多く RA の誤り項に押し上げられた場合）では、値を
 * 入れ替えず「努力」を空のゾーンとして返す。呼び出し側は `raAboveCps` を見て
 * `RA_ABOVE_CPS` を立てる。
 *
 * 各境界のポイントは**測定距離と標準距離の両方**を返す（SPEC §5.8）。ポイントは
 * 物理量であり、読む距離を決めなければ大きさが決まらない。
 *
 * 各帯には実測した読む速さの範囲を添える（SPEC §5.8「帯ごとの読む速さ」）。
 * 平均などの要約ではなく、実測の最小〜最大である。
 */
export function readingZones(
  readingAcuity: ReadingAcuityResult | null,
  cps: CpsEstimate | null,
  targetDistanceCm: number,
  standardDistanceCm: number,
  speeds: ZoneSpeedSource,
): ReadingZoneSet | null {
  if (readingAcuity === null) return null;
  if (cps === null || !cps.estimable || cps.cpsCorrectedLogMAR === null) return null;

  const ra = readingAcuity.raCorrectedLogMAR;
  const cpsLogMAR = cps.cpsCorrectedLogMAR;
  if (!Number.isFinite(ra) || !Number.isFinite(cpsLogMAR)) return null;

  const toPoint = (logMAR: number | null, distanceCm: number): number | null =>
    logMAR === null ? null : pointSizeAtDistance(logMAR, distanceCm);

  const excluded = new Set(speeds.excludedItemIndices);
  // 努力の帯：RA ≦ L < CPS。境界の比較は classifyZone と同じ向きにする
  const effortfulPoints = speeds.curve.filter(
    (p) =>
      !excluded.has(p.itemIndex) &&
      p.correctedLogMAR >= ra &&
      p.correctedLogMAR < cpsLogMAR,
  );

  const zone = (
    id: ReadingZoneId,
    min: number | null,
    max: number | null,
    points: readonly CurvePoint[],
  ): ReadingZone => {
    const empty = min !== null && max !== null && min >= max;
    return {
      id,
      minCorrectedLogMAR: min,
      maxCorrectedLogMAR: max,
      minPoint: toPoint(min, targetDistanceCm),
      maxPoint: toPoint(max, targetDistanceCm),
      minPointAtStandard: toPoint(min, standardDistanceCm),
      maxPointAtStandard: toPoint(max, standardDistanceCm),
      empty,
      // 空の帯（RA > CPS）には [RA, CPS) を満たす点がそもそも無いので、null になる
      speedRange: speedRangeOf(points),
    };
  };

  return {
    zones: [
      // 不可の帯は読めない帯として示す。RA 直下で測った速度は持ち込まない
      zone("unreadable", null, ra, []),
      zone("effortful", ra, cpsLogMAR, effortfulPoints),
      zone("comfortable", cpsLogMAR, null, speeds.plateau),
    ],
    cpsMethod: cps.method,
    cpsCorrectedLogMAR: cpsLogMAR,
    raCorrectedLogMAR: ra,
    raCensored: readingAcuity.censored,
    raAboveCps: ra > cpsLogMAR,
    targetDistanceCm,
    standardDistanceCm,
    nonStandardDistance: isNonStandardDistance(targetDistanceCm, standardDistanceCm),
  };
}

/** 点の速度の最小〜最大。点がなければ null（範囲がないことを数値で表さない） */
function speedRangeOf(points: readonly CurvePoint[]): ZoneSpeedRange | null {
  if (points.length === 0) return null;
  let minCpm = Number.POSITIVE_INFINITY;
  let maxCpm = Number.NEGATIVE_INFINITY;
  for (const p of points) {
    if (p.speedCpm < minCpm) minCpm = p.speedCpm;
    if (p.speedCpm > maxCpm) maxCpm = p.speedCpm;
  }
  return { minCpm, maxCpm, pointCount: points.length };
}

/**
 * ある文字サイズがどのゾーンに入るか。
 *
 * レポートが「この教材（○ pt）はどの帯か」を示すために使う。UI 側で
 * 境界と比較する算術を書かせないための関数である（ADR-0010）。
 * 退化（RA > CPS）では「努力」が空なので、この関数も「努力」を返さない。
 */
export function classifyZone(
  zones: ReadingZoneSet,
  correctedLogMAR: number,
): ReadingZoneId {
  if (correctedLogMAR < zones.raCorrectedLogMAR) return "unreadable";
  if (correctedLogMAR < zones.cpsCorrectedLogMAR) return "effortful";
  return "comfortable";
}
