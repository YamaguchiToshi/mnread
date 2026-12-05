/**
 * 出力3系統（Phase 4、SPEC §8.2）
 *
 * 出力は「後から読んだ人が、その値の出どころを追えるか」で評価する。
 * したがって主眼は体裁ではなく、次が欠けていないことである。
 *
 *   - CPS には必ず算出法 ID が付く。「CPS 0.6 logMAR」だけの行を作らない（ADR-0006）
 *   - MRS は4方式すべて出る。標準は幾何平均（ADR-0005、ADR-0022）
 *   - 測定距離と距離補正が必ず入る（SPEC §8.1）
 *   - 生データは丸めない（ADR-0003）。氏名を含まない（SPEC §8.2.3）
 *   - 判読ゾーンは患者向けレポートにだけ出し、EMR と生データには持ち込まない（ADR-0013）
 */

import { analyze, type AnalysisResult, type ReadingZone } from "@mnread/core";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { App } from "../src/App.js";
import { formatCpm, formatPercent } from "../src/format.js";
import { CPS_METHOD_LABEL } from "../src/labels.js";
import { buildEmrText } from "../src/output/emrText.js";
import { PatientReport } from "../src/output/PatientReport.js";
import { sampleRequested } from "../src/sample/sampleSession.js";
import {
  buildExportCsv,
  buildExportJson,
  exportFileBaseName,
} from "../src/output/exportData.js";
import { enterCleanTwoLimb } from "./support/cleanCurve.js";
import { enterWorkedExample, workedExampleSession } from "./support/workedExample.js";

/** 原典 §4 の測定例を core に通したもの。検者の判定は入れていない。 */
function workedExampleResult(overrides = {}): AnalysisResult {
  const outcome = analyze(workedExampleSession(), overrides);
  if (!outcome.ok) throw new Error("測定例の解析が通らなかった");
  return outcome.result;
}

/* ============================================================
   電子カルテ用テキスト（SPEC §8.2.1）
   ============================================================ */

