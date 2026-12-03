(() => {
  "use strict";
  const load = async () => {
    const items = await window.OrderData.request("/api/departments");
    if (!Array.isArray(items) || items.some((item) => !item || typeof item.id !== "string" || typeof item.name !== "string")) {
      throw new Error("A API retornou uma lista de departamentos inválida.");
    }
    return items;
  };
  const renderChoices = (container, items, selected = []) => {
    container.replaceChildren();
    items.forEach((item) => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = item.id;
      input.checked = selected.includes(item.id);
      label.append(input, document.createTextNode(item.name));
      container.appendChild(label);
    });
  };
  const selected = (container) => Array.from(container.querySelectorAll('input[type="checkbox"]:checked'), (input) => input.value);
  window.DepartmentData = Object.freeze({ load, renderChoices, selected });
})();
