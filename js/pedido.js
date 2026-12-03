(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const { loadOrders, request } = window.OrderData;
  const id = new URLSearchParams(location.search).get("id");
  const role = sessionStorage.getItem("kova_role");
  const path = `/api/orders/${encodeURIComponent(id || "")}`;
  let order;
  const showError = (error) => { $("detailsError").textContent = error.message; };
  const render = () => {
    $("orderTitle").textContent = order.id;
    $("orderDescription").textContent = `${order.descricao} · ${order.fornecedor} · Prazo: ${order.data_entrega}`;
    $("deadline").value = order.data_entrega;
    const list = $("detailComments");
    list.replaceChildren();
    if (!order.comentarios.length) {
      const empty = document.createElement("p");
      empty.className = "comments-empty";
      empty.textContent = "Nenhuma mensagem registrada.";
      list.appendChild(empty);
    }
    order.comentarios.forEach((comment) => {
      const entry = document.createElement("article");
      entry.className = "comment";
      const date = document.createElement("time");
      date.textContent = `${comment.autor || "Usuário"} · ${new Date(comment.data).toLocaleString("pt-BR")}`;
      const text = document.createElement("p");
      text.textContent = comment.texto;
      entry.append(date, text);
      list.appendChild(entry);
    });
  };
  const loadInvoices = async () => {
    const invoices = await request(`${path}/invoices`, { auth: true });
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
      button.textContent = `Baixar ${invoice.filename}`;
      button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          const blob = await request(`${path}/invoices/${encodeURIComponent(invoice.id)}`, { auth: true, blob: true });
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
    order = orders.find((candidate) => candidate.id === id);
    if (!order) throw new Error("Pedido não encontrado ou acesso não autorizado.");
    render();
    await loadInvoices();
    $("detailsContent").classList.remove("hidden");
  };
  const submit = (formId, handler) => {
    $(formId).addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = event.currentTarget.querySelector("button");
      button.disabled = true;
      $("detailsError").textContent = "";
      $("detailsStatus").textContent = "";
      try { await handler(); } catch (error) { showError(error); }
      finally { button.disabled = false; }
    });
  };
  submit("deadlineForm", async () => {
    order = await request(`${path}/deadline`, { method: "PATCH", auth: true, body: JSON.stringify({ data_entrega: $("deadline").value, versao: order.versao }) });
    render();
    $("detailsStatus").textContent = "Prazo atualizado.";
  });
  submit("commentForm", async () => {
    await request(`${path}/comments`, { method: "POST", auth: true, body: JSON.stringify({ texto: $("message").value }) });
    $("message").value = "";
    await refresh();
    $("detailsStatus").textContent = "Mensagem enviada.";
  });
  submit("invoiceForm", async () => {
    const form = new FormData();
    form.append("file", $("invoice").files[0]);
    await request(`${path}/invoices`, { method: "POST", auth: true, body: form });
    $("invoice").value = "";
    await loadInvoices();
    $("detailsStatus").textContent = "Nota fiscal enviada.";
  });
  if (!sessionStorage.getItem("kova_token")) {
    showError(new Error("Entre na sua conta para acessar os detalhes do pedido."));
  } else {
    if (role === "fornecedor") {
      $("deadlineSection").classList.remove("hidden");
      $("invoiceForm").classList.remove("hidden");
    }
    refresh().catch(showError);
  }
})();
