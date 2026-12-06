# 文献

本ディレクトリには本プロジェクトが依拠する文献の PDF などを置く。三層ある。

- **一次資料（正本）** — MNREAD-J / Jk の規範。SPEC.md の各式はここに帰着する
- **原典の実装** — 小田研究室の旧公式解析ツール MNJA。原典が書いていない点の読み方を決めるときに最優先で参照する
- **参考資料** — 英語版 MNREAD についての文献。式の裁定には使わない

**PDF 本体は git で追跡していない**（`.gitignore` の `references/*.pdf`）。再配布の判断を
本リポジトリで行わないためである。下記の入手先から取得して本ディレクトリに置くこと。

**ファイル名の付け方。** 一次資料と MNJA は配布元のファイル名のままにする（多くの文書が名前で引いているため）。
参考資料は `第一著者の姓（小文字・アクセントなし）＋西暦4桁` とし、同じ著者・年が重なるときは `-内容` を足す
（例 `virgili2004-rp.pdf`、`virgili2004-children.pdf`）。論文の付録は `論文名-s番号-内容.pdf` とする。
ダウンロードしたら、この規則に合わせて名前を変えてから置く。

## 一次資料（正本）

小田研究室（東京女子大学）の著作物。**式に関する最終的な権威はこの2点**である。

| ファイル名 | 資料 | 入手先 |
|---|---|---|
| `MNREAD-J-JkMan020518.pdf` | MNREAD-J, Jk チャートマニュアル（小田浩一、2002-05-18） | https://www.cis.twcu.ac.jp/~k-oda/MNREAD-J/MNREAD-J-JkMan020518.pdf |
| `odalab web resource center.pdf` | MNREAD-J Q&A（小田浩一・歓喜仁美・川嶋英嗣・田中恵津子、1998-2010） | https://www.cis.twcu.ac.jp/~k-oda/MNREAD-J/MNREADJ-QandA.html （ページを PDF として保存） |

MNREAD-J 公式ページ: https://www.cis.twcu.ac.jp/~k-oda/MNREAD-J/

## 原典の実装 — 旧公式解析ツール MNJA

| ファイル名 | 資料 | 入手先 |
|---|---|---|
| `mnja1.swf` | MNJA（MNREAD-J 解析プログラム）。"98/5: first programmed by Stephen Mansfield & Koichi Oda" / "01/5: Flash MX version by Hidetsugu Kawashima"（埋め込みページのコメント）。SHA-256 `b5f1e7aee3166c056e1c36b278ebd455da83022703cec954075f57beea92ee96` | https://www2.aasa.ac.jp/people/hkawash/mnja1/mnja1.swf （MNREAD-J 公式ページの「解析プログラム」からリンク）|
| `mnja1.html` | 上を埋め込んだページ（使い方の説明つき、Shift_JIS） | https://www2.aasa.ac.jp/people/hkawash/mnja1/mnja1.html |

**SWF と HTML も git で追跡していない**（`.gitignore`）。Flash は現在のブラウザでは動かないが、
MNJA は、論文・マニュアル・公開コードから組み立てた算出法を確かめるための照合先として、手元でだけ参照する。
本リポジトリには MNJA のコードもそれを読む道具も置かない。照合の結果は `docs/official-ipad-app.md`。

SPEC §1.1 では順位3（原典の実装）に置く（ADR-0001 追記）。式の権威はマニュアルと Q&A のままで、
MNJA はマニュアルが書いていない点（平均の種類、CPS の決め方）を読むときに最優先で参照する。

## 参考資料

英語版 MNREAD の実装についての出典。**式の裁定には使わない**（本仕様の帰着先は上表の2点）。
照合対象がどこまでを指すかを決めるために置いてある。

| ファイル名 | 資料 | 入手先 |
|---|---|---|
| `calabrese2018.pdf` | Calabrèse A, To L, He Y, Berkholtz E, Rafian P, Legge GE. *Comparing performance on the MNREAD iPad application with the MNREAD acuity chart.* Journal of Vision (2018) 18(1):8, 1–11 | https://doi.org/10.1167/18.1.8 （CC BY-NC-ND 4.0）|

この論文の記述（"MNREAD parameters estimation", p.4–5）:

> Both methods used the same calculations: MRS and CPS were estimated using the original
> algorithm described in Legge (2007); RA and ACC were calculated according to the standard
> formulas (Calabrèse, Owsley et al., 2016).

