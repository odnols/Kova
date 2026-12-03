(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { loadOrders, request, setStatus, orderLabel, orderIdentifier, formatDate } = window.OrderData;
  const requestedId = new URLSearchParams(location.search).get("id");
  const role = sessionStorage.getItem("kova_role");
  let order;
  const path = () => `/api/orders/${encodeURIComponent(order.id)}`;
  const showError = (error) => { $("detailsError").textContent = error.message; };
  const updateStatusFields = () => {
    const needed = $("orderStatus").value !== order.status;
    $("statusDocumentFields").classList.toggle("hidden", !needed);
    $("statusDocumentType").required = needed;
    $("statusDocumentNumber").required = needed;
  };
  const render = () => {
    $("orderTitle").textContent = orderLabel(order);
    const url = new URL(location.href);
    url.searchParams.set("id", orderIdentifier(order));
    history.replaceState(null, "", url);
    $("orderDescription").textContent = `${order.descricao} · ${order.fornecedor} · Prazo de entrega: ${formatDate(order.data_entrega)}${order.tenderName ? ` · Licitação: ${order.tenderName} · Departamento: ${order.departmentName}` : ""}`;
    $("deadline").value = order.data_entrega;
    $("orderStatus").value = order.status;
    $("orderStatus").querySelector('option[value="concluido"]').disabled = order.status === "pendente";
    $("statusDocumentType").value = order.tipo_documento;
    $("statusDocumentNumber").value = order.AF;
    updateStatusFields();
    const list = $("detailComments");
    window.CommentUI.render(list, order.comentarios, "Nenhuma mensagem registrada.");
  };
  const loadInvoices = async () => {
    const invoices = await request(`${path()}/invoices`, { auth: true });
    const list = $("invoicesList");
    list.replaceChildren();
    if (!invoices.length) {
      const item = document.createElement("li");
      item.textContent = "Nenhuma nota fiscal anexada.";
      list.appendChild(item);
    }
    invoices.forEach((invoice) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "action-btn";
      button.textContent = `Baixar ${invoice.numero ? `nota Nº ${invoice.numero} — ` : ""}${invoice.filename}`;
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          const blob = await request(`${path()}/invoices/${encodeURIComponent(invoice.id)}`, { auth: true, blob: true });
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = invoice.filename;
          link.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (error) { showError(error); }
        finally { button.disabled = false; }
      });
      item.appendChild(button);
      list.appendChild(item);
    });
  };
  const refresh = async () => {
    const orders = await loadOrders();
    order = orders.find((candidate) => candidate.id === requestedId ||
      (candidate.identificado && (candidate.codigos_documento || []).includes(requestedId)));
    if (!order) throw new Error("Pedido não encontrado ou acesso não autorizado.");
    render();
    await loadInvoices();
    $("detailsContent").classList.remove("hidden");
  };
  const submit = (formId, handler, errorId = "detailsError", statusId = "detailsStatus") => {
    $(formId).addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = event.currentTarget.querySelector("button");
      button.disabled = true;
      $(errorId).textContent = "";
      $(statusId).textContent = "";
      try { await handler(); } catch (error) { $(errorId).textContent = error.message; }
      finally { button.disabled = false; }
    });
  };
  $("orderStatus").addEventListener("change", updateStatusFields);
  submit("statusForm", async () => {
    const status = $("orderStatus").value;
    if (status === order.status) throw new Error("Selecione um status diferente.");
    const document = { tipo_documento: $("statusDocumentType").value, AF: $("statusDocumentNumber").value.trim() };
    order = await setStatus(order, status, document);
    render();
    $("detailsStatus").textContent = "Status atualizado.";
  });
  submit("deadlineForm", async () => {
    order = await request(`${path()}/deadline`, { method: "PATCH", auth: true, body: JSON.stringify({ data_entrega: $("deadline").value, versao: order.versao }) });
    render();
    $("detailsStatus").textContent = "Prazo atualizado.";
  });
  submit("commentForm", async () => {
    await request(`${path()}/comments`, { method: "POST", auth: true, body: JSON.stringify({ texto: $("message").value }) });
    $("message").value = "";
    await refresh();
    $("commentStatus").textContent = "Mensagem enviada.";
  }, "commentError", "commentStatus");
  submit("invoiceForm", async () => {
    const form = new FormData();
    form.append("numero", $("invoiceNumber").value.trim());
    form.append("file", $("invoice").files[0]);
    await request(`${path()}/invoices`, { method: "POST", auth: true, body: form });
    $("invoice").value = "";
    $("invoiceNumber").value = "";
    $("detailsStatus").textContent = "Nota fiscal enviada.";
    try { await refresh(); }
    catch (error) { throw new Error(`Nota fiscal enviada, mas não foi possível atualizar a página: ${error.message}`); }
  });
  if (!sessionStorage.getItem("kova_token")) {
    showError(new Error("Entre na sua conta para acessar os detalhes do pedido."));
  } else {
    if (["comprador", "administrador"].includes(role)) $("statusSection").classList.remove("hidden");
    if (role === "fornecedor") {
      $("deadlineSection").classList.remove("hidden");
      $("invoiceForm").classList.remove("hidden");
    }
    refresh().catch(showError);
  }
})();
