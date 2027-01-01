(function () {
  "use strict";

  const calculator = globalThis.EdPlusCalculator;
  const noteData = new WeakMap();
  const lastComputedAverages = new WeakMap();
  const originalAverages = new Map();
  const pickerTypes = [
    { id: "student", icon: "icon-ed_eleve", messageKey: "pickerStudents" },
    { id: "parent", icon: "icon-ed_famille", messageKey: "pickerParents" },
    { id: "teacher", icon: "icon-ed_enseignant", messageKey: "pickerTeachers" },
    { id: "staff", icon: "icon-ed_personnel", messageKey: "pickerStaff" }
  ];
  const pickerStoragePrefix = "edplusRandomPicker:";
  const requestedAllMembers = new Map();
  const darkThemeColors = globalThis.EdPlusDarkThemeColors;
  const systemPrefersDarkTheme = window.matchMedia("(prefers-color-scheme: dark)");
  const homeworkContentSelector = "p.contenu-non-maitrise.contenuAfaire.ck-content";
  let darkThemePreference = null;
  let currentPath = location.pathname;
  let currentSection = getCurrentSection();
  let normalizeNotes = false;
  let hiddenWorkspaces = [];
  let ctrlEnterSendEnabled = false;
  let notesEnabled = true;
  let workspaceHidingEnabled = true;
  let randomPickerEnabled = true;
  let homeworkAttachmentsEnabled = true;
  let extensionEnabled = null;
  let pickerWorkspaceId = null;
  let pickerLoadGeneration = 0;
  let pickerState = createDefaultPickerState();
  let pickerStateLoaded = false;
  let pickerStorageBusy = false;
  let pickerStorageError = false;
  let pickerAnimationError = false;
  let pickerAnimationTimer = null;
  let pickerAnimationToken = 0;
  let pickerAnimationRunning = false;
  let highlightedPickerCard = null;
  const storageChangesReceived = new Set();
  let recalculateTimer = null;
  let processing = false;

  function isDarkThemeActive() {
    return document.documentElement.classList.contains("edplus-dark-theme");
  }

  function getHomeworkBackground(element) {
    let current = element.parentElement;
    while (current) {
      const color = darkThemeColors.parseColor(window.getComputedStyle(current).backgroundColor);
      if (color && color.a > 0) {
        return color;
      }
      current = current.parentElement;
    }
    return darkThemeColors.parseColor("rgb(17, 23, 34)");
  }

  function clearDarkHomeworkColor(element) {
    element.style.removeProperty("--edplus-dark-adjusted-color");
    element.style.removeProperty("--edplus-dark-adjusted-background");
    element.classList.remove("edplus-dark-color-adjusted", "edplus-dark-background-adjusted");
    element.removeAttribute("data-edplus-dark-colorized");
    element.removeAttribute("data-edplus-dark-color-signature");
  }

  function clearDarkHomeworkColors() {
    document.querySelectorAll("[data-edplus-dark-colorized]").forEach(function (element) {
      clearDarkHomeworkColor(element);
    });
  }

  function adjustDarkHomeworkColors(root) {
    if (!isDarkThemeActive() || !root) {
      return;
    }

    const contentBlocks = [];
    if (root.nodeType === Node.ELEMENT_NODE && root.matches(homeworkContentSelector)) {
      contentBlocks.push(root);
    } else if (root.nodeType === Node.ELEMENT_NODE) {
      const containingContent = root.closest(homeworkContentSelector);
      if (containingContent) {
        contentBlocks.push(containingContent);
      }
    }
    if (typeof root.querySelectorAll === "function") {
      contentBlocks.push.apply(contentBlocks, root.querySelectorAll(homeworkContentSelector));
    }

    contentBlocks.forEach(function (content) {
      const styledElements = [];
      if (content.hasAttribute("style")) {
        styledElements.push(content);
      }
      styledElements.push.apply(styledElements, content.querySelectorAll("[style]"));
      styledElements.forEach(function (element) {
        if (element.hasAttribute("data-edplus-dark-colorized")) {
          const currentSignature = JSON.stringify([element.style.color, element.style.backgroundColor]);
          if (element.getAttribute("data-edplus-dark-color-signature") === currentSignature) {
            return;
          }
          clearDarkHomeworkColor(element);
        }

        const hasCustomColor = element.style.color !== "";
        const hasCustomBackground = element.style.backgroundColor !== "";
        if (!hasCustomColor && !hasCustomBackground) {
          return;
        }

        const computed = window.getComputedStyle(element);
        let adjustedBackground = null;
        if (hasCustomBackground) {
          adjustedBackground = darkThemeColors.adjustBackgroundForDarkTheme(computed.backgroundColor);
          if (adjustedBackground) {
            element.style.setProperty(
              "--edplus-dark-adjusted-background",
              darkThemeColors.toCss(adjustedBackground)
            );
            element.classList.add("edplus-dark-background-adjusted");
          }
        }

        if (hasCustomColor || adjustedBackground) {
          const foreground = hasCustomColor
            ? darkThemeColors.adjustTextForDarkTheme(
              computed.color,
              adjustedBackground || getHomeworkBackground(element)
            )
            : darkThemeColors.parseColor("#edf0f7");
          if (foreground) {
            element.style.setProperty("--edplus-dark-adjusted-color", darkThemeColors.toCss(foreground));
            element.classList.add("edplus-dark-color-adjusted");
          }
        }

        if (element.classList.contains("edplus-dark-color-adjusted") ||
            element.classList.contains("edplus-dark-background-adjusted")) {
          element.setAttribute("data-edplus-dark-colorized", "");
          element.setAttribute(
            "data-edplus-dark-color-signature",
            JSON.stringify([element.style.color, element.style.backgroundColor])
          );
        }
      });
    });
  }

  function applyDarkTheme() {
    const darkThemeEnabled = darkThemePreference === null
      ? systemPrefersDarkTheme.matches
      : darkThemePreference;
    document.documentElement.classList.toggle(
      "edplus-dark-theme",
      darkThemeEnabled
    );
    if (darkThemeEnabled) {
      adjustDarkHomeworkColors(document);
    } else {
      clearDarkHomeworkColors();
    }
  }

  applyDarkTheme();
  systemPrefersDarkTheme.addEventListener("change", function () {
    if (darkThemePreference === null) {
      applyDarkTheme();
    }
  });

  function message(key, substitutions) {
    return chrome.i18n.getMessage(key, substitutions) || key;
  }

  function getCurrentSection() {
    return calculator.getPageSection(location.pathname);
  }

  function getCurrentWorkspaceId() {
    const match = location.pathname.match(/\/EspacesTravail\/([^/]+)\/membres\/?$/i);
    return match ? match[1] : null;
  }

  function createDefaultPickerState() {
    return {
      selectedTypes: pickerTypes.map(function (type) { return type.id; }),
      putBackAfterDraw: false,
      animateDraw: true,
      drawHistory: []
    };
  }

  function normalizePickerState(value) {
    const defaults = createDefaultPickerState();
    if (!value || typeof value !== "object") {
      return defaults;
    }
    const selectedTypes = Array.isArray(value.selectedTypes)
      ? pickerTypes.filter(function (type) {
        return value.selectedTypes.includes(type.id);
      }).map(function (type) { return type.id; })
      : defaults.selectedTypes;
    const drawHistory = Array.isArray(value.drawHistory)
      ? value.drawHistory.filter(function (entry) {
        return entry && typeof entry.id === "string" &&
          typeof entry.name === "string" &&
          pickerTypes.some(function (type) { return type.id === entry.type; });
      }).map(function (entry) {
        return {
          id: entry.id,
          name: entry.name,
          type: entry.type,
          timestamp: Number.isFinite(entry.timestamp) ? entry.timestamp : 0
        };
      })
      : [];
    return {
      selectedTypes: selectedTypes,
      putBackAfterDraw: value.putBackAfterDraw === true,
      animateDraw: value.animateDraw !== false,
      drawHistory: drawHistory
    };
  }

  function getPickerStorageKey(workspaceId) {
    return pickerStoragePrefix + workspaceId;
  }

  function loadPickerState() {
    const workspaceId = getCurrentWorkspaceId();
    if (!workspaceId || workspaceId === pickerWorkspaceId && pickerStateLoaded) {
      return;
    }
    pickerWorkspaceId = workspaceId;
    const generation = ++pickerLoadGeneration;
    pickerState = createDefaultPickerState();
    pickerStateLoaded = false;
    pickerStorageBusy = false;
    pickerStorageError = false;
    chrome.storage.local.get([getPickerStorageKey(workspaceId)], function (values) {
      if (pickerWorkspaceId !== workspaceId || generation !== pickerLoadGeneration) {
        return;
      }
      if (chrome.runtime.lastError) {
        pickerStorageError = true;
        pickerStateLoaded = true;
        console.error(message("pickerStorageError"), chrome.runtime.lastError);
      } else {
        pickerState = normalizePickerState(values[getPickerStorageKey(workspaceId)]);
        pickerStateLoaded = true;
      }
      renderMemberPicker();
    });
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
    const screenReaderLabel = button.querySelector(".screen-reader");
    const screenReaderGrade = screenReaderLabel
      ? calculator.parseGradeLabel(screenReaderLabel.textContent)
      : null;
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
      nonSignificant: parsed.nonSignificant ||
        Boolean(screenReaderGrade && screenReaderGrade.nonSignificant),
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
    if (!extensionEnabled || !notesEnabled || currentSection !== "notes" || processing) {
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
    if (!document.querySelector(".tableReleve")) {
      return;
    }

    const tabs = document.querySelector("div.ed-tabs.ed-tabs-pills[role='tablist']");
    if (tabs) {
      if (tabs.querySelector(":scope > .edplus-scale-toggle")) {
        return;
      }
      const toggle = createScaleToggle("edplus-scale-toggle ed-tab btn");
      toggle.classList.add(normalizeNotes ? "btn-primary" : "btn-text-primary");
      tabs.appendChild(toggle);
      return;
    }

    const legacyTabs = document.querySelector("ul.nav.nav-pills");
    if (!legacyTabs || legacyTabs.querySelector(".edplus-scale-toggle")) {
      return;
    }
    const item = document.createElement("li");
    item.className = "nav-item edplus-scale-toggle";
    const toggle = document.createElement("button");
    toggle.className = "nav-link";
    configureScaleToggle(toggle);
    item.appendChild(toggle);
    legacyTabs.appendChild(item);
  }

  function createScaleToggle(className) {
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = className;
    configureScaleToggle(toggle);
    return toggle;
  }

  function configureScaleToggle(toggle) {
    toggle.type = "button";
    toggle.textContent = "x/20";
    toggle.setAttribute("aria-label", message("x20AriaLabel"));
    toggle.setAttribute("aria-pressed", String(normalizeNotes));
    toggle.title = message("x20Title");
    if (!toggle.classList.contains("ed-tab")) {
      toggle.classList.toggle("active", normalizeNotes);
    }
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
  }

  function updateScaleToggle() {
    const toggle = document.querySelector(".edplus-scale-toggle.ed-tab, .edplus-scale-toggle button");
    if (!toggle) {
      return;
    }
    if (toggle.classList.contains("ed-tab")) {
      toggle.classList.toggle("btn-primary", normalizeNotes);
      toggle.classList.toggle("btn-text-primary", !normalizeNotes);
    } else {
      toggle.classList.toggle("active", normalizeNotes);
    }
    toggle.setAttribute("aria-pressed", String(normalizeNotes));
  }

  function getWorkspaceCards() {
    const workspaceLists = document.querySelectorAll(
      "#content-espacesTravail section[aria-labelledby='titre-mes-espaces'] > ul, " +
      "#content-espacesTravail section[aria-labelledby='titre-autres-espaces'] > ul"
    );
    if (workspaceLists.length > 0) {
      return Array.from(workspaceLists).flatMap(function (list) {
        return Array.from(list.children).flatMap(function (item) {
          const link = item.querySelector("a[href*='/EspacesTravail/']");
          const visualCard = item.querySelector(".ed-vignette");
          if (!link || !visualCard) {
            return [];
          }
          const description = Array.from(visualCard.querySelectorAll("span")).find(function (span) {
            return !span.closest("a");
          });
          return {
            card: item,
            visualCard: visualCard,
            modern: true,
            id: link.pathname,
            title: link.textContent.trim(),
            description: description ? description.textContent.trim() : ""
          };
        });
      });
    }

    return Array.from(document.querySelectorAll("div.col-lg-6.col-md-6")).flatMap(function (column) {
      const heading = column.querySelector(".card-header h3");
      if (!heading || !["Mes espaces de travail", "Autres espaces"].includes(heading.textContent.trim())) {
        return [];
      }
      const body = column.querySelector(".card-body");
      return body ? Array.from(body.children).flatMap(function (card) {
        const link = card.querySelector("a.espaceTravail-resume[href]");
        if (!link) {
          return [];
        }
        const title = link.querySelector(".text-bold") || link;
        const description = Array.from(card.querySelectorAll("span")).find(function (span) {
          return !span.closest("a.espaceTravail-resume");
        });
        return [{
          card: card,
          visualCard: card,
          id: link.pathname,
          title: title.textContent.trim(),
          description: description ? description.textContent.trim() : ""
        }];
      }) : [];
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
    if (workspace.modern) {
      button.classList.add("edplus-hide-workspace-modern");
    }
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
    workspace.visualCard.classList.add("edplus-workspace-card");
    workspace.visualCard.appendChild(button);
  }

  function findOtherWorkspacesBody() {
    const workspaceSection = document.querySelector(
      "#content-espacesTravail section[aria-labelledby='titre-autres-espaces']"
    );
    if (workspaceSection) {
      return workspaceSection;
    }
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
      summary.className = "edplus-hidden-summary mb-0";
      const list = document.createElement("ul");
      list.className = "edplus-hidden-list list-unstyled row row-cols-1 row-cols-md-2 row-cols-xxl-3 g-3 mb-0";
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
      empty.className = "col";
      const card = document.createElement("div");
      card.className = "ed-vignette bg-white h-100 py-2 px-3 d-flex align-items-center";
      const text = document.createElement("span");
      text.className = "text-secondary";
      text.textContent = message("noHiddenWorkspaces");
      card.appendChild(text);
      empty.appendChild(card);
      list.appendChild(empty);
      return;
    }

    hiddenWorkspaces.forEach(function (workspace) {
      const item = document.createElement("li");
      item.className = "col";
      const card = document.createElement("div");
      card.className = "ed-vignette ed-vignette-cliquable h-100 py-2 px-3 d-flex justify-content-between align-items-center gap-3 position-relative";
      const content = document.createElement("div");
      content.className = "d-flex flex-column gap-1";
      const title = document.createElement("a");
      title.className = "fw-bold stretched-link ed-link link-offset-2 link-primary";
      title.href = workspace.id;
      title.textContent = workspace.title;
      const description = document.createElement("span");
      description.textContent = workspace.description;
      content.append(title, description);
      const restore = document.createElement("button");
      restore.type = "button";
      restore.className = "edplus-restore-workspace";
      restore.classList.add("btn", "btn-icon-only-primary", "btn-icon", "flex-shrink-0");
      restore.textContent = "✓";
      restore.title = message("restoreWorkspace");
      restore.setAttribute("aria-label", message("restoreWorkspaceAria", workspace.title));
      restore.addEventListener("click", function () {
        persistHiddenWorkspaces(hiddenWorkspaces.filter(function (candidate) {
          return candidate.id !== workspace.id;
        }));
      });
      card.append(content, restore);
      item.appendChild(card);
      list.appendChild(item);
    });
  }

  function renderWorkspaceControls() {
    if (!extensionEnabled || !workspaceHidingEnabled || currentSection !== "workspaces") {
      return;
    }
    const hiddenIds = new Set(hiddenWorkspaces.map(function (workspace) { return workspace.id; }));
    getWorkspaceCards().forEach(function (workspace) {
      const hidden = hiddenIds.has(workspace.id);
      if (workspace.card.hidden !== hidden) {
        workspace.card.hidden = hidden;
      }
      if (hidden) {
        workspace.visualCard.querySelector(".edplus-hide-workspace")?.remove();
        workspace.visualCard.classList.add("edplus-workspace-card");
      } else if (!workspace.visualCard.querySelector(".edplus-hide-workspace")) {
        createHideButton(workspace);
      }
    });
    const body = findOtherWorkspacesBody();
    if (body) {
      renderHiddenWorkspaceMenu(body);
    }
  }

  function getMemberListStatus(container) {
    const members = container.querySelectorAll(".membre");
    const navigation = container.querySelector("nav");
    const range = navigation && navigation.textContent.match(/\((\d+)\s*-\s*(\d+)\s*\/\s*(\d+)\)/);
    if (range) {
      const first = Number(range[1]);
      const last = Number(range[2]);
      const total = Number(range[3]);
      if (total === 0 || first === 1 && last >= total && members.length >= total) {
        return "ready";
      }
    } else if (!navigation && members.length > 0) {
      return "ready";
    }

    const allButton = Array.from(container.querySelectorAll("button")).find(function (button) {
      const label = button.textContent.trim().toLocaleLowerCase();
      const title = button.title.toLocaleLowerCase();
      return label === "tous" || label === "all" ||
        title.includes("tous les éléments") || title.includes("all possible");
    });
    const requestedAt = requestedAllMembers.get(pickerWorkspaceId);
    if (allButton && !requestedAt) {
      requestedAllMembers.set(pickerWorkspaceId, Date.now());
      allButton.click();
      window.setTimeout(renderMemberPicker, 0);
      return "loading";
    }
    if (requestedAt && Date.now() - requestedAt > 7000) {
      return "error";
    }
    return "loading";
  }

  function getWorkspaceMembers(container) {
    const occurrences = new Map();
    return Array.from(container.querySelectorAll(".membre")).flatMap(function (card) {
      const type = pickerTypes.find(function (candidate) {
        return card.querySelector("i." + candidate.icon);
      });
      const nameElement = card.querySelector(".ed-card p.text-bold") || card.querySelector(".ed-card p");
      const name = nameElement ? nameElement.textContent.trim() : "";
      if (!type || !name) {
        return [];
      }
      const normalizedName = name.toLocaleLowerCase().replace(/\s+/g, " ");
      const baseId = type.id + ":" + normalizedName;
      const occurrence = (occurrences.get(baseId) || 0) + 1;
      occurrences.set(baseId, occurrence);
      return [{
        id: baseId + ":" + occurrence,
        name: name,
        type: type.id,
        card: card
      }];
    });
  }

  function createMemberPickerPanel() {
    const panel = document.createElement("section");
    panel.className = "edplus-random-picker";
    panel.setAttribute("aria-label", message("pickerTitle"));

    const heading = document.createElement("h3");
    heading.textContent = message("pickerTitle");
    panel.appendChild(heading);

    const categories = document.createElement("fieldset");
    categories.className = "edplus-picker-categories";
    const legend = document.createElement("legend");
    legend.textContent = message("pickerCategories");
    categories.appendChild(legend);
    pickerTypes.forEach(function (type) {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.dataset.pickerType = type.id;
      input.addEventListener("change", function () {
        clearPickerCardHighlight();
        const selectedTypes = Array.from(panel.querySelectorAll("[data-picker-type]:checked"))
          .map(function (checkbox) { return checkbox.dataset.pickerType; });
        persistPickerState(Object.assign({}, pickerState, { selectedTypes: selectedTypes }));
      });
      label.append(input, document.createTextNode(message(type.messageKey)));
      categories.appendChild(label);
    });
    panel.appendChild(categories);

    const replacementLabel = document.createElement("label");
    replacementLabel.className = "edplus-picker-replacement";
    const replacement = document.createElement("input");
    replacement.type = "checkbox";
    replacement.dataset.pickerReplacement = "";
    replacement.addEventListener("change", function () {
      persistPickerState(Object.assign({}, pickerState, {
        putBackAfterDraw: replacement.checked
      }));
    });
    replacementLabel.append(replacement, document.createTextNode(message("pickerPutBack")));
    panel.appendChild(replacementLabel);

    const animationLabel = document.createElement("label");
    animationLabel.className = "edplus-picker-animation";
    const animation = document.createElement("input");
    animation.type = "checkbox";
    animation.dataset.pickerAnimation = "";
    animation.addEventListener("change", function () {
      if (!animation.checked) {
        clearPickerCardHighlight();
      }
      persistPickerState(Object.assign({}, pickerState, {
        animateDraw: animation.checked
      }));
    });
    animationLabel.append(animation, document.createTextNode(message("pickerAnimate")));
    panel.appendChild(animationLabel);

    const drawButton = document.createElement("button");
    drawButton.type = "button";
    drawButton.className = "edplus-picker-draw";
    drawButton.textContent = message("pickerDraw");
    drawButton.addEventListener("click", drawRandomMember);
    panel.appendChild(drawButton);

    const result = document.createElement("p");
    result.className = "edplus-picker-result";
    result.setAttribute("role", "status");
    panel.appendChild(result);

    const history = document.createElement("details");
    history.className = "edplus-picker-history";
    const summary = document.createElement("summary");
    const historyList = document.createElement("ol");
    historyList.className = "edplus-picker-history-list";
    history.append(summary, historyList);
    panel.appendChild(history);

    const resetButton = document.createElement("button");
    resetButton.type = "button";
    resetButton.className = "edplus-picker-reset";
    resetButton.textContent = message("pickerResetHistory");
    resetButton.addEventListener("click", function () {
      clearPickerCardHighlight();
      persistPickerState(Object.assign({}, pickerState, { drawHistory: [] }));
    });
    panel.appendChild(resetButton);
    return panel;
  }

  function persistPickerState(updated) {
    if (!pickerWorkspaceId || !pickerStateLoaded || pickerStorageBusy) {
      return;
    }
    const workspaceId = pickerWorkspaceId;
    const previous = pickerState;
    pickerState = normalizePickerState(updated);
    pickerStorageBusy = true;
    pickerStorageError = false;
    renderMemberPicker();
    const storageKey = getPickerStorageKey(workspaceId);
    chrome.storage.local.set({ [storageKey]: pickerState }, function () {
      if (pickerWorkspaceId !== workspaceId) {
        if (chrome.runtime.lastError) {
          console.error(message("pickerStorageError"), chrome.runtime.lastError);
        }
        return;
      }
      pickerStorageBusy = false;
      if (chrome.runtime.lastError) {
        pickerState = previous;
        pickerStorageError = true;
        console.error(message("pickerStorageError"), chrome.runtime.lastError);
      }
      renderMemberPicker();
    });
  }

  function randomArrayIndex(length) {
    const range = 0x100000000;
    const limit = range - range % length;
    const values = new Uint32Array(1);
    do {
      globalThis.crypto.getRandomValues(values);
    } while (values[0] >= limit);
    return values[0] % length;
  }

  function clearPickerCardHighlight() {
    if (highlightedPickerCard) {
      highlightedPickerCard.classList.remove("edplus-picker-highlighted", "edplus-picker-winner");
      highlightedPickerCard = null;
    }
  }

  function highlightPickerCard(card, isWinner) {
    clearPickerCardHighlight();
    highlightedPickerCard = card;
    card.classList.add(isWinner ? "edplus-picker-winner" : "edplus-picker-highlighted");
    const reduceMotion = window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    card.scrollIntoView({
      behavior: reduceMotion ? "auto" : "smooth",
      block: "center"
    });
  }

  function cancelPickerAnimation() {
    pickerAnimationToken += 1;
    if (pickerAnimationTimer !== null) {
      clearTimeout(pickerAnimationTimer);
      pickerAnimationTimer = null;
    }
    pickerAnimationRunning = false;
    clearPickerCardHighlight();
  }

  function savePickerDraw(member) {
    persistPickerState(Object.assign({}, pickerState, {
      drawHistory: pickerState.drawHistory.concat({
        id: member.id,
        name: member.name,
        type: member.type,
        timestamp: Date.now()
      })
    }));
  }

  function animatePickerDraw(available, winner) {
    const intermediateCount = 6 + randomArrayIndex(5);
    const sequence = calculator.createDrawSequence(
      available,
      winner,
      intermediateCount,
      randomArrayIndex
    );
    const token = ++pickerAnimationToken;
    let index = 0;
    pickerAnimationRunning = true;
    pickerAnimationError = false;
    renderMemberPicker();

    function advance() {
      if (token !== pickerAnimationToken) {
        return;
      }
      const current = sequence[index];
      if (!current.card || !current.card.isConnected) {
        cancelPickerAnimation();
        pickerAnimationError = true;
        renderMemberPicker();
        return;
      }
      const isWinner = index === sequence.length - 1;
      highlightPickerCard(current.card, isWinner);
      if (isWinner) {
        pickerAnimationTimer = null;
        pickerAnimationRunning = false;
        savePickerDraw(winner);
        return;
      }
      index += 1;
      const progress = index / (sequence.length - 1);
      pickerAnimationTimer = window.setTimeout(
        advance,
        Math.round(300 + 1000 * progress * progress)
      );
    }

    advance();
  }

  function drawRandomMember() {
    if (!pickerStateLoaded || pickerStorageBusy || pickerAnimationRunning) {
      return;
    }
    pickerAnimationError = false;
    clearPickerCardHighlight();
    const container = document.querySelector("#encart-membres");
    if (!container || getMemberListStatus(container) !== "ready") {
      renderMemberPicker();
      return;
    }
    const members = getWorkspaceMembers(container);
    const drawnIds = pickerState.drawHistory.map(function (entry) { return entry.id; });
    const available = calculator.getAvailableMembers(
      members,
      pickerState.selectedTypes,
      drawnIds,
      pickerState.putBackAfterDraw
    );
    if (available.length === 0) {
      renderMemberPicker();
      return;
    }
    const member = available[randomArrayIndex(available.length)];
    if (pickerState.animateDraw && available.length > 1) {
      animatePickerDraw(available, member);
      return;
    }
    if (pickerState.animateDraw) {
      highlightPickerCard(member.card, true);
    }
    savePickerDraw(member);
  }

  function renderMemberPicker() {
    if (!extensionEnabled || !randomPickerEnabled || currentSection !== "members") {
      return;
    }
    const container = document.querySelector("#encart-membres");
    if (!container) {
      return;
    }
    const listStatus = getMemberListStatus(container);
    let panel = container.querySelector(":scope > .edplus-random-picker");
    if (!panel) {
      panel = createMemberPickerPanel();
      container.insertBefore(panel, container.firstChild);
    }

    const ready = listStatus === "ready";
    const members = ready ? getWorkspaceMembers(container) : [];
    const drawnIds = pickerState.drawHistory.map(function (entry) { return entry.id; });
    const available = calculator.getAvailableMembers(
      members,
      pickerState.selectedTypes,
      drawnIds,
      pickerState.putBackAfterDraw
    );
    const disabled = !pickerStateLoaded || pickerStorageBusy || pickerStorageError ||
      pickerAnimationRunning || !ready;

    panel.querySelector("h3").textContent = message("pickerTitle");
    panel.setAttribute("aria-label", message("pickerTitle"));
    panel.querySelector("legend").textContent = message("pickerCategories");
    pickerTypes.forEach(function (type) {
      const checkbox = panel.querySelector('[data-picker-type="' + type.id + '"]');
      checkbox.checked = pickerState.selectedTypes.includes(type.id);
      checkbox.disabled = disabled;
      checkbox.parentElement.lastChild.textContent = message(type.messageKey);
    });
    const replacement = panel.querySelector("[data-picker-replacement]");
    replacement.checked = pickerState.putBackAfterDraw;
    replacement.disabled = disabled;
    replacement.parentElement.lastChild.textContent = message("pickerPutBack");
    const animation = panel.querySelector("[data-picker-animation]");
    animation.checked = pickerState.animateDraw;
    animation.disabled = disabled;
    animation.parentElement.lastChild.textContent = message("pickerAnimate");

    const drawButton = panel.querySelector(".edplus-picker-draw");
    drawButton.textContent = message("pickerDraw");
    drawButton.disabled = disabled || pickerState.selectedTypes.length === 0 || available.length === 0;
    const resetButton = panel.querySelector(".edplus-picker-reset");
    resetButton.textContent = message("pickerResetHistory");
    resetButton.disabled = !pickerStateLoaded || pickerStorageBusy || pickerAnimationRunning ||
      pickerState.drawHistory.length === 0;

    const result = panel.querySelector(".edplus-picker-result");
    if (pickerStorageError) {
      result.textContent = message("pickerStorageError");
    } else if (pickerAnimationError) {
      result.textContent = message("pickerAnimationError");
    } else if (pickerAnimationRunning) {
      result.textContent = message("pickerAnimating");
    } else if (listStatus === "loading") {
      result.textContent = message("pickerLoadingAll");
    } else if (listStatus === "error") {
      result.textContent = message("pickerMemberListError");
    } else if (!pickerStateLoaded) {
      result.textContent = "";
    } else if (pickerState.selectedTypes.length === 0) {
      result.textContent = message("pickerChooseCategory");
    } else if (available.length === 0) {
      result.textContent = message("pickerNoCandidates");
    } else if (pickerState.drawHistory.length > 0) {
      result.textContent = message(
        "pickerLastDraw",
        pickerState.drawHistory[pickerState.drawHistory.length - 1].name
      );
    } else {
      result.textContent = "";
    }

    const historySummary = panel.querySelector(".edplus-picker-history summary");
    historySummary.textContent = message("pickerHistory", String(pickerState.drawHistory.length));
    const historyList = panel.querySelector(".edplus-picker-history-list");
    const historySignature = JSON.stringify(pickerState.drawHistory);
    if (historyList.dataset.signature !== historySignature) {
      historyList.dataset.signature = historySignature;
      historyList.replaceChildren();
      if (pickerState.drawHistory.length === 0) {
        const empty = document.createElement("li");
        empty.className = "edplus-picker-empty";
        empty.textContent = message("pickerEmptyHistory");
        historyList.appendChild(empty);
      } else {
        pickerState.drawHistory.forEach(function (entry) {
          const item = document.createElement("li");
          const type = pickerTypes.find(function (candidate) { return candidate.id === entry.type; });
          item.textContent = entry.name + " (" + message(type.messageKey) + ")";
          historyList.appendChild(item);
        });
      }
    }
  }

  function restoreWorkspaceDisplay() {
    getWorkspaceCards().forEach(function (workspace) {
      workspace.card.hidden = false;
      workspace.visualCard.classList.remove("edplus-workspace-card");
      workspace.visualCard.querySelector(".edplus-hide-workspace")?.remove();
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

  function cleanupNotes() {
    clearTimeout(recalculateTimer);
    recalculateTimer = null;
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
    restoreOriginalAverages();
  }

  function cleanupMemberPicker() {
    cancelPickerAnimation();
    pickerAnimationError = false;
    document.querySelectorAll(".edplus-random-picker").forEach(function (element) {
      element.remove();
    });
  }

  function cleanupAttachmentDownloadButtons() {
    document.querySelectorAll(".edplus-download-all").forEach(function (element) {
      element.remove();
    });
  }

  function updateAttachmentDownloadButtons() {
    document.querySelectorAll(".ed-cdt-documents").forEach(function (container) {
      const attachmentButtons = container.querySelectorAll("ul.list-elem > li button[edlightbox]");
      const downloadButton = container.querySelector(".edplus-download-all");
      if (attachmentButtons.length === 0) {
        if (downloadButton) {
          downloadButton.remove();
        }
        return;
      }
      if (downloadButton) {
        return;
      }

      const header = container.querySelector(".d-flex.gap-2.justify-content-between.align-items-center");
      const actions = header && header.lastElementChild;
      if (!actions) {
        return;
      }

      const button = document.createElement("button");
      button.type = "button";
      button.className = "btn btn-sm btn-outline-primary edplus-download-all";
      button.textContent = message("attachmentsDownloadAll");
      button.title = message("attachmentsDownloadAllTitle");
      button.setAttribute("aria-label", message("attachmentsDownloadAllTitle"));
      button.setAttribute("aria-live", "polite");
      button.addEventListener("click", function () {
        downloadAllAttachments(container, button);
      });
      actions.appendChild(button);
    });
  }

  function createAttachmentFormCapture(batchId, expectedCount) {
    let resolveCapture;
    let rejectCapture;
    let timeoutId = null;
    let completed = false;
    const forms = [];
    const promise = new Promise(function (resolve, reject) {
      resolveCapture = resolve;
      rejectCapture = reject;
    });

    function finish(error) {
      if (completed) {
        return;
      }
      completed = true;
      window.clearTimeout(timeoutId);
      window.removeEventListener("message", onMessage);
      if (error) {
        rejectCapture(error);
      } else {
        resolveCapture(forms);
      }
    }

    function onMessage(event) {
      const data = event.data;
      if (event.source !== window || event.origin !== location.origin ||
          !data || data.channel !== "edplus-attachment-download" ||
          data.batchId !== batchId || typeof data.filename !== "string" ||
          !Array.isArray(data.fields) ||
          !data.fields.every(function (field) {
            return Array.isArray(field) && field.length === 2 &&
              typeof field[0] === "string" && typeof field[1] === "string";
          })) {
        return;
      }
      forms.push({ filename: data.filename, fields: data.fields });
      if (forms.length === expectedCount) {
        finish();
      }
    }

    window.addEventListener("message", onMessage);
    timeoutId = window.setTimeout(function () {
      finish(new Error("Timed out while collecting attachment requests."));
    }, 10000);

    return {
      promise: promise,
      dispose: function () {
        if (!completed) {
          completed = true;
          window.clearTimeout(timeoutId);
          window.removeEventListener("message", onMessage);
        }
      }
    };
  }

  function getAttachmentArchiveMetadata(container) {
    const card = container.closest(".card.ed-card");
    const day = container.closest(".encartJour");
    const subjectHeading = card && card.querySelector("h3");
    const dateHeading = day && Array.from(day.children).find(function (element) {
      return /^H[1-6]$/.test(element.tagName);
    });
    const subject = subjectHeading ? subjectHeading.textContent.trim() : "";
    const date = dateHeading ? dateHeading.textContent.trim() : "";
    if (!subject || !date) {
      throw new Error("The subject or date could not be read from the homework entry.");
    }
    return { subject: subject, date: date };
  }

  function sendAttachmentArchive(files, metadata) {
    return new Promise(function (resolve, reject) {
      chrome.runtime.sendMessage({
        type: "edplus-attachments:create",
        files: files,
        subject: metadata.subject,
        date: metadata.date
      }, function (response) {
        if (chrome.runtime.lastError) {
          reject(new Error(chrome.runtime.lastError.message));
        } else if (!response || response.ok !== true) {
          reject(new Error(response && response.error ||
            "The attachment archive could not be created."));
        } else {
          resolve(response);
        }
      });
    });
  }

  function createAttachmentBatchId() {
    const values = new Uint32Array(4);
    crypto.getRandomValues(values);
    return Array.from(values).map(function (value) {
      return value.toString(16);
    }).join("-");
  }

  async function downloadAllAttachments(container, button) {
    const attachmentButtons = Array.from(
      container.querySelectorAll("ul.list-elem > li button[edlightbox]")
    );
    if (attachmentButtons.length === 0) {
      return;
    }

    button.disabled = true;
    button.textContent = message("attachmentsPreparing");
    const root = document.documentElement;
    const batchId = createAttachmentBatchId();
    const formCapture = createAttachmentFormCapture(batchId, attachmentButtons.length);
    const openedModals = [];
    const closedModals = new WeakSet();
    try {
      for (let index = 0; index < attachmentButtons.length; index += 1) {
        root.setAttribute("data-edplus-attachment-batch", batchId);
        root.setAttribute(
          "data-edplus-attachment-name",
          attachmentButtons[index].innerText.trim() || "piece-jointe-" + (index + 1)
        );
        const modalCount = document.querySelectorAll("modal-container").length;
        attachmentButtons[index].click();
        const modals = document.querySelectorAll("modal-container");
        const modal = modals[modals.length - 1];
        if (!modal || modals.length <= modalCount) {
          throw new Error("The attachment preview did not open");
        }
        openedModals.push(modal);

        const downloadControl = modal.querySelector("ed-lightbox-modal [edtelechargement]");
        const closeControl = modal.querySelector('button[aria-label="Fermer cette fenêtre"]');
        if (!closeControl) {
          throw new Error("The attachment preview has no close control");
        }
        if (!downloadControl) {
          throw new Error("The attachment preview has no download control");
        }
        modal.style.visibility = "hidden";
        downloadControl.click();
        closeControl.click();
        closedModals.add(modal);
      }
      root.removeAttribute("data-edplus-attachment-batch");
      root.removeAttribute("data-edplus-attachment-name");
      const capturedForms = await formCapture.promise;
      const files = capturedForms.map(function (form) {
        return { filename: form.filename, fields: form.fields };
      });
      await sendAttachmentArchive(files, getAttachmentArchiveMetadata(container));
      button.textContent = message("attachmentsArchiveStarted");
    } catch (error) {
      console.error(message("attachmentsDownloadError"), error);
      button.textContent = message("attachmentsDownloadError");
    } finally {
      root.removeAttribute("data-edplus-attachment-batch");
      root.removeAttribute("data-edplus-attachment-name");
      formCapture.dispose();
      openedModals.forEach(function (modal) {
        if (modal.isConnected && !closedModals.has(modal)) {
          const closeControl = modal.querySelector(
            'button[aria-label="Fermer cette fenêtre"]'
          );
          if (closeControl) {
            closeControl.click();
          }
        }
      });
      button.disabled = false;
      window.setTimeout(function () {
        if (button.isConnected) {
          button.textContent = message("attachmentsDownloadAll");
        }
      }, 5000);
    }
  }

  function cleanupPage() {
    pageObserver.disconnect();
    clearTimeout(recalculateTimer);
    if (pickerWorkspaceId) {
      requestedAllMembers.delete(pickerWorkspaceId);
    }

    cleanupNotes();
    cleanupMemberPicker();
    cleanupAttachmentDownloadButtons();
    restoreWorkspaceDisplay();
  }

  function refreshPageControls() {
    pageObserver.disconnect();
    if (!extensionEnabled) {
      return;
    }
    if (currentSection === "notes") {
      if (!notesEnabled) {
        cleanupNotes();
        return;
      }
      addControls();
      addScaleToggle();
      calculate();
      pageObserver.observe(document.body, { childList: true, characterData: true, subtree: true });
      return;
    }
    if (currentSection === "workspaces") {
      if (!workspaceHidingEnabled) {
        restoreWorkspaceDisplay();
        return;
      }
      renderWorkspaceControls();
      pageObserver.observe(document.body, { childList: true, subtree: true });
      return;
    }
    if (currentSection === "members") {
      if (!randomPickerEnabled) {
        cleanupMemberPicker();
        return;
      }
      loadPickerState();
      renderMemberPicker();
      pageObserver.observe(document.body, { childList: true, subtree: true });
      return;
    }
    if (currentSection === "homework") {
      adjustDarkHomeworkColors(document);
      if (!homeworkAttachmentsEnabled) {
        cleanupAttachmentDownloadButtons();
        return;
      }
      updateAttachmentDownloadButtons();
      pageObserver.observe(document.body, { childList: true, subtree: true });
    }
  }

  function syncPageSection() {
    const nextSection = getCurrentSection();
    const nextPath = location.pathname;
    if (nextSection === currentSection && nextPath === currentPath) {
      return;
    }
    if (currentSection === "homework" && nextSection !== "homework") {
      clearDarkHomeworkColors();
    }
    cleanupPage();
    currentSection = nextSection;
    currentPath = nextPath;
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
    const activeFeature =
      currentSection === "notes" && notesEnabled ||
      currentSection === "workspaces" && workspaceHidingEnabled ||
      currentSection === "members" && randomPickerEnabled ||
      currentSection === "homework" && homeworkAttachmentsEnabled;
    if (!extensionEnabled || !activeFeature) {
      return;
    }
    const relevant = mutations.some(function (mutation) {
      const target = mutation.target.nodeType === Node.ELEMENT_NODE
        ? mutation.target
        : mutation.target.parentElement;
      return !target || !target.closest(
        ".edplus-note-form, .edplus-add-note, .edplus-remove-note, " +
        ".edplus-random-picker, .edplus-download-all"
      );
    });
    if (relevant) {
      if (currentSection === "notes") {
        addControls();
        addScaleToggle();
        renderWorkspaceControls();
      } else if (currentSection === "workspaces") {
        renderWorkspaceControls();
      } else if (currentSection === "homework") {
        updateAttachmentDownloadButtons();
      } else {
        renderMemberPicker();
      }
      if (currentSection === "notes") {
        scheduleRecalculation();
      }
    }
  });

  const routeObserver = new MutationObserver(function (mutations) {
    syncPageSection();
    if (!isDarkThemeActive() || currentSection !== "homework") {
      return;
    }
    mutations.forEach(function (mutation) {
      if (mutation.type === "attributes") {
        const target = mutation.target;
        if (target.matches(homeworkContentSelector) || target.closest(homeworkContentSelector)) {
          adjustDarkHomeworkColors(target);
        }
      } else {
        mutation.addedNodes.forEach(adjustDarkHomeworkColors);
      }
    });
  });
  routeObserver.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["style"],
    childList: true,
    subtree: true
  });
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
    if (Object.prototype.hasOwnProperty.call(changes, "darkThemeEnabled")) {
      storageChangesReceived.add("darkThemeEnabled");
      darkThemePreference = typeof changes.darkThemeEnabled.newValue === "boolean"
        ? changes.darkThemeEnabled.newValue
        : null;
      applyDarkTheme();
    }
    let featureSettingsChanged = false;
    if (Object.prototype.hasOwnProperty.call(changes, "notesEnabled")) {
      storageChangesReceived.add("notesEnabled");
      notesEnabled = changes.notesEnabled.newValue !== false;
      featureSettingsChanged = true;
    }
    if (Object.prototype.hasOwnProperty.call(changes, "workspaceHidingEnabled")) {
      storageChangesReceived.add("workspaceHidingEnabled");
      workspaceHidingEnabled = changes.workspaceHidingEnabled.newValue !== false;
      featureSettingsChanged = true;
    }
    if (Object.prototype.hasOwnProperty.call(changes, "randomPickerEnabled")) {
      storageChangesReceived.add("randomPickerEnabled");
      randomPickerEnabled = changes.randomPickerEnabled.newValue !== false;
      featureSettingsChanged = true;
    }
    if (Object.prototype.hasOwnProperty.call(changes, "homeworkAttachmentsEnabled")) {
      storageChangesReceived.add("homeworkAttachmentsEnabled");
      homeworkAttachmentsEnabled = changes.homeworkAttachmentsEnabled.newValue !== false;
      featureSettingsChanged = true;
    }
    if (Object.prototype.hasOwnProperty.call(changes, "normalizeNotes")) {
      storageChangesReceived.add("normalizeNotes");
      normalizeNotes = changes.normalizeNotes.newValue === true;
      updateScaleToggle();
      if (extensionEnabled && notesEnabled) {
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
    Object.keys(changes).forEach(function (key) {
      if (!key.startsWith(pickerStoragePrefix) ||
          key !== getPickerStorageKey(pickerWorkspaceId)) {
        return;
      }
      pickerLoadGeneration += 1;
      pickerState = normalizePickerState(changes[key].newValue);
      pickerStateLoaded = true;
      pickerStorageError = false;
      if (extensionEnabled && currentSection === "members") {
        renderMemberPicker();
      }
    });
    if (featureSettingsChanged && extensionEnabled &&
        !Object.prototype.hasOwnProperty.call(changes, "enabled")) {
      refreshPageControls();
    }
  });

  chrome.storage.local.get({
    enabled: true,
    darkThemeEnabled: null,
    normalizeNotes: false,
    hiddenWorkspaces: [],
    ctrlEnterSendEnabled: false,
    notesEnabled: true,
    workspaceHidingEnabled: true,
    randomPickerEnabled: true,
    homeworkAttachmentsEnabled: true
  }, function (settings) {
    if (chrome.runtime.lastError) {
      console.error(message("settingsReadError"), chrome.runtime.lastError);
      setExtensionEnabled(true);
      return;
    }
    if (!storageChangesReceived.has("darkThemeEnabled")) {
      darkThemePreference = typeof settings.darkThemeEnabled === "boolean"
        ? settings.darkThemeEnabled
        : null;
      applyDarkTheme();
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
    if (!storageChangesReceived.has("notesEnabled")) {
      notesEnabled = settings.notesEnabled !== false;
    }
    if (!storageChangesReceived.has("workspaceHidingEnabled")) {
      workspaceHidingEnabled = settings.workspaceHidingEnabled !== false;
    }
    if (!storageChangesReceived.has("randomPickerEnabled")) {
      randomPickerEnabled = settings.randomPickerEnabled !== false;
    }
    if (!storageChangesReceived.has("homeworkAttachmentsEnabled")) {
      homeworkAttachmentsEnabled = settings.homeworkAttachmentsEnabled !== false;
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
