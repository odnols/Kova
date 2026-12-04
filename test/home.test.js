"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("início lista pregões para solicitadores e informa os prazos", async () => {
  const elements = new Map();
  class Element {
    constructor() { this.children = []; this.dataset = {}; this.hidden = false; this.textContent = ""; }
    append(...children) { this.children.push(...children); }
    appendChild(child) { this.children.push(child); }
    replaceChildren(...children) { this.children = children; }
  }
  const document = {
    getElementById(id) { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); },
    createElement() { return new Element(); }
  };
  const values = { kova_token: "token", kova_role: "solicitador" };
  const events = {};
  const window = {
    addEventListener(type, callback) { events[type] = callback; },
    OrderData: { request: async () => ({ today: "2026-12-04", tenders: [
      { name: "Próximo", expiresOn: "2026-12-05" },
      { name: "Futuro", expiresOn: "2027-02-04" },
      { name: "Vence hoje", expiresOn: "2026-12-04" },
      { name: "Antigo" }
    ] }) }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "home.js"), "utf8"), {
    document, window, location: { search: "" }, URLSearchParams, sessionStorage: { getItem: (key) => values[key] || null }
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(elements.get("homeTenders").hidden, false);
  assert.deepEqual(elements.get("homeTendersList").children.map((row) => row.children[1].textContent), [
    "Expirando em 1 dia", "Expirando em 2 meses", "Expirado", "Data de expiração não informada"
  ]);
  values.kova_role = "fornecedor";
  await events.authchange();
  assert.equal(elements.get("homeTenders").hidden, true);
  assert.equal(elements.get("homeTendersList").children.length, 0);
});
