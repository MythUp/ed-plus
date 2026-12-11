(function (root) {
  "use strict";

  function parseNumber(value) {
    if (typeof value !== "string" && typeof value !== "number") {
      return null;
    }
    const parsed = Number(String(value).trim().replace(",", "."));
    return Number.isFinite(parsed) ? parsed : null;
  }

  function parseGradeLabel(label) {
    if (typeof label !== "string") {
      return null;
    }
    const trimmed = label.trim();
    const match = trimmed.match(/^\*?\s*(\(?\s*\d+(?:[.,]\d+)?\s*\)?)/);
    if (!match) {
      return null;
    }

    const gradeText = match[1].trim();
    const nonSignificant = /^\(.*\)$/.test(gradeText);
    const value = parseNumber(gradeText.replace(/[()]/g, ""));
    if (value === null) {
      return null;
    }
    return {
      value: value,
      nonSignificant: nonSignificant || /\bnon significative\b/i.test(trimmed)
    };
  }

  function calculateSubjectAverage(grades, scale) {
    const targetScale = parseNumber(scale);
    if (targetScale === null || targetScale <= 0) {
      return null;
    }

    let weightedTotal = 0;
    let totalWeight = 0;
    grades.forEach(function (grade) {
      const value = parseNumber(grade.value);
      const denominator = grade.denominator === undefined || grade.denominator === null
        ? 20
        : parseNumber(grade.denominator);
      const weight = grade.coefficient === undefined || grade.coefficient === null
        ? 1
        : parseNumber(grade.coefficient);
      if (value === null || denominator === null || denominator <= 0 ||
          weight === null || weight <= 0 || grade.nonSignificant) {
        return;
      }
      weightedTotal += (value / denominator) * targetScale * weight;
      totalWeight += weight;
    });

    return totalWeight > 0 ? weightedTotal / totalWeight : null;
  }

  function calculateGeneralAverage(subjects) {
    let weightedTotal = 0;
    let totalCoefficient = 0;
    subjects.forEach(function (subject) {
      const average = parseNumber(subject.average);
      const coefficient = parseNumber(subject.coefficient);
      if (average === null || coefficient === null || coefficient <= 0) {
        return;
      }
      weightedTotal += average * coefficient;
      totalCoefficient += coefficient;
    });
    return totalCoefficient > 0 ? weightedTotal / totalCoefficient : null;
  }

  function formatAverage(value) {
    if (value === null || !Number.isFinite(value)) {
      return "";
    }
    return value.toFixed(2).replace(/\.?0+$/, "").replace(".", ",");
  }

  function getPageSection(pathname) {
    const path = String(pathname).replace(/\/+$/, "");
    if (/\/E\/[^/]+\/Notes$/i.test(path)) {
      return "notes";
    }
    if (/\/E\/[^/]+\/EspacesTravail$/i.test(path)) {
      return "workspaces";
    }
    if (/\/E\/[^/]+\/Messagerie\/Compose$/i.test(path)) {
      return "compose";
    }
    if (/\/E\/[^/]+\/EspacesTravail\/[^/]+\/membres$/i.test(path)) {
      return "members";
    }
    if (/\/E\/[^/]+\/CahierDeTexte$/i.test(path)) {
      return "homework";
    }
    return "other";
  }

  function getAvailableMembers(members, selectedTypes, drawnIds, putBackAfterDraw) {
    const drawn = new Set(drawnIds);
    return members.filter(function (member) {
      return selectedTypes.includes(member.type) &&
        (putBackAfterDraw || !drawn.has(member.id));
    });
  }

  function createDrawSequence(members, winner, intermediateCount, randomIndex) {
    const sequence = [];
    let previousId = null;
    for (let index = 0; index < intermediateCount; index += 1) {
      let candidates;
      if (index === intermediateCount - 1) {
        candidates = members.filter(function (member) {
          return member.id !== winner.id;
        });
        const differentFromPrevious = candidates.filter(function (member) {
          return member.id !== previousId;
        });
        if (differentFromPrevious.length > 0) {
          candidates = differentFromPrevious;
        }
      } else {
        candidates = members.filter(function (member) {
          return member.id !== previousId;
        });
        if (candidates.length === 0) {
          candidates = members;
        }
      }
      if (candidates.length === 0) {
        candidates = members;
      }
      const selected = candidates[randomIndex(candidates.length)];
      sequence.push(selected);
      previousId = selected.id;
    }
    return sequence.concat(winner);
  }

  const api = {
    parseNumber: parseNumber,
    parseGradeLabel: parseGradeLabel,
    calculateSubjectAverage: calculateSubjectAverage,
    calculateGeneralAverage: calculateGeneralAverage,
    formatAverage: formatAverage,
    getPageSection: getPageSection,
    getAvailableMembers: getAvailableMembers,
    createDrawSequence: createDrawSequence
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.EdPlusCalculator = api;
  }
})(globalThis);
