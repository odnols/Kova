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
    this.hidden = false;
    this.validity = { valid: true };
    this.classList = { add() {}, remove() {}, toggle() {} };
  }
  set innerHTML(value) {
    this.children = [];
    if (this.tag !== "tr" || !value) return;
    this.fields = {};
    for (const name of ["item-description", "item-brand", "item-quantity", "item-delivered", "item-price"]) {
      const field = new Element("input");
      field.ownerRow = this;
      const tag = value.match(new RegExp(`<input class="${name}"[^>]*>`))[0];
      field.value = tag.match(/value="([^"]*)"/)?.[1] || "";
      field.readOnly = /\breadonly\b/.test(tag);
      this.fields[name] = field;
    }
    for (const name of ["item-brand-cell", "line-total", "line-delivered", "line-open", "complete-item", "remove-item"]) {
      this.fields[name] = new Element();
    }
  }
  appendChild(child) { child.parent = this; this.children.push(child); }
  append(...children) { children.forEach((child) => this.appendChild(child)); }
  replaceChildren(...children) { this.children = []; this.append(...children); }
  before(child) { this.ownerRow.fields[child.className] = child; }
  remove() { this.parent.children = this.parent.children.filter((child) => child !== this); }
  querySelector(selector) { return this.fields?.[selector.slice(1)] || null; }
  querySelectorAll(selector) {
    return selector === "input" && this.fields ? Object.values(this.fields).filter((child) => child.tag === "input") : [];
  }
  addEventListener(type, callback) { this.listeners[type] = callback; }
  setAttribute(name, value) { this[name] = value; }
  closest() { return this.field ||= new Element(); }
  focus() {}
  reset() {}
  get rows() { return this.children; }
}

async function setup(order = null, role = "comprador", deleteOptions = {}, search = "") {
  const elements = new Map();
  const document = {
    getElementById(id) { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); },
    createElement(tag) { return new Element(tag); }
  };
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "criar.html"), "utf8");
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) document.getElementById(match[1]);
  const candidates = [
    { id: "i1", description: "Papel A4", fullDescription: "Papel sulfite branco de alta qualidade", unit: "PACOTE", brand: "Marca A", lot: 1, number: 1, available: 10,
      supplierName: "Fornecedor A", supplierCode: "a".repeat(16), price: 5 },
    { id: "i2", description: "Caneta azul", unit: "UN", brand: "Marca B", lot: 1, number: 2, available: 10,
      supplierName: "Fornecedor B", supplierCode: "b".repeat(16), price: 3 }
  ];
  const calls = [];
  const events = {};
  const data = {
    tenders: [{ id: "t1", name: "Pregão", canCreateOrders: true }],
    departments: [{ id: "d1", name: "Saúde" }],
    locations: [{ id: "l1", name: "Local" }],
    candidates,
    catalog: [{ id: "c1", name: "Lápis", description: "Lápis preto", unit: "UN" }]
  };
  const window = {
    location: { href: "" },
    addEventListener(type, callback) { (events[type] ||= []).push(callback); }, dispatchEvent() {}, alert() {},
    confirm: () => deleteOptions.confirm !== false,
    CommentUI: { render() {} },
    DepartmentData: { load: async () => data.departments },
    OrderData: {
      money: (value) => String(value), loadOrders: async () => order ? [order] : [],
      saveOrder: async (order) => { calls.push(order); return { id: "PED-000001" }; },
      supplierCodeFromDocument: async () => "", supplierKey: (value) => value, formatTaxDocumentInput() {},
      orderLabel: (order) => order.id,
      request: async (url, options) => {
        if (url === "/api/me") return { username: "teste", displayName: "Teste", role, departmentIds: ["d1"] };
        if (url === "/api/tenders") return data.tenders;
        if (url === "/api/delivery-locations") return data.locations;
        if (url.startsWith("/api/tenders/t1/availability")) return data.candidates;
        if (url === "/api/catalog-items") return data.catalog;
        if (url === "/api/exemptions") { calls.push(options.body); return { id: "PED-000002" }; }
        if (url === "/api/order-groups") { calls.push(JSON.parse(options.body)); return { id: "PED-000010", subPedidosDetalhes: [{ id: "PED-000011" }, { id: "PED-000012" }] }; }
        if (options?.method === "DELETE") {
          calls.push({ url, options });
          if (deleteOptions.error) throw new Error(deleteOptions.error);
          return null;
        }
        throw new Error(`Rota inesperada: ${url}`);
      }
    }
  };
  class Option extends Element {
    constructor(label, value) { super("option"); this.textContent = label; this.value = value; }
  }
  class FormData {
    constructor() { this.values = {}; }
    append(key, value) { this.values[key] = value; }
  }
  const sessionStorage = { getItem: () => "token", setItem() {} };
  elements.set("orderOrigin", Object.assign(new Element(), { value: "licitacao" }));
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "create.js"), "utf8"), {
    document, window, location: { search: order ? `?id=${order.id}${search ? `&${search}` : ""}` : search ? `?${search}` : "" }, URLSearchParams, Option, FormData, sessionStorage, Event: class {}, navigator: {}
  });
  await new Promise((resolve) => setImmediate(resolve));
  return { elements, calls, events, data, window };
}

