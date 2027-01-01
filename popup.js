"use strict";

const toggle = document.getElementById("enabled");
const darkThemeToggle = document.getElementById("dark-theme-enabled");
const ctrlEnterSendToggle = document.getElementById("ctrl-enter-send-enabled");
const featureToggles = [
  { element: document.getElementById("notes-enabled"), key: "notesEnabled" },
  { element: document.getElementById("workspace-hiding-enabled"), key: "workspaceHidingEnabled" },
  { element: document.getElementById("random-picker-enabled"), key: "randomPickerEnabled" },
  { element: document.getElementById("homework-attachments-enabled"), key: "homeworkAttachmentsEnabled" }
];
const moduleResetButtons = [
  {
    element: document.querySelector('[data-clear-module="notes"]'),
    id: "notes",
    labelKey: "clearNotesModuleLabel"
  },
  {
    element: document.querySelector('[data-clear-module="workspaces"]'),
    id: "workspaces",
    labelKey: "clearWorkspacesModuleLabel"
  },
  {
    element: document.querySelector('[data-clear-module="picker"]'),
    id: "picker",
    labelKey: "clearPickerModuleLabel"
  }
];
const activationStorageKeys = new Set([
  "enabled",
  "darkThemeEnabled",
  "ctrlEnterSendEnabled",
  "notesEnabled",
  "workspaceHidingEnabled",
  "randomPickerEnabled",
  "homeworkAttachmentsEnabled"
]);
const pickerStoragePrefix = "edplusRandomPicker:";
const status = document.getElementById("status");
const clearDataButton = document.getElementById("clear-data");
const resetDialog = document.getElementById("reset-dialog");
const dialogTitle = document.getElementById("dialog-title");
const dialogMessage = document.getElementById("dialog-message");
const dialogStatus = document.getElementById("dialog-status");
const confirmResetButton = document.getElementById("confirm-reset");
const cancelResetButton = document.getElementById("cancel-reset");
let resetInProgress = false;
let pendingReset = null;
let hasStoredThemePreference = false;
let themePreferenceChangeReceived = false;
const systemPrefersDarkTheme = window.matchMedia("(prefers-color-scheme: dark)");

function applyPopupTheme(enabled) {
  document.documentElement.dataset.theme = enabled ? "dark" : "light";
}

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
  moduleResetButtons.forEach(function (item) {
    const ariaLabel = message("clearModuleDataAria", message(item.labelKey));
    item.element.title = ariaLabel;
    item.element.setAttribute("aria-label", ariaLabel);
  });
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

function clearStatus() {
  status.textContent = "";
  status.hidden = true;
}

function moduleHasSavedData(module, storedData) {
  if (module.id === "notes") {
    return Object.prototype.hasOwnProperty.call(storedData, "normalizeNotes");
  }
  if (module.id === "workspaces") {
    return Array.isArray(storedData.hiddenWorkspaces)
      ? storedData.hiddenWorkspaces.length > 0
      : Object.prototype.hasOwnProperty.call(storedData, "hiddenWorkspaces");
  }
  return Object.keys(storedData).some(function (key) {
    return key.startsWith(pickerStoragePrefix);
  });
}

function updateModuleResetButtons(storedData) {
  moduleResetButtons.forEach(function (module) {
    module.element.disabled = !moduleHasSavedData(module, storedData);
  });
}

function refreshModuleResetButtons() {
  chrome.storage.local.get(null, function (storedData) {
    if (chrome.runtime.lastError) {
      moduleResetButtons.forEach(function (module) { module.element.disabled = true; });
      status.textContent = message("statusDeleteReadError");
      status.hidden = false;
      return;
    }
    updateModuleResetButtons(storedData);
  });
}

chrome.storage.local.get({
  enabled: true,
  darkThemeEnabled: null,
  ctrlEnterSendEnabled: false,
  notesEnabled: true,
  workspaceHidingEnabled: true,
  randomPickerEnabled: true,
  homeworkAttachmentsEnabled: true
}, function (settings) {
  if (chrome.runtime.lastError) {
    toggle.disabled = true;
    darkThemeToggle.disabled = true;
    ctrlEnterSendToggle.disabled = true;
    featureToggles.forEach(function (item) { item.element.disabled = true; });
    moduleResetButtons.forEach(function (item) { item.element.disabled = true; });
    status.textContent = message("statusReadError");
    status.hidden = false;
    return;
  }
  toggle.checked = settings.enabled !== false;
  if (!themePreferenceChangeReceived) {
    hasStoredThemePreference = typeof settings.darkThemeEnabled === "boolean";
    darkThemeToggle.checked = hasStoredThemePreference
      ? settings.darkThemeEnabled
      : systemPrefersDarkTheme.matches;
    applyPopupTheme(darkThemeToggle.checked);
  }
  ctrlEnterSendToggle.checked = settings.ctrlEnterSendEnabled === true;
  featureToggles.forEach(function (item) {
    item.element.checked = settings[item.key] !== false;
  });
  clearStatus();
  refreshModuleResetButtons();
});

