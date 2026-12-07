(() => {
  "use strict";

  window.FormChanges = (form, extra = () => null, ignore = () => false) => {
    const snapshot = () => JSON.stringify({
      fields: [...form.querySelectorAll("input, select, textarea")]
        .filter((field) => field.type !== "hidden" && !ignore(field))
        .map((field) => [
          field.type === "checkbox" || field.type === "radio" ? field.checked : field.value,
          field.dataset.id || ""
        ]),
      extra: extra()
    });
    let initial = snapshot();
    return {
      mark: () => { initial = snapshot(); },
      confirmDiscard: () => initial === snapshot() || window.confirm("Descartar as alterações?")
    };
  };
})();
