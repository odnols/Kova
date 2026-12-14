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
    this.offsetWidth = 200;
    this.offsetHeight = 100;
    this.dataset = {};
    this.listeners = {};
    this.classList = { add() {}, remove() {}, toggle() {} };
    this.value = "";
    this.textContent = "";
    this.hidden = false;
    this.checked = false;
    this.validity = { valid: true };
  }
  append(...children) {
    children.forEach((child) => {
      if (typeof child === "string") {
        const text = new Element();
        text.textContent = child;
        child = text;
      }
      child.parent = this;
      this.children.push(child);
    });
  }
  appendChild(child) { this.append(child); }
  replaceChildren(...children) { this.children = []; this.append(...children); }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((child) => child !== this); }
  addEventListener(type, callback) {
    const previous = this.listeners[type];
    this.listeners[type] = previous ? (...args) => { previous(...args); return callback(...args); } : callback;
  }
  dispatchEvent(event) { if (this.listeners[event.type]) this.listeners[event.type](event); }
  setAttribute(name, value) { this[name] = value; }
  closest(selector) { return selector === "button[data-description]" && this.dataset.description ? this : null; }
  contains(other) { return this === other || this.children.some((child) => child.contains(other)); }
  getBoundingClientRect() { return { left: 20, bottom: 40 }; }
  querySelectorAll(selector) {
    return this.children.flatMap((child) => [
      ...((selector.startsWith(".") ? child.className?.split(" ").includes(selector.slice(1)) : child.tagName === selector) ? [child] : []),
      ...child.querySelectorAll(selector)
    ]);
  }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  reset() {}
  focus() { this.focused = true; }
  showModal() { this.open = true; }
  close() { this.open = false; if (this.listeners.close) this.listeners.close(); }
  setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; }
}

async function setup(endpoint, entry, extra = {}) {
  const elements = new Map();
  const tabs = ["tenders", "items", "units", "natures", "locations", "suppliers", "departments", "users"].map((tab) => {
    const button = new Element();
    button.dataset.tab = tab;
    return button;
  });
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, new Element());
      return elements.get(id);
    },
    createElement(tagName) { const element = new Element(); element.tagName = tagName; return element; },
    querySelectorAll(selector) { return selector === "[data-tab]" ? tabs : []; }
  };
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "adm", "cadastros.html"), "utf8");
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) document.getElementById(match[1]);
  for (const [form, fields] of Object.entries(extra.formFields || {})) {
    elements.get(form).querySelectorAll = () => fields.map((id) => elements.get(id));
  }
  const calls = [];
  const alerts = [];
  const events = {};
  const sessionValues = new Map([["kova_token", "token"], ["kova_role", extra.role === undefined ? "administrador" : extra.role]]);
  const sessionStorage = {
    getItem: (key) => sessionValues.get(key) || null,
    setItem: (key, value) => sessionValues.set(key, value),
    removeItem: (key) => sessionValues.delete(key)
  };
  class Event { constructor(type) { this.type = type; } }
  const orderDataWindow = { innerWidth: 800, innerHeight: 600 };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "order-data.js"), "utf8"), { window: orderDataWindow, document, fetch: extra.fetch, Event });
  const window = {
    location: { search: "" },
    addEventListener(type, callback) { (events[type] ||= []).push(callback); },
    dispatchEvent(event) { (events[event.type] || []).forEach((callback) => callback(event)); },
    DepartmentData: {
      load: async () => [...(extra.departments || [])],
      renderChoices(container, entries, selected = []) {
        container.replaceChildren(...entries.map((department) => {
          const label = new Element();
          const input = new Element();
          input.type = "checkbox";
          input.value = department.id;
          input.checked = selected.includes(department.id);
          label.append(input);
          return label;
        }));
      },
      selected: (container) => container.children.filter((label) => label.children[0].checked)
        .map((label) => label.children[0].value)
    },
    OrderData: {
      ...orderDataWindow.OrderData,
      async request(url, options) {
        calls.push({ url, options });
        if (url === "/api/me") return { role: extra.userRole || "administrador" };
        if (options.method === "DELETE") {
          if (extra.onDelete) extra.onDelete(url);
          return;
        }
        if (url === "/api/catalog/deletion-blockers") return extra.blockers || {
          units: {}, natures: {}, items: {}, locations: {}, tenders: {}, departments: {}, suppliers: {}
        };
        if (extra.request) return extra.request(url, options);
        if (url.startsWith("/api/item-natures") && ["POST", "PATCH"].includes(options.method)) {
          return JSON.parse(options.body);
        }
        if (url.startsWith("/api/catalog-items") && ["POST", "PATCH"].includes(options.method)) {
          return JSON.parse(options.body);
        }
        if (url.startsWith("/api/departments") && ["POST", "PATCH"].includes(options.method)) {
          return JSON.parse(options.body);
        }
        if (url.startsWith("/api/tenders/") && options.method === "PUT") return JSON.parse(options.body);
        if (extra.data && extra.data[url]) return extra.data[url];
        if (url === "/api/tenders" && options.method === "POST") {
          return { id: "t-created", ...JSON.parse(options.body) };
        }
        return url === endpoint ? [entry] : [];
      }
    }
  };
  window.confirm = () => true;
  window.alert = (message) => alerts.push(message);
  Object.assign(window, extra.window);
  class Option extends Element {
    constructor(label, value) { super(); this.textContent = label; this.value = value; }
  }
  const context = { document, window, Option, URLSearchParams, sessionStorage, Event, confirm: () => true, fetch: extra.fetch };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "form-changes.js"), "utf8"), context);
  if (extra.runDepartmentScript) {
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "departamentos.js"), "utf8"), context);
  }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "cadastros.js"), "utf8"), context);
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "usuarios.js"), "utf8"), context);
  await new Promise((resolve) => setImmediate(resolve));
  return { elements, calls, alerts, tabs, document, window, events, sessionStorage };
}

const submit = async (form) => form.listeners.submit({ preventDefault() {}, target: form });

test("configuração de pregão separa dados gerais, departamentos vinculados e itens em guias", async () => {
  const { elements } = await setup("", null, { departments: [{ id: "d1", name: "Saúde" }, { id: "d2", name: "Educação" }] });
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "adm", "cadastros.html"), "utf8");
  const generalPane = html.match(/<section id="tenderGeneralPane"[\s\S]*?<\/section>/)[0];
  assert.match(generalPane, /id="tenderName"[\s\S]*id="tenderNumber"[\s\S]*id="tenderExpiresOn"/);
  assert.match(generalPane, /pattern="\[0-9\]\{1,20\}\/\[0-9\]\{4\}"/);
  const itemsPane = html.match(/<section id="tenderItemsPane"[\s\S]*?<\/section>/)[0];
  assert.doesNotMatch(generalPane, /tenderLimitsByDepartment/);
  assert.match(itemsPane, /tenderLimitsByDepartment/);
  assert.match(itemsPane, /Informe o total de cada item\./);
  assert.equal((html.match(/Informe o total de cada item\./g) || []).length, 1);
  assert.equal(elements.get("tenderGeneralPane").hidden, false);
  assert.equal(elements.get("tenderDepartmentsPane").hidden, true);
  assert.equal(elements.get("tenderItemsPane").hidden, true);
  const choices = elements.get("tenderDepartments").children;
  assert.ok(choices.every((choice) => choice.dataset.saved === "false" && choice.dataset.pending === "false"));
  assert.deepEqual(choices.map((choice) => choice.textContent), ["Educação", "Saúde"]);
  elements.get("tenderDepartmentsTab").listeners.click();
  assert.equal(elements.get("tenderGeneralPane").hidden, true);
  assert.equal(elements.get("tenderDepartmentsPane").hidden, false);
  assert.equal(elements.get("tenderDepartments").children.length, 2);
  choices[0].listeners.click();
  assert.equal(choices[0].dataset.pending, "true");
  assert.equal(choices[0]["aria-pressed"], "true");
  elements.get("tenderItemsTab").listeners.click();
  assert.equal(elements.get("tenderDepartmentsPane").hidden, true);
  assert.equal(elements.get("tenderItemsPane").hidden, false);
});

test("departamentos vinculados são ordenados e atualizados ao cadastrar sem recarregar a página", async () => {
  const departments = [{ id: "d1", name: "Saúde" }, { id: "d2", name: "Educação" }];
  const { elements, window } = await setup("", null, { departments });
  const health = elements.get("tenderDepartments").children.find((choice) => choice.dataset.departmentId === "d1");
  health.listeners.click();
  departments.push({ id: "d3", name: "Administração" });
  window.dispatchEvent({ type: "departmentschange" });
  await new Promise((resolve) => setImmediate(resolve));
  const choices = elements.get("tenderDepartments").children;
  assert.deepEqual(choices.map((choice) => choice.textContent), ["Administração", "Educação", "Saúde"]);
  const refreshedHealth = choices.find((choice) => choice.dataset.departmentId === "d1");
  assert.equal(refreshedHealth.dataset.selected, "true");
  assert.equal(refreshedHealth.dataset.pending, "true");
});

test("departamentos vinculados são carregados e salvos com a licitação", async () => {
  const item = { id: "ti1", itemId: "i1", lot: 1, number: 2, price: 3, total: 10,
    winnerMode: "item", supplierId: "s1", brand: "Marca original", allocations: [] };
  const departments = [{ id: "d1", name: "Saúde" }, { id: "d2", name: "Educação" }];
  const { elements, calls } = await setup("", null, { departments, data: {
    "/api/tenders": [{ id: "t1", name: "Pregão", expiresOn: "2099-12-31", departmentIds: ["d1"], items: [item] }],
    "/api/catalog-items": [{ id: "i1", name: "Produto", unitId: "u1", unit: "un" }],
    "/api/suppliers": [{ id: "s1", name: "Fornecedor", cnpj: "12345678000190" }]
  } });
  elements.get("tenderList").children[0].children[1].children.find((button) => button.textContent === "Editar").listeners.click();
  const choices = elements.get("tenderDepartments").children;
  assert.deepEqual(choices.map((choice) => choice.dataset.departmentId), ["d2", "d1"]);
  assert.deepEqual(choices.map((choice) => choice.dataset.selected), ["false", "true"]);
  assert.deepEqual(choices.map((choice) => choice.dataset.saved), ["true", "true"]);
  assert.deepEqual(choices.map((choice) => choice.textContent), ["Educação", "Saúde"]);
  assert.ok(choices.every((choice) => choice.type === "button" && choice.children.length === 0));
  const health = choices.find((choice) => choice.dataset.departmentId === "d1");
  const education = choices.find((choice) => choice.dataset.departmentId === "d2");
  health.listeners.click();
  assert.equal(health.dataset.pending, "true");
  assert.equal(health["aria-pressed"], "false");
  health.listeners.click();
  assert.equal(health.dataset.pending, "false");
  education.listeners.click();
  health.listeners.click();
  assert.deepEqual([education.dataset.pending, health.dataset.pending], ["true", "true"]);
  assert.deepEqual([education["aria-pressed"], health["aria-pressed"]], ["true", "false"]);
  await submit(elements.get("tenderForm"));
  const update = calls.find((call) => call.url === "/api/tenders/t1" && call.options.method === "PUT");
  assert.deepEqual(JSON.parse(update.options.body).departmentIds, ["d2"]);
  const savedChoices = elements.get("tenderDepartments").children;
  assert.deepEqual(savedChoices.map((choice) => choice.dataset.selected), ["true", "false"]);
  assert.ok(savedChoices.every((choice) => choice.dataset.saved === "true" && choice.dataset.pending === "false"));
  const exitEditButton = elements.get("cancelTender");
  assert.equal(exitEditButton.hidden, false);
  exitEditButton.listeners.click();
  assert.equal(exitEditButton.hidden, false);
  assert.ok(elements.get("tenderDepartments").children.every((choice) => choice.dataset.selected === "false"));
});

test("exclusão de licitação solicita confirmação e apresenta erro de pedidos vinculados", async () => {
  const entry = { id: "t1", name: "Pregão", number: "010/2026", items: [] };
  const { elements, calls, alerts } = await setup("/api/tenders", entry, {
    onDelete() { throw new Error("Não é possível excluir uma licitação que possui pedidos."); }
  });
  const row = elements.get("tenderList").children[0];
  const actions = row.children[1];
  const remove = actions.children.find((button) => button.textContent === "Excluir");
  assert.match(row.children[0].children[1].textContent, /010\/2026/);
  assert.ok(actions.children.every((button) => button.className.includes("btn-small")));
  await remove.listeners.click();
  assert.ok(calls.some((call) => call.url === "/api/tenders/t1" && call.options.method === "DELETE"));
  assert.match(alerts[0], /possui pedidos/);
  assert.equal(elements.get("catalogError").textContent, "");
  assert.equal(remove.disabled, false);
});

