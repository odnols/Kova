"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function setup(fetch, options = {}) {
  let now = 0;
  class Clock extends Date {
    static now() { return now; }
  }
  const window = options.window || { API_BASE_URL: "https://api.example.test" };
  if (options.showSystemToast) window.showSystemToast = options.showSystemToast;
  const context = {
    window, fetch, AbortController, FormData, Date: Clock,
    sessionStorage: { getItem: () => "token" }, ...(options.document ? { document: options.document } : {}),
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

test("resposta de inicialização exibe aviso temporário e preserva o erro da requisição", async () => {
  const notifications = [];
  const api = setup(async () => response(503, { error: "API em inicialização." }), {
    showSystemToast: (message, type) => notifications.push([message, type])
  });
  await assert.rejects(api.request("/api/orders"), /API em inicialização\./);
  assert.deepEqual(notifications, [["API em inicialização.", "error"]]);
});

test("outros erros HTTP não são confundidos com inicialização", async () => {
  const notifications = [];
  for (const [status, error] of [[503, "Serviço indisponível."], [400, "API em inicialização."]]) {
    const api = setup(async () => response(status, { error }), {
      showSystemToast: (message, type) => notifications.push([message, type])
    });
    await assert.rejects(api.request("/api/orders"));
  }
  assert.deepEqual(notifications, []);
});

test("espera pela API avisa uma única vez enquanto a inicialização continua", async () => {
  const notifications = [];
  let calls = 0;
  const api = setup(async () => ++calls < 4
    ? response(503, { error: "API em inicialização." }) : response(200, { ready: true }), {
    showSystemToast: (message, type) => notifications.push([message, type])
  });
  await api.waitForApi();
  assert.equal(calls, 4);
  assert.deepEqual(notifications, [["API em inicialização.", "error"]]);
});

test("aviso aguarda a barra superior quando a página ainda está carregando", async () => {
  const notifications = [];
  let onReady;
  const document = { readyState: "loading", addEventListener(type, handler) {
    assert.equal(type, "DOMContentLoaded");
    onReady = handler;
  } };
  const window = { API_BASE_URL: "https://api.example.test" };
  const api = setup(async () => response(503, { error: "API em inicialização." }), { document, window });
  await assert.rejects(api.request("/api/orders"));
  assert.equal(typeof onReady, "function");
  window.showSystemToast = (message, type) => notifications.push([message, type]);
  onReady();
  assert.deepEqual(notifications, [["API em inicialização.", "error"]]);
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

test("edição apresenta CPF/CNPJ somente para leitura sem expor o código interno", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "criar.html"), "utf8");
  assert.match(html, /<label for="supplierDocument">CPF\/CNPJ<\/label><input\s+id="supplierDocument"[^>]*readonly/);
  assert.doesNotMatch(html, /id="supplierCode"|id="copySupplierCode"/);
});

test("barra superior separa ação de sair e marca botões administrativos", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");
  assert.match(css, /\.main-nav \.nav-auth-action \{/);
  assert.match(css, /\.main-nav \.nav-auth-action\.is-danger \{/);
  assert.match(css, /\.admin-search-toolbar \.admin-import-action \{/);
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

test("cancelamento preserva status e data ao salvar, recarregar e reabrir", async () => {
  let stored = { id: "PED-000001", versao: 1, status: "em aberto", itens: [] };
  const calls = [];
  const api = setup(async (url, options) => {
    calls.push({ url, options });
    if (options.method === "PATCH") {
      const { status, cancelledAt, versao } = JSON.parse(options.body);
      assert.equal(versao, stored.versao);
      stored = { ...stored, status, versao: versao + 1 };
      if (cancelledAt) stored.cancelledAt = cancelledAt;
      else delete stored.cancelledAt;
      return response(200, stored);
    }
    return response(200, [stored]);
  });
  const cancelled = await api.setStatus(stored, "cancelado", { cancelledAt: "2026-12-10" });
  assert.equal(cancelled.status, "cancelado");
  assert.equal(cancelled.cancelledAt, "2026-12-10");
  assert.equal(calls[0].options.method, "PATCH");
  const [reloaded] = await api.loadOrders();
  assert.equal(reloaded.status, "cancelado");
  assert.equal(reloaded.cancelledAt, "2026-12-10");
  const reopened = await api.setStatus({ ...reloaded, codigo_compartilhamento: "1234ABCD" }, "em aberto");
  assert.equal(reopened.status, "em aberto");
  assert.equal(reopened.cancelledAt, undefined);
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
