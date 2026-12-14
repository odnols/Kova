(() => {
  "use strict";
  const request = window.OrderData.request;
  const usersList = document.getElementById("usersList");
  const usersError = document.getElementById("usersError");
  const usersStatus = document.getElementById("usersStatus");
  const resetRequestsPanel = document.getElementById("passwordResetRequestsPanel");
  const resetRequestsList = document.getElementById("passwordResetRequestsList");
  const resetRequestsError = document.getElementById("passwordResetRequestsError");
  const resetRequestsStatus = document.getElementById("passwordResetRequestsStatus");
  const editPanel = document.getElementById("userEditPanel");
  const editForm = document.getElementById("userEditForm");
  const editTitle = document.getElementById("userEditTitle");
  const editError = document.getElementById("userEditError");
  const displayNameInput = document.getElementById("editUserDisplayName");
  const emailInput = document.getElementById("editUserEmail");
  const roleSelect = document.getElementById("editUserRole");
  const departmentField = document.getElementById("editUserDepartments");
  const departmentOptions = document.getElementById("editUserDepartmentOptions");
  const departmentEmpty = document.getElementById("editUserDepartmentsEmpty");
  const saveButton = document.getElementById("saveUser");
  const cancelButton = document.getElementById("cancelUserEdit");
  let editingUser = null;
  let editingDepartments = [];
  let selectedDepartmentIds = new Set();
  let originalDepartmentIds = new Set();
  const changes = window.FormChanges(editForm,
    () => [...selectedDepartmentIds].sort());

  const reportError = (element, message) => {
    element.textContent = message;
    if (typeof window.showSystemToast === "function") window.showSystemToast(message, "error");
  };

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
    originalDepartmentIds = new Set();
    editForm.reset();
    roleSelect.replaceChildren();
    departmentOptions.replaceChildren();
    departmentEmpty.hidden = true;
    departmentField.classList.add("hidden");
    editPanel.hidden = true;
    editError.textContent = "";
    changes.mark();
  };

  const renderDepartmentChoices = () => {
    const sortedDepartments = [...editingDepartments].sort((first, second) =>
      first.name.localeCompare(second.name, "pt-BR", { sensitivity: "base" }) || first.id.localeCompare(second.id));
    departmentOptions.replaceChildren(...sortedDepartments.map((department) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tender-department-chip";
      button.textContent = department.name;
      button.dataset.departmentId = department.id;
      button.dataset.selected = String(selectedDepartmentIds.has(department.id));
      button.dataset.originalSelected = String(originalDepartmentIds.has(department.id));
      button.dataset.saved = "true";
      button.dataset.pending = String(button.dataset.selected !== button.dataset.originalSelected);
      button.setAttribute("aria-pressed", button.dataset.selected);
      button.addEventListener("click", () => {
        const selected = button.dataset.selected !== "true";
        button.dataset.selected = String(selected);
        button.dataset.pending = String(selected !== originalDepartmentIds.has(department.id));
        button.setAttribute("aria-pressed", String(selected));
        if (selected) selectedDepartmentIds.add(department.id);
        else selectedDepartmentIds.delete(department.id);
      });
      return button;
    }));
    departmentEmpty.hidden = sortedDepartments.length > 0;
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

  const editUser = async (user) => {
    editingUser = user;
    selectedDepartmentIds = new Set(user.departmentIds || []);
    originalDepartmentIds = new Set(user.departmentIds || []);
    editError.textContent = "";
    saveButton.textContent = "Salvar";
    editTitle.textContent = `Editar usuário: ${user.displayName} (${user.username})`;
    displayNameInput.value = user.displayName;
    displayNameInput.disabled = user.role === "administrador" && sessionStorage.getItem("kova_role") !== "administrador";
    emailInput.value = user.email || "";
    emailInput.disabled = user.role === "administrador" && sessionStorage.getItem("kova_role") !== "administrador";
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
    (displayNameInput.disabled ? emailInput : displayNameInput).focus();
  };

  const loadUsers = async () => {
    usersList.replaceChildren();
    usersError.textContent = "";
    resetRequestsPanel.hidden = true;
    resetRequestsList.replaceChildren();
    resetRequestsError.textContent = "";
    if (!sessionStorage.getItem("kova_token") || !["comprador", "administrador"].includes(sessionStorage.getItem("kova_role"))) {
      resetEditor();
      usersStatus.textContent = "Entre com uma conta de comprador para gerenciar usuários.";
      return;
    }
    usersStatus.textContent = "Carregando usuários...";
    resetRequestsPanel.hidden = false;
    resetRequestsStatus.textContent = "Carregando solicitações...";
    try {
      const [users, resetRequests] = await Promise.all([
        request("/api/users", { auth: true }),
        request("/api/password-reset/requests", { auth: true })
      ]);
      if (!Array.isArray(users)) throw new Error("A API retornou uma lista de usuários inválida.");
      if (!Array.isArray(resetRequests)) throw new Error("A API retornou solicitações de senha inválidas.");
      resetRequestsPanel.hidden = resetRequests.length === 0;
      const approvedUsers = users.filter((user) => user.accountStatus === "approved");
      usersStatus.textContent = approvedUsers.length ? "" : "Nenhum usuário aprovado cadastrado.";
      const groups = [
        ["administrador", "Administradores"],
        ["comprador", "Compradores"],
        ["solicitador", "Solicitadores"],
        ["fornecedor", "Fornecedores"],
        [null, "Outros"]
      ];
      for (const [role, label] of groups) {
        const members = approvedUsers.filter((user) => role === null
          ? !groups.some(([knownRole]) => knownRole !== null && knownRole === user.role)
          : user.role === role);
        if (!members.length) continue;
        const group = document.createElement("section");
        group.className = "user-group";
        const heading = document.createElement("h3");
        heading.textContent = label;
        group.appendChild(heading);
        members.forEach((user) => {
          const row = document.createElement("article");
          row.className = "registration-row";
          const details = document.createElement("div");
          const name = document.createElement("strong");
          name.textContent = `${user.displayName} (${user.username})`;
          const info = document.createElement("p");
          info.className = "muted";
          info.append("Perfil: ");
          const rolePill = document.createElement("span");
          rolePill.className = "status-pill user-role";
          rolePill.textContent = roleName(user.role);
          info.append(rolePill, " · Situação: ");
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
            reportError(usersError, failure.message);
          }));
          row.append(details, edit);
          group.appendChild(row);
        });
        usersList.appendChild(group);
      }
      resetRequestsStatus.textContent = resetRequests.length ? "" : "Nenhuma solicitação aguardando análise ou conclusão.";
      resetRequests.forEach((ticket) => {
        const row = document.createElement("article");
        row.className = "registration-row";
        const details = document.createElement("div");
        const name = document.createElement("strong");
        name.textContent = `${ticket.displayName} (${ticket.username})`;
        const email = document.createElement("p");
        email.className = "muted";
        email.textContent = `E-mail: ${ticket.email}`;
        const code = document.createElement("p");
        code.className = "muted";
        code.append("Código a confirmar com o solicitante: ");
        const codeValue = document.createElement("code");
        codeValue.textContent = ticket.code;
        code.appendChild(codeValue);
        const state = document.createElement("p");
        state.className = "muted";
        state.textContent = ticket.status === "approved"
          ? `Aprovada · aguardando o próximo login e a troca de senha. Código válido até ${new Date(ticket.expiresAt).toLocaleString("pt-BR")}.`
          : `Solicitada em ${new Date(ticket.requestedAt).toLocaleString("pt-BR")} · expira ${new Date(ticket.expiresAt).toLocaleString("pt-BR")}.`;
        details.append(name, email, code, state);
        row.appendChild(details);

        if (ticket.status === "pending") {
          const actions = document.createElement("div");
          actions.className = "registration-actions";
          for (const [decision, label] of [["approved", "Aprovar"], ["rejected", "Recusar"]]) {
            const action = document.createElement("button");
            action.type = "button";
            action.className = decision === "approved" ? "btn btn-primary btn-small" : "btn btn-secondary btn-small";
            action.textContent = label;
            action.addEventListener("click", async () => {
              const confirmationCode = decision === "approved"
                ? window.prompt("Peça ao solicitante o código e informe-o aqui para confirmar a identidade.") : "";
              if (decision === "approved" && confirmationCode === null) return;
              const confirmationMessage = decision === "approved"
                ? `Confirme que ${ticket.displayName} informou pessoalmente o código. Aprovar a redefinição?`
                : `Recusar a solicitação de redefinição de ${ticket.displayName}?`;
              if (!window.confirm(confirmationMessage)) return;
              actions.querySelectorAll("button").forEach((button) => { button.disabled = true; });
              resetRequestsError.textContent = "";
              try {
                await request(`/api/password-reset/requests/${encodeURIComponent(ticket.id)}`, {
                  method: "PATCH", auth: true,
                  body: JSON.stringify({ decision, ...(decision === "approved" ? { confirmationCode } : {}) })
                });
                await loadUsers();
              } catch (failure) {
                reportError(resetRequestsError, failure.message);
                actions.querySelectorAll("button").forEach((button) => { button.disabled = false; });
              }
            });
            actions.appendChild(action);
          }
          row.appendChild(actions);
        }
        resetRequestsList.appendChild(row);
      });
    } catch (failure) {
      usersStatus.textContent = "";
      usersError.textContent = failure.message;
      resetRequestsStatus.textContent = "";
      resetRequestsError.textContent = failure.message;
      if (typeof window.showSystemToast === "function") window.showSystemToast(failure.message, "error");
    }
  };

  cancelButton.addEventListener("click", () => {
    if (changes.confirmDiscard()) resetEditor();
  });
  editForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!editingUser) return;
    editError.textContent = "";
    const displayName = displayNameInput.value.trim();
    const nameChanged = !displayNameInput.disabled && displayName !== editingUser.displayName;
    const emailChanged = !emailInput.disabled && emailInput.value !== (editingUser.email || "");
    const roleChanged = !roleSelect.disabled && roleSelect.value !== editingUser.role;
    const departmentsChanged = JSON.stringify([...selectedDepartmentIds].sort()) !==
      JSON.stringify([...originalDepartmentIds].sort());
    if (!nameChanged && !emailChanged && !roleChanged && !departmentsChanged) {
      reportError(editError, "Nenhuma alteração foi feita.");
      return;
    }
    if (nameChanged && (displayName.length < 2 || displayName.length > 120)) {
      reportError(editError, "Informe o nome ou razão social com 2 a 120 caracteres.");
      return;
    }

    let selectedDepartments;
    if (roleSelect.value === "solicitador" && (roleChanged || departmentsChanged)) {
      selectedDepartments = Array.from(selectedDepartmentIds);
      if (!selectedDepartments || !selectedDepartments.length) {
        reportError(editError, "Selecione pelo menos um departamento para o perfil de solicitador.");
        return;
      }
    }

    const changes = [
      ...(nameChanged ? ["o nome"] : []),
      ...(emailChanged ? ["o e-mail"] : []),
      ...(roleChanged ? ["o perfil"] : []),
      ...(departmentsChanged && roleSelect.value === "solicitador" ? ["os departamentos"] : [])
    ];
    if (!window.confirm(`Salvar ${changes.join(" e ")} da conta ${editingUser.username}?`)) return;

    saveButton.disabled = true;
    cancelButton.disabled = true;
    try {
      const body = {};
      if (nameChanged) body.displayName = displayName;
      if (emailChanged) body.email = emailInput.value;
      if (roleChanged) {
        body.role = roleSelect.value;
      }
      if (selectedDepartments) body.departmentIds = selectedDepartments;
      await request(`/api/users/${encodeURIComponent(editingUser.username)}`, {
        method: "PATCH", auth: true, body: JSON.stringify(body)
      });
      const username = editingUser.username;
      resetEditor();
      await loadUsers();
      window.dispatchEvent(new Event("cataloglinksdirty"));
      if (!usersError.textContent) {
        const message = `Alterações de ${username} salvas.`;
        if (typeof window.showSystemToast === "function") window.showSystemToast(message, "success");
        else usersStatus.textContent = message;
      }
    } catch (failure) {
      reportError(editError, failure.message);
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