ただし論文が測ったのは 2017 年時点の**プレリリース版**の英語版アプリである（"a prerelease version of
the MNREAD iPad app"）。2026-08 にはこの一文から「iPad 版アプリ = `mnreadR` = Legge 2007 法」と
書いたが、**日本語版アプリ（MNREAD-J / Jk）については成り立たない**ことが、書き出しからの逆算で
分かった（2026-12）。日本語版アプリの MRS は幾何平均で、`mnreadR` 2.1.7 の線形平均とも、本リポジトリの
`packages/core/test/oracle/mansfield.ts` とも一致しない。詳細は `docs/official-ipad-app.md`。

### 算出方法の出典（2026-12 に入手）

各数値の算出方法がどこに由来するかを整理するために集めた文献。上と同じく式の裁定には使わない。
各算出値がどれに依拠するかは SPEC §1.4、判定法の系譜と公式アプリとの照合は `docs/official-ipad-app.md` にまとめた。

| ファイル名 | 資料 | この文献で確かめられること |
|---|---|---|
| `legge1989.pdf` | Legge GE, Ross JA, Luebker A, LaMay JM. Psychophysics of reading VIII: the Minnesota low-vision reading test. *Optom Vis Sci.* 1989;66:843–853（Legge 研究室の書籍ページで配布している原稿版） | MNREAD の前身の検査。1文の速さは「正しく読んだ語数 ÷ 提示時間」で、**複数の有効な推定値を幾何平均でまとめる**（p.6）。同研究室が速さを幾何平均でまとめた最初期の例 |
| `mansfield1996.pdf` | Mansfield JS, Legge GE, Bane MC. Psychophysics of reading XV: font effects in normal and low vision. *Invest Ophthalmol Vis Sci.* 1996;37:1492–1501 | **SDev 法（SD による窓探索）の最初の定義**（付録 "Calculating Critical Print Size and Maximum Reading Rate"）。速さは対数で扱い、MRS は窓内の対数速度の平均（＝幾何平均）。判定幅は SD の2倍と平均の5%の大きいほう。窓の外は大きい側・小さい側の両方が遅いことを求め、候補が複数あれば平均最大の窓を採る |
| `chung1998.pdf` | Chung STL, Mansfield JS, Legge GE. Psychophysics of reading XVIII: the effect of print size on reading speed in normal peripheral vision. *Vision Res.* 1998;38(19):2949–2962 | RSVP 課題で、MNREAD チャートの採点ではない。CPS は two-limb（上の線の傾きを0に固定）を log–log で当てはめた交点。two-limb を対数空間で当てはめる慣行の例 |
| `virgili2004-rp.pdf` | Virgili G, Pierrottet C, Parmeggiani F, Pennino M, Giacomelli G, Steindler P, Menchini U, Orzalesi N. Reading performance in patients with retinitis pigmentosa: a study using the MNREAD charts. *Invest Ophthalmol Vis Sci.* 2004;45:3418–3424 | 英語版アプリのユーザーガイドの CPS の定義文の元になった判定法（Methods）。最大サイズから始め、それより小さい行がすべて「それまでの平均から 1.96 SD 遅い」こと、および「5% 遅い」ことの二条件。食い違えば大きいほうの文字サイズを採る。MRS は CPS **を含む**それより大きい行の速さの平均で、log WPM で扱う |
| `virgili2004-children.pdf` | Virgili G, Cordaro C, Bigoni A, Crovato S, Cecchini P, Menchini U. Reading acuity in children: evaluation and reliability using MNREAD charts. *Invest Ophthalmol Vis Sci.* 2004;45:3349–3354 | 同じ判定法。二条件が食い違ったのは 32% の眼で、5眼はグラフを見て小さいほうを採った |
| `subramanian2006.pdf` | Subramanian A, Pardhan S. The repeatability of MNREAD acuity charts and variability at different test distances. *Optom Vis Sci.* 2006;83:572–576 | MRS はプラトーの速さの平均、CPS は先行サイズの平均から 1.96 SD 遅いかで判定（Virgili 2004 を引用） |
| `cheung2008.pdf` | Cheung SH, Kallie CS, Legge GE, Cheong AM. Nonlinear mixed-effects modeling of MNREAD data. *Invest Ophthalmol Vis Sci.* 2008;49:828–835 | 指数減衰と two-limb の定義（どちらも log10 wpm に当てはめる）。CPS は MRS の一定割合に達するサイズ。two-limb との対応では 80% を折衷として勧める |
| `subramanian2009.pdf` | Subramanian A, Pardhan S. Repeatability of reading ability indices in subjects with impaired vision. *Invest Ophthalmol Vis Sci.* 2009;50:3643–3647 | 同じ判定法。再現性の評価のため速さを log10 に変換 |
| `patel2011.pdf` | Patel PJ, Chen FK, Da Cruz L, Rubin GS, Tufail A. Test–retest variability of reading performance metrics using MNREAD in patients with age-related macular degeneration. *Invest Ophthalmol Vis Sci.* 2011;52:3854–3859 | MRS・CPS の採点法の比較（Table 1）。Virgili 2004 の方法は対数速度で 1.96 SD と 5% の二条件。80% 基準で CPS の再現性が上がる |
| `calabrese2016-acc.pdf` | Calabrèse A, Owsley C, McGwin G, Legge GE. Development of a reading accessibility index using the MNREAD acuity chart. *JAMA Ophthalmol.* 2016;134:398–405 | ACC の定義と欠測の規則3つ（Figure 1）。200 wpm は健常若年者 365 名の平均 200.70 wpm に由来。この論文の CPS は NLME の 90% |
| `baskaran2019.pdf` | Baskaran K ほか. Scoring reading parameters: An inter-rater reliability study using the MNREAD chart. *PLOS ONE.* 2019;14(6):e0216775 | 評定者と NLME の一致は **90% で最高**（Table 4、ICC 0.83）。80% が最高なのは SDev と NLME の一致（Table 3）。SPEC §7 の「90%（Baskaran 2019）」は正しく、要旨の 80% とは別の比較 |
| `baskaran2019-s1-curves.pdf` | 同論文 S1 Appendix（101ページ、1ページに1本の曲線） | 視覚障害者の実測曲線 101 本。ベクター図なので数値に起こせる（下記「Baskaran 2019 付録 S1 の実測曲線」） |
| `baskaran2019-s2-rater-instructions.pdf` | 同論文 S2 Appendix（評定者向け手引き、6ページ） | 目視で MRS・CPS を読む手順。標準の曲線のほか、釣鐘形・プラトーに届かない・なだらかに上がる・階段状の4例で、どこをプラトーと読むかを示す |
| `baskaran2019-s3-nlme-fits.pdf` | 同論文 S3 Appendix（7ページ） | 101 本への NLME の当てはめ曲線。CPS の値は書かれていない |

