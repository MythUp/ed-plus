"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const bridgeSource = fs.readFileSync(path.join(root, "download-bridge.js"), "utf8");

function createBridgeContext(attributes) {
  const messages = [];
  let nativeSubmissions = 0;
  const document = {
    documentElement: {
      getAttribute: function (name) {
        return attributes[name] || null;
      }
    }
  };

  function HTMLFormElement(action, fields) {
    this.action = action;
    this.fields = fields;
  }
  HTMLFormElement.prototype.submit = function () {
    nativeSubmissions += 1;
  };

  class MockFormData {
    constructor(form) {
      this.form = form;
    }

    entries() {
      return this.form.fields;
    }
  }

  const window = {
    postMessage: function (message, origin) {
      messages.push({ message: message, origin: origin });
    }
  };
  vm.runInNewContext(bridgeSource, {
    HTMLFormElement: HTMLFormElement,
    FormData: MockFormData,
    URL: URL,
    document: document,
    location: {
      href: "https://www.ecoledirecte.com/Eleves/Accueil",
      origin: "https://www.ecoledirecte.com"
    },
    window: window
  });

  return {
    HTMLFormElement: HTMLFormElement,
    messages: messages,
    nativeSubmissions: function () {
      return nativeSubmissions;
    }
  };
}

test("captures EcoleDirecte attachment form fields during an active batch", function () {
  const context = createBridgeContext({
    "data-edplus-attachment-batch": "batch-123",
    "data-edplus-attachment-name": "Document.pdf"
  });
  const form = new context.HTMLFormElement(
    "https://api.ecoledirecte.com/v3/telechargement.awp?verbe=get",
    [["fichierId", "42"], ["token", "session-token"]]
  );

  form.submit();

  assert.equal(context.nativeSubmissions(), 0);
  assert.equal(context.messages.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(context.messages[0])), {
    message: {
      channel: "edplus-attachment-download",
      batchId: "batch-123",
      filename: "Document.pdf",
      action: "https://api.ecoledirecte.com/v3/telechargement.awp?verbe=get",
      fields: [["fichierId", "42"], ["token", "session-token"]]
    },
    origin: "https://www.ecoledirecte.com"
  });
});

test("preserves native submission outside attachment requests", function () {
  const context = createBridgeContext({});
  const form = new context.HTMLFormElement(
    "https://api.ecoledirecte.com/v3/telechargement.awp?verbe=get",
    []
  );

  form.submit();

  assert.equal(context.nativeSubmissions(), 1);
  assert.equal(context.messages.length, 0);
});

test("preserves native submission for forms outside EcoleDirecte downloads", function () {
  const context = createBridgeContext({
    "data-edplus-attachment-batch": "batch-123",
    "data-edplus-attachment-name": "Document.pdf"
  });
  const form = new context.HTMLFormElement(
    "https://example.com/download",
    [["id", "42"]]
  );

  form.submit();

  assert.equal(context.nativeSubmissions(), 1);
  assert.equal(context.messages.length, 0);
});
