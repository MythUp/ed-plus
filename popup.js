"use strict";

const toggle = document.getElementById("enabled");
const ctrlEnterSendToggle = document.getElementById("ctrl-enter-send-enabled");
const status = document.getElementById("status");
const clearDataButton = document.getElementById("clear-data");
const resetDialog = document.getElementById("reset-dialog");
const dialogStatus = document.getElementById("dialog-status");
const confirmResetButton = document.getElementById("confirm-reset");
const cancelResetButton = document.getElementById("cancel-reset");
let resetInProgress = false;

function message(key, substitutions) {
  return chrome.i18n.getMessage(key, substitutions) || key;
}

function localizePopup() {
  const locale = chrome.i18n.getUILanguage().toLowerCase();
  document.documentElement.lang = locale.startsWith("fr") ? "fr" : "en";
  document.querySelectorAll("[data-i18n]").forEach(function (element) {
    element.textContent = message(element.dataset.i18n);
  });
  document.title = message("extensionName");
  document.getElementById("footer-credit").textContent = message("footerCredit");
  document.getElementById("repository-link").textContent = message("footerRepository");
}

function parseAuthors(authorsData) {
  if (Array.isArray(authorsData)) {
    return authorsData
      .filter(function (author) { return typeof author === "string" && author.trim(); })
      .map(function (author) { return author.trim(); });
  }
  if (typeof authorsData === "string") {
    return authorsData.split(/\s+(?:and|et)\s+/i).map(function (author) {
      return author.trim();
    }).filter(Boolean);
  }
  return [];
}

function renderAuthors(authors) {
  const container = document.getElementById("authors-container");
  authors.forEach(function (author, index) {
    if (index > 0) {
      const separator = index === authors.length - 1
        ? " " + message("authorJoin") + " "
        : message("authorSeparator") + " ";
      container.appendChild(document.createTextNode(separator));
    }
    const link = document.createElement("a");
    link.href = "https://github.com/" + encodeURIComponent(author);
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = author;
    container.appendChild(link);
  });
}

function initializeFooter() {
  try {
    const manifest = chrome.runtime.getManifest();
    renderAuthors(parseAuthors(manifest.author));
    document.getElementById("version").textContent = "v" + manifest.version;

    const repositoryLink = document.getElementById("repository-link");
    if (typeof manifest.homepage_url === "string" && manifest.homepage_url.trim()) {
      const url = new URL(manifest.homepage_url);
      if (url.protocol === "https:") {
        repositoryLink.href = url.href;
      } else {
        repositoryLink.hidden = true;
      }
    } else {
      repositoryLink.hidden = true;
    }
  } catch (error) {
    console.error(message("footerError"), error);
    document.getElementById("footer-content").textContent =
      message("footerError");
  }
}

function showEnabledState() {
  status.textContent = "";
  status.hidden = true;
}

chrome.storage.local.get({ enabled: true, ctrlEnterSendEnabled: false }, function (settings) {
  if (chrome.runtime.lastError) {
    toggle.disabled = true;
    ctrlEnterSendToggle.disabled = true;
    status.textContent = message("statusReadError");
    status.hidden = false;
    return;
  }
  toggle.checked = settings.enabled !== false;
  ctrlEnterSendToggle.checked = settings.ctrlEnterSendEnabled === true;
  showEnabledState();
});

toggle.addEventListener("change", function () {
  toggle.disabled = true;
  chrome.storage.local.set({ enabled: toggle.checked }, function () {
    if (chrome.runtime.lastError) {
      toggle.checked = !toggle.checked;
      status.textContent = message("statusSaveError");
      status.hidden = false;
      toggle.disabled = false;
      return;
    }
    showEnabledState();
    toggle.disabled = false;
  });
});

ctrlEnterSendToggle.addEventListener("change", function () {
  ctrlEnterSendToggle.disabled = true;
  chrome.storage.local.set({ ctrlEnterSendEnabled: ctrlEnterSendToggle.checked }, function () {
    if (chrome.runtime.lastError) {
      ctrlEnterSendToggle.checked = !ctrlEnterSendToggle.checked;
      status.textContent = message("statusSaveError");
      status.hidden = false;
      ctrlEnterSendToggle.disabled = false;
      return;
    }
    ctrlEnterSendToggle.disabled = false;
  });
});

chrome.storage.onChanged.addListener(function (changes, areaName) {
  if (areaName !== "local") {
    return;
  }
  if (Object.prototype.hasOwnProperty.call(changes, "enabled")) {
    toggle.checked = changes.enabled.newValue !== false;
    showEnabledState();
  }
  if (Object.prototype.hasOwnProperty.call(changes, "ctrlEnterSendEnabled")) {
    ctrlEnterSendToggle.checked = changes.ctrlEnterSendEnabled.newValue === true;
  }
});

function openResetDialog() {
  dialogStatus.hidden = true;
  dialogStatus.textContent = "";
  resetDialog.hidden = false;
  confirmResetButton.focus();
}

function closeResetDialog() {
  if (resetInProgress) {
    return;
  }
  resetDialog.hidden = true;
  clearDataButton.focus();
}

function clearStoredData() {
  resetInProgress = true;
  confirmResetButton.disabled = true;
  cancelResetButton.disabled = true;
  chrome.storage.local.get(null, function (storedData) {
    if (chrome.runtime.lastError) {
      dialogStatus.textContent = message("statusDeleteReadError");
      dialogStatus.hidden = false;
      resetInProgress = false;
      confirmResetButton.disabled = false;
      cancelResetButton.disabled = false;
      return;
    }

    const keysToRemove = Object.keys(storedData).filter(function (key) {
      return key !== "enabled";
    });
    const finish = function () {
      if (chrome.runtime.lastError) {
        dialogStatus.textContent = message("statusDeleteError");
        dialogStatus.hidden = false;
        resetInProgress = false;
        confirmResetButton.disabled = false;
        cancelResetButton.disabled = false;
        return;
      }
      resetInProgress = false;
      confirmResetButton.disabled = false;
      cancelResetButton.disabled = false;
      resetDialog.hidden = true;
      status.textContent = message("statusDeleteSuccess");
      status.hidden = false;
      clearDataButton.focus();
    };

    if (keysToRemove.length === 0) {
      finish();
      return;
    }
    chrome.storage.local.remove(keysToRemove, finish);
  });
}

localizePopup();
initializeFooter();

clearDataButton.addEventListener("click", openResetDialog);
cancelResetButton.addEventListener("click", closeResetDialog);
confirmResetButton.addEventListener("click", clearStoredData);
resetDialog.addEventListener("click", function (event) {
  if (event.target === resetDialog) {
    closeResetDialog();
  }
});
document.addEventListener("keydown", function (event) {
  if (event.key === "Escape" && !resetDialog.hidden) {
    closeResetDialog();
  }
});