test("novo pedido seleciona pregão recebido no link apenas quando disponível", async () => {
  const selected = await setup(null, "solicitador", {}, "tender=t1");
  assert.equal(selected.elements.get("orderTender").value, "t1");
  assert.equal(selected.elements.get("orderTender").disabled, undefined);
  const unavailable = await setup(null, "solicitador", {}, "tender=outro");
  assert.equal(unavailable.elements.get("orderTender").value, "");
  assert.match(unavailable.elements.get("availabilityStatus").textContent, /não está disponível/);
});

test("pesquisa itens da licitação, bloqueia dados do vencedor e envia o item selecionado", async () => {
  const { elements, calls } = await setup();
  elements.get("orderTender").value = "t1";
  elements.get("orderDepartment").value = "d1";
  elements.get("orderDepartment").listeners.change();
  await new Promise((resolve) => setImmediate(resolve));
  const search = elements.get("itemSearch");
  search.value = "papel";
  search.listeners.input();
  elements.get("itemSearchResults").children[0].children[0].listeners.click();
  const row = elements.get("itemsBody").rows[0];
  assert.equal(row.querySelector(".item-brand").value, "Marca A");
  assert.equal(row.querySelector(".item-brand").readOnly, true);
  assert.equal(row.querySelector(".item-price").value, "5");
  assert.equal(row.querySelector(".item-price").readOnly, true);
  assert.equal(elements.get("supplier").readOnly, true);
  search.value = "papel";
  search.listeners.input();
  assert.equal(elements.get("itemSearchResults").children[0].children[0].disabled, true);
  search.value = "caneta";
  search.listeners.input();
  elements.get("itemSearchResults").children[0].children[0].listeners.click();
  assert.equal(elements.get("formError").textContent, "");
  assert.equal(elements.get("itemsBody").rows.length, 2);
  row.querySelector(".item-quantity").value = "2.5";
  elements.get("itemsBody").rows[1].querySelector(".item-quantity").value = "1";
  elements.get("deliveryDeadline").value = "2099-12-31";
  elements.get("documentType").value = "AF";
  await elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].tenderId, "t1");
  assert.deepEqual(calls[0].itens.map((item) => item.tenderItemId), ["i1", "i2"]);
  assert.equal(calls[0].itens[0].quantidade, 2.5);
  assert.equal(calls[0].itens[0].valor_unitario, 5);
  assert.equal(calls[0].descricao, "Pregão");
});

test("dispensa pesquisa produtos e permite informar o preço estimado", async () => {
  const { elements } = await setup();
  elements.get("orderOrigin").value = "dispensa";
  await elements.get("orderOrigin").listeners.change();
  const search = elements.get("itemSearch");
  search.value = "lapis";
  search.listeners.input();
  elements.get("itemSearchResults").children[0].children[0].listeners.click();
  const row = elements.get("itemsBody").rows[0];
  assert.equal(row.querySelector(".item-catalog").value, "c1");
  assert.equal(row.querySelector(".item-price").readOnly, false);
  assert.equal(row.querySelector(".item-brand-cell").hidden, true);
});