darkThemeToggle.addEventListener("change", function () {
  const previous = !darkThemeToggle.checked;
  darkThemeToggle.disabled = true;
  chrome.storage.local.set({ darkThemeEnabled: darkThemeToggle.checked }, function () {
    if (chrome.runtime.lastError) {
      darkThemeToggle.checked = previous;
      applyPopupTheme(previous);
      status.textContent = message("statusSaveError");
      status.hidden = false;
    } else {
      themePreferenceChangeReceived = true;
      hasStoredThemePreference = true;
      applyPopupTheme(darkThemeToggle.checked);
      clearStatus();
    }
    darkThemeToggle.disabled = false;
  });
});

systemPrefersDarkTheme.addEventListener("change", function (event) {
  if (!hasStoredThemePreference) {
    darkThemeToggle.checked = event.matches;
    applyPopupTheme(event.matches);
  }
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
    clearStatus();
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

featureToggles.forEach(function (item) {
  item.element.addEventListener("change", function () {
    const previous = !item.element.checked;
    item.element.disabled = true;
    chrome.storage.local.set({ [item.key]: item.element.checked }, function () {
      if (chrome.runtime.lastError) {
        item.element.checked = previous;
        status.textContent = message("statusSaveError");
        status.hidden = false;
      } else {
        clearStatus();
      }
      item.element.disabled = false;
    });
  });
});

chrome.storage.onChanged.addListener(function (changes, areaName) {
  if (areaName !== "local") {
    return;
  }
  refreshModuleResetButtons();
  if (Object.prototype.hasOwnProperty.call(changes, "enabled")) {
    toggle.checked = changes.enabled.newValue !== false;
    clearStatus();
  }
  if (Object.prototype.hasOwnProperty.call(changes, "darkThemeEnabled")) {
    themePreferenceChangeReceived = true;
    hasStoredThemePreference = typeof changes.darkThemeEnabled.newValue === "boolean";
    darkThemeToggle.checked = hasStoredThemePreference
      ? changes.darkThemeEnabled.newValue
      : systemPrefersDarkTheme.matches;
    applyPopupTheme(darkThemeToggle.checked);
  }
  if (Object.prototype.hasOwnProperty.call(changes, "ctrlEnterSendEnabled")) {
    ctrlEnterSendToggle.checked = changes.ctrlEnterSendEnabled.newValue === true;
  }
  featureToggles.forEach(function (item) {
    if (Object.prototype.hasOwnProperty.call(changes, item.key)) {
      item.element.checked = changes[item.key].newValue !== false;
    }
  });
});

function openResetDialog(module) {
  pendingReset = module || null;
  dialogStatus.hidden = true;
  dialogStatus.textContent = "";
  if (pendingReset) {
    const label = message(pendingReset.labelKey);
    dialogTitle.textContent = message("moduleResetDialogTitle", label);
    dialogMessage.textContent = message("moduleResetDialogMessage", label);
  } else {
    dialogTitle.textContent = message("resetDialogTitle");
    dialogMessage.textContent = message("resetDialogMessage");
  }
  resetDialog.hidden = false;
  confirmResetButton.focus();
}

function closeResetDialog() {
  if (resetInProgress) {
    return;
  }
  resetDialog.hidden = true;
  pendingReset = null;
  clearDataButton.focus();
}

function clearStoredData() {
  const resetScope = pendingReset;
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
      if (!resetScope) {
        return !activationStorageKeys.has(key);
      }
      if (resetScope.id === "notes") {
        return key === "normalizeNotes";
      }
      if (resetScope.id === "workspaces") {
        return key === "hiddenWorkspaces";
      }
      return key.startsWith(pickerStoragePrefix);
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
      pendingReset = null;
      status.textContent = message("statusDeleteSuccess");
      status.hidden = false;
      refreshModuleResetButtons();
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

clearDataButton.addEventListener("click", function () { openResetDialog(null); });
moduleResetButtons.forEach(function (module) {
  module.element.addEventListener("click", function () {
    openResetDialog(module);
  });
});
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
