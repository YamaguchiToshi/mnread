/**
 * 最大読書速度 MRS（SPEC §5.4、ADR-0005、ADR-0022）
 *
 * 原典 §3.3 の定義本文は「臨界文字サイズ以上のときの読書速度の平均値」で、
 * 平均の種類を指定していない。標準値は**幾何平均**とする（ADR-0022）。原典の
 * 実装である MNJA（マニュアル §5 が名指しする分析ソフト）と、その後継の公式
 * iPad アプリがこの平均を用いている。
 *
 * §4.4 の計算例は平均読書時間から換算しているが、その場で「読み間違いを
 * 1つもしていないので」と条件を明示している。したがって平均時間方式は
 * プラトー内の全項目が誤り0のときにのみ有効であり、条件を外れたら null を返す。
 */

import { mean, sampleSd, type CurvePoint } from "./curve.js";
import type { MrsMethodId, MrsResult, VariantSpec } from "./types.js";

/**
 * プラトー集合から MRS を4方式ぶん算出する。
 * 標準値は幾何平均だが、ほかの方式も捨てずに並べる（ADR-0005、ADR-0022）。
 */
export function computeMrs(
  plateau: readonly CurvePoint[],
  spec: VariantSpec,
): readonly MrsResult[] {
  if (plateau.length === 0) {
    return (["geometric", "arithmetic", "pooled", "legacy_mean_time"] as const).map(
      (method): MrsResult => ({
        method,
        valueCpm: null,
        sdCpm: null,
        spreadPercent: null,
        n: 0,
        notApplicableReason: "プラトーが確定していない",
      }),
    );
  }

  const speeds = plateau.map((p) => p.speedCpm);
  const arithmetic = mean(speeds);
  const sd = plateau.length >= 2 ? sampleSd(speeds) : null;

  const results: MrsResult[] = [
    buildGeometric(plateau),
    {
      method: "arithmetic",
      valueCpm: arithmetic,
      sdCpm: sd,
      spreadPercent: null,
      n: plateau.length,
      notApplicableReason: null,
    },
    buildPooled(plateau, spec),
    buildLegacyMeanTime(plateau, spec),
  ];
  return results;
}

/**
 * 幾何平均（対数速度の平均を戻したもの）。標準値（ADR-0022）。
 *
 * 0 cpm の点は対数をとれない。プラトーは最大速度の集合なので通常は含まれないが、
 * 検者の目視判定が含めた場合は値を返さない。0 を幾何平均に入れると結果が 0 に
 * つぶれ、MRS として意味を持たないためである（MNJA でも ln 0 = −∞ の窓は選ばれない）。
 *
 * ばらつきは対数速度の標本標準偏差 s から 100(e^s − 1) % とする。MNJA が
 * 「sd= …%」として出していた量と同じである。
 */
function buildGeometric(plateau: readonly CurvePoint[]): MrsResult {
  const base: Pick<MrsResult, "method" | "sdCpm" | "n"> = {
    method: "geometric",
    sdCpm: null,
    n: plateau.length,
  };
  if (plateau.some((p) => !(p.speedCpm > 0))) {
    return {
      ...base,
      valueCpm: null,
      spreadPercent: null,
      notApplicableReason: "プラトー内に 0 cpm の点がある（幾何平均は対数をとるため算出できない）",
    };
  }
  const logs = plateau.map((p) => Math.log(p.speedCpm));
  return {
    ...base,
    valueCpm: Math.exp(mean(logs)),
    spreadPercent: logs.length >= 2 ? 100 * Math.expm1(sampleSd(logs)) : null,
    notApplicableReason: null,
  };
}

/** 総正読文字数 ÷ 総読書時間。時間が欠けている点があれば算出しない。 */
function buildPooled(
  plateau: readonly CurvePoint[],
  spec: VariantSpec,
): MrsResult {
  const base: Omit<MrsResult, "valueCpm" | "notApplicableReason"> = {
    method: "pooled" satisfies MrsMethodId,
    sdCpm: null,
    spreadPercent: null,
    n: plateau.length,
  };

  if (plateau.some((p) => p.timeSec === null || p.errorCount === null)) {
    return {
      ...base,
      valueCpm: null,
      notApplicableReason: "プラトー内に読書時間または誤り数が未記録の点がある",
    };
  }

  const totalTime = plateau.reduce((s, p) => s + (p.timeSec ?? 0), 0);
  if (totalTime <= 0) {
    return { ...base, valueCpm: null, notApplicableReason: "総読書時間が0以下" };
  }

  const totalCorrect = plateau.reduce(
    (s, p) => s + (spec.charactersPerItem - (p.errorCount ?? 0)),
    0,
  );
  return {
    ...base,
    valueCpm: (60 * totalCorrect) / totalTime,
    notApplicableReason: null,
  };
}

/**
 * 平均読書時間から換算する原典の計算例互換値。
 *
 * プラトー内の全項目が誤り0のときのみ有効。誤りを含む場合、
 * 「n0 文字 ÷ 平均時間」という式は意味を持たないため null を返す。
 */
function buildLegacyMeanTime(
  plateau: readonly CurvePoint[],
  spec: VariantSpec,
): MrsResult {
  const base: Omit<MrsResult, "valueCpm" | "notApplicableReason"> = {
    method: "legacy_mean_time" satisfies MrsMethodId,
    sdCpm: null,
    spreadPercent: null,
    n: plateau.length,
  };

  if (plateau.some((p) => p.timeSec === null || p.errorCount === null)) {
    return {
      ...base,
      valueCpm: null,
      notApplicableReason: "プラトー内に読書時間または誤り数が未記録の点がある",
    };
  }
  if (plateau.some((p) => p.errorCount !== 0)) {
    return {
      ...base,
      valueCpm: null,
      notApplicableReason:
        "プラトー内に読み損じのある点がある（原典 §4.4 は誤り0を条件としている）",
    };
  }

  const meanTime = mean(plateau.map((p) => p.timeSec ?? 0));
  if (meanTime <= 0) {
    return { ...base, valueCpm: null, notApplicableReason: "平均読書時間が0以下" };
  }
  return {
    ...base,
    valueCpm: (60 * spec.charactersPerItem) / meanTime,
    notApplicableReason: null,
  };
}

/** 標準値（幾何平均、ADR-0022）を取り出す補助。 */
export function primaryMrs(results: readonly MrsResult[]): MrsResult | null {
  return results.find((r) => r.method === "geometric") ?? null;
}
