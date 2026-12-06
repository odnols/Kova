"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function setup(fetch) {
  let now = 0;
  class Clock extends Date {
    static now() { return now; }
  }
  const window = { API_BASE_URL: "https://api.example.test" };
  const context = {
    window, fetch, AbortController, Date: Clock,
    setTimeout(callback, delay) {
      if (delay <= 1000) {
        now += delay;
        queueMicrotask(callback);
      }
      return 1;
    },
    clearTimeout() {}
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "order-data.js"), "utf8"), context);
  return window.OrderData;
}

const response = (status, body = {}) => ({ status, ok: status >= 200 && status < 300, json: async () => body });

test("aguarda inicialização sem enviar credenciais e prossegue quando pronta", async () => {
  const calls = [];
  const api = setup(async (url, options) => {
    calls.push({ url, options });
    if (calls.length === 1) throw new TypeError("network error");
    return calls.length === 2 ? response(503) : response(200, { ready: true });
  });
  await api.waitForApi();
  assert.equal(calls.length, 3);
  for (const call of calls) {
    assert.equal(call.url, "https://api.example.test/api/health");
    assert.equal(call.options.body, undefined);
    assert.equal(call.options.method, undefined);
  }
});

test("interrompe a espera quando a API continua indisponível", async () => {
  let calls = 0;
  const api = setup(async () => { calls++; return response(503); });
  await assert.rejects(api.waitForApi(), /ainda não está disponível/);
  assert.equal(calls, 30);
});

test("não repete erros definitivos nem aceita resposta de saúde inválida", async () => {
  let calls = 0;
  const api = setup(async () => { calls++; return response(404); });
  await assert.rejects(api.waitForApi(), /HTTP 404/);
  assert.equal(calls, 1);
  const invalid = setup(async () => response(200, {}));
  await assert.rejects(invalid.waitForApi(), /resposta de inicialização inválida/);
});

test("edição mostra fornecedor em pedidos de dispensa e licitação", () => {
  const source = fs.readFileSync(path.join(__dirname, "..", "js", "create.js"), "utf8");
  assert.match(source, /exemption = order\.origem === "dispensa"/);
  assert.match(source, /setEditSupplierFields\(exemption \|\| linkedOrder\)/);
  assert.match(source, /for \(const id of \["supplier", "supplierDocument", "supplierCode"\]/);
});

test("barra superior separa ação de sair e marca botões administrativos", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");
  assert.match(css, /\.main-nav \.nav-auth-action \{/);
  assert.match(css, /\.main-nav \.nav-auth-action\.is-danger \{/);
  assert.match(css, /\.admin-tabs \.admin-import-action \{/);
});

test("consulta considera quantidades canceladas nos valores do pedido", () => {
  const api = setup(async () => response(200));
  const order = api.normalizeOrder({ id: "PED-000001", itens: [
    { descricao: "Produto", quantidade: 5, quantidade_entregue: 2, quantidade_cancelada: 1, valor_unitario: 3 }
  ] });
  assert.deepEqual([order.total, order.valor_entregue, order.valor_aberto], [12, 6, 6]);
  assert.throws(() => api.normalizeOrder({ id: "PED-000001", itens: [
    { descricao: "Produto", quantidade: 5, quantidade_entregue: 4, quantidade_cancelada: 2, valor_unitario: 3 }
  ] }), /quantidade ou valor inválido/);
});

test("normalização mantém desdobros e aceita pedidos antigos sem o campo", () => {
  const api = setup(async () => response(200));
  const order = { id: "PED-000001", itens: [] };
  assert.deepEqual(Array.from(api.normalizeOrder(order).desdobros), []);
  assert.deepEqual(Array.from(api.normalizeOrder({ ...order, desdobros: [3, 10] }).desdobros), [3, 10]);
  for (const desdobros of [[0], [-1], [1.5], [2, 2], ["2"], null]) {
    assert.throws(() => api.normalizeOrder({ ...order, desdobros }), /desdobros inválidos/);
  }
});

test("links usam ano, tipo e número e preservam identificadores antigos", () => {
  const api = setup(async () => response(200));
  const order = { id: "PED-000001", identificado: true, data: "2026-12-03",
    tipo_documento: "AF", AF: "8835", codigo_documento: "AF8835.2026",
    codigos_documento: ["AF8835.2026", "OS10.2025"] };
  assert.equal(api.orderIdentifier(order), "2026-AF-8835");
  assert.equal(api.matchesOrderIdentifier(order, "2026-AF-8835"), true);
  assert.equal(api.matchesOrderIdentifier(order, "2025-OS-0010"), true);
  assert.equal(api.matchesOrderIdentifier(order, "AF8835.2026"), true);
  assert.equal(api.matchesOrderIdentifier(order, "PED-000001"), true);
  assert.equal(api.matchesOrderIdentifier(order, "2026-OS-8835"), false);
  assert.equal(api.orderIdentifier({ ...order, AF: "008835" }), "2026-AF-8835");
  assert.equal(api.orderIdentifier({ ...order, identificado: false }), "PED-000001");
});
