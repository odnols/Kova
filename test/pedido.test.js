"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

class Element {
  constructor(tag = "div") {
    this.tag = tag;
    this.children = [];
    this.listeners = {};
    this.dataset = {};
    this.value = "";
    this.textContent = "";
    this.validity = { valid: true };
    this.classList = { add() {}, remove() {}, toggle() {} };
  }
  append(...children) { children.forEach((child) => { child.parentElement = this; this.children.push(child); }); }
  appendChild(child) { this.append(child); }
  replaceChildren(...children) { this.children = []; this.append(...children); }
  remove() { this.parentElement.children = this.parentElement.children.filter((child) => child !== this); }
  focus() {}
  addEventListener(type, callback) { this.listeners[type] = callback; }
  setAttribute(name, value) { this[name] = value; }
  querySelector(selector) {
    if (selector.startsWith("option") || selector === 'button[type="submit"]') return new Element();
    return this.children.find((child) => selector === 'input[type="number"]' && child.type === "number") || null;
  }
  querySelectorAll(selector) {
    const children = this.children.flatMap((child) => [child, ...child.querySelectorAll(selector)]);
    if (selector === 'input[type="checkbox"]:checked') return children.filter((child) => child.type === "checkbox" && child.checked);
    if (selector === "input[data-codigo]") return children.filter((child) => child.dataset.codigo !== undefined);
    if (selector === "input") return children.filter((child) => child.tag === "input");
    return [];
  }
}

async function setup(orderOverrides = {}, role = "comprador") {
  const elements = new Map();
  const events = {};
  const calls = [];
  const suppliers = [{ id: "s1", name: "Fornecedor A" }, { id: "s2", name: "Empresa Açúcar" }];
  const order = { id: "PED-000001", origem: "dispensa", status: "aprovado", versao: 1, data_entrega: "2099-01-01", desdobros: [17],
    descricao: "Pedido", departmentName: "Saúde", comentarios: [], itens: [
      { codigo: 1, descricao: "Papel", quantidade: 5, valor_unitario: 3 }
    ], ...orderOverrides };
  const document = {
    getElementById(id) { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); },
    createElement(tag) { return new Element(tag); }
  };
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedido.html"), "utf8");
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) document.getElementById(match[1]);
  const orderDataWindow = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "order-data.js"), "utf8"), { window: orderDataWindow, document });
  const window = {
    addEventListener(type, callback) { (events[type] ||= []).push(callback); },
    dispatchEvent() {},
    CommentUI: { render() {} },
    DeliveryMap: { render() {} },
    OrderData: {
      bindUnitPriceInput: orderDataWindow.OrderData.bindUnitPriceInput,
      bindDesdobroFields: orderDataWindow.OrderData.bindDesdobroFields,
      loadOrders: async () => [order], orderLabel: (value) => value.id, orderIdentifier: (value) => value.id,
      matchesOrderIdentifier: (value, id) => value.id === id, formatDate: (value) => value, money: String,
      setStatus: async (target, status, document) => {
        calls.push({ status, document });
        return { ...target, status, ...document };
      },
      supplierKey: (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase(),
      request: async (url, options) => {
        if (url === "/api/suppliers") return [...suppliers];
        if (url.endsWith("/documents")) return [];
        if (url.endsWith("/cancellation-attachments") || url.endsWith("/invoices")) return [];
        if (url.endsWith("/follow")) return { following: false };
        if (url.endsWith("/delivery")) { calls.push(JSON.parse(options.body)); return order; }
        if (url.endsWith("/formalizations")) { calls.push(JSON.parse(options.body)); return { id: "PED-000002" }; }
        throw new Error(`Rota inesperada: ${url}`);
      }
    }
  };
  const sessionStorage = { getItem: (key) => key === "kova_role" ? role : "token" };
  class Option extends Element {
    constructor(label, value) { super(); this.textContent = label; this.value = value; }
  }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "pedido.js"), "utf8"), {
    document, window, sessionStorage, location: { search: "?id=PED-000001", href: "https://example.test/pedido.html" },
    history: { replaceState() {} }, URL, URLSearchParams, Option, Event: class {}
  });
  await new Promise((resolve) => setImmediate(resolve));
  return { elements, events, calls, suppliers };
}

