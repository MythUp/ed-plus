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

test("popup and README disclose no affiliation with Aplim or EcoleDirecte", function () {
  assert.match(english.nonAffiliationDisclaimer.message, /not affiliated with Aplim.*EcoleDirecte/);
  assert.match(french.nonAffiliationDisclaimer.message, /non affilié à Aplim.*EcoleDirecte/);
  const popup = fs.readFileSync(path.join(root, "popup.html"), "utf8");
  const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
  assert.match(popup, /data-i18n="nonAffiliationDisclaimer"/);
  assert.match(readme, /not affiliated with Aplim.*EcoleDirecte/);
});

test("popup does not display redundant enabled or disabled status text", function () {
  const popup = fs.readFileSync(path.join(root, "popup.html"), "utf8");
  assert.doesNotMatch(popup, /statusEnabled|statusDisabled/);
  assert.equal(english.statusEnabled, undefined);
  assert.equal(english.statusDisabled, undefined);
  assert.equal(french.statusEnabled, undefined);
  assert.equal(french.statusDisabled, undefined);
});

test("popup exposes independent controls for notes, workspace hiding and random picking", function () {
  const popup = fs.readFileSync(path.join(root, "popup.html"), "utf8");
  assert.match(popup, /id="notes-enabled"/);
  assert.match(popup, /id="workspace-hiding-enabled"/);
  assert.match(popup, /id="random-picker-enabled"/);
  assert.match(popup, /id="homework-attachments-enabled"/);
  assert.match(popup, /data-clear-module="notes"/);
  assert.match(popup, /data-clear-module="workspaces"/);
  assert.match(popup, /data-clear-module="picker"/);
  assert.ok(english.notesFeatureToggle);
  assert.ok(english.workspaceHidingToggle);
  assert.ok(english.randomPickerToggle);
  assert.ok(english.homeworkAttachmentsToggle);
  assert.ok(french.notesFeatureToggle);
  assert.ok(french.workspaceHidingToggle);
  assert.ok(french.randomPickerToggle);
  assert.ok(french.homeworkAttachmentsToggle);
});

test("content script is available to track client-side navigation across EcoleDirecte", function () {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
  assert.ok(Number(manifest.minimum_chrome_version) >= 116);
  assert.ok(manifest.content_scripts.some(function (entry) {
    return entry.matches.includes("https://www.ecoledirecte.com/*");
  }));
  assert.equal(manifest.background.service_worker, "background.js");
  assert.ok(manifest.host_permissions.includes("https://api.ecoledirecte.com/*"));
  assert.ok(manifest.permissions.includes("downloads"));
  assert.ok(manifest.permissions.includes("offscreen"));
  assert.ok(manifest.content_scripts.some(function (entry) {
    return entry.world === "MAIN" && entry.js.includes("download-bridge.js");
  }));
});
