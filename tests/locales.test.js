"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const english = require(path.join(root, "_locales", "en", "messages.json"));
const french = require(path.join(root, "_locales", "fr", "messages.json"));

test("English and French locales define the same message keys", function () {
  assert.deepEqual(Object.keys(french).sort(), Object.keys(english).sort());
});

test("manifest and extension UI reference defined localized messages", function () {
  const files = ["manifest.json", "popup.html", "popup.js", "content.js"];
  const sources = files.map(function (file) {
    return fs.readFileSync(path.join(root, file), "utf8");
  });
  const references = new Set();
  sources.forEach(function (source) {
    for (const match of source.matchAll(/__MSG_([A-Za-z0-9_]+)__/g)) {
      references.add(match[1]);
    }
    for (const match of source.matchAll(/data-i18n="([A-Za-z0-9_]+)"/g)) {
      references.add(match[1]);
    }
    for (const match of source.matchAll(/message\("([A-Za-z0-9_]+)"/g)) {
      references.add(match[1]);
    }
  });

  references.forEach(function (key) {
    assert.ok(english[key], "English message missing: " + key);
    assert.ok(french[key], "French message missing: " + key);
  });
});
