/**
 * A4 患者・支援者向けレポート（SPEC §8.2.2）
 *
 * 規則:
 *   - 判読3ゾーン（SPEC §5.8）。境界は logMAR と MNREAD-J 相当ポイントの両方で示す
 *   - 推奨文字サイズ範囲は**ゾーンとは別枠**（ADR-0013）。CPS は「快適さの保証値」
 *     ではなく「最大速度を支える最小サイズ」であるため、両者を1つの数字に混ぜない
 *   - **氏名を入れない。** 患者に渡す紙であり、個人を指す情報は ID までとする
 *   - 検査条件の表には**極性を入れ、チャート版は入れない**。極性はコントラスト条件
 *     そのもので、これが分からない紙は後から読み直せない（視能訓練士レビュー 2026-08）
 *   - 参考値であって診断ではない旨と、ポイント値がフォント依存である旨を必ず載せる
 *   - CPS の算出法 ID を必ず併記する（ADR-0006）
 *
 * 紙面の設計:
 *   - **上端はレターヘッド用紙と院印のために空ける。** 施設名の欄は設けない。
 *   - 検査条件は文章に流さず表にする。診療記録へ転記する側が拾えることを優先する。
 *   - **推奨サイズは実物大の見本を添える。** 「35 ポイント」という数字は、患者にも
 *     支援者にも大きさとして伝わらない。pt は物理単位なので、印刷倍率さえ 100% なら
 *     紙の上で正しい大きさになる——その前提が崩れていないことを受け取った側が
 *     確かめられるよう、50 mm の校正目盛りを併せて刷る。
 *
 * 印刷は `window.print()` と `@media print` による。SVG がベクタのまま出るため、
 * ラスタ化を伴う手段は用いない（PLAN §2）。
 */

import type { AnalysisResult, ReadingZone, ZoneSpeedRange } from "@mnread/core";
import { Fragment, type JSX } from "react";

import { SpeedCurve } from "../components/SpeedCurve.js";
import { formatCpm, formatFixed, formatLogMAR } from "../format.js";
import {
  CPS_METHOD_LABEL,
  CPS_METHOD_SHORT,
  EYE_LABEL,
  POLARITY_LABEL,
  ZONE_LABEL,
  ZONE_SHORT,
} from "../labels.js";
import type { RowView } from "../session/derive.js";
import { SPECIMEN_CHAR } from "./specimen.js";

export interface PatientReportProps {
  readonly result: AnalysisResult;
  readonly rows: readonly RowView[];
  /** グラフに重ねるプラトー（rows の添字） */
  readonly plateauRows: readonly number[];
  /**
   * 見本の紙面。「SAMPLE」の透かしを重ねる。
   *
   * 合成データの見本を実際の結果と取り違えないためのもので、開発ビルドの
   * `?sample` からしか立たない（`src/sample/sampleSession.ts`）。公開ビルドでは
   * スイッチが定数 false に畳まれるため、この紙面が出ることはない。
   */
  readonly sample?: boolean;
}

/**
 * 2距離併記の紙面での曲線の高さ（viewBox 単位、既定 400）。
 *
 * 判読ゾーンの表は2距離併記で列が増え、帯ごとの読む速さの副行（#5）を足すと
 * A4 の本文 267 mm を約 6 mm 超えた。縦軸は 1〜1000 cpm の4桁あって余裕が
 * あるので、字や余白ではなく図の高さで吸収する。標準距離の紙面は収まるので
 * 既定の高さのまま。
 */
const REPORT_CURVE_HEIGHT_TWO_DISTANCES = 340;