describe("電子カルテ用テキスト", () => {
  const text = buildEmrText(workedExampleResult());
  const lines = text.split("\n");

  it("測定距離と距離補正を必ず含む", () => {
    expect(text).toContain("測定距離: 15.0 cm");
    expect(text).toContain("距離補正 +0.30 logMAR");
  });

  it("読書視力を原典の値で出す", () => {
    expect(text).toContain("読書視力 RA: 1.10 logMAR");
    expect(text).toContain("小数視力 0.08");
  });

  it("CPS には必ず算出法が付く（値だけの行を作らない）", () => {
    const methodNames = Object.values(CPS_METHOD_LABEL);
    const bare = lines.filter(
      (line) =>
        line.includes("CPS") &&
        line.includes("logMAR") &&
        // 品質フラグの説明文は CPS の値を報告する行ではない
        // （「算出法によって CPS が 0.2 logMAR を超えて食い違う」など）
        !line.startsWith("  - ") &&
        !methodNames.some((name) => line.includes(name)),
    );
    expect(bare).toEqual([]);
    expect(text).toContain("1.40 logMAR ＝ SDev法 v1（自動）");
  });

  it("目視判定がない場合、自動値が暫定の主値であることを明示する", () => {
    expect(text).toContain("検者の目視判定が未実施のため、自動値を暫定の主値としている");
  });

  it("MNJA 互換の窓探索を参考値として併記する（ADR-0023）", () => {
    expect(text).toContain("    窓探索（Mansfield 1996・MNJA 互換、参考）: 1.40 logMAR");
    // 主値の行には出ない
    expect(text).toContain("1.40 logMAR ＝ SDev法 v1（自動）");
  });

  it("MRS を4方式とも出し、標準は幾何平均（ADR-0005、ADR-0022）", () => {
    expect(text).toContain(
      "プラトー内の幾何平均（標準。MNJA・公式アプリと同じ）: 412 cpm（n=3、ばらつき ±5.4%）",
    );
    expect(text).toContain("プラトー内の算術平均: 412 cpm（n=3、SD=22）");
    expect(text).toContain("平均時間からの換算（原典 §4.4 の計算例）: 411 cpm");
    expect(text).toContain("総正読文字数 ÷ 総時間: 411 cpm");
  });

  it("推奨サイズは CPS 相当と支援余裕を分けて書く（SPEC §5.7）", () => {
    expect(text).toContain("下限");
    expect(text).toContain("CPS 相当。最大速度を支える最小サイズ");
    expect(text).toContain("上限");
    expect(text).toContain("支援余裕 +0.10 logMAR");
    // 1つの推奨値に混ぜていない
    expect(text).not.toMatch(/推奨文字サイズ: *[0-9.]+ pt$/m);
  });

  it("判読ゾーンは持ち込まない（患者向けレポート専用・ADR-0013）", () => {
    expect(text).not.toContain("快適");
    expect(text).not.toContain("努力");
  });

  it("仕様版とアルゴリズム版を必ず添える（SPEC §10）", () => {
    expect(text).toContain("仕様 0.8.0 / アルゴリズム 0.7.0");
  });

  it("上書きした判定は理由つきで残る（SPEC §8.4）", () => {
    const auto = workedExampleResult().cps.find((e) => e.method === "plateau_sdev_v1")!;
    const overridden = buildEmrText(
      workedExampleResult({
        manualPlateau: {
          plateauItemIndices: auto.plateauItemIndices.slice(0, 2),
          excludedItemIndices: [],
          exclusionReasons: {},
        },
        overrideReason: "1.1 logMAR は読み直しがあり速度が過大",
      }),
    );
    expect(overridden).toContain("判定の上書き");
    expect(overridden).toContain("理由: 1.1 logMAR は読み直しがあり速度が過大");
  });

  it("理由のない上書きは、未記録であることを隠さない", () => {
    const auto = workedExampleResult().cps.find((e) => e.method === "plateau_sdev_v1")!;
    const overridden = buildEmrText(
      workedExampleResult({
        manualPlateau: {
          plateauItemIndices: auto.plateauItemIndices.slice(0, 2),
          excludedItemIndices: [],
          exclusionReasons: {},
        },
      }),
    );
    expect(overridden).toContain("理由: （未記録）");
    expect(overridden).toContain("OVERRIDE_REASON_MISSING");
  });
});

/* ============================================================
   生データ書き出し（SPEC §8.2.3）
   ============================================================ */

describe("生データ書き出し", () => {
  const result = workedExampleResult();

  it("CSV は1行 = 1読み材料で、丸めずに書く", () => {
    const csv = buildExportCsv(result);
    // 1.3 logMAR の速度は 404.4943820224719。表示用の 404 に丸めない
    expect(csv).toContain("404.4943820224719");
    expect(csv).not.toMatch(/^0,1\.3,[^,]*,read,4\.45,0,404,/m);
  });

  it("CSV に距離補正と算出法 ID が入る", () => {
    const csv = buildExportCsv(result);
    expect(csv).toContain("viewingDistanceCm,15");
    expect(csv).toContain("distanceCorrectionLogMAR,0.3010299956639812");
    expect(csv).toContain("selectedCpsMethod,plateau_sdev_v1");
    expect(csv).toContain("plateau_sdev_v1,true,1.1,1.4010299956639813");
  });

  it("0 cpm は 0 と書き、欠測は空欄にする（ADR-0002）", () => {
    const csv = buildExportCsv(result);
    const rows = csv.split("\n");
    // 0.5 logMAR は不読 = 測定された 0 cpm。時間と誤り数は持たない
    const unread = rows.find((r) => r.startsWith("8,0.5,"))!;
    expect(unread).toContain("attempted_unread,,,0,");
    // 未提示の行は速度そのものが欠測
    const unpresented = rows.find((r) => r.startsWith("9,0.4,"))!;
    expect(unpresented).toContain("unpresented_after_stop,,,,");
  });

  it("氏名欄を持たない", () => {
    const csv = buildExportCsv(result);
    const json = buildExportJson(result);
    expect(csv).not.toMatch(/\bname\b/i);
    expect(json).not.toMatch(/"(name|patientName|fullName)"/i);
    // ID は残す
    expect(csv).toContain("subjectId,HK");
  });

  it("JSON はフル精度の解析結果をそのまま含む", () => {
    const parsed = JSON.parse(buildExportJson(result)) as {
      specVersion: string;
      result: AnalysisResult;
    };
    expect(parsed.specVersion).toBe("0.8.0");
    // 表示は 1.10 だが、書き出しは倍精度のまま出る（ADR-0003）
    expect(parsed.result.readingAcuity!.raCorrectedLogMAR).toBeCloseTo(
      1.0976966623306477,
      12,
    );
    expect(String(parsed.result.readingAcuity!.raCorrectedLogMAR).length).toBeGreaterThan(
      "1.10".length,
    );
    expect(parsed.result.selection.cpsMethod).toBe("plateau_sdev_v1");
    expect(parsed.result.zones!.cpsMethod).toBe("plateau_sdev_v1");
  });

  it("ファイル名は ID と実施日まで。氏名を使わない", () => {
    expect(exportFileBaseName(result)).toBe("mnread_HK_2002-05-18");
  });

  it("ID も日付もなければ既定名になる", () => {
    const { subject: _omitted, ...anonymous } = workedExampleSession();
    const outcome = analyze(anonymous);
    if (!outcome.ok) throw new Error("解析が通らなかった");
    expect(exportFileBaseName(outcome.result)).toBe("mnread");
  });
});