### Baskaran 2019 付録 S1 の実測曲線（2026-12-06 確認）

S1 は R（ggplot2、`mnreadR` の `mnreadCurve`）が書き出したベクター PDF で、点・線・目盛りが座標のまま入っている。
これを数値に起こしたものを、検証用のデータとして本ディレクトリに置く。**PDF と違い、この2つは git で追跡する。**

| ファイル名 | 中身 |
|---|---|
| `baskaran2019-s1-curves.json` | 起こした数値。曲線ごとに、距離補正後の logMAR・wpm・速さ 0 かどうか・図中の誤読数。出典・ライセンス・元 PDF の SHA-256 を冒頭に記す |
| `extract-baskaran2019-s1.py` | 上を作るスクリプト（Python 標準ライブラリと poppler だけで動く） |

追跡してよいと判断した理由: PLOS ONE の論文と付録は CC BY 4.0 で、出典を示せば再配布も改変もできる。
参加者の符号（各ページの見出し）は書き写していない。

作り直すときは、元 PDF（SHA-256 `a9df196cb5d40d20aaec9af3a202e603aab315d098e5806663b7224dd0535cfb`）を置いて

```
python3 -I references/extract-baskaran2019-s1.py references/baskaran2019-s1-curves.pdf references/baskaran2019-s1-curves.json
```

を実行する。スクリプトは最後に下の「論文の数値の再現」を確かめ、合わなければ書き出さずに止まる。出力は毎回同じになる。

起こした数値について確かめたこと:

