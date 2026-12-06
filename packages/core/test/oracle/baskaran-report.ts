/**
 * Baskaran 2019 付録 S1 の実測曲線 101 本を、出荷既定の構成で analyze() に通す
 *
 *   pnpm --filter @mnread/core report:baskaran
 *
 * データは `references/baskaran2019-s1-curves.json`（CC BY 4.0、作り方と確かめたことは
 * `references/README.md`）。視覚障害者の実測曲線で、合成曲線では作りにくい崩れ方を含む。
 * 曲線はページ番号（#1〜#101）で呼ぶ。参加者の符号はデータに入っていない。
 *
 * **正解は付いていない。** 評定者 7 名の曲線ごとの値は付録にない。比べられるのは
 *   - 論文当時の `mnreadR` 2.1.4 の SDev 法（下の `mnreadr214`。論文の Fig 4 を再現する）との一致
 *   - 評定者の値の分布（Fig 5 のラスター図からの目読み。曲線ごとの照合はできない）
 * だけである。ここが出すのは「どこで、どれだけ食い違い、そのときレビュー要求が出たか」であって、
 * 精度ではない。
 *
 * 英語版（10 語・wpm）を MNREAD-J の入力に写す方法は `toSession` に書いた。日本語版の定数
 * （ADR-0001）を英語版に当てはめた結果なので、閾値の較正の根拠にはそのまま使わない。
 *
 * テストではないので `pnpm test` からは走らない（window-report.ts と同じ扱い）。
 */

import { readFileSync } from "node:fs";

import {
  DEFAULT_ENABLED_CPS_METHODS,
  VARIANT_SPECS,
  analyze,
  buildCurve,
  compactLevels,
  estimateSdev,
  resolveItems,
} from "../../src/index.js";
import type {
  AnalysisResult,
  CpsMethodId,
  ItemInput,
  QualityFlag,
  SessionInput,
} from "../../src/index.js";

const DATA_URL = new URL("../../../../references/baskaran2019-s1-curves.json", import.meta.url);
const spec = VARIANT_SPECS["MNREAD-J"];
const EPS = 1e-6;

/** 論文本文が判断の難しい例として挙げた曲線 */
const PAPER_AMBIGUOUS = [2, 31, 58, 70, 89] as const;
/** 論文 Fig 4 の表（SDev 法、n = 100） */
const PAPER_FIG4 = { mrsMean: 105, mrsSd: 41, cpsMean: 0.87, cpsSd: 0.27, n: 100 } as const;
/** 論文 Fig 5 の評定者の CPS の箱。ラスター図からの目読みで、おおよその値 */
const RATER_BOX_NOTE = "第1四分位 約 0.8、中央値 約 1.1、第3四分位 約 1.2、平均 約 1.0（Fig 5 の図からの目読み）";

interface S1Point {
  readonly correctedLogMAR: number;
  readonly wpm: number;
  readonly zeroSpeed: boolean;
}
interface S1Curve {
  readonly curve: number;
  readonly points: readonly S1Point[];
  readonly errorLabels: readonly { readonly correctedLogMAR: number; readonly errors: number }[];
}

const round1 = (x: number): number => Math.round(x * 10) / 10;

/* ------------------------------------------------------------------
   論文当時の mnreadR 2.1.4 の SDev 法（mansfield_algorithm_2019.R の挙動）
   ------------------------------------------------------------------
   英語版のデータそのもの（wpm）に当てる。写し方に依存しない基準線で、
   論文 Fig 4 の値を再現することを main() の最初で確かめる。
   oracle/mansfield.ts（2.1.7 の規則）とは次の点が違い、どれも論文の値の再現に要る。
     - 速さ 0 の行を落とし、残りを文字の小さい順に並べる。4 行未満なら推定不能
     - 窓は3行以上。窓の最小の文字は、最も小さい行を除く2番目以降から選ぶ
     - 条件 log(窓外の最大 wpm) < 窓の平均 − 1.96·SD（log wpm）を満たす窓のうち平均が最大のもの
     - MRS は CPS より大きいすべての行の wpm の算術平均（窓の上端で切らない） */
