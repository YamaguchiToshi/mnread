#!/usr/bin/env python3
"""Baskaran ほか 2019 の S1 Appendix（実測曲線 101 本）を数値に起こす。

    python3 -I references/extract-baskaran2019-s1.py \
        references/baskaran2019-s1-curves.pdf references/baskaran2019-s1-curves.json

S1 は R（ggplot2）が書き出したベクター PDF で、点・折れ線・目盛りが座標のまま入っている。
pdftocairo で各ページを SVG にし、座標を読む。目盛りの数字は pdftotext -bbox で読み、
最寄りの目盛り線に対応させて、横軸は線形、縦軸は対数で当てはめる。

起こした数値は、論文当時の mnreadR 2.1.4（mansfield_algorithm_2019.R）の SDev 法に
通すと、論文の報告値（Fig 4 の表、Fig 5 の範囲、本文の曲線 #2）を再現する。
本スクリプトは最後にそれを確かめ、合わなければ書き出さずに止まる。

各ページの見出しは参加者の符号なので、書き出さない。曲線は論文と同じくページ番号で呼ぶ。

必要なもの: Python 3.9 以上（標準ライブラリのみ）、poppler（pdftocairo、pdftotext）。
"""

import hashlib
import html
import json
import math
import re
import statistics
import subprocess
import sys
import tempfile
from pathlib import Path

PAGES = 101
# 目盛りの当てはめ残差・点と折れ線のずれの許容（pt または log10）
TICK_TOL = 1e-4
ON_LINE_TOL = 0.02
FLOOR_TOL = 0.02


def numbers(d):
    return [float(x) for x in re.findall(r"-?\d+(?:\.\d+)?", d)]


def fit(pairs):
    """最小二乗で value = a + b·position を当てはめ、最大残差も返す。"""
    n = len(pairs)
    mx = sum(p for p, _ in pairs) / n
    my = sum(v for _, v in pairs) / n
    b = sum((p - mx) * (v - my) for p, v in pairs) / sum((p - mx) ** 2 for p, _ in pairs)
    a = my - b * mx
    return a, b, max(abs(a + b * p - v) for p, v in pairs)


def seg_distance(px, py, line):
    best = math.inf
    for (x1, y1), (x2, y2) in zip(line, line[1:]):
        dx, dy = x2 - x1, y2 - y1
        L = dx * dx + dy * dy
        t = 0.0 if L == 0 else max(0.0, min(1.0, ((px - x1) * dx + (py - y1) * dy) / L))
        best = min(best, math.hypot(x1 + t * dx - px, y1 + t * dy - py))
    return best


