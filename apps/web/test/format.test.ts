/**
 * 表示の丸め（SPEC §9）のうち、MRS のばらつきの書き方（ADR-0022）。
 *
 * 幾何平均には相対的なばらつき（%）を、算術平均には cpm の SD を添える。
 * 片方の方式にもう片方の書き方が紛れ込むと、「± 22」が cpm なのか % なのか
 * 読み手に区別がつかなくなる。
 */
import { describe, expect, it } from "vitest";

import { formatMrsSpread, formatPercent } from "../src/format.js";

describe("formatPercent", () => {
  it("桁を落とすだけで、値を作らない", () => {
    expect(formatPercent(5.438845173565326, 1)).toBe("5.4");
    expect(formatPercent(5.438845173565326, 0)).toBe("5");
  });

  it("値がないときは「—」", () => {
    expect(formatPercent(null, 1)).toBe("—");
    expect(formatPercent(Number.NaN, 0)).toBe("—");
  });
});

describe("formatMrsSpread", () => {
  it("幾何平均は相対的なばらつき（%）を添える", () => {
    expect(formatMrsSpread({ sdCpm: null, spreadPercent: 5.4388 })).toBe("、ばらつき ±5.4%");
  });

  it("算術平均は cpm の SD を添える", () => {
    expect(formatMrsSpread({ sdCpm: 22.068, spreadPercent: null })).toBe("、SD=22");
  });

  it("どちらもなければ何も添えない", () => {
    expect(formatMrsSpread({ sdCpm: null, spreadPercent: null })).toBe("");
  });
});
