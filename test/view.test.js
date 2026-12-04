"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const order = { id: "PED-1", departmentId: "d1", descricao: "Pedido", fornecedor: "Loja",
  codigo_fornecedor: "a".repeat(16), status: "em aberto", itens: [], total: 0, valor_entregue: 0, valor_aberto: 0 };

async function setup({ code = "", error = null, orders: loadedOrders, status = "" } = {}) {
  const elements = new Map();
  const document = { getElementById(id) {
    if (!elements.has(id)) elements.set(id, {
      value: "", innerHTML: "", textContent: "", classList: { add() {}, remove() {} },
      addEventListener() {}
    });
    return elements.get(id);
  } };
  document.getElementById("statusFilter").value = status;
  const window = {
    OrderData: { money: String, formatDate: String, orderLabel: (item) => item.id, orderIdentifier: (item) => item.id,
      loadOrders: async () => { if (error) throw new Error(error); return loadedOrders || [order]; } },
    DepartmentData: { load: async () => [{ id: "d1", color: "#123456" }] }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "view.js"), "utf8"), {
    window, document, sessionStorage: { getItem: (key) => key === "kova_role" ? "comprador" : "token" },
    location: { search: code ? `?code=${code}` : "" }, URLSearchParams, setTimeout
  });
  await new Promise((resolve) => setImmediate(resolve));
  return elements;
}

test("consulta renderiza lista e cartões sem carregar mapas", async () => {
  const regular = await setup();
  assert.match(regular.get("ordersList").innerHTML, /border-left: 4px solid #123456/);
  assert.doesNotMatch(regular.get("ordersList").innerHTML, /data-delivery-map/);
  const supplier = await setup({ code: "a".repeat(16) });
  assert.match(supplier.get("ordersList").innerHTML, /supplier-card/);
  assert.doesNotMatch(supplier.get("ordersList").innerHTML, /data-delivery-map/);
});

test("consulta esconde pedidos-pai e destaca pedidos em aberto com prazo vencido", async () => {
  const overdue = { ...order, id: "PED-2", data_entrega: "2020-01-01" };
  const parent = { ...order, id: "PED-3", pedidoPai: true, subPedidosDetalhes: [{ id: "PED-2" }] };
  const completed = { ...order, id: "PED-4", data_entrega: "2020-01-01", status: "concluido" };
  const elements = await setup({ orders: [overdue, parent, completed] });
  const html = elements.get("ordersList").innerHTML;

  assert.match(html, /class="order-row overdue"/);
  assert.match(html, /class="deadline-pill overdue">Prazo de entrega:/);
  assert.match(html, /class="status-pill ">Em aberto<\/span>/);
  assert.match(html, /PED-2/);
  assert.match(html, /PED-4/);
  assert.doesNotMatch(html, /PED-3/);
  assert.doesNotMatch(html, /Prazo vencido/);
});

test("filtro atrasado mostra somente pedidos em aberto vencidos e mantém o contorno vermelho", async () => {
  const overdue = { ...order, id: "PED-5", data_entrega: "2020-01-01" };
  const completed = { ...order, id: "PED-6", data_entrega: "2020-01-01", status: "concluido" };
  const upcoming = { ...order, id: "PED-7", data_entrega: "2099-12-31" };
  const elements = await setup({ status: "atrasado", orders: [overdue, completed, upcoming] });
  const html = elements.get("ordersList").innerHTML;

  assert.match(html, /class="order-row overdue"/);
  assert.match(html, /class="deadline-pill overdue">Prazo de entrega:/);
  assert.match(html, /PED-5/);
  assert.doesNotMatch(html, /PED-6|PED-7/);
});

test("consulta formata AF, destaca sub-pedido abaixo do fornecedor e colore o prazo", async () => {
  const identified = {
    ...order, id: "PED-8", identificado: true, tipo_documento: "AF", AF: "830", data: "2026-01-15",
    data_entrega: "2099-12-31", pedidoPaiId: "PED-000001"
  };
  const elements = await setup({ orders: [identified] });
  const html = elements.get("ordersList").innerHTML;

  assert.match(html, />26 AF 830<\/div>/);
  assert.match(html, /Fornecedor: Loja<\/div>\s*<div class="order-meta sub-order-label"><strong>Sub-pedido<\/strong> · Pedido pai PED-000001<\/div>/);
  assert.match(html, /class="deadline-pill on-time">Prazo de entrega:/);

  const supplier = await setup({ code: "a".repeat(16), orders: [identified] });
  const supplierHtml = supplier.get("ordersList").innerHTML;
  assert.match(supplierHtml, /26 AF 830/);
  assert.match(supplierHtml, /class="order-meta sub-order-label"><strong>Sub-pedido<\/strong>/);
  assert.match(supplierHtml, /class="deadline-pill on-time">Prazo de entrega:/);
});

test("filtro de status não oferece opções de aprovação ou formalização de dispensa", () => {
  const page = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedidos.html"), "utf8");
  assert.match(page, /<option value="atrasado">Atrasado<\/option>/);
  assert.doesNotMatch(page, /Dispensa aprovada|Dispensa formalizada/);
});

test("consulta informa falha de carregamento sem depender do mapa", async () => {
  const elements = await setup({ error: "API indisponível" });
  assert.match(elements.get("ordersList").innerHTML, /API indisponível/);
});
