(() => {
  "use strict";
  const list = document.getElementById("registrationsList");
  const error = document.getElementById("registrationError");
  const status = document.getElementById("registrationStatus");
  const request = window.OrderData.request;
  const load = async () => {
    list.replaceChildren();
    error.textContent = "";
    if (!sessionStorage.getItem("kova_token")) {
      status.textContent = "Entre com uma conta de administrador para avaliar cadastros.";
      return;
    }
    if (!["comprador", "administrador"].includes(sessionStorage.getItem("kova_role"))) {
      status.textContent = "Somente administradores podem avaliar cadastros.";
      return;
    }
    status.textContent = "Carregando cadastros...";
    try {
      const [registrations, departments] = await Promise.all([
        request("/api/registrations", { auth: true }),
        window.DepartmentData.load()
      ]);
      if (!Array.isArray(registrations)) throw new Error("A API retornou uma lista de cadastros inválida.");
      status.textContent = registrations.length ? "" : "Nenhum cadastro pendente.";
      registrations.forEach((registration) => {
        const row = document.createElement("article");
        row.className = "registration-row";
        const details = document.createElement("div");
        const name = document.createElement("strong");
        name.textContent = registration.displayName;
        const username = document.createElement("p");
        username.className = "muted";
        username.textContent = `Usuário: ${registration.username} · Perfil: ${registration.role === "fornecedor" ? "Fornecedor" : "Solicitador"}`;
        details.append(name, username);
        const accountEmail = document.createElement("p");
        accountEmail.className = "muted";
        accountEmail.textContent = `E-mail da conta: ${registration.email || "não informado"}`;
        details.appendChild(accountEmail);
        if (registration.role === "fornecedor") {
          const code = document.createElement("p");
          code.className = "muted";
          code.textContent = registration.supplierName
            ? `Fornecedor: ${registration.supplierName} · CPF/CNPJ: ${window.OrderData.formatTaxDocument(registration.supplierCnpj)}`
            : `Fornecedor não cadastrado · Código: ${registration.supplierCode}`;
          details.appendChild(code);
          if (registration.supplierContact) {
            const contact = document.createElement("p");
            contact.textContent = `Dados que substituirão os atuais na aprovação: ${window.OrderData.supplierContactSummary(registration.supplierContact)}`;
            details.appendChild(contact);
          }
        }
        let departmentOptions;
        if (registration.role === "solicitador") {
          const field = document.createElement("fieldset");
          field.className = "department-field";
          const legend = document.createElement("legend");
          legend.textContent = "Departamentos";
          departmentOptions = document.createElement("div");
          departmentOptions.className = "department-options";
          window.DepartmentData.renderChoices(departmentOptions, departments, registration.departmentIds || []);
          field.append(legend, departmentOptions);
          if (!departments.length) {
            const empty = document.createElement("p");
            empty.className = "field-hint";
            empty.textContent = "Cadastre um departamento antes de aprovar.";
            field.appendChild(empty);
          }
          details.appendChild(field);
        }
        const actions = document.createElement("div");
        actions.className = "registration-actions";
        for (const [decision, label] of [["approved", "Aprovar"], ["rejected", "Recusar"]]) {
          const button = document.createElement("button");
          button.type = "button";
          button.className = decision === "approved" ? "btn btn-primary btn-small" : "btn btn-secondary btn-small";
          button.textContent = label;
          button.addEventListener("click", async () => {
            const departmentIds = departmentOptions && decision === "approved" ? window.DepartmentData.selected(departmentOptions) : undefined;
            if (departmentIds && !departmentIds.length) {
              error.textContent = "Selecione pelo menos um departamento para aprovar este solicitador.";
              return;
            }
            if (!window.confirm(`${label} o cadastro de ${registration.displayName} (${registration.username})?`)) return;
            actions.querySelectorAll("button").forEach((item) => { item.disabled = true; });
            error.textContent = "";
            try {
              await request(`/api/registrations/${encodeURIComponent(registration.username)}`, {
                method: "PATCH", auth: true, body: JSON.stringify({ decision, ...(departmentIds ? { departmentIds } : {}) })
              });
              await load();
              if (!error.textContent) status.textContent = `Cadastro de ${registration.username} ${decision === "approved" ? "aprovado" : "recusado"}.`;
            } catch (failure) {
              error.textContent = failure.message;
              actions.querySelectorAll("button").forEach((item) => { item.disabled = false; });
            }
          });
          actions.appendChild(button);
        }
        row.append(details, actions);
        list.appendChild(row);
      });
    } catch (failure) {
      status.textContent = "";
      error.textContent = failure.message;
    }
  };
  const usersList = document.getElementById("usersList");
  const usersError = document.getElementById("usersError");
  const usersStatus = document.getElementById("usersStatus");
  const loadUsers = async () => {
    usersList.replaceChildren();
    usersError.textContent = "";
    if (!sessionStorage.getItem("kova_token") || !["comprador", "administrador"].includes(sessionStorage.getItem("kova_role"))) {
      usersStatus.textContent = "Entre com uma conta de comprador para gerenciar e-mails.";
      return;
    }
    usersStatus.textContent = "Carregando usuários...";
    try {
      const [users, departments] = await Promise.all([
        request("/api/users", { auth: true }),
        window.DepartmentData.load()
      ]);
      if (!Array.isArray(users)) throw new Error("A API retornou uma lista de usuários inválida.");
      usersStatus.textContent = users.length ? "" : "Nenhum usuário cadastrado.";
      users.forEach((user) => {
        const row = document.createElement("form");
        row.className = "registration-row";
        const details = document.createElement("div");
        const name = document.createElement("strong");
        name.textContent = `${user.displayName} (${user.username})`;
        const info = document.createElement("p");
        info.className = "muted";
        info.textContent = `Perfil: ${user.role} · Situação: ${user.accountStatus}`;
        const label = document.createElement("label");
        label.textContent = "E-mail da conta";
        const input = document.createElement("input");
        input.type = "email";
        input.value = user.email;
        input.maxLength = 254;
        input.required = true;
        label.appendChild(input);
        const roleField = document.createElement("label");
        roleField.textContent = "Tipo de cadastro";
        const roleSelect = document.createElement("select");
        roleSelect.value = user.role;
        for (const [value, label] of [["solicitador", "Solicitador"], ["comprador", "Comprador"]]) {
          const option = document.createElement("option");
          option.value = value;
          option.textContent = label;
          roleSelect.appendChild(option);
        }
        roleField.appendChild(roleSelect);
        const departmentField = document.createElement("fieldset");
        departmentField.className = "field department-field hidden";
        const departmentLegend = document.createElement("legend");
        departmentLegend.textContent = "Departamentos";
        const departmentHint = document.createElement("p");
        departmentHint.className = "field-hint";
        departmentHint.textContent = "Selecione os departamentos para este solicitador.";
        const departmentOptions = document.createElement("div");
        departmentOptions.className = "department-options";
        departmentField.append(departmentLegend, departmentHint, departmentOptions);
        const restrictedRole = ["administrador", "fornecedor"].includes(user.role) || (user.role === "administrador" && sessionStorage.getItem("kova_role") !== "administrador");
        roleSelect.disabled = restrictedRole;
        if (restrictedRole) roleSelect.title = "Apenas solicitadores e compradores podem ter seu tipo alterado.";
        const updateDepartmentVisibility = () => {
          if (roleSelect.value === "solicitador") {
            departmentField.classList.remove("hidden");
            window.DepartmentData.renderChoices(departmentOptions, departments, user.departmentIds || []);
          } else {
            departmentField.classList.add("hidden");
          }
        };
        roleSelect.addEventListener("change", updateDepartmentVisibility);
        details.append(name, info, label, roleField, departmentField);
        updateDepartmentVisibility();
        const actions = document.createElement("div");
        actions.className = "user-actions";
        const emailButton = document.createElement("button");
        emailButton.className = "btn btn-secondary btn-small";
        emailButton.type = "button";
        emailButton.textContent = "Salvar e-mail";
        const roleButton = document.createElement("button");
        roleButton.className = "btn btn-secondary btn-small";
        roleButton.type = "button";
        roleButton.textContent = "Salvar tipo";
        const restricted = user.role === "administrador" && sessionStorage.getItem("kova_role") !== "administrador";
        input.disabled = restricted;
        emailButton.disabled = restricted;
        if (restricted) emailButton.title = "Somente administradores podem alterar o e-mail de um administrador.";
        emailButton.addEventListener("click", async () => {
          if (!window.confirm(`Alterar o e-mail da conta ${user.username}? Links de redefinição anteriores serão invalidados.`)) return;
          emailButton.disabled = true;
          usersError.textContent = "";
          usersStatus.textContent = "";
          try {
            const result = await request(`/api/users/${encodeURIComponent(user.username)}/email`, {
              method: "PATCH", auth: true, body: JSON.stringify({ email: input.value })
            });
            input.value = result.email;
            usersStatus.textContent = `E-mail de ${user.username} atualizado.`;
          } catch (failure) { usersError.textContent = failure.message; }
          finally { emailButton.disabled = false; }
        });
        roleButton.addEventListener("click", async () => {
          if (roleSelect.value === user.role) {
            usersError.textContent = "Nenhuma alteração foi feita.";
            return;
          }
          if (roleSelect.value === "solicitador") {
            const selectedDepts = window.DepartmentData.selected(departmentOptions);
            if (!selectedDepts || !selectedDepts.length) {
              usersError.textContent = "Selecione pelo menos um departamento para mudar o tipo para solicitador.";
              return;
            }
          }
          if (!window.confirm(`Alterar o tipo de cadastro de ${user.username} para "${roleSelect.options[roleSelect.selectedIndex].text}"?`)) return;
          roleButton.disabled = true;
          usersError.textContent = "";
          usersStatus.textContent = "";
          try {
            const body = { role: roleSelect.value };
            if (roleSelect.value === "solicitador") {
              body.departmentIds = window.DepartmentData.selected(departmentOptions);
            }
            const result = await request(`/api/users/${encodeURIComponent(user.username)}/role`, {
              method: "PATCH", auth: true, body: JSON.stringify(body)
            });
            user.role = result.role;
            info.textContent = `Perfil: ${user.role} · Situação: ${user.accountStatus}`;
            roleSelect.value = result.role;
            usersStatus.textContent = `Tipo de cadastro de ${user.username} atualizado.`;
            await loadUsers();
          } catch (failure) { usersError.textContent = failure.message; }
          finally { roleButton.disabled = false; }
        });
        row.append(details, actions);
        actions.append(emailButton, roleButton);
        usersList.appendChild(row);
      });
    } catch (failure) {
      usersStatus.textContent = "";
      usersError.textContent = failure.message;
    }
  };
  window.addEventListener("authchange", () => {
    if (!sessionStorage.getItem("kova_token")) {
      list.replaceChildren();
      status.textContent = "Sua sessão terminou. Entre novamente com uma conta de comprador.";
    }
    loadUsers();
  });
  window.addEventListener("departmentschange", load);
  load();
  loadUsers();
})();