test("solicitador não vê fornecedor na criação, mas o vencedor da licitação é enviado", async () => {
  const { elements, calls } = await setup(null, "solicitador");
  assert.equal(elements.get("supplier").closest().hidden, true);
  assert.equal(elements.get("supplierCode").closest().hidden, true);
  assert.equal(elements.get("supplierDocument").closest().hidden, true);
  assert.equal(elements.get("supplier").required, false);
  elements.get("orderTender").value = "t1";
  elements.get("orderDepartment").value = "d1";
  await elements.get("orderDepartment").listeners.change();
  await new Promise((resolve) => setImmediate(resolve));
  const search = elements.get("itemSearch");
  search.value = "fornecedor a";
  search.listeners.input();
  assert.match(elements.get("itemSearchResults").children[0].textContent, /Nenhum/);
  search.value = "papel";
  search.listeners.input();
  assert.doesNotMatch(elements.get("itemSearchResults").children[0].children[0].textContent, /Fornecedor A/);
  elements.get("itemSearchResults").children[0].children[0].listeners.click();
  elements.get("orderDescription").value = "Pedido";
  elements.get("deliveryDeadline").value = "2099-12-31";
  elements.get("documentType").value = "AF";
  await elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.equal(calls[0].itens[0].tenderItemId, "i1");
  assert.equal(calls[0].tipo_documento, "AF");
  elements.get("orderOrigin").value = "dispensa";
  await elements.get("orderOrigin").listeners.change();
  assert.equal(elements.get("supplier").closest().hidden, true);
  assert.equal(elements.get("supplier").required, false);
  elements.get("orderOrigin").value = "licitacao";
  await elements.get("orderOrigin").listeners.change();
  assert.equal(elements.get("supplier").closest().hidden, true);
});

test("dispensa não envia fornecedor e mantém preço estimado do item", async () => {
  const { elements, calls } = await setup(null, "solicitador");
  elements.get("orderOrigin").value = "dispensa";
  await elements.get("orderOrigin").listeners.change();
  const search = elements.get("itemSearch");
  search.value = "lápis";
  search.listeners.input();
  elements.get("itemSearchResults").children[0].children[0].listeners.click();
  elements.get("itemsBody").rows[0].querySelector(".item-price").value = "3";
  elements.get("orderDescription").value = "Pedido";
  elements.get("deliveryDeadline").value = "2099-12-31";
  for (const id of ["exemptionTerm", "exemptionBudget", "exemptionDemand"]) elements.get(id).files = ["arquivo.pdf"];
  await elements.get("orderForm").listeners.submit({ preventDefault() {} });
  const body = JSON.parse(calls[0].values.order);
  assert.equal(Object.hasOwn(body, "fornecedor"), false);
  assert.equal(Object.hasOwn(body, "codigo_fornecedor"), false);
  assert.equal(body.itens[0].valor_unitario, 3);
});

test("ao retornar atualiza opções e pesquisa sem perder itens ou seleções", async () => {
  const { elements, events, data } = await setup();
  elements.get("orderTender").value = "t1";
  elements.get("orderDepartment").value = "d1";
  elements.get("deliveryLocation").value = "l1";
  elements.get("orderDepartment").listeners.change();
  await new Promise((resolve) => setImmediate(resolve));
  const search = elements.get("itemSearch");
  search.value = "papel";
  search.listeners.input();
  elements.get("itemSearchResults").children[0].children[0].listeners.click();
  const row = elements.get("itemsBody").rows[0];
  row.querySelector(".item-quantity").value = "4";
  data.locations = [...data.locations, { id: "l2", name: "Novo local" }];
  data.candidates = [...data.candidates, { id: "i3", description: "Papel novo", unit: "UN", brand: "Marca A", lot: 2, number: 1, available: 8, supplierName: "Fornecedor A", supplierCode: "a".repeat(16), price: 5 }];
  search.value = "novo";
  await events.focus[0]();
  assert.equal(elements.get("deliveryLocation").value, "l1");
  assert.equal(elements.get("deliveryLocation").children[2].value, "l2");
  assert.equal(elements.get("itemsBody").rows[0], row);
  assert.equal(row.querySelector(".item-quantity").value, "4");
  assert.match(elements.get("itemSearchResults").children[0].children[0].textContent, /Papel novo/);
});

