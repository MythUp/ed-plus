"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const colors = require("../dark-theme-colors.js");

const lightText = colors.parseColor("#edf0f7");
const darkSurface = colors.parseColor("#111722");

test("parses RGB, alpha and short hexadecimal CSS colors", function () {
  assert.deepEqual(colors.parseColor("rgb(230, 140, 76)"), {
    r: 230,
    g: 140,
    b: 76,
    a: 1
  });
  assert.equal(colors.parseColor("rgba(10 20 30 / 50%)").a, 0.5);
  assert.deepEqual(colors.parseColor("#abc"), {
    r: 170,
    g: 187,
    b: 204,
    a: 1
  });
  assert.equal(colors.contrastRatio("not a color", "#111722"), null);
});

test("darkens custom highlight colors enough for readable light text", function () {
  ["rgb(230, 140, 76)", "rgb(230, 230, 76)"].forEach(function (value) {
    const source = colors.parseColor(value);
    const adjusted = colors.adjustBackgroundForDarkTheme(value);
    assert.ok(colors.contrastRatio(lightText, adjusted) >= 4.5);
    assert.ok(colors.contrastRatio("#edf0f7", colors.toCss(adjusted)) >= 4.5);
    assert.notDeepEqual(adjusted, source);
  });
});

test("lightens custom text colors to meet contrast on dark surfaces", function () {
  const source = colors.parseColor("#002060");
  const adjusted = colors.adjustTextForDarkTheme(source, darkSurface);
  assert.ok(colors.contrastRatio(source, darkSurface) < 4.5);
  assert.ok(colors.contrastRatio(adjusted, darkSurface) >= 4.5);
  assert.ok(adjusted.b > source.b);
});

test("keeps custom colors that already have sufficient contrast", function () {
  const background = colors.parseColor("#1b2330");
  const text = colors.parseColor("#edf0f7");
  assert.deepEqual(colors.adjustBackgroundForDarkTheme(background), background);
  assert.deepEqual(colors.adjustTextForDarkTheme(text, background), text);
});
