/**
 * 窓探索（MNJA・公式 iPad アプリ）の CPS を合成曲線600本で測る
 *
 *   pnpm --filter @mnread/core report:window
 *
 * 測るのは3つ。
 *
 * 1. **単独の精度。** 族ごとに、推定できた割合・真値と完全一致・±0.1 logMAR 以内・
 *    平均の偏り。SDev 法（`plateau_sdev_v1`）と指数フィット（`expdecay_90`）も同じ表に並べる。
 * 2. **比較対象に加えた場合（案 A）。** 暫定主値は SDev 法のまま、窓探索の CPS を
 *    `CPS_METHOD_DISAGREEMENT` の比較対象に加える。silent-wrong は減る方向にしか動かないので、
 *    見るのは正常な曲線での誤発火の増え方。
 * 3. **暫定主値にした場合（案 B）。** SDev 法の代わりに窓探索を暫定主値にする。
 *    主値に依存するフラグ（`NO_PLATEAU`・`CPS_AT_BOUNDARY`・`PLATEAU_GAP`・`RA_ABOVE_CPS`・
 *    `HIGH_INFLUENCE_POINT`・`CPS_METHOD_DISAGREEMENT`）を窓探索の結果で計算し直し、
 *    ADR-0015 の最重要基準（誤った CPS を無警告で出さない）を満たすかを見る。
 *    計算し直しは `computeQualityFlags` を窓探索の推定値で呼ぶことで行う。比較対象の
 *    集合は SPEC §7 の名前で固定されているので、窓探索の推定値を `plateau_sdev_v1` の
 *    名前で渡す（中身は窓探索）。`HIGH_INFLUENCE_POINT` は SDev 法の1点抜きで
 *    計算されるため、窓探索の1点抜きで置き換える。`ZERO_SPEED_HANDLING_DIVERGES` は
 *    SDev 法のままで、合成曲線には 0 cpm の点がないので結果に効かない。
 *
 * テストではないので `pnpm test` からは走らない（diff-report.ts と同じ扱い）。
 */

import {
  SYNTHETIC_FAMILIES,
  generateFamily,
  type SyntheticCurve,
  type SyntheticFamily,
} from "@mnread/fixtures";

import {
  DEFAULT_ANALYSIS_OPTIONS,
  DEFAULT_ENABLED_CPS_METHODS,
  VARIANT_SPECS,
  analyze,
  buildCurve,
  compactLevels,
  computeQualityFlags,
  readingZones,
  resolveItems,
} from "../../src/index.js";
import type {
  AnalysisResult,
  CpsEstimate,
  CurvePoint,
  QualityFlag,
  SessionInput,
} from "../../src/index.js";
import { estimateWindow, type WindowResult, type WindowRule } from "./window.js";

const spec = VARIANT_SPECS["MNREAD-J"];
const CURVES_PER_FAMILY = 40;
const TOL = 0.1 + 1e-9;
const RULES: readonly WindowRule[] = ["mnja_1998", "ipad_app"];
const CLEAN_FAMILIES: readonly SyntheticFamily[] = ["clean_two_limb", "quantised_timing"];
/** 主値に依存するため、案 B で窓探索の結果から計算し直すフラグ */
const PRIMARY_DEPENDENT: readonly QualityFlag[] = [
  "NO_PLATEAU",
  "CPS_AT_BOUNDARY",
  "CPS_EXTRAPOLATED",
  "PLATEAU_GAP",
  "RA_ABOVE_CPS",
  "HIGH_INFLUENCE_POINT",
  "CPS_METHOD_DISAGREEMENT",
];

function toSession(c: SyntheticCurve): SessionInput {
  return {
    variant: "MNREAD-J",
    chartVersion: `synthetic/${c.family}/${c.seed}`,
    viewingDistanceCm: c.viewingDistanceCm,
    polarity: "black_on_white",
    eye: "both",
    sequenceDirection: "large_to_small",
    items: c.items.map((i) => ({
      chartLogMAR: i.chartLogMAR,
      status: i.status,
      timeSec: i.timeSec,
      errorCount: i.errorCount,
      viewingDistanceCm: null,
    })),
  };
}

