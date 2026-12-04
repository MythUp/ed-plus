"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const backgroundSource = fs.readFileSync(path.join(root, "background.js"), "utf8");

async function requestArchive(subject, date) {
  let messageListener;
  let downloadOptions;
  const context = {
    chrome: {
      runtime: {
        onMessage: {
          addListener: function (listener) {
            messageListener = listener;
          }
        },
        getContexts: async function () {
          return [];
        },
        getURL: function (path) {
          return "chrome-extension://test/" + path;
        },
        sendMessage: async function () {
          return { ok: true, url: "blob:ed-plus/archive" };
        }
      },
      offscreen: {
        createDocument: async function () {}
      },
      downloads: {
        download: async function (options) {
          downloadOptions = options;
          return 12;
        }
      }
    },
    URL: URL,
    console: console
  };
  vm.runInNewContext(backgroundSource, context);

  const response = await new Promise(function (resolve) {
    messageListener({
      type: "edplus-attachments:create",
      subject: subject,
      date: date,
      files: [{
        filename: "cours.pdf",
        fields: [
          ["fichierId", "42"],
          ["leTypeDeFichier", "CDT"],
          ["token", "session-token"]
        ]
      }]
    }, {
      tab: { url: "https://www.ecoledirecte.com/E/1410/CahierDeTexte" }
    }, resolve);
  });

  return {
    response: JSON.parse(JSON.stringify(response)),
    downloadOptions: downloadOptions
  };
}

test("names the archive from its subject and homework date", async function () {
  const result = await requestArchive("NUMERIQUE SC.INFORM.", "vendredi 4 décembre");

  assert.deepEqual(result.response, { ok: true, downloadId: 12 });
  assert.equal(
    result.downloadOptions.filename,
    "EcoleDirecte_NUMERIQUE_SC.INFORM_vendredi_4_décembre.zip"
  );
});

test("sanitizes path separators in subject and date archive parameters", async function () {
  const result = await requestArchive("../Math/Physique", "04/12/2026");

  assert.equal(
    result.downloadOptions.filename,
    "EcoleDirecte_Math_Physique_04_12_2026.zip"
  );
});
