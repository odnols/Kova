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
