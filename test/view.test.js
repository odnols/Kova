"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

async function setup({ code = "", error = null } = {}) {
  const elements = new Map();
  const document = { getElementById(id) {
    if (!elements.has(id)) elements.set(id, {
      value: "", innerHTML: "", textContent: "", classList: { add() {}, remove() {} },
      addEventListener() {}
    });
    return elements.get(id);
  } };
  const order = { id: "PED-1", departmentId: "d1", descricao: "Pedido", fornecedor: "Loja",
    codigo_fornecedor: "a".repeat(16), status: "em aberto", itens: [], total: 0, valor_entregue: 0, valor_aberto: 0 };
  const window = {
    OrderData: { money: String, formatDate: String, orderLabel: (item) => item.id, orderIdentifier: (item) => item.id,
      loadOrders: async () => { if (error) throw new Error(error); return [order]; } },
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

test("consulta informa falha de carregamento sem depender do mapa", async () => {
  const elements = await setup({ error: "API indisponível" });
  assert.match(elements.get("ordersList").innerHTML, /API indisponível/);
});
