(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { money, loadOrders, saveOrder, request, supplierCodeFromDocument, supplierKey, normalizeTaxDocument } = window.OrderData;
  let orders = [];
  const editingId = new URLSearchParams(location.search).get("id");
  let codeGenerationSequence = 0;
  let newComments = [];
  let currentUser;
  let linkedOrder = true;
  let availableItems = [];
  let availabilitySequence = 0;
  let editingOrder = null;
  let deliveryLocations = [];

  const localDate = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };
  const nationalHolidays = (year) => {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k + 700) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const easter = h + l - 7 * m + 114;
    const goodFriday = new Date(0);
    goodFriday.setFullYear(year, Math.floor(easter / 31) - 1, (easter % 31) + 1);
    goodFriday.setDate(goodFriday.getDate() - 2);
    return new Set([
      "01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25",
      `${String(goodFriday.getMonth() + 1).padStart(2, "0")}-${String(goodFriday.getDate()).padStart(2, "0")}`
    ]);
  };
  const estimateDeadline = (dateValue) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) return "";
    const [year, month, day] = dateValue.split("-").map(Number);
    const date = new Date(0);
    date.setHours(12, 0, 0, 0);
    date.setFullYear(year, month - 1, day);
    const holidays = new Map();
    let businessDays = 0;
    while (businessDays < 7) {
      date.setDate(date.getDate() + 1);
      const currentYear = date.getFullYear();
      if (!holidays.has(currentYear)) holidays.set(currentYear, nationalHolidays(currentYear));
      const monthDay = `${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      if (date.getDay() !== 0 && date.getDay() !== 6 && !holidays.get(currentYear).has(monthDay)) businessDays++;
    }
    return `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  };
  const formatSupplierDocument = () => {
    const input = $("supplierDocument");
    const value = input.value.toUpperCase();
    if (/[^A-Z0-9\s./-]/.test(value)) return;
    const start = normalizeTaxDocument(value.slice(0, input.selectionStart)).length;
    const end = normalizeTaxDocument(value.slice(0, input.selectionEnd)).length;
    const document = normalizeTaxDocument(value);
    const cpf = /^\d*$/.test(document) && document.length <= 11;
    const sizes = cpf ? [3, 3, 3, 2] : [2, 3, 3, 4, 2];
    const separators = cpf ? [".", ".", "-"] : [".", ".", "/", "-"];
    let formatted = "";
    let offset = 0;
    sizes.forEach((size, index) => {
      const part = document.slice(offset, offset + size);
      if (part && index) formatted += separators[index - 1];
      formatted += part;
      offset += size;
    });
    formatted += document.slice(offset);
    const position = (count) => {
      if (!count) return 0;
      let seen = 0;
      for (let index = 0; index < formatted.length; index++) {
        if (/[A-Z0-9]/.test(formatted[index]) && ++seen === count) return index + 1;
      }
      return formatted.length;
    };
    input.value = formatted;
    input.setSelectionRange(position(start), position(end));
  };
  const refreshSupplierCode = async () => {
    const sequence = ++codeGenerationSequence;
    const documentValue = $("supplierDocument").value.trim();
    $("supplierCode").value = "";
    $("copySupplierCode").disabled = true;
    $("copyCodeStatus").textContent = "";
    if (!documentValue) {
      const current = orders.find((order) => order.id === editingId);
      if (current && supplierKey(current.fornecedor) === supplierKey($("supplier").value) && current.codigo_fornecedor) {
        $("supplierCode").value = current.codigo_fornecedor;
        $("copySupplierCode").disabled = false;
        $("copyCodeStatus").textContent = "Código atual preservado.";
      }
      return;
    }
    try {
      const code = await supplierCodeFromDocument(documentValue);
      if (sequence !== codeGenerationSequence || documentValue !== $("supplierDocument").value.trim()) return;
      $("supplierCode").value = code;
      $("copySupplierCode").disabled = false;
    } catch (error) {
      if (sequence !== codeGenerationSequence) return;
      $("supplierCode").value = "";
      $("copySupplierCode").disabled = true;
      $("copyCodeStatus").textContent = error.message;
    }
  };
  const addItemRow = (item = { descricao: "", quantidade: 1, quantidade_entregue: 0, valor_unitario: 0 }) => {
    const quantity = Number(item.quantidade) || 1;
    const deliveredQuantity = Number(item.quantidade_entregue) || 0;
    const price = Number(item.valor_unitario) || 0;
    const row = document.createElement("tr");
    row.innerHTML = `<td><input class="item-description" aria-label="Descrição do item" placeholder="Descrição do item" maxlength="200" value="${String(item.descricao || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]))}" required></td>
      <td><input class="item-quantity" aria-label="Quantidade total" type="number" min="0.001" step="any" value="${quantity}" required></td>
      <td><input class="item-delivered" aria-label="Quantidade entregue" type="number" min="0" max="${quantity}" step="any" value="${deliveredQuantity}" required></td>
      <td><input class="item-price" aria-label="Valor unitário" type="number" min="0" step="0.01" value="${price}" required></td>
      <td class="line-total">${money(item.valor_total ?? quantity * price)}</td>
      <td class="line-delivered">${money(item.valor_entregue ?? deliveredQuantity * price)}</td>
      <td class="line-open">${money(item.valor_aberto ?? Math.max(0, quantity - deliveredQuantity) * price)}</td>
      <td><div class="item-actions"><button type="button" class="complete-item" aria-label="Marcar item como entregue" title="Marcar entrega completa">✓</button><button type="button" class="remove-item" aria-label="Remover item" title="Remover item">×</button></div></td>`;
    if (linkedOrder) {
      const description = row.querySelector(".item-description");
      description.type = "hidden";
      description.required = false;
      const select = document.createElement("select");
      select.className = "item-catalog";
      select.required = true;
      select.setAttribute("aria-label", "Item da licitação");
      select.appendChild(new Option("Selecione um item", ""));
      availableItems.forEach((candidate) => {
        const previousQuantity = editingOrder?.itens.find((old) => old.catalogItemId === candidate.itemId)?.quantidade || 0;
        select.appendChild(new Option(`${candidate.description} (${candidate.unit}) — saldo: ${candidate.available + previousQuantity}`, candidate.itemId));
      });
      if (item.catalogItemId) select.value = item.catalogItemId;
      select.addEventListener("change", () => {
        const selected = availableItems.find((candidate) => candidate.itemId === select.value);
        description.value = selected ? selected.description : "";
      });
      description.before(select);
      row.querySelector(".item-quantity").step = "0.001";
    }
    $("itemsBody").appendChild(row);
    row.querySelectorAll("input").forEach((input) => input.addEventListener("input", updateTotal));
    row.querySelector(".complete-item").addEventListener("click", () => {
      const quantity = row.querySelector(".item-quantity");
      if (!quantity.validity.valid || !quantity.value) {
        $("formError").textContent = "Informe uma quantidade total válida para marcar a entrega completa.";
        quantity.focus();
        return;
      }
      $("formError").textContent = "";
      row.querySelector(".item-delivered").value = quantity.value;
      updateTotal();
    });
    row.querySelector(".remove-item").addEventListener("click", () => {
      row.remove();
      updateTotal();
    });
    updateTotal();
  };
  const updateTotal = () => {
    let total = 0;
    let deliveredTotal = 0;
    let openTotal = 0;
    [...$("itemsBody").rows].forEach((row) => {
      const quantity = Number(row.querySelector(".item-quantity").value) || 0;
      const deliveredQuantity = Number(row.querySelector(".item-delivered").value) || 0;
      const price = Number(row.querySelector(".item-price").value) || 0;
      const itemTotal = Number((quantity * price).toFixed(2));
      const itemDelivered = Number((deliveredQuantity * price).toFixed(2));
      const itemOpen = Number((Math.max(0, quantity - deliveredQuantity) * price).toFixed(2));
      total += itemTotal;
      deliveredTotal += itemDelivered;
      openTotal += itemOpen;
      row.querySelector(".line-total").textContent = money(itemTotal);
      row.querySelector(".line-delivered").textContent = money(itemDelivered);
      row.querySelector(".line-open").textContent = money(itemOpen);
      row.querySelector(".item-delivered").max = String(quantity);
    });
    $("formTotal").textContent = money(Number(total.toFixed(2)));
    $("formDelivered").textContent = money(Number(deliveredTotal.toFixed(2)));
    $("formOpen").textContent = money(Number(openTotal.toFixed(2)));
  };
  const renderComments = (comments) => {
    const list = $("commentsList");
    window.CommentUI.render(list, comments, "Nenhum comentário registrado.");
    list.scrollTop = list.scrollHeight;
  };
  const addComment = () => {
    const text = $("commentText").value.trim();
    if (!text) return;
    newComments.push({ texto: text, autor: currentUser.username, autor_nome: currentUser.displayName, autor_tipo: currentUser.role, data: new Date().toISOString() });
    $("commentText").value = "";
    const existing = orders.find((order) => order.id === editingId);
    renderComments([...(existing ? existing.comentarios : []), ...newComments]);
  };
  const setFormOrder = (order) => {
    $("orderDate").value = order.data;
    $("deliveryDeadline").value = order.data_entrega || estimateDeadline(order.data);
    $("orderDescription").value = order.descricao;
    $("supplier").value = order.fornecedor;
    $("supplierDocument").value = "";
    $("supplierCode").value = order.codigo_fornecedor || "";
    $("copySupplierCode").disabled = !order.codigo_fornecedor;
    $("afNumber").value = order.AF;
    $("documentType").value = order.tipo_documento;
    $("itemsBody").innerHTML = "";
    order.itens.forEach(addItemRow);
    renderComments(order.comentarios);
  };
  const refreshAvailability = async () => {
    const sequence = ++availabilitySequence;
    availableItems = [];
    $("itemsBody").replaceChildren();
    updateTotal();
    const tenderId = $("orderTender").value;
    const departmentId = $("orderDepartment").value;
    if (!tenderId || !departmentId) {
      $("availabilityStatus").textContent = "Selecione a licitação e o departamento para escolher os itens.";
      return;
    }
    $("availabilityStatus").textContent = "Consultando saldos...";
    try {
      const result = await request(`/api/tenders/${encodeURIComponent(tenderId)}/availability?departmentId=${encodeURIComponent(departmentId)}`, { auth: true });
      if (sequence !== availabilitySequence) return;
      availableItems = result;
      $("availabilityStatus").textContent = result.length ? "O saldo é conferido novamente ao salvar." : "Não há itens com limite para este departamento.";
      if (editingOrder) setFormOrder(editingOrder);
      else if (result.length) addItemRow();
    } catch (error) {
      if (sequence === availabilitySequence) $("availabilityStatus").textContent = error.message;
    }
  };
  const initializeCatalog = async (user, order) => {
    const [tenders, departments, locations] = await Promise.all([
      request("/api/tenders", { auth: true }), window.DepartmentData.load(), request("/api/delivery-locations", { auth: true })
    ]);
    deliveryLocations = locations;
    $("orderTender").replaceChildren(new Option("Selecione uma licitação", ""), ...tenders.map((tender) => new Option(tender.name, tender.id)));
    const allowed = user.role === "solicitador" ? departments.filter((department) => user.departmentIds.includes(department.id)) : departments;
    $("orderDepartment").replaceChildren(new Option("Selecione um departamento", ""), ...allowed.map((department) => new Option(department.name, department.id)));
    $("deliveryLocation").replaceChildren(new Option("Selecione um local", ""), ...locations.map((location) => new Option(location.name, location.id)));
    $("orderTender").required = true;
    $("orderDepartment").required = true;
    $("deliveryLocation").required = true;
    if (order) {
      $("orderTender").value = order.tenderId;
      $("orderDepartment").value = order.departmentId;
      $("deliveryLocation").value = order.deliveryLocationId || "";
      $("orderTender").disabled = true;
      $("orderDepartment").disabled = true;
      $("deliveryLocation").disabled = true;
    }
    await refreshAvailability();
  };
  window.addEventListener("authchange", () => {
    if (!sessionStorage.getItem("kova_token")) {
      $("createPanel").classList.add("hidden");
      $("accessMessage").textContent = "Sua sessão terminou. Entre novamente para criar ou editar pedidos.";
      $("accessMessage").classList.remove("hidden");
    }
  });
  const initialize = async () => {
    if (!sessionStorage.getItem("kova_token")) {
      $("accessMessage").textContent = "Entre com uma conta autorizada para criar ou editar pedidos.";
      return;
    }
    try {
      const user = await request("/api/me", { auth: true });
      currentUser = user;
      sessionStorage.setItem("kova_user", user.username);
      sessionStorage.setItem("kova_role", user.role);
      window.dispatchEvent(new Event("authchange"));
      if (!(editingId ? ["comprador", "administrador"].includes(user.role) : ["solicitador", "comprador", "administrador"].includes(user.role))) {
        $("accessMessage").textContent = editingId
          ? "Somente compradores podem editar pedidos."
          : "Somente compradores e solicitadores podem criar pedidos.";
        return;
      }
      if (editingId) orders = await loadOrders();
      if (editingId) {
        const order = orders.find((candidate) => candidate.id === editingId);
        if (!order) throw new Error(`O pedido ${editingId} não foi encontrado.`);
        editingOrder = order;
        linkedOrder = Boolean(order.tenderId);
        $("pageTitle").textContent = `Editar ${window.OrderData.orderLabel(order)}`;
        $("submitOrder").textContent = "Salvar alterações";
        if (linkedOrder) await initializeCatalog(user, order);
        else {
          $("tenderField").hidden = true;
          $("orderDepartmentField").hidden = true;
          setFormOrder(order);
        }
      } else {
        $("orderDate").value = localDate();
        $("deliveryDeadline").value = estimateDeadline($("orderDate").value);
        renderComments([]);
        await initializeCatalog(user);
      }
      $("accessMessage").classList.add("hidden");
      $("createPanel").classList.remove("hidden");
    } catch (error) {
      $("accessMessage").textContent = error.message || "Não foi possível verificar o acesso.";
    }
  };

  $("orderTender").addEventListener("change", refreshAvailability);
  $("orderDepartment").addEventListener("change", refreshAvailability);
  $("addItemBtn").addEventListener("click", () => {
    if (linkedOrder && !availableItems.length) {
      $("formError").textContent = "Selecione uma licitação e um departamento com itens disponíveis.";
      return;
    }
    $("formError").textContent = "";
    addItemRow();
  });
  $("addCommentBtn").addEventListener("click", addComment);
  $("orderForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    $("formError").textContent = "";
    $("submitOrder").disabled = true;
    try {
      addComment();
      const items = [...$("itemsBody").rows].map((row, index) => ({
        codigo: index + 1,
        ...(linkedOrder ? { catalogItemId: row.querySelector(".item-catalog").value } : {}),
        descricao: row.querySelector(".item-description").value.trim(),
        quantidade: Number(row.querySelector(".item-quantity").value),
        quantidade_entregue: Number(row.querySelector(".item-delivered").value),
        valor_unitario: Number(row.querySelector(".item-price").value)
      }));
      if (!items.length || items.some((item) => !item.descricao || !Number.isFinite(item.quantidade) || item.quantidade <= 0 ||
        !Number.isFinite(item.quantidade_entregue) || item.quantidade_entregue < 0 || item.quantidade_entregue > item.quantidade ||
        !Number.isFinite(item.valor_unitario) || item.valor_unitario < 0)) {
        throw new Error("Verifique os itens: a quantidade entregue deve estar entre zero e a quantidade total.");
      }
      const existing = orders.find((candidate) => candidate.id === editingId);
      if (editingId && !existing) throw new Error(`O pedido ${editingId} não foi encontrado.`);
      const deliveryDeadline = $("deliveryDeadline").value;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(deliveryDeadline)) throw new Error("Informe o prazo para entrega.");
      const supplierName = $("supplier").value.trim();
      const documentValue = $("supplierDocument").value.trim();
      let supplierCode = "";
      if (documentValue) {
        supplierCode = await supplierCodeFromDocument(documentValue);
      } else if (existing && existing.codigo_fornecedor && supplierKey(existing.fornecedor) === supplierKey(supplierName)) {
        supplierCode = existing.codigo_fornecedor;
      } else {
        throw new Error("Informe o CPF/CNPJ para gerar o código do fornecedor.");
      }
      const order = {
        versao: existing?.versao,
        data: $("orderDate").value,
        data_entrega: deliveryDeadline,
        descricao: $("orderDescription").value.trim(),
        fornecedor: supplierName,
        codigo_fornecedor: supplierCode,
        AF: $("afNumber").value.trim(),
        tipo_documento: $("documentType").value,
        ...(linkedOrder ? { tenderId: $("orderTender").value, departmentId: $("orderDepartment").value, deliveryLocationId: $("deliveryLocation").value } : {}),
        novos_comentarios: newComments.map((comment) => comment.texto),
        itens: items
      };
      if (!order.data || !order.descricao || !order.fornecedor) throw new Error("Informe a data, a descrição e o fornecedor.");
      const saved = await saveOrder(order, editingId);
      window.alert(`Pedido ${window.OrderData.orderLabel(saved)} salvo com sucesso.`);
      if (editingId) {
        window.location.href = "pedidos.html";
      } else {
        orders.push(saved);
        $("orderForm").reset();
        $("orderDate").value = localDate();
        $("deliveryDeadline").value = estimateDeadline($("orderDate").value);
        $("supplierCode").value = "";
        $("copySupplierCode").disabled = true;
        $("copyCodeStatus").textContent = "";
        $("itemsBody").innerHTML = "";
        updateTotal();
        newComments = [];
        renderComments([]);
        availableItems = [];
        $("availabilityStatus").textContent = "Selecione a licitação e o departamento para escolher os itens.";
      }
    } catch (error) {
      $("formError").textContent = error.message || "Não foi possível salvar o pedido.";
    } finally {
      $("submitOrder").disabled = false;
    }
  });

  const updateEstimatedDeadline = () => {
    $("deliveryDeadline").value = estimateDeadline($("orderDate").value);
  };
  $("orderDate").addEventListener("input", updateEstimatedDeadline);
  $("orderDate").addEventListener("change", updateEstimatedDeadline);
  $("supplierDocument").addEventListener("input", () => {
    formatSupplierDocument();
    refreshSupplierCode();
  });
  $("supplier").addEventListener("input", refreshSupplierCode);
  $("copySupplierCode").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText($("supplierCode").value);
      $("copyCodeStatus").textContent = "Código copiado.";
    } catch {
      $("supplierCode").select();
      $("copyCodeStatus").textContent = "Selecione o código e copie manualmente.";
    }
  });
  initialize();
})();
