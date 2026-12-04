(() => {
  "use strict";
  const panel = document.getElementById("departmentAdminPanel");
  const form = document.getElementById("departmentForm");
  const nameInput = document.getElementById("departmentName");
  const colorInput = document.getElementById("departmentColor");
  const save = document.getElementById("saveDepartment");
  const cancel = document.getElementById("cancelDepartment");
  const list = document.getElementById("departmentList");
  const listPanel = document.getElementById("departmentListPanel");
  const error = document.getElementById("departmentError");
  const status = document.getElementById("departmentStatus");
  let editingId = "";
  const canManage = () => Boolean(sessionStorage.getItem("kova_token")) && ["comprador", "administrador"].includes(sessionStorage.getItem("kova_role"));
  const reset = () => {
    editingId = "";
    form.reset();
    save.textContent = "Adicionar";
    cancel.classList.add("hidden");
  };
  const load = async () => {
    panel.hidden = !canManage();
    if (panel.hidden) {
      list.replaceChildren();
      return;
    }
    error.textContent = "";
    status.textContent = "Carregando departamentos...";
    try {
      const departments = await window.DepartmentData.load();
      list.replaceChildren();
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
          colorBox.style.marginLeft = "8px";
          colorBox.style.border = "1px solid #ccc";
          name.appendChild(colorBox);
        }
        const actions = document.createElement("div");
        actions.className = "registration-actions";
        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "btn btn-secondary btn-small";
        edit.textContent = "Editar";
        edit.addEventListener("click", () => {
          editingId = department.id;
          nameInput.value = department.name;
          colorInput.value = department.color || "#000000";
          save.textContent = "Salvar";
          cancel.classList.remove("hidden");
          nameInput.focus();
        });
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "btn btn-secondary btn-small";
        remove.textContent = "Excluir";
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
            error.textContent = failure.message;
            edit.disabled = false;
            remove.disabled = false;
          }
        });
        actions.append(edit, remove);
        row.append(name, actions);
        list.appendChild(row);
      });
    } catch (failure) {
      status.textContent = "";
      error.textContent = failure.message;
    }
  };
  cancel.addEventListener("click", reset);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    save.disabled = true;
    error.textContent = "";
    try {
      const path = editingId ? `/api/departments/${encodeURIComponent(editingId)}` : "/api/departments";
      await window.OrderData.request(path, { method: editingId ? "PATCH" : "POST", auth: true, body: JSON.stringify({ name: nameInput.value, color: colorInput.value }) });
      reset();
      await load();
      window.dispatchEvent(new Event("departmentschange"));
    } catch (failure) {
      error.textContent = failure.message;
    } finally {
      save.disabled = false;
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
  load();
})();
