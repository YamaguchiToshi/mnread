# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A browser-based MNREAD-J / MNREAD-Jk reading-chart analysis tool for an ophthalmology clinic. Orthoptists (視能訓練士) enter per-line reading time and error counts during the exam; the app computes reading acuity (RA), maximum reading speed (MRS), and critical print size (CPS), then produces text for the electronic medical record and a printable A4 report for the patient.

Fully client-side and offline-capable. **No patient data leaves the browser, and nothing is persisted** — data leaves only through an explicit file export the user initiates.

## The normative documents

Read these before changing anything that affects a computed value:

- **`references/`** — the literature, as PDFs. Its first section holds the primary sources: the official 2002 Oda manual (`MNREAD-J-JkMan020518.pdf`) and the Oda lab Q&A (`odalab web resource center.pdf`). **These two are the final authority on every formula.** Next comes MNJA (`references/mnja1.swf`, git-ignored). It is the Oda lab's former official analysis tool (Mansfield & Oda 1998) and is how most 2000s Japanese MNREAD-J data was analysed.
- MNJA is the "implementation of the primary sources" (SPEC §1.1 rank 3, ADR-0001 addendum).
- Where the manual is silent (which mean, how CPS is found), MNJA is the first reading to consult. Where MNJA contradicts the manual (RA, SPEC §5.3.5), the manual wins.
- MNJA is consulted locally, only as a cross-check for algorithms built from the papers, the manual and open-source code. Findings are in `docs/official-ipad-app.md`.
- Never commit MNJA itself or anything derived from its code.

