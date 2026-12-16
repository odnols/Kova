"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const orderDataWindow = { innerWidth: 800, innerHeight: 600 };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "order-data.js"), "utf8"),
  { window: orderDataWindow, document: { createElement: () => ({ textContent: "", className: "" }) } });

const order = { id: "PED-1", departmentId: "d1", descricao: "Pedido", fornecedor: "Loja",
  codigo_fornecedor: "a".repeat(16), status: "em aberto", itens: [], total: 0, valor_entregue: 0, valor_aberto: 0 };

async function setup({ code = "", tenderId = "", error = null, orders: loadedOrders, lookupResults = {}, status = "", role = "comprador", authenticated = true } = {}) {
  const elements = new Map();
  const requestedCodes = [];
  const buttons = ["", "pendente", "indeferido", "em aberto", "atrasado", "concluido", "cancelado"].map((status, index) => ({
    dataset: { status }, authOnly: index === 1 || index === 2, attributes: {}, listeners: {},
    classList: { toggle() {} },
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(type, callback) { this.listeners[type] = callback; }
  }));
  const document = { getElementById(id) {
    if (!elements.has(id)) elements.set(id, {
      value: "", innerHTML: "", textContent: "", style: {}, offsetWidth: 200, offsetHeight: 100, classList: { add() {}, remove() {} },
      children: [], replaceChildren(...children) { this.children = children; }, appendChild(child) { this.children.push(child); },
      listeners: {},
      addEventListener(type, callback) { this.listeners[type] = callback; },
      querySelectorAll(selector) { return selector === ".pill-btn.auth-only" ? buttons.filter((button) => button.authOnly) : buttons; }
    });
    return elements.get(id);
  } };
  const window = {
    OrderData: { money: String, formatDate: String, orderLabel: orderDataWindow.OrderData.orderLabel, orderIdentifier: orderDataWindow.OrderData.orderIdentifier,
      shortItemDescription: orderDataWindow.OrderData.shortItemDescription,
      completionDate: orderDataWindow.OrderData.completionDate,
      bindDescriptionTooltip: orderDataWindow.OrderData.bindDescriptionTooltip,
      matchesOrderIdentifier: orderDataWindow.OrderData.matchesOrderIdentifier,
      normalizeTaxDocument: orderDataWindow.OrderData.normalizeTaxDocument,
      formatTaxDocument: orderDataWindow.OrderData.formatTaxDocument,
      supplierCodeFromDocument: async () => "a".repeat(16),
      supplierKey: (name) => String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR"),
      loadOrders: async (code) => { requestedCodes.push(code); if (error) throw new Error(error);
        const result = Object.hasOwn(lookupResults, code) ? lookupResults[code] : loadedOrders || [order];
        if (result instanceof Error) throw result;
        return result; } },
    DepartmentData: { load: async () => [{ id: "d1", color: "#123456" }] }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "view.js"), "utf8"), {
    window, document, sessionStorage: { getItem: (key) => key === "kova_role" ? role : authenticated ? "token" : null },
    location: { search: `${code ? `?code=${encodeURIComponent(code)}` : ""}${tenderId ? `${code ? "&" : "?"}tender=${encodeURIComponent(tenderId)}` : ""}` },
    URLSearchParams, setTimeout
  });
  await new Promise((resolve) => setImmediate(resolve));
  if (status) buttons.find((button) => button.dataset.status === status).listeners.click();
  elements.buttons = buttons;
  elements.requestedCodes = requestedCodes;
  return elements;
}

test("link de fornecedor consulta o código público com e sem sessão e mantém os filtros", async () => {
  const code = "f".repeat(64);
  const orders = [{ ...order, id: "PED-A" }, { ...order, id: "PED-B", status: "concluido" }];
  for (const authenticated of [false, true]) {
    const elements = await setup({ code: code.toUpperCase(), authenticated, role: authenticated ? "comprador" : "", orders });
    assert.equal(elements.requestedCodes.at(-1), code);
    assert.match(elements.get("ordersList").innerHTML, /PED-A/);
    assert.match(elements.get("ordersList").innerHTML, /PED-B/);
    if (authenticated) {
      elements.buttons.find((button) => button.dataset.status === "concluido").listeners.click();
      assert.doesNotMatch(elements.get("ordersList").innerHTML, /PED-A/);
      assert.match(elements.get("ordersList").innerHTML, /PED-B/);
      elements.get("searchInput").value = "outro pedido";
      await elements.get("searchInput").listeners.input();
      assert.doesNotMatch(elements.get("ordersList").innerHTML, /PED-B/);
    }
  }
  const old = await setup({ code: "a".repeat(16), authenticated: true });
  assert.equal(old.requestedCodes[0], "");
  const invalid = await setup({ code: "z".repeat(64), authenticated: false });
  assert.equal(invalid.requestedCodes.length, 0);
  assert.match(invalid.get("ordersList").innerHTML, /Código inválido/);
});

