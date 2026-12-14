import { test } from "node:test";
import assert from "node:assert/strict";
import { toLight, lightValue, parseColor } from "../theme.js";

const lum = (c) => {
  const { r, g, b } = parseColor(c);
  return (r + g + b) / 3;
};
test("light theme: surfaces lighten, text darkens, accents keep their hue", () => {
  assert.ok(lum(toLight("#101110", "bg")) > 235, "the canvas turns light");
  assert.ok(lum(toLight("#242524", "bg")) > lum(toLight("#101110", "bg")), "raised surfaces are lighter than the canvas");
  assert.ok(lum(toLight("#f4f4ef", "fg")) < 30, "text turns dark");
  assert.equal(toLight("#0f1a14", "fg"), "#0f1a14", "dark text on a bright badge stays");
  assert.equal(toLight("#ffffff14", "bg"), "rgba(0, 0, 0, 0.067)", "white hairlines become black ones");
  assert.equal(toLight("#6fd39c", "bg"), "#6fd39c", "accent surfaces stay");
  const green = parseColor(toLight("#6fd39c", "fg"));
  assert.ok(green.g > green.r && green.g > green.b && lum(toLight("#6fd39c", "fg")) < lum("#6fd39c"), "accent text keeps its hue, darker");
  assert.equal(toLight("not a colour"), "not a colour");
  assert.match(lightValue("box-shadow", "0 8px 22px #0003, inset 0 1px #ffffff06"), /rgba\(0, 0, 0, 0\.09\).*rgba\(0, 0, 0, 0\.02\)/);
  assert.match(lightValue("color", "rgb(244, 244, 239)"), /^rgb\(\d+, \d+, \d+\)$/);
});
test("selectors with :is() stay whole", async () => {
  const { lightCss } = await import("../theme.js");
  const rule = { selectorText: '#t3-fleet .node:is([data-state="A"], [data-state="B"]), #t3-fleet .x', style: { cssText: "color: #f4f4ef; box-shadow: 0 0 0 3px #161716" } };
  const css = lightCss([rule]);
  assert.match(css, /^#t3-fleet:where\(\[data-theme="light"\]\) \.node:is\(\[data-state="A"\], \[data-state="B"\]\),#t3-fleet:where\(\[data-theme="light"\]\) \.x\{/);
  assert.match(css, /box-shadow:0 0 0 3px rgb\(2[45]\d/, "a solid ring in the card colour turns light");
});
