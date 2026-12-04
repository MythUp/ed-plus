"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const zip = require("../zip.js");

const root = path.join(__dirname, "..");
const offscreenSource = fs.readFileSync(path.join(root, "offscreen.js"), "utf8");
const downloadUrl = "https://api.ecoledirecte.com/v3/telechargement.awp?verbe=get";

function createOffscreenContext(fetch) {
  let messageListener;
  const context = {
    chrome: {
      runtime: {
        onMessage: {
          addListener: function (listener) {
            messageListener = listener;
          }
        }
      }
    },
    fetch: fetch,
    URLSearchParams: URLSearchParams,
    Uint8Array: Uint8Array,
    TextEncoder: TextEncoder,
    Blob: Blob,
    URL: {
      createObjectURL: function (blob) {
        context.archiveBlob = blob;
        return "blob:ed-plus/archive";
      },
      revokeObjectURL: function () {}
    },
    window: {
      setTimeout: function () {}
    },
    EdPlusZip: zip
  };
  vm.runInNewContext(offscreenSource, context);
  return {
    context: context,
    createArchive: function (files) {
      return new Promise(function (resolve) {
        messageListener({
          target: "edplus-offscreen",
          type: "create-attachment-archive",
          files: files
        }, {}, resolve);
      });
    }
  };
}

test("fetches each attachment and assembles a single ZIP", async function () {
  const requests = [];
  const offscreen = createOffscreenContext(async function (url, options) {
    requests.push({ url: url, options: options });
    const data = new TextEncoder().encode("file " + requests.length);
    return {
      ok: true,
      headers: { get: function () { return "application/octet-stream"; } },
      arrayBuffer: async function () {
        return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
      }
    };
  });

  const response = await offscreen.createArchive([
    { filename: "one.pdf", fields: [["fichierId", "1"], ["token", "t1"]] },
    { filename: "two.pdf", fields: [["fichierId", "2"], ["token", "t2"]] }
  ]);
  const archive = new Uint8Array(await offscreen.context.archiveBlob.arrayBuffer());

  assert.deepEqual(JSON.parse(JSON.stringify(response)), {
    ok: true,
    url: "blob:ed-plus/archive"
  });
  assert.equal(offscreen.context.archiveBlob.type, "application/zip");
  assert.equal(requests.length, 2);
  requests.forEach(function (request, index) {
    assert.equal(request.url, downloadUrl);
    assert.equal(request.options.method, "POST");
    assert.equal(request.options.credentials, "include");
    assert.equal(
      request.options.body.toString(),
      "fichierId=" + (index + 1) + "&token=t" + (index + 1)
    );
  });
  assert.equal(archive[0], 0x50);
  assert.equal(archive[1], 0x4b);
});

test("rejects API error responses instead of archiving them as files", async function () {
  const offscreen = createOffscreenContext(async function () {
    return {
      ok: true,
      headers: { get: function () { return "application/json"; } },
      arrayBuffer: async function () {
        return new TextEncoder().encode('{"success":false}').buffer;
      }
    };
  });
  const response = await offscreen.createArchive([
    { filename: "one.pdf", fields: [["fichierId", "1"], ["token", "t1"]] }
  ]);

  assert.deepEqual(JSON.parse(JSON.stringify(response)), {
    ok: false,
    error: "An attachment could not be fetched or added to the archive."
  });
});
