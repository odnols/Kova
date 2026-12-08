"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const orderDataWindow = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "order-data.js"), "utf8"), { window: orderDataWindow });

async function setup(orders, error = "") {
  const elements = new Map();
  const events = {};
  const state = { token: "token" };
  const get = (id) => {
    if (!elements.has(id)) elements.set(id, {
      innerHTML: "", textContent: "", hidden: true, listeners: {},
      replaceChildren() { this.innerHTML = ""; },
      addEventListener(type, handler) { this.listeners[type] = handler; },
      contains() { return true; }
    });
    return elements.get(id);
  };
  const window = {
    addEventListener(type, handler) { events[type] = handler; },
    OrderData: {
      shortItemDescription: orderDataWindow.OrderData.shortItemDescription,
      loadDeliveryOrders: async () => { if (error) throw new Error(error); return orders; },
      orderIdentifier: (order) => order.identifier || order.id,
      money: (value) => `R$ ${value.toFixed(2)}`,
      formatDate: (value) => value || "Não informado",
      bindDescriptionTooltip: () => () => { get("deliveryDescription").hidden = true; }
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "entregas.js"), "utf8"), {
    window, document: { getElementById: get }, sessionStorage: { getItem: () => state.token }
  });
  await new Promise((resolve) => setImmediate(resolve));
  return { get, events, state };
}

test("agrupa por endereço, mostra até três itens e destaca prazos", async () => {
  const base = { descricao: "Pedido", fornecedor: "Empresa", status: "em aberto", total: 40, valor_aberto: 25,
    itens: ["Papel", "Caneta", "Livro", "Caderno"].map((descricao) => ({ descricao, unidade: 'Caixa "grande"', quantidade: 2, lote: "L<1", numero: "2" })) };
  const orders = [
    { ...base, id: "PED-1", identifier: "2026-AF-3949", data_entrega: "2000-01-01",
      deliveryLocationId: "z", deliveryLocation: { name: "Zeta", description: "Rua <Z>" } },
    { ...base, id: "PED-2", identifier: "2026-OS-42", data_entrega: "2099-12-31",
      deliveryLocationId: "a", deliveryLocation: { name: "Alfa", description: "Rua A" } },
    { ...base, id: "PED-3", identifier: "2026-AF-43", status: "concluido", deliveryLocation: null },
    { ...base, id: "PED-7", identifier: "2026-AF-3950", deliveryLocationId: "a",
      deliveryLocation: { name: "Alfa", description: "Rua A" } },
    { ...base, id: "PED-8", identifier: "2026-AF-3951", deliveryLocation: null },
    { ...base, id: "PED-9", status: "formalizado", tipo_documento: "AF", AF: "5092" },
    { ...base, id: "PED-10" },
    { ...base, id: "PED-4", status: "pendente" },
    { ...base, id: "PED-5", status: "indeferido" },
    { ...base, id: "PED-6", pedidoPai: true }
  ];
  const { get } = await setup(orders);
  const html = get("deliveryResults").innerHTML;
  assert.ok(html.indexOf("Alfa") < html.indexOf("Zeta"));
  assert.match(html, /Endereço não informado/);
  assert.match(html, /Rua &lt;Z&gt;/);
  assert.match(html, /href="pedido\.html\?id=2026-AF-3949"[^>]*><span aria-hidden="true">🔗<\/span> AF 3949/);
  assert.match(html, /href="pedido\.html\?id=2026-OS-42"/);
  assert.match(html, /href="pedido\.html\?id=2026-AF-3950"/);
  assert.equal((html.match(/<h2>Alfa<\/h2>/g) || []).length, 1);
  assert.match(html, /deadline-pill overdue/);
  assert.match(html, /deadline-pill on-time/);
  assert.match(html, /4 itens \(\+1\)/);
  assert.match(html, /R\$ 40\.00/);
  assert.match(html, /Em aberto <strong>R\$ 25\.00/);
  assert.match(html, /aria-label="Lote L&lt;1"[^>]*>L&lt;1<\/span><span[^>]*aria-label="Item 2"[^>]*>2<\/span>/);
  assert.match(html, /class="tender-item-value delivery-item-quantity">Qtd\.: 2/);
  assert.match(html, /data-unit="Caixa &quot;grande&quot;"/);
  assert.match(html, /<div class="table-scroll"><table class="items-table consolidated-table">/);
  assert.doesNotMatch(html, /Caderno|PED-3|PED-4|PED-5|PED-6|PED-9|PED-10/);
});

