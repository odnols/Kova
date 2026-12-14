(() => {
  "use strict";
  const panel = document.getElementById("departmentAdminPanel");
  const form = document.getElementById("departmentForm");
  const nameInput = document.getElementById("departmentName");
  const colorInput = document.getElementById("departmentColor");
  const locationInput = document.getElementById("departmentLocation");
  const save = document.getElementById("saveDepartment");
  const cancel = document.getElementById("cancelDepartment");
  const list = document.getElementById("departmentList");
  const listPanel = document.getElementById("departmentListPanel");
  const error = document.getElementById("departmentError");
  const status = document.getElementById("departmentStatus");
  const notify = (message, type) => {
    if (typeof window.showSystemToast === "function") window.showSystemToast(message, type);
    else (type === "error" ? error : status).textContent = message;
  };
  const changes = window.FormChanges(form);
  let editingId = "";
  let loadSequence = 0;
  let locations = [];
  const colors = ["#7a7a7a", "#e6b098", "#37c85b", "#fbff00"];
  const updateColor = () => {
    colorInput.style.backgroundColor = colorInput.value;
    colorInput.style.color = colorInput.value ? "#111" : "";
  };
  const renderLocations = (selected = locationInput.value) => {
    const makeOption = (label, value) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      return option;
    };
    locationInput.replaceChildren(makeOption("Sem endereço padrão", ""), ...locations.map((location) =>
      makeOption(window.OrderData.deliveryLocationLabel(location), location.id)));
    if (selected && !locations.some((location) => location.id === selected)) {
      locationInput.appendChild(makeOption("Endereço anterior indisponível", selected));
    }
    locationInput.value = selected;
  };
  colorInput.addEventListener("change", updateColor);
  updateColor();
  const canManage = () => Boolean(sessionStorage.getItem("kova_token")) && ["comprador", "administrador"].includes(sessionStorage.getItem("kova_role"));
  const reset = () => {
    editingId = "";
    form.reset();
    updateColor();
    save.textContent = "Adicionar";
    error.textContent = "";
    changes.mark();
  };
  const editDepartment = (department) => {
    editingId = department.id;
    nameInput.value = department.name;
    colorInput.value = colors.includes(department.color) ? department.color : "";
    updateColor();
    renderLocations(department.defaultDeliveryLocationId || "");
    save.textContent = "Salvar";
    changes.mark();
    nameInput.focus();
  };
  window.DepartmentAdmin = { edit: editDepartment };
  const load = async () => {
    const sequence = ++loadSequence;
    panel.hidden = !canManage();
    if (panel.hidden) {
      list.replaceChildren();
      return;
    }
    error.textContent = "";
    status.textContent = "Carregando departamentos...";
    list.replaceChildren();
    try {
      const [departments, blockers, availableLocations] = await Promise.all([
        window.DepartmentData.load(),
        window.OrderData.request("/api/catalog/deletion-blockers", { auth: true }),
        window.OrderData.request("/api/delivery-locations", { auth: true })
      ]);
      if (sequence !== loadSequence) return;
      if (!blockers || !blockers.departments || typeof blockers.departments !== "object" || Array.isArray(blockers.departments)) {
        throw new Error("A API retornou informações de vínculos inválidas.");
      }
      if (!Array.isArray(availableLocations) || availableLocations.some((location) =>
        !location || typeof location.id !== "string" || typeof location.name !== "string")) {
        throw new Error("A API retornou uma lista de locais inválida.");
      }
      locations = availableLocations;
      renderLocations();
      listPanel.hidden = !departments.length;
      status.textContent = departments.length ? "" : "Nenhum departamento cadastrado.";
      departments.slice(0, 10).forEach((department) => {
        const row = document.createElement("div");
        row.className = "registration-row";
        const name = document.createElement("strong");
        name.textContent = department.name;
        if (department.color) {
          const colorBox = document.createElement("span");
          colorBox.style.display = "inline-block";
          colorBox.style.width = "12px";
          colorBox.style.height = "12px";
          colorBox.style.backgroundColor = department.color;
          colorBox.style.borderRadius = "2px";
          colorBox.style.marginRight = "8px";
          colorBox.style.border = "1px solid #ccc";
          colorBox.style.float = "left";
          name.appendChild(colorBox);
        }
        const actions = document.createElement("div");
        actions.className = "registration-actions";
        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "btn btn-secondary btn-small";
        edit.textContent = "Editar";
        edit.addEventListener("click", () => editDepartment(department));
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "btn btn-secondary btn-small btn-danger";
        remove.textContent = "Excluir";
        const reason = blockers.departments[department.id];
        remove.disabled = Boolean(reason);
        if (reason) {
          remove.title = reason;
          remove.setAttribute("aria-label", `Excluir indisponível: ${reason}`);
        }
        remove.addEventListener("click", async () => {
          if (!window.confirm(`Excluir o departamento ${department.name}?`)) return;
          edit.disabled = true;
          remove.disabled = true;
          error.textContent = "";
          try {
            await window.OrderData.request(`/api/departments/${encodeURIComponent(department.id)}`, { method: "DELETE", auth: true });
            if (editingId === department.id) reset();
            await load();
            window.dispatchEvent(new Event("departmentschange"));
          } catch (failure) {
            if (sequence !== loadSequence) return;
            edit.disabled = false;
            remove.disabled = false;
            await load();
            error.textContent = error.textContent ? `${failure.message} ${error.textContent}` : failure.message;
            if (typeof window.showSystemToast === "function") window.showSystemToast(error.textContent, "error");
          }
        });
        actions.append(edit, remove);
        row.append(name, actions);
        list.appendChild(row);
      });
    } catch (failure) {
      status.textContent = "";
      error.textContent = failure.message;
      if (typeof window.showSystemToast === "function") window.showSystemToast(failure.message, "error");
    }
  };
  cancel.addEventListener("click", () => {
    if (changes.confirmDiscard()) reset();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (save.disabled) return;
    save.disabled = true;
    cancel.disabled = true;
    error.textContent = "";
    try {
      const path = editingId ? `/api/departments/${encodeURIComponent(editingId)}` : "/api/departments";
      const defaultDeliveryLocationId = locationInput.value;
      const saved = await window.OrderData.request(path, { method: editingId ? "PATCH" : "POST", auth: true,
        body: JSON.stringify({ name: nameInput.value, color: colorInput.value, defaultDeliveryLocationId }) });
      if (saved?.defaultDeliveryLocationId !== defaultDeliveryLocationId) {
        throw new Error("A API não confirmou o endereço padrão. Atualize a API e verifique o cadastro.");
      }
      reset();
      await load();
      window.dispatchEvent(new Event("departmentschange"));
      if (!error.textContent) notify("Departamento salvo.", "success");
    } catch (failure) {
      error.textContent = failure.message;
      if (typeof window.showSystemToast === "function") window.showSystemToast(failure.message, "error");
    } finally {
      save.disabled = false;
      cancel.disabled = false;
    }
  });
  window.addEventListener("authchange", () => {
    if (!canManage()) {
      panel.hidden = true;
      list.replaceChildren();
    } else {
      load();
    }
  });
  window.addEventListener("cataloglinkschange", load);
  load();
})();
