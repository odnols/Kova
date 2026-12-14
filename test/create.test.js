"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

class Element {
  constructor(tag = "div") {
    this.tag = tag;
    this.children = [];
    this.listeners = {};
    this.dataset = {};
    this.value = "";
    this.textContent = "";
    this.hidden = false;
    this.validity = { valid: true };
    this.style = {};
    this.offsetWidth = 320;
    this.offsetHeight = 160;
    const classes = new Set();
    this.classList = {
      add(name) { classes.add(name); },
      remove(name) { classes.delete(name); },
      toggle(name, force) {
        const enabled = force === undefined ? !classes.has(name) : force;
        if (enabled) classes.add(name);
        else classes.delete(name);
        return enabled;
      },
      contains(name) { return classes.has(name); }
    };
  }
  get value() { return this._value || ""; }
  set value(value) {
    const text = String(value ?? "");
    this._value = this.strictSelect && !this.children.some((child) => child.value === text) ? "" : text;
  }
  get innerHTML() { return this._innerHTML || ""; }
  set innerHTML(value) {
    this._innerHTML = value;
    this.children = [];
    if (this.tag !== "tr" || !value) return;
    this.fields = {};
    for (const name of ["item-description", "requested-description-display", "item-brand", "item-lot", "item-number", "item-catalog", "item-quantity", "item-delivered", "item-price", "requested-balance"]) {
      const field = new Element("input");
      field.ownerRow = this;
      const match = value.match(new RegExp(`<input[^>]*class="${name}"[^>]*>`));
      if (!match) {
        this.fields[name] = field;
        continue;
      }
      const tag = match[0];
      field.value = tag.match(/value="([^"]*)"/)?.[1] || "";
      field.readOnly = /\breadonly\b/.test(tag);
      field.disabled = /\bdisabled\b/.test(tag);
      field.min = tag.match(/\bmin="([^"]*)"/)?.[1] || "";
      field.max = tag.match(/\bmax="([^"]*)"/)?.[1] || "";
      field.step = tag.match(/\bstep="([^"]*)"/)?.[1] || "";
      this.fields[name] = field;
    }
    for (const name of ["item-brand-cell", "line-total", "line-delivered", "line-open", "complete-item", "remove-item", "item-info"]) {
      this.fields[name] = new Element();
    }
  }
  appendChild(child) { child.parent = this; this.children.push(child); }
  append(...children) { children.forEach((child) => this.appendChild(child)); }
  replaceChildren(...children) {
    this.children = [];
    this.append(...children);
    if (this.strictSelect) this._value = children[0]?.value || "";
  }
  before(child) { this.ownerRow.fields[child.className] = child; }
  remove() { this.parent.children = this.parent.children.filter((child) => child !== this); }
  querySelector(selector) { return this.fields?.[selector.slice(1)] || null; }
  querySelectorAll(selector) {
    if (selector !== "input") return [];
    return this.fields ? Object.values(this.fields).filter((child) => child.tag === "input")
      : this.children.flatMap((child) => [...(child.tag === "input" ? [child] : []), ...child.querySelectorAll(selector)]);
  }
  addEventListener(type, callback) {
    const previous = this.listeners[type];
    this.listeners[type] = previous ? (...args) => { previous(...args); return callback(...args); } : callback;
  }
  setAttribute(name, value) { this[name] = value; }
  getBoundingClientRect() { return { left: 20, bottom: 45 }; }
  closest() { return this.field ||= new Element(); }
  focus() {}
  select() { this.selected = true; }
  reset() {}
  showModal() { this.open = true; }
  close() { this.open = false; }
  get rows() { return this.children; }
}

async function setup(order = null, role = "comprador", deleteOptions = {}, search = "", token = "token") {
  const elements = new Map();
  const document = {
    body: new Element("body"),
    getElementById(id) { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); },
    createElement(tag) { return new Element(tag); }
  };
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "criar.html"), "utf8");
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) document.getElementById(match[1]);
  if (deleteOptions.strictDepartmentSelect) elements.get("orderDepartment").strictSelect = true;
  const candidates = [
    { id: "i1", description: "Papel A4", fullDescription: "Papel sulfite branco de alta qualidade", itemType: "material", unit: "PACOTE", brand: "Marca A", lot: 1, number: 1, available: 10,
      supplierName: "Fornecedor A", supplierCode: "a".repeat(16), supplierId: "s1", price: 5 },
    { id: "i2", description: "Caneta azul", itemType: "material", unit: "UN", brand: "Marca B", lot: 1, number: 2, available: 10,
      supplierName: "Fornecedor B", supplierCode: "b".repeat(16), supplierId: "s2", price: 3 }
  ];
  const calls = [];
  const pickupMaps = [];
  const events = {};
  const toastMessages = [];
  const clipboard = { copied: [], fail: false, async writeText(value) {
    if (this.fail) throw new Error("Área de transferência indisponível");
    this.copied.push(value);
  } };
  const data = {
    tenderRequests: 0,
    refreshError: "",
    tenders: deleteOptions.tenders || [
      { id: "t1", name: "Pregão", canCreateOrders: true, 
        atas: [
          { supplierId: "s1", expiresOn: "2099-12-31" },
          { supplierId: "s2", expiresOn: "2000-01-01" }
        ] },
      { id: "old", name: "Pregão expirado", expiresOn: "2000-01-01", canCreateOrders: true }
    ],
    departments: deleteOptions.departments || [{ id: "d1", name: "Saúde" }],
    locations: deleteOptions.locations || [{ id: "l1", name: "Local" }],
    units: [{ id: "u1", name: "Unidade" }],
    natures: [{ id: "n1", name: "Materiais de expediente" }],
    natureError: "",
    candidates,
    catalog: [
      { id: "c1", name: "Lápis", description: "Lápis preto", unit: "UN", itemType: "material" },
      { id: "c2", name: "Diária", description: "Serviço de diária", unit: "DIA", itemType: "servico" }
    ]
  };
  const orderDataWindow = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "order-data.js"), "utf8"), {
    window: orderDataWindow, document, URL, location: { href: "https://example.test/criar.html?id=PED-000001" }, navigator: { clipboard }
  });
  const window = {
    innerWidth: 1024,
    innerHeight: 768,
    location: { href: "" },
    addEventListener(type, callback) { (events[type] ||= []).push(callback); }, dispatchEvent() {}, alert() {},
    confirm: () => deleteOptions.confirm !== false,
    showSystemToast(message, type) { toastMessages.push([message, type]); },
    DeliveryMap: {
      render(container, location, title, options) { pickupMaps.push({ container, location, title, options }); },
      clear() {}
    },
    CommentUI: { render() {} },
    DepartmentData: { load: async () => data.departments },
    OrderData: {
      bindUnitPriceInput: orderDataWindow.OrderData.bindUnitPriceInput,
      bindSupplierShare: orderDataWindow.OrderData.bindSupplierShare,
      displayOrderLabel: orderDataWindow.OrderData.displayOrderLabel,
      shortItemDescription: orderDataWindow.OrderData.shortItemDescription,
      natureLabel: orderDataWindow.OrderData.natureLabel,
      renderItemDescription: orderDataWindow.OrderData.renderItemDescription,
      positionDescriptionTooltip: orderDataWindow.OrderData.positionDescriptionTooltip,
      scrollDescriptionTooltip: orderDataWindow.OrderData.scrollDescriptionTooltip,
      bindDesdobroFields: orderDataWindow.OrderData.bindDesdobroFields,
      deliveryLocationLabel: orderDataWindow.OrderData.deliveryLocationLabel,
      pickupLocationDescription: orderDataWindow.OrderData.pickupLocationDescription,
      normalizeTaxDocument: orderDataWindow.OrderData.normalizeTaxDocument,
      formatTaxDocument: orderDataWindow.OrderData.formatTaxDocument,
      estimateDeadline: orderDataWindow.OrderData.estimateDeadline,
      formatCep: orderDataWindow.OrderData.formatCep,
      cepAddress: orderDataWindow.OrderData.cepAddress,
      bindCepAddress() {},
      lookupCep: async (value) => deleteOptions.lookupCep ? deleteOptions.lookupCep(value) :
        ({ logradouro: "Rua A", bairro: "Centro", localidade: "Cidade", uf: "SP" }),
      money: (value) => String(value), loadOrders: async () => order ? [order] : [],
      saveOrder: async (order) => { calls.push(order); return { id: "PED-000001" }; },
      supplierCodeFromDocument: async () => deleteOptions.generatedSupplierCode || "", supplierKey: (value) => value, formatTaxDocumentInput() {},
      orderLabel: (order) => order.id,
      request: async (url, options) => {
        if (url === "/api/me") return { username: "teste", displayName: "Teste", role, departmentIds: ["d1"] };
        if (url === "/api/suppliers") {
          if (deleteOptions.supplierError) throw new Error(deleteOptions.supplierError);
          return deleteOptions.suppliers || [];
        }
        if (url.endsWith("/supplier-share-code")) {
          if (deleteOptions.shareError) throw new Error(deleteOptions.shareError);
          return { code: "AbCdEf1234" };
        }
        if (url === "/api/tenders") {
          data.tenderRequests++;
          if (data.refreshError && data.tenderRequests > 1) throw new Error(data.refreshError);
          return data.tenders;
        }
        if (url === "/api/delivery-locations") return data.locations;
        if (url === "/api/units") return data.units;
        if (url === "/api/item-natures") {
          if (data.natureError) throw new Error(data.natureError);
          return data.natures;
        }
        if (url.startsWith("/api/tenders/t1/availability")) {
          if (deleteOptions.availabilityError) throw new Error(deleteOptions.availabilityError);
          return data.candidates;
        }
        if (url === "/api/catalog-items" && options?.method === "POST") {
          const item = JSON.parse(options.body);
          calls.push({ url, options });
          return { ...item, id: "c2", unit: "Unidade" };
        }
        if (url === "/api/catalog-items") return data.catalog;
        if (url === "/api/exemptions") { calls.push(options.body); return { id: "PED-000002" }; }
        if (url === "/api/order-groups") {
          const body = JSON.parse(options.body);
          calls.push(body);
          if (deleteOptions.invalidGroupResponse) return { id: "PED-000010" };
          const groups = new Map();
          for (const item of body.itens) {
            const candidate = data.candidates.find((entry) => entry.id === item.tenderItemId);
            const type = candidate.itemType === "servico" ? "OS" : "AF";
            const key = `${candidate.supplierCode}:${type}`;
            if (!groups.has(key)) groups.set(key, { id: `PED-00001${groups.size + 1}`,
              fornecedor: candidate.supplierName, tipo_documento: type, desdobros: body[`desdobros${type}`], itens: [], total: 0 });
            const child = groups.get(key);
            const total = Number((item.quantidade * candidate.price).toFixed(2));
            child.itens.push({ ...item, descricao: candidate.description, lot: candidate.lot, number: candidate.number,
              valor_unitario: candidate.price, valor_total: total });
            child.total += total;
          }
          return { id: "PED-000010", tenderName: data.tenders.find((tender) => tender.id === body.tenderId).name,
            departmentName: data.departments.find((department) => department.id === body.departmentId).name,
            desdobros: [...new Set([...body.desdobrosAF, ...body.desdobrosOS])], subPedidosDetalhes: [...groups.values()] };
        }
        if (options?.method === "DELETE") {
          calls.push({ url, options });
          if (deleteOptions.error) throw new Error(deleteOptions.error);
          return null;
        }
        throw new Error(`Rota inesperada: ${url}`);
      }
    }
  };
  class Option extends Element {
    constructor(label, value) { super("option"); this.textContent = label; this.value = value; }
  }
  class FormData {
    constructor() { this.values = {}; }
    append(key, value) { this.values[key] = value; }
  }
  const sessionValues = new Map(token ? [["kova_token", token]] : []);
  const sessionStorage = {
    getItem: (key) => sessionValues.get(key) || null,
    setItem: (key, value) => sessionValues.set(key, value),
    removeItem: (key) => sessionValues.delete(key)
  };
  elements.set("orderOrigin", Object.assign(new Element(), { value: "licitacao" }));
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "create.js"), "utf8"), {
    document, window, location: { search: order ? `?id=${order.id}${search ? `&${search}` : ""}` : search ? `?${search}` : "" }, URLSearchParams, Option, FormData, sessionStorage, setTimeout, clearTimeout, Event: class {}, navigator: { clipboard }
  });
  await new Promise((resolve) => setImmediate(resolve));
  if (!order) elements.get("exemptionDesdobroAF").value = "17";
  return { elements, calls, events, data, toastMessages, window, document, sessionStorage, clipboard, pickupMaps };
}

