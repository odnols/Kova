(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const request = window.OrderData.request;
  let units = [], items = [], departments = [], tenders = [], locations = [], registrations = [];
  let editingTender = "", editingUnit = "", editingItem = "", editingLocation = "";
  let map = null;
  let mapMarker = null;
  const option = (value, label) => new Option(label, value);
  const showError = (error) => { $("catalogError").textContent = error.message; };
  const showUserError = (error) => { $("userError").textContent = error.message; };
  
  const filterBySearch = (query) => {
    const q = query.toLowerCase();
    return {
      units: units.filter((u) => u.name.toLowerCase().includes(q) || u.abbreviation?.toLowerCase().includes(q)),
      items: items.filter((i) => i.name.toLowerCase().includes(q) || i.abbreviation?.toLowerCase().includes(q)),
      tenders: tenders.filter((t) => t.name.toLowerCase().includes(q)),
      departments: departments.filter((d) => d.name.toLowerCase().includes(q)),
      registrations: registrations.filter((r) => r.displayName.toLowerCase().includes(q) || r.username.toLowerCase().includes(q) || r.supplierCode?.toLowerCase?.().includes(q))
    };
  };
  
  const showTab = (name) => {
    document.querySelectorAll("[data-tab]").forEach((button) => {
      button.setAttribute("aria-current", button.dataset.tab === name ? "page" : "false");
      $(`tab-${button.dataset.tab}`).hidden = button.dataset.tab !== name;
    });
  };
  document.querySelectorAll("[data-tab]").forEach((button) => button.addEventListener("click", () => showTab(button.dataset.tab)));
  
  // Verificar parâmetro ?tab na URL
  const urlParams = new URLSearchParams(window.location.search);
  const tabParam = urlParams.get("tab");
  if (tabParam) showTab(tabParam);
  else showTab("tenders");

  $("searchCatalog").addEventListener("input", (e) => {
    const query = e.target.value.trim();
    if (!query) {
      render();
      return;
    }
    const filtered = filterBySearch(query);
    // Renderizar com os dados filtrados
    renderFiltered(filtered);
  });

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

  const initializeMap = () => {
    if (map) return;
    const container = $("locationMap");
    if (!container || !container.offsetParent) return;
    map = L.map(container).setView([-23.5505, -46.6333], 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors',
      maxZoom: 19
    }).addTo(map);
  };

  const updateMapPreview = async (cep, number, complement) => {
    if (!cep || !number) {
      $("locationMapContainer").style.display = "none";
      if (mapMarker) mapMarker.remove();
      mapMarker = null;
      return;
    }
    try {
      const cleanCEP = cep.replace(/\D/g, '');
      const addressQuery = `${complement || ''}, ${number}, ${cleanCEP}, Brasil`;
      const response = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(addressQuery)}&format=json&limit=1`);
      const results = await response.json();
      if (results.length === 0) return;
      const { lat, lon } = results[0];
      $("locationMapContainer").style.display = "block";
      initializeMap();
      map.setView([lat, lon], 16);
      if (mapMarker) mapMarker.remove();
      mapMarker = L.marker([lat, lon]).addTo(map).bindPopup(`${complement}<br/>Nº ${number}`);
      mapMarker.openPopup();
    } catch (error) {
      console.error("Erro ao geocodificar endereço:", error);
    }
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
    editingTender = "";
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

    const renderList = (element, items, renderFn) => {
      element.replaceChildren();
      if (!items.length) return;
      items.forEach((item) => {
        const row = document.createElement("div");
        row.className = "registration-row";
        const content = document.createElement("div");
        row.appendChild(content);
        content.innerHTML = renderFn(item, row);
        element.appendChild(row);
      });
    };

    renderList($("unitList"), units, (unit, row) => {
      const actions = document.createElement("div");
      actions.className = "registration-actions";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "btn btn-secondary btn-small";
      edit.textContent = "Editar";
      edit.addEventListener("click", () => {
        editingUnit = unit.id;
        $("unitName").value = unit.name;
        $("unitAbbreviation").value = unit.abbreviation || "";
        $("unitDescription").value = unit.description || "";
        $("unitForm").style.borderTop = "2px solid #315ee8";
        $("unitName").focus();
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-secondary btn-small";
      remove.textContent = "Excluir";
      remove.addEventListener("click", async () => {
        if (!confirm(`Excluir a unidade ${unit.name}?`)) return;
        edit.disabled = remove.disabled = true;
        $("catalogError").textContent = "";
        try {
          await request(`/api/units/${encodeURIComponent(unit.id)}`, { method: "DELETE", auth: true });
          if (editingUnit === unit.id) editingUnit = "";
          await load();
        } catch (error) {
          showError(error);
          edit.disabled = remove.disabled = false;
        }
      });
      actions.append(edit, remove);
      row.appendChild(actions);
      return `<strong>${unit.name}${unit.abbreviation ? ` (${unit.abbreviation})` : ""}</strong>`;
    });

    renderList($("itemList"), items, (item, row) => {
      const actions = document.createElement("div");
      actions.className = "registration-actions";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "btn btn-secondary btn-small";
      edit.textContent = "Editar";
      edit.addEventListener("click", () => {
        editingItem = item.id;
        $("itemName").value = item.name;
        $("itemAbbreviation").value = item.abbreviation || "";
        $("itemDescription").value = item.description || "";
        $("itemUnit").value = item.unitId;
        $("itemForm").style.borderTop = "2px solid #315ee8";
        $("itemName").focus();
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-secondary btn-small";
      remove.textContent = "Excluir";
      remove.addEventListener("click", async () => {
        if (!confirm(`Excluir o item ${item.name}?`)) return;
        edit.disabled = remove.disabled = true;
        $("catalogError").textContent = "";
        try {
          await request(`/api/catalog-items/${encodeURIComponent(item.id)}`, { method: "DELETE", auth: true });
          if (editingItem === item.id) editingItem = "";
          await load();
        } catch (error) {
          showError(error);
          edit.disabled = remove.disabled = false;
        }
      });
      actions.append(edit, remove);
      row.appendChild(actions);
      return `<strong>${item.name}${item.abbreviation ? ` (${item.abbreviation})` : ""} — ${item.unit}</strong>`;
    });

    renderList($("locationList"), locations, (location, row) => {
      const actions = document.createElement("div");
      actions.className = "registration-actions";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "btn btn-secondary btn-small";
      edit.textContent = "Editar";
      edit.addEventListener("click", () => {
        editingLocation = location.id;
        const descParts = location.description.match(/CEP: ([\d-]+), Nº (\d+)(?: - (.+))?/);
        if (descParts) {
          $("locationCEP").value = descParts[1];
          $("locationNumber").value = descParts[2];
          $("locationComplement").value = descParts[3] || "";
        }
        $("locationForm").style.borderTop = "2px solid #315ee8";
        $("locationCEP").focus();
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-secondary btn-small";
      remove.textContent = "Excluir";
      remove.addEventListener("click", async () => {
        if (!confirm(`Excluir o local ${location.name}?`)) return;
        edit.disabled = remove.disabled = true;
        $("catalogError").textContent = "";
        try {
          await request(`/api/delivery-locations/${encodeURIComponent(location.id)}`, { method: "DELETE", auth: true });
          if (editingLocation === location.id) editingLocation = "";
          await load();
        } catch (error) {
          showError(error);
          edit.disabled = remove.disabled = false;
        }
      });
      actions.append(edit, remove);
      row.appendChild(actions);
      return `<strong>${location.name}</strong>`;
    });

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
        editingTender = tender.id;
        $("tenderName").value = tender.name;
        $("tenderItems").replaceChildren();
        tender.items.forEach(addTenderItem);
        $("cancelTender").hidden = false;
        $("tenderName").focus();
      });
      row.append(title, edit);
      $("tenderList").appendChild(row);
    });

    $("usersList").replaceChildren();
    $("userStatus").textContent = registrations.length ? "" : "Nenhuma solicitação de cadastro pendente.";
    registrations.forEach((registration) => {
      const row = document.createElement("div");
      row.className = "registration-row";
      const name = document.createElement("strong");
      name.textContent = registration.displayName;
      const username = document.createElement("p");
      username.className = "muted";
      username.textContent = `Usuário: ${registration.username} · Perfil: ${registration.role === "fornecedor" ? "Fornecedor" : "Solicitador"}`;
      const details = document.createElement("div");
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
            showUserError(new Error("Selecione pelo menos um departamento para aprovar este solicitador."));
            return;
          }
          if (!window.confirm(`${label} o cadastro de ${registration.displayName} (${registration.username})?`)) return;
          actions.querySelectorAll("button").forEach((item) => { item.disabled = true; });
          $("userError").textContent = "";
          try {
            await request(`/api/registrations/${encodeURIComponent(registration.username)}`, {
              method: "PATCH", auth: true, body: JSON.stringify({ decision, ...(departmentIds ? { departmentIds } : {}) })
            });
            await load();
            if (!$("userError").textContent) $("userStatus").textContent = `Cadastro de ${registration.username} ${decision === "approved" ? "aprovado" : "recusado"}.`;
          } catch (failure) {
            showUserError(failure);
            actions.querySelectorAll("button").forEach((item) => { item.disabled = false; });
          }
        });
        actions.appendChild(button);
      }
      row.append(details, actions);
      $("usersList").appendChild(row);
    });
  };

  const load = async () => {
    [units, items, departments, tenders, locations, registrations] = await Promise.all([
      request("/api/units", { auth: true }), request("/api/catalog-items", { auth: true }),
      window.DepartmentData.load(), request("/api/tenders", { auth: true }), request("/api/delivery-locations", { auth: true }),
      request("/api/registrations", { auth: true })
    ]);
    render();
  };

  const send = async (path, method, body) => request(path, { auth: true, method, body: JSON.stringify(body) });

  $("unitForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("catalogError").textContent = "";
    try {
      await send(editingUnit ? `/api/units/${encodeURIComponent(editingUnit)}` : "/api/units", editingUnit ? "PATCH" : "POST", {
        name: $("unitName").value, abbreviation: $("unitAbbreviation").value, description: $("unitDescription").value
      });
      event.target.reset();
      event.target.style.borderTop = "";
      editingUnit = "";
      await load();
    } catch (error) { showError(error); }
  });

  $("itemForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("catalogError").textContent = "";
    try {
      await send(editingItem ? `/api/catalog-items/${encodeURIComponent(editingItem)}` : "/api/catalog-items", editingItem ? "PATCH" : "POST", {
        name: $("itemName").value, abbreviation: $("itemAbbreviation").value, description: $("itemDescription").value, unitId: $("itemUnit").value
      });
      event.target.reset();
      event.target.style.borderTop = "";
      editingItem = "";
      await load();
    } catch (error) { showError(error); }
  });

  $("locationForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("catalogError").textContent = "";
    try {
      const name = $("locationComplement").value.trim() || $("locationCEP").value;
      await send(editingLocation ? `/api/delivery-locations/${encodeURIComponent(editingLocation)}` : "/api/delivery-locations", editingLocation ? "PATCH" : "POST", {
        name: name, 
        description: `CEP: ${$("locationCEP").value}, Nº ${$("locationNumber").value}${$("locationComplement").value ? ` - ${$("locationComplement").value}` : ''}`
      });
      $("locationForm").reset();
      $("locationForm").style.borderTop = "";
      $("locationAddressInfo").style.display = "none";
      editingLocation = "";
      await load();
    } catch (error) { showError(error); }
  });

  $("searchLocationBtn").addEventListener("click", async () => {
    $("catalogError").textContent = "";
    const cep = $("locationCEP").value.trim();
    const number = $("locationNumber").value.trim();
    
    if (!cep || !number) {
      showError(new Error("Preencha CEP e Número"));
      return;
    }

    try {
      const cleanCEP = cep.replace(/\D/g, '');
      if (cleanCEP.length !== 8) {
        showError(new Error("CEP deve ter 8 dígitos"));
        return;
      }

      const response = await fetch(`https://viacep.com.br/ws/${cleanCEP}/json/`);
      const data = await response.json();
      
      if (data.erro) {
        showError(new Error("CEP não encontrado"));
        return;
      }

      const complement = data.logradouro + (data.bairro ? `, ${data.bairro}` : '');
      $("locationComplement").value = complement;
      $("locationAddressDisplay").textContent = `${complement}, ${number}, ${data.localidade} - ${data.uf}`;
      $("locationAddressInfo").style.display = "block";
      
      await updateMapPreview(cep, number, complement);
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
      await send(editingTender ? `/api/tenders/${encodeURIComponent(editingTender)}` : "/api/tenders", editingTender ? "PUT" : "POST", {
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

  const renderFiltered = (filtered) => {
    // Renderizar com dados filtrados
    $("itemUnit").replaceChildren(option("", "Selecione uma unidade"), ...filtered.units.map((unit) => option(unit.id, unit.name)));
    
    const renderList = (element, items, renderFn) => {
      element.replaceChildren();
      if (!items.length) return;
      items.forEach((item) => {
        const row = document.createElement("div");
        row.className = "registration-row";
        const content = document.createElement("div");
        content.append(renderFn(item));
        row.appendChild(content);
        element.appendChild(row);
      });
    };

    // Renderizar unidades filtradas
    renderList($("unitList"), filtered.units, (unit) => {
      const actions = document.createElement("div");
      actions.className = "registration-actions";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "btn btn-secondary btn-small";
      edit.textContent = "Editar";
      edit.addEventListener("click", () => {
        editingUnit = unit.id;
        $("unitName").value = unit.name;
        $("unitAbbreviation").value = unit.abbreviation || "";
        $("unitDescription").value = unit.description || "";
        $("unitForm").style.borderTop = "2px solid #315ee8";
        $("unitName").focus();
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-secondary btn-small";
      remove.textContent = "Excluir";
      remove.addEventListener("click", async () => {
        if (!confirm(`Excluir a unidade ${unit.name}?`)) return;
        edit.disabled = remove.disabled = true;
        $("catalogError").textContent = "";
        try {
          await request(`/api/units/${encodeURIComponent(unit.id)}`, { method: "DELETE", auth: true });
          if (editingUnit === unit.id) editingUnit = "";
          await load();
        } catch (error) {
          showError(error);
          edit.disabled = remove.disabled = false;
        }
      });
      actions.append(edit, remove);
      const row = document.createElement("div");
      row.appendChild(actions);
      return row.innerHTML ? row : `<strong>${unit.name}${unit.abbreviation ? ` (${unit.abbreviation})` : ""}</strong>`;
    });

    // Renderizar itens filtrados
    renderList($("itemList"), filtered.items, (item) => {
      const actions = document.createElement("div");
      actions.className = "registration-actions";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "btn btn-secondary btn-small";
      edit.textContent = "Editar";
      edit.addEventListener("click", () => {
        editingItem = item.id;
        $("itemName").value = item.name;
        $("itemAbbreviation").value = item.abbreviation || "";
        $("itemDescription").value = item.description || "";
        $("itemUnit").value = item.unitId;
        $("itemForm").style.borderTop = "2px solid #315ee8";
        $("itemName").focus();
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-secondary btn-small";
      remove.textContent = "Excluir";
      remove.addEventListener("click", async () => {
        if (!confirm(`Excluir o item ${item.name}?`)) return;
        edit.disabled = remove.disabled = true;
        $("catalogError").textContent = "";
        try {
          await request(`/api/catalog-items/${encodeURIComponent(item.id)}`, { method: "DELETE", auth: true });
          if (editingItem === item.id) editingItem = "";
          await load();
        } catch (error) {
          showError(error);
          edit.disabled = remove.disabled = false;
        }
      });
      actions.append(edit, remove);
      return `<strong>${item.name}${item.abbreviation ? ` (${item.abbreviation})` : ""} — ${item.unit}</strong>`;
    });

    // Renderizar locais filtrados (simplificado para pesquisa)
    renderList($("locationList"), filtered.departments, (location) => {
      return `<strong>${location.name}</strong>`;
    });

    // Renderizar departamentos filtrados
    renderList($("departmentList"), filtered.departments, (dept) => {
      return `<strong>${dept.name}</strong>`;
    });

    // Renderizar licitações filtradas
    $("tenderList").replaceChildren();
    filtered.tenders.forEach((tender) => {
      const row = document.createElement("div");
      row.className = "registration-row";
      const title = document.createElement("strong");
      title.textContent = `${tender.name} (${tender.items.length} itens)`;
      row.appendChild(title);
      $("tenderList").appendChild(row);
    });

    // Renderizar usuários filtrados
    $("usersList").replaceChildren();
    filtered.registrations.forEach((registration) => {
      const row = document.createElement("div");
      row.className = "registration-row";
      const name = document.createElement("strong");
      name.textContent = registration.displayName;
      const username = document.createElement("p");
      username.className = "muted";
      username.textContent = `Usuário: ${registration.username} · Perfil: ${registration.role === "fornecedor" ? "Fornecedor" : "Solicitador"}`;
      row.append(name, username);
      $("usersList").appendChild(row);
    });
  };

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