test("pregões mostram número, prazo e acesso aos pedidos agrupados à direita", async () => {
  const { elements } = await setup("", null, { data: {
    "/api/tenders": [
      { id: "t1", name: "Materiais", number: "010/2026", expiresOn: "2099-12-31", hasOrders: true, items: [] },
      { id: "t2", name: "Serviços", items: [] }
    ]
  } });
  const [withExpiration, withoutExpiration] = elements.get("tenderList").children;
  const details = withExpiration.children[0];
  const actions = withExpiration.children[1];
  assert.equal(details.children[1].textContent, "Número: 010/2026");
  assert.match(details.children[2].textContent, /^Expirando em \d+ (?:dia|dias|mês|meses)$/);
  assert.equal(actions.className, "registration-actions tender-registration-actions");
  assert.equal(actions.children[0].textContent, "Ver pedidos");
  assert.equal(actions.children[0].href, "../pedidos/pedidos.html?tender=t1");
  assert.deepEqual(actions.children.map((button) => button.className), [
    "btn btn-secondary btn-small", "btn btn-secondary btn-small", "btn btn-secondary btn-small btn-danger"
  ]);
  const withoutOrdersActions = elements.get("tenderList").children[1].children[1];
  assert.ok(withoutOrdersActions.children.every((button) => button.textContent !== "Ver pedidos"));
  assert.equal(withoutExpiration.children[0].children[2].textContent, "Sem data de expiração informada");
});

test("guia ATAs lista empresas vencedoras e salva a expiração por empresa", async () => {
  const item = { id: "ti1", itemId: "i1", lot: 1, number: 2, price: 3, total: 10,
    winnerMode: "item", supplierId: "s1", brand: "Marca original", allocations: [] };
  const items = [item, { ...item, id: "ti2", number: 3 }, { ...item, id: "ti3", number: 4, supplierId: "s2" }];
  const { elements, calls } = await setup("", null, { data: {
    "/api/tenders": [{ id: "t1", name: "Pregão", expiresOn: "2099-12-31", items,
      atas: [{ supplierId: "s1", expiresOn: "2027-01-31" }, { supplierId: "s2", expiresOn: "2027-06-30" }] }],
    "/api/catalog-items": [{ id: "i1", name: "Produto", unitId: "u1", unit: "un" }],
    "/api/suppliers": [
      { id: "s1", name: "Fornecedor", cnpj: "12345678000190" },
      { id: "s2", name: "Outra empresa", cnpj: "98765432000100" }
    ]
  } });
  const row = elements.get("tenderList").children[0];
  row.children[1].children.find((button) => button.textContent === "Editar").listeners.click();
  elements.get("tenderAtasTab").listeners.click();
  const atas = elements.get("tenderAtas").children;
  assert.equal(atas.length, 2);
  assert.equal(atas[0].children[0].children[0].textContent, "Fornecedor");
  assert.equal(atas[0].querySelector(".tender-ata-date").value, "2027-01-31");
  assert.equal(atas[1].children[0].children[0].textContent, "Outra empresa");
  assert.equal(atas[1].querySelector(".tender-ata-date").value, "2027-06-30");
  atas[0].querySelector(".tender-ata-date").value = "2028-03-15";
  await submit(elements.get("tenderForm"));
  const update = calls.find((call) => call.url === "/api/tenders/t1" && call.options.method === "PUT");
  assert.deepEqual(JSON.parse(update.options.body).atas, [
    { supplierId: "s1", expiresOn: "2028-03-15" },
    { supplierId: "s2", expiresOn: "2027-06-30" }
  ]);
});

test("solicitações de fornecedor exibem CPF/CNPJ sem expor o código interno", async () => {
  const hash = "a".repeat(16);
  const registrations = [
    { username: "teste", displayName: "Teste", role: "fornecedor", supplierCode: hash,
      supplierName: "Loja", supplierCnpj: "12345678901" },
    { username: "outro", displayName: "Outro", role: "fornecedor", supplierCode: hash }
  ];
  const { elements } = await setup("", null, { data: { "/api/registrations": registrations } });
  const rows = elements.get("registrationsList").children;
  assert.equal(rows[0].children[0].children[2].textContent, "Fornecedor: Loja · CPF/CNPJ: 123.456.789-01");
  assert.equal(rows[1].children[0].children[2].textContent, "Fornecedor não cadastrado.");
  elements.get("searchCatalog").value = "Teste";
  elements.get("searchCatalog").listeners.input();
  const result = elements.get("catalogSearchResults").children[0].children[1].children[0].children[1].textContent;
  assert.match(result, /CPF\/CNPJ: 123\.456\.789-01/);
  assert.doesNotMatch(result, new RegExp(hash));
});

test("expiração dos pregões segue as faixas de cor da página inicial", async () => {
  const dateAfter = (months, days = 0) => {
    const date = new Date();
    if (months) {
      const currentDay = date.getDate();
      date.setDate(1);
      date.setMonth(date.getMonth() + months);
      const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
      date.setDate(Math.min(currentDay, lastDay));
    }
    date.setDate(date.getDate() + days);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  };
  const { elements } = await setup("", null, { data: {
    "/api/tenders": [
      { id: "expired", name: "Expirado", expiresOn: "2000-01-01", items: [{ supplierId: "s1" }, {}] },
      { id: "failed", name: "Fracassado", expiresOn: "2000-01-01", items: [{}, { supplierId: "" }] },
      { id: "empty", name: "Sem itens", expiresOn: "2000-01-01", items: [] },
      { id: "short", name: "Menos de um mês", expiresOn: dateAfter(0, 10), items: [] },
      { id: "medium", name: "Até três meses", expiresOn: dateAfter(2), items: [] },
      { id: "long", name: "Mais de três meses", expiresOn: dateAfter(4), items: [] }
    ]
  } });
  const expirationClass = (name) => elements.get("tenderList").children
    .find((row) => row.children[0].children[0].textContent.startsWith(name)).children[0].children[2].className;
  elements.get("registeredTendersClosed").listeners.click();
  assert.equal(expirationClass("Expirado"), "deadline-pill expired");
  assert.equal(expirationClass("Fracassado"), "deadline-pill expired");
  const label = (name) => elements.get("tenderList").children
    .find((row) => row.children[0].children[0].textContent.startsWith(name)).children[0].children[2].textContent;
  assert.equal(label("Expirado"), "Expirado");
  assert.equal(label("Fracassado"), "Fracassado");
  assert.equal(label("Sem itens"), "Sem itens cadastrados");
  elements.get("registeredTendersAll").listeners.click();
  assert.equal(expirationClass("Menos"), "deadline-pill overdue");
  assert.equal(expirationClass("Até"), "deadline-pill warning");
  assert.equal(expirationClass("Mais"), "deadline-pill on-time");
});

test("filtros de licitações separam encerradas e próximas antes de limitar aos dez registros", async () => {
  const date = new Date();
  date.setDate(date.getDate() + 10);
  const soon = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const active = Array.from({ length: 11 }, (_, index) => ({
    id: `a${index}`, name: `Ativo ${index}`, expiresOn: "2099-12-31", items: [{ supplierId: "s1" }]
  }));
  const tenders = [
    ...active,
    { id: "soon", name: "Próximo", expiresOn: soon, items: [{ supplierId: "s1" }] },
    { id: "expired", name: "Expirado", expiresOn: "2000-01-01", items: [{ supplierId: "s1" }] },
    { id: "failed", name: "Fracassado", expiresOn: "2000-01-01", items: [{ supplierId: "" }] }
  ];
  const { elements, events } = await setup("", null, { data: { "/api/tenders": tenders } });
  const names = () => elements.get("tenderList").children.map((row) => row.children[0].children[0].textContent);
  assert.equal(names().length, 10);
  elements.get("registeredTendersSoon").listeners.click();
  assert.deepEqual(names(), ["Próximo (1 item)"]);
  assert.equal(elements.get("registeredTendersSoon")["aria-pressed"], "true");
  assert.equal(elements.get("registeredTendersAll")["aria-pressed"], "false");
  await events.focus.at(-1)();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(names(), ["Próximo (1 item)"]);
  elements.get("registeredTendersClosed").listeners.click();
  assert.deepEqual(names(), ["Expirado (1 item)", "Fracassado (1 item)"]);
  tenders.splice(11);
  events.focus.at(-1)();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(names(), []);
  assert.match(elements.get("registeredTendersStatus").textContent, /Nenhuma licitação/);
  elements.get("registeredTendersAll").listeners.click();
  assert.equal(names().length, 10);
  assert.equal(elements.get("registeredTendersClosed")["aria-pressed"], "false");
});