test("aviso de login aparece somente sem sessão, inclusive após sair", async () => {
  const loggedIn = await setup();
  assert.equal(loggedIn.elements.get("orderAuthNotice").hidden, true);
  loggedIn.sessionStorage.removeItem("kova_token");
  loggedIn.events.authchange[0]();
  assert.equal(loggedIn.elements.get("orderAuthNotice").hidden, false);
  assert.match(loggedIn.elements.get("accessMessage").textContent, /sessão terminou/);

  const loggedOut = await setup(null, "comprador", {}, "", "");
  assert.equal(loggedOut.elements.get("orderAuthNotice").hidden, false);
  assert.match(loggedOut.elements.get("accessMessage").textContent, /Entre com uma conta/);

  const supplier = await setup(null, "fornecedor");
  assert.equal(supplier.elements.get("orderAuthNotice").hidden, true);
  assert.match(supplier.elements.get("accessMessage").textContent, /Somente compradores e solicitadores/);
});

test("edição de AF identifica coleta, consulta o CEP e salva o endereço estruturado", async () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "criar.html"), "utf8");
  const css = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");
  assert.match(html, /class="exemption-status-toggle pickup-toggle"[\s\S]*class="exemption-status-slider"/);
  assert.ok(html.indexOf('id="pickupLocationFields"') < html.indexOf('id="orderDate"'));
  assert.match(css, /\.pickup-location-fields\s*\{[^}]*border:/s);
  assert.match(css, /\.field \.pickup-toggle input\s*\{[^}]*width:\s*1px;[^}]*height:\s*1px;[^}]*clip-path:\s*inset\(50%\);[^}]*opacity:\s*0/s);
  assert.match(css, /\.pickup-toggle input:checked\s*\+\s*\.exemption-status-slider\s*\{[^}]*background:\s*#3475de/s);
  assert.match(css, /#orderForm\.editing-order \.order-fields>\.form-grid input:read-only:not\(#pickupRequired\),/);
  assert.match(css, /#orderForm\.editing-order \.order-fields>\.form-grid input:disabled:not\(#pickupRequired\),/);
  const order = {
    id: "PED-000001", identificado: true, tipo_documento: "AF", AF: "42", versao: 1, status: "em aberto",
    data: "2026-12-04", data_entrega: "2026-12-15", descricao: "Pedido", fornecedor: "Loja",
    codigo_fornecedor: "a".repeat(16), deliveryLocationId: "l1", desdobros: [1], comentarios: [],
    itens: [{ codigo: 1, descricao: "Item", quantidade: 2, quantidade_entregue: 0, valor_unitario: 5 }]
  };
  const { elements, calls, pickupMaps } = await setup(order);
  assert.equal(elements.get("pickupRequiredField").classList.contains("hidden"), false);
  const toggle = elements.get("pickupRequired");
  toggle.checked = true;
  toggle.listeners.change();
  assert.equal(elements.get("pickupLocationFields").classList.contains("hidden"), false);
  Object.assign(elements.get("pickupName"), { value: "Almoxarifado" });
  Object.assign(elements.get("pickupCep"), { value: "01001000" });
  Object.assign(elements.get("pickupNumber"), { value: "12" });
  Object.assign(elements.get("pickupAddress"), { value: "Praça da Sé, Centro, São Paulo - SP" });
  elements.get("pickupComplement").value = "Portão lateral";
  await elements.get("pickupPreviewButton").listeners.click();
  const preview = pickupMaps[pickupMaps.length - 1];
  assert.equal(preview.title, "Local de coleta");
  assert.equal(preview.options.eager, true);
  assert.equal(preview.location.description,
    "CEP: 01001-000, Nº 12 - Praça da Sé, Centro, São Paulo - SP, Complemento: Portão lateral");
  const form = elements.get("orderForm");
  await form.listeners.submit({ preventDefault() {}, currentTarget: form });
  const saved = calls.find((call) => call?.pickupRequired === true);
  assert.deepEqual(JSON.parse(JSON.stringify(saved.pickupLocation)), {
    name: "Almoxarifado", cep: "01001-000", number: "12",
    address: "Praça da Sé, Centro, São Paulo - SP", complement: "Portão lateral"
  });
});

test("coleta sugere dados do fornecedor sem sobrescrever dados editados ou já salvos", async () => {
  const order = {
    id: "PED-000001", identificado: true, tipo_documento: "AF", AF: "42", versao: 1, status: "em aberto",
    data: "2026-12-04", data_entrega: "2026-12-15", descricao: "Pedido", fornecedor: "Loja",
    codigo_fornecedor: "a".repeat(16), departmentId: "d1", deliveryLocationId: "l1", desdobros: [1], comentarios: [],
    itens: [{ codigo: 1, descricao: "Item", quantidade: 2, quantidade_entregue: 0, valor_unitario: 5 }]
  };
  const suppliers = [{ code: "a".repeat(16), name: "Loja", cnpj: "12345678000199",
    cep: "01001-000", number: "12", address: "Praça da Sé", complement: "Sala 1" }];
  const { elements, calls } = await setup(order, "comprador", { suppliers, strictDepartmentSelect: true });
  const toggle = elements.get("pickupRequired");
  toggle.checked = true;
  toggle.listeners.change();
  assert.deepEqual(["pickupName", "pickupCep", "pickupNumber", "pickupAddress", "pickupComplement"]
    .map((id) => elements.get(id).value), ["Loja", "01001-000", "12", "Praça da Sé", "Sala 1"]);
  elements.get("pickupAddress").value = "Outro endereço";
  toggle.checked = false;
  toggle.listeners.change();
  toggle.checked = true;
  toggle.listeners.change();
  assert.equal(elements.get("pickupAddress").value, "Outro endereço");
  await elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.equal(calls[0].pickupLocation.address, "Outro endereço");
  assert.equal(calls[0].departmentId, "d1");

  const existing = await setup({ ...order, pickupRequired: true, pickupLocation: {
    name: "Depósito", cep: "12345-678", number: "2", address: "Rua B", complement: ""
  } }, "comprador", { suppliers });
  assert.equal(existing.elements.get("pickupAddress").value, "Rua B");
  assert.equal(existing.elements.get("pickupName").value, "Depósito");

  const partial = await setup(order, "comprador", { suppliers: [{ code: "a".repeat(16), name: "Loja", address: "Rua C" }] });
  partial.elements.get("pickupRequired").checked = true;
  partial.elements.get("pickupRequired").listeners.change();
  assert.equal(partial.elements.get("pickupAddress").value, "Rua C");
  assert.equal(partial.elements.get("pickupCep").value, "");
  assert.match(partial.elements.get("supplierDocumentStatus").textContent, /não encontrado/);
});

test("prévia de coleta informa quando o componente do mapa não está disponível", async () => {
  const order = {
    id: "PED-000001", identificado: true, tipo_documento: "AF", AF: "42", versao: 1, status: "em aberto",
    data: "2026-12-04", data_entrega: "2026-12-15", descricao: "Pedido", fornecedor: "Loja",
    codigo_fornecedor: "a".repeat(16), comentarios: [], itens: []
  };
  const { elements, window } = await setup(order);
  window.DeliveryMap = undefined;
  elements.get("pickupName").value = "Local";
  elements.get("pickupCep").value = "01001000";
  elements.get("pickupNumber").value = "12";
  elements.get("pickupAddress").value = "Praça da Sé";
  await elements.get("pickupPreviewButton").listeners.click();
  assert.equal(elements.get("pickupCepStatus").textContent, "Não foi possível carregar a prévia do mapa.");
});

test("prévia usa endereço informado sem depender do CEP e apresenta erros do mapa", async () => {
  const order = {
    id: "PED-000001", identificado: true, tipo_documento: "OS", AF: "42", versao: 1, status: "em aberto",
    data: "2026-12-04", data_entrega: "2026-12-15", descricao: "Pedido", fornecedor: "Loja",
    codigo_fornecedor: "a".repeat(16), comentarios: [], itens: []
  };
  let lookups = 0;
  const { elements, window } = await setup(order, "comprador", { lookupCep: () => { lookups++; throw new Error("CEP indisponível"); } });
  elements.get("pickupRequired").checked = true;
  elements.get("pickupRequired").listeners.change();
  elements.get("pickupName").value = "Local";
  elements.get("pickupCep").value = "01001000";
  elements.get("pickupNumber").value = "12";
  elements.get("pickupAddress").value = "Rua A";
  window.DeliveryMap.render = (container, location, title, options) => {
    options.onStatus("Não foi possível carregar o mapa.");
  };
  await elements.get("pickupPreviewButton").listeners.click();
  assert.equal(lookups, 0);
  assert.equal(elements.get("pickupCepStatus").textContent, "Não foi possível carregar o mapa.");
  assert.equal(elements.get("pickupLocationPreview").classList.contains("hidden"), false);
});

test("consulta de CEP pendente não sobrescreve alterações na coleta", async () => {
  const order = {
    id: "PED-000001", identificado: true, tipo_documento: "OS", AF: "42", versao: 1, status: "em aberto",
    data: "2026-12-04", data_entrega: "2026-12-15", descricao: "Pedido", fornecedor: "Loja",
    codigo_fornecedor: "a".repeat(16), comentarios: [], itens: []
  };
  let resolveLookup;
  const { elements, pickupMaps } = await setup(order, "comprador", {
    lookupCep: () => new Promise((resolve) => { resolveLookup = resolve; })
  });
  elements.get("pickupRequired").checked = true;
  elements.get("pickupRequired").listeners.change();
  elements.get("pickupName").value = "Local";
  elements.get("pickupCep").value = "01001000";
  elements.get("pickupNumber").value = "12";
  const pending = elements.get("pickupPreviewButton").listeners.click();
  assert.equal(elements.get("pickupCepStatus").textContent, "Consultando CEP...");
  elements.get("pickupAddress").value = "Endereço digitado";
  elements.get("pickupAddress").listeners.input();
  resolveLookup({ logradouro: "Rua antiga" });
  await pending;
  assert.equal(elements.get("pickupAddress").value, "Endereço digitado");
  assert.equal(pickupMaps.length, 0);
});

test("falha ao atualizar cadastros aparece como aviso temporário", async () => {
  const { events, data, toastMessages, elements } = await setup();
  data.refreshError = "API em inicialização.";
  await events.focus.at(-1)();
  assert.deepEqual(toastMessages, [["Não foi possível atualizar os cadastros: API em inicialização.", "error"]]);
  assert.equal(elements.get("formError").textContent, "");
});

test("edição apresenta o tipo de documento no título dos itens", async () => {
  for (const [type, title] of [["AF", "Itens da AF"], ["OS", "Itens da OS"], ["", "Itens do pedido"]]) {
    const order = { id: "PED-000001", data: "2026-12-04", data_entrega: "2026-12-15", descricao: "Pedido",
      fornecedor: "Loja", codigo_fornecedor: "a".repeat(16), AF: "", tipo_documento: type,
      comentarios: [], itens: [] };
    const { elements } = await setup(order);
    assert.equal(elements.get("orderItemsTitle").textContent, title);
    assert.equal(elements.get("afNumberLabel").textContent, type ? `Número da ${type}` : "Número da AF/OS (opcional)");
    elements.get("documentType").value = "OS";
    elements.get("documentType").listeners.change();
    assert.equal(elements.get("orderItemsTitle").textContent, "Itens da OS");
    assert.equal(elements.get("afNumberLabel").textContent, "Número da OS");
  }
  const { elements } = await setup();
  assert.notEqual(elements.get("orderItemsTitle").textContent, "Itens da AF");
});

test("edição mostra lote e item e destaca campos bloqueados com preços padronizados", async () => {
  const order = {
    id: "PED-000001", versao: 1, data: "2026-12-04", data_entrega: "2026-12-15", descricao: "Pedido",
    fornecedor: "Fornecedor A", codigo_fornecedor: "a".repeat(16), tenderId: "t1", departmentId: "d1",
    creatorName: "Ana Exemplo", departmentName: "Saúde",
    deliveryLocationId: "l1", comentarios: [], itens: [{
      codigo: 1, tenderItemId: "i1", descricao: "Papel A4", quantidade: 2, quantidade_entregue: 0, valor_unitario: 5
    }]
  };
  const { elements } = await setup(order);
  const row = elements.get("itemsBody").rows[0];
  assert.match(elements.get("itemsHeader").innerHTML, /Lote<\/th><th[^>]*>Item/);
  assert.equal(row.querySelector(".item-lot").value, "1");
  assert.equal(row.querySelector(".item-number").value, "1");
  assert.equal(row.querySelector(".item-lot").disabled, true);
  assert.equal(row.querySelector(".item-description").readOnly, true);
  assert.equal(row.querySelector(".item-price").readOnly, true);
  assert.equal(elements.get("orderTender").disabled, true);
  assert.equal(elements.get("orderCreatorName").textContent, "Ana Exemplo");
  assert.equal(elements.get("orderCreatorIcon").textContent, "👤");
  assert.equal(elements.get("orderCreatorDepartment").textContent, "Saúde");
  assert.match(row.innerHTML, /class="requested-price-prefix" aria-hidden="true">R\$/);
  const formMarkup = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "criar.html"), "utf8");
  assert.match(formMarkup, /id="orderCreator" class="order-creator hidden"/);
  assert.match(formMarkup, /id="orderCreatorName"/);
  assert.match(formMarkup, /id="orderCreatorDepartment"/);
  const styles = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");
  assert.match(styles, /\.items-table input:read-only,[\s\S]*background: #edf1f6/);
  assert.match(styles, /#orderForm\.editing-order[\s\S]*select:disabled[\s\S]*background: #edf1f6/);
  assert.match(styles, /\.items-table input\[type="number"\][\s\S]*text-align: center/);
  assert.match(styles, /\.items-table \.item-price,[\s\S]*\.items-table \.line-open \{[\s\S]*font-size: 13px/);
  assert.match(styles, /\.requested-price-prefix \{[\s\S]*font-size: 13px/);
  assert.match(styles, /#orderForm\.editing-order \.order-form-footer[\s\S]*border-top: 2px dotted/);
  assert.match(styles, /#orderForm\.editing-order \.order-form-footer \.btn-primary/);
});

test("edição de AF identifica o documento, copia o link e distingue o autor Sistema", async () => {
  const order = {
    id: "PED-000001", identificado: true, codigo_documento: "AF4974.2026", tipo_documento: "AF", AF: "004974",
    versao: 1, data: "2026-12-04", data_entrega: "2026-12-15", descricao: "Pedido", creatorName: "🤖 Sistema",
    fornecedor: "Fornecedor A", codigo_fornecedor: "a".repeat(16), tenderId: "t1", departmentId: "d1",
    deliveryLocationId: "l1", comentarios: [], itens: [{ tenderItemId: "i1", descricao: "Papel A4", quantidade: 2, quantidade_entregue: 0, valor_unitario: 5 }]
  };
  const { elements, clipboard } = await setup(order);
  assert.equal(elements.get("pageTitle").textContent, "26 AF 4974");
  assert.equal(elements.get("orderCreatorIcon").textContent, "🤖");
  assert.equal(elements.get("orderCreatorName").textContent, "Sistema");
  const share = elements.get("supplierShareLink");
  assert.equal(share.hidden, false);
  assert.equal(share.textContent, "🔗 AbCdEf1234");
  await share.listeners.click();
  assert.equal(clipboard.copied[0], "https://example.test/pedidos.html?code=AbCdEf1234");
  assert.equal(elements.get("supplierShareStatus").textContent, "Link copiado.");
  clipboard.fail = true;
  await share.listeners.click();
  assert.equal(elements.get("supplierShareFallback").hidden, false);
  assert.equal(elements.get("supplierShareUrl").value, clipboard.copied[0]);
  assert.equal(elements.get("supplierShareUrl").selected, true);

  const failure = await setup(order, "comprador", { shareError: "Fornecedor não cadastrado." });
  assert.match(failure.elements.get("supplierShareStatus").textContent, /Fornecedor não cadastrado/);
  assert.equal(failure.elements.get("supplierShareLink").hidden, true);
  assert.equal(failure.elements.get("pageTitle").textContent, "26 AF 4974");
});

test("edição de AF finalizada de dispensa preserva itens e local de entrega", async () => {
  const order = {
    id: "PED-000002", identificado: true, codigo_documento: "2026-AF-12", tipo_documento: "AF", AF: "12",
    versao: 2, status: "concluido", dispensaId: "PED-000001", data: "2026-12-04", data_entrega: "2026-12-15",
    descricao: "Pedido de material", fornecedor: "Fornecedor A", codigo_fornecedor: "a".repeat(16),
    deliveryLocationId: "l1", desdobros: [17], comentarios: [],
    itens: [{ codigo: 1, catalogItemId: "c1", descricao: "Lápis", quantidade: 2, quantidade_entregue: 2, valor_unitario: 5 }]
  };
  const { elements, calls } = await setup(order);
  const row = elements.get("itemsBody").rows[0];
  assert.equal(elements.get("deleteOrder").hidden, true);
  assert.equal(elements.get("deliveryLocation").value, "l1");
  assert.equal(row.querySelector(".item-quantity").readOnly, true);
  assert.equal(row.querySelector(".item-delivered").readOnly, true);
  assert.equal(row.querySelector(".complete-item").disabled, true);

  await elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.equal(elements.get("formError").textContent, "");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].deliveryLocationId, "l1");
  assert.deepEqual(Array.from(calls[0].itens, (item) => [item.quantidade, item.quantidade_entregue]), [[2, 2]]);
});

test("edição limita nomes a 20 caracteres e preserva a descrição completa ao salvar", async () => {
  const exact = "a".repeat(19) + "😀";
  const long = `${exact} com mais texto`;
  const order = {
    id: "PED-000001", identificado: true, tipo_documento: "AF", AF: "42", versao: 1,
    data: "2026-12-04", data_entrega: "2026-12-15", descricao: "Pedido", desdobros: [1],
    fornecedor: "Fornecedor A", codigo_fornecedor: "a".repeat(16), comentarios: [],
    itens: [{ descricao: exact, quantidade: 1, quantidade_entregue: 0, valor_unitario: 5 },
      { descricao: long, quantidade: 2, quantidade_entregue: 0, valor_unitario: 5 }]
  };
  const { elements, document, calls } = await setup(order);
  const rows = elements.get("itemsBody").rows;
  const first = rows[0].querySelector(".item-description");
  const second = rows[1].querySelector(".item-description");
  assert.equal(first.value, exact);
  assert.equal(second.value, `${exact}...`);
  rows[1].querySelector(".item-info").listeners.focus();
  const detail = document.body.children.find((element) => element.id === "requested-item-tooltip");
  assert.equal(detail.children[0].textContent, long);
  assert.equal(first.readOnly, true);
  assert.equal(second.readOnly, true);
  assert.equal(rows[0].querySelector(".remove-item").disabled, true);
  assert.equal(rows[1].querySelector(".remove-item").disabled, true);
  await elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.equal(calls[0].itens[0].descricao, exact);
  assert.equal(calls[0].itens[1].descricao, long);

  const linked = await setup({ ...order, tenderId: "t1", departmentId: "d1", deliveryLocationId: "l1",
    itens: [{ ...order.itens[1], tenderItemId: "i1" }] });
  const linkedDescription = linked.elements.get("itemsBody").rows[0].querySelector(".item-description");
  assert.equal(linkedDescription.readOnly, true);
  assert.equal(linkedDescription.value, `${exact}...`);
  await linked.elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.equal(linked.calls[0].itens[0].descricao, long);
});

test("edição de AF e OS carrega documento do fornecedor e oculta seu código", async () => {
  for (const [type, document, formatted] of [
    ["AF", "12345678000190", "12.345.678/0001-90"],
    ["OS", "12345678901", "123.456.789-01"]
  ]) {
    const order = {
      id: "PED-000001", identificado: true, tipo_documento: type, AF: "42", versao: 1,
      data: "2026-12-04", data_entrega: "2026-12-15", descricao: "Pedido", desdobros: [1],
      fornecedor: "Fornecedor A", codigo_fornecedor: "a".repeat(16), comentarios: [],
      itens: [{ descricao: "Item", quantidade: 1, quantidade_entregue: 0, valor_unitario: 5 }]
    };
    const { elements, calls } = await setup(order, "comprador", {
      suppliers: [{ code: order.codigo_fornecedor, cnpj: document }],
      generatedSupplierCode: order.codigo_fornecedor
    });
    assert.equal(elements.get("supplier").closest(".field").hidden, false);
    assert.equal(elements.get("supplierDocument").closest(".field").hidden, false);
    assert.equal(elements.get("supplierDocument").value, formatted);
    assert.equal(elements.get("supplierDocument").readOnly, true);
    assert.equal(elements.get("supplierDocumentStatus").textContent, "");
    assert.equal(elements.get("itemsBody").rows[0].querySelector(".item-description").readOnly, true);
    assert.equal(elements.get("itemsBody").rows[0].querySelector(".remove-item").disabled, true);
    await elements.get("orderForm").listeners.submit({ preventDefault() {} });
    assert.equal(calls[0].codigo_fornecedor, order.codigo_fornecedor);
    assert.equal(calls[0].itens[0].descricao, "Item");
  }
});

test("pedido pendente de licitação mostra CPF/CNPJ bloqueado e o rótulo do tipo selecionado", async () => {
  const order = {
    id: "PED-000001", status: "pendente", tipo_documento: "AF", AF: "", versao: 1,
    data: "2026-12-04", data_entrega: "2026-12-15", descricao: "Pedido", desdobros: [1],
    fornecedor: "Fornecedor A", codigo_fornecedor: "a".repeat(16), tenderId: "t1", departmentId: "d1",
    deliveryLocationId: "l1", comentarios: [],
    itens: [{ tenderItemId: "i1", descricao: "Papel A4", quantidade: 1, quantidade_entregue: 0, valor_unitario: 5 }]
  };
  const { elements, calls } = await setup(order, "comprador", {
    suppliers: [{ code: order.codigo_fornecedor, cnpj: "12345678901" }]
  });
  assert.equal(elements.get("supplierDocument").closest(".field").hidden, false);
  assert.equal(elements.get("supplierDocument").value, "123.456.789-01");
  assert.equal(elements.get("supplierDocument").readOnly, true);
  assert.equal(elements.get("supplier").readOnly, true);
  assert.notEqual(elements.get("documentType").disabled, true);
  assert.equal(elements.get("afNumberLabel").textContent, "Número da AF");
  elements.get("documentType").value = "OS";
  elements.get("documentType").listeners.change();
  assert.equal(elements.get("afNumberLabel").textContent, "Número da OS");
  await elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.equal(calls[0].codigo_fornecedor, order.codigo_fornecedor);
  const markup = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "criar.html"), "utf8");
  assert.doesNotMatch(markup, /id="supplierCode"|id="copySupplierCode"|SHA-256/);
});

test("AF e OS identificadas bloqueiam fornecedor e tipo sem perder seus valores ao salvar", async () => {
  for (const tipo_documento of ["AF", "OS"]) {
    for (const linked of [true, false]) {
      const order = {
        id: "PED-000001", identificado: true, tipo_documento, AF: "42", versao: 1, status: "em aberto",
        data: "2026-12-04", data_entrega: "2026-12-15", descricao: "Pedido",
        fornecedor: "Fornecedor A", codigo_fornecedor: "a".repeat(16),
        departmentId: "d1", deliveryLocationId: "l1", desdobros: [1], comentarios: [],
        itens: [{ descricao: "Papel A4", quantidade: 1, quantidade_entregue: 0, valor_unitario: 5,
          ...(linked ? { tenderItemId: "i1" } : {}) }],
        ...(linked ? { tenderId: "t1" } : { dispensaId: "PED-000002" })
      };
      const { elements, calls } = await setup(order);
      assert.equal(elements.get("supplier").readOnly, true);
      assert.equal(elements.get("documentType").disabled, true);
      assert.equal(elements.get("supplier").value, order.fornecedor);
      assert.equal(elements.get("documentType").value, tipo_documento);
      await elements.get("orderForm").listeners.submit({ preventDefault() {} });
      assert.equal(calls[0].fornecedor, order.fornecedor);
      assert.equal(calls[0].tipo_documento, tipo_documento);
    }
  }
});

test("falha na consulta de itens mantém o tipo e o rótulo do pedido em edição", async () => {
  const order = {
    id: "PED-000001", tipo_documento: "OS", AF: "", data: "2026-12-04", data_entrega: "2026-12-15",
    descricao: "Pedido", desdobros: [1], fornecedor: "Fornecedor A", codigo_fornecedor: "a".repeat(16),
    tenderId: "t1", departmentId: "d1", deliveryLocationId: "l1", comentarios: [],
    itens: [{ tenderItemId: "i1", descricao: "Papel A4", quantidade: 1, quantidade_entregue: 0, valor_unitario: 5 }]
  };
  const { elements } = await setup(order, "comprador", { availabilityError: "Saldo indisponível." });
  assert.equal(elements.get("documentType").value, "OS");
  assert.equal(elements.get("afNumberLabel").textContent, "Número da OS");
  assert.equal(elements.get("itemsBody").rows.length, 1);
  assert.equal(elements.get("availabilityStatus").textContent, "Saldo indisponível.");
});

test("CPF/CNPJ acompanha o fornecedor ao trocar itens de pedido pendente", async () => {
  const order = {
    id: "PED-000001", status: "pendente", tipo_documento: "AF", AF: "", versao: 1,
    data: "2026-12-04", data_entrega: "2026-12-15", descricao: "Pedido", desdobros: [1],
    fornecedor: "Fornecedor A", codigo_fornecedor: "a".repeat(16), tenderId: "t1", departmentId: "d1",
    deliveryLocationId: "l1", comentarios: [],
    itens: [{ tenderItemId: "i1", descricao: "Papel A4", quantidade: 1, quantidade_entregue: 0, valor_unitario: 5 }]
  };
  const { elements, calls } = await setup(order, "comprador", { suppliers: [
    { code: "a".repeat(16), cnpj: "12345678901" },
    { code: "b".repeat(16), cnpj: "12345678000190" }
  ] });
  elements.get("itemsBody").rows[0].querySelector(".remove-item").listeners.click();
  elements.get("itemSearch").value = "Caneta";
  elements.get("itemSearch").listeners.input();
  elements.get("itemSearchResults").children[0].children[0].listeners.click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(elements.get("supplier").value, "Fornecedor B");
  assert.equal(elements.get("supplierDocument").value, "12.345.678/0001-90");
  assert.equal(elements.get("supplierDocument").readOnly, true);
  await elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.equal(calls[0].codigo_fornecedor, "b".repeat(16));
});

test("edição informa falha ao consultar o CPF/CNPJ e preserva o código do pedido", async () => {
  const order = {
    id: "PED-000001", identificado: true, tipo_documento: "OS", AF: "42", versao: 1,
    data: "2026-12-04", data_entrega: "2026-12-15", descricao: "Pedido", desdobros: [1],
    fornecedor: "Fornecedor A", codigo_fornecedor: "a".repeat(16), comentarios: [],
    itens: [{ descricao: "Item", quantidade: 1, quantidade_entregue: 0, valor_unitario: 5 }]
  };
  const { elements, calls } = await setup(order, "comprador", { supplierError: "API indisponível." });
  assert.match(elements.get("supplierDocumentStatus").textContent, /API indisponível/);
  await elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.equal(calls[0].codigo_fornecedor, order.codigo_fornecedor);
});

test("edição preserva documento antigo mesmo quando a consulta do cadastro falha", async () => {
  const order = {
    id: "PED-000001", identificado: true, tipo_documento: "AF", AF: "42", versao: 1,
    data: "2026-12-04", data_entrega: "2026-12-15", descricao: "Pedido", desdobros: [1],
    fornecedor: "Fornecedor A", codigo_fornecedor: "a".repeat(16), cnpj_fornecedor: "12.345.678/0001-90", comentarios: [],
    itens: [{ descricao: "Item", quantidade: 1, quantidade_entregue: 0, valor_unitario: 5 }]
  };
  const { elements, calls } = await setup(order, "comprador", { supplierError: "API indisponível." });
  assert.equal(elements.get("supplierDocument").value, "12.345.678/0001-90");
  assert.match(elements.get("supplierDocumentStatus").textContent, /API indisponível/);
  await elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.equal(calls[0].codigo_fornecedor, order.codigo_fornecedor);
  assert.equal(calls[0].cnpj_fornecedor, "12345678000190");
});

test("edição exibe descrição completa do catálogo no aviso do item", async () => {
  const order = {
    id: "PED-000001", data: "2026-12-04", descricao: "Pedido",
    fornecedor: "Fornecedor A", codigo_fornecedor: "a".repeat(16), tenderId: "t1", departmentId: "d1",
    deliveryLocationId: "l1", comentarios: [], itens: [{
      tenderItemId: "i1", descricao: "Papel A4", quantidade: 2, quantidade_entregue: 0, valor_unitario: 5
    }]
  };
  const { elements, document } = await setup(order);
  const info = elements.get("itemsBody").rows[0].querySelector(".item-info");
  const detail = document.body.children.find((element) => element.id === "requested-item-tooltip");
  info.listeners.pointerenter({ clientX: 40, clientY: 50 });
  assert.equal(detail.children[0].textContent, "Papel sulfite branco de alta qualidade");
  assert.equal(detail.children[1].textContent, "PACOTE");
  info.listeners.pointerleave();
  assert.equal(detail.hidden, true);
  info.listeners.focus();
  assert.equal(detail.hidden, false);
  info.listeners.blur();
  assert.equal(detail.hidden, true);
});

test("edição de dispensa consulta descrição completa e preserva o texto salvo se o cadastro faltar", async () => {
  const order = {
    id: "PED-000002", data: "2026-12-04", descricao: "Dispensa", origem: "dispensa",
    comentarios: [], itens: [
      { catalogItemId: "c1", descricao: "Lápis", quantidade: 1, valor_unitario: 3 },
      { catalogItemId: "antigo", descricao: "Item antigo", fullDescription: "Detalhes antigos", unidade: "Caixa", quantidade: 1, valor_unitario: 2 },
      { descricao: "Item sem unidade", quantidade: 1, valor_unitario: 2 }
    ]
  };
  const { elements, document } = await setup(order);
  const detail = document.body.children.find((element) => element.id === "requested-item-tooltip");
  const rows = elements.get("itemsBody").rows;
  rows[0].querySelector(".item-info").listeners.focus();
  assert.equal(detail.children[0].textContent, "Lápis preto");
  rows[1].querySelector(".item-info").listeners.focus();
  assert.equal(detail.children[0].textContent, "Detalhes antigos");
  assert.equal(detail.children[1].textContent, "Caixa");
  rows[2].querySelector(".item-info").listeners.focus();
  assert.equal(detail.children[0].textContent, "Item sem unidade");
  assert.equal(detail.children.length, 1);
});

test("novo pedido seleciona pregão recebido no link apenas quando disponível", async () => {
  const selected = await setup(null, "solicitador", {}, "tender=t1");
  assert.equal(selected.elements.get("orderTender").value, "t1");
  assert.equal(selected.elements.get("orderTender").disabled, undefined);
  assert.ok(!selected.elements.get("orderTender").children.some((entry) => entry.value === "old"));
  const unavailable = await setup(null, "solicitador", {}, "tender=outro");
  assert.equal(unavailable.elements.get("orderTender").value, "");
  assert.match(unavailable.elements.get("availabilityStatus").textContent, /não está disponível/);
  const expired = await setup(null, "solicitador", {}, "tender=old");
  assert.equal(expired.elements.get("orderTender").value, "");
  assert.match(expired.elements.get("availabilityStatus").textContent, /não está disponível/);
});

test("bloqueia a criação se um pregão expirado for selecionado fora do formulário", async () => {
  const { elements, calls } = await setup();
  elements.get("orderTender").value = "old";
  await elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.match(elements.get("formError").textContent, /pregão expirado/);
  assert.equal(calls.length, 0);
});

test("desdobros exigem inteiros positivos seguros, sem repetição, e podem ser removidos", async () => {
  const { elements, calls } = await setup();
  elements.get("orderTender").value = "t1";
  elements.get("orderDepartment").value = "d1";
  await elements.get("orderDepartment").listeners.change();
  await new Promise((resolve) => setImmediate(resolve));
  elements.get("itemsBody").rows[0].querySelector(".item-quantity").value = "1";
  const input = elements.get("exemptionDesdobroAF");
  const form = elements.get("orderForm");
  for (const value of ["", "0", "-1", "1.5", "1e2", "9007199254740992"]) {
    input.value = value;
    await form.listeners.submit({ preventDefault() {} });
    assert.match(elements.get("formError").textContent, /desdobros em números inteiros positivos/);
    assert.equal(calls.length, 0);
  }
  input.value = "17";
  elements.get("exemptionAddDesdobroAF").listeners.click();
  const row = elements.get("exemptionAdditionalDesdobrosAF").children[0];
  row.children[0].value = "017";
  await form.listeners.submit({ preventDefault() {} });
  assert.match(elements.get("formError").textContent, /sem repetição/);
  row.children[1].listeners.click();
  assert.equal(elements.get("exemptionAdditionalDesdobrosAF").children.length, 0);
});

test("edição carrega desdobros e exige o campo para pedidos antigos", async () => {
  const order = {
    id: "PED-000001", versao: 1, data: "2026-12-04", data_entrega: "2026-12-15", descricao: "Pedido",
    fornecedor: "Fornecedor A", codigo_fornecedor: "a".repeat(16), AF: "", tipo_documento: "AF", tenderId: "t1", departmentId: "d1",
    deliveryLocationId: "l1", comentarios: [], itens: [{
      codigo: 1, tenderItemId: "i1", descricao: "Papel A4", quantidade: 2, quantidade_entregue: 0, valor_unitario: 5
    }]
  };
  const existing = await setup({ ...order, desdobros: [14, 29] });
  assert.equal(existing.elements.get("desdobro").value, "14");
  assert.equal(existing.elements.get("additionalDesdobros").children[0].children[0].value, "29");
  await existing.elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.equal(existing.elements.get("formError").textContent, "");
  assert.deepEqual(Array.from(existing.calls[0].desdobros), [14, 29]);

  const legacy = await setup(order);
  assert.equal(legacy.elements.get("desdobro").value, "");
  await legacy.elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.match(legacy.elements.get("formError").textContent, /desdobros em números inteiros positivos/);
  assert.equal(legacy.calls.length, 0);
  legacy.elements.get("desdobro").value = "9";
  await legacy.elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.equal(legacy.elements.get("formError").textContent, "");
  assert.deepEqual(Array.from(legacy.calls[0].desdobros), [9]);
});

test("endereço padrão acompanha o departamento sem impedir escolha manual", async () => {
  const { elements, events, data } = await setup();
  data.departments = [
    { id: "d1", name: "Saúde", defaultDeliveryLocationId: "l1" },
    { id: "d2", name: "Compras", defaultDeliveryLocationId: "l2" },
    { id: "d3", name: "Escola" }
  ];
  data.locations = [
    { id: "l1", name: "Local A", description: "Rua A, 10" },
    { id: "l2", name: "Local B", description: "Rua B, 20" }
  ];
  await events.focus.at(-1)();
  const department = elements.get("orderDepartment"), location = elements.get("deliveryLocation");
  assert.equal(location.children[1].textContent, "Local A — Rua A, 10");
  assert.equal(location.children[2].textContent, "Local B — Rua B, 20");
  department.value = "d1";
  department.listeners.change();
  assert.equal(location.value, "l1");
  location.value = "l2";
  location.listeners.change();
  await events.focus.at(-1)();
  assert.equal(location.value, "l2");
  department.value = "d3";
  department.listeners.change();
  assert.equal(location.value, "l2");
  department.value = "d2";
  department.listeners.change();
  assert.equal(location.value, "l2");
  department.value = "d3";
  department.listeners.change();
  assert.equal(location.value, "");
  data.departments[2].defaultDeliveryLocationId = "ausente";
  await events.focus.at(-1)();
  department.listeners.change();
  assert.match(elements.get("deliveryLocationStatus").textContent, /não está disponível/);
  location.value = "l1";
  location.listeners.change();
  assert.equal(elements.get("deliveryLocationStatus").textContent, "");
});

test("lista pregões permitidos para o departamento selecionado", async () => {
  const { elements, data } = await setup(null, "solicitador");
  data.tenders.push({ id: "t2", name: "Restrito", canCreateOrders: true, departmentIds: ["d2"] });
  elements.get("orderTender").value = "t2";
  elements.get("orderDepartment").value = "d1";
  elements.get("orderDepartment").listeners.change();
  assert.equal(elements.get("orderTender").value, "");
  assert.equal(elements.get("availabilityStatus").textContent, "O pregão selecionado não está autorizado para este departamento.");
  assert.ok(!elements.get("orderTender").children.some((entry) => entry.value === "t2"));
  elements.get("orderDepartment").value = "d2";
  elements.get("orderDepartment").listeners.change();
  assert.ok(elements.get("orderTender").children.some((entry) => entry.value === "t2"));
});

test("pesquisa itens da licitação, bloqueia dados do vencedor e envia o item selecionado", async () => {
  const { elements, calls, data, clipboard } = await setup();
  data.tenders[0].number = "018/2026";
  data.locations[0].description = "Rua A, 10";
  elements.get("orderTender").value = "t1";
  elements.get("orderDepartment").value = "d1";
  elements.get("deliveryLocation").value = "l1";
  elements.get("orderDepartment").listeners.change();
  await new Promise((resolve) => setImmediate(resolve));
  const rows = elements.get("itemsBody").rows;
  assert.equal(rows.length, 2);
  assert.match(elements.get("itemsHeader").innerHTML, /Saldo atual/);
  assert.match(elements.get("itemsHeader").innerHTML, /Qtd\. pedido/);
  assert.equal(rows[0].querySelector(".item-quantity").step, "1");
  assert.equal(rows[0].querySelector(".item-quantity").max, "10");
  assert.equal(rows[0].querySelector(".item-price").disabled, true);
  assert.equal(rows[0].querySelector(".item-price").value, "5.00");
  rows[0].querySelector(".item-price").value = "7.123";
  rows[0].querySelector(".item-price").listeners.blur();
  assert.equal(rows[0].querySelector(".item-price").value, "7.123");
  rows[0].querySelector(".item-price").value = "5.00";
  assert.equal(rows[0].querySelector(".item-lot").disabled, true);
  assert.equal(rows[0].querySelector(".item-number").disabled, true);
  assert.equal(rows[0].querySelector(".requested-balance").disabled, true);
  assert.equal(rows[0].querySelector(".requested-balance").value, "10");
  assert.match(rows[0].innerHTML, /aria-hidden="true">R\$/);

  const search = elements.get("itemSearch");
  search.value = "papel";
  search.listeners.input();
  assert.equal(rows[0].hidden, false);
  assert.equal(rows[1].hidden, true);
  search.value = "caneta";
  search.listeners.input();
  assert.equal(rows[0].hidden, true);
  assert.equal(rows[1].hidden, false);
  search.value = "";
  search.listeners.input();

  const row = rows[0];
  assert.equal(row.querySelector(".item-brand").value, "Marca A");
  assert.equal(row.querySelector(".item-brand").readOnly, true);
  assert.equal(row.querySelector(".item-price").value, "5.00");
  assert.equal(row.querySelector(".item-price").disabled, true);
  assert.equal(elements.get("supplier").readOnly, true);
  row.querySelector(".item-quantity").value = "2.5";
  row.querySelector(".item-quantity").listeners.input();
  assert.equal(row.querySelector(".item-quantity").value, "");
  row.querySelector(".item-quantity").value = "2";
  rows[1].querySelector(".item-quantity").value = "1";
  let blocked = false;
  row.querySelector(".item-quantity").listeners.keydown({ key: ".", preventDefault() { blocked = true; } });
  assert.equal(blocked, true);
  row.querySelector(".remove-item").listeners.click();
  assert.equal(row.querySelector(".item-quantity").value, "");
  assert.equal(elements.get("itemsBody").rows.length, 2);
  row.querySelector(".item-quantity").value = "2";
  elements.get("deliveryDeadline").value = "2099-12-31";
  elements.get("exemptionAddDesdobroAF").listeners.click();
  elements.get("exemptionAdditionalDesdobrosAF").children[0].children[0].value = "23";
  await elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0].desdobrosAF, [17, 23]);
  assert.deepEqual(calls[0].desdobrosOS, []);
  assert.equal(Object.hasOwn(calls[0], "tipo_documento"), false);
  assert.equal(calls[0].tenderId, "t1");
  assert.deepEqual(calls[0].itens.map((item) => item.tenderItemId), ["i1", "i2"]);
  assert.equal(calls[0].itens[0].quantidade, 2);
  assert.equal(calls[0].itens[0].valor_unitario, 5);
  assert.equal(calls[0].descricao, "018/2026 - Pregão");
  assert.equal(elements.get("orderSlipsDialog").open, true);
  const sections = elements.get("orderSlips").children;
  assert.equal(sections.length, 1);
  const [text, copy, status] = sections[0].children;
  assert.equal(text["aria-label"], "Comandas de todos os fornecedores");
  assert.match(text.value, /COMANDA - Fornecedor A — AF/);
  assert.match(text.value, /Pregão: Pregão\nNúmero do pregão: 018\/2026/);
  assert.match(text.value, /Departamento: Saúde\nDesdobro\(s\): 17, 23\nLocal de entrega: Local — Rua A, 10/);
  assert.match(text.value, /Data de criação da comanda: \d{2}\/\d{2}\/\d{4}/);
  assert.match(text.value, /1\s+\|\s*1\s+\|\s*Papel A4\s+\|\s*2\s+\|\s*5\s+\|\s*10/);
  assert.match(text.value, /VALOR TOTAL: 10/);
  assert.match(text.value, /COMANDA - Fornecedor B — AF/);
  assert.match(text.value, /1\s+\|\s*2\s+\|\s*Caneta azul\s+\|\s*1\s+\|\s*3\s+\|\s*3/);
  await copy.listeners.click();
  assert.equal(clipboard.copied[0], text.value);
  assert.equal(status.textContent, "Comandas copiadas.");
  clipboard.fail = true;
  await copy.listeners.click();
  assert.equal(text.selected, true);
  assert.match(status.textContent, /cópia manual/);
  elements.get("finishOrderSlips").listeners.click();
  assert.equal(elements.get("orderSlipsDialog").open, false);
});