export function PatientReport({
  result,
  rows,
  plateauRows,
  sample = false,
}: PatientReportProps): JSX.Element {
  const input = result.input;
  const zones = result.zones;
  const support = result.supportRange;
  const selected = result.cps.find((e) => e.method === result.selection.cpsMethod);
  // 曲線の MRS は幾何平均（標準値、ADR-0022）。患者向けの紙もこれだけを出す（ADR-0019）
  const standardMrs = result.mrs.find((m) => m.method === result.selection.mrsMethod);
  // 見本の文字はチャートの文字種に合わせる（SPEC §8.2.2）。大きさは文字によらない
  const specimenChar = SPECIMEN_CHAR[input.variant];

  return (
    <article className="report" data-testid="patient-report">
      {/*
        透かし。

        絶対配置で本文の組版に影響させない（高さを持たない）。背景画像ではなく
        文字で置くのは、ブラウザの「背景のグラフィック」がオフのときに背景だけが
        刷られないためである。

        **回すのは文字だけで、外側の箱は回さない。** 紙面いっぱいの箱（180×267mm）
        を 30° 回すと外接幅が 289mm になり、用紙をはみ出す。Chrome は用紙に収める
        ため紙面全体を縮小し（実測 0.72 倍）、見本の文字も校正目盛りも道連れに縮む。
        外側は回さずに切り抜き（overflow）だけを持たせ、はみ出しを紙面の外へ
        出さない。
      */}
      {sample && (
        <p className="report-watermark" data-testid="report-watermark" aria-hidden="true">
          <span>SAMPLE</span>
        </p>
      )}
      <header className="report-header">
        <h1>読書の評価結果</h1>
        <p className="report-lede">
          MNREAD 読書チャートで、文字の大きさごとに読む速さを測った結果です。
        </p>
      </header>

      {/* 検査条件。文章にすると転記のときに拾い落とすので、表で持たせる */}
      <dl className="report-meta" data-testid="report-meta">
        <div>
          <dt>実施日</dt>
          <dd>{input.subject?.testDate ?? "—"}</dd>
        </div>
        <div>
          <dt>ID</dt>
          <dd>{input.subject?.subjectId ?? "—"}</dd>
        </div>
        <div>
          <dt>眼</dt>
          <dd>{EYE_LABEL[input.eye]}</dd>
        </div>
        <div>
          <dt>チャート</dt>
          <dd>{input.variant}</dd>
        </div>
        <div>
          <dt>極性</dt>
          <dd>{POLARITY_LABEL[input.polarity]}</dd>
        </div>
        <div>
          <dt>測定距離</dt>
          <dd>{formatFixed(input.viewingDistanceCm, 0)} cm</dd>
        </div>
      </dl>
      <p className="report-noname">
        このシートに氏名は記載していません。ID でご確認ください。
      </p>

      {/* --- 判読ゾーン --- */}
      <section className="report-section">
        <h2>文字の大きさと読みやすさ</h2>
        {zones === null ? (
          <p data-testid="zones-unavailable">
            今回の測定では、最も速く読める文字サイズ（臨界文字サイズ）を確定できませんでした。
            そのため、大きさごとの目安はお出ししていません。
          </p>
        ) : (
          <>
            <table className="zone-table" data-testid="zone-table">
              <thead>
                {zones.nonStandardDistance ? (
                  <>
                    <tr>
                      <th scope="col" rowSpan={2}>
                        区分
                      </th>
                      <th scope="col" rowSpan={2}>
                        読みやすさ
                      </th>
                      <th scope="colgroup" colSpan={2}>
                        文字の大きさ（MNREAD-J相当）
                      </th>
                      <th scope="col" rowSpan={2}>
                        logMAR
                      </th>
                    </tr>
                    <tr>
                      <th scope="col">
                        {formatFixed(zones.targetDistanceCm, 0)} cm で読むとき
                        <span className="zone-subhead">（この検査の距離）</span>
                      </th>
                      <th scope="col">
                        {formatFixed(zones.standardDistanceCm, 0)} cm で読むとき
                        <span className="zone-subhead">（標準の距離）</span>
                      </th>
                    </tr>
                  </>
                ) : (
                  <tr>
                    <th scope="col">区分</th>
                    <th scope="col">読みやすさ</th>
                    <th scope="col">
                      文字の大きさ（MNREAD-J相当・
                      {formatFixed(zones.targetDistanceCm, 0)} cm で読むとき）
                    </th>
                    <th scope="col">logMAR</th>
                  </tr>
                )}
              </thead>
              <tbody>
                {zones.zones.map((zone) => {
                  /*
                    帯ごとの読む速さ（#5）は、大きさの列にまたがる副行に書く。
                    速さは距離補正の対象ではないので、2距離併記でも1行だけで、
                    どちらかの距離の列にぶら下げない。範囲がない帯（不可・空の帯・
                    点のない帯）には副行を置かない。
                  */
                  const speed = zone.empty ? null : zone.speedRange;
                  const span = speed === null ? 1 : 2;
                  return (
                    <Fragment key={zone.id}>
                      <tr
                        className={`zone-row zone-${zone.id}${speed === null ? "" : " has-speed"}`}
                        data-testid="zone-row"
                        data-zone={zone.id}
                        data-empty={zone.empty}
                      >
                        <th scope="row" rowSpan={span}>
                          {ZONE_SHORT[zone.id]}
                        </th>
                        <td rowSpan={span}>{ZONE_LABEL[zone.id]}</td>
                        <td className="zone-num">
                          {pointRange(zone.minPoint, zone.maxPoint, zone.empty)}
                        </td>
                        {zones.nonStandardDistance && (
                          <td className="zone-num" data-testid="zone-point-standard">
                            {pointRange(
                              zone.minPointAtStandard,
                              zone.maxPointAtStandard,
                              zone.empty,
                            )}
                          </td>
                        )}
                        <td className="zone-num" rowSpan={span}>
                          {logMARRange(zone)}
                        </td>
                      </tr>
                      {speed !== null && (
                        <tr className={`zone-speed-row zone-${zone.id}`}>
                          <td
                            className="zone-speed"
                            colSpan={zones.nonStandardDistance ? 2 : 1}
                            data-testid="zone-speed"
                            data-zone={zone.id}
                          >
                            {speedRangeText(speed)}
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>

            {/*
              括弧の入れ子（…（…（…）…）…）は紙の上で追えない。文を切って、
              算出法は独立した1文にする。ADR-0006 の「値と算出法IDを離さない」は
              同じ段落にあれば満たされる。
            */}
            <p className="report-note">
              区切りは2つです。読める限界の大きさ＝
              <span className="nobr">
                読書視力 {formatLogMAR(zones.raCorrectedLogMAR)} logMAR
              </span>
              {zones.raCensored ? "（これより小さい字は未確認）" : ""}、
              最も速く読める最小の大きさ＝
              <span className="nobr">
                臨界文字サイズ {formatLogMAR(zones.cpsCorrectedLogMAR)} logMAR
              </span>
              。臨界文字サイズは{CPS_METHOD_LABEL[zones.cpsMethod]}で決めています。
            </p>
            {zones.raAboveCps && (
              <p className="report-warn" data-testid="zone-degenerate">
                今回は読み間違いが多く、区分どおりに分かれない結果でした。担当者と一緒にご確認ください。
              </p>
            )}
          </>
        )}
      </section>

      {/*
        紙面の下半分を2段に割る。

        1段組では推奨サイズ・実物大見本・曲線が A4 に収まらず、曲線だけが2枚目へ
        送られていた（患者に渡す紙が2枚になり、しかも2枚目はほぼ空く）。曲線は
        SPEC §8.2.2 の必須項目なので落とせない。「どの大きさを用意するか」と
        「その根拠になった測定」を左右に並べるのは、読み手にとっても自然である。
      */}
      <div
        className={`report-columns${support === null ? " report-columns-single" : ""}`}
      >
      {/* --- 推奨サイズ：ゾーンとは別枠（ADR-0013） --- */}
      {support !== null && (
        <section className="report-section" data-testid="support-range">
          <h2>用意するとよい文字の大きさ</h2>
          <dl className="support-list">
            <div className="support-item">
              <dt>下限</dt>
              <dd>
                <strong>{formatFixed(support.lowerPoint, 0)}</strong>
                <span className="support-unit">ポイント</span>
                <span className="support-dist">
                  （{formatFixed(support.targetDistanceCm, 0)} cm で読むとき）
                </span>
                {support.nonStandardDistance && (
                  <span className="support-alt" data-testid="support-lower-standard">
                    {formatFixed(support.standardDistanceCm, 0)} cm で読むときは{" "}
                    <b>{formatFixed(support.lowerPointAtStandard, 0)}</b> ポイント
                  </span>
                )}
                <span className="detail">
                  いちばん速く読める大きさの下限です。これより小さいと読む速さが落ちます。
                </span>
              </dd>
            </div>
            <div className="support-item">
              <dt>ゆとりを見る場合</dt>
              <dd>
                <strong>{formatFixed(support.upperPoint, 0)}</strong>
                <span className="support-unit">ポイント</span>
                <span className="support-dist">
                  （{formatFixed(support.targetDistanceCm, 0)} cm で読むとき）
                </span>
                {support.nonStandardDistance && (
                  <span className="support-alt" data-testid="support-upper-standard">
                    {formatFixed(support.standardDistanceCm, 0)} cm で読むときは{" "}
                    <b>{formatFixed(support.upperPointAtStandard, 0)}</b> ポイント
                  </span>
                )}
                <span className="detail">
                  下限の約 {formatFixed(support.marginRatio, 2)} 倍。長く読むときや、
                  照明・体調が変わる場面ではこちらを目安にしてください。
                </span>
              </dd>
            </div>
          </dl>

          {/*
            実物大の見本。フォントサイズには core が返した値をそのまま渡す
            （丸めるのは横のラベルだけ。ADR-0003）。
          */}
          <div className="specimen" data-testid="specimen">
            <p className="specimen-head">
              実物大の見本
              <span className="nobr">
                （100% で印刷した場合・{formatFixed(support.targetDistanceCm, 0)} cm
                で読むとき）
              </span>
            </p>
            <div className="specimen-rows">
              {/*
                見本は1文字にする。推奨サイズが大きい患者ほど文字を並べたときの
                幅が効いてきて、2文字だと紙幅を越えて切れる。大きさを判断するには
                1文字で足りる。
              */}
              <span className="specimen-item">
                <span className="specimen-label">
                  下限
                  <b>{formatFixed(support.lowerPoint, 0)} pt</b>
                </span>
                <span
                  className="specimen-text"
                  style={{ fontSize: `${String(support.lowerPoint)}pt` }}
                  aria-hidden="true"
                >
                  {specimenChar}
                </span>
              </span>
              <span className="specimen-item">
                <span className="specimen-label">
                  ゆとり
                  <b>{formatFixed(support.upperPoint, 0)} pt</b>
                </span>
                <span
                  className="specimen-text"
                  style={{ fontSize: `${String(support.upperPoint)}pt` }}
                  aria-hidden="true"
                >
                  {specimenChar}
                </span>
              </span>
            </div>
            <div className="specimen-scale">
              {/* 目盛りそのものに全長を書く。注記を読まなくても何を測る線か分かる */}
              <span className="specimen-ruler-row">
                <span className="specimen-ruler" aria-hidden="true" />
                <span className="specimen-ruler-label">50 mm</span>
              </span>
              {/*
                長い側も書く。ブラウザによっては紙に合わせて拡大される
                （実測: Chrome 47mm / Safari 53mm）。「短ければ」だけでは、
                拡大されている紙を実物大として渡してしまう。
              */}
              <p className="specimen-scale-note">
                この線を定規で測って <span className="nobr">50 mm</span>{" "}
                でなければ、見本は実物大ではありません
                <span className="nobr">（短ければ縮小、長ければ拡大）</span>。
                用紙 A4・倍率 100% で刷り直してください。
              </p>
            </div>
          </div>

          {/*
            M値（新聞の文字に対する倍率）はこの紙に載せない。現場での説明と
            合わないため削除した（視能訓練士レビュー 2026-08）。M値そのものは
            電子カルテ用テキストと書き出しに残っている。
          */}
        </section>
      )}

      {/*
        右段は「図 → 注意書き」の縦積みにする。段の兄弟として並べると、
        注意書きは左段（推奨サイズ＋見本）より下に回され、曲線の下に空いている
        場所を使えない。
      */}
      <div className="report-column-right">
      {/* --- グラフ（SPEC §8.2.2 の必須項目。ベクタのまま刷る） --- */}
      <section className="report-section report-figure">
        <h2>文字の大きさと読む速さ</h2>
        <SpeedCurve
          rows={rows}
          focusedRowIndex={null}
          {...(zones?.nonStandardDistance === true
            ? { viewHeight: REPORT_CURVE_HEIGHT_TWO_DISTANCES }
            : {})}
          overlay={{
            plateauRows,
            manual: result.selection.cpsMethod === "manual_visual_2002",
            cpsMethodLabel: CPS_METHOD_SHORT[result.selection.cpsMethod],
            cpsCorrectedLogMAR: selected?.estimable === true ? selected.cpsCorrectedLogMAR : null,
            mrsCpm: standardMrs?.valueCpm ?? null,
            mrsSpreadPercent: standardMrs?.spreadPercent ?? null,
            mrsN: standardMrs?.n ?? 0,
            excludedRows: [],
          }}
        />
      </section>

      {/*
        注意書きは曲線の下——2段組の右段に置く。段の外に出すと紙の全幅を使い、
        その高さのぶんだけ2枚目へ落ちる。参考値である旨と仕様版は、曲線と同じ
        紙の上になければ意味がない（SPEC §8.1）。
      */}
      <footer className="report-footer">
        <p>
          この結果は、読書に必要な文字の大きさを見積もるための<strong>参考値</strong>です。
          診断ではありません。
        </p>
        <p>
          ポイント（pt）の値は MNREAD-J のチャートの文字設計に対応した相当値です。
          {/* 見本が出ていない検査で「見本は明朝体」と書くと、ない紙面を指すことになる */}
          {support !== null && "見本は検査と同じ明朝体で刷っています。"}
          書体（フォント）によって同じポイント数でも見え方が変わるため、実物で確かめてください。
        </p>
        <p className="report-version">
          仕様 {result.specVersion} / アルゴリズム {result.algorithmVersion}
          （院内ツール。実測による検証は継続中）
        </p>
      </footer>
      </div>
      </div>
    </article>
  );
}

/* ---------------------------------------------------------- */

/**
 * 境界のポイント範囲。測定距離の組と標準距離の組の**どちらにも**使うため、
 * 帯そのものではなく2つの境界値を受ける。core が返した値を並べるだけで、
 * ここで距離換算はしない（ADR-0010）。
 */
function pointRange(min: number | null, max: number | null, empty: boolean): string {
  if (min === null && max !== null) return `${formatFixed(max, 0)} pt より小さい`;
  if (min !== null && max === null) return `${formatFixed(min, 0)} pt 以上`;
  if (min === null || max === null) return "—";
  if (empty) return "該当なし";
  return `${formatFixed(min, 0)} 〜 ${formatFixed(max, 0)} pt`;
}

/**
 * 帯ごとの読む速さ（SPEC §5.8・§8.2.2）。core が返した実測の最小〜最大を、
 * 丸めて「1分間に約 N 文字から M 文字」と書くだけで、ここで範囲は求めない
 * （ADR-0010）。0 cpm は実測値なので、そのまま「約0文字」と書く。
 */
function speedRangeText(range: ZoneSpeedRange): string {
  const min = formatCpm(range.minCpm);
  const max = formatCpm(range.maxCpm);
  return min === max ? `1分間に約${min}文字` : `1分間に約${min}文字から${max}文字`;
}

function logMARRange(zone: ReadingZone): string {
  const min = zone.minCorrectedLogMAR;
  const max = zone.maxCorrectedLogMAR;
  if (min === null && max !== null) return `< ${formatLogMAR(max)}`;
  if (min !== null && max === null) return `≧ ${formatLogMAR(min)}`;
  if (min === null || max === null) return "—";
  if (zone.empty) return "該当なし";
  return `${formatLogMAR(min)} 〜 ${formatLogMAR(max)}`;
}