test("departamentos não vinculados permanecem cinza e azul só indica alteração pendente", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");
  assert.match(css, /\.tender-department-chip\s*\{[^}]*background:\s*#edf0f4/s);
  assert.match(css, /\.tender-department-chip\[data-pending="true"\]\s*\{/);
  assert.doesNotMatch(css, /\.tender-department-chip\[data-saved="true"\]\[aria-pressed="false"\]/);
});

test("marca do item da licitação é preenchida, enviada e restaurada na edição", async () => {
  const entry = { id: "ti1", itemId: "i1", lot: 1, number: 2, price: 3, total: 10,
    winnerMode: "item", supplierId: "s1", brand: "Marca original", allocations: [] };
  const { elements, calls } = await setup("", null, { data: {
    "/api/tenders": [{ id: "t1", name: "Pregão", number: "010/2026", expiresOn: "2099-12-31", items: [entry] }],
    "/api/catalog-items": [{ id: "i1", name: "Produto", unitId: "u1", unit: "un" }],
    "/api/suppliers": [{ id: "s1", name: "Fornecedor", cnpj: "12345678000190" }]
  } });
  const newItem = elements.get("tenderItems").children[0];
  assert.equal(newItem.querySelector(".tender-brand").required, false);
  elements.get("tenderList").children[0].children[1].children.find((button) => button.textContent === "Editar").listeners.click();
  const item = elements.get("tenderItems").children[0];
  assert.equal(item.querySelector(".tender-brand").value, "Marca original");
  assert.equal(item.querySelector(".tender-price").value, "3.00");
  assert.equal(item.querySelector(".tender-brand").required, true);
  assert.equal(elements.get("tenderExpiresOn").value, "2099-12-31");
  assert.equal(elements.get("tenderNumber").value, "010/2026");
  elements.get("tenderNumber").value = " 011/2026 ";
  item.querySelector(".tender-brand").value = " Nova marca ";
  await submit(elements.get("tenderForm"));
  const update = calls.find((call) => call.url === "/api/tenders/t1" && call.options.method === "PUT");
  assert.equal(JSON.parse(update.options.body).items[0].brand, "Nova marca");
  assert.equal(JSON.parse(update.options.body).expiresOn, "2099-12-31");
  assert.equal(JSON.parse(update.options.body).number, "011/2026");
});

test("edição de licitação sem número limpa o número carregado anteriormente", async () => {
  const { elements } = await setup("", null, { data: { "/api/tenders": [
    { id: "t1", name: "Primeiro", number: "010/2026", expiresOn: "2099-12-31", items: [] },
    { id: "t2", name: "Segundo", expiresOn: "2099-12-31", items: [] }
  ] } });
  const edit = (index) => elements.get("tenderList").children[index].children[1].children
    .find((button) => button.textContent === "Editar").listeners.click();
  edit(0);
  assert.equal(elements.get("tenderNumber").value, "010/2026");
  edit(1);
  assert.equal(elements.get("tenderNumber").value, "");
});

test("avisa quando a API antiga não confirma o número do pregão salvo", async () => {
  const { elements, calls } = await setup("", null, {
    request: async (url, options) => url === "/api/tenders" && options.method === "POST" ? { id: "t-created" } : []
  });
  elements.get("tenderName").value = "Pregão";
  elements.get("tenderNumber").value = "010/2026";
  elements.get("tenderExpiresOn").value = "2099-12-31";
  await submit(elements.get("tenderForm"));
  assert.match(elements.get("catalogError").textContent, /foi salva, mas a API não confirmou o número/);
  assert.ok(calls.some((call) => call.url === "/api/tenders" && call.options.method === "POST"));
  await submit(elements.get("tenderForm"));
  assert.ok(calls.some((call) => call.url === "/api/tenders/t-created" && call.options.method === "PUT"));
});

test("itens da licitação exibem campos compactos e preservam modalidade do lote", async () => {
  const entry = { id: "ti1", itemId: "i1", lot: 1, number: 2, price: 3, total: 10,
    winnerMode: "lot", supplierId: "s1", brand: "Marca", allocations: [] };
  const { elements, calls } = await setup("", null, { data: {
    "/api/tenders": [{ id: "t1", name: "Pregão", expiresOn: "2099-12-31", items: [entry] }],
    "/api/catalog-items": [{ id: "i1", name: "Produto", unitId: "u1", unit: "un" }],
    "/api/suppliers": [{ id: "s1", name: "Fornecedor", cnpj: "12345678000190" }]
  } });
  elements.get("tenderList").children[0].children[1].children.find((button) => button.textContent === "Editar").listeners.click();
  const original = elements.get("tenderItems").children[0];
  const fields = original.children[0];
  assert.equal(fields.className, "tender-item-fields");
  assert.deepEqual(fields.children.map((field) => field.textContent || field.children[0].textContent),
    ["Lote", "Item", "Produto", "Marca", "Quantidade", "Valor unitário", "Fornecedor vencedor (deixe vazio para item deserto)"]);
  assert.equal(original.querySelector(".tender-winner-mode"), null);
  elements.get("addTenderItem").listeners.click();
  const added = elements.get("tenderItems").children[1];
  added.querySelector(".tender-lot").value = "1";
  added.querySelector(".tender-number").value = "3";
  added.querySelector(".tender-item-select").dataset.id = "i1";
  await submit(elements.get("tenderForm"));
  const update = calls.find((call) => call.url === "/api/tenders/t1" && call.options.method === "PUT");
  assert.deepEqual(JSON.parse(update.options.body).items.map((item) => item.winnerMode), ["lot", "lot"]);
});

test("item novo segue modalidade do vencedor do lote, não de item deserto", async () => {
  const entries = [
    { id: "ti1", itemId: "i1", lot: 1, number: 1, total: 10, winnerMode: "lot", allocations: [] },
    { id: "ti2", itemId: "i1", lot: 1, number: 2, total: 10, price: 3, winnerMode: "item", supplierId: "s1", brand: "Marca", allocations: [] }
  ];
  const { elements, calls } = await setup("", null, { data: {
    "/api/tenders": [{ id: "t1", name: "Pregão", expiresOn: "2099-12-31", items: entries }],
    "/api/catalog-items": [{ id: "i1", name: "Produto", unit: "un" }],
    "/api/suppliers": [{ id: "s1", name: "Fornecedor" }]
  } });
  elements.get("tenderList").children[0].children[1].children.find((button) => button.textContent === "Editar").listeners.click();
  elements.get("addTenderItem").listeners.click();
  const added = elements.get("tenderItems").children[2];
  added.querySelector(".tender-lot").value = "1";
  added.querySelector(".tender-item-select").dataset.id = "i1";
  await submit(elements.get("tenderForm"));
  const update = calls.find((call) => call.url === "/api/tenders/t1" && call.options.method === "PUT");
  assert.equal(JSON.parse(update.options.body).items[2].winnerMode, "item");
});

test("limites por departamento começam desativados e aparecem apenas quando ativados", async () => {
  const entry = { id: "ti1", itemId: "i1", lot: 1, number: 2, price: 3, total: 10,
    winnerMode: "item", supplierId: "s1", brand: "Marca", allocations: [{ departmentId: "d1", limit: 6 }] };
  const { elements, calls } = await setup("", null, { departments: [{ id: "d1", name: "Saúde" }], data: {
    "/api/tenders": [{ id: "t1", name: "Pregão", expiresOn: "2099-12-31", items: [entry] }],
    "/api/catalog-items": [{ id: "i1", name: "Produto", unitId: "u1", unit: "un" }],
    "/api/suppliers": [{ id: "s1", name: "Fornecedor", cnpj: "12345678000190" }]
  } });
  const toggle = elements.get("tenderLimitsByDepartment");
  assert.equal(Boolean(toggle.checked), false);
  assert.equal(elements.get("tenderItems").children[0].querySelector(".tender-allocations").hidden, true);
  elements.get("tenderList").children[0].children[1].children.find((button) => button.textContent === "Editar").listeners.click();
  const item = elements.get("tenderItems").children[0];
  assert.equal(item.querySelector(".tender-allocations").hidden, true);
  assert.equal(item.querySelector(".tender-allocation").value, "6");
  assert.equal(item.querySelector(".tender-allocation").disabled, true);
  toggle.checked = true;
  toggle.listeners.change();
  assert.equal(item.querySelector(".tender-allocations").hidden, false);
  assert.equal(item.querySelector(".tender-allocation").disabled, false);
  await submit(elements.get("tenderForm"));
  const body = JSON.parse(calls.find((call) => call.url === "/api/tenders/t1" && call.options.method === "PUT").options.body);
  assert.equal(body.limitsByDepartment, true);
  assert.deepEqual(body.items[0].allocations, [{ departmentId: "d1", limit: 6 }]);
  assert.equal(toggle.checked, true);
});

test("seleção de departamentos e resumo de limites acompanham as alterações do item", async () => {
  const { elements } = await setup("", null, { departments: [
    { id: "d1", name: "Saúde" }, { id: "d2", name: "Educação" }
  ] });
  const item = elements.get("tenderItems").children[0];
  const allocations = item.querySelector(".tender-allocations");
  const empty = allocations.children[2];
  const allocationList = allocations.children[3];
  const summary = allocations.children[4];
  const total = item.querySelector(".tender-total");
  assert.equal(allocations.children.length, 5);
  assert.deepEqual([...allocationList.children].map((row) => row.dataset.departmentId), ["d2", "d1"]);
  const choices = elements.get("tenderDepartments").children;
  choices.find((choice) => choice.dataset.departmentId === "d1").listeners.click();
  assert.deepEqual([...allocationList.children].map((row) => row.dataset.departmentId), ["d1"]);
  assert.equal(empty.hidden, true);
  assert.match(summary.textContent, /Informe a quantidade/);
  const limit = item.querySelector(".tender-allocation");
  assert.equal(limit.dataset.departmentId, "d1");
  assert.equal(total.step, "1");
  assert.equal(limit.step, "1");
  assert.equal(total.min, "1");
  assert.equal(limit.min, "1");
  total.value = "1.25";
  limit.value = "0.5";
  limit.listeners.input();
  assert.equal(summary.textContent, "Distribuído: 0,5. Ainda não distribuído: 0,75.");
  choices.find((choice) => choice.dataset.departmentId === "d2").listeners.click();
  assert.deepEqual([...allocationList.children].map((row) => row.dataset.departmentId), ["d2", "d1"]);
  assert.equal([...allocationList.children].find((row) => row.dataset.departmentId === "d1").querySelector(".tender-allocation").value, "0.5");
  choices.find((choice) => choice.dataset.departmentId === "d1").listeners.click();
  choices.find((choice) => choice.dataset.departmentId === "d2").listeners.click();
  assert.deepEqual([...allocationList.children].map((row) => row.dataset.departmentId), ["d2", "d1"]);
  assert.equal([...allocationList.children].find((row) => row.dataset.departmentId === "d1").querySelector(".tender-allocation").value, "0.5");
  total.value = "0.25";
  total.listeners.input();
  assert.match(summary.textContent, /excedem a quantidade em 0,25/);
});

test("salvar em uso geral não envia os limites ocultos", async () => {
  const entry = { id: "ti1", itemId: "i1", lot: 1, number: 2, price: 3, total: 10,
    winnerMode: "item", supplierId: "s1", brand: "Marca", allocations: [{ departmentId: "d1", limit: 6 }] };
  const { elements, calls } = await setup("", null, { departments: [{ id: "d1", name: "Saúde" }], data: {
    "/api/tenders": [{ id: "t1", name: "Pregão", expiresOn: "2099-12-31", limitsByDepartment: true, items: [entry] }],
    "/api/catalog-items": [{ id: "i1", name: "Produto", unitId: "u1", unit: "un" }],
    "/api/suppliers": [{ id: "s1", name: "Fornecedor", cnpj: "12345678000190" }]
  } });
  elements.get("tenderList").children[0].children[1].children.find((button) => button.textContent === "Editar").listeners.click();
  const toggle = elements.get("tenderLimitsByDepartment");
  assert.equal(toggle.checked, true);
  toggle.checked = false;
  toggle.listeners.change();
  assert.equal(elements.get("tenderItems").children[0].querySelector(".tender-allocations").hidden, true);
  assert.equal(elements.get("tenderItems").children[0].querySelector(".tender-allocation").disabled, true);
  await submit(elements.get("tenderForm"));
  const body = JSON.parse(calls.find((call) => call.url === "/api/tenders/t1" && call.options.method === "PUT").options.body);
  assert.equal(body.limitsByDepartment, false);
  assert.deepEqual(body.items[0].allocations, []);
});

test("item sem fornecedor é enviado como deserto sem exigir marca ou preço", async () => {
  const { elements, calls } = await setup("", null);
  const item = elements.get("tenderItems").children[0];
  assert.equal(item.querySelector(".tender-brand").required, false);
  assert.equal(item.querySelector(".tender-price").required, false);
  item.querySelector(".tender-item-select").dataset.id = "i1";
  elements.get("tenderName").value = "Pregão";
  elements.get("tenderExpiresOn").value = "2099-12-31";
  await submit(elements.get("tenderForm"));
  const created = calls.find((call) => call.url === "/api/tenders" && call.options.method === "POST");
  const body = JSON.parse(created.options.body);
  assert.equal(body.limitsByDepartment, false);
  assert.deepEqual(body.departmentIds, []);
  const entry = body.items[0];
  assert.equal(entry.supplierId, "");
  assert.equal(entry.brand, "");
  assert.equal(entry.price, null);
  assert.equal(entry.winnerMode, "item");
});

test("cadastros recém-salvos são pesquisáveis na licitação sem perder o formulário", async () => {
  const data = { "/api/catalog-items": [], "/api/suppliers": [] };
  const departments = [];
  const { elements, events } = await setup("", null, {
    departments,
    request: async (url, options) => {
      if (options.method === "POST" && data[url]) {
        const body = JSON.parse(options.body);
        data[url].push({ ...body, id: url === "/api/catalog-items" ? "i1" : "s1", unit: "UN" });
        if (url === "/api/catalog-items") return body;
      }
      return [...(data[url] || [])];
    }
  });
  const section = elements.get("tenderItems").children[0];
  elements.get("tenderName").value = "Pregão em andamento";
  section.querySelector(".tender-brand").value = "Marca preservada";
  elements.get("itemName").value = "Papel novo";
  elements.get("itemType").value = "material";
  elements.get("itemUnit").value = "u1";
  await submit(elements.get("itemForm"));
  elements.get("supplierName").value = "Fornecedor novo";
  await submit(elements.get("supplierForm"));
  departments.push({ id: "d1", name: "Departamento novo" });
  events.departmentschange.forEach((callback) => callback());
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(elements.get("tenderName").value, "Pregão em andamento");
  assert.equal(elements.get("tenderItems").children[0], section);
  assert.equal(section.querySelector(".tender-brand").value, "Marca preservada");
  elements.get("tenderLimitsByDepartment").checked = true;
  elements.get("tenderLimitsByDepartment").listeners.change();
  const fields = section.children[0];
  const choices = [fields.children[2], fields.children[6]];
  for (const [container, query, id] of [[choices[0], "papel", "i1"], [choices[1], "fornecedor", "s1"]]) {
    const input = container.children[0].children[0];
    input.value = query;
    input.listeners.input();
    assert.match(container.children[1].children[0].textContent.toLowerCase(), new RegExp(query));
    container.children[1].children[0].listeners.click();
    assert.equal(input.dataset.id, id);
  }
  assert.equal(section.querySelector(".tender-allocation").dataset.departmentId, "d1");
});

test("guia de usuários exibe contas aprovadas e abre um único formulário para editá-las", async () => {
  const { elements } = await setup("", null, {
    data: {
      "/api/users": [
        { username: "aprovada", displayName: "Conta aprovada", role: "solicitador", accountStatus: "approved", email: "aprovada@example.test" },
        { username: "pendente", displayName: "Conta pendente", role: "solicitador", accountStatus: "pending", email: "pendente@example.test" }
      ],
      "/api/registrations": [{ username: "pendente", displayName: "Conta pendente", role: "solicitador" }]
    }
  });
  const groups = elements.get("usersList").children;
  assert.equal(groups.length, 1);
  assert.equal(groups[0].children[0].textContent, "Solicitadores");
  const users = groups[0].children.slice(1);
  assert.equal(users[0].children[0].children[0].textContent, "Conta aprovada (aprovada)");
  const info = users[0].children[0].children[1];
  assert.equal(info.children[1].textContent, "Solicitador");
  assert.equal(info.children[1].className, "status-pill user-role");
  const approvedStatus = info.children[3];
  assert.equal(approvedStatus.textContent, "Aprovado");
  assert.equal(approvedStatus.className, "status-pill aprovado");
  const pendingStatus = elements.get("registrationsList").children[0].children[0].children[1].children[0];
  assert.equal(pendingStatus.textContent, "Aguardando aprovação");
  assert.equal(pendingStatus.className, "status-pill");
  assert.equal(users[0].children[1].textContent, "Editar");
  await users[0].children[1].listeners.click();
  assert.equal(elements.get("userEditPanel").hidden, false);
  assert.equal(elements.get("editUserDisplayName").value, "Conta aprovada");
  assert.equal(elements.get("editUserEmail").value, "aprovada@example.test");
  assert.equal(elements.get("saveUser").textContent, "Salvar");
  assert.ok(elements.get("cancelUserEdit"));
  elements.get("cancelUserEdit").listeners.click();
  assert.equal(elements.get("userEditPanel").hidden, true);
  assert.equal(elements.get("usersStatus").textContent, "");
});

test("um único salvamento atualiza e-mail e perfil do usuário", async () => {
  const account = { username: "aprovada", displayName: "Conta aprovada", role: "solicitador", accountStatus: "approved", email: "antigo@example.test" };
  const { elements, calls } = await setup("", null, {
    request: async (url, options) => {
      if (url === "/api/users") return [account];
      if (url === `/api/users/${account.username}`) {
        Object.assign(account, JSON.parse(options.body));
        return { ...account, departmentIds: account.departmentIds || [] };
      }
      return [];
    }
  });
  const edit = elements.get("usersList").children[0].children[1].children[1];
  await edit.listeners.click();
  elements.get("editUserEmail").value = "novo@example.test";
  elements.get("editUserRole").value = "comprador";
  await submit(elements.get("userEditForm"));
  assert.deepEqual(calls.filter((call) => call.options.method === "PATCH").map((call) => call.url), [
    "/api/users/aprovada"
  ]);
  assert.equal(elements.get("userEditPanel").hidden, true);
  const group = elements.get("usersList").children[0];
  assert.equal(group.children[0].textContent, "Compradores");
  const info = group.children[1].children[0].children[1];
  assert.equal(info.children[1].textContent, "Comprador");
  assert.equal(info.children[3].textContent, "Aprovado");
});

test("usuários são agrupados por perfil e mantêm o botão de edição", async () => {
  const roles = ["fornecedor", "comprador", "administrador", "solicitador"];
  const { elements } = await setup("", null, {
    data: { "/api/users": roles.map((role) => ({
      username: role, displayName: role, role, accountStatus: "approved"
    })) }
  });
  const groups = elements.get("usersList").children;
  assert.deepEqual(groups.map((group) => group.children[0].textContent),
    ["Administradores", "Compradores", "Solicitadores", "Fornecedores"]);
  for (const group of groups) {
    assert.equal(group.children[1].children[0].children[1].children[1].className, "status-pill user-role");
    assert.equal(group.children[1].children[1].textContent, "Editar");
  }
});

test("filtros exibem apenas o perfil selecionado e indicam usuários bloqueados", async () => {
  const { elements } = await setup("", null, {
    data: { "/api/users": [
      { username: "ana", displayName: "Ana", role: "solicitador", accountStatus: "approved", blocked: true },
      { username: "bia", displayName: "Bia", role: "comprador", accountStatus: "approved" }
    ] }
  });
  const filters = elements.get("userRoleFilters").children;
  assert.deepEqual(filters.map((button) => button.textContent), ["Todos", "Administradores", "Compradores", "Solicitadores", "Fornecedores"]);
  const groups = elements.get("usersList").children;
  const info = groups[1].children[1].children[0].children[1];
  assert.equal(info.children[5].textContent, "Bloqueado");
  assert.equal(info.children[5].className, "status-pill bloqueado");
  filters[2].listeners.click();
  assert.equal(groups[0].hidden, false);
  assert.equal(groups[1].hidden, true);
  assert.equal(filters[2]["aria-pressed"], "true");
  filters[1].listeners.click();
  assert.equal(groups[0].hidden, true);
  assert.match(elements.get("usersStatus").textContent, /Nenhum usuário deste tipo/);
  filters[0].listeners.click();
  assert.equal(groups[1].hidden, false);
});

test("edição permite bloquear, desbloquear e excluir com confirmação", async () => {
  const account = { username: "ana", displayName: "Ana", role: "solicitador", accountStatus: "approved" };
  let present = true;
  const { elements, calls } = await setup("", null, {
    onDelete: (url) => { if (url === "/api/users/ana") present = false; },
    request: async (url, options) => {
      if (url === "/api/users") return present ? [account] : [];
      if (url === "/api/users/ana/block") { account.blocked = JSON.parse(options.body).blocked; return account; }
      return [];
    }
  });
  const open = async () => elements.get("usersList").children[0].children[1].children[1].listeners.click();
  await open();
  await elements.get("blockUser").listeners.click();
  assert.deepEqual(JSON.parse(calls.find((call) => call.url === "/api/users/ana/block").options.body), { blocked: true });
  await open();
  assert.equal(elements.get("blockUser").textContent, "Desbloquear usuário");
  await elements.get("blockUser").listeners.click();
  assert.equal(account.blocked, false);
  await open();
  await elements.get("deleteUser").listeners.click();
  assert.ok(calls.some((call) => call.url === "/api/users/ana" && call.options.method === "DELETE"));
  assert.equal(elements.get("userEditPanel").hidden, true);
  assert.equal(elements.get("usersList").children.length, 0);
});

test("edição corrige somente o nome de exibição e valida nomes inválidos", async () => {
  const account = { username: "ana", displayName: "Nome antigo", role: "comprador", accountStatus: "approved", email: "ana@example.test" };
  const notifications = [];
  const { elements, calls } = await setup("", null, {
    window: { showSystemToast: (message, type) => notifications.push([message, type]) },
    request: async (url, options) => {
      if (url === "/api/users") return [account];
      if (url === "/api/users/ana" && options.method === "PATCH") {
        Object.assign(account, JSON.parse(options.body));
        return account;
      }
      return [];
    }
  });
  await elements.get("usersList").children[0].children[1].children[1].listeners.click();
  elements.get("editUserDisplayName").value = "  x  ";
  await submit(elements.get("userEditForm"));
  assert.match(elements.get("userEditError").textContent, /2 a 120/);
  assert.deepEqual(notifications.pop(), ["Informe o nome ou razão social com 2 a 120 caracteres.", "error"]);
  assert.equal(calls.filter((call) => call.options.method === "PATCH").length, 0);
  elements.get("editUserDisplayName").value = "  Nome corrigido  ";
  await submit(elements.get("userEditForm"));
  const update = calls.find((call) => call.options.method === "PATCH");
  assert.equal(update.url, "/api/users/ana");
  assert.deepEqual(JSON.parse(update.options.body), { displayName: "Nome corrigido" });
  assert.equal(account.username, "ana");
  assert.equal(elements.get("usersList").children[0].children[1].children[0].children[0].textContent, "Nome corrigido (ana)");
  assert.deepEqual(notifications.pop(), ["Alterações de ana salvas.", "success"]);
  assert.equal(elements.get("usersStatus").textContent, "");
});

test("comprador não pode editar o nome de uma conta administradora", async () => {
  const { elements } = await setup("", null, {
    role: "comprador",
    userRole: "comprador",
    data: { "/api/users": [{ username: "admin", displayName: "Admin", role: "administrador", accountStatus: "approved" }] }
  });
  await elements.get("usersList").children[0].children[1].children[1].listeners.click();
  assert.equal(elements.get("editUserDisplayName").disabled, true);
});

test("vínculos de departamentos listam todos os departamentos e salvam alterações sem mudar o perfil", async () => {
  const account = { username: "solicitador", displayName: "Solicitador", role: "solicitador", accountStatus: "approved",
    email: "solicitador@example.test", departmentIds: ["d1"] };
  const departments = [
    { id: "d1", name: "Finanças" },
    { id: "d2", name: "Operações" }
  ];
  const { elements, calls } = await setup("", null, {
    departments,
    request: async (url, options) => {
      if (url === "/api/users") return [account];
      if (url === "/api/users/solicitador") {
        Object.assign(account, JSON.parse(options.body));
        return { ...account, departmentIds: account.departmentIds || [] };
      }
      return [];
    }
  });
  await elements.get("usersList").children[0].children[1].children[1].listeners.click();
  const choices = elements.get("editUserDepartmentOptions").children;
  assert.deepEqual(choices.map((choice) => choice.textContent), ["Finanças", "Operações"]);
  const finance = choices[0];
  const operations = choices[1];
  assert.equal(finance.dataset.selected, "true");
  assert.equal(finance.dataset.pending, "false");
  assert.equal(finance["aria-pressed"], "true");
  assert.equal(operations.dataset.selected, "false");
  assert.equal(operations.dataset.pending, "false");
  finance.listeners.click();
  operations.listeners.click();
  assert.equal(finance.dataset.pending, "true");
  assert.equal(operations.dataset.pending, "true");
  finance.listeners.click();
  assert.equal(finance.dataset.pending, "false");

  await submit(elements.get("userEditForm"));
  const update = calls.find((call) => call.url === "/api/users/solicitador" && call.options.method === "PATCH");
  assert.deepEqual(JSON.parse(update.options.body).departmentIds, ["d1", "d2"]);
  assert.equal(JSON.parse(update.options.body).role, undefined);
});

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
    if (scenario.list === "itemList") {
      assert.equal(row.children[0].children[0].children[0].textContent, scenario.entry.name);
    } else {
      assert.match(row.children[0].innerHTML, new RegExp(scenario.entry.name));
    }
    const [edit, remove] = row.children[1].children;
    edit.listeners.click();
    assert.equal(elements.get(scenario.field).value, scenario.expected || scenario.entry.name);
    const cancel = elements.get(scenario.list === "unitList" ? "cancelUnit" : scenario.list === "itemList" ? "cancelItem" : "cancelLocation");
    assert.equal(cancel.hidden, false);
    cancel.listeners.click();
    assert.equal(cancel.hidden, false);
    edit.listeners.click();
    await remove.listeners.click();
    assert.ok(calls.some((call) => call.url === `${scenario.endpoint}/${scenario.entry.id}` && call.options.method === "DELETE"));
    assert.equal(elements.get("catalogError").textContent, "");
  });
}