function mnreadr214(c: S1Curve): { cps: number; mrsWpm: number } | null {
  const rows = c.points
    .filter((p) => !p.zeroSpeed)
    .map((p) => ({ lm: p.correctedLogMAR, wpm: p.wpm }))
    .sort((a, b) => a.lm - b.lm);
  const n = rows.length;
  if (n <= 3) return null;
  const ln = rows.map((r) => Math.log(r.wpm));
  let best: number | null = null;
  let bestMean = 0;
  for (let i = 1; i < n - 1; i++) {
    for (let j = i + 2; j < n; j++) {
      const outside = rows.filter((_, k) => k < i || k > j).map((r) => r.wpm);
      if (outside.length === 0) continue;
      const w = ln.slice(i, j + 1);
      const m = mean(w);
      if (Math.log(Math.max(...outside)) < m - 1.96 * sd(w) && m > bestMean) {
        bestMean = m;
        best = i;
      }
    }
  }
  if (best === null) return null;
  const cps = rows[best]!.lm;
  return { cps, mrsWpm: mean(rows.filter((r) => r.lm > cps + EPS).map((r) => r.wpm)) };
}

/* ------------------------------------------------------------------
   英語版の記録を MNREAD-J の 19 段の入力に写す
   ------------------------------------------------------------------
     - 速さ: 1 行 30 文字とみなし、誤読数を 3 倍、読書時間 60·(10 − 誤読数)/wpm はそのまま。
       cpm はちょうど wpm の 3 倍になる（main() で確かめる）
     - 文字サイズ: チャートの最大を 1.3 とし、補正後 logMAR が元と同じになるよう測定距離を
       30·10^(−s) cm にする（s は補正後の最大 − 1.3 を 0.1 刻みに丸めたもの。負なら 0）
     - 速さ 0 の行 → attempted_unread（誤読数は入れない）
     - データの範囲内で点のない段 → presented_time_missing（誤読数 0）
     - データの範囲外の段 → unpresented_after_stop
     - 図に誤読数の数字がない行は誤読 0 として入れる */
function toSession(c: S1Curve): SessionInput {
  const lms = c.points.map((p) => p.correctedLogMAR);
  const maxC = Math.max(...lms);
  const minC = Math.min(...lms);
  const s = round1(Math.max(0, maxC - 1.3));
  if (minC - s < -0.5 - EPS) throw new Error(`#${c.curve}: チャートの範囲（1.3〜−0.5）に収まらない`);
  const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-3;
  const items: ItemInput[] = [];
  for (let k = 0; k < 19; k++) {
    const chartLogMAR = round1(1.3 - 0.1 * k);
    const corr = chartLogMAR + s;
    const p = c.points.find((q) => near(q.correctedLogMAR, corr));
    const base = { chartLogMAR, viewingDistanceCm: null };
    if (p !== undefined && p.zeroSpeed) {
      items.push({ ...base, status: "attempted_unread", timeSec: null, errorCount: null });
    } else if (p !== undefined) {
      const e = c.errorLabels.find((l) => near(l.correctedLogMAR, corr))?.errors ?? 0;
      items.push({ ...base, status: "read", timeSec: (60 * (10 - e)) / p.wpm, errorCount: 3 * e });
    } else if (corr < maxC && corr > minC) {
      items.push({ ...base, status: "presented_time_missing", timeSec: null, errorCount: 0 });
    } else {
      items.push({ ...base, status: "unpresented_after_stop", timeSec: null, errorCount: null });
    }
  }
  return {
    variant: "MNREAD-J",
    chartVersion: `baskaran2019-s1/#${c.curve}`,
    viewingDistanceCm: 30 * 10 ** -s,
    polarity: "black_on_white",
    eye: "both",
    sequenceDirection: "large_to_small",
    items,
  };
}

/* ------------------------------------------------------------------ */

interface Row {
  readonly curve: number;
  readonly session: SessionInput;
  readonly result: AnalysisResult;
  readonly cps: Readonly<Partial<Record<CpsMethodId, number | null>>>;
  readonly extrapolated: Readonly<Partial<Record<CpsMethodId, boolean>>>;
  /** 欠測段を詰めて（隣り合わせとして）計算し直した SDev 法の CPS */
  readonly sdevGapClosed: number | null;
  /** SDev 法のプラトーの下端のすぐ下の段が欠測か */
  readonly sdevStopsAtGap: boolean;
  readonly ref: { cps: number; mrsWpm: number } | null;
  readonly maxMeasured: number;
  readonly wpmSequence: readonly number[];
}

