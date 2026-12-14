"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("prévia permite informar marca e expiração e distingue itens desertos", async () => {
  const elements = new Map();
  let releasePreview;
  const pendingPreview = new Promise((resolve) => { releasePreview = resolve; });
  class Element {
    constructor() {
      this.children = []; this.dataset = {}; this.listeners = {}; this.value = "";
      this.validity = { valid: true };
      this.classList = { add() {}, toggle(name, force) { this[name] = force; } };
    }
    set innerHTML(html) {
      for (const match of html.matchAll(/id="([^"]+)"/g)) elements.set(match[1], new Element());
      elements.get("importType").value = "pregoes";
      elements.get("importFile").files = [{ name: "pregao.xlsx" }];
    }
    appendChild(child) { this.children.push(child); }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    before() {}
    setAttribute() {}
    addEventListener(type, callback) { this.listeners[type] = callback; }
    querySelector(selector) {
      if (selector.startsWith("#")) return elements.get(selector.slice(1));
      const field = selector.match(/^\[data-field="(.+)"\]$/)?.[1];
      return this.querySelectorAll("[data-field]").find((input) => input.dataset.field === field);
    }
    querySelectorAll(selector) {
      if (selector !== "[data-field]") return [];
      return this.children.flatMap((child) => [...(child.dataset.field ? [child] : []), ...child.querySelectorAll(selector)]);
    }
    get rows() { return this.children; }
    reportValidity() { return true; }
  }
  const importButton = new Element();
  const document = { currentScript: { src: "https://example.test/js/import-ui.js" },
    createElement: () => new Element(), getElementById: (id) => id === "openImport" ? importButton : new Element(), body: new Element() };
  document.body.dataset.page = "cadastros";
  const calls = [];
  let resultItems = 0;
  const record = { lot: 1, number: 1, description: `Papel\n${"A".repeat(1500)}`, unit: "un", quantity: 5, price: null,
    supplierName: "", supplierCnpj: "", brand: "" };
  const orderDataWindow = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "order-data.js"), "utf8"), { window: orderDataWindow });
  const window = {
    addEventListener() {}, dispatchEvent() {},
    OrderData: { bindUnitPriceInput: orderDataWindow.OrderData.bindUnitPriceInput, request: async (url, options) => {
      calls.push({ url, options });
      return url.endsWith("/preview") ? pendingPreview
        : { suppliers: 0, units: 0, items: resultItems, tenderId: "t1" };
    } }
  };
  class FormData { append() {} }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "import-ui.js"), "utf8"), {
    document, window, URL, FormData, Event: class {}, sessionStorage: { getItem: () => "comprador" }
  });
  assert.equal(importButton.classList.hidden, false);
  const loading = elements.get("previewImport").listeners.click();
  assert.equal(elements.get("importProgress").classList.hidden, false);
  assert.equal(elements.get("importProgressLabel").textContent, "Gerando prévia...");
  const previewData = { name: "Pregão", number: "1/2026", items: Array.from({ length: 401 }, (_, index) => ({ ...record, number: index + 1 })) };
  releasePreview(previewData);
  await loading;
  assert.equal(elements.get("importProgress").classList.hidden, true);
  assert.equal(elements.get("importTenderName").value, "Pregão");
  assert.equal(elements.get("importTenderNumber").value, "1/2026");
  assert.deepEqual(elements.get("importHead").children[0].children.map((cell) => cell.textContent),
    ["Lote", "Item", "Descrição completa", "Marca", "Unidade", "Quantidade", "Preço unitário", "CPF/CNPJ", "Fornecedor"]);
  const row = elements.get("importRows").rows[0];
  assert.equal(row.querySelector('[data-field="description"]').maxLength, 2000);
  assert.equal(row.querySelector('[data-field="quantity"]').step, "1");
  assert.equal(row.querySelector('[data-field="quantity"]').min, "1");
  assert.equal(row.querySelector('[data-field="price"]').step, "0.01");
  const price = row.querySelector('[data-field="price"]');
  assert.equal(price.value, "");
  price.value = "3.2";
  price.listeners.blur();
  assert.equal(price.value, "3.20");
  const brand = row.querySelector('[data-field="brand"]');
  const supplier = row.querySelector('[data-field="supplierName"]');
  assert.equal(brand.required, false);
  supplier.value = "Fornecedor";
  supplier.listeners.input();
  assert.equal(brand.required, true);
  brand.value = "Marca A";
  row.querySelector('[data-field="supplierCnpj"]').value = "12345678000190";
  row.querySelector('[data-field="price"]').value = "3";
  elements.get("importExpiration").value = "2099-12-31";
  await elements.get("importForm").listeners.submit({ preventDefault() {} });
  const body = JSON.parse(calls.find((call) => call.url === "/api/imports").options.body);
  assert.equal(calls.filter((call) => call.url === "/api/imports").length, 1);
  assert.deepEqual(body.batches.map((batch) => batch.length), [200, 200, 1]);
  assert.equal(body.batches[2][0].number, 401);
  assert.equal(body.expiresOn, "2099-12-31");
  assert.equal(body.name, "Pregão");
  assert.equal(body.number, "1/2026");
  assert.equal(body.batches[0][0].brand, "Marca A");
  assert.equal(body.batches[0][0].price, 3);
  assert.equal(body.batches[0][0].description, record.description);
  assert.equal(body.batches[0][0].supplierCnpj, "12345678000190");
  assert.equal(body.batches[0][0].supplierName, "Fornecedor");
  assert.match(elements.get("importStatus").textContent, /0 itens criados/);
  for (const count of [1, 2]) {
    previewData.items = Array(count).fill(record);
    resultItems = count;
    await elements.get("previewImport").listeners.click();
    assert.match(elements.get("importHint").textContent, new RegExp(`^${count} ${count === 1 ? "item" : "itens"}\\.`));
    await elements.get("importForm").listeners.submit({ preventDefault() {} });
    assert.match(elements.get("importStatus").textContent, new RegExp(`${count} ${count === 1 ? "item criado" : "itens criados"}\\.`));
  }
});

test("importações não são inicializadas fora da página de cadastros", () => {
  const document = { body: { dataset: { page: "pedidos" } } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "import-ui.js"), "utf8"), { document });
});

test("botão de importações fica ao lado da pesquisa e fora das guias", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "adm", "cadastros.html"), "utf8");
  const toolbar = html.match(/<div class="admin-search-toolbar">([\s\S]*?)<\/button>\s*<\/div>/)?.[0];
  const tabs = html.match(/<nav class="admin-tabs"[\s\S]*?<\/nav>/)?.[0];
  assert.ok(toolbar);
  assert.ok(tabs);
  assert.match(toolbar, /id="searchCatalog"[\s\S]*id="openImport"[^>]*><span aria-hidden="true">📥<\/span> Importações<\/button>/);
  assert.doesNotMatch(tabs, /id="openImport"/);
  assert.doesNotMatch(html.match(/<nav class="main-nav"[\s\S]*?<\/nav>/)?.[0] || "", /Importações/);
});
