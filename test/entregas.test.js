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
      dataset: {}, attributes: {}, filters: [],
      classList: { toggle(name, value) { this[name] = value; } },
      replaceChildren() { this.innerHTML = ""; },
      addEventListener(type, handler) { this.listeners[type] = handler; },
      contains() { return true; },
      querySelectorAll() { return this.filters; },
      setAttribute(name, value) { this.attributes[name] = value; }
    });
    return elements.get(id);
  };
  get("deliveryModeFilters").filters = ["delivery", "pickup"].map((mode) => ({
    dataset: { deliveryMode: mode }, attributes: {}, classList: { toggle(name, value) { this[name] = value; } },
    setAttribute(name, value) { this.attributes[name] = value; }
  }));
  const window = {
    addEventListener(type, handler) { events[type] = handler; },
    OrderData: {
      shortItemDescription: orderDataWindow.OrderData.shortItemDescription,
      pickupLocationDescription: orderDataWindow.OrderData.pickupLocationDescription,
      formatDeliveryAddress: orderDataWindow.OrderData.formatDeliveryAddress,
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
  assert.match(html, /data-unit="Caixa &quot;grande&quot;"/);
  assert.match(html, /<div class="table-scroll"><table class="items-table consolidated-table">/);
  assert.doesNotMatch(html, /PED-3|PED-4|PED-5|PED-6|PED-9|PED-10/);
});

test("endereço de entrega exibe o CEP ao final também quando recebido em campos estruturados", async () => {
  const base = { descricao: "Pedido", fornecedor: "Empresa", status: "em aberto", total: 10,
    valor_aberto: 10, itens: [{ descricao: "Material", quantidade: 1, valor_unitario: 10 }] };
  const { get } = await setup([{
    ...base, id: "PED-CEP", identifier: "2026-AF-5001", deliveryLocationId: "loc-1",
    deliveryLocation: { name: "Almoxarifado", cep: "12930-009", number: "117",
      address: "Rua Zeferino de Lima, Centro, Tuiuti - SP" }
  }]);
  assert.match(get("deliveryResults").innerHTML,
    /Rua Zeferino de Lima, n° 117 - Centro - Tuiuti \/ SP; CEP: 12930-009/);
});

