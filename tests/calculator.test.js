"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const calculator = require("../calculator.js");

test("parses decimal commas and identifies non-significant grades", function () {
  assert.deepEqual(calculator.parseGradeLabel(" 6,25 "), {
    value: 6.25,
    nonSignificant: false
  });
  assert.deepEqual(calculator.parseGradeLabel("(12)"), {
    value: 12,
    nonSignificant: true
  });
  assert.deepEqual(calculator.parseGradeLabel("16,25. Non significative"), {
    value: 16.25,
    nonSignificant: true
  });
  assert.equal(calculator.parseGradeLabel("Abs"), null);
});

test("excludes a non-significant grade from the weighted average", function () {
  const nonSignificantGrade = calculator.parseGradeLabel("16,25. Non significative");
  const average = calculator.calculateSubjectAverage([
    { value: 20 },
    { value: 20 },
    { value: 17, coefficient: 0.5 },
    { ...nonSignificantGrade, coefficient: 1 }
  ], 20);
  assert.equal(average, 19.4);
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
  assert.equal(calculator.getPageSection("/E/1410/EspacesTravail/998/membres"), "members");
  assert.equal(calculator.getPageSection("/E/1410/CahierDeTexte"), "homework");
  assert.equal(calculator.getPageSection("/E/1410/CahierDeTexte/"), "homework");
  assert.equal(calculator.getPageSection("/E/1410/Messagerie"), "other");
});

test("filters random-draw candidates by category and prior draws", function () {
  const members = [
    { id: "student-1", type: "student" },
    { id: "parent-1", type: "parent" },
    { id: "student-2", type: "student" }
  ];
  assert.deepEqual(calculator.getAvailableMembers(
    members,
    ["student"],
    ["student-1"],
    false
  ), [{ id: "student-2", type: "student" }]);
  assert.deepEqual(calculator.getAvailableMembers(
    members,
    ["student"],
    ["student-1"],
    true
  ), [members[0], members[2]]);
});

test("random draw animation has a variable path and always ends on the selected member", function () {
  const members = [
    { id: "student-1" },
    { id: "student-2" },
    { id: "student-3" }
  ];
  const winner = members[2];
  const sequence = calculator.createDrawSequence(
    members,
    winner,
    4,
    function (length) { return length - 1; }
  );
  assert.equal(sequence.length, 5);
  assert.equal(sequence[sequence.length - 1], winner);
  assert.notEqual(sequence[sequence.length - 2], winner);
  const longerSequence = calculator.createDrawSequence(
    members,
    winner,
    8,
    function (length) { return length - 1; }
  );
  assert.equal(longerSequence.length, 9);
  assert.ok(longerSequence.every(function (member) { return members.includes(member); }));
});