function mean(xs: readonly number[]): number {
  return xs.reduce((a, b) => a + b, 0) / xs.length;
}
function sd(xs: readonly number[]): number {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1));
}
/** R の quantile(type = 7) */
function quantile(xs: readonly number[], q: number): number {
  const s = [...xs].sort((a, b) => a - b);
  const h = (s.length - 1) * q;
  const lo = Math.floor(h);
  return s[lo]! + (h - lo) * ((s[Math.min(lo + 1, s.length - 1)] ?? s[lo]!) - s[lo]!);
}
const f2 = (x: number | null | undefined): string => (x === null || x === undefined ? "—" : x.toFixed(2));
const f1 = (x: number | null | undefined): string => (x === null || x === undefined ? "推定不能" : x.toFixed(1));

function measure(c: S1Curve): Row {
  const session = toSession(c);
  const out = analyze(session, { enabledCpsMethods: DEFAULT_ENABLED_CPS_METHODS });
  if (!out.ok) {
    const codes = out.issues.filter((i) => i.severity === "error").map((i) => i.code);
    throw new Error(`#${c.curve} が解析できない: ${codes.join(", ")}`);
  }
  const r = out.result;

  // 写し方の確認: 読めた行の cpm はちょうど wpm の 3 倍
  for (const item of r.items) {
    if (session.items[item.index]!.status !== "read") continue;
    const p = c.points.find((q) => Math.abs(q.correctedLogMAR - item.correctedLogMAR!) < 1e-3)!;
    if (Math.abs(item.speedCpm! / (3 * p.wpm) - 1) > 1e-9) {
      throw new Error(`#${c.curve}: cpm が wpm の 3 倍にならない`);
    }
  }

  const cps: Partial<Record<CpsMethodId, number | null>> = {};
  const extrapolated: Partial<Record<CpsMethodId, boolean>> = {};
  for (const e of r.cps) {
    cps[e.method] = e.estimable ? e.cpsCorrectedLogMAR : null;
    extrapolated[e.method] = e.extrapolated;
  }

  const curve = buildCurve(resolveItems(session, spec));
  const closed = estimateSdev(compactLevels(curve)).estimate;
  const sdevEst = r.cps.find((e) => e.method === "plateau_sdev_v1")!;
  let stopsAtGap = false;
  if (sdevEst.estimable) {
    // 19 段は大きい文字から並べてあるので、levelIndex + 1 がすぐ下の段
    const plateau = curve.filter((p) => sdevEst.plateauItemIndices.includes(p.itemIndex));
    const lowest = plateau.reduce((a, b) => (b.levelIndex > a.levelIndex ? b : a));
    const below = session.items[lowest.levelIndex + 1];
    stopsAtGap = below?.status === "presented_time_missing";
  }

  return {
    curve: c.curve,
    session,
    result: r,
    cps,
    extrapolated,
    sdevGapClosed: closed.estimable ? closed.cpsCorrectedLogMAR : null,
    sdevStopsAtGap: stopsAtGap,
    ref: mnreadr214(c),
    maxMeasured: Math.max(...c.points.map((p) => p.correctedLogMAR)),
    wpmSequence: [...c.points]
      .sort((a, b) => b.correctedLogMAR - a.correctedLogMAR)
      .map((p) => (p.zeroSpeed ? 0 : Math.round(p.wpm))),
  };
}

function distributionRow(label: string, values: readonly (number | null)[]): string {
  const v = values.filter((x): x is number => x !== null);
  return `| ${label} | ${v.length}/${values.length} | ${f2(mean(v))} ± ${f2(sd(v))} | ${f2(Math.min(...v))} | ${f2(quantile(v, 0.25))} | ${f2(quantile(v, 0.5))} | ${f2(quantile(v, 0.75))} | ${f2(Math.max(...v))} |`;
}

function agreementRow(label: string, a: readonly (number | null)[], b: readonly (number | null)[]): string {
  const d: number[] = [];
  a.forEach((x, i) => {
    const y = b[i];
    if (x !== null && y !== null && y !== undefined) d.push(x - y);
  });
  const n = d.length;
  const cnt = (pred: (x: number) => boolean): string => `${d.filter(pred).length}（${Math.round((100 * d.filter(pred).length) / n)}%）`;
  return `| ${label} | ${n} | ${cnt((x) => Math.abs(x) < 0.05)} | ${cnt((x) => Math.abs(x) <= 0.1 + EPS)} | ${cnt((x) => Math.abs(x) >= 0.3 - EPS)} | ${d.length === 0 ? "—" : (mean(d) >= 0 ? "+" : "") + f2(mean(d))} |`;
}

