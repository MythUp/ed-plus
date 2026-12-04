"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const calculator = require("../calculator.js");

test("parses decimal commas and excludes notes in parentheses", function () {
  assert.deepEqual(calculator.parseGradeLabel(" 6,25 "), {
    value: 6.25,
    nonSignificant: false
  });
  assert.equal(calculator.parseGradeLabel("(12)"), null);
  assert.equal(calculator.parseGradeLabel("Abs"), null);
});

test("calculates a weighted average on the selected scale", function () {
  const average = calculator.calculateSubjectAverage([
    { value: 12, denominator: 20, coefficient: 1 },
    { value: 5, denominator: 5, coefficient: 0.5 },
    { value: 18, denominator: 20, coefficient: 3 },
    { value: 20, denominator: 20, coefficient: 2, nonSignificant: true }
  ], 15);
  assert.equal(average, 12.666666666666666);
});

test("does not turn a zero coefficient into the default coefficient", function () {
  const average = calculator.calculateSubjectAverage([
    { value: 20, denominator: 20, coefficient: 0 },
    { value: 10, denominator: 20 }
  ], 20);
  assert.equal(average, 10);
});

test("weights general average by subject coefficients", function () {
  assert.equal(calculator.calculateGeneralAverage([
    { average: 16, coefficient: 3 },
    { average: 12, coefficient: 1 }
  ]), 15);
});

test("formats a French decimal and suppresses trailing zeros", function () {
  assert.equal(calculator.formatAverage(16.98), "16,98");
  assert.equal(calculator.formatAverage(17), "17");
});

test("detects Notes and Workspaces sections from the current SPA route", function () {
  assert.equal(calculator.getPageSection("/E/1410/Notes"), "notes");
  assert.equal(calculator.getPageSection("/E/1410/EspacesTravail/"), "workspaces");
  assert.equal(calculator.getPageSection("/E/1410/EspacesTravail/941"), "other");
  assert.equal(calculator.getPageSection("/E/1410/Messagerie/Compose"), "compose");
  assert.equal(calculator.getPageSection("/E/1410/Messagerie"), "other");
});