/* ============================================================
   A4 レポート（SPEC §8.2.2）— 画面を通して確認する
   ============================================================ */

async function openOutput(): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup();
  render(<App />);
  await enterWorkedExample(user);
  await user.click(screen.getByTestId("tab-output"));
  return user;
}

describe("A4 患者・支援者向けレポート", () => {
  it("判読ゾーンを3帯で示し、境界を logMAR と pt の両方で書く", async () => {
    await openOutput();

    const rows = screen.getAllByTestId("zone-row");
    expect(rows.map((r) => r.getAttribute("data-zone"))).toEqual([
      "unreadable",
      "effortful",
      "comfortable",
    ]);

    // 快適の下端は CPS そのもの（1.40 logMAR）。CPS + 0.1 ではない（ADR-0013）
    const comfortable = rows.find((r) => r.getAttribute("data-zone") === "comfortable")!;
    expect(comfortable).toHaveTextContent("≧ 1.40");
    expect(comfortable).not.toHaveTextContent("1.50");
    expect(comfortable).toHaveTextContent("pt 以上");

    // 努力ゾーンは RA〜CPS
    const effortful = rows.find((r) => r.getAttribute("data-zone") === "effortful")!;
    expect(effortful).toHaveTextContent("1.10 〜 1.40");
  });

  /*
   * pt は物理量であり、読む距離を決めなければ大きさが決まらない。測定例は
   * 15cm 測定なので、標準の 30cm で読む場合はちょうど倍の文字が要る。
   * どちらの距離の数字なのか紙面から分からない状態は、そのまま取り違えになる
   * （視能訓練士レビュー 2026-08）。
   */
  it("標準距離と違う距離で測ったときは、両方の距離での大きさを併記する", async () => {
    await openOutput();

    const table = screen.getByTestId("zone-table");
    expect(table).toHaveTextContent("15 cm で読むとき");
    expect(table).toHaveTextContent("30 cm で読むとき");

    const comfortable = screen
      .getAllByTestId("zone-row")
      .find((r) => r.getAttribute("data-zone") === "comfortable")!;
    // CPS 1.40 logMAR: 15cm で 35 pt、30cm では 70 pt
    expect(comfortable).toHaveTextContent("35 pt 以上");
    expect(within(comfortable).getByTestId("zone-point-standard")).toHaveTextContent(
      "70 pt 以上",
    );

    const support = screen.getByTestId("support-range");
    expect(support).toHaveTextContent("15 cm で読むとき");
    expect(screen.getByTestId("support-lower-standard")).toHaveTextContent(
      "30 cm で読むときは 70 ポイント",
    );
    expect(screen.getByTestId("support-upper-standard")).toHaveTextContent(
      "30 cm で読むときは 88 ポイント",
    );
  });

  it("標準距離で測ったときは1組だけを、距離を明記して出す", async () => {
    const user = userEvent.setup();
    render(<App />);
    await enterCleanTwoLimb(user); // 視距離 30cm
    await user.click(screen.getByTestId("tab-output"));

    const table = screen.getByTestId("zone-table");
    expect(table).toHaveTextContent("30 cm で読むとき");
    // 同じ数字を2列並べない
    expect(within(table).queryAllByTestId("zone-point-standard")).toEqual([]);
    expect(screen.queryByTestId("support-lower-standard")).toBeNull();
    expect(screen.getByTestId("support-range")).toHaveTextContent("30 cm で読むとき");
  });

  it("帯ごとの読む速さを、core の実測範囲から「1分間に約N文字からM文字」で書く（#5）", async () => {
    await openOutput();
    const zones = workedExampleResult().zones!;
    const speedOf = (id: string): HTMLElement | undefined =>
      screen.queryAllByTestId("zone-speed").find((e) => e.getAttribute("data-zone") === id);

    const effortful = zones.zones.find((z) => z.id === "effortful")!.speedRange!;
    const comfortable = zones.zones.find((z) => z.id === "comfortable")!.speedRange!;
    expect(speedOf("effortful")).toHaveTextContent(
      `1分間に約${formatCpm(effortful.minCpm)}文字から${formatCpm(effortful.maxCpm)}文字`,
    );
    expect(speedOf("comfortable")).toHaveTextContent(
      `1分間に約${formatCpm(comfortable.minCpm)}文字から${formatCpm(comfortable.maxCpm)}文字`,
    );
    // 原典 §4 の測定例：努力 124.9〜197.4 cpm、快適（プラトー）394.7〜436.9 cpm
    expect(speedOf("effortful")).toHaveTextContent(/^1分間に約125文字から197文字$/);
    expect(speedOf("comfortable")).toHaveTextContent(/^1分間に約395文字から437文字$/);
    // 不可の帯には速度を書かない
    expect(speedOf("unreadable")).toBeUndefined();
  });

  it("読む速さは距離補正の対象ではないので、2距離併記でも大きさの列にまたがる1行で書く", async () => {
    await openOutput();
    const table = screen.getByTestId("zone-table");
    expect(table).toHaveTextContent("15 cm で読むとき");
    const speeds = screen.getAllByTestId("zone-speed");
    expect(speeds).toHaveLength(2);
    for (const cell of speeds) expect(cell).toHaveAttribute("colspan", "2");
    // 区分・読みやすさ・logMAR は、大きさの行と速さの行にまたがる
    const effortful = screen
      .getAllByTestId("zone-row")
      .find((r) => r.getAttribute("data-zone") === "effortful")!;
    expect(effortful.querySelector("th")).toHaveAttribute("rowspan", "2");
  });

  it("標準距離の紙面では、速さの行は大きさの列1つの下に書く", async () => {
    const user = userEvent.setup();
    render(<App />);
    await enterCleanTwoLimb(user); // 視距離 30cm
    await user.click(screen.getByTestId("tab-output"));
    const speeds = screen.getAllByTestId("zone-speed");
    expect(speeds.length).toBeGreaterThan(0);
    for (const cell of speeds) expect(cell).toHaveAttribute("colspan", "1");
  });

  /*
   * 2距離併記の紙面は、表に速さの行を足すと A4 の本文 267 mm を約 6 mm 超えた。
   * 曲線を低くして1枚に収める。標準距離の紙面は収まるので既定の高さのまま。
   */
  it("2距離併記の紙面だけ、曲線の図を低くして1枚に収める", async () => {
    await openOutput(); // 15cm
    const svg = within(screen.getByTestId("patient-report")).getByTestId("speed-curve");
    expect(svg).toHaveAttribute("viewBox", "0 0 640 340");
    cleanup();

    const user = userEvent.setup();
    render(<App />);
    await enterCleanTwoLimb(user); // 30cm
    await user.click(screen.getByTestId("tab-output"));
    const standard = within(screen.getByTestId("patient-report")).getByTestId("speed-curve");
    expect(standard).toHaveAttribute("viewBox", "0 0 640 400");
  });

  it("通常の紙面に透かしを重ねない", async () => {
    await openOutput();
    expect(screen.queryByTestId("report-watermark")).toBeNull();
  });

  it("新聞の文字に対する倍率は患者向けの紙に載せない", async () => {
    // 現場での説明に合わないため落とした（視能訓練士レビュー 2026-08）。
    // M値は電子カルテ用テキストと書き出しには残る。
    await openOutput();
    expect(screen.getByTestId("patient-report")).not.toHaveTextContent("新聞");
    expect(screen.getByTestId("emr-text")).toHaveTextContent("10.0M");
  });

  it("推奨サイズはゾーンとは別枠に出し、下限と余裕を分ける", async () => {
    await openOutput();

    const support = screen.getByTestId("support-range");
    expect(support).toHaveTextContent("下限");
    expect(support).toHaveTextContent("ゆとりを見る場合");
    expect(support).toHaveTextContent("1.26 倍");
    // ゾーンの表とは別の区画である
    expect(within(support).queryByTestId("zone-table")).toBeNull();
  });

  /*
   * 見本の文字はチャートの文字種に合わせる（SPEC §8.2.2、視能訓練士レビュー
   * 2026-11-27）。Jk の読み材料はひらがなで、漢字の見本では種類が合わない。
   * 大きさは文字によらず em で決まる——文字を替えても pt の指定は変わらない。
   */
  it("見本の文字は MNREAD-J では「読」、MNREAD-Jk では「あ」", async () => {
    // 同じ記録を両方のチャートで打つ。測定例は誤り 29 の行があり Jk（24字）では
    // 入力エラーになるため、誤り 0 の曲線を使う。
    const specimenFor = async (variant: "MNREAD-J" | "MNREAD-Jk") => {
      const user = userEvent.setup();
      render(<App />);
      await user.selectOptions(screen.getByLabelText("チャート"), variant);
      await enterCleanTwoLimb(user);
      await user.click(screen.getByTestId("tab-output"));
      const glyphs = [
        ...screen.getByTestId("specimen").querySelectorAll<HTMLElement>(".specimen-text"),
      ].map((el) => ({ char: el.textContent, size: el.style.fontSize }));
      cleanup();
      return glyphs;
    };

    const j = await specimenFor("MNREAD-J");
    const jk = await specimenFor("MNREAD-Jk");

    expect(j.map((g) => g.char)).toEqual(["読", "読"]);
    expect(jk.map((g) => g.char)).toEqual(["あ", "あ"]);
    // 同じ記録なので推奨サイズは同じ。文字を替えても倍率は掛けない（SPEC §5.7）
    expect(jk.map((g) => g.size)).toEqual(j.map((g) => g.size));
    expect(j[0]!.size).toMatch(/pt$/);
  });

  it("曲線の MRS は幾何平均で、同じ点のばらつき（%）を添える（ADR-0019、ADR-0022、#6）", async () => {
    await openOutput();
    const geometric = workedExampleResult().mrs.find((m) => m.method === "geometric")!;
    // この記録の自動プラトーは3点以上あり、ばらつきを添える条件を満たす
    expect(geometric.n).toBeGreaterThanOrEqual(3);
    expect(geometric.spreadPercent).not.toBeNull();

    const report = within(screen.getByTestId("patient-report"));
    expect(report.getByTestId("mrs-label")).toHaveTextContent(
      `MRS ${formatCpm(geometric.valueCpm)} cpm（±${formatPercent(geometric.spreadPercent, 0)}%）`,
    );
    // 算術平均の cpm の SD を紙に出さない
    expect(report.getByTestId("mrs-label")).not.toHaveTextContent("± 22");
  });

  it("CPS の算出法をレポート本文に残す", async () => {
    await openOutput();
    expect(screen.getByTestId("patient-report")).toHaveTextContent("SDev法 v1（自動）");
  });

  it("氏名欄を持たず、その旨を明記する", async () => {
    await openOutput();
    const report = screen.getByTestId("patient-report");
    expect(report).toHaveTextContent("氏名は記載していません");
    expect(within(report).queryByLabelText(/氏名/)).toBeNull();
  });

  it("検査条件の表は極性を載せ、チャート版は載せない（視能訓練士レビュー 2026-08）", async () => {
    await openOutput();
    const meta = screen.getByTestId("report-meta");
    expect(meta).toHaveTextContent("極性");
    expect(meta).toHaveTextContent("白地に黒");
    expect(within(meta).queryByText("チャート版")).toBeNull();
  });

  it("参考値であり診断ではない旨と、pt がフォント依存である旨を載せる", async () => {
    await openOutput();
    const report = screen.getByTestId("patient-report");
    expect(report).toHaveTextContent("参考値");
    expect(report).toHaveTextContent("診断ではありません");
    expect(report).toHaveTextContent("書体（フォント）によって");
    expect(report).toHaveTextContent("アルゴリズム 0.7.0");
  });

  it("曲線をレポートに含める（印刷でベクタのまま出す）", async () => {
    await openOutput();
    const report = screen.getByTestId("patient-report");
    expect(within(report).getByTestId("speed-curve")).toBeInTheDocument();
    expect(within(report).getByTestId("cps-line")).toBeInTheDocument();
  });
});