function main(): void {
  const data = JSON.parse(readFileSync(DATA_URL, "utf8")) as { curves: S1Curve[] };
  const curves = data.curves;

  // 0. 基準線が論文を再現することの確認。合わなければデータか基準線が壊れている
  const refs = curves.map(mnreadr214).filter((x): x is { cps: number; mrsWpm: number } => x !== null);
  const got = {
    n: refs.length,
    mrsMean: Math.round(mean(refs.map((x) => x.mrsWpm))),
    mrsSd: Math.round(sd(refs.map((x) => x.mrsWpm))),
    cpsMean: Math.round(100 * mean(refs.map((x) => x.cps))) / 100,
    cpsSd: Math.round(100 * sd(refs.map((x) => x.cps))) / 100,
  };
  for (const k of Object.keys(PAPER_FIG4) as (keyof typeof PAPER_FIG4)[]) {
    if (got[k] !== PAPER_FIG4[k]) {
      throw new Error(`mnreadR 2.1.4 の基準線が論文 Fig 4 と合わない: ${k} = ${got[k]}（論文 ${PAPER_FIG4[k]}）`);
    }
  }

  const rows = curves.map(measure);
  const col = (m: CpsMethodId): (number | null)[] => rows.map((r) => r.cps[m] ?? null);
  const sdev = col("plateau_sdev_v1");
  const win = col("mansfield_window_1996");
  const exp90 = col("expdecay_90");
  const ref = rows.map((r) => r.ref?.cps ?? null);
  const closed = rows.map((r) => r.sdevGapClosed);

  console.log("# Baskaran 2019 付録 S1 の実測曲線 101 本 — 出荷既定の構成での解析\n");
  console.log(`算出法: ${DEFAULT_ENABLED_CPS_METHODS.join("、")}（目視の CPS はない）。`);
  console.log(`仕様 ${rows[0]!.result.specVersion} / アルゴリズム ${rows[0]!.result.algorithmVersion}。101 本すべて入力エラーなく解析できた。`);
  console.log(
    `基準線（mnreadR 2.1.4 の SDev 法）: ${got.n} 本で MRS ${got.mrsMean} ± ${got.mrsSd} wpm、CPS ${got.cpsMean.toFixed(2)} ± ${got.cpsSd.toFixed(2)} logMAR。論文 Fig 4 と一致。`,
  );
  const provisional = new Map<string, number>();
  for (const r of rows) {
    const k = r.result.selection.cpsMethod ?? "なし";
    provisional.set(k, (provisional.get(k) ?? 0) + 1);
  }
  console.log(`暫定主値: ${[...provisional].map(([k, v]) => `${k} ${v} 本`).join("、")}。`);

  console.log("\n## 1. CPS の分布（補正後 logMAR）\n");
  console.log("| 算出法 | 推定できた本数 | 平均 ± SD | 最小 | 第1四分位 | 中央値 | 第3四分位 | 最大 |");
  console.log("|---|---|---|---|---|---|---|---|");
  console.log(distributionRow("SDev 法 v1（暫定主値）", sdev));
  console.log(distributionRow("指数フィット 90%", exp90));
  console.log(distributionRow("MNJA 互換（参考値）", win));
  console.log(distributionRow("mnreadR 2.1.4（論文の SDev 法）", ref));
  console.log(distributionRow("SDev 法 v1、欠測段を詰めた場合", closed));
  console.log(`\n評定者の平均（曲線ごとの値はない）: ${RATER_BOX_NOTE}`);

  console.log("\n## 2. MRS（標準の幾何平均）\n");
  const geoWpm = rows.map((r) => {
    const m = r.result.mrs.find((x) => x.method === r.result.selection.mrsMethod);
    return m?.valueCpm == null ? null : m.valueCpm / 3;
  });
  const g = geoWpm.filter((x): x is number => x !== null);
  console.log(`- 幾何平均の MRS: ${g.length} 本、${mean(g).toFixed(1)} ± ${sd(g).toFixed(1)} wpm（cpm ÷ 3）`);
  const ratios: number[] = [];
  rows.forEach((r, i) => {
    const x = geoWpm[i];
    if (x !== null && x !== undefined && r.ref !== null) ratios.push(x / r.ref.mrsWpm);
  });
  console.log(
    `- mnreadR 2.1.4 の MRS との比: 中央値 ${quantile(ratios, 0.5).toFixed(3)}、四分位 ${quantile(ratios, 0.25).toFixed(3)}〜${quantile(ratios, 0.75).toFixed(3)}、±10% 以内 ${ratios.filter((x) => Math.abs(x - 1) <= 0.1).length}/${ratios.length} 本`,
  );

  console.log("\n## 3. 算出法どうしの一致\n");
  console.log("| 組 | 両方推定できた本数 | 同じ値 | ±0.1 以内 | 0.3 以上離れる | 平均の差（前 − 後） |");
  console.log("|---|---|---|---|---|---|");
  console.log(agreementRow("SDev 法 v1 − mnreadR 2.1.4", sdev, ref));
  console.log(agreementRow("MNJA 互換 − mnreadR 2.1.4", win, ref));
  console.log(agreementRow("SDev 法 v1 − MNJA 互換", sdev, win));
  console.log(agreementRow("SDev 法 v1 − 指数フィット 90%", sdev, exp90));
  console.log(agreementRow("SDev 法 v1（欠測段を詰めた）− mnreadR 2.1.4", closed, ref));

  console.log("\n## 4. 欠測段\n");
  const missing = new Map<number, number>();
  for (const r of rows) {
    for (const it of r.session.items) {
      if (it.status === "presented_time_missing") missing.set(it.chartLogMAR, (missing.get(it.chartLogMAR) ?? 0) + 1);
    }
  }
  console.log("データの範囲内で点のない段（チャートの logMAR、写した後の値）:");
  for (const [lm, n] of [...missing].sort((a, b) => b[0] - a[0])) console.log(`- ${lm.toFixed(1)}: ${n} 本`);
  const changed = rows.filter(
    (r) => r.cps.plateau_sdev_v1 != null && r.sdevGapClosed !== null && Math.abs(r.cps.plateau_sdev_v1 - r.sdevGapClosed) > EPS,
  );
  const atGap = rows.filter((r) => r.sdevStopsAtGap);
  const stuck = changed.filter((r) => r.sdevStopsAtGap);
  const count = (rs: readonly Row[], pred: (r: Row) => boolean): number => rs.filter(pred).length;
  const tally = (rs: readonly Row[], key: (r: Row) => string): string => {
    const m = new Map<string, number>();
    for (const r of rs) m.set(key(r), (m.get(key(r)) ?? 0) + 1);
    return [...m].sort().map(([k, v]) => `${k} が ${v} 本`).join("、");
  };
  console.log(`\nSDev 法 v1 は欠測段をまたがない（SPEC §5.5.2）。`);
  console.log(`- プラトーの下端のすぐ下が欠測段: ${atGap.length} 本（CPS は ${tally(atGap, (r) => f1(r.cps.plateau_sdev_v1))}）`);
  console.log(`- 欠測段を詰めると CPS が変わる: ${changed.length} 本。うちプラトーが欠測段の手前で切れていたもの ${stuck.length} 本`);
  console.log(`  - 切れていた ${stuck.length} 本の CPS: ${tally(stuck, (r) => f1(r.cps.plateau_sdev_v1))}`);
  console.log(
    `  - そのうちレビュー要求あり ${count(stuck, (r) => r.result.requiresReview)} 本、\`PLATEAU_GAP\` あり ${count(stuck, (r) => r.result.qualityFlags.includes("PLATEAU_GAP"))} 本`,
  );
  console.log(`  - 該当: ${stuck.map((r) => `#${r.curve}（${f1(r.cps.plateau_sdev_v1)} → ${f1(r.sdevGapClosed)}）`).join("、")}`);

  console.log("\n## 5. レビュー要求\n");
  const reviewed = rows.filter((r) => r.result.requiresReview);
  console.log(`レビュー要求あり: ${reviewed.length}/${rows.length} 本\n`);
  const flagCount = new Map<QualityFlag, number>();
  for (const r of rows) for (const f of r.result.qualityFlags) flagCount.set(f, (flagCount.get(f) ?? 0) + 1);
  console.log("| フラグ | 本数 |");
  console.log("|---|---|");
  for (const [f, n] of [...flagCount].sort((a, b) => b[1] - a[1])) console.log(`| \`${f}\` | ${n} |`);
  const perCurve = new Map<number, number>();
  for (const r of rows) perCurve.set(r.result.qualityFlags.length, (perCurve.get(r.result.qualityFlags.length) ?? 0) + 1);
  console.log(`\n1 本あたりのフラグ数: ${[...perCurve].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k} 個 ${v} 本`).join("、")}`);

  const quiet = rows.filter((r) => !r.result.requiresReview);
  const quietOff = quiet.filter((r) => {
    const a = r.cps.plateau_sdev_v1;
    return a == null || r.ref === null || Math.abs(a - r.ref.cps) > 0.1 + EPS;
  });
  console.log(`\nレビュー要求のない ${quiet.length} 本（${quiet.map((r) => `#${r.curve}`).join("、")}）のうち、`);
  console.log(`SDev 法 v1 と mnreadR 2.1.4 の差が 0.1 を超える（または一方が推定不能）: ${quietOff.length} 本${quietOff.length > 0 ? `（${quietOff.map((r) => `#${r.curve}`).join("、")}）` : ""}`);

  console.log("\n## 6. 論文が判断の難しい例に挙げた曲線\n");
  console.log("| 曲線 | SDev 法 v1 | 指数フィット 90% | MNJA 互換 | mnreadR 2.1.4 | レビュー要求 | フラグ |");
  console.log("|---|---|---|---|---|---|---|");
  for (const k of PAPER_AMBIGUOUS) {
    const r = rows.find((x) => x.curve === k)!;
    console.log(
      `| #${k} | ${f2(r.cps.plateau_sdev_v1)} | ${f2(r.cps.expdecay_90)} | ${f2(r.cps.mansfield_window_1996)} | ${f2(r.ref?.cps)} | ${r.result.requiresReview ? "あり" : "なし"} | ${r.result.qualityFlags.join(", ")} |`,
    );
  }

  console.log("\n## 7. SDev 法 v1 と MNJA 互換が 0.5 以上離れる曲線\n");
  console.log("wpm は大きい文字から順（0 は速さ 0）。\n");
  console.log("| 曲線 | SDev 法 v1 | MNJA 互換 | mnreadR 2.1.4 | 欠測段を詰めた SDev | レビュー要求 | wpm |");
  console.log("|---|---|---|---|---|---|---|");
  for (const r of rows) {
    const a = r.cps.plateau_sdev_v1;
    const b = r.cps.mansfield_window_1996;
    if (a == null || b == null || Math.abs(a - b) < 0.5 - EPS) continue;
    console.log(
      `| #${r.curve} | ${f2(a)} | ${f2(b)} | ${f2(r.ref?.cps)} | ${f2(r.sdevGapClosed)} | ${r.result.requiresReview ? "あり" : "なし"} | ${r.wpmSequence.join(", ")} |`,
    );
  }

  console.log("\n## 8. 指数フィット 90% の外挿\n");
  const ext = rows.filter((r) => r.cps.expdecay_90 != null && r.cps.expdecay_90 > r.maxMeasured + EPS);
  const flaggedOnly = rows.filter((r) => r.cps.expdecay_90 == null && r.extrapolated.expdecay_90 === true);
  console.log(
    `測った最大の文字より大きい CPS を出した曲線: ${ext.length} 本。\`extrapolated\` が付いていたのは ${count(ext, (r) => r.extrapolated.expdecay_90 === true)} 本。`,
  );
  console.log(`（推定不能で \`extrapolated\` だけ付いた曲線が別に ${flaggedOnly.length} 本: ${flaggedOnly.map((r) => `#${r.curve}`).join("、")}）\n`);
  console.log("| 曲線 | 指数フィット 90% | 測った最大 | SDev 法 v1 | レビュー要求 |");
  console.log("|---|---|---|---|---|");
  for (const r of [...ext].sort((a, b) => (b.cps.expdecay_90 ?? 0) - (a.cps.expdecay_90 ?? 0))) {
    console.log(`| #${r.curve} | ${f2(r.cps.expdecay_90)} | ${f2(r.maxMeasured)} | ${f2(r.cps.plateau_sdev_v1)} | ${r.result.requiresReview ? "あり" : "なし"} |`);
  }
}

main();