test("salva o nome do item e mantém a abreviação antiga ao editar", async () => {
  const entry = { id: "i1", name: "Papel", abbreviation: "PAP", description: "Papel antigo", unitId: "u1", unit: "Unidade", itemType: "material" };
  const notifications = [];
  const { elements, calls } = await setup("/api/catalog-items", entry, {
    window: { showSystemToast: (message, type) => notifications.push([message, type]) }
  });
  elements.get("itemList").children[0].children[2].children[0].listeners.click();
  elements.get("itemName").value = "Papel A4";
  elements.get("itemDescription").value = "Papel branco";
  elements.get("itemType").value = "servico";
  await submit(elements.get("itemForm"));
  const call = calls.find((item) => item.options.method === "PATCH");
  assert.deepEqual(JSON.parse(call.options.body), { name: "Papel A4", abbreviation: "PAP", description: "Papel branco", unitId: "u1", natureId: "", itemType: "servico" });
  assert.deepEqual(notifications.pop(), ["Item salvo.", "success"]);
});

test("erros ao atualizar cadastros aparecem no pop-up do sistema", async () => {
  const notifications = [];
  let unavailable = false;
  const { elements, events } = await setup("", null, {
    window: { showSystemToast: (message, type) => notifications.push([message, type]) },
    request: async (url) => {
      if (unavailable && url === "/api/tenders") throw new Error("API em inicialização.");
      return [];
    }
  });
  unavailable = true;
  events.focus.forEach((handler) => handler());
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(notifications.pop(), ["API em inicialização.", "error"]);
  assert.equal(elements.get("catalogError").textContent, "");
});

test("falha ao salvar cadastro mostra erro sem anunciar sucesso", async () => {
  const notifications = [];
  const { elements } = await setup("", null, {
    window: { showSystemToast: (message, type) => notifications.push([message, type]) },
    request: async (url, options) => {
      if (url === "/api/units" && options.method === "POST") throw new Error("Falha ao salvar.");
      return [];
    }
  });
  elements.get("unitName").value = "Unidade";
  await submit(elements.get("unitForm"));
  assert.deepEqual(notifications, [["Falha ao salvar.", "error"]]);
  assert.equal(elements.get("unitName").value, "Unidade");
});

test("novo item fornece à API uma abreviação derivada do nome", async () => {
  const { elements, calls } = await setup("", null);
  elements.get("itemName").value = "Papel para impressão A4";
  elements.get("itemDescription").value = "Papel branco";
  elements.get("itemUnit").value = "u1";
  elements.get("itemType").value = "patrimonio";
  await submit(elements.get("itemForm"));
  const call = calls.find((item) => item.options.method === "POST");
  assert.deepEqual(JSON.parse(call.options.body), { name: "Papel para impressão A4", abbreviation: "Papel para impressão", description: "Papel branco", unitId: "u1", natureId: "", itemType: "patrimonio" });
});

test("tipo do item é carregado na edição e obrigatório para itens antigos", async () => {
  const { elements, calls } = await setup("", null, { data: { "/api/catalog-items": [
    { id: "i1", name: "Mesa", unitId: "u1", itemType: "patrimonio" },
    { id: "i2", name: "Antigo", unitId: "u1" }
  ] } });
  elements.get("itemList").children[0].children[1].children[0].listeners.click();
  assert.equal(elements.get("itemType").value, "patrimonio");
  elements.get("itemList").children[1].children[1].children[0].listeners.click();
  assert.equal(elements.get("itemType").value, "");
  await submit(elements.get("itemForm"));
  assert.match(elements.get("catalogError").textContent, /Selecione o tipo/);
  assert.equal(calls.some((call) => call.options.method === "PATCH"), false);
  elements.get("itemType").value = "servico";
  await submit(elements.get("itemForm"));
  assert.equal(JSON.parse(calls.find((call) => call.options.method === "PATCH").options.body).itemType, "servico");
});

test("edição em lote permite alterar só o tipo enviando apenas o campo selecionado", async () => {
  const { elements, calls } = await setup("", null, { data: {
    "/api/catalog-items": [
      { id: "i1", name: "Mesa", itemType: "material", natureId: "n1", unitId: "u1" },
      { id: "i2", name: "Cadeira", itemType: "material", natureId: "n2", unitId: "u2" }
    ]
  } });
  for (const row of elements.get("itemList").children) {
    const checkbox = row.children[1];
    checkbox.checked = true;
    checkbox.listeners.change();
  }
  elements.get("bulkTypeSelector").value = "servico";
  elements.get("bulkTypeSelector").listeners.change();
  assert.equal(elements.get("bulkEditApplyBtn").disabled, false);
  await elements.get("bulkEditApplyBtn").listeners.click();
  const updates = calls.filter((call) => call.url.startsWith("/api/catalog-items/") && call.options.method === "PATCH");
  assert.deepEqual(updates.map((update) => [update.url, JSON.parse(update.options.body)]), [
    ["/api/catalog-items/i1", { itemType: "servico" }],
    ["/api/catalog-items/i2", { itemType: "servico" }]
  ]);
});

