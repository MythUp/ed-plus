(function () {
  "use strict";

  const calculator = globalThis.EdPlusCalculator;
  const noteData = new WeakMap();
  const lastComputedAverages = new WeakMap();
  const originalAverages = new Map();
  let currentSection = getCurrentSection();
  let normalizeNotes = false;
  let hiddenWorkspaces = [];
  let ctrlEnterSendEnabled = false;
  let extensionEnabled = null;
  const storageChangesReceived = new Set();
  let recalculateTimer = null;
  let processing = false;

  function message(key, substitutions) {
    return chrome.i18n.getMessage(key, substitutions) || key;
  }

  function getCurrentSection() {
    return calculator.getPageSection(location.pathname);
  }

  function parseDisplayedNumber(element) {
    return calculator.parseNumber(element ? element.textContent : "");
  }

  function parseAnnotatedNumber(element) {
    if (!element) {
      return null;
    }
    const match = element.textContent.match(/\d+(?:[.,]\d+)?/);
    return match ? calculator.parseNumber(match[0]) : null;
  }

  function getNoteData(button) {
    const valueElement = button.querySelector(".valeur");
    if (!valueElement) {
      return null;
    }
    let data = noteData.get(button);
    if (data && data.scoreNode.parentNode === valueElement) {
      return data;
    }

    const scoreNode = Array.from(valueElement.childNodes).find(function (node) {
      return node.nodeType === Node.TEXT_NODE && calculator.parseGradeLabel(node.textContent);
    });
    if (!scoreNode) {
      return null;
    }

    const parsed = calculator.parseGradeLabel(scoreNode.textContent);
    if (!parsed) {
      return null;
    }
    const quotient = valueElement.querySelector(".quotien");
    const coefficientElement = valueElement.querySelector(".coef");
    data = {
      value: parsed.value,
      scoreNode: scoreNode,
      originalLabel: scoreNode.data,
      originalDenominator: quotient ? parseAnnotatedNumber(quotient) : 20,
      hadDenominator: Boolean(quotient),
      originalQuotient: quotient,
      originalQuotientText: quotient && directTextNode(quotient)
        ? directTextNode(quotient).data
        : "",
      nonSignificant: parsed.nonSignificant,
      coefficient: coefficientElement ? parseAnnotatedNumber(coefficientElement) : 1
    };
    noteData.set(button, data);
    return data;
  }

  function directTextNode(element) {
    return Array.from(element.childNodes).find(function (node) {
      return node.nodeType === Node.TEXT_NODE;
    });
  }

  function applyDisplayScale(button, data) {
    const denominator = data.originalDenominator || 20;
    const scaled = Math.round((data.value / denominator) * 20 * 100) / 100;
    data.scoreNode.data = " " + calculator.formatAverage(scaled) + " ";

    const valueElement = button.querySelector(".valeur");
    if (data.originalQuotient) {
      const quotientText = directTextNode(data.originalQuotient);
      if (quotientText) {
        quotientText.data = " /20 ";
      }
    }
  }

  function restoreNoteDisplay(button, data) {
    if (data.scoreNode.data !== data.originalLabel) {
      data.scoreNode.data = data.originalLabel;
    }
    if (data.originalQuotient) {
      const quotientText = directTextNode(data.originalQuotient);
      if (quotientText && quotientText.data !== data.originalQuotientText) {
        quotientText.data = data.originalQuotientText;
      }
    } else {
      const generatedQuotient = button.querySelector(".edplus-generated-quotient");
      if (generatedQuotient) {
        generatedQuotient.remove();
      }
    }
  }

  function getGrades(row) {
    const grades = [];
    row.querySelectorAll("td.notes button.note, td.notes [data-edplus-temp-note]").forEach(function (button) {
      const data = getNoteData(button);
      if (!data) {
        return;
      }
      if (normalizeNotes) {
        applyDisplayScale(button, data);
      } else {
        restoreNoteDisplay(button, data);
      }
      grades.push({
        value: data.value,
        denominator: data.originalDenominator,
        coefficient: data.coefficient,
        nonSignificant: data.nonSignificant
      });
    });
    return grades;
  }

  function setCellValue(cell, value) {
    if (!cell) {
      return;
    }
    const target = cell.querySelector("span") || cell;
    const lastComputed = lastComputedAverages.get(target);
    if (!originalAverages.has(target) ||
        (lastComputed !== undefined && target.textContent.trim() !== lastComputed)) {
      originalAverages.set(target, target.textContent);
    }
    const text = calculator.formatAverage(value);
    if (target.textContent.trim() !== text) {
      target.textContent = text;
    }
    lastComputedAverages.set(target, text);
  }

  function restoreOriginalAverages() {
    originalAverages.forEach(function (value, cell) {
      cell.textContent = value;
      lastComputedAverages.delete(cell);
    });
    originalAverages.clear();
  }

  function calculate() {
    if (processing) {
      return;
    }
    const table = document.querySelector(".tableReleve");
    if (!table) {
      return;
    }
    processing = true;
    try {
      const subjectResults = [];
      table.querySelectorAll("tbody tr").forEach(function (row) {
        const name = row.querySelector("td.discipline");
        const averageCell = row.querySelector("td.relevemoyenne");
        const notesCell = row.querySelector("td.notes");
        if (!name || !averageCell || !notesCell) {
          return;
        }

        const subjectAverage = calculator.calculateSubjectAverage(getGrades(row), 20);
        const subjectCoefficient = parseDisplayedNumber(row.querySelector("td.coef"));
        setCellValue(averageCell, subjectAverage);
        if (subjectAverage !== null && subjectCoefficient !== null) {
          subjectResults.push({ average: subjectAverage, coefficient: subjectCoefficient });
        }
      });

      const generalCell = document.querySelector(".moyennegenerale-valeur");
      if (generalCell) {
        setCellValue(generalCell, calculator.calculateGeneralAverage(subjectResults));
      }
    } finally {
      processing = false;
    }
  }

  function scheduleRecalculation() {
    clearTimeout(recalculateTimer);
    recalculateTimer = setTimeout(calculate, 40);
  }

  function createTemporaryNoteButton(row, value, denominator, coefficient) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "edplus-temp-note";
    button.setAttribute("data-edplus-temp-note", "");
    button.setAttribute("aria-label", message("temporaryGradeAriaLabel"));

    const valueElement = document.createElement("span");
    valueElement.className = "valeur";
    const scoreNode = document.createTextNode(" " + value + " ");
    valueElement.appendChild(scoreNode);
    const quotient = document.createElement("sub");
    quotient.className = "quotien";
    quotient.appendChild(document.createTextNode(" /" + denominator + " "));
    valueElement.appendChild(quotient);
    if (coefficient !== 1) {
      const coefficientNode = document.createElement("sup");
      coefficientNode.className = "coef";
      coefficientNode.appendChild(document.createTextNode(" (" + coefficient + ") "));
      valueElement.appendChild(coefficientNode);
    }
    button.appendChild(valueElement);

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "edplus-remove-note";
    remove.textContent = "×";
    remove.title = message("removeTemporaryGrade");
    remove.setAttribute("aria-label", message("removeTemporaryGrade"));
    remove.addEventListener("click", function () {
      button.remove();
      remove.remove();
      scheduleRecalculation();
    });
    const notesCell = row.querySelector("td.notes");
    const addButton = notesCell.querySelector(".edplus-add-note");
    notesCell.insertBefore(button, addButton || null);
    notesCell.insertBefore(remove, addButton || null);
    const data = {
      value: value,
      scoreNode: scoreNode,
      originalLabel: scoreNode.data,
      originalDenominator: denominator,
      hadDenominator: true,
      originalQuotient: quotient,
      originalQuotientText: directTextNode(quotient).data,
      nonSignificant: false,
      coefficient: coefficient
    };
    noteData.set(button, data);
    scheduleRecalculation();
  }

  function addControls() {
    const table = document.querySelector(".tableReleve");
    if (!table) {
      return;
    }
    table.querySelectorAll("tbody tr").forEach(function (row) {
      const notesCell = row.querySelector("td.notes");
      const subject = row.querySelector("td.discipline .nommatiere");
      if (!notesCell || !subject || notesCell.querySelector(".edplus-add-note")) {
        return;
      }

      const addButton = document.createElement("button");
      addButton.type = "button";
      addButton.className = "edplus-add-note";
      addButton.textContent = "+";
      addButton.title = message("addTemporaryGrade");
      addButton.setAttribute("aria-label", message("addTemporaryGrade"));
      addButton.addEventListener("click", function () {
        if (notesCell.querySelector(".edplus-note-form")) {
          return;
        }

        const form = document.createElement("form");
        form.className = "edplus-note-form";
        const fields = [
          createNoteField("gradeLabel", "value", "0"),
          createNoteField("maximumLabel", "denominator", "0.01", "20"),
          createNoteField("coefficientLabel", "coefficient", "0.01", "1")
        ];
        fields.forEach(function (field) {
          form.appendChild(field);
        });
        const submit = document.createElement("button");
        submit.type = "submit";
        submit.textContent = message("addButton");
        form.appendChild(submit);
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.className = "edplus-cancel";
        cancel.textContent = message("cancelButton");
        form.appendChild(cancel);
        form.addEventListener("submit", function (event) {
          event.preventDefault();
          const valueInput = form.elements.namedItem("value");
          valueInput.setCustomValidity("");
          const value = calculator.parseNumber(valueInput.value);
          const denominator = calculator.parseNumber(form.elements.namedItem("denominator").value);
          const coefficient = calculator.parseNumber(form.elements.namedItem("coefficient").value);
          if (value === null || denominator === null || coefficient === null ||
              value < 0 || denominator <= 0 || coefficient <= 0 || value > denominator) {
            valueInput.setCustomValidity(message("gradeRangeError"));
            valueInput.reportValidity();
            return;
          }
          form.remove();
          createTemporaryNoteButton(row, value, denominator, coefficient);
        });
        cancel.addEventListener("click", function () {
          form.remove();
        });
        notesCell.appendChild(form);
        form.elements.namedItem("value").focus();
      });
      notesCell.appendChild(addButton);
    });
  }

  function createNoteField(labelKey, name, minimum, initialValue) {
    const label = document.createElement("label");
    label.appendChild(document.createTextNode(message(labelKey) + " "));
    const input = document.createElement("input");
    input.name = name;
    input.type = "number";
    input.min = minimum;
    input.step = "any";
    input.required = true;
    if (initialValue !== undefined) {
      input.value = initialValue;
    }
    label.appendChild(input);
    return label;
  }

  function addScaleToggle() {
    const tabs = document.querySelector("ul.nav.nav-pills");
    if (!document.querySelector(".tableReleve") || !tabs || tabs.querySelector(".edplus-scale-toggle")) {
      return;
    }
    const item = document.createElement("li");
    item.className = "nav-item edplus-scale-toggle";
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "nav-link";
    toggle.textContent = "x/20";
    toggle.setAttribute("aria-label", message("x20AriaLabel"));
    toggle.setAttribute("aria-pressed", String(normalizeNotes));
    toggle.title = message("x20Title");
    toggle.classList.toggle("active", normalizeNotes);
    toggle.addEventListener("click", function () {
      const previous = normalizeNotes;
      normalizeNotes = !normalizeNotes;
      updateScaleToggle();
      calculate();
      chrome.storage.local.set({ normalizeNotes: normalizeNotes }, function () {
        if (chrome.runtime.lastError) {
          normalizeNotes = previous;
          updateScaleToggle();
          calculate();
          console.error(message("x20SaveError"), chrome.runtime.lastError);
        }
      });
    });
    item.appendChild(toggle);
    tabs.appendChild(item);
  }

  function updateScaleToggle() {
    const toggle = document.querySelector(".edplus-scale-toggle button");
    if (!toggle) {
      return;
    }
    toggle.classList.toggle("active", normalizeNotes);
    toggle.setAttribute("aria-pressed", String(normalizeNotes));
  }

  function getWorkspaceCards() {
    return Array.from(document.querySelectorAll("div.col-lg-6.col-md-6")).flatMap(function (column) {
      const heading = column.querySelector(".card-header h3");
      if (!heading || !["Mes espaces de travail", "Autres espaces"].includes(heading.textContent.trim())) {
        return [];
      }
      const body = column.querySelector(".card-body");
      if (!body) {
        return [];
      }
      return Array.from(body.children).filter(function (card) {
        return card.querySelector("a.espaceTravail-resume[href]");
      }).map(function (card) {
        const link = card.querySelector("a.espaceTravail-resume[href]");
        const title = link.querySelector(".text-bold") || link;
        const description = Array.from(card.querySelectorAll("span")).find(function (span) {
          return !span.closest("a.espaceTravail-resume");
        });
        return {
          card: card,
          id: link.pathname,
          title: title.textContent.trim(),
          description: description ? description.textContent.trim() : ""
        };
      });
    });
  }

  function persistHiddenWorkspaces(updated, callback) {
    chrome.storage.local.set({ hiddenWorkspaces: updated }, function () {
      if (chrome.runtime.lastError) {
        console.error(message("workspaceSaveError"), chrome.runtime.lastError);
        return;
      }
      hiddenWorkspaces = updated;
      if (callback) {
        callback();
      }
      renderWorkspaceControls();
    });
  }

  function createHideButton(workspace) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "edplus-hide-workspace";
    button.textContent = "×";
    button.title = message("hideWorkspace");
    button.setAttribute("aria-label", message("hideWorkspaceAria", workspace.title));
    button.addEventListener("click", function () {
      if (hiddenWorkspaces.some(function (item) { return item.id === workspace.id; })) {
        return;
      }
      persistHiddenWorkspaces(hiddenWorkspaces.concat({
        id: workspace.id,
        title: workspace.title,
        description: workspace.description
      }));
    });
    workspace.card.classList.add("edplus-workspace-card");
    workspace.card.appendChild(button);
  }

  function findOtherWorkspacesBody() {
    const column = Array.from(document.querySelectorAll("div.col-lg-6.col-md-6")).find(function (item) {
      return item.querySelector(".card-header h3")?.textContent.trim() === "Autres espaces";
    });
    return column ? column.querySelector(".card-body") : null;
  }

  function renderHiddenWorkspaceMenu(body) {
    let menu = body.querySelector(":scope > .edplus-hidden-workspaces");
    if (!menu) {
      menu = document.createElement("details");
      menu.className = "edplus-hidden-workspaces";
      const summary = document.createElement("summary");
      summary.className = "edplus-hidden-summary";
      const list = document.createElement("ul");
      list.className = "edplus-hidden-list";
      menu.append(summary, list);
      body.appendChild(menu);
    }

    const summary = menu.querySelector("summary");
    const summaryText = message("hiddenWorkspacesCount", String(hiddenWorkspaces.length));
    if (summary.textContent !== summaryText) {
      summary.textContent = summaryText;
    }
    const list = menu.querySelector(".edplus-hidden-list");
    const signature = JSON.stringify(hiddenWorkspaces);
    if (list.dataset.signature === signature) {
      return;
    }
    list.dataset.signature = signature;
    list.replaceChildren();
    if (hiddenWorkspaces.length === 0) {
      const empty = document.createElement("li");
      empty.className = "edplus-hidden-empty";
      empty.textContent = message("noHiddenWorkspaces");
      list.appendChild(empty);
      return;
    }

    hiddenWorkspaces.forEach(function (workspace) {
      const item = document.createElement("li");
      const title = document.createElement("a");
      title.className = "edplus-hidden-workspace-link";
      title.href = workspace.id;
      title.textContent = workspace.title;
      const restore = document.createElement("button");
      restore.type = "button";
      restore.className = "edplus-restore-workspace";
      restore.textContent = "✓";
      restore.title = message("restoreWorkspace");
      restore.setAttribute("aria-label", message("restoreWorkspaceAria", workspace.title));
      restore.addEventListener("click", function () {
        persistHiddenWorkspaces(hiddenWorkspaces.filter(function (candidate) {
          return candidate.id !== workspace.id;
        }));
      });
      item.append(title, restore);
      list.appendChild(item);
    });
  }

  function renderWorkspaceControls() {
    if (!extensionEnabled || currentSection !== "workspaces") {
      return;
    }
    const hiddenIds = new Set(hiddenWorkspaces.map(function (workspace) { return workspace.id; }));
    getWorkspaceCards().forEach(function (workspace) {
      const hidden = hiddenIds.has(workspace.id);
      if (workspace.card.hidden !== hidden) {
        workspace.card.hidden = hidden;
      }
      if (hidden) {
        workspace.card.querySelector(".edplus-hide-workspace")?.remove();
        workspace.card.classList.add("edplus-workspace-card");
      } else if (!workspace.card.querySelector(".edplus-hide-workspace")) {
        createHideButton(workspace);
      }
    });
    const body = findOtherWorkspacesBody();
    if (body) {
      renderHiddenWorkspaceMenu(body);
    }
  }

  function restoreWorkspaceDisplay() {
    getWorkspaceCards().forEach(function (workspace) {
      workspace.card.hidden = false;
      workspace.card.classList.remove("edplus-workspace-card");
      workspace.card.querySelector(".edplus-hide-workspace")?.remove();
    });
    document.querySelectorAll(".edplus-hidden-workspaces").forEach(function (menu) {
      menu.remove();
    });
  }

  function handleComposeShortcut(event) {
    if (!extensionEnabled || !ctrlEnterSendEnabled ||
        !event.ctrlKey || event.key !== "Enter" ||
        getCurrentSection() !== "compose") {
      return;
    }

    const compose = document.querySelector("ed-messagerie-compose");
    if (!compose || !compose.contains(event.target)) {
      return;
    }
    const sendButton = compose.querySelector(
      ".card-body form button[type='submit'].btn.btn-primary"
    );
    if (!sendButton || sendButton.disabled) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();
    sendButton.click();
  }

  function cleanupPage() {
    pageObserver.disconnect();
    clearTimeout(recalculateTimer);

    document.querySelectorAll(
      ".tableReleve td.notes button.note, .tableReleve td.notes [data-edplus-temp-note]"
    ).forEach(function (button) {
      const data = noteData.get(button);
      if (data) {
        restoreNoteDisplay(button, data);
      }
    });
    document.querySelectorAll(
      ".edplus-temp-note, .edplus-remove-note, .edplus-add-note, .edplus-note-form, .edplus-scale-toggle"
    ).forEach(function (element) {
      element.remove();
    });
    restoreWorkspaceDisplay();
    restoreOriginalAverages();
  }

  function refreshPageControls() {
    if (currentSection === "notes") {
      addControls();
      addScaleToggle();
      calculate();
      pageObserver.observe(document.body, { childList: true, characterData: true, subtree: true });
      return;
    }
    if (currentSection === "workspaces") {
      renderWorkspaceControls();
      pageObserver.observe(document.body, { childList: true, subtree: true });
    }
  }

  function syncPageSection() {
    const nextSection = getCurrentSection();
    if (nextSection === currentSection) {
      return;
    }
    cleanupPage();
    currentSection = nextSection;
    if (extensionEnabled) {
      refreshPageControls();
    }
  }

  function enableExtension() {
    extensionEnabled = true;
    refreshPageControls();
  }

  function disableExtension() {
    extensionEnabled = false;
    cleanupPage();
  }

  function setExtensionEnabled(enabled) {
    if (enabled) {
      enableExtension();
    } else {
      disableExtension();
    }
  }

  const pageObserver = new MutationObserver(function (mutations) {
    if (!extensionEnabled) {
      return;
    }
    syncPageSection();
    if (!extensionEnabled || !["notes", "workspaces"].includes(currentSection)) {
      return;
    }
    const relevant = mutations.some(function (mutation) {
      const target = mutation.target.nodeType === Node.ELEMENT_NODE
        ? mutation.target
        : mutation.target.parentElement;
      return !target || !target.closest(".edplus-note-form, .edplus-add-note, .edplus-remove-note");
    });
    if (relevant) {
      if (currentSection === "notes") {
        addControls();
        addScaleToggle();
        renderWorkspaceControls();
      } else {
        renderWorkspaceControls();
      }
      scheduleRecalculation();
    }
  });

  const routeObserver = new MutationObserver(syncPageSection);
  routeObserver.observe(document.documentElement, { childList: true, subtree: true });
  window.setInterval(syncPageSection, 500);
  window.addEventListener("pageshow", syncPageSection);
  window.addEventListener("popstate", syncPageSection);
  window.addEventListener("hashchange", syncPageSection);
  document.addEventListener("click", function () {
    setTimeout(syncPageSection, 0);
  }, true);
  document.addEventListener("keydown", handleComposeShortcut, true);

  chrome.storage.onChanged.addListener(function (changes, areaName) {
    if (areaName !== "local") {
      return;
    }
    if (Object.prototype.hasOwnProperty.call(changes, "normalizeNotes")) {
      storageChangesReceived.add("normalizeNotes");
      normalizeNotes = changes.normalizeNotes.newValue === true;
      updateScaleToggle();
      if (extensionEnabled) {
        calculate();
      }
    }
    if (Object.prototype.hasOwnProperty.call(changes, "hiddenWorkspaces")) {
      storageChangesReceived.add("hiddenWorkspaces");
      hiddenWorkspaces = Array.isArray(changes.hiddenWorkspaces.newValue)
        ? changes.hiddenWorkspaces.newValue.filter(function (workspace) {
          return workspace && typeof workspace.id === "string" && typeof workspace.title === "string";
        })
        : [];
      if (extensionEnabled) {
        renderWorkspaceControls();
      }
    }
    if (Object.prototype.hasOwnProperty.call(changes, "ctrlEnterSendEnabled")) {
      storageChangesReceived.add("ctrlEnterSendEnabled");
      ctrlEnterSendEnabled = changes.ctrlEnterSendEnabled.newValue === true;
    }
    if (Object.prototype.hasOwnProperty.call(changes, "enabled")) {
      storageChangesReceived.add("enabled");
      setExtensionEnabled(changes.enabled.newValue !== false);
    }
  });

  chrome.storage.local.get({
    enabled: true,
    normalizeNotes: false,
    hiddenWorkspaces: [],
    ctrlEnterSendEnabled: false
  }, function (settings) {
    if (chrome.runtime.lastError) {
      console.error(message("settingsReadError"), chrome.runtime.lastError);
      setExtensionEnabled(true);
      return;
    }
    if (!storageChangesReceived.has("normalizeNotes")) {
      normalizeNotes = settings.normalizeNotes === true;
    }
    if (!storageChangesReceived.has("hiddenWorkspaces")) {
      hiddenWorkspaces = Array.isArray(settings.hiddenWorkspaces)
        ? settings.hiddenWorkspaces.filter(function (workspace) {
          return workspace && typeof workspace.id === "string" && typeof workspace.title === "string";
        })
        : [];
    }
    if (!storageChangesReceived.has("ctrlEnterSendEnabled")) {
      ctrlEnterSendEnabled = settings.ctrlEnterSendEnabled === true;
    }
    if (!storageChangesReceived.has("enabled")) {
      setExtensionEnabled(settings.enabled !== false);
    } else if (extensionEnabled) {
      syncPageSection();
      if (currentSection === getCurrentSection()) {
        refreshPageControls();
      }
    }
  });
})();
