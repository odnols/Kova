(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const request = window.OrderData.request;
  let units = [], natures = [], items = [], departments = [], tenders = [], locations = [], registrations = [], suppliers = [];
  let editingTender = "", editingUnit = "", editingNature = "", editingItem = "", editingLocation = "", editingSupplier = "";
  let deletionBlocks = {};
  let representativesSequence = 0;
  let map = null;
  let mapMarker = null;
  let locationSearchId = 0;
  let locationSearchConfirmed = false;
  let locationCepReady = false;
  let locationCepChanged = false;
  let locationManualRequired = false;
  let locationSaving = false;
  let loadSequence = 0;
  let activeTab = "tenders";
  let tenderFilter = "all";
  let ataExpirations = new Map();
  let selectedItems = new Set();
  let showMissingDataOnly = false;
  const tenderAllocationSyncers = new WeakMap();
  const formChanges = {
    tender: window.FormChanges($("tenderForm"), () => ({
      departments: [...$("tenderDepartments").children]
        .filter((button) => button.dataset.selected === "true")
        .map((button) => button.dataset.departmentId).sort(),
      allocations: [...$("tenderItems").children].map((section) =>
        [...section.querySelectorAll(".tender-allocation")]
          .filter((input) => input.value)
          .map((input) => [input.dataset.departmentId, input.value]).sort())
    }), (field) => field.classList.contains("tender-allocation")),
    unit: window.FormChanges($("unitForm")),
    nature: window.FormChanges($("natureForm")),
    item: window.FormChanges($("itemForm")),
    location: window.FormChanges($("locationForm")),
    supplier: window.FormChanges($("supplierForm"))
  };
  const option = (value, label) => new Option(label, value);
  const notify = (message, type, fallback) => {
    if (typeof window.showSystemToast === "function") window.showSystemToast(message, type);
    else $(fallback).textContent = message;
  };
  const showError = (error) => { notify(error.message, "error", "catalogError"); };
  const showSuccess = (message) => { notify(message, "success", "catalogStatus"); };
  const showUserError = (error) => {
    $("userError").textContent = error.message;
    if (typeof window.showSystemToast === "function") window.showSystemToast(error.message, "error");
  };
  const setDeleteAvailability = (button, type, id) => {
    const reason = deletionBlocks[type][id];
    button.disabled = Boolean(reason);
    if (reason) {
      button.title = reason;
      button.setAttribute("aria-label", `Excluir indisponível: ${reason}`);
    }
  };
  const handleDeleteFailure = async (error, edit, remove) => {
    edit.disabled = remove.disabled = false;
    try {
      await load();
      showError(error);
    } catch (refreshError) {
      showError(new Error(`${error.message} Não foi possível atualizar os vínculos: ${refreshError.message}`));
    }
  };
  const recent = (entries) => entries.slice(0, 10);
  const hasIncompleteData = (item) => {
    return !item.name || !item.itemType || !item.unitId || !item.unit;
  };
  const localDate = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };
  const tenderExpirationInfo = (today, expiresOn, items) => {
    if (!expiresOn) return { label: "Sem data de expiração informada", tone: "" };
    if (expiresOn <= today) {
      const label = !items.length ? "Sem itens cadastrados" : items.every((item) => !item.supplierId) ? "Fracassado" : "Expirado";
      return { label, tone: "expired" };
    }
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
    selectedItems.clear();
    updateBulkEditUI();
    document.querySelectorAll("[data-tab]").forEach((button) => {
      button.setAttribute("aria-current", button.dataset.tab === name ? "page" : "false");
      $(`tab-${button.dataset.tab}`).hidden = button.dataset.tab !== name;
    });
  };
  
  const updateBulkEditUI = () => {
    if (!$("bulkEditToolbar")) return;
    const count = selectedItems.size;
    if (count === 0) {
      $("bulkEditToolbar").hidden = true;
      selectedItems.clear();
      $("bulkTypeSelector").value = "";
      $("bulkNatureSelector").value = "";
      $("bulkUnitSelector").value = "";
      $("bulkEditApplyBtn").disabled = true;
    } else {
      $("bulkEditToolbar").hidden = false;
      $("bulkEditCount").textContent = `${count} selecionado${count !== 1 ? "s" : ""}`;
    }
    document.querySelectorAll(".item-checkbox").forEach((cb) => {
      cb.checked = selectedItems.has(cb.dataset.itemId);
    });
  };
  
  document.querySelectorAll("[data-tab]").forEach((button) => button.addEventListener("click", () => showTab(button.dataset.tab)));
  const tenderPanes = [
    { name: "general", tab: "tenderGeneralTab", pane: "tenderGeneralPane" },
    { name: "departments", tab: "tenderDepartmentsTab", pane: "tenderDepartmentsPane" },
    { name: "items", tab: "tenderItemsTab", pane: "tenderItemsPane" },
    { name: "atas", tab: "tenderAtasTab", pane: "tenderAtasPane" }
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

  const renderTenderAtas = () => {
    const container = $("tenderAtas");
    [...container.children].forEach((row) => {
      ataExpirations.set(row.dataset.supplierId, row.querySelector(".tender-ata-date").value);
    });
    const supplierIds = [...new Set([...$("tenderItems").children]
      .map((section) => section.querySelector(".tender-supplier").dataset.id)
      .filter(Boolean))];
    container.replaceChildren();
    $("tenderAtasEmpty").hidden = supplierIds.length > 0;
    supplierIds.forEach((supplierId) => {
      const supplier = suppliers.find((entry) => entry.id === supplierId);
      if (!supplier) {
        showError(new Error("Não foi possível carregar uma empresa vinculada ao pregão."));
        return;
      }
      const row = document.createElement("div");
      row.className = "tender-ata-row";
      row.dataset.supplierId = supplierId;
      const company = document.createElement("div");
      company.className = "tender-ata-company";
      const name = document.createElement("strong");
      name.textContent = supplier.name;
      company.appendChild(name);
      if (supplier.cnpj) {
        const cnpj = document.createElement("span");
        cnpj.className = "muted small";
        cnpj.textContent = window.OrderData.formatTaxDocument(supplier.cnpj);
        company.appendChild(cnpj);
      }
      const label = document.createElement("label");
      label.className = "field tender-ata-expiration";
      label.textContent = "Data de expiração da ATA";
      const input = document.createElement("input");
      input.type = "date";
      input.className = "tender-ata-date";
      input.value = ataExpirations.get(supplierId) || "";
      input.addEventListener("input", () => ataExpirations.set(supplierId, input.value));
      label.appendChild(input);
      row.append(company, label);
      container.appendChild(row);
    });
  };

  // Verificar parâmetro ?tab na URL
  const urlParams = new URLSearchParams(window.location.search);
  const tabParam = urlParams.get("tab");
  if (tabParam) showTab(tabParam);
  else showTab("tenders");

  $("searchCatalog").addEventListener("input", () => updateSearch());
  
  $("toggleMissingDataFilter").addEventListener("click", () => {
    showMissingDataOnly = !showMissingDataOnly;
    $("toggleMissingDataFilter").classList.toggle("active", showMissingDataOnly);
    render();
  });
  
  $("bulkTypeSelector").addEventListener("change", (e) => {
    updateBulkEditApplyButton();
  });
  
  $("bulkNatureSelector").addEventListener("change", (e) => {
    updateBulkEditApplyButton();
  });
  
  $("bulkUnitSelector").addEventListener("change", (e) => {
    updateBulkEditApplyButton();
  });
  
  const updateBulkEditApplyButton = () => {
    const hasType = $("bulkTypeSelector").value;
    const hasNature = $("bulkNatureSelector").value;
    const hasUnit = $("bulkUnitSelector").value;
    if ((hasType || hasNature || hasUnit) && selectedItems.size > 0) {
      $("bulkEditApplyBtn").disabled = false;
    } else {
      $("bulkEditApplyBtn").disabled = true;
    }
  };
  
  $("bulkEditApplyBtn").addEventListener("click", async () => {
    const newType = $("bulkTypeSelector").value;
    const newNature = $("bulkNatureSelector").value;
    const newUnit = $("bulkUnitSelector").value;
    
    if ((!newType && !newNature && !newUnit) || selectedItems.size === 0) return;
    
    const changes = [];
    if (newType) changes.push(`tipo para "${newType}"`);
    if (newNature) {
      const nature = natures.find(n => n.id === newNature);
      changes.push(`natureza para "${nature?.name}"`);
    }
    if (newUnit) {
      const unit = units.find(u => u.id === newUnit);
      changes.push(`unidade para "${unit?.name}"`);
    }
    
    if (!confirm(`Alterar ${changes.join(", ")} de ${selectedItems.size} ite${selectedItems.size === 1 ? "m" : "ns"}?`)) return;
    
    $("bulkEditApplyBtn").disabled = true;
    $("catalogError").textContent = "";
    
    try {
      const updateData = {};
      if (newType) updateData.itemType = newType;
      if (newNature) updateData.natureId = newNature;
      if (newUnit) updateData.unitId = newUnit;

      await Promise.all(Array.from(selectedItems).map((itemId) =>
        request(`/api/catalog-items/${encodeURIComponent(itemId)}`, {
          auth: true,
          method: "PATCH",
          body: JSON.stringify(updateData)
        })
      ));
      selectedItems.clear();
      $("bulkTypeSelector").value = "";
      $("bulkNatureSelector").value = "";
      $("bulkUnitSelector").value = "";
      await load();
      showSuccess("Itens alterados com sucesso.");
    } catch (error) {
      showError(error);
      $("bulkEditApplyBtn").disabled = false;
    }
  });
  
  $("bulkEditCancelBtn").addEventListener("click", () => {
    selectedItems.clear();
    $("bulkTypeSelector").value = "";
    $("bulkNatureSelector").value = "";
    $("bulkUnitSelector").value = "";
    updateBulkEditUI();
    render();
  });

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
    map.setView([lat, lon], 18);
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
    window.OrderData.bindUnitPriceInput(price.children[0]);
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
      renderTenderAtas();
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
    remove.addEventListener("click", () => {
      section.remove();
      renderTenderAtas();
    });
    const fields = document.createElement("div");
    fields.className = "tender-item-fields";
    fields.append(lot, number, product.container, brand, totalLabel, price, supplier.container);
    section.append(fields, allocations, remove);
    $("tenderItems").appendChild(section);
    renderTenderAtas();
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
    ataExpirations.clear();
    $("tenderForm").reset();
    $("tenderLimitsByDepartment").checked = false;
    renderTenderDepartments();
    $("tenderItems").replaceChildren();
    $("tenderAtas").replaceChildren();
    showTenderPane("general");
    addTenderItem();
    formChanges.tender.mark();
  };

  const resetUnit = () => {
    editingUnit = "";
    $("unitForm").reset();
    $("unitForm").style.borderTop = "";
    $("saveUnit").textContent = "Adicionar";
    formChanges.unit.mark();
  };

  const resetNature = () => {
    editingNature = "";
    $("natureForm").reset();
    $("saveNature").textContent = "Adicionar";
    formChanges.nature.mark();
  };

  const resetItem = () => {
    editingItem = "";
    $("itemForm").reset();
    $("itemForm").style.borderTop = "";
    $("saveItem").textContent = "Adicionar";
    formChanges.item.mark();
  };

  const resetLocation = () => {
    editingLocation = "";
    resetLocationCep();
    locationCepReady = false;
    locationCepChanged = false;
    locationManualRequired = false;
    $("locationForm").reset();
    $("locationForm").style.borderTop = "";
    $("confirmLocationBtn").textContent = "Confirmar e Adicionar";
    invalidateLocationSearch();
    formChanges.location.mark();
  };

  const editSupplier = (supplier) => {
    resetSupplierCep();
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
    formChanges.supplier.mark();
    $("supplierName").focus();
  };

  const editUnit = (unit) => {
    editingUnit = unit.id;
    $("unitName").value = unit.name;
    $("unitAbbreviation").value = unit.abbreviation || "";
    $("saveUnit").textContent = "Salvar";
    $("unitForm").style.borderTop = "2px solid #315ee8";
    formChanges.unit.mark();
    $("unitName").focus();
  };

  const editItem = (item) => {
    editingItem = item.id;
    $("itemName").value = item.name;
    $("itemDescription").value = item.description || "";
    $("itemType").value = item.itemType || "";
    $("itemUnit").value = item.unitId;
    $("itemNature").value = item.natureId || "";
    $("saveItem").textContent = "Salvar";
    $("itemForm").style.borderTop = "2px solid #315ee8";
    formChanges.item.mark();
    $("itemName").focus();
  };

  const editNature = (nature) => {
    editingNature = nature.id;
    $("natureName").value = nature.name;
    $("natureEmoji").value = nature.emoji || "";
    $("saveNature").textContent = "Salvar";
    formChanges.nature.mark();
    $("natureName").focus();
  };

  const editLocation = (location) => {
    if (locationSaving) return;
    editingLocation = location.id;
    resetLocationCep();
    locationCepReady = false;
    locationCepChanged = false;
    locationManualRequired = false;
    invalidateLocationSearch();
    $("locationName").value = location.name;
    const descParts = location.description.match(/CEP: ([\d-]+), Nº (\d+)(?: - (.+))?/);
    $("locationCEP").value = descParts ? descParts[1] : "";
    $("locationNumber").value = descParts ? descParts[2] : "";
    const savedAddress = descParts?.[3] || "";
    const complementMatch = /^(?:(.*), )?Complemento: (.*)$/.exec(savedAddress);
    $("locationAddress").value = complementMatch ? (complementMatch[1] || "") : savedAddress;
    $("locationComplement").value = complementMatch ? complementMatch[2] : "";
    $("confirmLocationBtn").textContent = "Salvar alterações";
    $("locationForm").style.borderTop = "2px solid #315ee8";
    formChanges.location.mark();
    $("locationName").focus();
  };

  const editTender = (tender) => {
    editingTender = tender.id;
    ataExpirations = new Map((tender.atas || []).map((ata) => [ata.supplierId, ata.expiresOn || ""]));
    $("tenderName").value = tender.name;
    $("tenderNumber").value = tender.number || "";
    $("tenderExpiresOn").value = tender.expiresOn || "";
    $("tenderLimitsByDepartment").checked = tender.limitsByDepartment === true;
    renderTenderDepartments(tender.departmentIds || [], true);
    $("tenderItems").replaceChildren();
    $("tenderAtas").replaceChildren();
    tender.items.forEach(addTenderItem);
    renderTenderAtas();
    showTenderPane("general");
    formChanges.tender.mark();
    $("tenderName").focus();
  };

  const showRepresentatives = async (supplier) => {
    const sequence = ++representativesSequence;
    $("supplierRepresentativesTitle").textContent = `Representantes de ${supplier.name}`;
    $("supplierRepresentativesList").replaceChildren();
    $("supplierRepresentativesStatus").textContent = "Carregando representantes...";
    if (!$("supplierRepresentativesDialog").open) $("supplierRepresentativesDialog").showModal();
    try {
      const users = await request(`/api/suppliers/${encodeURIComponent(supplier.id)}/representatives`, { auth: true });
      if (sequence !== representativesSequence) return;
      if (!Array.isArray(users) || users.some((user) => !user || typeof user.username !== "string" || typeof user.displayName !== "string")) {
        throw new Error("A API retornou uma lista de representantes inválida.");
      }
      $("supplierRepresentativesStatus").textContent = users.length ? "" : "Nenhum representante aprovado vinculado.";
      users.forEach((user) => {
        const row = document.createElement("p");
        row.textContent = `${user.displayName} (${user.username})`;
        $("supplierRepresentativesList").appendChild(row);
      });
    } catch (error) {
      if (sequence === representativesSequence) $("supplierRepresentativesStatus").textContent = error.message;
    }
  };
  $("closeSupplierRepresentatives").addEventListener("click", () => $("supplierRepresentativesDialog").close());
  $("supplierRepresentativesDialog").addEventListener("close", () => { representativesSequence++; });

  const renderTenderList = () => {
    $("tenderList").replaceChildren();
    const today = localDate();
    const filtered = tenders.filter((tender) => {
      const tone = tenderExpirationInfo(today, tender.expiresOn, tender.items).tone;
      return tenderFilter === "closed" ? tone === "expired" :
        tenderFilter === "soon" ? tone === "warning" || tone === "overdue" : tone !== "expired";
    });
    $("registeredTendersStatus").textContent = filtered.length ? "" : "Nenhuma licitação encontrada neste filtro.";
    recent(filtered).forEach((tender) => {
      const row = document.createElement("div");
      row.className = "registration-row tender-registration-row";
      const content = document.createElement("div");
      content.className = "tender-registration-content";
      const title = document.createElement("strong");
      title.textContent = `${tender.name} (${tender.items.length} ite${tender.items.length === 1 ? "m" : "ns"})${tender.incompleta ? " — aguardando limites dos departamentos" : ""}`;
      const number = document.createElement("span");
      number.className = "muted small";
      number.textContent = `Número: ${tender.number || "Não informado"}`;
      const expirationInfo = tenderExpirationInfo(today, tender.expiresOn, tender.items);
      const expiration = document.createElement("span");
      expiration.className = `deadline-pill${expirationInfo.tone ? ` ${expirationInfo.tone}` : ""}`;
      expiration.textContent = expirationInfo.label;
      content.append(title, number, expiration);
      const actions = document.createElement("div");
      actions.className = "registration-actions tender-registration-actions";
      if (tender.hasOrders === true) {
        const viewOrders = document.createElement("a");
        viewOrders.href = `../pedidos/pedidos.html?tender=${encodeURIComponent(tender.id)}`;
        viewOrders.className = "btn btn-secondary btn-small";
        viewOrders.textContent = "Ver pedidos";
        actions.appendChild(viewOrders);
      }
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "btn btn-secondary btn-small";
      edit.textContent = "Editar";
      edit.addEventListener("click", () => editTender(tender));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-secondary btn-small btn-danger";
      remove.textContent = "Excluir";
      setDeleteAvailability(remove, "tenders", tender.id);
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
          await load().catch(showError);
        }
      });
      actions.append(edit, remove);
      row.append(content, actions);
      $("tenderList").appendChild(row);
    });
  };
  const tenderFilters = [
    { button: $("registeredTendersAll"), value: "all" },
    { button: $("registeredTendersSoon"), value: "soon" },
    { button: $("registeredTendersClosed"), value: "closed" }
  ];
  tenderFilters.forEach(({ button, value }) => button.addEventListener("click", () => {
    tenderFilter = value;
    tenderFilters.forEach((filter) => {
      const active = filter.value === tenderFilter;
      filter.button.classList.toggle("active", active);
      filter.button.setAttribute("aria-pressed", String(active));
    });
    renderTenderList();
  }));
  const render = () => {
    $("supplierListPanel").hidden = !suppliers.length;
    $("supplierList").replaceChildren();
    recent(suppliers).forEach((supplier) => {
      const row = document.createElement("div");
      row.className = "registration-row";
      const content = document.createElement("div");
      content.className = "supplier-registration-details";
      const name = document.createElement("strong");
      name.textContent = supplier.name;
      const documentBadge = document.createElement("span");
      documentBadge.className = "status-pill supplier-document";
      documentBadge.textContent = window.OrderData.formatTaxDocument(supplier.cnpj);
      const badges = document.createElement("div");
      badges.className = "supplier-badges";
      content.append(name, documentBadge, badges);
      if (!supplier.representativeCount) {
        const missing = document.createElement("span");
        missing.className = "status-pill supplier-warning";
        missing.textContent = "Sem representantes";
        badges.appendChild(missing);
      }
      if (!supplier.address || !supplier.phone || !supplier.email) {
        const incomplete = document.createElement("span");
        incomplete.className = "status-pill supplier-warning";
        incomplete.textContent = "Cadastro incompleto";
        badges.appendChild(incomplete);
      }
      const actions = document.createElement("div");
      actions.className = "registration-actions";
      const representatives = document.createElement("button");
      representatives.type = "button";
      representatives.className = "btn btn-secondary btn-small";
      representatives.textContent = "Ver representantes";
      representatives.hidden = supplier.representativeCount === 0;
      representatives.addEventListener("click", () => showRepresentatives(supplier));
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "btn btn-secondary btn-small";
      edit.textContent = "Editar";
      edit.addEventListener("click", () => editSupplier(supplier));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-secondary btn-small btn-danger";
      remove.textContent = "Excluir";
      setDeleteAvailability(remove, "suppliers", supplier.id);
      remove.addEventListener("click", async () => {
        if (!confirm(`Excluir o fornecedor ${supplier.name}?`)) return;
        edit.disabled = remove.disabled = true;
        $("catalogError").textContent = "";
        try {
          await request(`/api/suppliers/${encodeURIComponent(supplier.id)}`, { method: "DELETE", auth: true });
          if (editingSupplier === supplier.id) resetSupplier();
          await load();
        } catch (error) {
          await handleDeleteFailure(error, edit, remove);
        }
      });
      actions.append(representatives, edit, remove);
      row.append(content, actions);
      $("supplierList").appendChild(row);
    });
    $("tenderListPanel").hidden = !tenders.length;
    $("itemListPanel").hidden = !items.length;
    $("unitListPanel").hidden = !units.length;
    $("natureListPanel").hidden = !natures.length;
    $("locationListPanel").hidden = !locations.length;
    const selectedUnit = $("itemUnit").value;
    $("itemUnit").replaceChildren(option("", "Selecione uma unidade"), ...units.map((unit) => option(unit.id, unit.name)));
    $("itemUnit").value = selectedUnit;
    const selectedNature = $("itemNature").value;
    $("itemNature").replaceChildren(option("", "Sem natureza"), ...natures.map((nature) => option(nature.id, window.OrderData.natureLabel(nature))));
    $("itemNature").value = selectedNature;
    
    // Atualizar selects de edição em massa
    $("bulkNatureSelector").replaceChildren(option("", "Mudar natureza para..."), ...natures.map((nature) => option(nature.id, window.OrderData.natureLabel(nature))));
    $("bulkUnitSelector").replaceChildren(option("", "Mudar unidade para..."), ...units.map((unit) => option(unit.id, unit.name)));

    const renderList = (element, items, renderFn) => {
      element.replaceChildren();
      if (!items.length) return;
      recent(items).forEach((item, index) => {
        const row = document.createElement("div");
        row.className = "registration-row";
        const content = document.createElement("div");
        row.appendChild(content);
        const rendered = renderFn(item, row, index);
        if (typeof rendered === "string") content.innerHTML = rendered;
        else content.appendChild(rendered);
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
      edit.addEventListener("click", () => editUnit(unit));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-secondary btn-small btn-danger";
      remove.textContent = "Excluir";
      setDeleteAvailability(remove, "units", unit.id);
      remove.addEventListener("click", async () => {
        if (!confirm(`Excluir a unidade ${unit.name}?`)) return;
        edit.disabled = remove.disabled = true;
        $("catalogError").textContent = "";
        try {
          await request(`/api/units/${encodeURIComponent(unit.id)}`, { method: "DELETE", auth: true });
          if (editingUnit === unit.id) resetUnit();
          await load();
        } catch (error) {
          await handleDeleteFailure(error, edit, remove);
        }
      });
      actions.append(edit, remove);
      row.appendChild(actions);
      return `<strong>${unit.name}${unit.abbreviation ? ` (${unit.abbreviation})` : ""}</strong>`;
    });

    renderList($("natureList"), natures, (nature, row) => {
      const actions = document.createElement("div");
      actions.className = "registration-actions";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "btn btn-secondary btn-small";
      edit.textContent = "Editar";
      edit.addEventListener("click", () => editNature(nature));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-secondary btn-small btn-danger";
      remove.textContent = "Excluir";
      setDeleteAvailability(remove, "natures", nature.id);
      remove.addEventListener("click", async () => {
        if (!confirm(`Excluir a natureza ${nature.name}?`)) return;
        edit.disabled = remove.disabled = true;
        $("catalogError").textContent = "";
        try {
          await request(`/api/item-natures/${encodeURIComponent(nature.id)}`, { method: "DELETE", auth: true });
          if (editingNature === nature.id) resetNature();
          await load();
        } catch (error) {
          await handleDeleteFailure(error, edit, remove);
        }
      });
      actions.append(edit, remove);
      row.appendChild(actions);
      const label = document.createElement("strong");
      label.textContent = window.OrderData.natureLabel(nature);
      return label;
    });

    renderList($("itemList"), items.filter(item => !showMissingDataOnly || hasIncompleteData(item)), (item, row, index) => {
      row.className += " catalog-item-row";
      row.dataset.itemId = item.id;
      
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.className = "item-checkbox";
      checkbox.dataset.itemId = item.id;
      checkbox.checked = selectedItems.has(item.id);
      checkbox.addEventListener("change", () => {
        if (checkbox.checked) selectedItems.add(item.id);
        else selectedItems.delete(item.id);
        updateBulkEditUI();
      });
      row.appendChild(checkbox);
      
      const actions = document.createElement("div");
      actions.className = "registration-actions";
      
      const isIncomplete = hasIncompleteData(item);
      if (isIncomplete) {
        const warningIcon = document.createElement("span");
        warningIcon.className = "incomplete-data-warning";
        warningIcon.title = "Este item possui dados incompletos";
        warningIcon.setAttribute("aria-label", "Aviso: dados incompletos");
        warningIcon.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M1 21h22L12 2 1 21zm12-3h-2v-2h2v2zm0-4h-2v-4h2v4z"/></svg>';
        actions.appendChild(warningIcon);
      }
      
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "btn btn-secondary btn-small";
      edit.textContent = "Editar";
      edit.addEventListener("click", () => editItem(item));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-secondary btn-small btn-danger";
      remove.textContent = "Excluir";
      setDeleteAvailability(remove, "items", item.id);
      remove.addEventListener("click", async () => {
        if (!confirm(`Excluir o item ${item.name}?`)) return;
        edit.disabled = remove.disabled = true;
        $("catalogError").textContent = "";
        try {
          await request(`/api/catalog-items/${encodeURIComponent(item.id)}`, { method: "DELETE", auth: true });
          if (editingItem === item.id) resetItem();
          await load();
        } catch (error) {
          await handleDeleteFailure(error, edit, remove);
        }
      });
      actions.append(edit, remove);
      row.appendChild(actions);
      const summary = document.createElement("div");
      summary.className = "catalog-item-summary";
      const name = document.createElement("strong");
      name.className = "catalog-item-name";
      const characters = Array.from(String(item.name || "").replace(/\s+/g, " ").trim());
      name.textContent = characters.length > 30 ? `${characters.slice(0, 50).join("")}...` : characters.join("");
      const nature = natures.find((entry) => entry.id === item.natureId);
      if (nature?.emoji) {
        const pill = document.createElement("span");
        pill.className = "catalog-item-nature";
        pill.textContent = nature.emoji;
        pill.title = nature.name;
        pill.setAttribute("aria-label", `Natureza: ${nature.name}`);
        summary.appendChild(pill);
      }
      const info = document.createElement("button");
      info.type = "button";
      info.className = "tender-description-info";
      info.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></svg>';
      info.dataset.description = item.description || item.name || "Descrição completa indisponível.";
      info.dataset.unit = item.unit || "";
      info.setAttribute("aria-label", `Descrição completa de ${item.name}`);
      info.setAttribute("aria-describedby", `catalog-item-description-${index}`);
      const infoWrapper = document.createElement("div");
      infoWrapper.className = "catalog-item-info";
      const detail = document.createElement("div");
      detail.id = `catalog-item-description-${index}`;
      detail.className = "catalog-item-detail";
      detail.hidden = true;
      detail.setAttribute("role", "tooltip");
      window.OrderData.renderItemDescription(detail, info.dataset.description, info.dataset.unit);
      infoWrapper.append(info, detail);
      window.OrderData.bindDescriptionTooltip(infoWrapper, detail);
      const unit = document.createElement("span");
      unit.className = "catalog-item-unit";
      unit.textContent = item.unit || "—";
      summary.append(name, infoWrapper, unit);
      return summary;
    });

    renderList($("locationList"), locations, (location, row) => {
      const actions = document.createElement("div");
      actions.className = "registration-actions";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "btn btn-secondary btn-small";
      edit.textContent = "Editar";
      edit.addEventListener("click", () => editLocation(location));
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-secondary btn-small btn-danger";
      remove.textContent = "Excluir";
      setDeleteAvailability(remove, "locations", location.id);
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
          await handleDeleteFailure(error, edit, remove);
        }
      });
      actions.append(edit, remove);
      row.appendChild(actions);
      return `<strong>${location.name}</strong>`;
    });

    $("tenderStatus").textContent = tenders.length ? "" : "Nenhuma licitação cadastrada.";
    renderTenderList();

    $("registrationsPanel").hidden = !registrations.length;
    $("registrationsList").replaceChildren();
    $("userStatus").textContent = "";
    registrations.forEach((registration) => {
      const row = document.createElement("div");
      row.className = "registration-row";
      const name = document.createElement("strong");
      name.textContent = registration.displayName;
      const username = document.createElement("p");
      username.className = "muted";
      username.textContent = `Usuário: ${registration.username} · Perfil: ${registration.role === "fornecedor" ? "Fornecedor" : "Solicitador"} · Situação: `;
      const registrationStatus = document.createElement("span");
      registrationStatus.className = "status-pill";
      registrationStatus.textContent = "Aguardando aprovação";
      username.appendChild(registrationStatus);
      const details = document.createElement("div");
      details.append(name, username);
      if (registration.role === "fornecedor") {
        const code = document.createElement("p");
        code.className = "muted";
        code.textContent = registration.supplierName
          ? `Fornecedor: ${registration.supplierName} · CPF/CNPJ: ${registration.supplierCnpj ? window.OrderData.formatTaxDocument(registration.supplierCnpj) : "Não informado"}`
          : "Fornecedor não cadastrado.";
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
            if (!$("userError").textContent) {
              const message = `Cadastro de ${registration.username} ${decision === "approved" ? "aprovado" : "recusado"}.`;
              notify(message, "success", "userStatus");
            }
          } catch (failure) {
            showUserError(failure);
            actions.querySelectorAll("button").forEach((item) => { item.disabled = false; });
          }
        });
        actions.appendChild(button);
      }
      if (departmentOptions) {
        let initialDepartments = JSON.stringify(window.DepartmentData.selected(departmentOptions).sort());
        const discard = document.createElement("button");
        discard.type = "button";
        discard.className = "btn btn-secondary btn-small";
        discard.textContent = "Descartar alterações";
        discard.addEventListener("click", () => {
          if (initialDepartments !== JSON.stringify(window.DepartmentData.selected(departmentOptions).sort())
              && !window.confirm("Descartar as alterações?")) return;
          window.DepartmentData.renderChoices(departmentOptions, departments);
          initialDepartments = JSON.stringify(window.DepartmentData.selected(departmentOptions).sort());
          $("userError").textContent = "";
        });
        actions.appendChild(discard);
      }
      row.append(details, actions);
      $("registrationsList").appendChild(row);
    });
  };

  const load = async () => {
    const sequence = ++loadSequence;
    const data = await Promise.all([
      request("/api/units", { auth: true }), request("/api/item-natures", { auth: true }), request("/api/catalog-items", { auth: true }),
      window.DepartmentData.load(), request("/api/tenders", { auth: true }), request("/api/delivery-locations", { auth: true }),
      request("/api/registrations", { auth: true }), request("/api/suppliers", { auth: true }),
      request("/api/catalog/deletion-blockers", { auth: true })
    ]);
    if (sequence !== loadSequence) return;
    const blockers = data[8];
    if (!blockers || ["units", "natures", "items", "locations", "tenders", "departments", "suppliers"].some((key) =>
      !blockers[key] || typeof blockers[key] !== "object" || Array.isArray(blockers[key]))) {
      throw new Error("A API retornou informações de vínculos inválidas.");
    }
    [units, natures, items, departments, tenders, locations, registrations, suppliers, deletionBlocks] = data;
    render();
    renderTenderDepartments(selectedTenderDepartments(), Boolean(editingTender), true);
    syncTenderAllocations();
    if ($("searchCatalog").value.trim()) updateSearch();
    window.dispatchEvent(new Event("cataloglinkschange"));
  };

  const send = async (path, method, body) => request(path, { auth: true, method, body: JSON.stringify(body) });
  window.addEventListener("catalogimport", () => { load().catch(showError); });
  window.addEventListener("cataloglinksdirty", () => { load().catch(showError); });

  $("supplierCnpj").addEventListener("input", () => window.OrderData.formatTaxDocumentInput($("supplierCnpj")));
  const resetSupplierCep = window.OrderData.bindCepAddress($("supplierCep"), $("supplierAddress"), $("supplierCepStatus"));

  const resetSupplier = () => {
    resetSupplierCep();
    supplierMapSequence++;
    editingSupplier = "";
    $("supplierForm").reset();
    $("supplierCnpj").readOnly = false;
    $("supplierMapContainer").hidden = true;
    $("supplierStatus").textContent = "";
    formChanges.supplier.mark();
  };
  const discardChanges = (changes, reset) => {
    if (!changes.confirmDiscard()) return;
    reset();
    $("catalogError").textContent = "";
  };
  $("cancelSupplier").addEventListener("click", () => discardChanges(formChanges.supplier, resetSupplier));
  $("supplierForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if ($("cancelSupplier").disabled) return;
    $("cancelSupplier").disabled = true;
    $("catalogError").textContent = "";
    try {
      await send(editingSupplier ? `/api/suppliers/${encodeURIComponent(editingSupplier)}` : "/api/suppliers", editingSupplier ? "PATCH" : "POST", {
        name: $("supplierName").value, cnpj: $("supplierCnpj").value, address: $("supplierAddress").value,
        cep: $("supplierCep").value, number: $("supplierNumber").value, complement: $("supplierComplement").value, observation: $("supplierObservation").value,
        phone: $("supplierPhone").value, email: $("supplierEmail").value
      });
      resetSupplier();
      await load();
      showSuccess("Fornecedor salvo.");
    } catch (error) { showError(error); }
    finally { $("cancelSupplier").disabled = false; }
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
      supplierMap.setView(point, 18);
      if (supplierMarker) supplierMarker.remove();
      supplierMarker = window.L.marker(point).addTo(supplierMap);
    } catch (error) {
      if (sequence === supplierMapSequence) $("supplierStatus").textContent = error.message;
    }
  });

  $("unitForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if ($("cancelUnit").disabled) return;
    $("cancelUnit").disabled = true;
    $("catalogError").textContent = "";
    try {
      await send(editingUnit ? `/api/units/${encodeURIComponent(editingUnit)}` : "/api/units", editingUnit ? "PATCH" : "POST", {
        name: $("unitName").value, abbreviation: $("unitAbbreviation").value,
        description: units.find((unit) => unit.id === editingUnit)?.description || ""
      });
      resetUnit();
      await load();
      showSuccess("Unidade de medida salva.");
    } catch (error) { showError(error); }
    finally { $("cancelUnit").disabled = false; }
  });
  $("cancelUnit").addEventListener("click", () => discardChanges(formChanges.unit, resetUnit));

  $("natureForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if ($("cancelNature").disabled) return;
    $("cancelNature").disabled = true;
    $("catalogError").textContent = "";
    try {
      const emoji = $("natureEmoji").value.trim();
      const saved = await send(editingNature ? `/api/item-natures/${encodeURIComponent(editingNature)}` : "/api/item-natures",
        editingNature ? "PATCH" : "POST", { name: $("natureName").value, emoji });
      if (saved?.emoji !== emoji) throw new Error("A API não confirmou o emoji da natureza. Atualize a API e verifique o cadastro.");
      resetNature();
      await load();
      showSuccess("Natureza de item salva.");
    } catch (error) { showError(error); }
    finally { $("cancelNature").disabled = false; }
  });
  $("cancelNature").addEventListener("click", () => discardChanges(formChanges.nature, resetNature));

  $("itemForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if ($("cancelItem").disabled) return;
    $("cancelItem").disabled = true;
    $("catalogError").textContent = "";
    try {
      const itemType = $("itemType").value;
      if (!["material", "servico", "patrimonio"].includes(itemType)) throw new Error("Selecione o tipo do item.");
      const saved = await send(editingItem ? `/api/catalog-items/${encodeURIComponent(editingItem)}` : "/api/catalog-items", editingItem ? "PATCH" : "POST", {
        name: $("itemName").value,
        abbreviation: items.find((item) => item.id === editingItem)?.abbreviation || $("itemName").value.trim().slice(0, 20),
        description: $("itemDescription").value, unitId: $("itemUnit").value, natureId: $("itemNature").value, itemType
      });
      if (saved?.itemType !== itemType) throw new Error("A API não confirmou o tipo do item. Atualize a API e verifique o cadastro.");
      resetItem();
      await load();
      showSuccess("Item salvo.");
    } catch (error) { showError(error); }
    finally { $("cancelItem").disabled = false; }
  });
  $("cancelItem").addEventListener("click", () => discardChanges(formChanges.item, resetItem));

  $("locationForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if (locationSaving) return;
    $("catalogError").textContent = "";
    if (!editingLocation && !locationSearchConfirmed) {
      showError(new Error("Busque o CEP e confirme o endereço antes de adicionar o local."));
      return;
    }
    if (editingLocation && locationCepChanged && (!locationCepReady || locationManualRequired)) {
      showError(new Error("Aguarde a consulta do CEP ou informe o endereço manualmente."));
      return;
    }
    locationSaving = true;
    const controls = ["locationName", "locationCEP", "locationNumber", "locationAddress", "locationComplement", "searchLocationBtn", "confirmLocationBtn", "cancelLocation"];
    controls.forEach((id) => { $(id).disabled = true; });
    try {
      const address = [$("locationAddress").value, $("locationComplement").value ? `Complemento: ${$("locationComplement").value}` : ""].filter(Boolean).join(", ");
      await send(editingLocation ? `/api/delivery-locations/${encodeURIComponent(editingLocation)}` : "/api/delivery-locations", editingLocation ? "PATCH" : "POST", {
        name: $("locationName").value.trim(),
        description: `CEP: ${$("locationCEP").value}, Nº ${$("locationNumber").value}${address ? ` - ${address}` : ""}`
      });
      resetLocation();
      await load();
      showSuccess("Local de entrega salvo.");
    } catch (error) { showError(error); }
    finally {
      locationSaving = false;
      controls.forEach((id) => { $(id).disabled = false; });
    }
  });
  $("cancelLocation").addEventListener("click", () => { if (!locationSaving) discardChanges(formChanges.location, resetLocation); });

  const showLocationAddress = () => {
    if (!locationCepReady || locationManualRequired || !$("locationAddress").value.trim()) return;
    $("locationAddressDisplay").textContent = [$("locationAddress").value.trim(), $("locationNumber").value.trim(),
      $("locationComplement").value.trim()].filter(Boolean).join(", ");
    $("locationAddressInfo").style.display = "block";
    locationSearchConfirmed = Boolean($("locationNumber").value.trim());
    $("confirmLocationBtn").hidden = !editingLocation && !locationSearchConfirmed;
  };
  const resetLocationCep = window.OrderData.bindCepAddress($("locationCEP"), $("locationAddress"), $("locationCepStatus"), () => {
    locationCepReady = true;
    locationManualRequired = false;
    showLocationAddress();
  }, () => {
    locationCepReady = true;
    locationManualRequired = true;
  });
  $("locationCEP").addEventListener("input", () => {
    locationCepReady = false;
    locationCepChanged = true;
    locationManualRequired = false;
    invalidateLocationSearch();
  });
  ["locationNumber", "locationAddress", "locationComplement"].forEach((id) => {
    $(id).addEventListener("input", () => {
      if (id === "locationAddress" && locationCepReady) locationManualRequired = false;
      invalidateLocationSearch();
      showLocationAddress();
    });
  });

  $("searchLocationBtn").addEventListener("click", async () => {
    if (locationSaving) return;
    $("catalogError").textContent = "";
    resetLocationCep();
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

      const data = await window.OrderData.lookupCep(cleanCEP);
      if (searchId !== locationSearchId) return;

      if ((!locationCepReady || locationManualRequired) && data.logradouro) $("locationAddress").value = window.OrderData.cepAddress(data);
      locationCepReady = true;
      if (data.logradouro) locationManualRequired = false;
      if (!$("locationAddress").value.trim()) {
        $("locationCepStatus").textContent = "CEP sem logradouro. Informe o endereço manualmente.";
        locationManualRequired = true;
        return;
      }
      showLocationAddress();

      try {
        await updateMapPreview(data, number, searchId);
      } catch (error) {
        if (searchId !== locationSearchId) return;
        clearMapPreview();
        $("locationStatus").textContent = `${error.message} É possível confirmar o endereço sem a prévia do mapa.`;
      }
    } catch (error) {
      if (searchId === locationSearchId) {
        locationCepReady = true;
        locationManualRequired = true;
        $("locationCepStatus").textContent = `${error.message} Informe o endereço manualmente.`;
        showError(error);
      }
    }
  });

  $("tenderForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    if ($("cancelTender").disabled) return;
    $("cancelTender").disabled = true;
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
      const atas = [...$("tenderAtas").children].map((row) => ({
        supplierId: row.dataset.supplierId,
        expiresOn: row.querySelector(".tender-ata-date").value
      }));
      const number = $("tenderNumber").value.trim();
      const saved = await send(currentTenderId ? `/api/tenders/${encodeURIComponent(currentTenderId)}` : "/api/tenders", currentTenderId ? "PUT" : "POST", {
        name: $("tenderName").value, number, expiresOn: $("tenderExpiresOn").value,
        limitsByDepartment: $("tenderLimitsByDepartment").checked,
        departmentIds, items: entries, atas
      });
      const savedTenderId = currentTenderId || (typeof saved?.id === "string" ? saved.id : "");
      if (!savedTenderId) throw new Error("A API não retornou o identificador da licitação salva.");
      editingTender = savedTenderId;
      if ((saved?.number || "") !== number) {
        throw new Error("A licitação foi salva, mas a API não confirmou o número do pregão. Atualize a API e confira os dados.");
      }
      const savedDepartmentIds = Array.isArray(saved?.departmentIds) ? saved.departmentIds : departmentIds;
      renderTenderDepartments(savedDepartmentIds, true);
      await load();
      formChanges.tender.mark();
      showSuccess("Licitação salva.");
    } catch (error) { showError(error); }
    finally { $("cancelTender").disabled = false; }
  });

  $("addTenderItem").addEventListener("click", () => addTenderItem());
  $("tenderForm").addEventListener("invalid", (event) => {
    if (event.target.closest("#tenderItemsPane")) showTenderPane("items");
    else if (event.target.closest("#tenderGeneralPane")) showTenderPane("general");
  }, true);
  $("tenderLimitsByDepartment").addEventListener("change", () => {
    $("tenderItems").querySelectorAll(".tender-allocations").forEach((section) => {
      section.hidden = !$("tenderLimitsByDepartment").checked;
      section.querySelectorAll(".tender-allocation").forEach((input) => { input.disabled = section.hidden; });
    });
  });
  $("cancelTender").addEventListener("click", () => {
    discardChanges(formChanges.tender, () => {
      resetTender();
      $("tenderStatus").textContent = "";
    });
  });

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
      if ($("supplierRepresentativesDialog").open) $("supplierRepresentativesDialog").close();
      $("supplierRepresentativesList").replaceChildren();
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
      { title: "Licitações", tab: "tenders", edit: editTender, entries: tenders.filter((t) => matches(t.name)).map((t) => [t.name, "", t]) },
      { title: "Itens", tab: "items", edit: editItem, entries: items.filter((i) => {
        const nature = natures.find((n) => n.id === i.natureId);
        return matches(i.name, i.abbreviation, i.description, i.unit, nature?.name, nature?.emoji);
      }).map((i) => {
        const nature = natures.find((n) => n.id === i.natureId);
        return [[nature?.emoji, i.name].filter(Boolean).join(" "), [i.unit, i.description].filter(Boolean).join(" · "), i];
      }) },
      { title: "Unidades de medida", tab: "units", edit: editUnit, entries: units.filter((u) => matches(u.name, u.abbreviation, u.description)).map((u) => [u.name, u.abbreviation, u]) },
      { title: "Naturezas de itens", tab: "natures", edit: editNature, entries: natures.filter((n) => matches(n.name, n.emoji)).map((n) => [window.OrderData.natureLabel(n), "", n]) },
      { title: "Locais de entrega", tab: "locations", edit: editLocation, entries: locations.filter((l) => matches(l.name, l.description)).map((l) => [l.name, l.description, l]) },
      { title: "Fornecedores", tab: "suppliers", edit: editSupplier, entries: suppliers.filter((s) => matches(s.name, s.cnpj, window.OrderData.formatTaxDocument(s.cnpj))).map((s) => [s.name, window.OrderData.formatTaxDocument(s.cnpj), s]) },
      { title: "Departamentos", tab: "departments", edit: (department) => window.DepartmentAdmin.edit(department), entries: departments.filter((d) => matches(d.name)).map((d) => [d.name, "", d]) },
      { title: "Solicitações de cadastro", tab: "users", entries: registrations.filter((r) => matches(r.displayName, r.username, r.supplierCode, r.supplierName, r.supplierCnpj)).map((r) => [r.displayName, `Usuário: ${r.username}${r.supplierCnpj ? ` · CPF/CNPJ: ${window.OrderData.formatTaxDocument(r.supplierCnpj)}` : ""}`, r]) }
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
      group.entries.forEach(([name, detail, entry]) => {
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
        const action = document.createElement("button");
        action.type = "button";
        action.className = "btn btn-secondary btn-small";
        action.textContent = group.edit ? "Editar" : "Analisar";
        action.addEventListener("click", () => {
          showTab(group.tab);
          if (group.edit) group.edit(entry);
          else $("registrationsList").children[registrations.indexOf(entry)].querySelectorAll("button")[0].focus();
        });
        row.append(content, action);
        section.appendChild(row);
      });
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
    } catch (error) {
      $("catalogAccess").textContent = error.message;
      if (typeof window.showSystemToast === "function") window.showSystemToast(error.message, "error");
    }
  };

  initialize();
})();