test("quantidade de itens usa singular e plural na lista e nos cartões", async () => {
  const item = { descricao: "Item", quantidade: 1, quantidade_entregue: 0, valor_total: 1, valor_entregue: 0, valor_aberto: 1 };
  for (const count of [0, 1, 2]) {
    const elements = await setup({ orders: [{ ...order, itens: Array(count).fill(item) }] });
    assert.match(elements.get("ordersList").innerHTML, new RegExp(`class="order-meta">${count} ${count === 1 ? "item" : "itens"}<`));
  }
  for (const count of [4, 5]) {
    const elements = await setup({ role: "fornecedor", orders: [{ ...order, itens: Array(count).fill(item) }] });
    assert.match(elements.get("ordersList").innerHTML, new RegExp(`class="items-count">\\+${count - 3} ${count === 4 ? "item" : "itens"}<`));
  }
});

test("lista mantém AF/OS e exibe aviso de coleta somente para pedidos em aberto", async () => {
  const cancelledPickup = {
    ...order, id: "PED-CANCELADO", identifier: "2026-OS-1423", data: "2026-12-01",
    status: "cancelado", cancelledAt: "2026-12-10", tipo_documento: "OS", AF: "1423",
    identificado: true, codigo_documento: "OS1423.2026", pickupRequired: true,
    itens: [{ descricao: "Item", quantidade: 2, quantidade_entregue: 1, valor_total: 20, valor_entregue: 10, valor_aberto: 10 }]
  };
  const buyer = await setup({ orders: [cancelledPickup] });
  const buyerHtml = buyer.get("ordersList").innerHTML;
  assert.match(buyerHtml, /class="order-row cancelado"/);
  assert.match(buyerHtml, /class="status-pill cancelado">Cancelado<\/span>/);
  assert.match(buyerHtml, /class="status-pill cancelado cancellation-date-pill">Cancelado em: 2026-12-10<\/span>/);
  assert.doesNotMatch(buyerHtml, /Em aberto/);
  assert.match(buyerHtml, /class="table-document-link" href="pedido\.html\?id=2026-OS-1423"[^>]*><span aria-hidden="true">🔗<\/span> OS 1423<\/a>/);
  assert.doesNotMatch(buyerHtml, /Necessita coleta, verificar detalhes no 🔗/);
  buyer.buttons.find((button) => button.dataset.status === "cancelado").listeners.click();
  assert.match(buyer.get("ordersList").innerHTML, /PED-CANCELADO/);

  const supplier = await setup({ orders: [cancelledPickup], role: "fornecedor" });
  const supplierHtml = supplier.get("ordersList").innerHTML;
  assert.match(supplierHtml, /class="supplier-card cancelado"/);
  assert.match(supplierHtml, /class="status-pill cancelado cancellation-date-pill">Cancelado em: 2026-12-10<\/span>/);
  assert.doesNotMatch(supplierHtml, /Em aberto/);
  assert.match(supplierHtml, /class="table-document-link" href="pedido\.html\?id=2026-OS-1423"[^>]*><span aria-hidden="true">🔗<\/span> OS 1423<\/a>/);
  assert.doesNotMatch(supplierHtml, /Necessita coleta, verificar detalhes no 🔗/);

  const openPickup = { ...cancelledPickup, id: "PED-COLETA", status: "em aberto" };
  const open = await setup({ orders: [openPickup] });
  const openHtml = open.get("ordersList").innerHTML;
  assert.match(openHtml, /class="table-document-link" href="pedido\.html\?id=2026-OS-1423"[^>]*><span aria-hidden="true">🔗<\/span> OS 1423<\/a>/);
  assert.match(openHtml, /class="deadline-pill pickup-required-pill">Necessita coleta, verificar detalhes no 🔗<\/span>/);
  assert.match(openHtml, /Em aberto/);
  assert.doesNotMatch(openHtml, /Prazo de entrega:/);
  const openSupplier = await setup({ orders: [openPickup], role: "fornecedor" });
  assert.match(openSupplier.get("ordersList").innerHTML, /class="deadline-pill pickup-required-pill">Necessita coleta, verificar detalhes no 🔗<\/span>/);

  const page = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedidos.html"), "utf8");
  const css = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");
  assert.match(page, /data-status="cancelado">Cancelado<\/button>/);
  assert.match(css, /\.order-row\.cancelado,\s*\.supplier-card\.cancelado\s*\{[^}]*outline:\s*2px solid #000/s);
  assert.match(css, /\.status-pill\.cancelado,\s*\[data-theme="dark"\]\s+\.status-pill\.cancelado\s*\{[^}]*background:\s*#000;[^}]*color:\s*#fff/s);
  assert.match(css, /\.deadline-pill\.pickup-required-pill\s*\{[^}]*background:\s*#e2f6ec;[^}]*color:\s*#24784c/s);
});

test("valores dos pedidos cancelados não entram nos totais em nenhum filtro", async () => {
  const orders = [
    { ...order, id: "PED-ATIVO", tipo_documento: "AF", total: 100, valor_entregue: 30, valor_aberto: 70 },
    { ...order, id: "PED-CANCELADO-AF", tipo_documento: "AF", status: "cancelado", total: 500, valor_entregue: 50, valor_aberto: 450 },
    { ...order, id: "PED-CANCELADO-OS", tipo_documento: "OS", status: "cancelado", total: 200, valor_entregue: 20, valor_aberto: 180 }
  ];
  for (const role of ["comprador", "fornecedor"]) {
    const elements = await setup({ orders, role });
    const stats = () => ["totalOrders", "totalValue", "deliveredValue", "openValue"].map((id) => String(elements.get(id).textContent));
    assert.deepEqual(stats(), ["3", "100", "30", "70"]);
    assert.match(elements.get("ordersList").innerHTML, /PED-CANCELADO-AF/);
    elements.buttons.find((button) => button.dataset.status === "cancelado").listeners.click();
    assert.deepEqual(stats(), ["2", "0", "0", "0"]);
    assert.match(elements.get("ordersList").innerHTML, /PED-CANCELADO-OS/);
    elements.get("searchInput").value = "PED-CANCELADO-AF";
    await elements.get("searchInput").listeners.input();
    assert.deepEqual(stats(), ["1", "0", "0", "0"]);
    elements.buttons.find((button) => button.dataset.status === "em aberto").listeners.click();
    assert.deepEqual(stats(), ["0", "0", "0", "0"]);
    elements.get("searchInput").value = "";
    await elements.get("searchInput").listeners.input();
    assert.deepEqual(stats(), ["1", "100", "30", "70"]);
  }
});

test("código curto preserva maiúsculas na consulta pública e na pesquisa", async () => {
  const code = "AbCdEf1234";
  for (const authenticated of [false, true]) {
    const elements = await setup({ code, authenticated, role: authenticated ? "comprador" : "" });
    assert.equal(elements.requestedCodes.at(-1), code);
    assert.match(elements.get("ordersList").innerHTML, /PED-1/);
    if (authenticated) {
      elements.get("searchInput").value = "aBcDeF1234";
      await elements.get("searchInput").listeners.input();
      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(elements.requestedCodes.at(-1), "aBcDeF1234");
    }
  }
});

test("compradores, administradores e solicitadores pesquisam fornecedores por nome", async () => {
  const orders = [
    { ...order, id: "PED-A", fornecedor: "Papelaria São José", status: "em aberto", data_entrega: "2099-01-01" },
    { ...order, id: "PED-B", fornecedor: "Papelaria São José", status: "concluido" },
    { ...order, id: "PED-C", fornecedor: "Outra empresa" }
  ];
  for (const role of ["comprador", "administrador", "solicitador"]) {
    const elements = await setup({ role, orders });
    const input = elements.get("searchInput");
    input.value = "sao jose";
    input.listeners.input();
    assert.match(elements.get("ordersList").innerHTML, /PED-A/);
    assert.match(elements.get("ordersList").innerHTML, /PED-B/);
    assert.doesNotMatch(elements.get("ordersList").innerHTML, /PED-C/);
    elements.buttons.find((button) => button.dataset.status === "concluido").listeners.click();
    assert.doesNotMatch(elements.get("ordersList").innerHTML, /PED-A|PED-C/);
    assert.match(elements.get("ordersList").innerHTML, /PED-B/);
    assert.equal(elements.buttons.find((button) => button.dataset.status === "concluido").attributes["aria-pressed"], "true");
    input.value = "";
    input.listeners.input();
    assert.match(elements.get("ordersList").innerHTML, /PED-B/);
  }
});

test("pesquisa unificada também está disponível para fornecedor e consulta pública", async () => {
  const supplier = await setup({ role: "fornecedor" });
  assert.equal(supplier.get("supplierPillButtons").hidden, false);
  const publicView = await setup({ role: "", authenticated: false, code: "a".repeat(16) });
  assert.match(publicView.get("ordersList").innerHTML, /supplier-card/);
  publicView.get("searchInput").value = "inexistente";
  await publicView.get("searchInput").listeners.input();
  assert.doesNotMatch(publicView.get("ordersList").innerHTML, /PED-1/);
  assert.deepEqual(publicView.requestedCodes, ["a".repeat(16)]);
});

test("consulta sem login exige link e não envia a pesquisa como código público", async () => {
  const elements = await setup({ role: "", authenticated: false });
  assert.equal(elements.requestedCodes.length, 0);
  assert.match(elements.get("ordersList").innerHTML, /link de compartilhamento/);
  const input = elements.get("searchInput");
  input.value = "AbCdEf1234";
  await input.listeners.input();
  assert.equal(elements.requestedCodes.length, 0);
  assert.match(elements.get("ordersList").innerHTML, /link de compartilhamento/);
});

test("campo único pesquisa pedidos, fornecedores, documentos e códigos com filtro de status", async () => {
  const orders = [
    { ...order, id: "PED-A", descricao: "Aquisição de papéis", fornecedor: "São José", cnpj_fornecedor: "12.345.678/0001-90",
      data: "2026-01-01", identificado: true, tipo_documento: "AF", AF: "42", codigo_documento: "AF42.2026" },
    { ...order, id: "PED-B", descricao: "Serviço", fornecedor: "Outra empresa", codigo_fornecedor: "b".repeat(16),
      cnpj_fornecedor: "12345678901", status: "concluido" }
  ];
  const elements = await setup({ orders, lookupResults: { Fornecedor: [] } });
  const input = elements.get("searchInput");
  for (const query of ["PED-A", "papeis", "sao jose", "2026-AF-42", "AF42.2026",
    "12.345.678/0001-90", "12345678000190", "a".repeat(16)]) {
    input.value = query;
    await input.listeners.input();
    assert.match(elements.get("ordersList").innerHTML, /PED-A|AF 42/, query);
    assert.doesNotMatch(elements.get("ordersList").innerHTML, /PED-B/, query);
  }
  input.value = "123.456.789-01";
  await input.listeners.input();
  assert.match(elements.get("ordersList").innerHTML, /PED-B/);
  elements.buttons.find((button) => button.dataset.status === "em aberto").listeners.click();
  assert.doesNotMatch(elements.get("ordersList").innerHTML, /PED-B/);
  input.value = "";
  await input.listeners.input();
  assert.match(elements.get("ordersList").innerHTML, /AF 42/);
  assert.doesNotMatch(elements.get("ordersList").innerHTML, /PED-B/);
});

test("pesquisa de código não oculta nomes de dez caracteres e ignora respostas antigas", async () => {
  let resolveOld;
  const old = new Promise((resolve) => { resolveOld = resolve; });
  const visible = { ...order, id: "PED-NOME", fornecedor: "Fornecedor" };
  const shared = { ...order, id: "PED-LINK", fornecedor: "Outra empresa" };
  const elements = await setup({ orders: [visible], lookupResults: { Fornecedor: [], AbCdEf1234: old } });
  const input = elements.get("searchInput");
  input.value = "Fornecedor";
  await input.listeners.input();
  assert.match(elements.get("ordersList").innerHTML, /PED-NOME/);
  input.value = "AbCdEf1234";
  const pending = input.listeners.input();
  input.value = "Fornecedor";
  await input.listeners.input();
  resolveOld([shared]);
  await pending;
  assert.match(elements.get("ordersList").innerHTML, /PED-NOME/);
  assert.doesNotMatch(elements.get("ordersList").innerHTML, /PED-LINK/);
});

test("erros na consulta de código são informados sem apagar resultados locais", async () => {
  const elements = await setup({ orders: [{ ...order, id: "PED-NOME", fornecedor: "Fornecedor" }],
    lookupResults: { Fornecedor: new Error("API indisponível") } });
  const input = elements.get("searchInput");
  input.value = "Fornecedor";
  await input.listeners.input();
  assert.match(elements.get("searchStatus").textContent, /API indisponível/);
  assert.match(elements.get("ordersList").innerHTML, /PED-NOME/);
});

test("consulta renderiza lista e cartões sem carregar mapas", async () => {
  const regular = await setup();
  assert.match(regular.get("ordersList").innerHTML, /border-left: 4px solid #123456/);
  assert.doesNotMatch(regular.get("ordersList").innerHTML, /data-delivery-map/);
  const supplier = await setup({ code: "a".repeat(16) });
  assert.match(supplier.get("ordersList").innerHTML, /supplier-card/);
  assert.doesNotMatch(supplier.get("ordersList").innerHTML, /data-delivery-map/);
});

test("AFs exibem apenas valores em aberto nas consultas normal e por fornecedor", async () => {
  const item = { descricao: "Produto", quantidade: 5, quantidade_entregue: 2,
    valor_total: 50, valor_entregue: 20, valor_aberto: 30 };
  const af = { ...order, id: "AF", tipo_documento: "AF", total: 50, valor_entregue: 20, valor_aberto: 30, itens: [item] };
  const os = { ...af, id: "OS", tipo_documento: "OS" };
  for (const code of ["", "a".repeat(16)]) {
    const elements = await setup({ code, orders: [af, os] });
    const html = elements.get("ordersList").innerHTML;
    const cards = html.match(/<article class="(?:order-row|supplier-card)[\s\S]*?<\/article>/g);
    assert.equal(cards.length, 2);
    assert.match(cards[0], /Em aberto(?::| <strong>)\s*30/);
    assert.doesNotMatch(cards[0], /Total: 50|Total <strong>50|Entregue: 20|Entregue <strong>20|<th>Valor total<\/th>|<th>Entregue<\/th>/);
    assert.match(cards[1], code ? /Total <strong>50/ : /Total: 50/);
    assert.match(cards[1], code ? /Entregue <strong>20/ : /Entregue: 20/);
    assert.equal(elements.get("totalValue").textContent, "100");
    assert.equal(elements.get("deliveredValue").textContent, "40");
    assert.equal(elements.get("openValue").textContent, "60");
  }
});

test("pedidos exibem desdobros na consulta normal e por fornecedor", async () => {
  const item = { ...order, desdobros: [12, 45] };
  const regular = await setup({ orders: [item] });
  assert.match(regular.get("ordersList").innerHTML, /Desdobros: 12, 45/);
  const supplier = await setup({ code: "a".repeat(16), orders: [item] });
  assert.match(supplier.get("ordersList").innerHTML, /Desdobros: <strong>12, 45<\/strong>/);
});

test("cartão apresenta itens com campos contornados e descrição completa acessível", async () => {
  const description = 'Nome "comprido" de item com descrição diferente';
  const item = { descricao: description, fullDescription: "Descrição completa <teste>", unidade: 'Pacote "grande"', quantidade: 2,
    quantidade_entregue: 1, valor_total: 20, valor_entregue: 10, valor_aberto: 10 };
  const elements = await setup({ code: "a".repeat(16), orders: [{ ...order, itens: [item] }] });
  const html = elements.get("ordersList").innerHTML;
  assert.equal((html.match(/class="tender-item-value"/g) || []).length, 8);
  assert.match(html, /data-description="Descrição completa &lt;teste&gt;"/);
  assert.match(html, /data-unit="Pacote &quot;grande&quot;"/);
  assert.match(html, /aria-describedby="itemDescription"/);
  assert.match(html, /Nome &quot;comprido&quot;/);
  const button = {
    dataset: { description: item.fullDescription, unit: item.unidade },
    getBoundingClientRect: () => ({ left: 790, bottom: 590 }),
    closest: () => button
  };
  const list = elements.get("ordersList");
  const detail = elements.get("itemDescription");
  list.listeners.pointerover({ target: button });
  assert.equal(detail.hidden, false);
  assert.equal(detail.children[0].textContent, item.fullDescription);
  assert.equal(detail.children[1].textContent, item.unidade);
  assert.equal(detail.style.left, "592px");
  assert.equal(detail.style.top, "492px");
  list.listeners.pointermove({ target: button, clientX: 100, clientY: 120 });
  assert.equal(detail.style.left, "114px");
  assert.equal(detail.style.top, "134px");
  list.listeners.pointermove({ target: button, clientX: 799, clientY: 599 });
  assert.equal(detail.style.left, "592px");
  assert.equal(detail.style.top, "492px");
  detail.scrollHeight = 500;
  detail.clientHeight = 100;
  detail.scrollTop = 0;
  let prevented = false;
  list.listeners.wheel({ target: button, deltaY: 40, preventDefault: () => { prevented = true; } });
  assert.equal(detail.scrollTop, 40);
  assert.equal(prevented, true);
  list.listeners.pointerout({ target: button });
  assert.equal(detail.hidden, true);
  list.listeners.focusin({ target: button });
  assert.equal(detail.hidden, false);
  list.listeners.focusout({ target: button });
  assert.equal(detail.hidden, true);
  list.listeners.focusin({ target: button });
  elements.get("searchInput").listeners.input();
  assert.equal(detail.hidden, true);

  const page = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedidos.html"), "utf8");
  assert.match(page, /id="itemDescription" class="requested-item-detail" role="tooltip" hidden/);
  assert.doesNotMatch(page, /itemDescriptionDialog/);

  const legacy = await setup({ code: "a".repeat(16), orders: [{ ...order, itens: [{ ...item, fullDescription: "" }] }] });
  assert.match(legacy.get("ordersList").innerHTML, /data-description="Nome &quot;comprido&quot;/);
});

test("cartões exibem lote e item antes da descrição, inclusive dados antigos", async () => {
  const base = { descricao: "Produto", quantidade: 1, quantidade_entregue: 0, valor_total: 5, valor_entregue: 0, valor_aberto: 5 };
  const elements = await setup({ code: "a".repeat(16), authenticated: false, role: "", orders: [{ ...order, itens: [
    { ...base, lot: 2, number: 12 },
    { ...base, lote: "3", numero: "<4>" },
    { ...base, lot: "", number: null }
  ] }] });
  const html = elements.get("ordersList").innerHTML;
  assert.match(html, /<th>Lote<\/th><th>Item<\/th><th>Descrição do item<\/th><th>Qtd\. total<\/th>/);
  assert.match(html, /<td><span class="tender-item-value">2<\/span><\/td>\s*<td><span class="tender-item-value">12<\/span><\/td>\s*<td><div class="supplier-item-description"><span class="tender-item-value">Produto<\/span>/);
  assert.match(html, /<span class="tender-item-value">3<\/span><\/td>\s*<td><span class="tender-item-value">&lt;4&gt;<\/span><\/td>/);
  assert.match(html, /<span class="tender-item-value">—<\/span><\/td>\s*<td><span class="tender-item-value">—<\/span><\/td>/);
});

test("descrição do item é limitada a 35 caracteres sem alterar a dica completa", async () => {
  const base = { quantidade: 1, quantidade_entregue: 0, valor_total: 5, valor_entregue: 0, valor_aberto: 5 };
  const exact = "a".repeat(34) + "😀";
  const long = exact + "<extra>";
  const elements = await setup({ code: "a".repeat(16), orders: [{ ...order, itens: [
    { ...base, descricao: exact },
    { ...base, descricao: long }
  ] }] });
  const html = elements.get("ordersList").innerHTML;
  assert.ok(html.includes(`<span class="tender-item-value">${exact}</span>`));
  assert.ok(html.includes(`<span class="tender-item-value">${exact}...</span>`));
  assert.ok(html.includes(`data-description="${exact}&lt;extra&gt;"`));
});

test("consulta oferece liberação apenas para pedidos pendentes sem botões de status redundantes", async () => {
  const pending = { ...order, id: "PED-P", status: "pendente" };
  const completed = { ...order, id: "PED-C", status: "concluido" };
  const elements = await setup({ orders: [pending, order, completed] });
  const html = elements.get("ordersList").innerHTML;

  assert.match(html, /data-status="em aberto" data-id="PED-P"[^>]*>Liberar pedido<\/button>/);
  assert.doesNotMatch(html, /data-status="concluido"/);
  assert.doesNotMatch(html, /data-status="em aberto" data-id="PED-(?:1|C)"/);
  assert.match(html, /class="status-pill ">Em aberto<\/span>/);
  assert.match(html, /class="status-pill concluido">Finalizado<\/span>/);
});

test("filtro pelo pregão exibe todos os pedidos vinculados com seus status", async () => {
  const open = { ...order, id: "PED-10", tenderId: "t1" };
  const completed = { ...order, id: "PED-11", tenderId: "t1", status: "concluido" };
  const unrelated = { ...order, id: "PED-12", tenderId: "t2" };
  const elements = await setup({ tenderId: "t1", orders: [open, completed, unrelated] });
  const html = elements.get("ordersList").innerHTML;

  assert.equal(elements.get("ordersHeading").textContent, "Pedidos deste pregão");
  assert.match(html, /PED-10/);
  assert.match(html, /PED-11/);
  assert.match(html, /Em aberto/);
  assert.match(html, /Finalizado/);
  assert.doesNotMatch(html, /PED-12/);
});

test("consulta esconde pedidos-pai e destaca pedidos em aberto com prazo vencido", async () => {
  const overdue = { ...order, id: "PED-2", data_entrega: "2020-01-01" };
  const parent = { ...order, id: "PED-3", pedidoPai: true, subPedidosDetalhes: [{ id: "PED-2" }] };
  const completed = { ...order, id: "PED-4", data_entrega: "2020-01-01", status: "concluido" };
  const elements = await setup({ orders: [overdue, parent, completed] });
  const html = elements.get("ordersList").innerHTML;

  assert.match(html, /class="order-row overdue"/);
  assert.match(html, /class="deadline-pill overdue">Prazo de entrega:/);
  assert.match(html, /style="border-left: 8px solid #123456"/);
  assert.match(html, /class="status-pill ">Em aberto<\/span>/);
  assert.match(html, /PED-2/);
  assert.match(html, /PED-4/);
  assert.doesNotMatch(html, /PED-3/);
  assert.doesNotMatch(html, /Prazo vencido/);
});

test("pedidos finalizados destacam o cartão em verde e exibem a data de finalização", async () => {
  const completed = { ...order, id: "PED-4", identificado: true, tipo_documento: "AF", AF: "42",
    data: "2026-12-01", status: "concluido", completedAt: "2026-12-04T15:10:00.000Z" };
  const legacy = { ...order, id: "PED-5", identificado: true, tipo_documento: "OS", AF: "43",
    data: "2026-12-01", status: "concluido", comentarios: [
    { texto: "Pedido concluído por comprador.", data: "2026-12-05T10:00:00.000Z" }
  ] };
  const dispensaDocument = { ...order, id: "PED-6", identificado: true, codigo_documento: "2026-AF-44",
    data: "2026-12-01", tipo_documento: "AF", AF: "44", dispensaId: "DISP-1", status: "concluido" };
  const elements = await setup({ orders: [completed, legacy, dispensaDocument] });
  const html = elements.get("ordersList").innerHTML;
  const css = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");

  assert.match(html, /class="order-row completed"/);
  assert.match(html, /class="status-pill concluido completion-date-pill">Finalizado em: 2026-12-04/);
  assert.match(html, /class="status-pill concluido completion-date-pill">Finalizado em: 2026-12-05/);
  assert.match(html, /class="status-pill concluido">Finalizado<\/span>/);
  assert.match(html, /href="criar\.html\?id=PED-6">Editar<\/a>/);
  assert.doesNotMatch(html, /Prazo de entrega:|Em aberto:/);
  assert.match(css, /\.order-row\.completed,[\s\S]*?background:\s*#e2f6ec/);
  assert.match(css, /\[data-theme="dark"\] \.order-row\.completed,[\s\S]*?background:\s*#204638/);
  assert.match(css, /\.status-pill\.completion-date-pill\s*\{[^}]*background:\s*#24784c/);
  assert.match(css, /\[data-theme="dark"\] \.status-pill\.completion-date-pill\s*\{[^}]*background:\s*#347653/);
  assert.match(css, /\.order-row \.status-pill\.concluido:not\(\.completion-date-pill\),\s*\.supplier-card \.status-pill\.concluido:not\(\.completion-date-pill\)\s*\{[^}]*background:\s*#24784c;\s*color:\s*#fff/);
  assert.match(css, /\[data-theme="dark"\] \.order-row \.status-pill\.concluido:not\(\.completion-date-pill\),\s*\[data-theme="dark"\] \.supplier-card \.status-pill\.concluido:not\(\.completion-date-pill\)\s*\{[^}]*background:\s*#347653;\s*color:\s*#fff/);

  const supplier = await setup({ code: "a".repeat(16), orders: [completed] });
  assert.match(supplier.get("ordersList").innerHTML, /class="supplier-card completed"/);
  assert.match(supplier.get("ordersList").innerHTML, /class="status-pill concluido completion-date-pill">Finalizado em: 2026-12-04/);
  assert.doesNotMatch(supplier.get("ordersList").innerHTML, /Prazo de entrega:|Em aberto/);
});

test("consulta mantém dispensas aprovadas acessíveis para formalização", async () => {
  const approved = { ...order, id: "DISP-APROVADA", origem: "dispensa", status: "aprovado" };
  const pending = { ...order, id: "DISP-PENDENTE", origem: "dispensa", status: "pendente" };
  const formalized = { ...order, id: "DISP-FORMALIZADA", origem: "dispensa", status: "formalizado" };
  const rejected = { ...order, id: "DISP-INDEFERIDA", origem: "dispensa", status: "indeferido" };
  const regular = { ...order, id: "PED-REGULAR" };
  const elements = await setup({ orders: [approved, pending, formalized, rejected, regular] });
  const html = elements.get("ordersList").innerHTML;

  assert.match(html, /DISP-APROVADA/);
  assert.match(html, /href="pedido\.html\?id=DISP-APROVADA">Detalhes<\/a>/);
  assert.doesNotMatch(html, /DISP-FORMALIZADA|DISP-INDEFERIDA/);
  assert.match(html, /DISP-PENDENTE/);
  assert.match(html, /PED-REGULAR/);
  assert.equal(elements.get("totalOrders").textContent, 3);

  const supplierView = await setup({ role: "fornecedor", orders: [approved] });
  assert.doesNotMatch(supplierView.get("ordersList").innerHTML, /DISP-APROVADA/);
});

test("filtro atrasado mostra somente pedidos em aberto vencidos e mantém o contorno vermelho", async () => {
  const overdue = { ...order, id: "PED-5", data_entrega: "2020-01-01" };
  const completed = { ...order, id: "PED-6", data_entrega: "2020-01-01", status: "concluido" };
  const upcoming = { ...order, id: "PED-7", data_entrega: "2099-12-31" };
  const elements = await setup({ status: "atrasado", orders: [overdue, completed, upcoming] });
  const html = elements.get("ordersList").innerHTML;

  assert.match(html, /class="order-row overdue"/);
  assert.match(html, /class="deadline-pill overdue">Prazo de entrega:/);
  assert.match(html, /PED-5/);
  assert.doesNotMatch(html, /PED-6|PED-7/);
});

test("consulta formata AF, oculta relações entre pedidos e colore o prazo", async () => {
  const identified = {
    ...order, id: "PED-8", identificado: true, tipo_documento: "AF", AF: "00830", codigo_documento: "AF830.2026", data: "2026-01-15",
    data_entrega: "2099-12-31", pedidoPaiId: "PED-000001"
  };
  const elements = await setup({ orders: [identified] });
  const html = elements.get("ordersList").innerHTML;

  const link = /<a class="table-document-link" href="pedido\.html\?id=2026-AF-830" aria-label="Abrir AF 830 de 2026"><span aria-hidden="true">🔗<\/span> AF 830<\/a>/;
  assert.match(html, link);
  assert.doesNotMatch(html, /Sub-pedido|Pedido pai/);
  assert.match(html, /class="deadline-pill on-time">Prazo de entrega:/);

  const supplier = await setup({ code: "a".repeat(16), orders: [identified] });
  const supplierHtml = supplier.get("ordersList").innerHTML;
  assert.match(supplierHtml, link);
  assert.doesNotMatch(supplierHtml, /Sub-pedido|Pedido pai/);
  assert.match(supplierHtml, /class="deadline-pill on-time">Prazo de entrega:/);
  const publicView = await setup({ code: "a".repeat(16), role: "", authenticated: false, orders: [identified] });
  assert.match(publicView.get("ordersList").innerHTML, link);
});

test("consulta destaca OS identificada e mantém identificação comum para pedido não liberado", async () => {
  const os = { ...order, id: "PED-9", identificado: true, tipo_documento: "OS", AF: "0042",
    codigo_documento: "OS42.2026", data: "2026-01-15" };
  const pending = { ...order, id: "PED-10", status: "pendente", tipo_documento: "AF", AF: "99" };
  const elements = await setup({ orders: [os, pending] });
  const html = elements.get("ordersList").innerHTML;
  assert.match(html, /href="pedido\.html\?id=2026-OS-42" aria-label="Abrir OS 42 de 2026"><span aria-hidden="true">🔗<\/span> OS 42<\/a>/);
  assert.match(html, /<div class="order-number">PED-10<\/div>/);
  assert.doesNotMatch(html, /class="table-document-link"[^>]*>[^<]*AF 99/);
});

test("filtro de status não oferece opções de aprovação ou formalização de dispensa", () => {
  const page = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedidos.html"), "utf8");
  assert.match(page, /data-status="atrasado">Atrasado/);
  assert.doesNotMatch(page, /Dispensa aprovada|Dispensa formalizada/);
});

test("consulta informa falha de carregamento sem depender do mapa", async () => {
  const elements = await setup({ error: "API indisponível" });
  assert.match(elements.get("ordersList").innerHTML, /API indisponível/);
});