- **中身。** 101 本・893 点。横軸は距離補正後の logMAR（0.1 刻みから最大 2×10⁻⁵ のずれ）、縦軸は wpm。
  目盛りの当てはめ残差は対数で 1.5×10⁻⁵ 以下。誤読数（次項）と合わせて 60×(10−誤読数)/wpm で読書時間を戻すと、
  速さ 0 でない 789 点のうち 780 点が 0.1 秒刻み（600 点は整数秒）になる。
- **図の注記。** 点の近くの数字は誤読数である（上の読書時間の戻し方が成り立つことで確かめた）。グラフの下端に
  貼りついた 104 点は速さ 0（対数で −∞）で、101 点が誤読数 10 の行である。
- **論文の数値を再現できる。** 起こした数値に、論文当時の `mnreadR` 2.1.4（`mansfield_algorithm_2019.R`）の
  SDev 法を当てると、MRS 105.0 ± 41.4 wpm、CPS 0.869 ± 0.268 logMAR（100 本、1 本は推定不能）となり、
  論文の Fig 4 の表（105 ± 41 wpm、0.87 ± 0.27 logMAR）と Fig 5 の範囲（CPS 0.3〜1.7、中央値 0.9）に一致する。
  本文の曲線 #2 の例（熟練評定者の目視で CPS 0.7、MRS 68 wpm）とも、CPS 0.7・MRS 68.8 wpm で合う。
- **版による違いも見える。** `mnreadR` 2.1.7 の規則（本リポジトリの `packages/core/test/oracle/mansfield.ts`）では
  CPS 0.988 ± 0.295 になる。差は窓の最小点数（2.1.4 は3点、2.1.7 は2点）だけで生じる。

本アプリの算出法に通すレポートは

```
pnpm --filter @mnread/core report:baskaran
```

で出る（`packages/core/test/oracle/baskaran-report.ts`）。英語版の記録を MNREAD-J の 19 段の入力に写し
（誤読数を 3 倍、読書時間はそのまま、補正後 logMAR が同じになる測定距離）、出荷既定の構成で `analyze()` を通す。
最初に上の 2.1.4 の再現を確かめ、合わなければ止まる。仕様 0.8.0 / アルゴリズム 0.7.0 での主な結果（2026-12-06）:

- 101 本すべて入力エラーなく解析できる。レビュー要求は 86 本で、多いのは `HIGH_INFLUENCE_POINT`（59 本）。
- レビュー要求のない 15 本では、SDev 法 v1 と 2.1.4 の CPS の差がすべて 0.1 以内。論文が判断の難しい例に挙げた
  5 本（#2・#31・#58・#70・#89）にはすべてレビュー要求が出る。
- 101 本すべてでチャート 1.0 の段に点がない（記録上の欠け）。SDev 法 v1 は欠測段をまたがないので、22 本でプラトーが
  その手前で切れ、CPS が 1.1（2 本は 1.4）になる。22 本ともレビュー要求は出るが、`PLATEAU_GAP` が出るのは 1 本。
- 階段状の曲線（#31・#89 など）では、SDev 法 v1 は上の段を、MNJA 互換と 2.1.4 は長い下の段を採る。付録 S2 の
  評定者向けの手引き（Example 5）は上の段を採るよう指示している。

使えないもの・注意:

- 評定者 7 名と各アルゴリズムの**曲線ごとの値は付録にない**。論文には集計（平均・ICC）と Fig 4・5 のラスター図しかない。
  元データは DiVA（accession diva2:1316755）にあるとされるが、サイトが自動取得を拒むため未確認。
- 英語版 MNREAD（10 語、wpm、ポルトガル語版チャート）の記録である。日本語版の定数（ADR-0001）は持ち込まない。
  使えるのは、速さの単位に依存しない算出法（SDev 法など）の動作確認である。合成曲線では作りにくい、実際の
  ロービジョンの曲線の崩れ方（釣鐘形、プラトーに届かない、途中の速さ 0 など）を含む。窓探索の 5% の下限は
  速さの単位に依存するので、wpm のままでは MNJA と同じ条件にならない。
- 誤読数の数字がない行は、図からは誤読数が分からない（0 と見てよさそうだが、データには推定を入れていない）。
- 各ページの見出しは参加者の符号（イニシャルと番号）である。本リポジトリでは論文と同じくページ番号（#1〜#101）で呼び、
  符号は書き写さない。

## 入手待ち — 算出方法を確かめるための文献

入手したら PDF を本ディレクトリに置き、上の表へ移す。書誌は、手元にある論文の引用文献欄から写したもの。