/* ============================================================
   出力画面そのもの
   ============================================================ */

describe("出力画面", () => {
  it("入力エラーがある間は出力を作らない（ADR-0004）", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByLabelText("1.30 logMAR の読書時間（秒）"));
    await user.keyboard("0"); // t <= 0 は入力エラー
    await user.click(screen.getByTestId("tab-output"));

    expect(screen.getByTestId("output-panel")).toHaveTextContent(
      "入力エラーがあるため出力を作成しません",
    );
    expect(screen.queryByTestId("emr-text")).toBeNull();
    expect(screen.queryByTestId("patient-report")).toBeNull();
  });

  it("品質フラグがなければ警告を出さない", async () => {
    const user = userEvent.setup();
    render(<App />);
    await enterCleanTwoLimb(user);
    await user.click(screen.getByTestId("tab-output"));

    expect(screen.queryByTestId("output-review-warning")).toBeNull();
  });

  it("測定例は指数フィットとの食い違いで目視確認を求める（出荷既定・SPEC §5.5.1）", async () => {
    // 出荷既定に `expdecay_90` が入ったことで、原典 §4 の測定例にも
    // CPS_METHOD_DISAGREEMENT が立つ。指数減衰モデルが二肢曲線に適合せず、
    // 90% 到達サイズを実測範囲の外（1.61 logMAR、SDev は 1.40）へ押し出すため。
    // 過剰警告側であり、主値（1.40 logMAR / SDev法）は変わらない。
    // 閾値 0.2 logMAR の較正は実測20〜30例で行う（OPEN-6）。
    await openOutput();

    expect(screen.getByTestId("output-review-warning")).toBeInTheDocument();
    expect(screen.getByTestId("emr-text")).toHaveTextContent(
      "CPS_METHOD_DISAGREEMENT",
    );
    expect(screen.getByTestId("emr-text")).toHaveTextContent(
      "1.40 logMAR ＝ SDev法 v1（自動）",
    );
  });

  it("目視確認が必要な場合、出力前に警告する", async () => {
    const user = userEvent.setup();
    render(<App />);
    await enterWorkedExample(user);

    // 自動値と異なる判定を、理由を書かずに採る（監査の穴）
    await user.click(screen.getByTestId("tab-judge"));
    await user.click(
      screen
        .getAllByTestId("curve-point")
        .find((p) => p.getAttribute("data-row-index") === "2")!,
    );
    await user.click(screen.getByTestId("tab-output"));

    expect(screen.getByTestId("output-review-warning")).toBeInTheDocument();
    // 出力そのものは止めない。値は正しく、欠けているのは理由の記録である
    expect(screen.getByTestId("emr-text")).toBeInTheDocument();
  });

  it("電子カルテ文をそのまま画面から取れる", async () => {
    await openOutput();
    const textarea = screen.getByTestId("emr-text") as HTMLTextAreaElement;
    expect(textarea.value).toContain("■ MNREAD-J 読書評価");
    expect(textarea.value).toContain("1.40 logMAR ＝ SDev法 v1（自動）");
    expect(textarea).toHaveAttribute("readonly");
  });
});