Anything else in the directory is reference material and settles nothing about a formula (see `references/README.md`). Reading them requires poppler (`brew install poppler`); the Read tool renders pages visually, which is necessary because the formulae, tables, and the worked-example scoresheet are laid out graphically.
- **`SPEC.md`** — the single source of truth for the implementation: formulae, item states, validation rules, output schema, rounding policy. Carries `SPEC_VERSION`. Every formula cites its manual/Q&A locator. **If the implementation disagrees with SPEC.md, SPEC.md is right** — change it first, deliberately, then the code. If SPEC.md disagrees with `references/`, the primary source is right.
- **`docs/adr/`** — 22 decisions with their reasoning (ADR-0009 is superseded by ADR-0011; ADR-0022 amends ADR-0005 and ADR-0019; ADR-0023 adds the MNJA-compatible reference CPS; 0020 is reserved for the iPad-target decision, #12). Consult these before "fixing" something that looks wrong; several apparent oddities are deliberate.
- **`PLAN.md`** — phased implementation and verification plan.
- `README.md` — the human entry point: what the tool is, what has been built, how it is verified, what remains. **Not a source of truth** — it summarises and links. It quotes a few figures (test counts, the synthetic 498/527/0, the fixture tolerances); if you change something that moves them, move them there too.
- `deep-research-report-1.md` / `-2.md` — secondary research summaries (Japanese: computation; English: validation). Useful for the automated-CPS literature, which the primary sources don't cover. **Do not resolve a formula question from these** — go to `references/`. Their `citeturnNNviewN` markers are research-tool artifacts.

Do not restate SPEC.md's formulae in other files. A second copy will drift.

The one deliberate exception is **`docs/computed-values.md`**: the list of every value the app computes, with its formula, source and SPEC §1.4 category. The user is accountable for every computed value and asked for it as a single list (2026-12-06).
- SPEC.md stays authoritative.
- The list states the spec and algorithm versions it covers. `apps/web/test/computed-values-doc.test.ts` fails when those differ from the current versions, or when a CPS method, MRS method or quality flag is missing from the list.
- So whenever you bump `SPEC_VERSION` or `ALGORITHM_VERSION`, review the list in the same commit. Do not just change its version line.

## Commands

```
pnpm install
pnpm typecheck          # all packages
pnpm test               # all packages (Vitest — from Phase 1)
pnpm verify:fixtures    # check the transcribed golden data against reference formulae
```

Run a single package: `pnpm --filter @mnread/core test`.
Run one test file: `pnpm --filter @mnread/core test -- speed.test.ts`.

The web app: `pnpm --filter @mnread/web dev` (serves at `/mnread/`), `… build`, `… test`.

Node 22+, pnpm workspace. `packages/core` is consumed as TypeScript source (no build step needed for tests).

## Layout

```
references/          文献PDF（一次資料＝公式マニュアル・Q&A、参考文献）
packages/core/       純粋TS。DOM・日付・乱数・ロケール非依存。全関数が純粋関数
  src/types.ts         SPEC.md の契約をコードで表現したもの
  src/variants.ts      チャート定数・換算定数
packages/fixtures/   一次資料から転記したゴールデンデータ
  data/*.json          出所・許容誤差つき
  verify-transcription.mjs   独立の参照式による転記検証
apps/web/            React + 自前SVGチャート。外部CDN依存なし
  src/session/state.ts     打った文字 → SessionInput。状態遷移のみ、算術なし
  src/session/derive.ts    core を呼ぶ唯一の場所。画面の数値はすべてここ経由
  src/format.ts            表示丸め（SPEC §9）。丸めてよいのはここだけ
  src/labels.ts            算出法IDの日本語表示名。対応表のみ、算術なし
  src/components/          ScoreSheet（入力）・SpeedCurve（曲線）・JudgementPanel ほか
  src/output/              電子カルテ文・A4レポート・JSON/CSV 書き出し
```

`verify-transcription.mjs` deliberately does **not** import `@mnread/core` — it re-derives the reference formulae inline. If it imported core, an error in core could validate a matching transcription error. Keep it independent.

## Rules that are easy to violate

These come from the ADRs. Each one was a real defect in the earlier prototype.

- **Never put calculation in the UI layer** (ADR-0010). Every number displayed comes from a `core` return value — including unit conversions, recommended print sizes, and the numeric parts of findings text. "It's just for display" is how the prototype ended up with two untested conversion bugs.
- **Never round inside `core`** (ADR-0003). Full double precision throughout; the UI rounds at render time. Golden tests run at 1e-10 tolerance, which internal rounding makes impossible.
- **Reject invalid input; never clamp or impute** (ADR-0004). `errors > n0`, `t <= 0`, negative distance are errors, not data. `analyze()` returns a discriminated `AnalysisOutcome` rather than throwing, so the UI can show every row's error at once. If any error is present, return no partial result.
- **0 cpm and missing are different** (ADR-0002). 0 cpm is a measured fact and belongs on the curve; missing has no value and cannot be averaged or log-transformed. The item state is a 6-value enum — never reconstruct it from booleans.
- **The main chart is log reading speed, and 0 cpm gets its own band** (ADR-0011, which supersedes ADR-0009). The manual's 図4 and the wider MNREAD literature both plot log speed, and it's the space the fits live in. A log axis cannot carry 0 cpm — that's a reason to break the axis and draw the zeros below it, not a reason to abandon the log scale. The manual's own 図4 drops the 0.5 logMAR zero point that defined that patient's reading acuity; don't repeat it.
- **A CPS value without an algorithm ID is not a result** (ADR-0006). Never emit a bare "CPS = 0.6 logMAR" to screen, EMR text, or export. The clinical primary is always `manual_visual_2002`; automated methods are shown alongside, never as replacements.
- **The published build's one external request is the analytics beacon, and the CSP hole exists only where the beacon does** (ADR-0017). `index.html` stays at `connect-src 'none'`; `apps/web/vite/web-analytics.ts` opens exactly two Cloudflare hosts at build time, and only when `VITE_CF_BEACON_TOKEN` is set. The on-screen "外部への通信" wording in `UsageNotes.tsx` is driven by the same variable — if you change one, the other must move with it, or the app tells clinicians something false about the build they are looking at. Do not widen the hole for anything else; nothing patient-derived may ride on it.
- **Never apply the distance correction to cpm.** It applies to RA, CPS, and the curve's x-axis only.
- **Never carry an English MNREAD constant into a Japanese mode** (ADR-0001). Not 10 words, not 40 cm, not the 200 wpm ACC divisor.
- **MRS: the standard is the geometric mean, and all four methods are still emitted** (ADR-0005, ADR-0022). The manual says only 「平均値」 and never names a kind of mean.
  - MNJA (rank 3) and the official iPad app both use the geometric mean. So does the 1996 Mansfield appendix. That is why the geometric mean is the standard (`primaryMrs()`, `selection.mrsMethod = "geometric"`).
  - Arithmetic, pooled and legacy mean-time are still computed and shown. **This applies to the UI too**: the judgement panel, EMR text and export carry all four, with the standard named.
  - On the manual's worked example: geometric 411.65 (matches MNJA), arithmetic 412.04, mean-time 411.27. The manual's own stated value is the 411 (mean-time, i.e. the harmonic mean when errors are 0).
  - The patient sheet and the curve label show only the standard, as 「MRS 412 cpm（±5%）」 (ADR-0019 as amended by ADR-0022).
    - The spread is `spreadPercent` = 100(e^s − 1) % from the SD of ln speeds, the same quantity MNJA printed as 「sd= …%」. A cpm 「± SD」 does not read as mean ± spread around a geometric mean.
    - The arithmetic method keeps its cpm `sdCpm`.
    - Don't put a cpm SD next to the geometric mean.
  - `MRS_METHOD_DISAGREEMENT` deliberately still compares arithmetic vs mean-time (SPEC §5.4). Comparing the geometric mean instead would halve its sensitivity.
- **The judgment UI takes one input: the plateau point set** (ADR-0012). CPS and MRS are both functions of `P` (`CPS = min logMAR`, `MRS = mean speed`). A control that moves the CPS line independently of `P` lets you emit a CPS and an MRS that point at different plateaus, and nothing downstream can see the contradiction. The CPS drag is kept, but mapped onto "which measured size does the plateau start at" — it snaps and rebuilds `P` as a contiguous run. The MRS line gets no handle.
- **The JSON export must round-trip.** It carries `input` *and* `manualPlateau` — CPS and MRS are functions of that selection, so an export without it cannot explain its own numbers, and re-analysis has to start from scratch. `apps/web/test/import.test.tsx` pins export → import → export as byte-identical; if you add a field that determines a result, it belongs in the export.
- **The support margin is not a zone boundary** (ADR-0013). The 3 reading zones split at RA and CPS only. Between CPS and CPS+0.1 the patient really is reading at maximum speed; labelling that band "effortful" makes the handout disagree with the measurement. The margin belongs in the recommended-size range `[pt(CPS), pt(CPS+0.1)]`, in its own box.
- **Never report a value from a model that doesn't fit.** `expdecay_*` returns `estimable: false` when the residual RMSE is too high — the exponential model genuinely cannot fit a sharp two-limb curve, and a CPS derived from a bad fit is noise with a number attached.
- **Over-flagging is the safe direction.** The clinical primary is the ORT's visual judgment, so a spurious review request costs a glance at the graph; a silently wrong CPS reaches the medical record. The synthetic suite enforces zero "silent-wrong" across all 15 curve families — that criterion is more important than any accuracy percentage.
- **The shipping default is the config the acceptance suite must run on** (ADR-0015). `requiresReview` fires partly through `CPS_METHOD_DISAGREEMENT`, so the firing rate depends on which methods are enabled — a criterion proved on a method set the screen never uses is not a guarantee. The default is manual + `plateau_sdev_v1` + `expdecay_90` + `mansfield_window_1996`, and `synthetic.test.ts` runs the load-bearing criteria on it. Shrink the default and those tests fail, by design.
  - `mansfield_window_1996` (the 1996 appendix window search, same rule as MNJA) is enabled **for display only** (ADR-0023): it lets clinicians compare against old MNJA records.
  - It is deliberately not in the SPEC §7 comparison set, and a test pins that enabling it changes no quality flag.
  - Never make it the provisional primary without a new ADR. It absorbs a low outlier into the plateau and silently lowers MRS by about 9% (`docs/official-ipad-app.md` §5).
- **The provisional primary stops at `plateau_sdev_v1`** (ADR-0015). When the ORT has not judged yet and SDev cannot estimate, show no automatic CPS. SDev fails mostly because of missing steps, and the exponential fit ignores missing steps — promoting it there re-opens the estimate SPEC §5.5.2 deliberately refused (on the synthetic `sparse` family it was wrong by +0.5 to +0.7 logMAR every time).

## Open questions

`SPEC.md` §11 tracks unresolved items; code that depends on one carries an `// OPEN-n` comment. OPEN-1 (the M-value offset) was **resolved against the primary sources** — Q&A A7 states `M = 10^(logMAR − 0.4)` outright, and the manual's chart-printed M sizes and its "4M ≈ 28pt" both agree. The remaining items (OPEN-2 … OPEN-5) are minor and none block Phase 1.

## The plateau algorithm was redesigned twice, then repaired once — read SPEC §5.5.2 before touching it

`plateau_sdev_v1` is not a literature algorithm; it is a project-specific ruling (OPEN-3). Two earlier designs were discarded for reasons worth knowing:

1. Requiring every plateau point within 1.96 SD rejects long plateaus structurally (probability ≈ 0.95ⁿ; 66% at 8 points). Re-measured in 2026-08 while fixing OPEN-8: a declarative "enumerate the self-consistent intervals" formulation scores 115/600 against 498 for the current design. The failure is real, not a hunch.
2. A fixed "80% of the plateau level" made the SD term inert — mutation testing showed the multiplier could be changed from 0 to 3 with no test failing. That design was the prototype's fixed-ratio rule wearing a different name.

The current design derives the band from the patient's own variability and re-estimates it from the whole interval, **excluding the interval's single fastest point once it holds 4 or more** (ADR-0016, OPEN-8: a high outlier inflates the level and the SD at once, so one point widened the band twice and swallowed sizes below the true CPS). The plateau is defined as the **fixed point** of that re-estimation; if the interval sequence cycles, the estimate is withheld rather than reported from whichever iteration the loop stopped on.

All eleven mutations of its decisions fail tests. When changing it, re-run the mutation checks — a passing suite is not evidence that a design decision is load-bearing.

**And do not trust the ±0.1 logMAR accuracy metric to tell you a design works.** The first candidate fix for OPEN-8 scored 40/40 on the family it was meant to repair while silently failing to converge: the loop cycled with period 4, and the tolerance counted "landed one step away on iteration 10" as correct. Measure convergence separately from accuracy.

## Verified against the primary sources

Every formula in SPEC.md has been checked numerically against the originals, not just against the research reports:

| Check | Result |
|---|---|
| pt conversion vs Q&A A4.3's 9-digit table (21 rows) | max relative error 2.8×10⁻⁹ |
| Distance correction + M multiplier vs manual 表A (33 rows) | exact after the manual's 2-dp rounding |
| Decimal acuity vs manual 表B, speed vs 表C | exact after rounding |
| Manual §4 worked example (full 19-row session) | RA, CPS, MRS, M value all reproduce the manual's stated values |

`pnpm verify:fixtures` re-runs all of it.

The one caveat worth knowing: the chart's printed M sizes are R10 preferred numbers (1.2589 printed as "1.3"), so they agree with the formula only to ~3.2%. They confirm the magnitude, not the formula. The formula's real evidence is Q&A A7 and the manual's "1.1 logMAR = 5M" (0.24%).

## Phase status

**Phases 0–4 are complete.** 664 tests pass (core 406 + web 258).

`packages/core` is finished for clinical purposes: reading speed, distance correction, item states, reading acuity, unit conversions, validation, the plateau / CPS / MRS layer, the accessibility index, reading zones, and `analyze()`. Test detection power was confirmed by mutation testing — breaking a constant or a sign fails between 7 and 67 tests.

`apps/web` has all three screens: **入力** (19-row score sheet, keypad-only, live cpm and curve), **判定** (plateau selection on the curve, CPS boundary drag, exclusions with reasons, override reason, the manual's log-time secondary plot), **出力** (EMR text, A4 patient report, JSON/CSV export + JSON import for re-analysis).

**Phase 5 is underway** (started 2026-08-01): validation against real records. Nothing in it can be done from the development side alone — the records, the visual CPS, and the verdict on the patient-facing Japanese all live in the clinic. So the phase opens by putting the app where clinicians can use it: `main` is now built and served to <https://yamaguchitoshi.github.io/mnread/> by `.github/workflows/pages.yml` (the `gh-pages` prototype is retired), and `docs/review-request.md` is the request to hand to them. The work itself: 20–30 past cases against hand calculation or MNJA, double-entry by two ORTs, calibration of the thresholds that are currently provisional (OPEN-2, OPEN-4, OPEN-6, OPEN-7), and **clinician review of everything patient-facing** — the zone wording, the A4 report's Japanese, the EMR template. The acceptance bar is that *every* discrepancy is explained, not that a percentage is met.

Deploys are gated: `pages.yml` runs typecheck, `verify:fixtures`, and the full suite before publishing. Serving a broken calculation matters more than serving it quickly.

**Two Phase 6 items were pulled forward** while Phase 5 waits on the clinic: the on-screen validation status and the known-limitations panel (`apps/web/src/components/UsageNotes.tsx`). Once the app is public, unvalidated values are already in front of clinicians — "明示する" is due at publication, not at distribution. The strip is permanent and cannot be dismissed; only its detail collapses. There is deliberately no "don't show again" — nothing is persisted, so it could not work, and faking it would break the no-storage guarantee. What's left in Phase 6 is the PWA / offline check.

> Three UI defects in Phase 4 only appeared when the app was driven in a real browser — an SVG hit-test order problem, labels running off the plot, and the A4 report breaking across two pages. jsdom renders but does not lay out or hit-test. **For anything involving SVG geometry or print CSS, drive the real thing.** Measure the report in a **680 px viewport under `emulateMedia("print")`** — that is the A4 text block (180 mm); at the normal viewport the report reports a height it will never have on paper.

## The A4 report fits on one page for five reasons — don't undo any of them

SPEC §8.2.2 requires the zone table, the recommended-size box *and* the speed curve on the patient's sheet. Single-column, that is ~300 mm of content on a 265 mm page, and the curve — the item that can't be dropped — is what falls off the bottom.

- **The lower half is two columns** (`.report-columns`): recommended size + specimen on the left, the curve on the right. This is load-bearing, not styling. `break-inside: avoid` on that grid pushes the whole block to page 2; it is deliberately absent.
- **The figure's SVG text is enlarged only inside the two-column layout** (`.report-figure:not(:only-child)`). The SVG scales with its viewBox, so at an 85 mm column the 11.5 px ticks land at about 4 pt. When there is no CPS the figure becomes `:only-child`, spans the full width, and must *not* get the enlargement.
- **On a two-distance sheet the curve is shorter** (`viewHeight` 340 instead of 400, `REPORT_CURVE_HEIGHT_TWO_DISTANCES`). The zone table carries the per-band reading speed as a sub-row under the size columns (#5), and with both distance columns the sheet was 6 mm over the 267 mm text block. The log axis has four decades of room, so the figure gives up height rather than the type or the spacing; the standard-distance sheet keeps 400. Measured after the change: 265.5 mm at 20 cm, 261.3 mm at 30 cm. There is about 1.5 mm left — anything that adds a line to the two-distance sheet must find its own room.
- **`@page` keeps a 10 mm margin and `.report`'s print padding supplies the rest** (20/15/10 mm in total, 180 mm text block). Zero page margin does suppress the browser's own header/footer — they are printed inside the page margin — but a full-bleed page box exceeds the printer's unprintable border, and the print pipeline then scales the whole sheet down to fit: measured, the 50 mm calibration bar came out at 47 mm. That makes the actual-size specimen not actual size, and silently disarms the very bar that exists to detect shrink-to-fit printing. Physical fidelity wins; the header/footer is switched off in the print dialog instead, and `OutputPanel` says so on screen.
- **Never place a `SpeedCurve` label from an *estimated* text width.** A centred MRS label with a fixed pixel clamp — a width guessed in advance — overflowed the plot the moment the report enlarged the figure's type. So the MRS label always grows inward from an end of the plateau span, and the width used to choose among positions is the one the browser actually drew (`getBBox`, in viewBox units, so the report's enlargement and print scaling are already in it). `labelPlacement.ts` keeps the label hugging the MRS line — above or below, at most two label-heights away — and trades overlap against distance: points and the curve are worth moving for; the dashed CPS line is not (it spans the full plot height, so only switching ends can avoid it, and a plateau narrower than the label has to cross it). Issue #4 asked for 「できるだけ重ならない」, not zero overlap: a label pulled away from its line to reach empty space reads as belonging to nothing. With no measurement (first render, jsdom) the label falls back to the old inward-anchored spot below the line. The CPS label is placed jointly with it (`placeCurveLabels`): at the bottom of the CPS line, just above the axis, by default — CPS is an x-axis value, so its label belongs on the axis side, and that also keeps it apart from the MRS label, which sits at plateau height. It moves to the top only when that scores better (points crowding the bottom, which on a 1 cpm-floored axis means a plateau of a few cpm). The joint placement was added when the SD made the MRS label long enough to collide with a top-placed CPS label on the manual's worked example; the bottom became the default on review (2026-11-29), after ten test curves showed no new overlap.

**The specimen's font is bundled; everything else on the sheet uses the machine's fonts** (ADR-0018). The specimen and the 50 mm bar are measuring instruments — they assert a physical size — and `pt` fixes the em, not the printed ink: the ink is the face's 字面率 times the em (Hiragino Mincho ProN W3's 読 is 0.913 em, the bundled Noto Serif JP subset 0.918). A fallback stack therefore prints a different-sized specimen on a Mac than on a Windows box, and **the calibration bar cannot see it** — the bar catches scaling, and scaling doesn't move 字面率. So `.specimen-text` names a bundled subset first (`src/assets/mnread-report-mincho.woff2`, ~2 KB, regenerated by `scripts/build-specimen-font.py`; OFL text ships in `public/`). It holds exactly the specimen characters — 読 for MNREAD-J, あ for MNREAD-Jk (SPEC §8.2.2; the table is `src/output/specimen.ts`) — and a character missing from the subset silently falls back to a machine font, so adding one means regenerating the font *and* widening `unicode-range`; `specimen-font.test.ts` checks the table against the range. The report's other text asserts nothing physical and needs no font. Never rescale the glyph to match some other face's ink — the label says "N pt", so the em is what must be N pt. If you swap the font, print it and measure: the browser numbers to reproduce are 0.9179 em (読) and 0.8290 em (あ) at `emulateMedia("print")`. The あ prints smaller than the 読 at the same label; that is correct — hiragana ink is smaller (Q&A A4.2), and the em is what the label asserts.

`docs/report-sample.png` is the printed reference: an A4 scan of the sheet at 300 dpi, from the synthetic session in `apps/web/src/sample/sampleSession.ts` (`?sample` on a dev build, which also stamps the SAMPLE watermark — the data and the watermark share one switch, so neither can appear without the other, and the switch folds to `false` in the published build). It was measured, not eyeballed: text block 180.09 mm against a 180 mm design, calibration bar 49.95 mm against 50 mm (the spec 0.6.6 print, after #4–#6). When you change the report, print it again and measure — a print that looks right can still be scaled, and the bar is what tells you.

**Nothing on the sheet may overflow the page box — Chrome answers overflow by shrinking the whole sheet.** The `SAMPLE` watermark was an `inset: 0` box carrying `transform: rotate(-30deg)`: rotating a 180×267 mm box gives a 289 mm bounding box, and Chrome scaled the printed page to 0.72 to fit it. Every physical dimension went with it — the actual-size specimen and the 50 mm calibration bar included — while `.report`'s `width: auto` refilled the page, so the sheet still looked full and only the measured bar gave it away (36.07 mm). Rotate the text, never the full-size box, and keep `overflow: hidden` on the un-rotated container. The same trap waits for any wide element: a long unbroken string, a fixed-width table, an oversized SVG.

**The sheet is true-size on A4 paper only, and the page cannot enforce that.** `@page { size: A4 portrait }` sets the page box; the paper in the dialog comes from the OS/printer default, and a mismatch makes the driver scale the whole sheet by the A4/Letter ratio — measured, the 50 mm bar came out at 47 mm in Chrome and 53 mm in Safari from Letter paper, in opposite directions. The control point is the machine's default paper size, so it belongs in `docs/review-request.md` and in the on-screen note next to the print button, not in CSS.

The report also carries an **actual-size type specimen** (`pt` is physical, so it prints true at 100%) with a **50 mm calibration bar** so the recipient can detect shrink-to-fit printing. The bar is the only thing that makes the specimen safe to hand out; don't drop it. The specimen is a single character on purpose — a word overflows the column at large recommended sizes.

Overlay labels use no `paint-order: stroke` halo: Chrome writes stroked text to PDF twice, and the report's text layer came out as `CPS 1..40（（目視））`.

When adding to `core`, follow the existing shape: a low-level function throws `RangeError` on a precondition violation (that's a bug — validation should have run first), while `validateSession()` returns `ValidationIssue[]` for anything a user could type.

When adding to `apps/web`, the number must come from `core` and reach the screen through `src/session/derive.ts`; `src/format.ts` is the only place allowed to round. If a display needs a number `core` doesn't return, add it to `core` — do not compute it in a component.