test("cada AF mostra até três itens e a quantidade restante, sem limitar OS", async () => {
  const items = ["Primeiro", "Segundo", "Terceiro", "Quarto", "Quinto", "Sexto"]
    .map((descricao) => ({ descricao, quantidade: 1 }));
  const base = { descricao: "Pedido", fornecedor: "Empresa", status: "em aberto",
    total: 10, valor_aberto: 10, deliveryLocationId: "a", deliveryLocation: { name: "Alfa" } };
  const { get } = await setup([
    { ...base, id: "1", identifier: "2026-AF-1", itens: items.slice(0, 1) },
    { ...base, id: "2", identifier: "2026-AF-2", itens: items.slice(0, 3) },
    { ...base, id: "3", identifier: "2026-AF-3", itens: items.slice(0, 4) },
    { ...base, id: "4", identifier: "2026-AF-4", itens: items },
    { ...base, id: "5", identifier: "2026-OS-5", itens: items.slice(0, 4) }
  ]);
  const cards = get("deliveryResults").innerHTML.split('<article class="supplier-card">').slice(1)
    .map((card) => card.slice(0, card.indexOf("</article>")));
  assert.equal(cards.length, 5);
  assert.match(cards[0], /Primeiro/);
  assert.doesNotMatch(cards[0], /Segundo|\(\+/);
  assert.match(cards[1], /Terceiro/);
  assert.doesNotMatch(cards[1], /Quarto|\(\+/);
  assert.match(cards[2], /Terceiro/);
  assert.doesNotMatch(cards[2], /Quarto/);
  assert.match(cards[2], /4 itens \(\+1\)/);
  assert.match(cards[3], /6 itens \(\+3\)/);
  assert.doesNotMatch(cards[3], /Quarto|Quinto|Sexto/);
  assert.match(cards[4], /Quarto/);
  assert.doesNotMatch(cards[4], /\(\+/);
});

test("total do endereço soma saldos de AFs e OS, mantendo resumo apenas de AFs", async () => {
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
  assert.match(alfa, /Valor em aberto das AFs e OS do endereço: <strong>R\$ 34\.00/);
  assert.doesNotMatch(alfa, /2026-AF-3/);
  assert.match(alfa, /Total <strong>R\$ 40\.00/);
  assert.match(summary, /AF 1/);
  assert.match(summary, /AF 2/);
  assert.doesNotMatch(summary, /AF 3|OS 4|AF 5|Item secreto/);
  assert.match(summary, /Em aberto: <strong>R\$ 4\.00/);
  assert.doesNotMatch(summary, /R\$ 10\.00/);
  assert.match(summary, /Valor em aberto das AFs listadas: <strong>R\$ 24\.00/);
  assert.match(html, /Valor em aberto das AFs e OS do endereço: <strong>R\$ 15\.00/);
});

test("total considera saldo de OS sem AF no endereço ou local de coleta", async () => {
  const base = { descricao: "Serviço", fornecedor: "Empresa", status: "em aberto", total: 40, valor_aberto: 10,
    itens: [], deliveryLocationId: "a", deliveryLocation: { name: "Alfa" } };
  const pickupLocation = { name: "Coleta", address: "Rua B" };
  const { get } = await setup([
    { ...base, id: "1", identifier: "2026-OS-1" },
    { ...base, id: "2", identifier: "2026-OS-2", pickupRequired: true, pickupLocation, valor_aberto: 7 },
    { ...base, id: "3", identifier: "2026-OS-3", status: "concluido", valor_aberto: 15 }
  ]);
  assert.match(get("deliveryResults").innerHTML, /Valor em aberto das AFs e OS do endereço: <strong>R\$ 10\.00/);
  const filters = get("deliveryModeFilters");
  filters.listeners.click({ target: { closest: () => filters.filters[1] } });
  assert.match(get("deliveryResults").innerHTML, /Valor em aberto das AFs e OS do local de coleta: <strong>R\$ 7\.00/);
});

test("resumo usa os mesmos estados de prazo dos cartões e mantém valor em aberto", async () => {
  const base = { descricao: "Pedido", fornecedor: "Empresa", status: "em aberto", total: 10, valor_aberto: 4,
    itens: [], deliveryLocationId: "a", deliveryLocation: { name: "Alfa" } };
  const { get } = await setup([
    { ...base, id: "1", identifier: "2026-AF-1", data_entrega: "2000-01-01" },
    { ...base, id: "2", identifier: "2026-AF-2", data_entrega: "2099-12-31" },
    { ...base, id: "3", identifier: "2026-AF-3", data_entrega: "" }
  ]);
  const html = get("deliveryResults").innerHTML;
  const summary = html.slice(html.indexOf('id="delivery-summary-0"'));
  assert.match(summary, /class="deadline-pill overdue">Prazo de entrega: <strong>2000-01-01/);
  assert.match(summary, /class="deadline-pill on-time">Prazo de entrega: <strong>2099-12-31/);
  assert.match(summary, /class="deadline-pill">Prazo de entrega: <strong>Não informado/);
  assert.match(summary, /class="deadline-pill">Em aberto: <strong>R\$ 4\.00/);
  assert.equal((summary.match(/class="table-document-link"/g) || []).length, 3);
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

test("filtros Entrega e Retirada mantêm pedidos de coleta fora da lista de entrega", async () => {
  const base = { descricao: "Pedido", fornecedor: "Empresa", status: "em aberto", total: 40, valor_aberto: 25,
    itens: [{ descricao: "Item", quantidade: 2 }] };
  const collectionOrder = {
    ...base, id: "PED-RETIRA", identifier: "2026-AF-71", pickupRequired: true,
    pickupLocation: { name: "Almoxarifado", cep: "01001-000", number: "12", address: "Praça da Sé, Centro, São Paulo - SP", complement: "Portão lateral" },
    deliveryLocationId: "delivery", deliveryLocation: { name: "Recebimento", description: "Rua A" }
  };
  const deliveryOrder = {
    ...base, id: "PED-ENTREGA", identifier: "2026-AF-72", pickupRequired: false,
    deliveryLocationId: "delivery", deliveryLocation: { name: "Recebimento", description: "Rua A" }
  };
  const { get } = await setup([collectionOrder, deliveryOrder]);
  const results = get("deliveryResults");
  assert.match(results.innerHTML, /AF 72/);
  assert.doesNotMatch(results.innerHTML, /AF 71|Almoxarifado/);
  const filters = get("deliveryModeFilters");
  const pickupFilter = filters.filters.find((button) => button.dataset.deliveryMode === "pickup");
  const page = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "entregas.html"), "utf8");
  assert.match(page, /data-delivery-mode="pickup"[^>]*>[^<]*Retirada<\/button>/);
  filters.listeners.click({ target: { closest: () => pickupFilter } });
  assert.match(results.innerHTML, /AF 71/);
  assert.match(results.innerHTML, /Almoxarifado/);
  assert.match(results.innerHTML, /CEP: 01001-000, Nº 12/);
  assert.doesNotMatch(results.innerHTML, /AF 72|Recebimento/);
  const deliveryFilter = filters.filters.find((button) => button.dataset.deliveryMode === "delivery");
  filters.listeners.click({ target: { closest: () => deliveryFilter } });
  assert.match(results.innerHTML, /AF 72/);
  assert.doesNotMatch(results.innerHTML, /AF 71/);
});
