"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

class Element {
  constructor() {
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
  addEventListener(type, callback) { this.listeners[type] = callback; }
  setAttribute(name, value) { this[name] = value; }
  querySelector(selector) {
    if (selector.startsWith("option") || selector === "button") return new Element();
    return this.children.find((child) => selector === 'input[type="number"]' && child.type === "number") || null;
  }
  querySelectorAll(selector) {
    const children = this.children.flatMap((child) => [child, ...child.querySelectorAll(selector)]);
    if (selector === 'input[type="checkbox"]:checked') return children.filter((child) => child.type === "checkbox" && child.checked);
    return [];
  }
}

async function setup() {
  const elements = new Map();
  const events = {};
  const calls = [];
  const suppliers = [{ id: "s1", name: "Fornecedor A" }, { id: "s2", name: "Empresa Açúcar" }];
  const order = { id: "PED-000001", origem: "dispensa", status: "aprovado", versao: 1, data_entrega: "2099-01-01",
    descricao: "Pedido", departmentName: "Saúde", comentarios: [], itens: [
      { codigo: 1, descricao: "Papel", quantidade: 5, valor_unitario: 3 }
    ] };
  const document = {
    getElementById(id) { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); },
    createElement() { return new Element(); }
  };
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedido.html"), "utf8");
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) document.getElementById(match[1]);
  const window = {
    addEventListener(type, callback) { (events[type] ||= []).push(callback); },
    dispatchEvent() {},
    CommentUI: { render() {} },
    OrderData: {
      loadOrders: async () => [order], orderLabel: (value) => value.id, orderIdentifier: (value) => value.id,
      matchesOrderIdentifier: (value, id) => value.id === id, formatDate: (value) => value, money: String,
      supplierKey: (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase(),
      request: async (url, options) => {
        if (url === "/api/suppliers") return [...suppliers];
        if (url.endsWith("/documents")) return [];
        if (url.endsWith("/follow")) return { following: false };
        if (url.endsWith("/formalizations")) { calls.push(JSON.parse(options.body)); return { id: "PED-000002" }; }
        throw new Error(`Rota inesperada: ${url}`);
      }
    }
  };
  const sessionStorage = { getItem: (key) => key === "kova_role" ? "comprador" : "token" };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "pedido.js"), "utf8"), {
    document, window, sessionStorage, location: { search: "?id=PED-000001", href: "https://example.test/pedido.html" },
    history: { replaceState() {} }, URL, URLSearchParams, Event: class {}
  });
  await new Promise((resolve) => setImmediate(resolve));
  return { elements, events, calls, suppliers };
}

test("formalização pesquisa fornecedor sem acentos e exige selecionar um resultado", async () => {
  const { elements, calls } = await setup();
  const row = elements.get("exemptionItems").children[0];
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