/** 窓探索の結果を、品質フラグの計算に渡せる形にする（名前は plateau_sdev_v1 を借りる） */
function asEstimate(w: WindowResult): CpsEstimate {
  return {
    method: "plateau_sdev_v1",
    estimable: w.estimable,
    notEstimableReason: w.reason,
    cpsChartLogMAR: w.cpsChartLogMAR,
    cpsCorrectedLogMAR: w.cpsCorrectedLogMAR,
    extrapolated: false,
    plateauItemIndices: w.plateauItemIndices,
    fit: null,
  };
}

/** 窓探索の1点抜き（quality.ts の hasHighInfluencePoint と同じ手順） */
function windowHighInfluence(curve: readonly CurvePoint[], rule: WindowRule): boolean {
  const full = estimateWindow(curve, rule);
  if (!full.estimable || full.cpsCorrectedLogMAR === null) return false;
  for (let i = 0; i < curve.length; i++) {
    const alt = estimateWindow(compactLevels(curve.filter((_, j) => j !== i)), rule);
    if (!alt.estimable || alt.cpsCorrectedLogMAR === null) continue;
    if (Math.abs(alt.cpsCorrectedLogMAR - full.cpsCorrectedLogMAR) > TOL) return true;
  }
  return false;
}

interface Row {
  readonly family: SyntheticFamily;
  readonly expectation: string;
  readonly latent: number;
  readonly sdev: number | null;
  readonly exp90: number | null;
  /** 現行（SDev 法のプラトー）の標準 MRS（幾何平均） */
  readonly sdevMrs: number | null;
  readonly latentMrs: number;
  readonly win: Readonly<Record<WindowRule, WindowResult>>;
  /** 出荷既定構成のレビュー要求（基準線） */
  readonly reviewShipping: boolean;
  /** 案 A: 窓探索を比較対象に加えたときのレビュー要求 */
  readonly reviewA: Readonly<Record<WindowRule, boolean>>;
  /** 案 B: 窓探索を暫定主値にしたときのレビュー要求とフラグ */
  readonly reviewB: Readonly<Record<WindowRule, boolean>>;
  readonly flagsB: Readonly<Record<WindowRule, readonly QualityFlag[]>>;
}

function cpsOf(r: AnalysisResult, method: CpsEstimate["method"]): number | null {
  const e = r.cps.find((x) => x.method === method);
  return e?.estimable === true ? e.cpsCorrectedLogMAR : null;
}

