(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const request = window.OrderData.request;
  let units = [], items = [], departments = [], tenders = [], locations = [], registrations = [], suppliers = [];
  let editingTender = "", editingUnit = "", editingItem = "", editingLocation = "", editingSupplier = "";
  let map = null;
  let mapMarker = null;
  let locationSearchId = 0;
  let locationSearchConfirmed = false;
  let locationSaving = false;
  let loadSequence = 0;
  let activeTab = "tenders";
  const tenderAllocationSyncers = new WeakMap();
  const option = (value, label) => new Option(label, value);
  const showError = (error) => { $("catalogError").textContent = error.message; };
  const showUserError = (error) => { $("userError").textContent = error.message; };
  const recent = (entries) => entries.slice(0, 10);
  const localDate = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };
  const tenderExpirationInfo = (today, expiresOn) => {
    if (!expiresOn) return { label: "Sem data de expiração informada", tone: "" };
    if (expiresOn <= today) return { label: "Expirado", tone: "expired" };
    const start = new Date(`${today}T00:00:00Z`);
    const end = new Date(`${expiresOn}T00:00:00Z`);
    const days = Math.round((end - start) / 86400000);
    if (!Number.isFinite(days)) return { label: "Data de expiração inválida", tone: "" };
    let months = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth();
    if (end.getUTCDate() < start.getUTCDate()) months--;
    const label = months > 0 ? `Expirando em ${months} ${months === 1 ? "mês" : "meses"}`
      : `Expirando em ${days} ${days === 1 ? "dia" : "dias"}`;
    const tone = months < 1 ? "overdue" : months <= 3 ? "warning" : "on-time";
    return { label, tone };
  };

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
  const tenderPanes = [
    { name: "general", tab: "tenderGeneralTab", pane: "tenderGeneralPane" },
    { name: "departments", tab: "tenderDepartmentsTab", pane: "tenderDepartmentsPane" },
    { name: "items", tab: "tenderItemsTab", pane: "tenderItemsPane" }
  ];
  const showTenderPane = (name) => {
    tenderPanes.forEach((entry) => {
      const selected = entry.name === name;
      $(entry.tab).setAttribute("aria-selected", String(selected));
      $(entry.pane).hidden = !selected;
    });
  };
  tenderPanes.forEach((entry) => $(entry.tab).addEventListener("click", () => showTenderPane(entry.name)));
  showTenderPane("general");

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
    locationSearchConfirmed = false;
    $("locationAddressInfo").style.display = "none";
    $("confirmLocationBtn").hidden = !editingLocation;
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

  const searchChoice = (labelText, getValues, selected, onSelect, settings = {}) => {
    const container = document.createElement("div");
    container.className = "field";
    const label = document.createElement("label");
    label.textContent = labelText;
    const input = document.createElement("input");
    input.type = "search";
    input.placeholder = "Digite para pesquisar";
    const matches = document.createElement("div");
    matches.className = "department-options";
    const show = () => {
      input.dataset.id = "";
      matches.replaceChildren();
      const normalize = (value) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
      const query = normalize(input.value.trim());
      if (!query && !settings.showOnFocus) return;
      const candidates = getValues().filter((value) => normalize(value.name).includes(query));
      const results = candidates.slice(0, 20);
      if (!results.length) {
        const empty = document.createElement("p");
        empty.className = "field-hint";
        empty.textContent = settings.showOnFocus && !query
          ? "Nenhum departamento disponível."
          : "Nenhum resultado encontrado.";
        matches.appendChild(empty);
      }
      results.forEach((value) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "btn btn-secondary btn-small";
        button.textContent = value.name;
        button.addEventListener("click", () => {
          input.value = value.name;
          input.dataset.id = value.id;
          matches.replaceChildren();
          if (onSelect) onSelect(value);
          if (settings.clearOnSelect) {
            input.value = "";
            input.dataset.id = "";
            input.focus();
          }
        });
        matches.appendChild(button);
      });
      if (settings.showOnFocus && candidates.length > results.length) {
        const hint = document.createElement("p");
        hint.className = "field-hint";
        hint.textContent = "Mostrando os primeiros 20 departamentos. Digite para filtrar.";
        matches.appendChild(hint);
      }
    };
    input.addEventListener("input", show);
    if (settings.showOnFocus) {
      input.addEventListener("focus", show);
      container.addEventListener("focusout", (event) => {
        if (!container.contains(event.relatedTarget)) matches.replaceChildren();
      });
    }
    if (selected) {
      const value = getValues().find((candidate) => candidate.id === selected);
      if (value) { input.value = value.name; input.dataset.id = value.id; }
    }
    label.appendChild(input);
    container.append(label, matches);
    return { container, input };
  };

  const addTenderItem = (entry = null) => {
    const section = document.createElement("section");
    section.className = "tender-item";
    section.dataset.id = entry ? (entry.id || entry.itemId) : "";
    section.dataset.winnerMode = entry?.winnerMode || "";
    const product = searchChoice("Produto", () => items, entry?.itemId);
    product.input.className = "tender-item-select";
    product.input.required = true;
    const numberField = (labelText, className, value, step) => {
      const label = document.createElement("label");
      label.className = "field";
      label.textContent = labelText;
      const input = document.createElement("input");
      Object.assign(input, { type: "number", min: step === "1" ? "1" : "0", step, required: true, className, value: value == null ? "" : String(value) });
      label.appendChild(input);
      return label;
    };
    const lot = numberField("Lote", "tender-lot", entry?.lot, "1");
    const number = numberField("Item", "tender-number", entry?.number, "1");
    const price = numberField("Valor unitário", "tender-price", entry?.price, "0.01");
    const brand = document.createElement("label");
    brand.className = "field";
    brand.textContent = "Marca";
    const brandInput = document.createElement("input");
    Object.assign(brandInput, { type: "text", required: true, maxLength: 120, className: "tender-brand", value: entry?.brand || "" });
    brand.appendChild(brandInput);
    const updateAwardRequirements = () => {
      const awarded = Boolean(supplier.input.value.trim());
      brandInput.required = awarded;
      price.children[0].required = awarded;
    };
    const supplier = searchChoice("Fornecedor vencedor (deixe vazio para item deserto)", () => suppliers, entry?.supplierId, updateAwardRequirements);
    supplier.container.classList.add("tender-supplier-field");
    supplier.input.className = "tender-supplier";
    supplier.input.addEventListener("input", updateAwardRequirements);
    updateAwardRequirements();
    const totalLabel = document.createElement("label");
    totalLabel.className = "field";
    totalLabel.textContent = "Quantidade";
    const total = document.createElement("input");
    Object.assign(total, { type: "number", min: "1", step: "1", required: true, className: "tender-total", value: entry ? String(entry.total) : "" });
    total.inputMode = "numeric";
    totalLabel.appendChild(total);
    const allocationHeading = document.createElement("p");
    allocationHeading.className = "tender-allocations-heading";
    allocationHeading.textContent = "Limites por departamento";
    const allocationHint = document.createElement("p");
    allocationHint.className = "field-hint";
    allocationHint.textContent = "Os limites são exibidos para os departamentos vinculados ao pregão. Se nenhum estiver vinculado, são exibidos para todos. Limites em branco não serão salvos.";
    const allocationList = document.createElement("div");
    allocationList.className = "tender-allocation-list";
    const allocationEmpty = document.createElement("p");
    allocationEmpty.className = "field-hint";
    allocationEmpty.textContent = "Nenhum departamento disponível.";
    const allocationSummary = document.createElement("p");
    allocationSummary.className = "tender-allocation-summary";
    allocationSummary.setAttribute("aria-live", "polite");
    const allocationAmounts = new Map((entry?.allocations || []).map((allocation) =>
      [allocation.departmentId, String(allocation.limit)]));
    const formatQuantity = (value) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 }).format(value / 1000);
    const updateAllocationSummary = () => {
      allocationEmpty.hidden = allocationList.children.length > 0;
      const allocated = [...allocationList.querySelectorAll(".tender-allocation")]
        .reduce((sum, input) => sum + (input.value ? Math.round(Number(input.value) * 1000) : 0), 0);
      const totalValue = total.value === "" ? NaN : Number(total.value);
      const totalUnits = Math.round(totalValue * 1000);
      const hasTotal = Number.isFinite(totalValue) && totalValue > 0;
      const remaining = totalUnits - allocated;
      allocationSummary.textContent = `Distribuído: ${formatQuantity(allocated)}. ` + (!hasTotal
        ? "Informe a quantidade do item para acompanhar o saldo."
        : remaining < 0
          ? `Limites excedem a quantidade em ${formatQuantity(-remaining)}.`
          : `Ainda não distribuído: ${formatQuantity(remaining)}.`);
      allocationSummary.classList.toggle("is-over-limit", hasTotal && remaining < 0);
    };
    const addAllocation = (department, amount) => {
      if ([...allocationList.children].some((child) => child.dataset.departmentId === department.id)) return;
      const row = document.createElement("div");
      row.className = "tender-allocation-row";
      row.dataset.departmentId = department.id;
      const label = document.createElement("label");
      label.className = "field";
      label.textContent = department.name;
      const input = document.createElement("input");
      Object.assign(input, { type: "number", min: "1", step: "1", inputMode: "numeric", className: "tender-allocation" });
      input.disabled = !$("tenderLimitsByDepartment").checked;
      input.dataset.departmentId = department.id;
      if (amount != null) input.value = String(amount);
      input.addEventListener("input", () => {
        allocationAmounts.set(department.id, input.value);
        updateAllocationSummary();
      });
      label.appendChild(input);
      row.appendChild(label);
      allocationList.appendChild(row);
    };
    const renderAllocationRows = () => {
      [...allocationList.children].forEach((row) =>
        allocationAmounts.set(row.dataset.departmentId, row.querySelector(".tender-allocation").value));
      allocationList.replaceChildren();
      const linkedDepartments = tenderLimitDepartments();
      allocationEmpty.textContent = departments.length ? "Nenhum departamento vinculado a este pregão." : "Nenhum departamento cadastrado.";
      linkedDepartments.forEach((department) => {
        addAllocation(department, allocationAmounts.get(department.id));
      });
      updateAllocationSummary();
    };
    tenderAllocationSyncers.set(section, renderAllocationRows);
    renderAllocationRows();
    total.addEventListener("input", updateAllocationSummary);
    const allocations = document.createElement("div");
    allocations.className = "tender-allocations";
    allocations.hidden = !$("tenderLimitsByDepartment").checked;
    allocations.append(allocationHeading, allocationHint, allocationEmpty, allocationList, allocationSummary);
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn btn-secondary btn-small";
    remove.textContent = "Remover item";
    remove.addEventListener("click", () => section.remove());
    const fields = document.createElement("div");
    fields.className = "tender-item-fields";
    fields.append(lot, number, product.container, brand, totalLabel, price, supplier.container);
    section.append(fields, allocations, remove);
    $("tenderItems").appendChild(section);
  };

  const renderTenderDepartments = (selected = [], saved = false, preserve = false) => {
    const container = $("tenderDepartments");
    const previous = preserve ? new Map([...container.children].map((button) => [button.dataset.departmentId, {
      selected: button.dataset.selected,
      originalSelected: button.dataset.originalSelected,
      saved: button.dataset.saved,
      pending: button.dataset.pending
    }])) : new Map();
    const sortedDepartments = [...departments].sort((first, second) =>
      first.name.localeCompare(second.name, "pt-BR", { sensitivity: "base" }) || first.id.localeCompare(second.id));
    container.replaceChildren(...sortedDepartments.map((department) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "tender-department-chip";
      button.textContent = department.name;
      button.dataset.departmentId = department.id;
      const current = previous.get(department.id);
      button.dataset.selected = current?.selected ?? String(selected.includes(department.id));
      button.dataset.originalSelected = current?.originalSelected ?? button.dataset.selected;
      button.dataset.saved = current?.saved ?? String(saved);
      button.dataset.pending = current?.pending ?? String(button.dataset.selected !== button.dataset.originalSelected);
      button.setAttribute("aria-pressed", button.dataset.selected);
      button.addEventListener("click", () => {
        button.dataset.selected = String(button.dataset.selected !== "true");
        button.dataset.pending = String(button.dataset.selected !== button.dataset.originalSelected);
        button.setAttribute("aria-pressed", button.dataset.selected);
        syncTenderAllocations();
      });
      return button;
    }));
    $("tenderDepartmentsEmpty").hidden = departments.length > 0;
  };
  const selectedTenderDepartments = () => [...$("tenderDepartments").children]
    .filter((button) => button.dataset.selected === "true")
    .map((button) => button.dataset.departmentId);
  const tenderLimitDepartments = () => {
    const selectedIds = selectedTenderDepartments();
    const available = selectedIds.length
      ? selectedIds.map((id) => departments.find((department) => department.id === id)).filter(Boolean)
      : [...departments].sort((first, second) =>
        first.name.localeCompare(second.name, "pt-BR", { sensitivity: "base" }) || first.id.localeCompare(second.id));
    return available;
  };
  const syncTenderAllocations = () => {
    [...$("tenderItems").children].forEach((section) => tenderAllocationSyncers.get(section)?.());
  };

  const resetTender = () => {
    editingTender = "";
    $("tenderForm").reset();
    $("tenderLimitsByDepartment").checked = false;
    renderTenderDepartments();
    $("tenderItems").replaceChildren();
    $("cancelTender").hidden = true;
    showTenderPane("general");
    addTenderItem();
  };

  const resetUnit = () => {
    editingUnit = "";
    $("unitForm").reset();
    $("unitForm").style.borderTop = "";
    $("saveUnit").textContent = "Adicionar";
    $("cancelUnit").hidden = true;
  };

  const resetItem = () => {
    editingItem = "";
    $("itemForm").reset();
    $("itemForm").style.borderTop = "";
    $("saveItem").textContent = "Adicionar";
    $("cancelItem").hidden = true;
  };

  const resetLocation = () => {
    editingLocation = "";
    $("locationForm").reset();
    $("locationForm").style.borderTop = "";
    $("confirmLocationBtn").textContent = "Confirmar e Adicionar";
    $("cancelLocation").hidden = true;
    invalidateLocationSearch();
  };

  const render = () => {
    $("supplierListPanel").hidden = !suppliers.length;
    $("supplierList").replaceChildren();
    recent(suppliers).forEach((supplier) => {
      const row = document.createElement("div");
      row.className = "registration-row";
      const content = document.createElement("div");
      const name = document.createElement("strong");
      name.textContent = `${supplier.name} — ${window.OrderData.formatTaxDocument(supplier.cnpj)}`;
      const status = document.createElement("p");
      status.className = supplier.representativeCount ? "muted" : "error";
      status.textContent = supplier.representativeCount ? `${supplier.representativeCount} representante(s)` : "Sem representante vinculado";
      content.append(name, status);
      if (!supplier.address || !supplier.phone || !supplier.email) {
        const incomplete = document.createElement("p");
        incomplete.className = "error";
        incomplete.textContent = "Cadastro incompleto: informe endereço, telefone e e-mail.";
        content.appendChild(incomplete);
      }
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "btn btn-secondary btn-small";
      edit.textContent = "Editar";
      edit.addEventListener("click", () => {
        supplierMapSequence++;
        $("supplierMapContainer").hidden = true;
        $("supplierStatus").textContent = "";
        editingSupplier = supplier.id;
        $("supplierName").value = supplier.name;
        $("supplierCnpj").value = window.OrderData.formatTaxDocument(supplier.cnpj);
        $("supplierCnpj").readOnly = true;
        $("supplierAddress").value = supplier.address;
        $("supplierCep").value = supplier.cep || "";
        $("supplierNumber").value = supplier.number || "";
        $("supplierComplement").value = supplier.complement || "";
        $("supplierObservation").value = supplier.observation || "";
        $("supplierPhone").value = supplier.phone;
        $("supplierEmail").value = supplier.email;
        $("cancelSupplier").hidden = false;
        $("supplierName").focus();
      });
      row.append(content, edit);
      $("supplierList").appendChild(row);
    });
    $("tenderListPanel").hidden = !tenders.length;
    $("itemListPanel").hidden = !items.length;
    $("unitListPanel").hidden = !units.length;
    $("locationListPanel").hidden = !locations.length;
    const selectedUnit = $("itemUnit").value;
    $("itemUnit").replaceChildren(option("", "Selecione uma unidade"), ...units.map((unit) => option(unit.id, unit.name)));
    $("itemUnit").value = selectedUnit;

    const renderList = (element, items, renderFn) => {
      element.replaceChildren();
      if (!items.length) return;
      recent(items).forEach((item) => {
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
        $("saveUnit").textContent = "Salvar";
        $("cancelUnit").hidden = false;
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
          if (editingUnit === unit.id) resetUnit();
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
        $("saveItem").textContent = "Salvar";
        $("cancelItem").hidden = false;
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
          if (editingItem === item.id) resetItem();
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
        if (locationSaving) return;
        editingLocation = location.id;
        invalidateLocationSearch();
        $("locationName").value = location.name;
        const descParts = location.description.match(/CEP: ([\d-]+), Nº (\d+)(?: - (.+))?/);
        $("locationCEP").value = descParts ? descParts[1] : "";
        $("locationNumber").value = descParts ? descParts[2] : "";
        $("locationComplement").value = descParts ? (descParts[3] || "") : "";
        $("confirmLocationBtn").textContent = "Salvar alterações";
        $("cancelLocation").hidden = false;
        $("locationForm").style.borderTop = "2px solid #315ee8";
        $("locationName").focus();
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-secondary btn-small";
      remove.textContent = "Excluir";
      remove.addEventListener("click", async () => {
        if (locationSaving) return;
        if (!confirm(`Excluir o local ${location.name}?`)) return;
        edit.disabled = remove.disabled = true;
        $("catalogError").textContent = "";
        try {
          await request(`/api/delivery-locations/${encodeURIComponent(location.id)}`, { method: "DELETE", auth: true });
          if (editingLocation === location.id) resetLocation();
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
    const today = localDate();
    recent(tenders).forEach((tender) => {
      const row = document.createElement("div");
      row.className = "registration-row tender-registration-row";
      const content = document.createElement("div");
      content.className = "tender-registration-content";
      const title = document.createElement("strong");
      title.textContent = `${tender.name} (${tender.items.length} itens)${tender.incompleta ? " — aguardando limites dos departamentos" : ""}`;
      const number = document.createElement("span");
      number.className = "muted small";
      number.textContent = `Número: ${tender.number || "Não informado"}`;
      const expirationInfo = tenderExpirationInfo(today, tender.expiresOn);
      const expiration = document.createElement("span");
      expiration.className = `deadline-pill${expirationInfo.tone ? ` ${expirationInfo.tone}` : ""}`;
      expiration.textContent = expirationInfo.label;
      content.append(title, number, expiration);
      const actions = document.createElement("div");
      actions.className = "registration-actions tender-registration-actions";
      const viewOrders = document.createElement("a");
      viewOrders.href = `../pedidos/pedidos.html?tender=${encodeURIComponent(tender.id)}`;
      viewOrders.className = "btn btn-secondary btn-small";
      viewOrders.textContent = "Visão geral";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "btn btn-secondary btn-small";
      edit.textContent = "Editar";
      edit.addEventListener("click", () => {
        editingTender = tender.id;
        $("tenderName").value = tender.name;
        $("tenderExpiresOn").value = tender.expiresOn || "";
        $("tenderLimitsByDepartment").checked = tender.limitsByDepartment === true;
        renderTenderDepartments(tender.departmentIds || [], true);
        $("tenderItems").replaceChildren();
        tender.items.forEach(addTenderItem);
        $("cancelTender").hidden = false;
        showTenderPane("general");
        $("tenderName").focus();
      });
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-secondary btn-small";
      remove.textContent = "Excluir";
      remove.addEventListener("click", async () => {
        if (!confirm(`Excluir a licitação ${tender.name}?`)) return;
        edit.disabled = remove.disabled = true;
        $("catalogError").textContent = "";
        try {
          await request(`/api/tenders/${encodeURIComponent(tender.id)}`, { method: "DELETE", auth: true });
          if (editingTender === tender.id) resetTender();
          await load();
        } catch (error) {
          window.alert(error.message);
          edit.disabled = remove.disabled = false;
        }
      });
      actions.append(viewOrders, edit, remove);
      row.append(content, actions);
      $("tenderList").appendChild(row);
    });

    $("registrationsList").replaceChildren();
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
            window.dispatchEvent(new Event("userschange"));
            if (!$("userError").textContent) $("userStatus").textContent = `Cadastro de ${registration.username} ${decision === "approved" ? "aprovado" : "recusado"}.`;
          } catch (failure) {
            showUserError(failure);
            actions.querySelectorAll("button").forEach((item) => { item.disabled = false; });
          }
        });
        actions.appendChild(button);
      }
      row.append(details, actions);
      $("registrationsList").appendChild(row);
    });
  };

  const load = async () => {
    const sequence = ++loadSequence;
    const data = await Promise.all([
      request("/api/units", { auth: true }), request("/api/catalog-items", { auth: true }),
      window.DepartmentData.load(), request("/api/tenders", { auth: true }), request("/api/delivery-locations", { auth: true }),
      request("/api/registrations", { auth: true }), request("/api/suppliers", { auth: true })
    ]);
    if (sequence !== loadSequence) return;
    [units, items, departments, tenders, locations, registrations, suppliers] = data;
    render();
    renderTenderDepartments(selectedTenderDepartments(), Boolean(editingTender), true);
    syncTenderAllocations();
    if ($("searchCatalog").value.trim()) updateSearch();
  };

  const send = async (path, method, body) => request(path, { auth: true, method, body: JSON.stringify(body) });
  window.addEventListener("catalogimport", () => { load().catch(showError); });

  $("supplierCnpj").addEventListener("input", () => window.OrderData.formatTaxDocumentInput($("supplierCnpj")));

  const resetSupplier = () => {
    supplierMapSequence++;
    editingSupplier = "";
    $("supplierForm").reset();
    $("supplierCnpj").readOnly = false;
    $("cancelSupplier").hidden = true;
    $("supplierMapContainer").hidden = true;
    $("supplierStatus").textContent = "";
  };
  $("cancelSupplier").addEventListener("click", resetSupplier);
  $("supplierForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("catalogError").textContent = "";
    try {
      await send(editingSupplier ? `/api/suppliers/${encodeURIComponent(editingSupplier)}` : "/api/suppliers", editingSupplier ? "PATCH" : "POST", {
        name: $("supplierName").value, cnpj: $("supplierCnpj").value, address: $("supplierAddress").value,
        cep: $("supplierCep").value, number: $("supplierNumber").value, complement: $("supplierComplement").value, observation: $("supplierObservation").value,
        phone: $("supplierPhone").value, email: $("supplierEmail").value
      });
      resetSupplier();
      await load();
    } catch (error) { showError(error); }
  });
  let supplierMap, supplierMarker, supplierMapSequence = 0;
  const invalidateSupplierMap = () => {
    supplierMapSequence++;
    $("supplierMapContainer").hidden = true;
    $("supplierStatus").textContent = "";
  };
  ["supplierAddress", "supplierNumber"].forEach((id) => {
    $(id).addEventListener("input", invalidateSupplierMap);
  });
  $("supplierCep").addEventListener("input", () => {
    invalidateSupplierMap();
    $("supplierCep").value = window.OrderData.formatCep($("supplierCep").value);
  });
  $("supplierMapSearch").addEventListener("click", async () => {
    const sequence = ++supplierMapSequence;
    const address = $("supplierAddress").value.trim();
    const cep = $("supplierCep").value.trim();
    const number = $("supplierNumber").value.trim();
    $("supplierMapContainer").hidden = true;
    $("supplierStatus").textContent = "";
    if (cep && !/^\d{5}-?\d{3}$/.test(cep)) {
      $("supplierStatus").textContent = "Informe um CEP com 8 dígitos.";
      return;
    }
    if (!address && !cep) {
      $("supplierStatus").textContent = "Informe o endereço ou o CEP para visualizar o mapa.";
      return;
    }
    try {
      const query = [address, number, cep, "Brasil"].filter(Boolean).join(", ");
      const response = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1`);
      if (!response.ok) throw new Error(`Geocodificação indisponível (HTTP ${response.status}).`);
      const results = await response.json();
      if (sequence !== supplierMapSequence) return;
      if (!results.length) throw new Error("Endereço não encontrado no mapa.");
      if (!window.L) throw new Error("Não foi possível carregar o mapa.");
      $("supplierMapContainer").hidden = false;
      if (!supplierMap) {
        supplierMap = window.L.map($("supplierMap")).setView([-23.5505, -46.6333], 13);
        window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "© OpenStreetMap contributors", maxZoom: 19
        }).addTo(supplierMap);
      }
      supplierMap.invalidateSize();
      const point = [results[0].lat, results[0].lon];
      supplierMap.setView(point, 16);
      if (supplierMarker) supplierMarker.remove();
      supplierMarker = window.L.marker(point).addTo(supplierMap);
    } catch (error) {
      if (sequence === supplierMapSequence) $("supplierStatus").textContent = error.message;
    }
  });

  $("unitForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("catalogError").textContent = "";
    try {
      await send(editingUnit ? `/api/units/${encodeURIComponent(editingUnit)}` : "/api/units", editingUnit ? "PATCH" : "POST", {
        name: $("unitName").value, abbreviation: $("unitAbbreviation").value,
        description: units.find((unit) => unit.id === editingUnit)?.description || ""
      });
      resetUnit();
      await load();
    } catch (error) { showError(error); }
  });
  $("cancelUnit").addEventListener("click", resetUnit);

  $("itemForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("catalogError").textContent = "";
    try {
      await send(editingItem ? `/api/catalog-items/${encodeURIComponent(editingItem)}` : "/api/catalog-items", editingItem ? "PATCH" : "POST", {
        name: $("itemName").value,
        abbreviation: items.find((item) => item.id === editingItem)?.abbreviation || $("itemName").value.trim().slice(0, 20),
        description: $("itemDescription").value, unitId: $("itemUnit").value
      });
      resetItem();
      await load();
    } catch (error) { showError(error); }
  });
  $("cancelItem").addEventListener("click", resetItem);

  $("locationForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (locationSaving) return;
    $("catalogError").textContent = "";
    if (!editingLocation && !locationSearchConfirmed) {
      showError(new Error("Busque o CEP e confirme o endereço antes de adicionar o local."));
      return;
    }
    locationSaving = true;
    const controls = ["locationName", "locationCEP", "locationNumber", "locationComplement", "searchLocationBtn", "confirmLocationBtn", "cancelLocation"];
    controls.forEach((id) => { $(id).disabled = true; });
    try {
      await send(editingLocation ? `/api/delivery-locations/${encodeURIComponent(editingLocation)}` : "/api/delivery-locations", editingLocation ? "PATCH" : "POST", {
        name: $("locationName").value.trim(),
        description: `CEP: ${$("locationCEP").value}, Nº ${$("locationNumber").value}${$("locationComplement").value ? ` - ${$("locationComplement").value}` : ''}`
      });
      resetLocation();
      await load();
    } catch (error) { showError(error); }
    finally {
      locationSaving = false;
      controls.forEach((id) => { $(id).disabled = false; });
    }
  });
  $("cancelLocation").addEventListener("click", () => { if (!locationSaving) resetLocation(); });

  ["locationCEP", "locationNumber", "locationComplement"].forEach((id) => {
    $(id).addEventListener("input", invalidateLocationSearch);
  });

  $("searchLocationBtn").addEventListener("click", async () => {
    if (locationSaving) return;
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
      locationSearchConfirmed = true;
      $("confirmLocationBtn").hidden = false;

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
    try {
      const sections = [...$("tenderItems").children];
      const entries = sections.map((section) => {
        const supplier = section.querySelector(".tender-supplier");
        if (supplier.value.trim() && !supplier.dataset.id) throw new Error("Selecione um fornecedor cadastrado ou deixe o campo vazio para item deserto.");
        const price = section.querySelector(".tender-price").value;
        const lot = Number(section.querySelector(".tender-lot").value);
        const existingLot = sections.find((other) => other.dataset.winnerMode && other.querySelector(".tender-supplier").dataset.id &&
          Number(other.querySelector(".tender-lot").value) === lot);
        return {
          ...(section.dataset.id ? { id: section.dataset.id } : {}),
          itemId: section.querySelector(".tender-item-select").dataset.id,
          lot,
          number: Number(section.querySelector(".tender-number").value),
          winnerMode: section.dataset.winnerMode || existingLot?.dataset.winnerMode || "item",
          supplierId: supplier.dataset.id || "",
          brand: section.querySelector(".tender-brand").value.trim(),
          price: price === "" ? null : Number(price),
          total: Number(section.querySelector(".tender-total").value),
          allocations: !$("tenderLimitsByDepartment").checked ? [] : [...section.querySelectorAll(".tender-allocation")].filter((input) => input.value).map((input) => ({
            departmentId: input.dataset.departmentId, limit: Number(input.value)
          }))
        };
      });
      const currentTenderId = editingTender;
      const departmentIds = selectedTenderDepartments();
      const saved = await send(currentTenderId ? `/api/tenders/${encodeURIComponent(currentTenderId)}` : "/api/tenders", currentTenderId ? "PUT" : "POST", {
        name: $("tenderName").value, expiresOn: $("tenderExpiresOn").value,
        limitsByDepartment: $("tenderLimitsByDepartment").checked,
        departmentIds, items: entries
      });
      const savedTenderId = currentTenderId || (typeof saved?.id === "string" ? saved.id : "");
      if (!savedTenderId) throw new Error("A API não retornou o identificador da licitação salva.");
      const savedDepartmentIds = Array.isArray(saved?.departmentIds) ? saved.departmentIds : departmentIds;
      editingTender = savedTenderId;
      renderTenderDepartments(savedDepartmentIds, true);
      $("cancelTender").hidden = false;
      await load();
      $("tenderStatus").textContent = "Licitação salva.";
    } catch (error) { showError(error); }
  });

  $("addTenderItem").addEventListener("click", () => addTenderItem());
  $("tenderForm").addEventListener("invalid", (event) => {
    if (event.target.closest("#tenderItemsPane")) showTenderPane("items");
  }, true);
  $("tenderLimitsByDepartment").addEventListener("change", () => {
    $("tenderItems").querySelectorAll(".tender-allocations").forEach((section) => {
      section.hidden = !$("tenderLimitsByDepartment").checked;
      section.querySelectorAll(".tender-allocation").forEach((input) => { input.disabled = section.hidden; });
    });
  });
  $("cancelTender").addEventListener("click", resetTender);

  window.addEventListener("departmentschange", () => {
    load().catch(showError);
  });
  window.addEventListener("focus", () => {
    if (sessionStorage.getItem("kova_token") && !$("catalogPanel").hidden) load().catch(showError);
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
      { title: "Fornecedores", tab: "suppliers", entries: suppliers.filter((s) => matches(s.name, s.cnpj, window.OrderData.formatTaxDocument(s.cnpj))).map((s) => [s.name, window.OrderData.formatTaxDocument(s.cnpj)]) },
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
