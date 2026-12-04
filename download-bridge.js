(function () {
  "use strict";

  const nativeSubmit = HTMLFormElement.prototype.submit;
  const apiOrigin = "https://api.ecoledirecte.com";
  const apiPath = "/v3/telechargement.awp";

  HTMLFormElement.prototype.submit = function () {
    const root = document.documentElement;
    const batchId = root && root.getAttribute("data-edplus-attachment-batch");
    if (!batchId) {
      return nativeSubmit.call(this);
    }

    let action;
    try {
      action = new URL(this.action, location.href);
    } catch (error) {
      return nativeSubmit.call(this);
    }
    if (action.origin !== apiOrigin || action.pathname !== apiPath) {
      return nativeSubmit.call(this);
    }

    const fields = Array.from(new FormData(this).entries()).map(function (entry) {
      return [entry[0], String(entry[1])];
    });
    window.postMessage({
      channel: "edplus-attachment-download",
      batchId: batchId,
      filename: root.getAttribute("data-edplus-attachment-name") || "piece-jointe",
      action: action.href,
      fields: fields
    }, location.origin);
  };
})();