function measure(c: SyntheticCurve): Row {
  const session = toSession(c);
  const out = analyze(session, { enabledCpsMethods: DEFAULT_ENABLED_CPS_METHODS });
  if (!out.ok) throw new Error(`${c.family}/${c.seed} が解析できない`);
  const r = out.result;
  const items = resolveItems(session, spec);
  const curve = buildCurve(items);
  const sdev = cpsOf(r, "plateau_sdev_v1");
  const exp90 = cpsOf(r, "expdecay_90");
  const exp90Estimate = r.cps.find((e) => e.method === "expdecay_90")!;

  const win = {} as Record<WindowRule, WindowResult>;
  const reviewA = {} as Record<WindowRule, boolean>;
  const reviewB = {} as Record<WindowRule, boolean>;
  const flagsB = {} as Record<WindowRule, readonly QualityFlag[]>;

  for (const rule of RULES) {
    const w = estimateWindow(curve, rule);
    win[rule] = w;

    // 案 A: 既存のレビュー要求に、窓探索と他の算出法の乖離を足す
    const others = [sdev, exp90].filter((x): x is number => x !== null);
    const disagrees =
      w.cpsCorrectedLogMAR !== null &&
      others.some((x) => Math.abs(x - w.cpsCorrectedLogMAR!) > 0.2 + 1e-9);
    reviewA[rule] = r.requiresReview || disagrees;

    // 案 B: 主値を窓探索に差し替えて、主値に依存するフラグを計算し直す
    const est = asEstimate(w);
    const plateau = curve.filter((p) => w.plateauItemIndices.includes(p.itemIndex));
    const zones = readingZones(r.readingAcuity, est, session.viewingDistanceCm, spec.standardDistanceCm, {
      curve,
      plateau,
      excludedItemIndices: [],
    });
    const recomputed = computeQualityFlags({
      curve,
      estimates: [est, exp90Estimate],
      selected: est,
      mrs: r.mrs,
      readingAcuity: r.readingAcuity,
      zones,
      selection: r.selection,
      hasLargeUnreadable: session.items.some((i) => i.status === "skipped_large_unreadable"),
      hasImplausibleValue: r.qualityFlags.includes("IMPLAUSIBLE_VALUE"),
      options: { ...DEFAULT_ANALYSIS_OPTIONS, enabledCpsMethods: DEFAULT_ENABLED_CPS_METHODS },
    });
    const flags = new Set<QualityFlag>([
      ...r.qualityFlags.filter((f) => !PRIMARY_DEPENDENT.includes(f)),
      ...recomputed.filter((f) => PRIMARY_DEPENDENT.includes(f) && f !== "HIGH_INFLUENCE_POINT"),
    ]);
    if (windowHighInfluence(curve, rule)) flags.add("HIGH_INFLUENCE_POINT");
    flagsB[rule] = [...flags];
    reviewB[rule] = flags.size > 0;
  }

  return {
    family: c.family,
    expectation: c.expectation,
    latent: c.latent.cpsChartLogMAR,
    sdev,
    exp90,
    sdevMrs: r.mrs.find((m) => m.method === r.selection.mrsMethod)?.valueCpm ?? null,
    latentMrs: c.latent.mrsCpm,
    win,
    reviewShipping: r.requiresReview,
    reviewA,
    reviewB,
    flagsB,
  };
}

const pct = (n: number, d: number): string => (d === 0 ? "—" : `${Math.round((100 * n) / d)}%`);
const within = (v: number | null, latent: number): boolean => v !== null && Math.abs(v - latent) <= TOL;
const exact = (v: number | null, latent: number): boolean => v !== null && Math.abs(v - latent) < 1e-9;

function accuracyCell(values: readonly (number | null)[], latents: readonly number[]): string {
  const n = values.length;
  const est = values.filter((v) => v !== null).length;
  const ex = values.filter((v, i) => exact(v, latents[i]!)).length;
  const w = values.filter((v, i) => within(v, latents[i]!)).length;
  const errs = values.flatMap((v, i) => (v === null ? [] : [v - latents[i]!]));
  const bias = errs.length === 0 ? "—" : (errs.reduce((a, b) => a + b, 0) / errs.length).toFixed(2);
  return `${pct(est, n)} / ${pct(ex, n)} / ${pct(w, n)} / ${bias}`;
}

