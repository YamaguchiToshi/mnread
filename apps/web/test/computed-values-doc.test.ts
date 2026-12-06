// @vitest-environment node
/**
 * 算出値一覧（docs/computed-values.md）が現行の算出から遅れていないか。
 *
 * 一覧は説明責任のための索引で、式の正本は SPEC.md にある。算出結果が変わりうる変更では
 * 仕様かアルゴリズムの版が上がる（SPEC §10）ので、一覧の冒頭の版が現行と一致することを
 * 確かめれば、見直しを忘れたまま版だけ上げることはできなくなる。
 * あわせて、算出法 ID・MRS 方式 ID・品質フラグがすべて一覧に載っていることを確かめる。
 * 新しい ID を足したのに一覧に書かなければ、ここで落ちる。
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { ALGORITHM_VERSION, SPEC_VERSION } from "@mnread/core";
import { describe, expect, it } from "vitest";

import { CPS_METHOD_LABEL, MRS_METHOD_LABEL, QUALITY_FLAG_LABEL } from "../src/labels.js";

const doc = readFileSync(
  fileURLToPath(new URL("../../../docs/computed-values.md", import.meta.url)),
  "utf8",
);

describe("算出値一覧", () => {
  it("冒頭の版が現行の仕様・アルゴリズムの版と一致する", () => {
    expect(doc).toContain(`**対象: 仕様 ${SPEC_VERSION} / アルゴリズム ${ALGORITHM_VERSION}**`);
  });

  it.each([
    ...Object.keys(CPS_METHOD_LABEL),
    ...Object.keys(MRS_METHOD_LABEL),
    ...Object.keys(QUALITY_FLAG_LABEL),
  ])("%s が載っている", (id) => {
    expect(doc).toContain(`\`${id}\``);
  });
});