test("edição em lote permite alterar vários campos sem incluir campos não selecionados", async () => {
  const { elements, calls } = await setup("", null, { data: {
    "/api/item-natures": [{ id: "n1", name: "Consumo" }, { id: "n2", name: "Patrimônio" }],
    "/api/catalog-items": [
      { id: "i1", name: "Mesa", itemType: "material", natureId: "n1", unitId: "u1" },
      { id: "i2", name: "Cadeira", itemType: "material", natureId: "n1", unitId: "u1" }
    ]
  } });
  for (const row of elements.get("itemList").children) {
    const checkbox = row.children[1];
    checkbox.checked = true;
    checkbox.listeners.change();
  }
  elements.get("bulkTypeSelector").value = "patrimonio";
  elements.get("bulkNatureSelector").value = "n2";
  elements.get("bulkTypeSelector").listeners.change();
  await elements.get("bulkEditApplyBtn").listeners.click();
  const updates = calls.filter((call) => call.url.startsWith("/api/catalog-items/") && call.options.method === "PATCH");
  assert.deepEqual(updates.map((update) => [update.url, JSON.parse(update.options.body)]), [
    ["/api/catalog-items/i1", { itemType: "patrimonio", natureId: "n2" }],
    ["/api/catalog-items/i2", { itemType: "patrimonio", natureId: "n2" }]
  ]);
});

test("cadastro de item informa quando a API não confirma o tipo", async () => {
  const { elements } = await setup("", null, {
    request: (url, options) => options.method === "POST" && url === "/api/catalog-items"
      ? Promise.resolve({ id: "i1" }) : Promise.resolve([])
  });
  elements.get("itemType").value = "material";
  await submit(elements.get("itemForm"));
  assert.match(elements.get("catalogError").textContent, /API não confirmou o tipo/);
});

test("naturezas podem ser gerenciadas e vinculadas aos itens pela pesquisa", async () => {
  const { elements, calls } = await setup("", null, { data: {
    "/api/item-natures": [{ id: "n1", name: "Materiais de expediente" }],
    "/api/catalog-items": [{ id: "i1", name: "Papel", abbreviation: "PAP", unitId: "u1", unit: "Unidade", natureId: "n1" }]
  } });
  const search = elements.get("searchCatalog");
  search.value = "expediente";
  search.listeners.input();
  const sections = elements.get("catalogSearchResults").children;
  assert.deepEqual(sections.map((section) => section.children[0].textContent), ["Itens (1)", "Naturezas de itens (1)"]);
  sections[0].children[1].children[1].listeners.click();
  assert.equal(elements.get("itemNature").value, "n1");
  elements.get("itemType").value = "material";
  await submit(elements.get("itemForm"));
  const update = calls.find((call) => call.url === "/api/catalog-items/i1" && call.options.method === "PATCH");
  assert.equal(JSON.parse(update.options.body).natureId, "n1");
  search.value = "expediente";
  search.listeners.input();
  elements.get("catalogSearchResults").children[1].children[1].children[1].listeners.click();
  assert.equal(elements.get("natureName").value, "Materiais de expediente");
  elements.get("natureName").value = "Expediente";
  await submit(elements.get("natureForm"));
  assert.ok(calls.some((call) => call.url === "/api/item-natures/n1" && call.options.method === "PATCH"));
});

test("emoji da natureza aparece na seleção e na pesquisa de itens e naturezas", async () => {
  const { elements } = await setup("", null, { data: {
    "/api/item-natures": [{ id: "n1", name: "Expediente", emoji: "📦" }, { id: "n2", name: "Serviços" }],
    "/api/catalog-items": [{ id: "i1", name: "Papel", natureId: "n1", unit: "Pacote" }]
  } });
  assert.deepEqual(elements.get("itemNature").children.map((option) => [option.value, option.textContent]), [
    ["", "Sem natureza"], ["n1", "📦 Expediente"], ["n2", "Serviços"]
  ]);
  const search = elements.get("searchCatalog");
  search.value = "expediente";
  search.listeners.input();
  const sections = elements.get("catalogSearchResults").children;
  assert.equal(sections[0].children[1].children[0].children[0].textContent, "📦 Papel");
  assert.equal(sections[1].children[1].children[0].children[0].textContent, "📦 Expediente");
  search.value = "📦";
  search.listeners.input();
  assert.deepEqual(elements.get("catalogSearchResults").children.map((section) => section.children[0].textContent),
    ["Itens (1)", "Naturezas de itens (1)"]);
});

test("cadastro de natureza cria registros e informa erro ao excluir natureza vinculada", async () => {
  const { elements, calls } = await setup("", null, {
    data: { "/api/item-natures": [{ id: "n1", name: "Consumo" }] },
    onDelete() { throw new Error("Natureza vinculada a itens."); }
  });
  elements.get("natureName").value = "Combustível";
  await submit(elements.get("natureForm"));
  const creation = calls.find((call) => call.url === "/api/item-natures" && call.options.method === "POST");
  assert.equal(JSON.parse(creation.options.body).name, "Combustível");
  const actions = elements.get("natureList").children[0].children[1].children;
  await actions[1].listeners.click();
  assert.equal(elements.get("catalogError").textContent, "Natureza vinculada a itens.");
  assert.equal(actions[1].disabled, false);
});

test("emoji da natureza é salvo, editado e exibido em pílula apenas nos itens vinculados", async () => {
  const { elements, calls } = await setup("", null, { data: {
    "/api/item-natures": [{ id: "n1", name: "Consumo", emoji: "📦" }, { id: "n2", name: "Antiga" }],
    "/api/catalog-items": [
      { id: "i1", name: "Papel", unit: "Unidade", natureId: "n1" },
      { id: "i2", name: "Caneta", unit: "Unidade", natureId: "n2" },
      { id: "i3", name: "Lápis", unit: "Unidade" }
    ]
  } });
  const summaries = elements.get("itemList").children.map((row) => row.children[0].children[0]);
  assert.equal(summaries[0].children[0].className, "catalog-item-nature");
  assert.equal(summaries[0].children[0].textContent, "📦");
  assert.equal(summaries[0].children[0]["aria-label"], "Natureza: Consumo");
  assert.equal(summaries[0].children[1].textContent, "Papel");
  assert.equal(summaries[1].children[0].textContent, "Caneta");
  assert.equal(summaries[2].children[0].textContent, "Lápis");
  elements.get("natureList").children[0].children[1].children[0].listeners.click();
  assert.equal(elements.get("natureEmoji").value, "📦");
  elements.get("natureEmoji").value = "✏️";
  await submit(elements.get("natureForm"));
  const update = calls.find((call) => call.url === "/api/item-natures/n1" && call.options.method === "PATCH");
  assert.equal(JSON.parse(update.options.body).emoji, "✏️");
  elements.get("natureName").value = "Escritório";
  elements.get("natureEmoji").value = "📎";
  await submit(elements.get("natureForm"));
  const creation = calls.find((call) => call.url === "/api/item-natures" && call.options.method === "POST");
  assert.equal(JSON.parse(creation.options.body).emoji, "📎");
});

test("informa quando a API não confirma o emoji da natureza", async () => {
  const { elements } = await setup("", null, {
    request: (url, options) => options.method === "POST" && url === "/api/item-natures"
      ? Promise.resolve({ id: "n1", name: "Consumo" }) : Promise.resolve([])
  });
  elements.get("natureName").value = "Consumo";
  elements.get("natureEmoji").value = "📦";
  await submit(elements.get("natureForm"));
  assert.match(elements.get("catalogError").textContent, /API não confirmou o emoji/);
  assert.equal(elements.get("natureEmoji").value, "📦");
});

test("fornecedor sem representante é destacado e seus dados adicionais podem ser editados", async () => {
  const entry = { id: "s1", name: "Empresa", cnpj: "12345678000190", address: "Rua A", cep: "12345-678", number: "S/N", complement: "Sala 1", observation: "Fundos", phone: "123", email: "empresa@example.test", representativeCount: 0 };
  const { elements, calls } = await setup("/api/suppliers", entry);
  const row = elements.get("supplierList").children[0];
  assert.equal(row.children[0].children[1].textContent, "12.345.678/0001-90");
  assert.equal(row.children[0].children[2].children[0].textContent, "Sem representantes");
  row.children[1].children[1].listeners.click();
  assert.equal(elements.get("supplierName").value, "Empresa");
  assert.equal(elements.get("supplierCep").value, "12345-678");
  assert.equal(elements.get("supplierNumber").value, "S/N");
  assert.equal(elements.get("supplierComplement").value, "Sala 1");
  assert.equal(elements.get("supplierObservation").value, "Fundos");
  elements.get("supplierPhone").value = "456";
  elements.get("supplierObservation").value = "Entrada lateral";
  await submit(elements.get("supplierForm"));
  const call = calls.find((item) => item.url === "/api/suppliers/s1" && item.options.method === "PATCH");
  assert.deepEqual(JSON.parse(call.options.body), { name: "Empresa", cnpj: "12.345.678/0001-90", address: entry.address, cep: entry.cep, number: entry.number, complement: entry.complement, observation: "Entrada lateral", phone: "456", email: entry.email });
});

test("quadro de redefinição acompanha solicitações e mantém erros visíveis", async () => {
  let requests = [];
  let failure = false;
  const { elements, window } = await setup("", null, { request: async (url) => {
    if (url === "/api/password-reset/requests") {
      if (failure) throw new Error("Não foi possível consultar solicitações.");
      return requests;
    }
    return [];
  } });
  const panel = elements.get("passwordResetRequestsPanel");
  assert.equal(panel.hidden, true);
  requests = [{ id: "r1", username: "ana", displayName: "Ana", email: "ana@example.test",
    code: "123456", status: "pending", requestedAt: "2026-12-01T12:00:00Z", expiresAt: "2026-12-02T12:00:00Z" }];
  window.dispatchEvent({ type: "userschange" });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(panel.hidden, false);
  assert.equal(elements.get("passwordResetRequestsList").children.length, 1);
  requests = [];
  window.dispatchEvent({ type: "userschange" });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(panel.hidden, true);
  failure = true;
  window.dispatchEvent({ type: "userschange" });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(panel.hidden, false);
  assert.match(elements.get("passwordResetRequestsError").textContent, /Não foi possível consultar/);
});

test("fornecedor mostra alertas, representantes e permite exclusão sem vínculos", async () => {
  const { elements, calls } = await setup("", null, { data: {
    "/api/suppliers": [
      { id: "s1", name: "Incompleto", cnpj: "12345678901", representativeCount: 0 },
      { id: "s2", name: "Completo", cnpj: "12345678000190", address: "Rua", phone: "123", email: "a@b.test", representativeCount: 1 }
    ],
    "/api/suppliers/s2/representatives": [{ username: "ana", displayName: "Ana" }]
  } });
  const [first, second] = elements.get("supplierList").children;
  assert.equal(first.children[0].children[1].textContent, "123.456.789-01");
  assert.deepEqual(first.children[0].children[2].children.map((badge) => badge.textContent), ["Sem representantes", "Cadastro incompleto"]);
  assert.ok(first.children[0].children[2].children.every((badge) => badge.className === "status-pill supplier-warning"));
  assert.equal(first.children[1].children[0].hidden, true);
  assert.equal(second.children[1].children[0].hidden, false);
  assert.equal(second.children[0].children[2].children.length, 0);
  await second.children[1].children[0].listeners.click();
  assert.equal(elements.get("supplierRepresentativesDialog").open, true);
  assert.equal(elements.get("supplierRepresentativesList").children[0].textContent, "Ana (ana)");
  elements.get("closeSupplierRepresentatives").listeners.click();
  assert.equal(elements.get("supplierRepresentativesDialog").open, false);
  await first.children[1].children[2].listeners.click();
  assert.ok(calls.some((call) => call.url === "/api/suppliers/s1" && call.options.method === "DELETE"));
});

test("falha ao consultar representantes é exibida no diálogo", async () => {
  const { elements } = await setup("", null, { request: async (url) => {
    if (url === "/api/suppliers") return [{ id: "s1", name: "Empresa", cnpj: "12345678901" }];
    if (url === "/api/suppliers/s1/representatives") throw new Error("Falha na consulta.");
    return [];
  } });
  assert.equal(elements.get("supplierList").children[0].children[1].children[0].hidden, false);
  await elements.get("supplierList").children[0].children[1].children[0].listeners.click();
  assert.equal(elements.get("supplierRepresentativesStatus").textContent, "Falha na consulta.");
});

test("botões de exclusão ficam indisponíveis para cadastros vinculados", async () => {
  const blockers = {
    units: { u1: "Unidade vinculada." }, natures: { n1: "Natureza vinculada." },
    items: { i1: "Item vinculado." }, locations: { l1: "Local vinculado." },
    tenders: { t1: "Licitação vinculada." }, departments: { d1: "Departamento vinculado." },
    suppliers: { s1: "Fornecedor vinculado." }
  };
  const { elements } = await setup("", null, { blockers, runDepartmentScript: true,
    departments: [{ id: "d1", name: "Setor" }],
    data: {
      "/api/units": [{ id: "u1", name: "Unidade" }],
      "/api/item-natures": [{ id: "n1", name: "Natureza" }],
      "/api/catalog-items": [{ id: "i1", name: "Item", unitId: "u1", unit: "Unidade" }],
      "/api/delivery-locations": [{ id: "l1", name: "Local", description: "" }],
      "/api/tenders": [{ id: "t1", name: "Licitação", items: [] }],
      "/api/suppliers": [{ id: "s1", name: "Fornecedor", cnpj: "12345678901" }]
    }
  });
  for (const [list, key, id] of [
    ["unitList", "units", "u1"], ["natureList", "natures", "n1"], ["itemList", "items", "i1"],
    ["locationList", "locations", "l1"], ["tenderList", "tenders", "t1"],
    ["departmentList", "departments", "d1"], ["supplierList", "suppliers", "s1"]
  ]) {
    const actions = elements.get(list).children[0].children[1];
    const remove = actions.children.find((button) => button.textContent === "Excluir");
    assert.equal(remove.disabled, true, list);
    assert.equal(remove.title, blockers[key][id]);
  }
});

