(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const request = window.OrderData.request;
  let units = [], items = [], departments = [], tenders = [], editing = "";
  const option = (value, label) => new Option(label, value);
  const showError = (error) => { $("catalogError").textContent = error.message; };
  const showTab = (name) => {
    document.querySelectorAll("[data-tab]").forEach((button) => {
      button.setAttribute("aria-current", button.dataset.tab === name ? "page" : "false");
      $(`tab-${button.dataset.tab}`).hidden = button.dataset.tab !== name;
    });
  };
  document.querySelectorAll("[data-tab]").forEach((button) => button.addEventListener("click", () => showTab(button.dataset.tab)));
  showTab("tenders");

  const listText = (element, values, empty) => {
    element.replaceChildren();
    if (!values.length) {
      element.textContent = empty;
      return;
    }
    values.forEach((value) => {
      const row = document.createElement("div");
      row.className = "registration-row";
      row.textContent = value;
      element.appendChild(row);
    });
  };
  const addTenderItem = (entry = null) => {
    const section = document.createElement("section");
    section.className = "tender-item";
    const itemLabel = document.createElement("label");
    itemLabel.className = "field";
    itemLabel.textContent = "Item";
    const select = document.createElement("select");
    select.required = true;
    select.className = "tender-item-select";
    select.append(option("", "Selecione um item"), ...items.map((item) => option(item.id, `${item.name} (${item.unit})`)));
    if (entry) select.value = entry.itemId;
    itemLabel.appendChild(select);
    const totalLabel = document.createElement("label");
    totalLabel.className = "field";
    totalLabel.textContent = "Quantidade total";
    const total = document.createElement("input");
    Object.assign(total, { type: "number", min: "0.001", step: "0.001", required: true, className: "tender-total", value: entry ? String(entry.total) : "" });
    totalLabel.appendChild(total);
    const allocationHeading = document.createElement("p");
    allocationHeading.textContent = "Limites por departamento (preencha somente os vinculados)";
    const allocationList = document.createElement("div");
    allocationList.className = "form-grid";
    departments.forEach((department) => {
      const label = document.createElement("label");
      label.className = "field";
      label.textContent = department.name;
      const input = document.createElement("input");
      Object.assign(input, { type: "number", min: "0.001", step: "0.001", className: "tender-allocation" });
      input.dataset.departmentId = department.id;
      const allocation = entry?.allocations.find((candidate) => candidate.departmentId === department.id);
      if (allocation) input.value = String(allocation.limit);
      label.appendChild(input);
      allocationList.appendChild(label);
    });
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn btn-secondary btn-small";
    remove.textContent = "Remover item";
    remove.addEventListener("click", () => section.remove());
    const fields = document.createElement("div");
    fields.className = "form-grid";
    fields.append(itemLabel, totalLabel);
    section.append(fields, allocationHeading, allocationList, remove);
    $("tenderItems").appendChild(section);
  };
  const resetTender = () => {
    editing = "";
    $("tenderForm").reset();
    $("tenderItems").replaceChildren();
    $("cancelTender").hidden = true;
    addTenderItem();
  };
  const render = () => {
    $("itemUnit").replaceChildren(option("", "Selecione uma unidade"), ...units.map((unit) => option(unit.id, unit.name)));
    $("tenderItems").querySelectorAll(".tender-item-select").forEach((select) => {
      const selected = select.value;
      select.replaceChildren(option("", "Selecione um item"), ...items.map((item) => option(item.id, `${item.name} (${item.unit})`)));
      select.value = selected;
    });
    listText($("unitList"), units.map((unit) => unit.name), "Nenhuma unidade cadastrada.");
    listText($("itemList"), items.map((item) => `${item.name} — ${item.unit}`), "Nenhum item cadastrado.");
    $("tenderList").replaceChildren();
    $("tenderStatus").textContent = tenders.length ? "" : "Nenhuma licitação cadastrada.";
    tenders.forEach((tender) => {
      const row = document.createElement("div");
      row.className = "registration-row";
      const title = document.createElement("strong");
      title.textContent = `${tender.name} (${tender.items.length} itens)`;
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "btn btn-secondary btn-small";
      edit.textContent = "Editar";
      edit.addEventListener("click", () => {
        editing = tender.id;
        $("tenderName").value = tender.name;
        $("tenderItems").replaceChildren();
        tender.items.forEach(addTenderItem);
        $("cancelTender").hidden = false;
        $("tenderName").focus();
      });
      row.append(title, edit);
      $("tenderList").appendChild(row);
    });
  };
  const load = async () => {
    [units, items, departments, tenders] = await Promise.all([
      request("/api/units", { auth: true }), request("/api/catalog-items", { auth: true }),
      window.DepartmentData.load(), request("/api/tenders", { auth: true })
    ]);
    render();
  };
  const send = async (path, method, body) => request(path, { auth: true, method, body: JSON.stringify(body) });
  $("unitForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("catalogError").textContent = "";
    try {
      await send("/api/units", "POST", { name: $("unitName").value });
      event.target.reset();
      await load();
    } catch (error) { showError(error); }
  });
  $("itemForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("catalogError").textContent = "";
    try {
      await send("/api/catalog-items", "POST", { name: $("itemName").value, unitId: $("itemUnit").value });
      event.target.reset();
      await load();
    } catch (error) { showError(error); }
  });
  $("tenderForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("catalogError").textContent = "";
    const entries = [...$("tenderItems").children].map((section) => ({
      itemId: section.querySelector(".tender-item-select").value,
      total: Number(section.querySelector(".tender-total").value),
      allocations: [...section.querySelectorAll(".tender-allocation")].filter((input) => input.value).map((input) => ({
        departmentId: input.dataset.departmentId, limit: Number(input.value)
      }))
    }));
    try {
      await send(editing ? `/api/tenders/${encodeURIComponent(editing)}` : "/api/tenders", editing ? "PUT" : "POST", {
        name: $("tenderName").value, items: entries
      });
      await load();
      resetTender();
      $("tenderStatus").textContent = "Licitação salva.";
    } catch (error) { showError(error); }
  });
  $("addTenderItem").addEventListener("click", () => addTenderItem());
  $("cancelTender").addEventListener("click", resetTender);
  window.addEventListener("departmentschange", () => {
    load().then(resetTender).catch(showError);
  });
  window.addEventListener("authchange", () => {
    if (!sessionStorage.getItem("kova_token")) {
      $("catalogPanel").hidden = true;
      $("catalogAccess").hidden = false;
      $("catalogAccess").textContent = "Sua sessão terminou. Entre novamente.";
    }
  });
  const initialize = async () => {
    try {
      const user = await request("/api/me", { auth: true });
      if (!["comprador", "administrador"].includes(user.role)) throw new Error("Somente compradores e administradores podem gerenciar cadastros.");
      await load();
      resetTender();
      $("catalogAccess").hidden = true;
      $("catalogPanel").hidden = false;
    } catch (error) { $("catalogAccess").textContent = error.message; }
  };
  initialize();
})();