test("comanda soma vários itens do mesmo fornecedor e informa falha após pedido já criado", async () => {
  for (const invalidGroupResponse of [false, true]) {
    const { elements, data, calls } = await setup(null, "comprador", { invalidGroupResponse });
    data.candidates.push({ ...data.candidates[0], id: "i3", number: 3, description: "Outro item", price: 1.25 });
    elements.get("orderTender").value = "t1";
    elements.get("orderDepartment").value = "d1";
    elements.get("deliveryLocation").value = "l1";
    elements.get("orderDepartment").listeners.change();
    await new Promise((resolve) => setImmediate(resolve));
    const rows = elements.get("itemsBody").rows;
    rows[0].querySelector(".item-quantity").value = "2";
    rows[2].querySelector(".item-quantity").value = "3";
    elements.get("deliveryDeadline").value = "2099-12-31";
    await elements.get("orderForm").listeners.submit({ preventDefault() {} });
    assert.equal(calls.length, 1);
    if (invalidGroupResponse) {
      assert.match(elements.get("formError").textContent, /Pedido PED-000010 criado, mas não foi possível gerar/);
      assert.equal(elements.get("itemsBody").rows.length, 0);
    } else {
      const sections = elements.get("orderSlips").children;
      assert.equal(sections.length, 1);
      assert.match(sections[0].children[0].value, /1\s+\|\s*1\s+\|\s*Papel A4/);
      assert.match(sections[0].children[0].value, /1\s+\|\s*3\s+\|\s*Outro item\s+\|\s*3\s+\|\s*1.25\s+\|\s*3.75/);
      assert.match(sections[0].children[0].value, /VALOR TOTAL: 13.75/);
    }
  }
});