test("recarrega vínculos quando uma exclusão encontra conflito", async () => {
  const blockers = { units: {}, natures: {}, items: {}, locations: {}, tenders: {}, departments: {}, suppliers: {} };
  const { elements } = await setup("", null, {
    blockers,
    data: { "/api/suppliers": [{ id: "s1", name: "Fornecedor", cnpj: "12345678901" }] },
    onDelete() {
      blockers.suppliers.s1 = "Fornecedor vinculado.";
      throw new Error("Fornecedor vinculado.");
    }
  });
  const remove = elements.get("supplierList").children[0].children[1].children.find((button) => button.textContent === "Excluir");
  assert.equal(remove.disabled, false);
  await remove.listeners.click();
  const refreshed = elements.get("supplierList").children[0].children[1].children.find((button) => button.textContent === "Excluir");
  assert.equal(refreshed.disabled, true);
  assert.equal(refreshed.title, "Fornecedor vinculado.");
  assert.equal(elements.get("catalogError").textContent, "Fornecedor vinculado.");
});

test("CPF e CNPJ de fornecedores são formatados durante digitação e edição", async () => {
  const { elements } = await setup("", null);
  const field = elements.get("supplierCnpj");
  for (const [value, expected] of [
    ["12345678901", "123.456.789-01"],
    ["123456789012", "12.345.678/9012"],
    ["12345678000190", "12.345.678/0001-90"],
    ["12abc34501de67", "12.ABC.345/01DE-67"]
  ]) {
    field.value = value;
    field.selectionStart = field.selectionEnd = value.length;
    field.listeners.input();
    assert.equal(field.value, expected);
    assert.equal(field.selectionStart, expected.length);
  }
  field.value = "12345678901";
  field.selectionStart = field.selectionEnd = 4;
  field.listeners.input();
  assert.equal(field.value, "123.456.789-01");
  assert.equal(field.selectionStart, 5);
});

test("endereço do fornecedor usa CEP e número na prévia e invalida buscas antigas", async () => {
  const urls = [];
  let resolveSearch;
  const fetch = (url) => {
    if (url.includes("viacep")) return Promise.resolve({ ok: true, json: async () => ({ erro: true }) });
    urls.push(url);
    return new Promise((resolve) => { resolveSearch = resolve; });
  };
  const { elements } = await setup("", null, { fetch });
  elements.get("supplierAddress").value = "Rua A, Cidade";
  elements.get("supplierCep").value = "12345678";
  elements.get("supplierCep").listeners.input();
  assert.equal(elements.get("supplierCep").value, "12345-678");
  elements.get("supplierNumber").value = "10";
  const pending = elements.get("supplierMapSearch").listeners.click();
  assert.match(decodeURIComponent(urls[0]), /Rua A, Cidade, 10, 12345-678, Brasil/);
  elements.get("supplierNumber").value = "20";
  elements.get("supplierNumber").listeners.input();
  resolveSearch({ ok: true, json: async () => [{ lat: "-23.55", lon: "-46.63" }] });
  await pending;
  assert.equal(elements.get("supplierMapContainer").hidden, true);
  assert.equal(elements.get("supplierStatus").textContent, "");
});

test("CEP preenche endereço do fornecedor e mantém número e complemento", async () => {
  const fetch = async () => ({ ok: true, json: async () => ({
    logradouro: "Rua A", bairro: "Centro", localidade: "Cidade", uf: "SP"
  }) });
  const { elements } = await setup("", null, { fetch });
  elements.get("supplierNumber").value = "10";
  elements.get("supplierComplement").value = "Sala 2";
  const cep = elements.get("supplierCep");
  cep.value = "12345678";
  cep.listeners.input();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(cep.value, "12345-678");
  assert.equal(elements.get("supplierAddress").value, "Rua A, Centro, Cidade - SP");
  assert.equal(elements.get("supplierNumber").value, "10");
  assert.equal(elements.get("supplierComplement").value, "Sala 2");
  assert.match(elements.get("supplierCepStatus").textContent, /preenchido/);
});

test("consulta de CEP não substitui endereço editado nem aplica resposta antiga", async () => {
  const requests = [];
  const fetch = () => new Promise((resolve) => requests.push(resolve));
  const { elements } = await setup("", null, { fetch });
  const cep = elements.get("supplierCep"), address = elements.get("supplierAddress");
  cep.value = "12345678"; cep.listeners.input();
  address.value = "Endereço digitado";
  requests[0]({ ok: true, json: async () => ({ logradouro: "Rua antiga" }) });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(address.value, "Endereço digitado");
  assert.match(elements.get("supplierCepStatus").textContent, /alterado/);
  cep.value = "87654321"; cep.listeners.input();
  cep.value = "11111111"; cep.listeners.input();
  requests[2]({ ok: true, json: async () => ({ logradouro: "Rua nova" }) });
  await new Promise((resolve) => setImmediate(resolve));
  requests[1]({ ok: true, json: async () => ({ logradouro: "Rua desatualizada" }) });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(address.value, "Rua nova");
});

test("falhas e CEP sem logradouro permitem informar endereço manualmente", async () => {
  let response = { ok: true, json: async () => ({ erro: true }) };
  const { elements } = await setup("", null, { fetch: async () => response });
  const cep = elements.get("supplierCep");
  cep.value = "12345678"; cep.listeners.input();
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(elements.get("supplierCepStatus").textContent, /CEP não encontrado.*manualmente/);
  response = { ok: true, json: async () => ({ localidade: "Cidade", uf: "SP" }) };
  cep.value = "12345679"; cep.listeners.input();
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(elements.get("supplierCepStatus").textContent, /sem logradouro.*manualmente/);
  elements.get("supplierAddress").value = "Rua manual";
  assert.equal(elements.get("supplierAddress").value, "Rua manual");
});

test("prévia do fornecedor exibe o mapa para o endereço pesquisado", async () => {
  let position, zoom;
  const map = { setView(point, value) { zoom = value; return this; }, invalidateSize() {} };
  const leaflet = { map: () => map, tileLayer: () => ({ addTo() {} }),
    marker: (point) => { position = point; return { addTo() { return this; }, remove() {} }; } };
  const fetch = async () => ({ ok: true, json: async () => [{ lat: "-23.55", lon: "-46.63" }] });
  const { elements } = await setup("", null, { fetch, window: { L: leaflet } });
  elements.get("supplierCep").value = "12345-678";
  elements.get("supplierNumber").value = "10";
  await elements.get("supplierMapSearch").listeners.click();
  assert.equal(elements.get("supplierMapContainer").hidden, false);
  assert.deepEqual(Array.from(position), ["-23.55", "-46.63"]);
  assert.ok(zoom >= 18);
});

test("edição de fornecedor antigo não herda campos de outro cadastro", async () => {
  const entry = { id: "s1", name: "Empresa", cnpj: "12345678000190", address: "Rua A", phone: "123", email: "empresa@example.test", representativeCount: 0 };
  const { elements } = await setup("/api/suppliers", entry);
  elements.get("supplierCep").value = "12345-678";
  elements.get("supplierNumber").value = "10";
  elements.get("supplierObservation").value = "Antigo";
  elements.get("supplierList").children[0].children[1].children[1].listeners.click();
  assert.equal(elements.get("supplierCep").value, "");
  assert.equal(elements.get("supplierNumber").value, "");
  assert.equal(elements.get("supplierObservation").value, "");
});

test("descartar fornecedor invalida consulta de CEP ainda pendente", async () => {
  let resolveSearch;
  const { elements } = await setup("", null, { fetch: () => new Promise((resolve) => { resolveSearch = resolve; }) });
  const cep = elements.get("supplierCep"), address = elements.get("supplierAddress");
  elements.get("supplierForm").reset = () => { cep.value = ""; address.value = ""; };
  cep.value = "12345678";
  cep.listeners.input();
  elements.get("cancelSupplier").listeners.click();
  resolveSearch({ ok: true, json: async () => ({ logradouro: "Rua antiga" }) });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(cep.value, "");
  assert.equal(address.value, "");
  assert.equal(elements.get("supplierCepStatus").textContent, "");
});

test("descarte de solicitação limpa os departamentos selecionados sem aprovar", async () => {
  const { elements, calls } = await setup("", null, {
    departments: [{ id: "d1", name: "Saúde" }, { id: "d2", name: "Compras" }],
    data: { "/api/registrations": [{ username: "pendente", displayName: "Conta", role: "solicitador", departmentIds: ["d1"] }] }
  });
  const row = elements.get("registrationsList").children[0];
  const options = row.children[0].children[2].children[1];
  assert.equal(options.children[0].children[0].checked, true);
  const discard = row.children[1].children.find((button) => button.textContent === "Descartar alterações");
  discard.listeners.click();
  assert.ok(options.children.every((label) => !label.children[0].checked));
  assert.equal(calls.some((call) => call.options.method === "PATCH"), false);
});

test("confirma descarte apenas quando campos diferem do estado inicial", async () => {
  let confirms = 0;
  const { elements } = await setup("", null, {
    runDepartmentScript: true,
    formFields: { natureForm: ["natureName"], departmentForm: ["departmentName"], userEditForm: ["editUserEmail"] },
    window: { confirm: () => { confirms++; return false; } }
  });
  for (const [formId, fieldId, cancelId] of [
    ["natureForm", "natureName", "cancelNature"],
    ["departmentForm", "departmentName", "cancelDepartment"],
    ["userEditForm", "editUserEmail", "cancelUserEdit"]
  ]) {
    const form = elements.get(formId), field = elements.get(fieldId);
    form.reset = () => { field.value = ""; };
    field.value = "Alterado";
    elements.get(cancelId).listeners.click();
    assert.equal(field.value, "Alterado");
    field.value = "";
    elements.get(cancelId).listeners.click();
    assert.equal(field.value, "");
  }
  assert.equal(confirms, 3);
});

test("edição sem alterações ou com valores restaurados dispensa confirmação", async () => {
  let confirms = 0;
  const entry = { id: "u1", name: "Unidade", abbreviation: "UN" };
  const { elements } = await setup("/api/units", entry, {
    formFields: { unitForm: ["unitName", "unitAbbreviation"] },
    window: { confirm: () => { confirms++; return false; } }
  });
  const edit = elements.get("unitList").children[0].children[1].children[0];
  const cancel = elements.get("cancelUnit");
  edit.listeners.click();
  cancel.listeners.click();
  assert.equal(confirms, 0);
  edit.listeners.click();
  elements.get("unitName").value = "Alterada";
  cancel.listeners.click();
  assert.equal(confirms, 1);
  assert.equal(elements.get("unitName").value, "Alterada");
  elements.get("unitName").value = "Unidade";
  cancel.listeners.click();
  assert.equal(confirms, 1);
});

test("confirma descarte das alterações nos departamentos da solicitação", async () => {
  let confirms = 0;
  const { elements, window } = await setup("", null, {
    departments: [{ id: "d1", name: "Saúde" }, { id: "d2", name: "Compras" }],
    data: { "/api/registrations": [{ username: "pendente", displayName: "Conta", role: "solicitador", departmentIds: ["d1"] }] },
    window: { confirm: () => { confirms++; return false; } }
  });
  const row = elements.get("registrationsList").children[0];
  const options = row.children[0].children[2].children[1];
  const discard = row.children[1].children.find((button) => button.textContent === "Descartar alterações");
  options.children[1].children[0].checked = true;
  discard.listeners.click();
  assert.equal(confirms, 1);
  assert.equal(options.children[1].children[0].checked, true);
  window.confirm = () => { confirms++; return true; };
  discard.listeners.click();
  assert.ok(options.children.every((label) => !label.children[0].checked));
  discard.listeners.click();
  assert.equal(confirms, 2);
});

test("descartar edição de unidade evita atualizar o registro anterior", async () => {
  const entry = { id: "u1", name: "Unidade", abbreviation: "UN" };
  const { elements, calls } = await setup("/api/units", entry);
  elements.get("unitList").children[0].children[1].children[0].listeners.click();
  elements.get("cancelUnit").listeners.click();
  elements.get("unitName").value = "Nova";
  elements.get("unitAbbreviation").value = "NV";
  await submit(elements.get("unitForm"));
  assert.ok(calls.some((call) => call.url === "/api/units" && call.options.method === "POST"));
  assert.equal(calls.some((call) => call.url === "/api/units/u1" && call.options.method === "PATCH"), false);
});

test("não permite descartar enquanto o cadastro está sendo salvo", async () => {
  let resolveSave;
  const { elements, calls } = await setup("", null, {
    request: (url, options) => options.method === "POST"
      ? new Promise((resolve) => { resolveSave = resolve; })
      : Promise.resolve([])
  });
  elements.get("unitName").value = "Nova";
  const pending = submit(elements.get("unitForm"));
  assert.equal(elements.get("cancelUnit").disabled, true);
  await submit(elements.get("unitForm"));
  assert.equal(calls.filter((call) => call.url === "/api/units" && call.options.method === "POST").length, 1);
  resolveSave({});
  await pending;
  assert.equal(elements.get("cancelUnit").disabled, false);
});