/* ============================================================
   見本の紙面（開発ビルドのみ）
   ============================================================ */

describe("見本の紙面", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/");
  });

  /*
   * 合成データと透かしは同じスイッチから出す。別々に切り替えられると、
   * 透かしのない見本や、透かしの付いた実検査を作れてしまう。
   */
  it("?sample で合成データと透かしが同時に出る", async () => {
    window.history.replaceState(null, "", "/?sample");
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByTestId("tab-output"));

    expect(screen.getByTestId("report-watermark")).toHaveTextContent("SAMPLE");
    expect(screen.getByTestId("report-meta")).toHaveTextContent("SAMPLE");
    // 20cm 測定なので、併記の段組（紙面でいちばん混む形）が見本に写る
    expect(screen.getByTestId("zone-table")).toHaveTextContent("20 cm で読むとき");
    expect(screen.getByTestId("zone-table")).toHaveTextContent("30 cm で読むとき");
  });

  it("パラメータが無ければ見本にならない", () => {
    expect(sampleRequested("")).toBe(false);
    expect(sampleRequested("?other=1")).toBe(false);
    expect(sampleRequested("?sample")).toBe(true);
  });
});

/* ============================================================
   帯ごとの読む速さ：範囲がないときの書き方（SPEC §8.2.2、#5）
   ============================================================ */