test("licitação mista mostra desdobros por tipo e envia itens sem seleção manual de AF ou OS", async () => {
  const { elements, data, calls } = await setup(null, "solicitador");
  data.candidates[1] = { ...data.candidates[1], supplierCode: data.candidates[0].supplierCode,
    supplierName: data.candidates[0].supplierName, itemType: "servico" };
  data.candidates.push({ ...data.candidates[0], id: "i3", number: 3, itemType: "patrimonio" });
  elements.get("orderTender").value = "t1";
  elements.get("orderDepartment").value = "d1";
  elements.get("deliveryLocation").value = "l1";
  await elements.get("orderDepartment").listeners.change();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(elements.get("documentType").required, false);
  assert.equal(elements.get("exemptionDesdobrosAFField").hidden, true);
  assert.equal(elements.get("exemptionDesdobrosOSField").hidden, true);
  const rows = elements.get("itemsBody").rows;
  for (const row of rows) {
    const quantity = row.querySelector(".item-quantity");
    quantity.value = "1";
    quantity.listeners.input();
  }
  assert.equal(elements.get("exemptionDesdobrosAFField").hidden, false);
  assert.equal(elements.get("exemptionDesdobrosOSField").hidden, false);
  rows[0].querySelector(".item-quantity").value = "0";
  rows[2].querySelector(".item-quantity").value = "0";
  rows[2].querySelector(".item-quantity").listeners.input();
  assert.equal(elements.get("exemptionDesdobrosAFField").hidden, true);
  assert.equal(elements.get("exemptionDesdobrosOSField").hidden, false);
  rows[0].querySelector(".item-quantity").value = "1";
  rows[2].querySelector(".item-quantity").value = "1";
  rows[1].querySelector(".item-quantity").value = "0";
  rows[1].querySelector(".item-quantity").listeners.input();
  assert.equal(elements.get("exemptionDesdobrosAFField").hidden, false);
  assert.equal(elements.get("exemptionDesdobrosOSField").hidden, true);
  rows[1].querySelector(".item-quantity").value = "1";
  rows[1].querySelector(".item-quantity").listeners.input();
  elements.get("exemptionDesdobroAF").value = "11";
  elements.get("exemptionDesdobroOS").value = "";
  elements.get("deliveryDeadline").value = "2099-12-31";
  await elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.match(elements.get("formError").textContent, /desdobros em números inteiros positivos/);
  assert.equal(calls.length, 0);
  elements.get("exemptionDesdobroOS").value = "22";
  await elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.deepEqual(calls[0].desdobrosAF, [11]);
  assert.deepEqual(calls[0].desdobrosOS, [22]);
  assert.equal(Object.hasOwn(calls[0], "tipo_documento"), false);
  const slips = elements.get("orderSlips").children;
  assert.equal(slips.length, 1);
  const text = slips[0].children[0].value;
  assert.match(text, /COMANDA - Fornecedor A — AF[\s\S]*Desdobro\(s\): 11[\s\S]*VALOR TOTAL: 10/);
  assert.match(text, /COMANDA - Fornecedor A — OS[\s\S]*Desdobro\(s\): 22[\s\S]*VALOR TOTAL: 3/);
  const markup = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "criar.html"), "utf8");
  assert.match(markup, /id="documentTypeField" class="field hidden"/);
});

