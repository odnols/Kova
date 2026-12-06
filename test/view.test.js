"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const order = { id: "PED-1", departmentId: "d1", descricao: "Pedido", fornecedor: "Loja",
  codigo_fornecedor: "a".repeat(16), status: "em aberto", itens: [], total: 0, valor_entregue: 0, valor_aberto: 0 };

async function setup({ code = "", tenderId = "", error = null, orders: loadedOrders, status = "", role = "comprador", authenticated = true } = {}) {
  const elements = new Map();
  const buttons = ["", "pendente", "indeferido", "em aberto", "atrasado", "concluido"].map((status, index) => ({
    dataset: { status }, authOnly: index === 1 || index === 2, attributes: {}, listeners: {},
    classList: { toggle() {} },
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(type, callback) { this.listeners[type] = callback; }
  }));
  const document = { getElementById(id) {
    if (!elements.has(id)) elements.set(id, {
      value: "", innerHTML: "", textContent: "", classList: { add() {}, remove() {} },
      listeners: {},
      addEventListener(type, callback) { this.listeners[type] = callback; },
      querySelectorAll(selector) { return selector === ".pill-btn.auth-only" ? buttons.filter((button) => button.authOnly) : buttons; }
    });
    return elements.get(id);
  } };
  document.getElementById("itemDescriptionDialog");
  document.getElementById("itemDescriptionText");
  const window = {
    OrderData: { money: String, formatDate: String, orderLabel: (item) => item.id, orderIdentifier: (item) => item.id,
      supplierKey: (name) => String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR"),
      loadOrders: async () => { if (error) throw new Error(error); return loadedOrders || [order]; } },
    DepartmentData: { load: async () => [{ id: "d1", color: "#123456" }] }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "view.js"), "utf8"), {
    window, document, sessionStorage: { getItem: (key) => key === "kova_role" ? role : authenticated ? "token" : null },
    location: { search: `${code ? `?code=${encodeURIComponent(code)}` : ""}${tenderId ? `${code ? "&" : "?"}tender=${encodeURIComponent(tenderId)}` : ""}` },
    URLSearchParams, setTimeout
  });
  await new Promise((resolve) => setImmediate(resolve));
  if (status) buttons.find((button) => button.dataset.status === status).listeners.click();
  elements.buttons = buttons;
  return elements;
}

test("compradores, administradores e solicitadores pesquisam fornecedores por nome", async () => {
  const orders = [
    { ...order, id: "PED-A", fornecedor: "Papelaria São José", status: "em aberto", data_entrega: "2099-01-01" },
    { ...order, id: "PED-B", fornecedor: "Papelaria São José", status: "concluido" },
    { ...order, id: "PED-C", fornecedor: "Outra empresa" }
  ];
  for (const role of ["comprador", "administrador", "solicitador"]) {
    const elements = await setup({ role, orders });
    assert.equal(elements.get("supplierSearchFields").hidden, false);
    const input = elements.get("supplierNameSearch");
    input.value = "sao jose";
    input.listeners.input();
    assert.match(elements.get("ordersList").innerHTML, /PED-A/);
    assert.match(elements.get("ordersList").innerHTML, /PED-B/);
    assert.doesNotMatch(elements.get("ordersList").innerHTML, /PED-C/);
    elements.buttons.find((button) => button.dataset.status === "concluido").listeners.click();
    assert.doesNotMatch(elements.get("ordersList").innerHTML, /PED-A|PED-C/);
    assert.match(elements.get("ordersList").innerHTML, /PED-B/);
    assert.equal(elements.buttons.find((button) => button.dataset.status === "concluido").attributes["aria-pressed"], "true");
    input.value = "";
    input.listeners.input();
    assert.match(elements.get("ordersList").innerHTML, /PED-B/);
  }
});

test("pesquisa de fornecedor permanece indisponível para fornecedor e consulta pública", async () => {
  const supplier = await setup({ role: "fornecedor" });
  assert.equal(supplier.get("supplierSearchFields").hidden, true);
  assert.equal(supplier.get("supplierPillButtons").hidden, false);
  const publicView = await setup({ role: "", authenticated: false, code: "a".repeat(16) });
  assert.equal(publicView.get("supplierFilterPanel").hidden, true);
  assert.match(publicView.get("ordersList").innerHTML, /supplier-card/);
});

