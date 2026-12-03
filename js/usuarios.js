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
        if (registration.role === "fornecedor") {
          const code = document.createElement("p");
          code.className = "muted";
          code.textContent = `Código do fornecedor: ${registration.supplierCode}`;
          details.appendChild(code);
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
  window.addEventListener("authchange", () => {
    if (!sessionStorage.getItem("kova_token")) {
      list.replaceChildren();
      status.textContent = "Sua sessão terminou. Entre novamente com uma conta de comprador.";
    }
  });
  window.addEventListener("departmentschange", load);
  load();
})();
