"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

class Element {
  constructor() {
    this.children = [];
    this.style = {};
    this.dataset = {};
    this.listeners = {};
    this.value = "";
    this.textContent = "";
    this.hidden = false;
  }
  append(...children) { this.children.push(...children); }
  appendChild(child) { this.append(child); }
  replaceChildren(...children) { this.children = children; }
  addEventListener(type, callback) { this.listeners[type] = callback; }
  querySelectorAll() { return []; }
  reset() {}
  focus() {}
}

async function setup(endpoint, entry) {
  const elements = new Map();
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, new Element());
      return elements.get(id);
    },
    createElement() { return new Element(); },
    querySelectorAll() { return []; }
  };
  const calls = [];
  const window = {
    location: { search: "" },
    addEventListener() {},
    DepartmentData: { load: async () => [] },
    OrderData: {
      async request(url, options) {
        calls.push({ url, options });
        if (url === "/api/me") return { role: "administrador" };
        if (options.method === "DELETE") return;
        return url === endpoint ? [entry] : [];
      }
    }
  };
  class Option extends Element {
    constructor(label, value) { super(); this.textContent = label; this.value = value; }
  }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "cadastros.js"), "utf8"), {
    document, window, Option, URLSearchParams, confirm: () => true
  });
  await new Promise((resolve) => setImmediate(resolve));
  return { elements, calls };
}

for (const scenario of [
  { endpoint: "/api/units", list: "unitList", field: "unitName", entry: { id: "u1", name: "Unidade" } },
  { endpoint: "/api/catalog-items", list: "itemList", field: "itemName", entry: { id: "i1", name: "Item", unitId: "u1", unit: "Unidade" } },
  { endpoint: "/api/delivery-locations", list: "locationList", field: "locationCEP", entry: { id: "l1", name: "Local", description: "CEP: 12345-678, Nº 10" }, expected: "12345-678" }
]) {
  test(`carrega e permite editar e excluir registros de ${scenario.list}`, async () => {
    const { elements, calls } = await setup(scenario.endpoint, scenario.entry);
    assert.equal(elements.get("catalogAccess").textContent, "");
    assert.equal(elements.get("catalogPanel").hidden, false);
    const row = elements.get(scenario.list).children[0];
    assert.match(row.children[0].innerHTML, new RegExp(scenario.entry.name));
    const [edit, remove] = row.children[1].children;
    edit.listeners.click();
    assert.equal(elements.get(scenario.field).value, scenario.expected || scenario.entry.name);
    await remove.listeners.click();
    assert.ok(calls.some((call) => call.url === `${scenario.endpoint}/${scenario.entry.id}` && call.options.method === "DELETE"));
    assert.equal(elements.get("catalogError").textContent, "");
  });
}
