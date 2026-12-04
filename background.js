"use strict";

const attachmentArchivePrefix = "edplus-attachments:";
let offscreenCreation = null;

async function ensureOffscreenDocument() {
  const existingContexts = await chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [chrome.runtime.getURL("offscreen.html")]
  });
  if (existingContexts.length > 0) {
    return;
  }
  if (!offscreenCreation) {
    offscreenCreation = chrome.offscreen.createDocument({
      url: "offscreen.html",
      reasons: ["BLOBS"],
      justification: "Build one ZIP archive from attachments selected by the user."
    }).finally(function () {
      offscreenCreation = null;
    });
  }
  await offscreenCreation;
}

function isEcoleDirectePage(sender) {
  const pageUrl = sender.tab && sender.tab.url || sender.url;
  if (!pageUrl) {
    return false;
  }
  try {
    const url = new URL(pageUrl);
    return url.protocol === "https:" && url.hostname === "www.ecoledirecte.com";
  } catch (error) {
    return false;
  }
}

function validateFiles(files) {
  if (!Array.isArray(files) || files.length === 0 || files.length > 200) {
    throw new Error("The attachment list is empty or too large.");
  }
  return files.map(function (file) {
    if (!file || typeof file.filename !== "string" || !Array.isArray(file.fields) ||
        !file.fields.every(function (field) {
          return Array.isArray(field) && field.length === 2 &&
            typeof field[0] === "string" && typeof field[1] === "string";
        })) {
      throw new Error("An attachment request is malformed.");
    }
    const fields = new Map(file.fields);
    if (!fields.get("fichierId") || !fields.get("leTypeDeFichier") || !fields.get("token")) {
      throw new Error("An attachment request is missing required fields.");
    }
    return {
      filename: file.filename,
      fields: file.fields
    };
  });
}

function getArchiveFilename(subject, date) {
  function sanitizePart(value) {
    if (typeof value !== "string" || !value.trim()) {
      throw new Error("The attachment archive name is missing its subject or date.");
    }
    const sanitized = value.trim()
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_")
      .replace(/\s+/g, "_")
      .replace(/_+/g, "_")
      .replace(/^[._ ]+|[._ ]+$/g, "")
      .slice(0, 100);
    if (!sanitized) {
      throw new Error("The attachment archive name contains no usable characters.");
    }
    return sanitized;
  }

  return "EcoleDirecte_" + sanitizePart(subject) + "_" + sanitizePart(date) + ".zip";
}

async function createAttachmentArchive(files, subject, date) {
  const filename = getArchiveFilename(subject, date);
  const validatedFiles = validateFiles(files);
  await ensureOffscreenDocument();

  const archive = await chrome.runtime.sendMessage({
    target: "edplus-offscreen",
    type: "create-attachment-archive",
    files: validatedFiles
  });
  if (!archive || archive.ok !== true || typeof archive.url !== "string") {
    throw new Error(archive && archive.error || "The attachment archive could not be created.");
  }

  const downloadId = await chrome.downloads.download({
    url: archive.url,
    filename: filename,
    conflictAction: "uniquify",
    saveAs: false
  });
  return downloadId;
}

chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (message && message.target === "edplus-offscreen") {
    return false;
  }
  if (!message || message.type !== attachmentArchivePrefix + "create") {
    return false;
  }
  if (!isEcoleDirectePage(sender)) {
    sendResponse({ ok: false, error: "This action is only available on EcoleDirecte." });
    return false;
  }

  createAttachmentArchive(message.files, message.subject, message.date).then(function (downloadId) {
    sendResponse({ ok: true, downloadId: downloadId });
  }).catch(function (error) {
    console.error("ED+ could not create the attachment archive.", error);
    sendResponse({
      ok: false,
      error: "The attachment archive could not be created. Please try again."
    });
  });
  return true;
});
