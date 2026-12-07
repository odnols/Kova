(() => {
  "use strict";
  const request = window.OrderData.request;
  const usersList = document.getElementById("usersList");
  const usersError = document.getElementById("usersError");
  const usersStatus = document.getElementById("usersStatus");
  const editPanel = document.getElementById("userEditPanel");
  const editForm = document.getElementById("userEditForm");
  const editTitle = document.getElementById("userEditTitle");
  const editError = document.getElementById("userEditError");
  const emailInput = document.getElementById("editUserEmail");
  const roleSelect = document.getElementById("editUserRole");
  const departmentField = document.getElementById("editUserDepartments");
  const departmentSearch = document.getElementById("editUserDepartmentSearch");
  const departmentStatus = document.getElementById("editUserDepartmentStatus");
  const departmentOptions = document.getElementById("editUserDepartmentOptions");
  const saveButton = document.getElementById("saveUser");
  const cancelButton = document.getElementById("cancelUserEdit");
  let editingUser = null;
  let editingDepartments = [];
  let selectedDepartmentIds = new Set();
  const changes = window.FormChanges(editForm,
    () => [...selectedDepartmentIds].sort(),
    (field) => field.type === "checkbox");

  const roleName = (role) => ({
    solicitador: "Solicitador",
    comprador: "Comprador",
    administrador: "Administrador",
    fornecedor: "Fornecedor"
  }[role] || role);

  const resetEditor = () => {
    editingUser = null;
    editingDepartments = [];
    selectedDepartmentIds = new Set();
    editForm.reset();
    roleSelect.replaceChildren();
    departmentSearch.value = "";
    departmentStatus.textContent = "Digite para pesquisar departamentos.";
    departmentOptions.replaceChildren();
    departmentField.classList.add("hidden");
    editPanel.hidden = true;
    editError.textContent = "";
    changes.mark();
  };

  const normalize = (value) => (value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const updateDepartmentStatus = (query, matchCount) => {
    if (!query) {
      departmentStatus.textContent = selectedDepartmentIds.size
        ? `${selectedDepartmentIds.size} departamento(s) selecionado(s). Digite para pesquisar e alterar a seleção.`
        : "Digite para pesquisar departamentos.";
    } else if (!matchCount) {
      departmentStatus.textContent = "Nenhum departamento encontrado.";
    } else {
      departmentStatus.textContent = `${matchCount} departamento(s) encontrado(s) · ${selectedDepartmentIds.size} selecionado(s).`;
    }
  };
  const renderDepartmentChoices = () => {
    departmentOptions.replaceChildren();
    const query = normalize(departmentSearch.value.trim());
    if (!query) {
      updateDepartmentStatus(query, 0);
      return;
    }

    const matches = editingDepartments.filter((department) => normalize(department.name).includes(query));
    if (!matches.length) {
      updateDepartmentStatus(query, 0);
      return;
    }
    window.DepartmentData.renderChoices(departmentOptions, matches, Array.from(selectedDepartmentIds));
    updateDepartmentStatus(query, matches.length);
  };

  const updateDepartmentVisibility = () => {
    if (roleSelect.value === "solicitador") {
      departmentField.classList.remove("hidden");
      renderDepartmentChoices();
    } else {
      departmentField.classList.add("hidden");
    }
  };
  roleSelect.addEventListener("change", updateDepartmentVisibility);
  departmentSearch.addEventListener("input", renderDepartmentChoices);
  departmentOptions.addEventListener("change", (event) => {
    const input = event.target;
    if (!input || input.type !== "checkbox") return;
    if (input.checked) selectedDepartmentIds.add(input.value);
    else selectedDepartmentIds.delete(input.value);
    const query = normalize(departmentSearch.value.trim());
    const matchCount = editingDepartments.filter((department) => normalize(department.name).includes(query)).length;
    updateDepartmentStatus(query, matchCount);
  });

  const editUser = async (user) => {
    editingUser = user;
    selectedDepartmentIds = new Set(user.departmentIds || []);
    editError.textContent = "";
    saveButton.textContent = "Salvar";
    editTitle.textContent = `Editar usuário: ${user.displayName} (${user.username})`;
    emailInput.value = user.email || "";
    emailInput.disabled = user.role === "administrador" && sessionStorage.getItem("kova_role") !== "administrador";
    departmentSearch.value = "";
    roleSelect.replaceChildren();
    for (const [value, label] of [["solicitador", "Solicitador"], ["comprador", "Comprador"]]) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = label;
      roleSelect.appendChild(option);
    }
    if (!["solicitador", "comprador"].includes(user.role)) {
      const option = document.createElement("option");
      option.value = user.role;
      option.textContent = roleName(user.role);
      roleSelect.appendChild(option);
    }
    roleSelect.value = user.role;
    roleSelect.disabled = ["administrador", "fornecedor"].includes(user.role);
    roleSelect.title = roleSelect.disabled ? "Apenas solicitadores e compradores podem ter seu tipo alterado." : "";

    editingDepartments = await window.DepartmentData.load();
    updateDepartmentVisibility();
    changes.mark();
    editPanel.hidden = false;
    emailInput.focus();
  };

  const loadUsers = async () => {
    usersList.replaceChildren();
    usersError.textContent = "";
    if (!sessionStorage.getItem("kova_token") || !["comprador", "administrador"].includes(sessionStorage.getItem("kova_role"))) {
      resetEditor();
      usersStatus.textContent = "Entre com uma conta de comprador para gerenciar usuários.";
      return;
    }
    usersStatus.textContent = "Carregando usuários...";
    try {
      const users = await request("/api/users", { auth: true });
      if (!Array.isArray(users)) throw new Error("A API retornou uma lista de usuários inválida.");
      const approvedUsers = users.filter((user) => user.accountStatus === "approved");
      usersStatus.textContent = approvedUsers.length ? "" : "Nenhum usuário aprovado cadastrado.";
      approvedUsers.forEach((user) => {
        const row = document.createElement("article");
        row.className = "registration-row";
        const details = document.createElement("div");
        const name = document.createElement("strong");
        name.textContent = `${user.displayName} (${user.username})`;
        const info = document.createElement("p");
        info.className = "muted";
        info.textContent = `Perfil: ${roleName(user.role)} · Situação: `;
        const status = document.createElement("span");
        status.className = "status-pill aprovado";
        status.textContent = "Aprovado";
        info.appendChild(status);
        const email = document.createElement("p");
        email.className = "muted";
        email.textContent = `E-mail da conta: ${user.email || "Não informado"}`;
        details.append(name, info, email);

        const edit = document.createElement("button");
        edit.type = "button";
        edit.className = "btn btn-secondary btn-small";
        edit.textContent = "Editar";
        edit.addEventListener("click", () => editUser(user).catch((failure) => {
            resetEditor();
            usersError.textContent = failure.message;
          }));
        row.append(details, edit);
        usersList.appendChild(row);
      });
    } catch (failure) {
      usersStatus.textContent = "";
      usersError.textContent = failure.message;
    }
  };

  cancelButton.addEventListener("click", () => {
    if (changes.confirmDiscard()) resetEditor();
  });
  editForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!editingUser) return;
    editError.textContent = "";
    const emailChanged = !emailInput.disabled && emailInput.value !== (editingUser.email || "");
    const roleChanged = !roleSelect.disabled && roleSelect.value !== editingUser.role;
    if (!emailChanged && !roleChanged) {
      editError.textContent = "Nenhuma alteração foi feita.";
      return;
    }

    let selectedDepartments;
    if (roleChanged && roleSelect.value === "solicitador") {
      selectedDepartments = Array.from(selectedDepartmentIds);
      if (!selectedDepartments || !selectedDepartments.length) {
        editError.textContent = "Selecione pelo menos um departamento para mudar o tipo para solicitador.";
        return;
      }
    }

    const changes = [
      ...(emailChanged ? ["o e-mail"] : []),
      ...(roleChanged ? ["o perfil"] : [])
    ];
    if (!window.confirm(`Salvar ${changes.join(" e ")} da conta ${editingUser.username}?`)) return;

    saveButton.disabled = true;
    cancelButton.disabled = true;
    try {
      const body = {};
      if (emailChanged) body.email = emailInput.value;
      if (roleChanged) {
        body.role = roleSelect.value;
        if (selectedDepartments) body.departmentIds = selectedDepartments;
      }
      await request(`/api/users/${encodeURIComponent(editingUser.username)}`, {
        method: "PATCH", auth: true, body: JSON.stringify(body)
      });
      const username = editingUser.username;
      resetEditor();
      await loadUsers();
      window.dispatchEvent(new Event("cataloglinksdirty"));
      if (!usersError.textContent) usersStatus.textContent = `Alterações de ${username} salvas.`;
    } catch (failure) {
      editError.textContent = failure.message;
    } finally {
      saveButton.disabled = false;
      cancelButton.disabled = false;
    }
  });

  window.addEventListener("authchange", () => {
    if (!sessionStorage.getItem("kova_token")) resetEditor();
    loadUsers();
  });
  window.addEventListener("departmentschange", loadUsers);
  window.addEventListener("userschange", loadUsers);
  loadUsers();
})();