test("descrição completa fica acessível pelo ícone na pesquisa de licitação e dispensa", async () => {
  const { elements } = await setup();
  elements.get("orderTender").value = "t1";
  elements.get("orderDepartment").value = "d1";
  elements.get("orderDepartment").listeners.change();
  await new Promise((resolve) => setImmediate(resolve));
  const search = elements.get("itemSearch");
  search.value = "qualidade";
  search.listeners.input();
  let [select, info, detail] = elements.get("itemSearchResults").children[0].children;
  assert.match(select.textContent, /Papel A4/);
  assert.doesNotMatch(select.textContent, /qualidade/);
  assert.equal(detail.hidden, true);
  info.listeners.click();
  assert.equal(detail.hidden, false);
  assert.equal(info["aria-expanded"], "true");
  assert.equal(detail.textContent, "Papel sulfite branco de alta qualidade");
  info.listeners.click();
  assert.equal(detail.hidden, true);
  assert.equal(elements.get("itemsBody").rows.length, 0);
  elements.get("orderOrigin").value = "dispensa";
  await elements.get("orderOrigin").listeners.change();
  search.value = "preto";
  search.listeners.input();
  [select, info, detail] = elements.get("itemSearchResults").children[0].children;
  assert.match(select.textContent, /Lápis/);
  assert.doesNotMatch(select.textContent, /preto/);
  info.listeners.click();
  assert.equal(detail.textContent, "Lápis preto");
  assert.equal(detail.hidden, false);
});

test("edição preserva item e bloqueia alterações quando há cancelamento pendente", async () => {
  const order = { id: "PED-000001", data: "2026-12-04", data_entrega: "2026-12-15", descricao: "Pedido",
    fornecedor: "Fornecedor A", codigo_fornecedor: "a".repeat(16), AF: "", tipo_documento: "AF", tenderId: "t1",
    departmentId: "d1", deliveryLocationId: "l1", comentarios: [], cancelamentos: [{ status: "pendente" }],
    itens: [{ tenderItemId: "i1", descricao: "Papel A4", quantidade: 2, quantidade_entregue: 0, valor_unitario: 5 }] };
  const { elements } = await setup(order);
  const row = elements.get("itemsBody").rows[0];
  assert.equal(row.querySelector(".item-catalog").value, "i1");
  assert.equal(row.querySelector(".item-brand").value, "Marca A");
  assert.equal(row.querySelector(".item-quantity").readOnly, true);
  assert.equal(row.querySelector(".remove-item").disabled, true);
  assert.equal(elements.get("itemSearchField").hidden, true);
  assert.equal(elements.get("supplier").value, "Fornecedor A");
  assert.equal(elements.get("supplier").readOnly, true);
});

test("exclusão exige confirmação e envia versão do pedido", async () => {
  const order = { id: "PED-000001", versao: 3, data: "2026-12-04", data_entrega: "2026-12-15",
    descricao: "Pedido", fornecedor: "Loja", codigo_fornecedor: "a".repeat(16), comentarios: [], itens: [] };
  const cancelled = await setup(order, "comprador", { confirm: false });
  await cancelled.elements.get("deleteOrder").listeners.click();
  assert.equal(cancelled.calls.length, 0);
  const accepted = await setup(order);
  assert.equal(accepted.elements.get("deleteOrder").hidden, false);
  await accepted.elements.get("deleteOrder").listeners.click();
  assert.equal(accepted.calls[0].url, "/api/orders/PED-000001");
  assert.equal(accepted.calls[0].options.method, "DELETE");
  assert.equal(accepted.calls[0].options.auth, true);
  assert.equal(JSON.parse(accepted.calls[0].options.body).versao, 3);
  assert.equal(accepted.window.location.href, "pedidos.html");
});

test("erro de exclusão permanece na edição e permite tentar novamente", async () => {
  const order = { id: "PED-000001", versao: 1, data: "2026-12-04", data_entrega: "2026-12-15",
    descricao: "Pedido", fornecedor: "Loja", codigo_fornecedor: "a".repeat(16), comentarios: [], itens: [] };
  const { elements, window } = await setup(order, "comprador", { error: "Pedido alterado." });
  await elements.get("deleteOrder").listeners.click();
  assert.equal(elements.get("formError").textContent, "Pedido alterado.");
  assert.equal(elements.get("deleteOrder").disabled, false);
  assert.equal(elements.get("submitOrder").disabled, false);
  assert.equal(window.location.href, "");
});
