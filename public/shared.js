(function () {
  function typesetMath(container = document.body) {
    if (!window.MathJax || !window.MathJax.typesetPromise) return;

    window.MathJax.typesetPromise([container]).catch((error) => {
      console.error("Unable to render LaTeX:", error);
    });
  }

  function formatTime(seconds) {
    const totalSeconds = Math.max(0, Number(seconds) || 0);
    const minutes = Math.floor(totalSeconds / 60);
    const remainingSeconds = totalSeconds % 60;

    return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
  }

  function escapeHtml(text) {
    return String(text ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function escapeAttribute(text) {
    return escapeHtml(text).replace(/`/g, "&#096;");
  }

  function formatCsvCell(value) {
    const text = String(value ?? "");
    return `"${text.replace(/"/g, '""')}"`;
  }

  function cssEscape(value) {
    return String(value).replace(/\\/g, "\\\\").replace(/"/g, "\\\"");
  }

  window.AppUtils = {
    cssEscape,
    escapeAttribute,
    escapeHtml,
    formatCsvCell,
    formatTime,
    typesetMath
  };
})();