test("comanda alinha colunas e preserva descrições longas e palavras sem espaços", async () => {
  const { elements, data } = await setup();
  const description = `Descrição com ${"x".repeat(45)} e várias palavras para ultrapassar a largura da coluna`;
  data.candidates[0].description = description;
  data.candidates[1] = { ...data.candidates[1], supplierCode: data.candidates[0].supplierCode,
    supplierName: data.candidates[0].supplierName, lot: 123, number: 456 };
  elements.get("orderTender").value = "t1";
  elements.get("orderDepartment").value = "d1";
  elements.get("deliveryLocation").value = "l1";
  await elements.get("orderDepartment").listeners.change();
  await new Promise((resolve) => setImmediate(resolve));
  for (const row of elements.get("itemsBody").rows) row.querySelector(".item-quantity").value = "1";
  elements.get("deliveryDeadline").value = "2099-12-31";
  await elements.get("orderForm").listeners.submit({ preventDefault() {} });
  const text = elements.get("orderSlips").children[0].children[0].value;
  const lines = text.split("\n").filter((line) => line.includes(" | "));
  const separatorPositions = lines.map((line) => [...line.matchAll(/ \| /g)].map((match) => match.index));
  for (const positions of separatorPositions) assert.deepEqual(positions, separatorPositions[0]);
  const firstDescription = lines.slice(1, -1).map((line) => line.split(" | ")[2].trim()).join("");
  assert.equal(firstDescription.replace(/\s+/g, ""), description.replace(/\s+/g, ""));
  assert.match(lines.at(-1), /123\s+\|\s*456\s+\|\s*Caneta azul/);
});