| # | 文献 | 確かめたいこと |
|---|---|---|
| A1 | Legge GE. *Psychophysics of Reading in Normal and Low Vision.* Lawrence Erlbaum; 2007. ISBN 0-8058-4328-0. **第5章**（Mansfield JS, Legge GE. The MNREAD acuity chart） | 公式アプリと mnreadR が引く版の定義。1996 年の付録から何を変えたか（平均の5%の下限を外したか、2 SD を 1.96 SD にしたか、窓の最小点数、窓が採れないときの扱い） |
| B5 | Mansfield JS, Ahn SJ, Legge GE, Luebker A. A new reading-acuity chart for normal and low vision. *Ophthalmic and Visual Optics/Noninvasive Assessment of the Visual System Technical Digest.* 1993;3:232–235 | MNREAD の最初の採点方法。入手が難しければ後回しでよい |
| C1 | 日本語版 iPad アプリ（MNREAD-J / Jk）の説明書・仕様書。公開されているものは見つかっていない。小田研究室への問い合わせが要る | 英語版から変えた点。MRS の平均の取り方、ACC の除数（書き出しからの逆算では J が約 200、Jk が約 194） |
| C2 | 中村仁美, 小田浩一. 平仮名単語を用いた読書チャート MNREAD-JK. 第8回視覚障害リハビリテーション研究発表大会論文集. 1999:105–108 | Jk の開発時の採点・算出方法 |
| C3 | 石井雅子, 張替涼子, 阿部春樹. MNREAD-Jk 読書速度調査. 日本視能訓練士協会誌. 2006;35:147–154 | 日本の臨床研究での処理方法 |
| C4 | MNREAD-J の開発論文・日本語の基準値の論文（書誌未特定） | 日本語版の原著での MRS・CPS の求め方。マニュアル（2002）より前の記述があれば |

### 入手済み（本ディレクトリには未配置）

調査の途中で本文を読んだもの。式の裁定に使うなら、PDF を本ディレクトリに置く。

- MNREAD App user guide v0.9（Calabrèse ほか、2017、英語版 iPad アプリ）— 算出方法は2文だけ
- Calabrèse A ほか. Baseline MNREAD measures for normally sighted subjects from childhood to old age. *Invest Ophthalmol Vis Sci.* 2016;57:3836–3843
- 高木琉亜, 川嶋英嗣. 文字の平体化が読みに及ぼす影響. 視覚リハビリテーション研究. 2023;11(2) — 「Mansfield の方法（Legge, 2007）」で推定と明記
- 石井雅子, 張替涼子, 阿部春樹. 就学にあたり読書検査を行なったロービジョン児6例の検討. 日本視能訓練士協会誌. 2008;37:179–186 — 算出方法の記載なし
- mnreadR 2.1.4 / 2.1.7 のソース（CRAN アーカイブ）

## 閲覧方法

式・表・スコアシートが図として組まれているため、テキスト抽出ではなくページを画像として読む必要がある。

```
brew install poppler
```

を入れたうえで、Claude Code の Read ツールに `pages` を指定して読む。

## 原典から本リポジトリに取り込んだもの

PDF がなくても開発と検証は進められる。原典の数値は `packages/fixtures/data/` に出所つきで転記済みで、転記の健全性は `pnpm verify:fixtures` が独立の参照式で検証する。

| fixture | 原典の該当箇所 |
|---|---|
| `qa-point-size.json` | Q&A A4.3 のポイント換算表（21件・9桁） |
| `manual-table-a-distance.json` | マニュアル 表A 距離補正（33件） |
| `manual-table-b-decimal-acuity.json` | マニュアル 表B 小数視力 |
| `manual-table-c-speed.json` | マニュアル 表C 読書時間→読書速度 |
| `chart-printed-values.json` | 図1a チャート印刷 M size |
| `manual-worked-example.json` | §4 測定例（患者HK、15cm、19行）と §4.1〜§4.5 の記載値 |

式そのものの出典は SPEC.md の各節に locator つきで記載してある。

## 注意

原典に当たるべき場面では、`deep-research-report-1.md` / `-2.md`（二次資料）ではなくこちらを見ること。実際、M 値の定数について二次資料からは判断がつかず、Q&A A7 の原文で確定した経緯がある（ADR-0007）。
