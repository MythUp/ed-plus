"use strict";

const attachmentDownloadUrl = "https://api.ecoledirecte.com/v3/telechargement.awp?verbe=get";
const archiveUrlLifetimeMs = 10 * 60 * 1000;

async function fetchAttachment(file) {
  const response = await fetch(attachmentDownloadUrl, {
    method: "POST",
    credentials: "include",
    body: new URLSearchParams(file.fields)
  });
  if (!response.ok) {
    throw new Error("EcoleDirecte returned an error while fetching an attachment.");
  }

  const contentType = response.headers.get("content-type") || "";
  if (/text\/html|application\/json/i.test(contentType)) {
    throw new Error("EcoleDirecte returned an invalid attachment response.");
  }

  const data = new Uint8Array(await response.arrayBuffer());
  if (data.length === 0) {
    throw new Error("EcoleDirecte returned an empty attachment.");
  }
  return { name: file.filename, data: data };
}

async function createAttachmentArchive(files) {
  const entries = [];
  for (const file of files) {
    entries.push(await fetchAttachment(file));
  }

  const archiveBytes = EdPlusZip.createZip(entries);
  const archiveBlob = new Blob([archiveBytes], { type: "application/zip" });
  const url = URL.createObjectURL(archiveBlob);
  window.setTimeout(function () {
    URL.revokeObjectURL(url);
  }, archiveUrlLifetimeMs);
  return url;
}

chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
  if (!message || message.target !== "edplus-offscreen" ||
      message.type !== "create-attachment-archive") {
    return false;
  }

  createAttachmentArchive(message.files).then(function (url) {
    sendResponse({ ok: true, url: url });
  }).catch(function (error) {
    console.error("ED+ could not assemble the attachment ZIP.", error);
    sendResponse({
      ok: false,
      error: "An attachment could not be fetched or added to the archive."
    });
  });
  return true;
});