test("licitação recusa item selecionado sem tipo cadastrado", async () => {
  const { elements, data, calls } = await setup();
  data.candidates[0].itemType = "";
  elements.get("orderTender").value = "t1";
  elements.get("orderDepartment").value = "d1";
  await elements.get("orderDepartment").listeners.change();
  await new Promise((resolve) => setImmediate(resolve));
  const quantity = elements.get("itemsBody").rows[0].querySelector(".item-quantity");
  quantity.value = "1";
  quantity.listeners.input();
  elements.get("deliveryDeadline").value = "2099-12-31";
  await elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.match(elements.get("formError").textContent, /Classifique os itens selecionados/);
  assert.equal(calls.length, 0);
});

test("dispensa pesquisa produtos e permite informar o preço estimado", async () => {
  const { elements } = await setup();
  elements.get("orderOrigin").value = "dispensa";
  await elements.get("orderOrigin").listeners.change();
  const search = elements.get("itemSearch");
  search.value = "lapis";
  search.listeners.input();
  elements.get("itemSearchResults").children[0].children[0].listeners.click();
  const row = elements.get("itemsBody").rows[0];
  assert.equal(row.querySelector(".item-catalog").value, "c1");
  assert.equal(row.querySelector(".item-quantity").step, "1");
  assert.equal(row.querySelector(".item-quantity").min, "1");
  assert.equal(row.querySelector(".item-price").step, "0.01");
  assert.equal(row.querySelector(".item-price").readOnly, false);
  const price = row.querySelector(".item-price");
  assert.equal(price.value, "0.00");
  price.value = "7.1";
  price.listeners.blur();
  assert.equal(price.value, "7.10");
  price.value = "1.234";
  price.validity.valid = false;
  price.listeners.blur();
  assert.equal(price.value, "1.234");
  price.value = "";
  price.listeners.blur();
  assert.equal(price.value, "");
  assert.doesNotMatch(elements.get("itemsHeader").innerHTML, /Saldo atual/);
  assert.equal(row.querySelector(".item-lot").readOnly, false);
  assert.equal(row.querySelector(".item-number").readOnly, false);
});

test("dispensa exibe até 30 caracteres em campo somente leitura e salva o nome completo", async () => {
  const { elements, document, data, calls } = await setup(null, "solicitador");
  const names = ["A".repeat(30), `${"B".repeat(29)}📦Z`];
  data.catalog = names.map((name, index) => ({
    id: `c${index + 1}`, name, description: `Descrição completa ${index + 1}`, unit: "UN", itemType: "material"
  }));
  elements.get("orderOrigin").value = "dispensa";
  await elements.get("orderOrigin").listeners.change();
  for (const name of names) {
    elements.get("itemSearch").value = name;
    elements.get("itemSearch").listeners.input();
    elements.get("itemSearchResults").children[0].children[0].listeners.click();
  }
  const [short, long] = elements.get("itemsBody").rows;
  assert.equal(short.querySelector(".requested-description-display").value, names[0]);
  assert.equal(long.querySelector(".requested-description-display").value, `${"B".repeat(29)}📦...`);
  assert.equal(long.querySelector(".requested-description-display").readOnly, true);
  assert.equal(long.querySelector(".requested-description-display").disabled, false);
  assert.equal(long.querySelector(".item-description").value, names[1]);
  long.querySelector(".item-info").listeners.focus();
  const detail = document.body.children.find((element) => element.id === "requested-item-tooltip");
  assert.equal(detail.children[0].textContent, "Descrição completa 2");
  assert.equal(detail.children[1].textContent, "UN");
  elements.get("exemptionTitle").value = "Aquisição";
  elements.get("exemptionDesdobroAF").value = "17";
  elements.get("deliveryDeadline").value = "2099-12-31";
  for (const id of ["exemptionTerm", "exemptionBudget", "exemptionDemand"]) elements.get(id).files = ["arquivo.pdf"];
  await elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.deepEqual(JSON.parse(calls[0].values.order).itens.map((item) => item.descricao), names);
});

test("cadastro de item na dispensa carrega naturezas e salva a seleção opcional", async () => {
  const { elements, calls, data } = await setup(null, "solicitador");
  data.natures[0].emoji = "📦";
  data.natures.push({ id: "n2", name: "Serviços" });
  elements.get("orderOrigin").value = "dispensa";
  await elements.get("orderOrigin").listeners.change();
  await elements.get("createCatalogItem").listeners.click();
  assert.equal(elements.get("catalogItemDialog").open, true);
  assert.deepEqual(elements.get("catalogItemNature").children.map((option) => [option.value, option.textContent]), [
    ["", "Sem natureza"], ["n1", "📦 Materiais de expediente"], ["n2", "Serviços"]
  ]);
  elements.get("catalogItemName").value = " Papel ";
  elements.get("catalogItemType").value = "material";
  elements.get("catalogItemUnit").value = "u1";
  elements.get("catalogItemNature").value = "n1";
  elements.get("catalogItemDescription").value = " Papel branco ";
  const button = new Element("button");
  const form = elements.get("catalogItemForm");
  await form.listeners.submit({ preventDefault() {}, currentTarget: { querySelector: () => button } });
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    name: "Papel", abbreviation: "Papel", unitId: "u1", natureId: "n1", description: "Papel branco", itemType: "material"
  });
  assert.equal(elements.get("catalogItemDialog").open, false);
  assert.equal(elements.get("itemSearch").value, "Papel");
  assert.equal(elements.get("itemSearchResults").children[0].children[0].textContent, "Papel (Unidade)");
  assert.equal(button.disabled, false);

  elements.get("catalogItemNature").value = "";
  await form.listeners.submit({ preventDefault() {}, currentTarget: { querySelector: () => button } });
  assert.equal(JSON.parse(calls[1].options.body).natureId, "");

  data.natureError = "Falha ao carregar naturezas.";
  await elements.get("createCatalogItem").listeners.click();
  assert.equal(elements.get("catalogItemDialog").open, false);
  assert.equal(elements.get("formError").textContent, "Falha ao carregar naturezas.");
});

test("cadastro de item na dispensa exige o tipo", async () => {
  const { elements, calls } = await setup(null, "solicitador");
  const button = new Element("button");
  const form = elements.get("catalogItemForm");
  await form.listeners.submit({ preventDefault() {}, currentTarget: { querySelector: () => button } });
  assert.match(elements.get("catalogItemError").textContent, /Selecione o tipo/);
  assert.equal(calls.some((call) => call.url === "/api/catalog-items"), false);
  assert.equal(button.disabled, false);
});

test("dispensa remove o item ao usar X e permite pesquisá-lo novamente", async () => {
  const { elements } = await setup();
  elements.get("orderOrigin").value = "dispensa";
  await elements.get("orderOrigin").listeners.change();
  const search = elements.get("itemSearch");
  search.value = "lapis";
  search.listeners.input();
  elements.get("itemSearchResults").children[0].children[0].listeners.click();
  const row = elements.get("itemsBody").rows[0];
  row.querySelector(".remove-item").listeners.click();

  assert.equal(elements.get("itemsBody").rows.length, 0);
  search.value = "lapis";
  search.listeners.input();
  assert.equal(elements.get("itemSearchResults").children[0].children[0].disabled, false);
});