function main(): void {
  const rows: Row[] = [];
  for (const family of SYNTHETIC_FAMILIES) {
    for (const c of generateFamily(family, CURVES_PER_FAMILY)) rows.push(measure(c));
  }

  console.log("# 窓探索の CPS — 合成曲線 600 本（15族 × 40本、generator synthetic/v1）\n");
  console.log("## 1. 単独の精度\n");
  console.log("各セルは「推定できた / 真値と完全一致 / ±0.1 以内 / 平均の偏り（logMAR、推定できたものだけ）」。\n");
  console.log("| 族 | 期待 | SDev 法 | 指数フィット90% | MNJA | 公式アプリ |");
  console.log("|---|---|---|---|---|---|");
  const totals = { sdev: [] as (number | null)[], exp90: [] as (number | null)[], mnja: [] as (number | null)[], app: [] as (number | null)[], lat: [] as number[] };
  for (const family of SYNTHETIC_FAMILIES) {
    const fr = rows.filter((r) => r.family === family);
    const lat = fr.map((r) => r.latent);
    const cols = [
      fr.map((r) => r.sdev),
      fr.map((r) => r.exp90),
      fr.map((r) => r.win.mnja_1998.cpsCorrectedLogMAR),
      fr.map((r) => r.win.ipad_app.cpsCorrectedLogMAR),
    ];
    totals.sdev.push(...cols[0]!); totals.exp90.push(...cols[1]!); totals.mnja.push(...cols[2]!); totals.app.push(...cols[3]!); totals.lat.push(...lat);
    const expect = fr[0]!.expectation === "cps_recoverable" ? "復元" : "要レビュー";
    console.log(`| ${family} | ${expect} | ${cols.map((v) => accuracyCell(v, lat)).join(" | ")} |`);
  }
  console.log(`| **全体** | | ${[totals.sdev, totals.exp90, totals.mnja, totals.app].map((v) => accuracyCell(v, totals.lat)).join(" | ")} |`);
  const fb = rows.filter((r) => r.win.ipad_app.fellBack).length;
  console.log(`\n公式アプリの規則で「採れる窓がなく全点を窓にした」曲線: ${fb} 本`);
  for (const family of SYNTHETIC_FAMILIES) {
    const n = rows.filter((r) => r.family === family && r.win.ipad_app.fellBack).length;
    if (n > 0) console.log(`  - ${family}: ${n} 本`);
  }

  console.log("\n### MRS（幾何平均）が潜在値の ±5% に入る割合\n");
  console.log("族の摂動（two_plateaux の大文字側 0.72 倍、外れ値など）は潜在値に入っていないので、族によっては外れて当然である。比べるのは方式どうしの差。\n");
  console.log("| 族 | SDev 法のプラトー | MNJA の窓 | 公式アプリの窓 |");
  console.log("|---|---|---|---|");
  const mrsOk = (v: number | null, latent: number): boolean => v !== null && Math.abs(v / latent - 1) <= 0.05;
  for (const family of SYNTHETIC_FAMILIES) {
    const fr = rows.filter((r) => r.family === family);
    console.log(
      `| ${family} | ${pct(fr.filter((r) => mrsOk(r.sdevMrs, r.latentMrs)).length, fr.length)} | ${pct(fr.filter((r) => mrsOk(r.win.mnja_1998.mrsCpm, r.latentMrs)).length, fr.length)} | ${pct(fr.filter((r) => mrsOk(r.win.ipad_app.mrsCpm, r.latentMrs)).length, fr.length)} |`,
    );
  }

  // 復元を期待する族での、SDev と窓探索の一致
  console.log("\n## 2. 案 A — 窓探索を比較対象に加える（暫定主値は SDev 法のまま）\n");
  console.log("| 族 | 出荷既定のレビュー率 | +MNJA | +公式アプリ | silent-wrong（出荷既定 → +MNJA / +公式アプリ） |");
  console.log("|---|---|---|---|---|");
  for (const family of SYNTHETIC_FAMILIES) {
    const fr = rows.filter((r) => r.family === family);
    const sw = (review: (r: Row) => boolean): number => fr.filter((r) => !within(r.sdev, r.latent) && !review(r)).length;
    console.log(
      `| ${family} | ${pct(fr.filter((r) => r.reviewShipping).length, fr.length)} | ${pct(fr.filter((r) => r.reviewA.mnja_1998).length, fr.length)} | ${pct(fr.filter((r) => r.reviewA.ipad_app).length, fr.length)} | ${sw((r) => r.reviewShipping)} → ${sw((r) => r.reviewA.mnja_1998)} / ${sw((r) => r.reviewA.ipad_app)} |`,
    );
  }
  const clean = rows.filter((r) => CLEAN_FAMILIES.includes(r.family));
  console.log(
    `\n正常な族（${CLEAN_FAMILIES.join("・")}）の誤発火: 出荷既定 ${pct(clean.filter((r) => r.reviewShipping).length, clean.length)}、+MNJA ${pct(clean.filter((r) => r.reviewA.mnja_1998).length, clean.length)}、+公式アプリ ${pct(clean.filter((r) => r.reviewA.ipad_app).length, clean.length)}（基準 < 20%）`,
  );

  console.log("\n## 3. 案 B — 窓探索を暫定主値にする（SDev 法の代わり）\n");
  console.log("silent-wrong = 主値の CPS が真値の ±0.1 を外れ（推定不能を含む）、かつレビュー要求なし。基準は全族で 0。\n");
  console.log("| 族 | SDev（現行） | MNJA | 公式アプリ | MNJA のレビュー率 | 公式アプリのレビュー率 |");
  console.log("|---|---|---|---|---|---|");
  let swTotal = { sdev: 0, mnja_1998: 0, ipad_app: 0 };
  for (const family of SYNTHETIC_FAMILIES) {
    const fr = rows.filter((r) => r.family === family);
    const swSdev = fr.filter((r) => !within(r.sdev, r.latent) && !r.reviewShipping).length;
    const sw = (rule: WindowRule): number =>
      fr.filter((r) => !within(r.win[rule].cpsCorrectedLogMAR, r.latent) && !r.reviewB[rule]).length;
    swTotal = { sdev: swTotal.sdev + swSdev, mnja_1998: swTotal.mnja_1998 + sw("mnja_1998"), ipad_app: swTotal.ipad_app + sw("ipad_app") };
    console.log(
      `| ${family} | ${swSdev} | ${sw("mnja_1998")} | ${sw("ipad_app")} | ${pct(fr.filter((r) => r.reviewB.mnja_1998).length, fr.length)} | ${pct(fr.filter((r) => r.reviewB.ipad_app).length, fr.length)} |`,
    );
  }
  console.log(`| **合計** | ${swTotal.sdev} | ${swTotal.mnja_1998} | ${swTotal.ipad_app} | | |`);
  console.log(
    `\n正常な族の誤発火（案 B）: MNJA ${pct(clean.filter((r) => r.reviewB.mnja_1998).length, clean.length)}、公式アプリ ${pct(clean.filter((r) => r.reviewB.ipad_app).length, clean.length)}（基準 < 20%）`,
  );
  const atypical = SYNTHETIC_FAMILIES.filter((f) => rows.find((r) => r.family === f)!.expectation === "review_required");
  const short = (rule: WindowRule): string[] =>
    atypical.filter((f) => {
      const fr = rows.filter((r) => r.family === f);
      return fr.filter((r) => r.reviewB[rule]).length / fr.length < 0.95;
    });
  console.log(
    `要レビューの族でレビュー率が 95% に届かない族（案 B）: MNJA ${short("mnja_1998").join("・") || "なし"}、公式アプリ ${short("ipad_app").join("・") || "なし"}`,
  );

  // silent-wrong の実例
  for (const rule of RULES) {
    const bad = rows.filter((r) => !within(r.win[rule].cpsCorrectedLogMAR, r.latent) && !r.reviewB[rule]);
    if (bad.length === 0) continue;
    console.log(`\n### 案 B の silent-wrong の例（${rule}）`);
    for (const r of bad.slice(0, 6)) {
      console.log(
        `- ${r.family}: 真値 ${r.latent.toFixed(1)}、窓探索 ${r.win[rule].cpsCorrectedLogMAR?.toFixed(1) ?? "推定不能"}${r.win[rule].fellBack ? "（全点）" : ""}、SDev ${r.sdev?.toFixed(1) ?? "推定不能"}`,
      );
    }
  }
}

main();
