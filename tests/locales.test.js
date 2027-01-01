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

test("popup and EcoleDirecte expose a localized, system-aware dark theme toggle", function () {
  const popup = fs.readFileSync(path.join(root, "popup.html"), "utf8");
  const popupScript = fs.readFileSync(path.join(root, "popup.js"), "utf8");
  const contentScript = fs.readFileSync(path.join(root, "content.js"), "utf8");
  const contentStyles = fs.readFileSync(path.join(root, "content.css"), "utf8");

  assert.match(popup, /id="dark-theme-enabled"/);
  assert.match(popup, /data-i18n="darkThemeToggle"/);
  assert.match(popupScript, /darkThemeEnabled/);
  assert.match(popupScript, /darkThemeEnabled: null/);
  assert.match(popupScript, /prefers-color-scheme: dark/);
  assert.match(popupScript, /themePreferenceChangeReceived/);
  assert.match(popupScript, /if \(!themePreferenceChangeReceived\)/);
  assert.match(contentScript, /prefers-color-scheme: dark/);
  assert.match(contentScript, /edplus-dark-theme/);
  assert.match(contentScript, /darkThemeEnabled: null/);
  assert.match(contentStyles, /html\.edplus-dark-theme/);
  assert.match(contentStyles, /html\.edplus-dark-theme \.dhx_cal_event/);
  assert.match(contentStyles, /html\.edplus-dark-theme \.avatar-dropdown:hover/);
  assert.match(contentStyles, /html\.edplus-dark-theme \.container-bg/);
  assert.match(contentStyles, /html\.edplus-dark-theme #encart-graphiques \.highcharts-background/);
  assert.match(contentStyles, /html\.edplus-dark-theme #encart-graphiques \.highcharts-legend-box/);
  assert.match(contentStyles, /html\.edplus-dark-theme #encart-graphiques \.highcharts-series-1 \.highcharts-graph/);
  assert.match(contentStyles, /html\.edplus-dark-theme #content-espacesTravail/);
  assert.match(contentStyles, /html\.edplus-dark-theme \.double-padding:has\(\.dropzone-container\)/);
  assert.match(contentStyles, /html\.edplus-dark-theme \.main-container\.container-bg\.double-padding/);
  assert.match(contentStyles, /html\.edplus-dark-theme \.main-container\.container-bg\.double-padding details > summary/);
  assert.match(contentStyles, /html\.edplus-dark-theme \.edt-onglets/);
  assert.match(contentStyles, /html\.edplus-dark-theme \.dhx_cal_weekNumber/);
  assert.match(contentStyles, /html\.edplus-dark-theme \.bs-datepicker/);
  assert.match(contentStyles, /html\.edplus-dark-theme #content-espaceTravail \.avatar-name-container/);
  assert.match(contentStyles, /html\.edplus-dark-theme \.edplus-hidden-workspaces/);
  assert.match(contentStyles, /html\.edplus-dark-theme #portemonnaie/);
  assert.match(contentStyles, /html\.edplus-dark-theme \.dhx_scheduler_month/);
  assert.match(contentStyles, /html\.edplus-dark-theme \.modal-header\.d-print-none button/);
  assert.match(contentStyles, /html\.edplus-dark-theme ngx-extended-pdf-viewer/);
  assert.match(contentStyles, /ngx-extended-pdf-viewer pdf-zoom-dropdown #scaleSelect/);
  assert.match(contentStyles, /html\.edplus-dark-theme \.ed-card > \.card-footer\.bloc-plus/);
  assert.match(contentStyles, /html\.edplus-dark-theme p\.contenu-non-maitrise\.contenuAfaire\.ck-content/);
  assert.match(contentStyles, /html\.edplus-dark-theme \.un-message:hover/);
  assert.match(contentStyles, /html\.edplus-dark-theme \.messagerie-dossier\.actif/);
  assert.match(contentStyles, /html\.edplus-dark-theme main#login/);
  assert.match(contentStyles, /html\.edplus-dark-theme main#login \.login-container/);
  assert.match(contentStyles, /html\.edplus-dark-theme main#login \.login-container \.autopromo \{/);
  assert.match(contentStyles, /html\.edplus-dark-theme main#login \.login-container \.autopromo-img/);
  assert.match(contentStyles, /html\.edplus-dark-theme \.ed-card\.p-4/);
  assert.match(contentStyles, /html\.edplus-dark-theme \.ed-tabs \.ed-tab:hover/);
  assert.match(contentStyles, /html\.edplus-dark-theme \.edplus-picker-history > summary/);
  assert.match(contentStyles, /html\.edplus-dark-theme \.edplus-picker-history > summary:focus-visible/);
  assert.match(contentStyles, /html\.edplus-dark-theme \.item-menu:hover/);
  assert.match(contentStyles, /html\.edplus-dark-theme section#quoi-de-neuf-panel/);
  assert.match(contentStyles, /html\.edplus-dark-theme section#quoi-de-neuf-panel \.message-item/);
  assert.doesNotMatch(contentStyles, /section#quoi-de-neuf-panel[^}]*:hover/);
  assert.match(contentScript, /adjustDarkHomeworkColors/);
  assert.match(contentScript, /EdPlusDarkThemeColors/);
  assert.ok(english.darkThemeToggle);
  assert.ok(french.darkThemeToggle);
});

test("content script is available to track client-side navigation across EcoleDirecte", function () {
  const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
  assert.ok(Number(manifest.minimum_chrome_version) >= 116);
  assert.ok(manifest.content_scripts.some(function (entry) {
    return entry.matches.includes("https://www.ecoledirecte.com/*");
  }));
  assert.equal(manifest.background.service_worker, "background.js");
  const extensionContentScript = manifest.content_scripts.find(function (entry) {
    return entry.js.includes("content.js");
  });
  assert.ok(extensionContentScript);
  assert.ok(extensionContentScript.js.indexOf("dark-theme-colors.js") <
    extensionContentScript.js.indexOf("content.js"));
  assert.ok(manifest.host_permissions.includes("https://api.ecoledirecte.com/*"));
  assert.ok(manifest.permissions.includes("downloads"));
  assert.ok(manifest.permissions.includes("offscreen"));
  assert.ok(manifest.content_scripts.some(function (entry) {
    return entry.world === "MAIN" && entry.js.includes("download-bridge.js");
  }));
});