test("solicitador não vê fornecedor na criação, mas o vencedor da licitação é enviado", async () => {
  const { elements, calls } = await setup(null, "solicitador");
  assert.equal(elements.get("supplier").closest().hidden, true);
  assert.equal(elements.get("supplierDocument").closest().hidden, true);
  assert.equal(elements.get("supplier").required, false);
  elements.get("orderTender").value = "t1";
  elements.get("orderDepartment").value = "d1";
  await elements.get("orderDepartment").listeners.change();
  await new Promise((resolve) => setImmediate(resolve));
  const search = elements.get("itemSearch");
  search.value = "fornecedor a";
  search.listeners.input();
  assert.match(elements.get("itemSearchResults").children[0].textContent, /Nenhum/);
  search.value = "papel";
  search.listeners.input();
  assert.equal(elements.get("itemsBody").rows.length, 2);
  assert.equal(elements.get("itemsBody").rows[0].hidden, false);
  assert.equal(elements.get("itemsBody").rows[1].hidden, true);
  elements.get("itemsBody").rows[0].querySelector(".item-quantity").value = "1";
  elements.get("orderDescription").value = "Pedido";
  elements.get("deliveryDeadline").value = "2099-12-31";
  await elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.equal(calls[0].itens[0].tenderItemId, "i1");
  assert.equal(Object.hasOwn(calls[0], "tipo_documento"), false);
  elements.get("orderOrigin").value = "dispensa";
  await elements.get("orderOrigin").listeners.change();
  assert.equal(elements.get("supplier").closest().hidden, true);
  assert.equal(elements.get("supplier").required, false);
  elements.get("orderOrigin").value = "licitacao";
  await elements.get("orderOrigin").listeners.change();
  assert.equal(elements.get("supplier").closest().hidden, true);
});

test("dispensa não envia fornecedor e mantém preço estimado do item", async () => {
  const { elements, calls } = await setup(null, "solicitador");
  elements.get("orderOrigin").value = "dispensa";
  await elements.get("orderOrigin").listeners.change();
  const search = elements.get("itemSearch");
  search.value = "lápis";
  search.listeners.input();
  elements.get("itemSearchResults").children[0].children[0].listeners.click();
  const row = elements.get("itemsBody").rows[0];
  row.querySelector(".item-price").value = "3";
  row.querySelector(".item-lot").value = "Lote 3";
  row.querySelector(".item-number").value = "7";
  elements.get("exemptionTitle").value = "Aquisição de material";
  elements.get("exemptionDesdobroAF").value = "17";
  elements.get("deliveryDeadline").value = "2099-12-31";
  for (const id of ["exemptionTerm", "exemptionBudget", "exemptionDemand"]) elements.get(id).files = ["arquivo.pdf"];
  await elements.get("orderForm").listeners.submit({ preventDefault() {} });
  const body = JSON.parse(calls[0].values.order);
  assert.notEqual(elements.get("orderSlipsDialog").open, true);
  assert.equal(body.titulo, "Aquisição de material");
  assert.deepEqual(body.desdobrosAF, [17]);
  assert.deepEqual(body.desdobrosOS, []);
  assert.equal(Object.hasOwn(body, "fornecedor"), false);
  assert.equal(Object.hasOwn(body, "codigo_fornecedor"), false);
  assert.equal(body.itens[0].valor_unitario, 3);
  assert.equal(body.itens[0].lote, "Lote 3");
  assert.equal(body.itens[0].numero, "7");
});

test("dispensa mista exige título e desdobros separados para AF e OS", async () => {
  const { elements, calls } = await setup(null, "solicitador");
  elements.get("orderOrigin").value = "dispensa";
  await elements.get("orderOrigin").listeners.change();
  const search = elements.get("itemSearch");
  for (const name of ["lápis", "diária"]) {
    search.value = name;
    search.listeners.input();
    elements.get("itemSearchResults").children[0].children[0].listeners.click();
  }
  assert.equal(elements.get("exemptionDesdobrosAFField").hidden, false);
  assert.equal(elements.get("exemptionDesdobrosOSField").hidden, false);
  elements.get("exemptionDesdobroAF").value = "11";
  elements.get("exemptionDesdobroOS").value = "22";
  elements.get("orderDepartment").value = "d1";
  elements.get("deliveryLocation").value = "l1";
  elements.get("deliveryDeadline").value = "2099-12-31";
  for (const id of ["exemptionTerm", "exemptionBudget", "exemptionDemand"]) elements.get(id).files = ["arquivo.pdf"];
  const form = elements.get("orderForm");
  await form.listeners.submit({ preventDefault() {} });
  assert.match(elements.get("formError").textContent, /título da contratação/);
  assert.equal(calls.length, 0);

  elements.get("exemptionTitle").value = "Contratação mista";
  await form.listeners.submit({ preventDefault() {} });
  const body = JSON.parse(calls[0].values.order);
  assert.deepEqual(body.desdobrosAF, [11]);
  assert.deepEqual(body.desdobrosOS, [22]);
  assert.deepEqual(body.itens.map((item) => item.catalogItemId), ["c1", "c2"]);
});

test("ao retornar atualiza opções e pesquisa sem perder itens ou seleções", async () => {
  const { elements, events, data } = await setup();
  elements.get("orderTender").value = "t1";
  elements.get("orderDepartment").value = "d1";
  elements.get("deliveryLocation").value = "l1";
  elements.get("orderDepartment").listeners.change();
  await new Promise((resolve) => setImmediate(resolve));
  const search = elements.get("itemSearch");
  search.value = "papel";
  search.listeners.input();
  const row = elements.get("itemsBody").rows[0];
  assert.equal(row.hidden, false);
  row.querySelector(".item-quantity").value = "4";
  data.locations = [...data.locations, { id: "l2", name: "Novo local" }];
  data.candidates = [...data.candidates, { id: "i3", description: "Papel novo", unit: "UN", brand: "Marca A", lot: 2, number: 1, available: 8, supplierName: "Fornecedor A", supplierCode: "a".repeat(16), price: 5 }];
  search.value = "novo";
  await events.focus[0]();
  assert.equal(elements.get("deliveryLocation").value, "l1");
  assert.equal(elements.get("deliveryLocation").children[2].value, "l2");
  assert.equal(elements.get("itemsBody").rows[0].querySelector(".item-catalog").value, "i1");
  assert.equal(elements.get("itemsBody").rows[0].querySelector(".item-quantity").value, "4");
  assert.equal(elements.get("itemsBody").rows.length, 3);
  assert.equal(elements.get("itemsBody").rows[2].hidden, false);
  assert.match(elements.get("itemsBody").rows[2].innerHTML, /Papel novo/);
});

test("lista de pregão limita nomes a 35 caracteres sem alterar os dados do pedido", async () => {
  const { elements, document, data, calls } = await setup();
  const exact = "a".repeat(34) + "😀";
  const long = `${exact} adicional`;
  data.candidates[0].description = exact;
  data.candidates[1].description = long;
  data.candidates[1].fullDescription = "Descrição completa do item";
  elements.get("orderTender").value = "t1";
  elements.get("orderDepartment").value = "d1";
  elements.get("deliveryLocation").value = "l1";
  elements.get("orderDepartment").listeners.change();
  await new Promise((resolve) => setImmediate(resolve));
  const rows = elements.get("itemsBody").rows;
  assert.ok(rows[0].innerHTML.includes(`<span>${exact}</span>`));
  assert.ok(rows[1].innerHTML.includes(`<span>${exact}...</span>`));
  assert.equal(rows[1].querySelector(".item-description").value, long);
  const info = rows[1].querySelector(".item-info");
  info.listeners.focus();
  const detail = document.body.children.find((element) => element.id === "requested-item-tooltip");
  assert.equal(detail.children[0].textContent, "Descrição completa do item");
  assert.equal(detail.children[1].textContent, "UN");
  rows[1].querySelector(".item-quantity").value = "1";
  elements.get("deliveryDeadline").value = "2099-12-31";
  await elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.equal(calls[0].itens[0].descricao, long);
});

test("descrição completa e unidade ficam acessíveis no pregão e na pesquisa da dispensa", async () => {
  const { elements, document } = await setup();
  elements.get("orderTender").value = "t1";
  elements.get("orderDepartment").value = "d1";
  elements.get("orderDepartment").listeners.change();
  await new Promise((resolve) => setImmediate(resolve));
  const search = elements.get("itemSearch");
  search.value = "qualidade";
  search.listeners.input();
  const row = elements.get("itemsBody").rows[0];
  const info = row.querySelector(".item-info");
  const detail = document.body.children.find((element) => element.id === "requested-item-tooltip");
  assert.match(row.innerHTML, /Papel A4/);
  assert.equal(row.hidden, false);
  const headers = elements.get("itemsHeader").innerHTML;
  assert.equal((headers.match(/<th\b/g) || []).length, (row.innerHTML.match(/<td\b/g) || []).length);
  assert.doesNotMatch(headers, /aria-label="Descrição completa"/);
  assert.ok(detail);
  assert.equal(detail.role, "tooltip");
  assert.equal(detail.hidden, true);
  info.listeners.pointerenter({ clientX: 40, clientY: 50 });
  assert.equal(detail.hidden, false);
  assert.equal(info["aria-expanded"], "true");
  assert.equal(detail.children[0].textContent, "Papel sulfite branco de alta qualidade");
  assert.equal(detail.children[1].textContent, "PACOTE");
  assert.equal(detail.style.left, "54px");
  assert.equal(detail.style.top, "64px");
  info.listeners.pointermove({ clientX: 60, clientY: 70 });
  assert.equal(detail.style.left, "74px");
  assert.equal(detail.style.top, "84px");
  info.listeners.pointerleave();
  assert.equal(detail.hidden, true);
  info.listeners.focus();
  assert.equal(detail.hidden, false);
  assert.equal(detail.style.left, "34px");
  assert.equal(detail.style.top, "59px");
  info.listeners.blur();
  assert.equal(detail.hidden, true);
  assert.equal(elements.get("itemsBody").rows.length, 2);
  elements.get("orderOrigin").value = "dispensa";
  await elements.get("orderOrigin").listeners.change();
  search.value = "preto";
  search.listeners.input();
  const [select, exemptionInfo, exemptionDetail] = elements.get("itemSearchResults").children[0].children;
  assert.match(select.textContent, /Lápis/);
  assert.doesNotMatch(select.textContent, /preto/);
  exemptionInfo.listeners.pointerenter({ clientX: 40, clientY: 50, pointerType: "mouse" });
  assert.equal(exemptionDetail.hidden, false);
  assert.equal(exemptionDetail.style.left, "54px");
  exemptionInfo.listeners.pointermove({ clientX: 60, clientY: 70, pointerType: "mouse" });
  assert.equal(exemptionDetail.style.left, "74px");
  assert.equal(exemptionDetail.style.top, "84px");
  exemptionInfo.listeners.pointerleave();
  assert.equal(exemptionDetail.hidden, true);
  exemptionInfo.listeners.click();
  assert.equal(exemptionDetail.children[0].textContent, "Lápis preto");
  assert.equal(exemptionDetail.children[1].textContent, "UN");
  assert.equal(exemptionDetail.children[1].className, "requested-item-unit");
  assert.equal(exemptionDetail.hidden, false);
});

test("edição preserva item e bloqueia alterações quando há cancelamento pendente", async () => {
  const order = { id: "PED-000001", data: "2026-12-04", data_entrega: "2026-12-15", descricao: "Pedido",
    fornecedor: "Fornecedor A", codigo_fornecedor: "a".repeat(16), AF: "", tipo_documento: "AF", tenderId: "t1",
    departmentId: "d1", deliveryLocationId: "l1", comentarios: [], cancelamentos: [{ status: "pendente" }],
    itens: [{ tenderItemId: "i1", descricao: "Papel A4", quantidade: 2, quantidade_entregue: 0, valor_unitario: 5 }] };
  const { elements } = await setup(order);
  const row = elements.get("itemsBody").rows[0];
  assert.equal(row.querySelector(".item-catalog").value, "i1");
  assert.equal(row.querySelector(".item-brand").value, "Marca A");
  assert.equal(row.querySelector(".item-quantity").readOnly, true);
  assert.equal(row.querySelector(".remove-item").disabled, true);
  assert.equal(elements.get("itemSearchField").hidden, true);
  assert.equal(elements.get("supplier").value, "Fornecedor A");
  assert.equal(elements.get("supplier").readOnly, true);
});