test("consulta renderiza lista e cartões sem carregar mapas", async () => {
  const regular = await setup();
  assert.match(regular.get("ordersList").innerHTML, /border-left: 4px solid #123456/);
  assert.doesNotMatch(regular.get("ordersList").innerHTML, /data-delivery-map/);
  const supplier = await setup({ code: "a".repeat(16) });
  assert.match(supplier.get("ordersList").innerHTML, /supplier-card/);
  assert.doesNotMatch(supplier.get("ordersList").innerHTML, /data-delivery-map/);
});

test("pedidos exibem desdobros na consulta normal e por fornecedor", async () => {
  const item = { ...order, desdobros: [12, 45] };
  const regular = await setup({ orders: [item] });
  assert.match(regular.get("ordersList").innerHTML, /Desdobros: 12, 45/);
  const supplier = await setup({ code: "a".repeat(16), orders: [item] });
  assert.match(supplier.get("ordersList").innerHTML, /Desdobros: <strong>12, 45<\/strong>/);
});

test("cartão apresenta itens com campos contornados e descrição completa acessível", async () => {
  const description = 'Nome "comprido" de item com descrição diferente';
  const item = { descricao: description, fullDescription: "Descrição completa <teste>", quantidade: 2,
    quantidade_entregue: 1, valor_total: 20, valor_entregue: 10, valor_aberto: 10 };
  const elements = await setup({ code: "a".repeat(16), orders: [{ ...order, itens: [item] }] });
  const html = elements.get("ordersList").innerHTML;
  assert.equal((html.match(/class="tender-item-value"/g) || []).length, 6);
  assert.match(html, /data-description="Descrição completa &lt;teste&gt;"/);
  assert.match(html, /Nome &quot;comprido&quot;/);
  let opened = false;
  elements.get("itemDescriptionDialog").showModal = () => { opened = true; };
  elements.get("ordersList").listeners.click({ target: { closest: () => ({
    dataset: { action: "item-description", description: item.fullDescription }
  }) } });
  assert.equal(opened, true);
  assert.equal(elements.get("itemDescriptionText").textContent, item.fullDescription);

  const legacy = await setup({ code: "a".repeat(16), orders: [{ ...order, itens: [{ ...item, fullDescription: "" }] }] });
  assert.match(legacy.get("ordersList").innerHTML, /data-description="Nome &quot;comprido&quot;/);
});

test("consulta oferece liberação apenas para pedidos pendentes sem botões de status redundantes", async () => {
  const pending = { ...order, id: "PED-P", status: "pendente" };
  const completed = { ...order, id: "PED-C", status: "concluido" };
  const elements = await setup({ orders: [pending, order, completed] });
  const html = elements.get("ordersList").innerHTML;

  assert.match(html, /data-status="em aberto" data-id="PED-P"[^>]*>Liberar pedido<\/button>/);
  assert.doesNotMatch(html, /data-status="concluido"/);
  assert.doesNotMatch(html, /data-status="em aberto" data-id="PED-(?:1|C)"/);
  assert.match(html, /class="status-pill ">Em aberto<\/span>/);
  assert.match(html, /class="status-pill concluido">Finalizado<\/span>/);
});

test("filtro pelo pregão exibe todos os pedidos vinculados com seus status", async () => {
  const open = { ...order, id: "PED-10", tenderId: "t1" };
  const completed = { ...order, id: "PED-11", tenderId: "t1", status: "concluido" };
  const unrelated = { ...order, id: "PED-12", tenderId: "t2" };
  const elements = await setup({ tenderId: "t1", orders: [open, completed, unrelated] });
  const html = elements.get("ordersList").innerHTML;

  assert.equal(elements.get("ordersHeading").textContent, "Pedidos deste pregão");
  assert.match(html, /PED-10/);
  assert.match(html, /PED-11/);
  assert.match(html, /Em aberto/);
  assert.match(html, /Finalizado/);
  assert.doesNotMatch(html, /PED-12/);
});

test("consulta esconde pedidos-pai e destaca pedidos em aberto com prazo vencido", async () => {
  const overdue = { ...order, id: "PED-2", data_entrega: "2020-01-01" };
  const parent = { ...order, id: "PED-3", pedidoPai: true, subPedidosDetalhes: [{ id: "PED-2" }] };
  const completed = { ...order, id: "PED-4", data_entrega: "2020-01-01", status: "concluido" };
  const elements = await setup({ orders: [overdue, parent, completed] });
  const html = elements.get("ordersList").innerHTML;

  assert.match(html, /class="order-row overdue"/);
  assert.match(html, /class="deadline-pill overdue">Prazo de entrega:/);
  assert.match(html, /style="border-left: 8px solid #123456"/);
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

test("consulta formata AF, oculta relações entre pedidos e colore o prazo", async () => {
  const identified = {
    ...order, id: "PED-8", identificado: true, tipo_documento: "AF", AF: "830", data: "2026-01-15",
    data_entrega: "2099-12-31", pedidoPaiId: "PED-000001"
  };
  const elements = await setup({ orders: [identified] });
  const html = elements.get("ordersList").innerHTML;

  assert.match(html, />26 AF 830<\/div>/);
  assert.doesNotMatch(html, /Sub-pedido|Pedido pai/);
  assert.match(html, /class="deadline-pill on-time">Prazo de entrega:/);

  const supplier = await setup({ code: "a".repeat(16), orders: [identified] });
  const supplierHtml = supplier.get("ordersList").innerHTML;
  assert.match(supplierHtml, /26 AF 830/);
  assert.doesNotMatch(supplierHtml, /Sub-pedido|Pedido pai/);
  assert.match(supplierHtml, /class="deadline-pill on-time">Prazo de entrega:/);
});

test("filtro de status não oferece opções de aprovação ou formalização de dispensa", () => {
  const page = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedidos.html"), "utf8");
  assert.match(page, /data-status="atrasado">Atrasado/);
  assert.doesNotMatch(page, /Dispensa aprovada|Dispensa formalizada/);
});

test("consulta informa falha de carregamento sem depender do mapa", async () => {
  const elements = await setup({ error: "API indisponível" });
  assert.match(elements.get("ordersList").innerHTML, /API indisponível/);
});