describe("読む速さの行：範囲がないとき・端が同じとき", () => {
  /** 努力の帯だけを差し替えた結果。表示の分岐だけを見る */
  function withEffortful(patch: Partial<ReadingZone>): AnalysisResult {
    const r = workedExampleResult();
    const zones = r.zones!;
    return {
      ...r,
      zones: {
        ...zones,
        zones: zones.zones.map((z) => (z.id === "effortful" ? { ...z, ...patch } : z)),
      },
    };
  }

  function renderReport(result: AnalysisResult): void {
    render(<PatientReport result={result} rows={[]} plateauRows={[]} />);
  }

  function effortfulSpeed(): HTMLElement | undefined {
    return screen
      .queryAllByTestId("zone-speed")
      .find((e) => e.getAttribute("data-zone") === "effortful");
  }

  function effortfulRow(): HTMLElement {
    return screen
      .getAllByTestId("zone-row")
      .find((r) => r.getAttribute("data-zone") === "effortful")!;
  }

  it("帯が空（RA > CPS）なら速さの行を置かない。大きさの欄が「該当なし」を示す", () => {
    // 空の帯に範囲が付いて来ても書かない（表示側の守り）
    renderReport(
      withEffortful({ empty: true, speedRange: { minCpm: 10, maxCpm: 20, pointCount: 2 } }),
    );
    expect(effortfulSpeed()).toBeUndefined();
    expect(effortfulRow()).toHaveTextContent("該当なし");
    expect(effortfulRow().querySelector("th")).toHaveAttribute("rowspan", "1");
  });

  it("帯の中に点がなければ速さの行を置かない", () => {
    renderReport(withEffortful({ speedRange: null }));
    expect(effortfulSpeed()).toBeUndefined();
    expect(effortfulRow().querySelector("th")).toHaveAttribute("rowspan", "1");
  });

  it("0 cpm はそのまま「約0文字」と書く（ADR-0002）", () => {
    renderReport(withEffortful({ speedRange: { minCpm: 0, maxCpm: 140.3, pointCount: 2 } }));
    expect(effortfulSpeed()).toHaveTextContent(/^1分間に約0文字から140文字$/);
  });

  it("丸めた両端が同じなら1つだけ書く", () => {
    renderReport(withEffortful({ speedRange: { minCpm: 79.6, maxCpm: 80.2, pointCount: 2 } }));
    expect(effortfulSpeed()).toHaveTextContent(/^1分間に約80文字$/);
  });
});