test("exclusão exige confirmação e envia versão do pedido", async () => {
  const order = { id: "PED-000001", versao: 3, status: "pendente", data: "2026-12-04", data_entrega: "2026-12-15",
    descricao: "Pedido", fornecedor: "Loja", codigo_fornecedor: "a".repeat(16), comentarios: [], itens: [] };
  const cancelled = await setup(order, "comprador", { confirm: false });
  await cancelled.elements.get("deleteOrder").listeners.click();
  assert.equal(cancelled.calls.length, 0);
  const accepted = await setup(order);
  assert.equal(accepted.elements.get("deleteOrder").hidden, false);
  await accepted.elements.get("deleteOrder").listeners.click();
  assert.equal(accepted.calls[0].url, "/api/orders/PED-000001");
  assert.equal(accepted.calls[0].options.method, "DELETE");
  assert.equal(accepted.calls[0].options.auth, true);
  assert.equal(JSON.parse(accepted.calls[0].options.body).versao, 3);
  assert.equal(accepted.window.location.href, "pedidos.html");
});

test("exclusão de dispensa pede confirmação e usa rota em cascata", async () => {
  const exemption = { id: "PED-000002", versao: 4, origem: "dispensa", status: "formalizado",
    data: "2026-12-04", descricao: "Dispensa", comentarios: [], itens: [] };
  const { elements, calls, window } = await setup(exemption);
  assert.equal(elements.get("deleteOrder").hidden, false);
  await elements.get("deleteOrder").listeners.click();
  assert.equal(calls[0].url, "/api/exemptions/PED-000002");
  assert.equal(calls[0].options.method, "DELETE");
  assert.equal(JSON.parse(calls[0].options.body).versao, 4);
  assert.equal(window.location.href, "pedidos.html");
});

test("erro de exclusão permanece na edição e permite tentar novamente", async () => {
  const order = { id: "PED-000001", versao: 1, status: "pendente", data: "2026-12-04", data_entrega: "2026-12-15",
    descricao: "Pedido", fornecedor: "Loja", codigo_fornecedor: "a".repeat(16), comentarios: [], itens: [] };
  const { elements, window } = await setup(order, "comprador", { error: "Pedido alterado." });
  assert.equal(elements.get("deleteOrder").hidden, false);
  await elements.get("deleteOrder").listeners.click();
  assert.equal(elements.get("formError").textContent, "Pedido alterado.");
  assert.equal(elements.get("deleteOrder").disabled, false);
  assert.equal(elements.get("submitOrder").disabled, false);
  assert.equal(window.location.href, "");
});

test("exclusão fica disponível em qualquer status e para AF de dispensa, mas não para OS ou pedidos-pai", async () => {
  const base = { id: "PED-000001", versao: 1, status: "pendente", data: "2026-12-04", data_entrega: "2026-12-15",
    descricao: "Pedido", fornecedor: "Loja", codigo_fornecedor: "a".repeat(16), comentarios: [], itens: [] };
  for (const status of ["pendente", "em aberto", "concluido", "indeferido"]) {
    const { elements } = await setup({ ...base, status });
    assert.equal(elements.get("deleteOrder").hidden, false, status);
  }
  const generatedAf = await setup({ ...base, identificado: true, tipo_documento: "AF", dispensaId: "PED-000002" });
  assert.equal(generatedAf.elements.get("deleteOrder").hidden, false);
  const deliveredAf = await setup({ ...base, identificado: true, tipo_documento: "AF", dispensaId: "PED-000002",
    itens: [{ codigo: 1, quantidade_entregue: 1 }] });
  assert.equal(deliveredAf.elements.get("deleteOrder").hidden, true);
  for (const changes of [
    { identificado: true, tipo_documento: "OS", dispensaId: "PED-000002" },
    { pedidoPai: true }
  ]) {
    const { elements } = await setup({ ...base, ...changes });
    assert.equal(elements.get("deleteOrder").hidden, true, JSON.stringify(changes));
  }
});

test("departamentos aparecem em ordem alfabética ao criar e atualizar o formulário", async () => {
  const departments = [
    { id: "d1", name: "Saúde" }, { id: "d2", name: "Educação" },
    { id: "d3", name: "Administração" }, { id: "d4", name: "ambulância" }
  ];
  const { elements } = await setup(null, "comprador", { departments, strictDepartmentSelect: true });
  const select = elements.get("orderDepartment");
  const names = () => select.children.map((option) => option.textContent);
  const expected = ["Selecione um departamento", "Administração", "ambulância", "Educação", "Saúde"];
  assert.deepEqual(names(), expected);
  assert.deepEqual(departments.map((department) => department.name), ["Saúde", "Educação", "Administração", "ambulância"]);
  elements.get("orderTender").value = "t1";
  select.value = "d1";
  select.listeners.change();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(names(), expected);
  assert.equal(select.value, "d1");
  const requester = await setup(null, "solicitador", { departments });
  assert.deepEqual(requester.elements.get("orderDepartment").children.map((option) => option.textContent),
    ["Selecione um departamento", "Saúde"]);
});

test("licitações e locais são ordenados pelo nome na criação e edição", async () => {
  const tenders = [
    { id: "t1", name: "Saúde", number: "001/2026", canCreateOrders: true },
    { id: "t2", name: "Água", number: "020/2026", canCreateOrders: true },
    { id: "t3", name: "Educação", canCreateOrders: true },
    { id: "t4", name: "Inacessível", canCreateOrders: true, departmentIds: ["d2"] }
  ];
  const locations = [
    { id: "l1", name: "Saúde", description: "Rua S" },
    { id: "l2", name: "Água", description: "Rua A" },
    { id: "l3", name: "Educação", description: "Rua E" }
  ];
  const options = { tenders, locations };
  const names = (select) => select.children.map((entry) => entry.textContent);
  const expectedLocations = ["Selecione um local", "Água — Rua A", "Educação — Rua E", "Saúde — Rua S"];
  const created = await setup(null, "comprador", options);
  assert.deepEqual(names(created.elements.get("orderTender")),
    ["Selecione uma licitação", "020/2026 - Água", "Educação", "Inacessível", "001/2026 - Saúde"]);
  assert.deepEqual(names(created.elements.get("deliveryLocation")), expectedLocations);
  created.elements.get("orderTender").value = "t1";
  created.elements.get("orderDepartment").value = "d1";
  created.elements.get("deliveryLocation").value = "l1";
  await created.events.focus.at(-1)();
  assert.deepEqual(names(created.elements.get("orderTender")),
    ["Selecione uma licitação", "020/2026 - Água", "Educação", "001/2026 - Saúde"]);
  assert.equal(created.elements.get("orderTender").value, "t1");
  assert.equal(created.elements.get("deliveryLocation").value, "l1");
  assert.deepEqual(tenders.map((entry) => entry.id), ["t1", "t2", "t3", "t4"]);
  assert.deepEqual(locations.map((entry) => entry.id), ["l1", "l2", "l3"]);

  const base = { id: "PED-000001", identificado: true, status: "em aberto", versao: 1,
    data: "2026-12-04", data_entrega: "2026-12-15", descricao: "Pedido", fornecedor: "Loja",
    codigo_fornecedor: "a".repeat(16), departmentId: "d1", departmentName: "Saúde", deliveryLocationId: "l1",
    tipo_documento: "AF", AF: "42", desdobros: [1], comentarios: [],
    itens: [{ descricao: "Papel", quantidade: 1, quantidade_entregue: 0, valor_unitario: 5 }] };
  for (const linked of [true, false]) {
    const edited = await setup({ ...base, ...(linked ? { tenderId: "t1" } : { dispensaId: "PED-000002" }) },
      "comprador", options);
    assert.deepEqual(names(edited.elements.get("deliveryLocation")), expectedLocations);
    assert.equal(edited.elements.get("deliveryLocation").value, "l1");
    if (linked) {
      assert.deepEqual(names(edited.elements.get("orderTender")),
        ["Selecione uma licitação", "020/2026 - Água", "Educação", "Inacessível", "001/2026 - Saúde"]);
      assert.equal(edited.elements.get("orderTender").value, "t1");
    }
  }
});

test("edição de AF e OS permite alterar o departamento sem descartar alterações", async () => {
  const base = { id: "PED-000001", identificado: true, status: "em aberto", versao: 1,
    data: "2026-12-04", data_entrega: "2026-12-15", descricao: "Pedido", fornecedor: "Loja",
    codigo_fornecedor: "a".repeat(16), departmentId: "d1", departmentName: "Saúde", AF: "42", desdobros: [1],
    comentarios: [], itens: [{ tenderItemId: "i1", descricao: "Papel A4", quantidade: 2, quantidade_entregue: 0, valor_unitario: 5 }] };
  for (const tipo_documento of ["AF", "OS"]) {
    for (const linked of [true, false]) {
      const order = { ...base, tipo_documento, ...(linked
        ? { tenderId: "t1", deliveryLocationId: "l1" }
        : { dispensaId: "PED-000002", deliveryLocationId: "l1" }) };
      const { elements, calls } = await setup(order, "comprador", {
        departments: [{ id: "d1", name: "Saúde" }, { id: "d2", name: "Educação" }],
        strictDepartmentSelect: true
      });
      const department = elements.get("orderDepartment");
      assert.equal(department.disabled, false);
      assert.equal(department.value, "d1");
      assert.deepEqual(department.children.map((entry) => entry.textContent), ["Selecione um departamento", "Educação", "Saúde"]);
      elements.get("itemsBody").rows[0].querySelector(".item-quantity").value = "3";
      department.value = "d2";
      department.listeners.change();
      assert.equal(elements.get("itemsBody").rows[0].querySelector(".item-quantity").value, "3");
      await elements.get("orderForm").listeners.submit({ preventDefault() {} });
      assert.equal(calls[0].departmentId, "d2");
      assert.equal(calls[0].itens[0].quantidade, 3);
    }
  }
});

test("itens de fornecedores com ATA vencida ficam desabilitados e não podem ser selecionados", async () => {
  const { elements, calls } = await setup();
  elements.get("orderTender").value = "t1";
  elements.get("orderDepartment").value = "d1";
  await elements.get("orderDepartment").listeners.change();
  await new Promise((resolve) => setImmediate(resolve));
  const rows = elements.get("itemsBody").rows;
  
  // Primeira linha (Papel A4) - fornecedor com ATA válida
  assert.equal(rows[0].querySelector(".item-quantity").disabled, false);
  
  // Segunda linha (Caneta azul) - fornecedor com ATA vencida
  assert.equal(rows[1].querySelector(".item-quantity").disabled, true);
  assert.equal(rows[1].style.opacity, "0.6");
  
  // Tentar enviar com item de ATA vencida deve rejeitar
  rows[1].querySelector(".item-quantity").value = "1";
  rows[0].querySelector(".item-quantity").value = "0";
  elements.get("orderDate").value = "2026-12-04";
  elements.get("deliveryDeadline").value = "2026-12-15";
  
  await elements.get("orderForm").listeners.submit({ preventDefault() {} });
  assert.match(elements.get("formError").textContent, /ATA vencida/);
  assert.equal(calls.length, 0);
});
