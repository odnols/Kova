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
      addEventListener(type, handler) { this.listeners[type] = handler; }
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
  const base = { descricao: "Pedido", fornecedor: "Empresa", status: "em aberto", total: 40,
    itens: ["Papel", "Caneta", "Livro", "Caderno"].map((descricao) => ({ descricao, quantidade: 2 })) };
  const orders = [
    { ...base, id: "PED-1", identifier: "2026-AF-3949", data_entrega: "2000-01-01",
      deliveryLocationId: "z", deliveryLocation: { name: "Zeta", description: "Rua <Z>" } },
    { ...base, id: "PED-2", identifier: "2026-OS-42", data_entrega: "2099-12-31",
      deliveryLocationId: "a", deliveryLocation: { name: "Alfa", description: "Rua A" } },
    { ...base, id: "PED-3", status: "concluido", deliveryLocation: null },
    { ...base, id: "PED-7", identifier: "2026-AF-3950", deliveryLocationId: "a",
      deliveryLocation: { name: "Alfa", description: "Rua A" } },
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
  assert.doesNotMatch(html, /Caderno|PED-4|PED-5|PED-6/);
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