test("cabeçalho separa departamento e omite o nome repetido da licitação", async () => {
  const { elements } = await setup({
    origem: "pregao", status: "em aberto", descricao: "018/2026 - Limpeza", fornecedor: "Empresa",
    tenderName: "Limpeza", departmentName: "Turismo", desdobros: [12, 45]
  });
  assert.deepEqual(elements.get("orderDescription").children.map((part) => part.textContent),
    ["018/2026 - Limpeza", " · ", "Empresa", " · ", "2099-01-01"]);
  assert.equal(elements.get("orderDepartment").textContent, "Departamento: Turismo");
  assert.equal(elements.get("orderDepartment").hidden, false);
  assert.equal(elements.get("orderDesdobros").textContent, "Desdobros: 12, 45");
  const page = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedido.html"), "utf8");
  assert.match(page, /class="detail-left">\s*<section id="statusSection"/);
  assert.match(page, /class="detail-right">[\s\S]*id="deliveryMap"/);
});

test("detalhes indicam ausência de desdobro em pedido antigo", async () => {
  const { elements } = await setup({ desdobros: undefined });
  assert.equal(elements.get("orderDesdobros").textContent, "Desdobro: não informado");
});

test("mapa mostra o endereço cadastrado mesmo quando não é possível carregar o mapa", () => {
  const window = {};
  const document = { createElement: () => new Element() };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "delivery-map.js"), "utf8"), {
    window, document
  });
  const container = new Element();
  window.DeliveryMap.render(container, { name: "Prefeitura", description: "CEP: 12345-678, Nº 10 - Rua A, Centro, Cidade - SP" });
  assert.equal(container.children[0].textContent, "Local de entrega: Prefeitura");
  assert.equal(container.children[1].textContent, "CEP: 12345-678, Nº 10 - Rua A, Centro, Cidade - SP");
  assert.equal(container.children[2].textContent, "Não foi possível carregar o mapa.");

  window.DeliveryMap.render(container, null);
  assert.equal(container.children[1].textContent, "Endereço não disponível para exibir o mapa.");
});

test("comprador pode indeferir pedido de pregão sem exigir número de AF ou OS", async () => {
  const { elements, calls } = await setup({ origem: "pregao", tenderId: "t1", status: "em aberto" });
  const page = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedido.html"), "utf8");
  assert.match(page, /<option value="indeferido">Indeferido<\/option>/);
  elements.get("orderStatus").value = "indeferido";
  elements.get("orderStatus").listeners.change();
  assert.equal(elements.get("statusDocumentType").required, false);
  assert.equal(elements.get("statusDocumentNumber").required, false);
  const form = elements.get("statusForm");
  await form.listeners.submit({ preventDefault() {}, currentTarget: form });
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [{ status: "indeferido", document: {} }]);
});

test("entrega e cancelamento usam quantidades inteiras sem enviar o campo de cancelamento como entrega", async () => {
  const { elements, calls } = await setup({ status: "em aberto", itens: [
    { codigo: 1, descricao: "Papel", quantidade: 5, quantidade_entregue: 2, valor_unitario: 3 }
  ] }, "fornecedor");
  const row = elements.get("deliveryItems").children[0];
  const delivered = row.children[2].children[0];
  const [type, amount] = row.children[3].children;
  assert.equal(delivered.step, "1");
  assert.equal(amount.step, "1");
  assert.equal(amount.disabled, true);
  type.value = "parcial";
  type.listeners.change();
  assert.equal(amount.disabled, false);
  amount.value = "1";
  const form = elements.get("deliveryForm");
  await form.listeners.submit({ preventDefault() {}, currentTarget: form });
  assert.deepEqual(calls[0].itens, [{ codigo: 1, quantidade_entregue: 2 }]);
  type.value = "total";
  type.listeners.change();
  assert.equal(amount.disabled, true);
});