test("edição de unidade preserva descrição antiga não exibida", async () => {
  const entry = { id: "u1", name: "Unidade", abbreviation: "UN", description: "Descrição antiga" };
  const { elements, calls } = await setup("/api/units", entry);
  elements.get("unitList").children[0].children[1].children[0].listeners.click();
  elements.get("unitAbbreviation").value = "UND";
  await submit(elements.get("unitForm"));
  const call = calls.find((item) => item.options.method === "PATCH");
  assert.deepEqual(JSON.parse(call.options.body), { name: "Unidade", abbreviation: "UND", description: "Descrição antiga" });
});

test("lista de itens encurta nomes longos e mostra descrição e unidade", async () => {
  const { elements } = await setup("", null, { data: { "/api/catalog-items": [
    { id: "i1", name: "123456789012345678901234567890X", description: "Descrição completa", unit: "Pacote" },
    { id: "i2", name: "123456789012345678901234567890", unit: "Unidade" }
  ] } });
  const summaries = elements.get("itemList").children.map((row) => row.children[0].children[0]);
  assert.equal(summaries[0].children[0].textContent, "123456789012345678901234567890...");
  assert.equal(summaries[1].children[0].textContent, "123456789012345678901234567890");
  assert.equal(summaries[0].children[1].children[0]["aria-describedby"], "catalog-item-description-0");
  assert.equal(summaries[0].children[1].children[1].children[0].textContent, "Descrição completa");
  assert.equal(summaries[0].children[1].children[1].children[1].textContent, "Pacote");
  assert.equal(summaries[0].children[1].children[1].children[1].className, "requested-item-unit");
  assert.equal(summaries[0].children[2].textContent, "Pacote");
  assert.equal(summaries[1].children[1].children[1].children[0].textContent, summaries[1].children[0].textContent);
});

test("dica do catálogo acompanha o cursor e continua acessível por foco", async () => {
  const { elements } = await setup("", null, { data: { "/api/catalog-items": [
    { id: "i1", name: "Papel", description: "Descrição completa", unit: "Pacote" }
  ] } });
  const summaries = elements.get("itemList").children.map((row) => row.children[0].children[0]);
  const wrapper = summaries[0].children[1];
  const info = wrapper.children[0];
  const detail = wrapper.children[1];
  assert.equal(detail.hidden, true);
  wrapper.listeners.pointerover({ target: info, clientX: 80, clientY: 100 });
  assert.equal(detail.hidden, false);
  assert.equal(detail.style.left, "94px");
  wrapper.listeners.pointermove({ target: info, clientX: 160, clientY: 180 });
  assert.equal(detail.style.left, "174px");
  assert.equal(detail.style.top, "194px");
  const child = new Element();
  info.appendChild(child);
  wrapper.listeners.pointerout({ target: info, relatedTarget: child });
  assert.equal(detail.hidden, false);
  wrapper.listeners.pointerout({ target: info });
  assert.equal(detail.hidden, true);
  wrapper.listeners.focusin({ target: info });
  assert.equal(detail.hidden, false);
  wrapper.listeners.focusout({ target: info });
  assert.equal(detail.hidden, true);
});

test("dica do catálogo apresenta descrição e unidade, sem inventar unidade ausente", async () => {
  const { elements } = await setup("", null, { data: { "/api/catalog-items": [
    { id: "i1", name: "Papel", description: "Papel <completo>", unit: "Pacote" },
    { id: "i2", name: "Antigo" }
  ] } });
  const rows = elements.get("itemList").children;
  const first = rows[0].children[0].children[0].children[1].children[1];
  const second = rows[1].children[0].children[0].children[1].children[1];
  assert.equal(first.children[0].textContent, "Papel <completo>");
  assert.equal(first.children[1].textContent, "Pacote");
  assert.equal(first.children[1].className, "requested-item-unit");
  assert.equal(second.children[0].textContent, "Antigo");
  assert.equal(second.children.length, 1);
});

test("pesquisa reúne categorias e edita o resultado selecionado", async () => {
  const { elements } = await setup("", null, {
    data: {
      "/api/tenders": [{ id: "t1", name: "Pregão papel", items: [] }, { id: "t2", name: "Papelaria", items: [] }],
      "/api/catalog-items": [
        { id: "i1", name: "Folha", abbreviation: "FL", description: "Papel branco", unitId: "u1", unit: "Pacote" },
        { id: "i2", name: "Papelão", unitId: "u1", unit: "Pacote" },
        { id: "i3", name: "Caneta", unitId: "u1", unit: "Pacote" }
      ],
      "/api/units": [{ id: "u1", name: "Pacote de papel", abbreviation: "PCT" }],
      "/api/delivery-locations": [{ id: "l1", name: "Almoxarifado", description: "Entrega de papel" }],
      "/api/registrations": [{ displayName: "Papelaria", username: "empresa", role: "fornecedor" }]
    },
    departments: [{ id: "d1", name: "Papelaria central" }]
  });
  const search = elements.get("searchCatalog");
  search.value = "PAPEL";
  search.listeners.input();
  const results = elements.get("catalogSearchResults");
  assert.equal(results.hidden, false);
  assert.deepEqual(results.children.map((section) => section.children[0].textContent), [
    "Licitações (2)", "Itens (2)", "Unidades de medida (1)", "Locais de entrega (1)",
    "Departamentos (1)", "Solicitações de cadastro (1)"
  ]);
  assert.equal(results.children[3].children[1].children[0].children[0].textContent, "Almoxarifado");
  assert.equal(elements.get("tab-tenders").hidden, true);
  assert.equal(elements.get("tab-items").hidden, true);
  const itemSection = results.children[1];
  itemSection.children[2].children[1].listeners.click();
  assert.equal(search.value, "");
  assert.equal(results.hidden, true);
  assert.equal(elements.get("tab-items").hidden, false);
  assert.equal(elements.get("itemName").value, "Papelão");
  assert.equal(elements.get("itemUnit").value, "u1");
});

test("resultados de todas as categorias editáveis abrem o registro correto, mesmo fora dos recentes", async () => {
  const many = (make) => Array.from({ length: 12 }, (_, index) => make(index + 1));
  const data = {
    "/api/tenders": many((n) => ({ id: `t${n}`, name: `Busca licitação ${n}`, items: [] })),
    "/api/catalog-items": many((n) => ({ id: `i${n}`, name: `Busca item ${n}`, unitId: "u1", unit: "Unidade" })),
    "/api/units": many((n) => ({ id: `u${n}`, name: `Busca unidade ${n}`, abbreviation: `U${n}` })),
    "/api/delivery-locations": many((n) => ({ id: `l${n}`, name: `Busca local ${n}`, description: "CEP: 12345-678, Nº 10" })),
    "/api/suppliers": many((n) => ({ id: `s${n}`, name: `Busca fornecedor ${n}`, cnpj: "12345678000190" }))
  };
  const departments = many((n) => ({ id: `d${n}`, name: `Busca departamento ${n}`, color: "#123456" }));
  const { elements, calls } = await setup("", null, { data, departments, runDepartmentScript: true });
  const search = elements.get("searchCatalog");
  const cases = [
    ["Licitações", "tenders", "tenderName", "Busca licitação 12", "tenderForm", "/api/tenders/t12", "PUT"],
    ["Itens", "items", "itemName", "Busca item 12", "itemForm", "/api/catalog-items/i12", "PATCH"],
    ["Unidades de medida", "units", "unitName", "Busca unidade 12", "unitForm", "/api/units/u12", "PATCH"],
    ["Locais de entrega", "locations", "locationName", "Busca local 12", "locationForm", "/api/delivery-locations/l12", "PATCH"],
    ["Fornecedores", "suppliers", "supplierName", "Busca fornecedor 12", "supplierForm", "/api/suppliers/s12", "PATCH"],
    ["Departamentos", "departments", "departmentName", "Busca departamento 12", "departmentForm", "/api/departments/d12", "PATCH"]
  ];
  for (const [title, tab, field, value, form, url, method] of cases) {
    search.value = "Busca";
    search.listeners.input();
    const section = elements.get("catalogSearchResults").children.find((item) => item.children[0].textContent === `${title} (12)`);
    const action = section.children[12].children[1];
    assert.equal(action.textContent, "Editar");
    action.listeners.click();
    assert.equal(elements.get(`tab-${tab}`).hidden, false);
    assert.equal(elements.get(field).value, value);
    assert.equal(elements.get(field).focused, true);
    if (form === "itemForm") elements.get("itemType").value = "material";
    await submit(elements.get(form));
    assert.ok(calls.some((call) => call.url === url && call.options.method === method), url);
  }
});

test("resultado de solicitação pendente abre a análise da solicitação selecionada", async () => {
  const { elements } = await setup("", null, { data: { "/api/registrations": [
    { displayName: "Busca primeira", username: "primeira", role: "fornecedor" },
    { displayName: "Busca segunda", username: "segunda", role: "fornecedor" }
  ] } });
  elements.get("searchCatalog").value = "Busca";
  elements.get("searchCatalog").listeners.input();
  const action = elements.get("catalogSearchResults").children[0].children[2].children[1];
  assert.equal(action.textContent, "Analisar");
  action.listeners.click();
  assert.equal(elements.get("tab-users").hidden, false);
  assert.equal(elements.get("registrationsList").children[1].children[1].children[0].focused, true);
});

test("solicitações de cadastro aparecem somente enquanto houver pendentes", async () => {
  const pending = [{ username: "novo", displayName: "Novo", role: "solicitador", departmentIds: [] }];
  const { elements, events } = await setup("", null, { data: { "/api/registrations": pending } });
  assert.equal(elements.get("registrationsPanel").hidden, false);
  pending.length = 0;
  events.departmentschange.forEach((callback) => callback());
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(elements.get("registrationsPanel").hidden, true);
  assert.equal(elements.get("registrationsList").children.length, 0);
});

test("pesquisa ignora acentos e restaura a guia anterior quando limpa", async () => {
  const { elements, tabs } = await setup("/api/units", { id: "u1", name: "Quilômetro", abbreviation: "km" });
  tabs.find((tab) => tab.dataset.tab === "units").listeners.click();
  const search = elements.get("searchCatalog");
  search.value = "quilometro";
  search.listeners.input();
  assert.equal(elements.get("catalogSearchResults").children[0].children[0].textContent, "Unidades de medida (1)");
  search.value = "inexistente";
  search.listeners.input();
  assert.equal(elements.get("catalogSearchResults").children[0].textContent, "Nenhum cadastro encontrado.");
  search.value = "";
  search.listeners.input();
  assert.equal(elements.get("catalogSearchResults").hidden, true);
  assert.equal(elements.get("tab-units").hidden, false);
  assert.equal(elements.get("tab-tenders").hidden, true);
});

test("cartões de listas aparecem somente enquanto houver registros", async () => {
  const data = {
    "/api/tenders": [{ id: "t1", name: "Licitação", items: [] }],
    "/api/catalog-items": [{ id: "i1", name: "Papel", unitId: "u1", unit: "Unidade" }],
    "/api/units": [{ id: "u1", name: "Unidade", abbreviation: "UN" }],
    "/api/delivery-locations": [{ id: "l1", name: "Local", description: "CEP: 12345-678, Nº 10" }]
  };
  const { elements, events } = await setup("", null, { data });
  const panels = ["tenderListPanel", "itemListPanel", "unitListPanel", "locationListPanel"];
  for (const id of panels) assert.equal(elements.get(id).hidden, false);
  for (const entries of Object.values(data)) entries.length = 0;
  events.departmentschange.forEach((callback) => callback());
  await new Promise((resolve) => setImmediate(resolve));
  for (const id of panels) assert.equal(elements.get(id).hidden, true);
});

test("listas mostram os 10 cadastros recentes e a pesquisa continua incluindo os demais", async () => {
  const entries = Array.from({ length: 12 }, (_, index) => ({
    id: `i${index + 1}`, name: `Produto ${index + 1}`, unitId: "u1", unit: "Unidade"
  }));
  const { elements } = await setup("", null, { data: { "/api/catalog-items": entries } });
  const list = elements.get("itemList");
  assert.equal(list.children.length, 10);
  assert.equal(list.children[0].children[0].children[0].children[0].textContent, "Produto 1");
  assert.equal(list.children[9].children[0].children[0].children[0].textContent, "Produto 10");
  const search = elements.get("searchCatalog");
  search.value = "Produto 12";
  search.listeners.input();
  const results = elements.get("catalogSearchResults");
  assert.equal(results.children[0].children[0].textContent, "Itens (1)");
  assert.equal(results.children[0].children[1].children[0].children[0].textContent, "Produto 12");
});

