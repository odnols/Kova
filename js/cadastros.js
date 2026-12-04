(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const request = window.OrderData.request;
  let units = [], items = [], departments = [], tenders = [], locations = [], registrations = [];
  let editingTender = "", editingUnit = "", editingItem = "", editingLocation = "";
  let map = null;
  let mapMarker = null;
  let locationSearchId = 0;
  let activeTab = "tenders";
  const option = (value, label) => new Option(label, value);
  const showError = (error) => { $("catalogError").textContent = error.message; };
  const showUserError = (error) => { $("userError").textContent = error.message; };
  
  const showTab = (name) => {
    activeTab = name;
    $("searchCatalog").value = "";
    $("catalogSearchResults").hidden = true;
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

  $("searchCatalog").addEventListener("input", () => updateSearch());

  const initializeMap = () => {
    if (map) return;
    const container = $("locationMap");
    if (!window.L) throw new Error("Não foi possível carregar o mapa.");
    map = window.L.map(container).setView([-23.5505, -46.6333], 13);
    window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors',
      maxZoom: 19
    }).addTo(map);
  };

  const clearMapPreview = () => {
    $("locationMapContainer").style.display = "none";
    if (mapMarker) mapMarker.remove();
    mapMarker = null;
  };

  const invalidateLocationSearch = () => {
    locationSearchId++;
    $("locationAddressInfo").style.display = "none";
    $("locationStatus").textContent = "";
    clearMapPreview();
  };

  const updateMapPreview = async (address, number, searchId) => {
    const addressQuery = [address.logradouro, number, address.bairro, address.localidade, address.uf, address.cep, "Brasil"].filter(Boolean).join(", ");
    const response = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(addressQuery)}&format=json&limit=1`);
    if (!response.ok) throw new Error(`Geocodificação indisponível (HTTP ${response.status}).`);
    const results = await response.json();
    if (searchId !== locationSearchId) return;
    if (!results.length) throw new Error("Endereço não encontrado no mapa.");
    const { lat, lon } = results[0];
    $("locationMapContainer").style.display = "block";
    initializeMap();
    map.invalidateSize();
    map.setView([lat, lon], 16);
    const popup = document.createElement("span");
    popup.textContent = `${address.logradouro}, Nº ${number}`;
    mapMarker = window.L.marker([lat, lon]).addTo(map).bindPopup(popup);
    mapMarker.openPopup();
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
    $("tenderListPanel").hidden = !tenders.length;
    $("itemListPanel").hidden = !items.length;
    $("unitListPanel").hidden = !units.length;
    $("locationListPanel").hidden = !locations.length;
    const selectedUnit = $("itemUnit").value;
    $("itemUnit").replaceChildren(option("", "Selecione uma unidade"), ...units.map((unit) => option(unit.id, unit.name)));
    $("itemUnit").value = selectedUnit;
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
      return `<strong>${item.name} — ${item.unit}</strong>`;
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
        invalidateLocationSearch();
        $("locationName").value = location.name;
        const descParts = location.description.match(/CEP: ([\d-]+), Nº (\d+)(?: - (.+))?/);
        if (descParts) {
          $("locationCEP").value = descParts[1];
          $("locationNumber").value = descParts[2];
          $("locationComplement").value = descParts[3] || "";
        }
        $("locationForm").style.borderTop = "2px solid #315ee8";
        $("locationName").focus();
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
    if ($("searchCatalog").value.trim()) updateSearch();
  };

  const send = async (path, method, body) => request(path, { auth: true, method, body: JSON.stringify(body) });

  $("unitForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("catalogError").textContent = "";
    try {
      await send(editingUnit ? `/api/units/${encodeURIComponent(editingUnit)}` : "/api/units", editingUnit ? "PATCH" : "POST", {
        name: $("unitName").value, abbreviation: $("unitAbbreviation").value,
        description: units.find((unit) => unit.id === editingUnit)?.description || ""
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
        name: $("itemName").value,
        abbreviation: items.find((item) => item.id === editingItem)?.abbreviation || $("itemName").value.trim().slice(0, 20),
        description: $("itemDescription").value, unitId: $("itemUnit").value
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
      await send(editingLocation ? `/api/delivery-locations/${encodeURIComponent(editingLocation)}` : "/api/delivery-locations", editingLocation ? "PATCH" : "POST", {
        name: $("locationName").value.trim(),
        description: `CEP: ${$("locationCEP").value}, Nº ${$("locationNumber").value}${$("locationComplement").value ? ` - ${$("locationComplement").value}` : ''}`
      });
      $("locationForm").reset();
      $("locationForm").style.borderTop = "";
      invalidateLocationSearch();
      editingLocation = "";
      await load();
    } catch (error) { showError(error); }
  });

  ["locationCEP", "locationNumber", "locationComplement"].forEach((id) => {
    $(id).addEventListener("input", invalidateLocationSearch);
  });

  $("searchLocationBtn").addEventListener("click", async () => {
    $("catalogError").textContent = "";
    invalidateLocationSearch();
    const searchId = locationSearchId;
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
      if (!response.ok) throw new Error(`Consulta de CEP indisponível (HTTP ${response.status}).`);
      const data = await response.json();
      if (searchId !== locationSearchId) return;
      
      if (data.erro) {
        showError(new Error("CEP não encontrado"));
        return;
      }

      const complement = data.logradouro + (data.bairro ? `, ${data.bairro}` : '');
      $("locationComplement").value = complement;
      $("locationAddressDisplay").textContent = `${complement}, ${number}, ${data.localidade} - ${data.uf}`;
      $("locationAddressInfo").style.display = "block";
      
      try {
        await updateMapPreview(data, number, searchId);
      } catch (error) {
        if (searchId !== locationSearchId) return;
        clearMapPreview();
        $("locationStatus").textContent = `${error.message} É possível confirmar o endereço sem a prévia do mapa.`;
      }
    } catch (error) {
      if (searchId === locationSearchId) showError(error);
    }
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

  const updateSearch = () => {
    const normalize = (value) => (value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const query = normalize($("searchCatalog").value.trim());
    if (!query) {
      showTab(activeTab);
      return;
    }

    document.querySelectorAll("[data-tab]").forEach((button) => {
      button.setAttribute("aria-current", "false");
      $(`tab-${button.dataset.tab}`).hidden = true;
    });
    const matches = (...values) => values.some((value) => normalize(value).includes(query));
    const groups = [
      { title: "Licitações", tab: "tenders", entries: tenders.filter((t) => matches(t.name)).map((t) => [t.name]) },
      { title: "Itens", tab: "items", entries: items.filter((i) => matches(i.name, i.abbreviation, i.description, i.unit)).map((i) => [i.name, [i.unit, i.description].filter(Boolean).join(" · ")]) },
      { title: "Unidades de medida", tab: "units", entries: units.filter((u) => matches(u.name, u.abbreviation, u.description)).map((u) => [u.name, u.abbreviation]) },
      { title: "Locais de entrega", tab: "locations", entries: locations.filter((l) => matches(l.name, l.description)).map((l) => [l.name, l.description]) },
      { title: "Departamentos", tab: "departments", entries: departments.filter((d) => matches(d.name)).map((d) => [d.name]) },
      { title: "Solicitações de cadastro", tab: "users", entries: registrations.filter((r) => matches(r.displayName, r.username, r.supplierCode)).map((r) => [r.displayName, `Usuário: ${r.username}${r.supplierCode ? ` · Código: ${r.supplierCode}` : ""}`]) }
    ];
    const results = $("catalogSearchResults");
    results.replaceChildren();
    results.hidden = false;
    if (!groups.some((group) => group.entries.length)) {
      const empty = document.createElement("p");
      empty.className = "panel";
      empty.textContent = "Nenhum cadastro encontrado.";
      results.appendChild(empty);
      return;
    }
    groups.filter((group) => group.entries.length).forEach((group) => {
      const section = document.createElement("section");
      section.className = "panel registration-panel";
      const heading = document.createElement("h2");
      heading.textContent = `${group.title} (${group.entries.length})`;
      section.appendChild(heading);
      group.entries.forEach(([name, detail]) => {
        const row = document.createElement("div");
        row.className = "registration-row";
        const content = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = name;
        content.appendChild(title);
        if (detail) {
          const description = document.createElement("p");
          description.className = "muted";
          description.textContent = detail;
          content.appendChild(description);
        }
        row.appendChild(content);
        section.appendChild(row);
      });
      const open = document.createElement("button");
      open.type = "button";
      open.className = "btn btn-secondary btn-small";
      open.textContent = `Abrir ${group.title.toLowerCase()}`;
      open.addEventListener("click", () => showTab(group.tab));
      section.appendChild(open);
      results.appendChild(section);
    });
  };

  const initialize = async () => {
    try {
      const user = await request("/api/me", { auth: true });
      if (sessionStorage.getItem("kova_role") !== user.role) {
        sessionStorage.setItem("kova_role", user.role);
        window.dispatchEvent(new Event("authchange"));
      }
      if (!["comprador", "administrador"].includes(user.role)) throw new Error("Somente compradores e administradores podem gerenciar cadastros.");
      await load();
      resetTender();
      $("catalogAccess").hidden = true;
      $("catalogPanel").hidden = false;
    } catch (error) { $("catalogAccess").textContent = error.message; }
  };

  initialize();
})();