def extract_page(svg_text, words):
    """1ページ分。座標は PDF の向き（左下原点）にそろえる。"""
    H = float(re.search(r'height="([\d.]+)', svg_text).group(1))
    body = re.sub(r"<defs>.*?</defs>", "", svg_text, flags=re.S)
    xticks, yticks, circles, lines, panel = [], [], [], [], None
    for p in re.findall(r"<path[^>]*>", body):
        d = re.search(r' d="([^"]*)"', p).group(1)
        n = numbers(d)
        xs, ys = n[0::2], n[1::2]
        if "matrix(1, 0, 0, -1, 0," not in p:
            ys = [H - y for y in ys]
        if "rgb(19.999695%" in p:  # 軸の目盛り線（濃い灰色の短い線）
            (xticks if abs(xs[0] - xs[1]) < 1e-6 else yticks).append(xs[0] if abs(xs[0] - xs[1]) < 1e-6 else ys[0])
        elif 'stroke="rgb(0%, 0%, 0%)"' in p:  # 点（円）と折れ線
            if d.count("C") >= 4:
                circles.append(((max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2))
            else:
                lines.append(list(zip(xs, ys)))
        elif 'fill="rgb(92.156982%' in p:  # 描画域の背景
            panel = (min(xs), max(xs), min(ys), max(ys))
    if panel is None or not circles or len(lines) != 1:
        raise ValueError("描画域・点・折れ線が見つからない")

    panel_bottom_tl = H - panel[2]
    panel_top_tl = H - panel[3]
    num = [w for w in words if re.fullmatch(r"-?\d+(\.\d+)?", w[4])]
    xlabels = [((a + c) / 2, float(t)) for a, b, c, e, t in num if b > panel_bottom_tl]
    ylabels = [(H - (b + e) / 2, math.log10(float(t))) for a, b, c, e, t in num if c < panel[0]]
    inside = [
        ((a + c) / 2, int(t))
        for a, b, c, e, t in num
        if panel[0] < a and c < panel[1] and panel_top_tl < b < panel_bottom_tl
    ]

    def pair(ticks, labels):
        out = []
        for pos, v in labels:
            t = min(ticks, key=lambda q: abs(q - pos))
            if abs(t - pos) > 6:
                raise ValueError(f"目盛りの数字 {v} に対応する目盛り線がない")
            out.append((t, v))
        return out

    ax, bx, rx = fit(pair(xticks, xlabels))
    ay, by, ry = fit(pair(yticks, ylabels))
    if rx > TICK_TOL or ry > TICK_TOL:
        raise ValueError(f"目盛りが直線に乗らない（横 {rx}, 縦 {ry}）")
    for cx, cy in circles:
        if seg_distance(cx, cy, lines[0]) > ON_LINE_TOL:
            raise ValueError("点が折れ線に乗っていない")

    points = []
    for cx, cy in sorted(circles):
        logmar = ax + bx * cx
        if abs(logmar * 10 - round(logmar * 10)) > 1e-3:
            raise ValueError(f"logMAR {logmar} が 0.1 刻みに乗らない")
        zero = abs(cy - panel[2]) < FLOOR_TOL  # ggplot は −∞（速さ 0）を描画域の下端に描く
        points.append({
            "correctedLogMAR": round(logmar, 1),
            "wpm": 0.0 if zero else 10 ** (ay + by * cy),
            "zeroSpeed": zero,
        })
    labels = []
    for x, e in inside:
        lm = round(ax + bx * x, 1)
        if not any(p["correctedLogMAR"] == lm for p in points):
            raise ValueError(f"誤読数の注記 {e} の位置 {lm} に点がない")
        labels.append({"correctedLogMAR": lm, "errors": e})
    return points, sorted(labels, key=lambda r: r["correctedLogMAR"])


def mnreadr_214(points):
    """mnreadR 2.1.4 mansfield_algo() の SDev 法（照合専用）。

    速さ 0 の行は落とす（curve_param.R の filter）。文字サイズの昇順に並べ、
    窓 [i, j]（1始まり、i は 2 から、j ≥ i+2）を総当たりする。窓の外の最大速度の log が
    窓内の log 速度の平均 − 1.96·SD を下回る窓のうち、平均が最大のものを採る。
    CPS は窓の最小サイズ、MRS は CPS より大きい全行の線形速度の平均（2.1.5 で直された挙動）。
    """
    rows = sorted((p["correctedLogMAR"], p["wpm"]) for p in points if not p["zeroSpeed"])
    n = len(rows)
    if n <= 3:
        return None
    lm = [r[0] for r in rows]
    rs = [r[1] for r in rows]
    L = [math.log(x) for x in rs]
    best, fastest = None, 0.0
    for i in range(2, n - 1):
        for j in range(i + 2, n + 1):
            outside = [rs[k] for k in range(n) if lm[k] < lm[i - 1] or lm[k] > lm[j - 1]]
            if not outside:
                continue
            w = L[i - 1 : j]
            m, s = statistics.mean(w), statistics.stdev(w)
            if math.log(max(outside)) < m - 1.96 * s and m > fastest:
                fastest, best = m, i
    if best is None:
        return None
    cps = lm[best - 1]
    return cps, statistics.mean(rs[k] for k in range(n) if lm[k] > cps)


def check_against_paper(curves):
    res = [mnreadr_214(c["points"]) for c in curves]
    ok = [r for r in res if r]
    mrs = [r[1] for r in ok]
    cps = [r[0] for r in ok]
    checks = [
        ("推定できた曲線", len(ok), 100, 0),
        ("MRS 平均（Fig 4: 105）", round(statistics.mean(mrs)), 105, 0),
        ("MRS SD（Fig 4: 41）", round(statistics.stdev(mrs)), 41, 0),
        ("CPS 平均（Fig 4: 0.87）", round(statistics.mean(cps), 2), 0.87, 1e-9),
        ("CPS SD（Fig 4: 0.27）", round(statistics.stdev(cps), 2), 0.27, 1e-9),
        ("CPS 最小（Fig 5: 0.3）", min(cps), 0.3, 1e-9),
        ("CPS 最大（Fig 5: 1.7）", max(cps), 1.7, 1e-9),
        ("CPS 中央値（Fig 5: 0.9）", statistics.median(cps), 0.9, 1e-9),
        # 本文の値は熟練評定者 SM・AC の目視（CPS 0.7、MRS 68 wpm）。SDev 法の値ではないので MRS は ±1 wpm で見る
        ("曲線 #2 の CPS（本文、熟練評定者: 0.7）", res[1][0], 0.7, 1e-9),
        ("曲線 #2 の MRS（本文、熟練評定者: 68 wpm）", round(res[1][1]), 68, 1),
    ]
    failed = False
    for name, got, want, tol in checks:
        good = abs(got - want) <= tol
        failed |= not good
        print(f"  {'OK ' if good else 'NG '} {name}: {got}")
    detail = (statistics.mean(mrs), statistics.stdev(mrs), statistics.mean(cps), statistics.stdev(cps))
    print("  （丸める前: MRS %.2f ± %.2f wpm, CPS %.4f ± %.4f logMAR）" % detail)
    return not failed


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    pdf, out = Path(sys.argv[1]), Path(sys.argv[2])
    with tempfile.TemporaryDirectory() as tmp:
        words_html = subprocess.run(
            ["pdftotext", "-bbox", str(pdf), "-"], check=True, capture_output=True, text=True
        ).stdout
        pages_words = re.findall(r"<page[^>]*>(.*?)</page>", words_html, flags=re.S)
        if len(pages_words) != PAGES:
            sys.exit(f"ページ数が {len(pages_words)}（{PAGES} のはず）")
        curves = []
        for i in range(1, PAGES + 1):
            svg = Path(tmp) / f"p{i}.svg"
            subprocess.run(["pdftocairo", "-svg", "-f", str(i), "-l", str(i), str(pdf), str(svg)], check=True)
            words = [
                (float(a), float(b), float(c), float(e), html.unescape(t))
                for a, b, c, e, t in re.findall(
                    r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">([^<]*)</word>',
                    pages_words[i - 1],
                )
            ]
            try:
                points, labels = extract_page(svg.read_text(), words)
            except ValueError as e:
                sys.exit(f"#{i}: {e}")
            curves.append({"curve": i, "points": points, "errorLabels": labels})

    print(f"{len(curves)} 本、{sum(len(c['points']) for c in curves)} 点を起こした。論文の報告値との照合:")
    if not check_against_paper(curves):
        sys.exit("論文の報告値と合わない。書き出さない。")

    doc = {
        "source": {
            "citation": "Baskaran K, Macedo AF, He Y, Hernandez-Moreno L, Queirós T, Mansfield JS, Calabrèse A. "
            "Scoring reading parameters: An inter-rater reliability study using the MNREAD chart. "
            "PLOS ONE. 2019;14(6):e0216775",
            "doi": "10.1371/journal.pone.0216775",
            "item": "S1 Appendix. Individual MNREAD curves from the 101 MNREAD measurements.",
            "license": "CC BY 4.0（PLOS ONE）",
            "pdfSha256": hashlib.sha256(pdf.read_bytes()).hexdigest(),
            "extractedWith": "references/extract-baskaran2019-s1.py",
        },
        "notes": [
            "英語版 MNREAD（ポルトガル語版チャート、1文10語）。速さは wpm。距離は 20 cm または 40 cm で、横軸は距離補正後の logMAR。",
            "zeroSpeed: 図の下端に描かれた点。ggplot は速さ 0（log で −∞）を描画域の下端に描く。wpm は 0 とした。",
            "errorLabels: 図中の数字（誤読数）。数字がない行の誤読数は図からは分からない（0 と推定できるが、ここでは推定しない）。",
            "読書時間は 60 × (10 − 誤読数) / wpm で戻せる。速さ 0 でない 789 点のうち 780 点が 0.1 秒刻みになる。",
            "各ページの見出し（参加者の符号）は書き写していない。curve は S1 のページ番号で、論文本文の #番号と同じ。",
        ],
        "curves": curves,
    }
    out.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n")
    print(f"書き出した: {out}")


if __name__ == "__main__":
    main()