test("formalização pesquisa fornecedor sem acentos e exige selecionar um resultado", async () => {
  const { elements, calls } = await setup();
  assert.equal(elements.get("formalizationDesdobroField").hidden, true);
  assert.equal(elements.get("formalizationDesdobro").disabled, true);
  const row = elements.get("exemptionItems").children[0];
  assert.equal(row.children[2].value, "3.00");
  row.children[1].checked = true;
  row.children[2].value = "8";
  elements.get("formalizationType").value = "AF";
  elements.get("formalizationNumber").value = "123";
  const input = elements.get("formalizationSupplier");
  input.value = "acucar";
  input.listeners.input();
  assert.equal(elements.get("formalizationSupplierResults").children[0].textContent, "Empresa Açúcar");
  const form = elements.get("formalizationForm");
  await form.listeners.submit({ preventDefault() {}, currentTarget: form });
  assert.match(elements.get("detailsError").textContent, /selecione um fornecedor/);
  assert.equal(calls.length, 0);
  elements.get("formalizationSupplierResults").children[0].listeners.click();
  await form.listeners.submit({ preventDefault() {}, currentTarget: form });
  assert.equal(calls[0].supplierId, "s2");
  assert.equal(calls[0].itens[0].preco, 8);
  assert.equal(Object.hasOwn(calls[0], "desdobros"), false);
});

test("formalização de dispensa antiga exige e envia os desdobros informados", async () => {
  const { elements, calls } = await setup({ desdobros: undefined });
  assert.equal(elements.get("formalizationDesdobroField").hidden, false);
  assert.equal(elements.get("formalizationDesdobro").disabled, false);
  const row = elements.get("exemptionItems").children[0];
  row.children[1].checked = true;
  const supplier = elements.get("formalizationSupplier");
  supplier.value = "fornecedor";
  supplier.listeners.input();
  elements.get("formalizationSupplierResults").children[0].listeners.click();
  const form = elements.get("formalizationForm");
  await form.listeners.submit({ preventDefault() {}, currentTarget: form });
  assert.match(elements.get("detailsError").textContent, /desdobros em números inteiros positivos/);
  assert.equal(calls.length, 0);
  elements.get("formalizationDesdobro").value = "12";
  elements.get("formalizationAddDesdobro").listeners.click();
  elements.get("formalizationAdditionalDesdobros").children[0].children[0].value = "34";
  await form.listeners.submit({ preventDefault() {}, currentTarget: form });
  assert.deepEqual(calls[0].desdobros, [12, 34]);
});

test("atualização de fornecedores preserva a formalização e invalida seleção removida", async () => {
  const { elements, events, suppliers } = await setup();
  const input = elements.get("formalizationSupplier");
  input.value = "fornecedor";
  input.listeners.input();
  elements.get("formalizationSupplierResults").children[0].listeners.click();
  const row = elements.get("exemptionItems").children[0];
  row.children[1].checked = true;
  row.children[2].value = "8";
  suppliers.push({ id: "s3", name: "Fornecedor novo" });
  await events.focus[0]();
  assert.equal(input.dataset.id, "s1");
  assert.equal(row.children[1].checked, true);
  assert.equal(row.children[2].value, "8");
  input.value = "novo";
  input.listeners.input();
  assert.equal(elements.get("formalizationSupplierResults").children[0].textContent, "Fornecedor novo");
  elements.get("formalizationSupplierResults").children[0].listeners.click();
  suppliers.pop();
  await events.focus[0]();
  assert.equal(input.dataset.id, "");
  assert.match(elements.get("detailsError").textContent, /não está mais disponível/);
});

test("detalhes omitem relações entre pedidos e mantêm espaçamento entre blocos", async () => {
  const { elements } = await setup({ origem: "pregao", pedidoPai: true, pedidoPaiId: "PED-000011" });
  const description = elements.get("orderDescription").textContent;
  assert.doesNotMatch(description, /Pedido pai|Sub-pedido|PED-000011/);
  assert.equal(elements.has("subOrdersSection"), false);

  const page = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedido.html"), "utf8");
  assert.match(page, /integrity="sha256-20nQCchB9co0qIjJZRGuk2\/Z9VM\+kNiyxNV1lvTlZBo="/);
  assert.doesNotMatch(page, /subOrdersSection|Sub-pedidos/);
  const styles = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");
  assert.match(styles, /#detailsContent\s*\{[^}]*gap:\s*16px/s);
});