test("resumo mostra apenas AFs em aberto do endereço e totais das AFs", async () => {
  const base = { descricao: "Pedido", fornecedor: "Empresa", data_entrega: "2099-12-31",
    status: "em aberto", itens: [{ descricao: "Item secreto", quantidade: 1 }],
    deliveryLocationId: "a", deliveryLocation: { name: "Alfa" } };
  const { get } = await setup([
    { ...base, id: "1", tipo_documento: "AF", identifier: "2026-AF-1", total: 10, valor_aberto: 4 },
    { ...base, id: "2", tipo_documento: "AF", identifier: "2026-AF-2", total: 20, valor_aberto: 20 },
    { ...base, id: "3", tipo_documento: "AF", identifier: "2026-AF-3", status: "concluido", total: 30, valor_aberto: 0 },
    { ...base, id: "4", tipo_documento: "OS", identifier: "2026-OS-4", total: 40, valor_aberto: 10 },
    { ...base, id: "5", tipo_documento: "AF", identifier: "2026-AF-5", total: 50, valor_aberto: 15,
      deliveryLocationId: "b", deliveryLocation: { name: "Beta" } }
  ]);
  const html = get("deliveryResults").innerHTML;
  const alfa = html.slice(html.indexOf('<h2>Alfa</h2>'), html.indexOf('<h2>Beta</h2>'));
  const summary = alfa.slice(alfa.indexOf('id="delivery-summary-0"'));
  assert.match(alfa, /Valor em aberto das AFs do endereço: <strong>R\$ 24\.00/);
  assert.match(alfa, /Em aberto <strong>R\$ 0\.00/);
  assert.match(alfa, /Total <strong>R\$ 40\.00/);
  assert.match(summary, /AF 1/);
  assert.match(summary, /AF 2/);
  assert.doesNotMatch(summary, /AF 3|OS 4|AF 5|Item secreto/);
  assert.match(summary, /Em aberto: <strong>R\$ 4\.00/);
  assert.doesNotMatch(summary, /R\$ 10\.00/);
  assert.match(summary, /Valor em aberto das AFs listadas: <strong>R\$ 24\.00/);
  assert.match(html, /Valor em aberto das AFs do endereço: <strong>R\$ 15\.00/);
});

test("alternância do resumo afeta apenas o endereço selecionado", async () => {
  const { get } = await setup([]);
  const results = get("deliveryResults");
  const summary = { hidden: true };
  const normal = { hidden: false };
  const section = { querySelector: (selector) => selector === ".delivery-summary" ? summary : normal };
  const button = {
    closest: () => section,
    setAttribute(name, value) { this[name] = value; }
  };
  const event = { target: { closest: () => button } };
  results.listeners.click(event);
  assert.equal(summary.hidden, false);
  assert.equal(normal.hidden, true);
  assert.equal(button["aria-expanded"], "true");
  assert.equal(button.textContent, "Voltar aos cartões");
  results.listeners.click(event);
  assert.equal(summary.hidden, true);
  assert.equal(normal.hidden, false);
  assert.equal(button["aria-expanded"], "false");
});

test("falhas e encerramento de sessão não mantêm entregas antigas", async () => {
  const failed = await setup([], "API indisponível");
  assert.match(failed.get("deliveryStatus").textContent, /API indisponível/);
  const page = await setup([]);
  page.state.token = "";
  await page.events.authchange();
  assert.equal(page.get("deliveryResults").innerHTML, "");
  assert.match(page.get("deliveryStatus").textContent, /Entre na sua conta/);
});