test("departamento seleciona e salva endereço padrão entre locais cadastrados", async () => {
  const notifications = [];
  const { elements, calls } = await setup("", null, {
    runDepartmentScript: true,
    window: { showSystemToast: (message, type) => notifications.push([message, type]) },
    departments: [{ id: "d1", name: "Compras", color: "#37c85b", defaultDeliveryLocationId: "l1" }],
    data: { "/api/delivery-locations": [
      { id: "l1", name: "Almoxarifado", description: "Rua A, 10, Centro" },
      { id: "l2", name: "Escola", description: "Rua B, 20" }
    ] }
  });
  const location = elements.get("departmentLocation");
  assert.equal(location.children[1].textContent, "Almoxarifado — Rua A, 10, Centro");
  elements.get("departmentList").children[0].children[1].children[0].listeners.click();
  assert.equal(location.value, "l1");
  assert.equal(elements.get("departmentColor").value, "#37c85b");
  assert.equal(elements.get("departmentColor").style.backgroundColor, "#37c85b");
  location.value = "l2";
  await submit(elements.get("departmentForm"));
  const update = calls.find((call) => call.url === "/api/departments/d1" && call.options.method === "PATCH");
  assert.equal(JSON.parse(update.options.body).defaultDeliveryLocationId, "l2");
  assert.deepEqual(notifications.pop(), ["Departamento salvo.", "success"]);
});

test("cartão de departamentos desaparece após excluir o último registro", async () => {
  const departments = [{ id: "d1", name: "Compras" }];
  const { elements, document, window } = await setup("", null, { departments });
  window.OrderData.request = async (url) => {
    if (url === "/api/catalog/deletion-blockers") return { departments: {} };
    if (url === "/api/delivery-locations") return [];
    departments.length = 0;
  };
  window.confirm = () => true;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "departamentos.js"), "utf8"), {
    document, window, sessionStorage: { getItem: (key) => key === "kova_token" ? "token" : "administrador" },
    Event: class Event { constructor(type) { this.type = type; } }
  });

  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(elements.get("departmentListPanel").hidden, false);
  await elements.get("departmentList").children[0].children[1].children[1].listeners.click();
  assert.equal(elements.get("departmentListPanel").hidden, true);
});

test("departamentos aparecem quando a sessão local tem perfil desatualizado", async () => {
  const { elements, sessionStorage } = await setup("", null, {
    role: "solicitador", userRole: "comprador", runDepartmentScript: true
  });
  assert.equal(sessionStorage.getItem("kova_role"), "comprador");
  assert.equal(elements.get("catalogPanel").hidden, false);
  assert.equal(elements.get("departmentAdminPanel").hidden, false);
  assert.equal(elements.get("departmentListPanel").hidden, true);
});

test("perfil sem permissão não libera o cadastro de departamentos", async () => {
  const { elements, sessionStorage } = await setup("", null, {
    role: "administrador", userRole: "solicitador", runDepartmentScript: true
  });
  assert.equal(sessionStorage.getItem("kova_role"), "solicitador");
  assert.equal(elements.get("departmentAdminPanel").hidden, true);
  assert.match(elements.get("catalogAccess").textContent, /Somente compradores e administradores/);
});

test("salva o nome informado para o local junto ao endereço consultado", async () => {
  const fetch = async (url) => url.includes("viacep")
    ? { ok: true, json: async () => ({ logradouro: "Rua A", bairro: "Centro", localidade: "Cidade", uf: "SP" }) }
    : { ok: false, status: 400 };
  const { elements, calls } = await setup("", null, { fetch });
  elements.get("locationName").value = " Almoxarifado ";
  elements.get("locationCEP").value = "12345-678";
  elements.get("locationNumber").value = "10";
  await submit(elements.get("locationForm"));
  assert.match(elements.get("catalogError").textContent, /Busque o CEP/);
  assert.equal(calls.some((item) => item.options.method === "POST"), false);
  await elements.get("searchLocationBtn").listeners.click();
  await submit(elements.get("locationForm"));
  const call = calls.find((item) => item.url === "/api/delivery-locations" && item.options.method === "POST");
  assert.deepEqual(JSON.parse(call.options.body), { name: "Almoxarifado", description: "CEP: 12345-678, Nº 10 - Rua A, Centro, Cidade - SP" });
});

test("CEP preenche local automaticamente sem substituir complemento", async () => {
  const fetch = async () => ({ ok: true, json: async () => ({
    logradouro: "Rua A", bairro: "Centro", localidade: "Cidade", uf: "SP"
  }) });
  const { elements, calls } = await setup("", null, { fetch });
  elements.get("locationName").value = "Almoxarifado";
  elements.get("locationComplement").value = "Sala 2";
  const cep = elements.get("locationCEP");
  cep.value = "12345678";
  cep.listeners.input();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(cep.value, "12345-678");
  assert.equal(elements.get("locationAddress").value, "Rua A, Centro, Cidade - SP");
  assert.equal(elements.get("locationComplement").value, "Sala 2");
  elements.get("locationNumber").value = "10";
  elements.get("locationNumber").listeners.input();
  assert.equal(elements.get("confirmLocationBtn").hidden, false);
  await submit(elements.get("locationForm"));
  const call = calls.find((item) => item.url === "/api/delivery-locations" && item.options.method === "POST");
  assert.equal(JSON.parse(call.options.body).description, "CEP: 12345-678, Nº 10 - Rua A, Centro, Cidade - SP, Complemento: Sala 2");
});

test("local aceita endereço digitado quando a consulta do CEP falha", async () => {
  const { elements, calls } = await setup("", null, { fetch: async () => ({ ok: false, status: 503 }) });
  elements.get("locationName").value = "Local";
  elements.get("locationNumber").value = "10";
  elements.get("locationCEP").value = "12345678";
  elements.get("locationCEP").listeners.input();
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(elements.get("locationCepStatus").textContent, /HTTP 503.*manualmente/);
  elements.get("locationAddress").value = "Rua manual, Cidade - SP";
  elements.get("locationAddress").listeners.input();
  assert.equal(elements.get("confirmLocationBtn").hidden, false);
  await submit(elements.get("locationForm"));
  const call = calls.find((item) => item.url === "/api/delivery-locations" && item.options.method === "POST");
  assert.equal(JSON.parse(call.options.body).description, "CEP: 12345-678, Nº 10 - Rua manual, Cidade - SP");
});

test("edição preenche e atualiza o nome de um local existente", async () => {
  const entry = { id: "l1", name: "Nome antigo", description: "CEP: 12345-678, Nº 10 - Rua A" };
  const { elements, calls } = await setup("/api/delivery-locations", entry);
  elements.get("locationList").children[0].children[1].children[0].listeners.click();
  assert.equal(elements.get("locationName").value, "Nome antigo");
  assert.equal(elements.get("locationCEP").value, "12345-678");
  assert.equal(elements.get("confirmLocationBtn").hidden, false);
  elements.get("locationNumber").value = "20";
  elements.get("locationNumber").listeners.input();
  assert.equal(elements.get("confirmLocationBtn").hidden, false);
  elements.get("locationName").value = "Novo nome";
  await submit(elements.get("locationForm"));
  const call = calls.find((item) => item.url === "/api/delivery-locations/l1" && item.options.method === "PATCH");
  assert.deepEqual(JSON.parse(call.options.body), { name: "Novo nome", description: "CEP: 12345-678, Nº 20 - Rua A" });
});

test("edição preserva endereço e complemento separados", async () => {
  const entry = { id: "l1", name: "Local", description: "CEP: 12345-678, Nº 10 - Rua A, Centro, Cidade - SP, Complemento: Sala 2" };
  const { elements, calls } = await setup("/api/delivery-locations", entry);
  elements.get("locationList").children[0].children[1].children[0].listeners.click();
  assert.equal(elements.get("locationAddress").value, "Rua A, Centro, Cidade - SP");
  assert.equal(elements.get("locationComplement").value, "Sala 2");
  await submit(elements.get("locationForm"));
  const call = calls.find((item) => item.url === "/api/delivery-locations/l1" && item.options.method === "PATCH");
  assert.equal(JSON.parse(call.options.body).description, entry.description);
});

test("falha ao salvar mantém a edição para nova tentativa", async () => {
  const entry = { id: "l1", name: "Local", description: "CEP: 12345-678, Nº 10 - Rua A" };
  let attempts = 0;
  const { elements, calls } = await setup("/api/delivery-locations", entry, {
    request: async (url, options) => {
      if (options.method === "PATCH" && ++attempts === 1) throw new Error("Falha ao salvar.");
      return url === "/api/delivery-locations" ? [entry] : [];
    }
  });
  elements.get("locationList").children[0].children[1].children[0].listeners.click();
  await submit(elements.get("locationForm"));
  assert.match(elements.get("catalogError").textContent, /Falha ao salvar/);
  assert.equal(elements.get("confirmLocationBtn").disabled, false);
  await submit(elements.get("locationForm"));
  assert.equal(calls.filter((call) => call.url === "/api/delivery-locations/l1" && call.options.method === "PATCH").length, 2);
  assert.equal(calls.some((call) => call.options.method === "POST"), false);
});

test("busca durante edição e envios repetidos não criam outro local", async () => {
  const entry = { id: "l1", name: "Local", description: "CEP: 12345-678, Nº 10 - Rua antiga" };
  let releaseSave;
  const pendingSave = new Promise((resolve) => { releaseSave = resolve; });
  const fetch = async (url) => url.includes("viacep")
    ? { ok: true, json: async () => ({ logradouro: "Rua nova", localidade: "Cidade", uf: "SP" }) }
    : { ok: false, status: 400 };
  const { elements, calls } = await setup("/api/delivery-locations", entry, {
    fetch,
    request: async (url, options) => {
      if (options.method === "PATCH") return pendingSave;
      return url === "/api/delivery-locations" ? [entry] : [];
    }
  });
  elements.get("locationList").children[0].children[1].children[0].listeners.click();
  await elements.get("searchLocationBtn").listeners.click();
  assert.equal(elements.get("confirmLocationBtn").hidden, false);
  const first = submit(elements.get("locationForm"));
  assert.equal(elements.get("confirmLocationBtn").disabled, true);
  await submit(elements.get("locationForm"));
  assert.equal(calls.filter((call) => call.options.method === "PATCH").length, 1);
  assert.equal(calls.some((call) => call.options.method === "POST"), false);
  releaseSave();
  await first;
  await submit(elements.get("locationForm"));
  assert.equal(calls.some((call) => call.options.method === "POST"), false);
  const call = calls.find((item) => item.options.method === "PATCH");
  assert.equal(call.url, "/api/delivery-locations/l1");
  assert.equal(JSON.parse(call.options.body).description, "CEP: 12345-678, Nº 10 - Rua nova, Cidade - SP");
});

test("busca de CEP mostra a prévia usando o endereço completo", async () => {
  const urls = [];
  let markerPosition, zoom;
  const map = { setView(point, value) { zoom = value; return this; }, invalidateSize() {} };
  const marker = { addTo() { return this; }, bindPopup() { return this; }, openPopup() {}, remove() {} };
  const leaflet = { map: () => map, tileLayer: () => ({ addTo() {} }), marker: (position) => { markerPosition = position; return marker; } };
  const fetch = async (url) => {
    urls.push(url);
    return { ok: true, json: async () => url.includes("viacep")
      ? { cep: "01001-000", logradouro: "Praça da Sé", bairro: "Sé", localidade: "São Paulo", uf: "SP" }
      : [{ lat: "-23.55", lon: "-46.63" }] };
  };
  const { elements } = await setup("", null, { fetch, window: { L: leaflet } });
  elements.get("locationCEP").value = "01001-000";
  elements.get("locationNumber").value = "10";
  elements.get("locationName").value = "Almoxarifado";
  await elements.get("searchLocationBtn").listeners.click();
  assert.match(decodeURIComponent(urls[1]), /Praça da Sé, 10, Sé, São Paulo, SP, 01001-000, Brasil/);
  assert.deepEqual(Array.from(markerPosition), ["-23.55", "-46.63"]);
  assert.ok(zoom >= 18);
  assert.equal(elements.get("locationMapContainer").style.display, "block");
  assert.equal(elements.get("locationAddressInfo").style.display, "block");
  assert.equal(elements.get("locationStatus").textContent, "");
  assert.equal(elements.get("locationName").value, "Almoxarifado");
});

test("falha do mapa é informada sem impedir confirmação do CEP", async () => {
  const fetch = async (url) => url.includes("viacep")
    ? { ok: true, json: async () => ({ logradouro: "Rua A", localidade: "Cidade", uf: "SP" }) }
    : { ok: false, status: 400 };
  const { elements } = await setup("", null, { fetch });
  elements.get("locationCEP").value = "01001-000";
  elements.get("locationNumber").value = "10";
  await elements.get("searchLocationBtn").listeners.click();
  assert.equal(elements.get("locationMapContainer").style.display, "none");
  assert.equal(elements.get("locationAddressInfo").style.display, "block");
  assert.match(elements.get("locationStatus").textContent, /HTTP 400.*confirmar/);
});

test("mudança do endereço invalida uma busca de CEP ainda pendente", async () => {
  let resolveSearch;
  const fetch = () => new Promise((resolve) => { resolveSearch = resolve; });
  const { elements } = await setup("", null, { fetch });
  elements.get("locationCEP").value = "01001-000";
  elements.get("locationNumber").value = "10";
  const pending = elements.get("searchLocationBtn").listeners.click();
  elements.get("locationNumber").value = "20";
  elements.get("locationNumber").listeners.input();
  resolveSearch({ ok: true, json: async () => ({ logradouro: "Rua A", localidade: "Cidade", uf: "SP" }) });
  await pending;
  assert.equal(elements.get("locationAddressInfo").style.display, "none");
  assert.equal(elements.get("locationMapContainer").style.display, "none");
});
