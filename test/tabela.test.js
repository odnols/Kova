"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

class Element {
  constructor() {
    this.children = [];
    this.listeners = {};
    this.dataset = {};
    this.value = "";
    this.innerHTML = "";
    this.textContent = "";
    this.hidden = false;
    this.open = false;
    this.style = {};
    this.classList = { toggle() {} };
  }
  addEventListener(type, handler, options) { this.listeners[type] = handler; this.listenerOptions ||= {}; this.listenerOptions[type] = options; }
  setAttribute(name, value) { this[name] = value; }
  replaceChildren(...children) { this.innerHTML = ""; this.children = children; }
  appendChild(child) { this.children.push(child); }
  querySelector() { return this.button ||= new Element(); }
  querySelectorAll() { return this.buttons || []; }
  showModal() { this.open = true; }
  close() { this.open = false; if (this.listeners.close) this.listeners.close(); }
}

const orderDataWindow = { innerWidth: 800, innerHeight: 600 };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "order-data.js"), "utf8"),
  { window: orderDataWindow, document: { createElement: () => new Element() } });

async function setup({ userRole = "comprador", token = "token", error = "", releaseError = "", oldApi = false, orders: suppliedOrders,
  departments = [{ id: "d1", name: "Saúde" }, { id: "d2", name: "Educação" }], departmentError = "" } = {}) {
  const elements = new Map();
  const events = {};
  const calls = [];
  const item = { tenderItemId: "i1", catalogItemId: "c1", lot: 1, number: 2, descricao: "Papel",
    fullDescription: "Papel <completo>", unidade: "UN", quantidade: 2, valor_unitario: 5 };
  const base = { status: "pendente", tenderId: "t1", departmentId: "d1", departmentName: "Saúde",
    fornecedor: "Fornecedor A", codigo_fornecedor: "a".repeat(16), desdobros: [123], tipo_documento: "AF", AF: "",
    data_entrega: "2099-01-01", versao: 1, itens: [item] };
  let orders = suppliedOrders || [
    { ...base, id: "PED-000001" },
    { ...base, id: "PED-000002", departmentId: "d2", departmentName: "Educação",
      itens: [{ ...item, quantidade: 3, valor_unitario: 7 }], desdobros: [456, 789] },
    { ...base, id: "PED-000003", itens: [{ ...item, quantidade: 4 }] },
    { ...base, id: "PED-000004", fornecedor: "Fornecedor B", codigo_fornecedor: "b".repeat(16), itens: [{ ...item, quantidade: 6 }] },
    { ...base, id: "PED-000005", status: "em aberto", data_entrega: "2000-01-01", itens: [{ ...item, quantidade: 8 }], AF: "55" },
    { ...base, id: "PED-000006", status: "concluido", itens: [{ ...item, quantidade: 100 }] },
    { ...base, id: "PED-000007", status: "indeferido", itens: [{ ...item, quantidade: 100 }] },
    { ...base, id: "PED-000008", pedidoPai: true, itens: [{ ...item, quantidade: 100 }] },
    { ...base, id: "PED-000009", tenderId: "t2", tenderName: "Outro", itens: [{ ...item, quantidade: 11 }] }
  ];
  const get = (id) => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  get("statusFilters").buttons = ["", "pendente", "em aberto", "atrasado"].map((status) => {
    const button = new Element();
    button.dataset.status = status;
    return button;
  });
  get("tableModes").buttons = ["editable", "condensed"].map((mode) => {
    const button = new Element();
    button.dataset.mode = mode;
    return button;
  });
  const state = { token };
  const window = {
    addEventListener(name, callback) { events[name] = callback; },
    DepartmentData: { load: async () => { if (departmentError) throw new Error(departmentError); return departments; } },
    OrderData: {
      bindDescriptionTooltip: orderDataWindow.OrderData.bindDescriptionTooltip,
      bindSynchronizedScroll: orderDataWindow.OrderData.bindSynchronizedScroll,
      money: (value) => `R$ ${value.toFixed(2)}`,
      formatDate: orderDataWindow.OrderData.formatDate,
      orderIdentifier: (order) => order.identificado && order.tipo_documento && order.AF && order.codigo_documento
        ? `${order.data.slice(0, 4)}-${order.tipo_documento}-${order.AF.replace(/^0+(?=\d)/, "")}` : order.id,
      loadOrders: async () => { if (error) throw new Error(error); return orders; },
      estimateDeadline: () => "2026-12-15",
      request: async (url) => {
        if (url === "/api/me") return { role: userRole };
        if (url === "/api/tenders") return [{ id: "t1", number: "01/2026", name: "Materiais" }, { id: "t2", name: "Outro" }];
        throw new Error(`Rota inesperada: ${url}`);
      },
      setStatus: async (order, status, document) => {
        calls.push({ id: order.id, status, versao: order.versao, ...document });
        if (releaseError) throw new Error(releaseError);
        const fields = { ...document };
        if (oldApi) delete fields.data_entrega;
        let updated;
        orders = orders.map((entry) => entry.id === order.id ? (updated = { ...entry, status, ...fields }) : entry);
        return updated;
      }
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "tabela.js"), "utf8"), {
    window, document: { getElementById: get }, sessionStorage: { getItem: () => state.token },
    Intl, Date
  });
  await new Promise((resolve) => setImmediate(resolve));
  const click = (id, dataset) => get(id).listeners.click({ target: { closest: () => ({ dataset }) } });
  const submit = async (id, number = "99", type) => {
    const form = new Element();
    form.dataset.id = id;
    form.elements = { number: { value: number }, ...(type === undefined ? {} : { type: { value: type } }) };
    const button = new Element();
    const error = new Element();
    form.closest = () => form;
    form.querySelector = (selector) => selector === ".table-release-error" ? error : button;
    await get("tableResults").listeners.submit({ target: form, preventDefault() {} });
    return error.textContent;
  };
  return { get, click, submit, calls, state, events };
}

test("página e navegação disponibilizam a tabela aos perfis autorizados", () => {
  const page = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "tabela.html"), "utf8");
  for (const id of ["tableStatus", "tableContent", "tenderFilters", "statusFilters", "tableModes", "tableTenderTitle", "tableResults",
    "tableDescription"]) {
    assert.ok(page.includes(`id="${id}"`), id);
  }
  assert.match(page, /src="\.\.\/\.\.\/js\/tabela\.js"/);
  assert.match(page, /data-mode="editable"[^>]*><span aria-hidden="true">✏️<\/span> Editável<\/button>/);
  assert.match(page, /data-mode="condensed"[^>]*><span aria-hidden="true">📋<\/span> Condensado<\/button>/);
  for (const [file, link] of [
    ["index.html", "pages/pedidos/tabela.html"],
    ["pages/adm/cadastros.html", "../pedidos/tabela.html"],
    ["pages/pedidos/criar.html", "tabela.html"],
    ["pages/pedidos/pedido.html", "tabela.html"],
    ["pages/pedidos/pedidos.html", "tabela.html"]
  ]) {
    const html = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    assert.ok(html.includes(`href="${link}">Tabela</a>`), file);
  }
  const orders = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedidos.html"), "utf8");
  assert.match(orders, /class="btn btn-success create-link hidden" href="tabela.html"><span aria-hidden="true">📊<\/span> Tabela/);
});

test("modo condensado reúne fornecedores, respeita filtros e retorna ao modo editável", async () => {
  const { get, click, submit, calls } = await setup();
  click("tableModes", { mode: "condensed" });
  let html = get("tableResults").innerHTML;
  assert.equal(get("tableModes").buttons[0]["aria-pressed"], "false");
  assert.equal(get("tableModes").buttons[1]["aria-pressed"], "true");
  assert.equal((html.match(/<table /g) || []).length, 1);
  assert.doesNotMatch(html, /Fornecedor A|Fornecedor B|<form|<a\b|AF\/OS|deadline-pill|table-department-overdue/);
  assert.match(html, />23<\/span>/);
  assert.match(html, /Total por departamento<\/th><td><div class="table-department-total">R\$ 21\.00\s*<\/div><\/td><td><div class="table-department-total">R\$ 100\.00/);
  await submit("PED-000001");
  assert.equal(calls.length, 0);
  click("statusFilters", { status: "atrasado" });
  html = get("tableResults").innerHTML;
  assert.match(html, /R\$ 40\.00/);
  assert.doesNotMatch(html, /R\$ 100\.00|<form|<a\b|table-department-overdue|deadline-pill/);
  click("statusFilters", { status: "" });
  click("tenderFilters", { tender: "t2" });
  assert.match(get("tableResults").innerHTML, /R\$ 55\.00/);
  assert.doesNotMatch(get("tableResults").innerHTML, /R\$ 100\.00/);
  click("tenderFilters", { tender: "t1" });
  click("tableModes", { mode: "editable" });
  assert.equal(get("tableModes").buttons[0]["aria-pressed"], "true");
  assert.match(get("tableResults").innerHTML, /Fornecedor A/);
  assert.match(get("tableResults").innerHTML, /class="table-release"/);
  assert.match(get("tableResults").innerHTML, /href="pedido\.html\?id=/);
});

test("descrição resumida usa campo contornado nos dois modos sem alterar a dica completa", async () => {
  const { get, click } = await setup();
  for (const mode of ["editable", "condensed"]) {
    click("tableModes", { mode });
    const html = get("tableResults").innerHTML;
    assert.match(html, /class="requested-item-summary"><span class="tender-item-value table-item-description"><span>Papel<\/span><\/span><button/);
    assert.match(html, /data-description="Papel &lt;completo&gt;" data-unit="UN"/);
    assert.doesNotMatch(html, /class="requested-item-unit"/);
  }
});

test("modo condensado ordena alfabeticamente lote e item, incluindo identificadores numéricos", async () => {
  const base = { status: "pendente", tenderId: "t1", departmentId: "d1", departmentName: "Saúde",
    fornecedor: "Fornecedor", codigo_fornecedor: "a".repeat(16) };
  const { get, click } = await setup({ orders: [
    { ...base, id: "PED-000001", itens: [
      { tenderItemId: "i1", lot: "B", number: "1", descricao: "Lote B", quantidade: 1, valor_unitario: 1 },
      { tenderItemId: "i2", lot: "A", number: "2", descricao: "Item 2", quantidade: 1, valor_unitario: 2 },
      { tenderItemId: "i3", lot: "A", number: "10", descricao: "Item 10", quantidade: 1, valor_unitario: 3 },
      { tenderItemId: "i4", lot: "A", number: "1", descricao: "Item 1", quantidade: 1, valor_unitario: 4 },
      { tenderItemId: "i5", lot: "2", number: "1", descricao: "Lote 2", quantidade: 1, valor_unitario: 5 },
      { tenderItemId: "i6", lot: "10", number: "1", descricao: "Lote 10", quantidade: 1, valor_unitario: 6 }
    ] }
  ] });
  click("tableModes", { mode: "condensed" });
  const html = get("tableResults").innerHTML;
  const positions = ["Lote 10</span>", "Lote 2</span>", "Item 1</span>", "Item 10</span>", "Item 2</span>", "Lote B</span>"].map((label) => html.indexOf(label));
  assert.ok(positions.every((position) => position >= 0));
  assert.deepEqual(positions, [...positions].sort((a, b) => a - b));
  assert.match(html, /table-department-total">R\$ 21\.00/);
});

test("rolagem horizontal sincroniza fornecedores sem ciclos e respeita os limites", async () => {
  const { get, click } = await setup();
  const results = get("tableResults");
  assert.equal(results.listenerOptions.scroll, true);
  const scroller = (limit) => {
    let position = 0;
    return {
      matches: (selector) => selector === ".table-supplier > .table-scroll",
      get scrollLeft() { return position; },
      set scrollLeft(value) { position = Math.max(0, Math.min(limit, value)); }
    };
  };
  const [first, second, third] = [scroller(300), scroller(100), scroller(300)];
  results.buttons = [first, second, third];
  const scroll = (element, position) => {
    if (position !== undefined) element.scrollLeft = position;
    results.listeners.scroll({ target: element });
  };
  scroll(first, 200);
  assert.deepEqual([first.scrollLeft, second.scrollLeft, third.scrollLeft], [200, 100, 200]);
  scroll(second);
  scroll(third);
  assert.deepEqual([first.scrollLeft, second.scrollLeft, third.scrollLeft], [200, 100, 200]);
  scroll(second, 50);
  assert.deepEqual([first.scrollLeft, second.scrollLeft, third.scrollLeft], [50, 50, 50]);
  scroll(first);
  scroll(third);
  scroll(second, 100);
  assert.deepEqual([first.scrollLeft, second.scrollLeft, third.scrollLeft], [100, 100, 100]);
  scroll(first);
  scroll(third);
  scroll(first, 0);
  assert.deepEqual([first.scrollLeft, second.scrollLeft, third.scrollLeft], [0, 0, 0]);
  click("tableModes", { mode: "condensed" });
  scroll(first, 75);
  assert.deepEqual([first.scrollLeft, second.scrollLeft, third.scrollLeft], [75, 0, 0]);
});

test("agrupa itens por fornecedor e soma departamentos apenas de pedidos ativos", async () => {
  const { get } = await setup();
  const html = get("tableResults").innerHTML;
  assert.match(get("tenderFilters").innerHTML, /01\/2026 - Materiais/);
  assert.equal(get("tableTenderTitle").textContent, "01/2026 - Materiais");
  assert.match(html, /Fornecedor A/);
  assert.match(html, /Fornecedor B/);
  assert.match(html, /<th>Educação<\/th><th class="table-department-overdue">Saúde<\/th>/);
  assert.match(html, /Qtd\. pedido/);
  assert.match(html, />17<\/span>/);
  assert.match(html, />3 <span class="table-desdobro">\(456, 789\)/);
  assert.match(html, />2 <span class="table-desdobro">\(123\)/);
  assert.match(html, /PED-000001: R\$ 5\.00/);
  assert.match(html, /PED-000002: R\$ 7\.00/);
  assert.doesNotMatch(html, /<th>Desdobro<\/th>|PED-000002: 456/);
  assert.match(html, /data-description="Papel &lt;completo&gt;"/);
  assert.match(html, /data-unit="UN"/);
  assert.match(html, /Total por departamento<\/th><td><div class="table-department-total">R\$ 21\.00[\s\S]*?PED-000002[\s\S]*?<\/td><td class="table-department-overdue"><div class="table-department-total">R\$ 70\.00[\s\S]*?PED-000001/);
  assert.doesNotMatch(html, /<th>AF\/OS por pedido<\/th>/);
  assert.doesNotMatch(html, /PED-00000[6789]/);
});

test("item agrupado aproveita descrição completa e unidade de outro pedido", async () => {
  const base = { status: "pendente", tenderId: "t1", departmentId: "d1", fornecedor: "Fornecedor",
    codigo_fornecedor: "a".repeat(16) };
  const item = { tenderItemId: "i1", descricao: "Papel", quantidade: 1, valor_unitario: 5 };
  const { get } = await setup({ orders: [
    { ...base, id: "PED-000001", itens: [item] },
    { ...base, id: "PED-000002", itens: [{ ...item, fullDescription: "Papel completo", unidade: "Pacote" }] }
  ] });
  assert.match(get("tableResults").innerHTML, /data-description="Papel completo" data-unit="Pacote"/);
});

test("usa nome atual do departamento em ambos os modos e após atualização", async () => {
  const departments = [{ id: "d1", name: "Assistência" }, { id: "d2", name: "Zeladoria" }];
  const { get, click, events } = await setup({ departments });
  let html = get("tableResults").innerHTML;
  assert.match(html, /<th class="table-department-overdue">Assistência<\/th><th>Zeladoria<\/th>/);
  assert.doesNotMatch(html, /Saúde|Educação/);
  click("tableModes", { mode: "condensed" });
  assert.match(get("tableResults").innerHTML, /<th>Assistência<\/th><th>Zeladoria<\/th>/);
  departments[0].name = "Novo nome";
  events.focus();
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(get("tableResults").innerHTML, /<th>Novo nome<\/th>/);
});

test("preserva nome histórico quando o departamento não existe e informa falhas de carregamento", async () => {
  const { get } = await setup({ departments: [] });
  assert.match(get("tableResults").innerHTML, /Saúde/);
  const failed = await setup({ departmentError: "Falha ao consultar departamentos." });
  assert.match(failed.get("tableStatus").textContent, /Falha ao consultar departamentos/);
  assert.equal(failed.get("tableContent").hidden, true);
});

test("filtros selecionam pregão e status sem somar pedidos de outros filtros", async () => {
  const { get, click } = await setup();
  click("statusFilters", { status: "atrasado" });
  assert.match(get("tableResults").innerHTML, /PED-000005/);
  assert.doesNotMatch(get("tableResults").innerHTML, /PED-000001/);
  click("statusFilters", { status: "" });
  click("tenderFilters", { tender: "t2" });
  assert.equal(get("tableTenderTitle").textContent, "Outro");
  assert.match(get("tableResults").innerHTML, /PED-000009/);
  assert.doesNotMatch(get("tableResults").innerHTML, /PED-000001/);
});

test("descrição completa aparece ao passar o mouse ou focar o ícone", async () => {
  const { get } = await setup();
  const button = {
    dataset: { description: "Descrição completa", unit: "Pacote" },
    getBoundingClientRect: () => ({ left: 20, bottom: 40 }),
    closest: () => button
  };
  get("tableResults").listeners.pointerover({ target: button });
  assert.equal(get("tableDescription").hidden, false);
  assert.equal(get("tableDescription").children[0].textContent, "Descrição completa");
  assert.equal(get("tableDescription").children[1].textContent, "Pacote");
  get("tableResults").listeners.pointerout({ target: button });
  assert.equal(get("tableDescription").hidden, true);
  get("tableResults").listeners.focusin({ target: button });
  assert.equal(get("tableDescription").hidden, false);
  get("tableResults").listeners.focusout({ target: button });
  assert.equal(get("tableDescription").hidden, true);
});

test("comprador libera somente o pedido selecionado e mantém os demais", async () => {
  const { get, submit, calls } = await setup();
  assert.match(get("tableResults").innerHTML, /<input name="number"[^>]*required/);
  const form = get("tableResults").innerHTML.match(/<form class="table-release" data-id="PED-000001">[\s\S]*?<\/form>/)?.[0];
  assert.ok(form);
  assert.doesNotMatch(form, /<a\b/);
  assert.match(form, /<input name="number"[^>]*>\s*<button type="submit"[^>]*>✅<\/button><\/div>/);
  await submit("PED-000001");
  assert.deepEqual(calls, [
    { id: "PED-000001", status: "em aberto", versao: 1, tipo_documento: "AF", AF: "99", data_entrega: "2026-12-15" }
  ]);
  assert.match(get("tableResults").innerHTML, /PED-000001<\/a>: AF 99/);
  assert.match(get("tableResults").innerHTML, /data-id="PED-000003"/);
});

test("erro ao liberar preserva o formulário para nova tentativa", async () => {
  const { submit, calls } = await setup({ releaseError: "Pedido alterado." });
  assert.match(await submit("PED-000001"), /Pedido alterado/);
  await submit("PED-000001");
  assert.equal(calls[1].versao, 1);
});

test("número inválido não faz alterações e API antiga informa prazo não atualizado", async () => {
  const { submit, calls, get } = await setup({ oldApi: true });
  assert.match(await submit("PED-000001", "abc"), /número de AF\/OS válido/);
  assert.equal(calls.length, 0);
  await submit("PED-000001");
  assert.equal(calls.length, 1);
  assert.match(get("tableStatus").textContent, /prazo não foi atualizado/);
});

test("pedido antigo sem tipo exige seleção de AF ou OS", async () => {
  const order = { id: "PED-000001", status: "pendente", tenderId: "t1", departmentId: "d1",
    fornecedor: "Fornecedor", codigo_fornecedor: "a".repeat(16), versao: 1,
    itens: [{ descricao: "Produto", quantidade: 1, valor_unitario: 5 }] };
  const { get, submit, calls } = await setup({ orders: [order] });
  assert.match(get("tableResults").innerHTML, /<select name="type"/);
  assert.match(await submit(order.id, "99", ""), /tipo e um número/);
  assert.equal(calls.length, 0);
  await submit(order.id, "99", "OS");
  assert.equal(calls[0].tipo_documento, "OS");
});

test("rodapé mostra um campo por pedido e soma todos os itens do departamento", async () => {
  const order = { id: "PED-000001", status: "pendente", tenderId: "t1", departmentId: "d1",
    fornecedor: "Fornecedor", codigo_fornecedor: "a".repeat(16), versao: 1, tipo_documento: "AF", desdobros: [5948],
    itens: [
      { tenderItemId: "i1", descricao: "Produto", quantidade: 2, valor_unitario: 5 },
      { tenderItemId: "i2", descricao: "Produto 2", quantidade: 3, valor_unitario: 7 }
    ] };
  const { get } = await setup({ orders: [order] });
  const html = get("tableResults").innerHTML;
  assert.equal((html.match(/data-id="PED-000001"/g) || []).length, 1);
  assert.match(html, /table-department-total">R\$ 31\.00/);
  assert.equal((html.match(/table-desdobro">\(5948\)/g) || []).length, 2);
});

test("rodapé mostra AF ou OS identificada uma única vez com o link completo", async () => {
  const base = { status: "em aberto", tenderId: "t1", departmentId: "d1", data: "2026-03-01",
    fornecedor: "Fornecedor", codigo_fornecedor: "a".repeat(16), identificado: true,
    itens: [{ descricao: "Produto", quantidade: 1, valor_unitario: 5 }] };
  const { get } = await setup({ orders: [
    { ...base, id: "PED-000001", tipo_documento: "AF", AF: "003164", codigo_documento: "AF3164.2026" },
    { ...base, id: "PED-000002", tipo_documento: "OS", AF: "42", codigo_documento: "OS42.2026" },
    { ...base, id: "PED-000003", identificado: false, tipo_documento: "AF", AF: "99" }
  ] });
  const html = get("tableResults").innerHTML;
  assert.match(html, /<a class="table-document-link" href="pedido\.html\?id=2026-AF-3164" aria-label="Abrir AF 3164 de 2026"><span aria-hidden="true">🔗<\/span> AF 3164<\/a>\s*<span class="deadline-pill" aria-label="Prazo de entrega: Não informado">Não informado<\/span><\/div>/);
  assert.match(html, /<a class="table-document-link" href="pedido\.html\?id=2026-OS-42" aria-label="Abrir OS 42 de 2026"><span aria-hidden="true">🔗<\/span> OS 42<\/a>/);
  assert.match(html, /href="pedido\.html\?id=PED-000003">PED-000003<\/a>: AF 99/);
});

test("prazo destaca somente a coluna do fornecedor e departamento com pedido atrasado", async () => {
  const date = new Date();
  const today = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const base = { status: "em aberto", tenderId: "t1", departmentId: "d1", departmentName: "Saúde",
    data: "2026-03-01", fornecedor: "Fornecedor A", codigo_fornecedor: "a".repeat(16), identificado: true,
    tipo_documento: "AF", AF: "1", codigo_documento: "AF1.2026",
    itens: [{ tenderItemId: "i1", descricao: "Produto", quantidade: 1, valor_unitario: 5 }] };
  const { get, click } = await setup({ orders: [
    { ...base, id: "PED-000001", data_entrega: "2000-01-01" },
    { ...base, id: "PED-000002", AF: "2", codigo_documento: "AF2.2026", data_entrega: today,
      itens: [{ tenderItemId: "i2", descricao: "Outro", quantidade: 1, valor_unitario: 5 }] },
    { ...base, id: "PED-000003", departmentId: "d2", departmentName: "Educação", AF: "3", codigo_documento: "AF3.2026", data_entrega: "2099-01-01" },
    { ...base, id: "PED-000004", fornecedor: "Fornecedor B", codigo_fornecedor: "b".repeat(16), AF: "4", codigo_documento: "AF4.2026", data_entrega: "2099-01-01" },
    { ...base, id: "PED-000005", status: "pendente", AF: "", data_entrega: "2000-01-01" }
  ] });
  const html = get("tableResults").innerHTML;
  const [supplierA, supplierB] = html.split('<section class="table-supplier">').slice(1);
  assert.match(supplierA, /deadline-pill overdue" aria-label="Prazo de entrega: 01 de janeiro de 2000 · Atrasado">01 de janeiro de 2000<\/span>/);
  assert.match(supplierA, new RegExp(`deadline-pill on-time" aria-label="Prazo de entrega: ${orderDataWindow.OrderData.formatDate(today)}">${orderDataWindow.OrderData.formatDate(today)}</span>`));
  assert.match(supplierA, /<th>Educação<\/th><th class="table-department-overdue">Saúde<\/th>/);
  assert.equal((supplierA.match(/<td class="table-department-overdue">/g) || []).length, 3);
  assert.doesNotMatch(supplierB, /table-department-overdue/);
  click("statusFilters", { status: "pendente" });
  assert.doesNotMatch(get("tableResults").innerHTML, /table-department-overdue|deadline-pill/);
});

test("prazo inválido não é apresentado como em dia nem como atrasado", async () => {
  const { get } = await setup({ orders: [{
    id: "PED-000001", status: "em aberto", tenderId: "t1", departmentId: "d1",
    data: "2026-03-01", data_entrega: "2000-02-30", fornecedor: "Fornecedor", codigo_fornecedor: "a".repeat(16),
    identificado: true, tipo_documento: "AF", AF: "1", codigo_documento: "AF1.2026",
    itens: [{ descricao: "Produto", quantidade: 1, valor_unitario: 5 }]
  }] });
  const html = get("tableResults").innerHTML;
  assert.match(html, /class="deadline-pill" aria-label="Prazo de entrega: Data inválida">Data inválida/);
  assert.doesNotMatch(html, /table-department-overdue|deadline-pill (?:overdue|on-time)/);
});

test("prazo compartilhado considera finais de semana, feriados e virada de ano", () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "order-data.js"), "utf8"), { window });
  assert.equal(window.OrderData.estimateDeadline("2026-12-04"), "2026-12-15");
  assert.equal(window.OrderData.estimateDeadline("2026-12-23"), "2027-01-05");
  assert.equal(window.OrderData.estimateDeadline("2026-04-02"), "2026-04-14");
});

test("itens antigos sem identificação não são agrupados incorretamente", async () => {
  const item = { descricao: "Produto", quantidade: 2, valor_unitario: 5 };
  const base = { status: "pendente", tenderId: "t1", departmentId: "d1", departmentName: "Saúde",
    fornecedor: "Fornecedor A", codigo_fornecedor: "a".repeat(16), itens: [item] };
  const { get } = await setup({ orders: [{ ...base, id: "PED-000001" }, { ...base, id: "PED-000002" }] });
  const html = get("tableResults").innerHTML;
  assert.equal((html.match(/<tr>/g) || []).length, 4);
});

test("itens diferentes do pregão não se misturam mesmo quando usam o mesmo produto", async () => {
  const base = { status: "pendente", tenderId: "t1", departmentId: "d1", departmentName: "Saúde",
    fornecedor: "Fornecedor A", codigo_fornecedor: "a".repeat(16) };
  const { get } = await setup({ orders: [
    { ...base, id: "PED-000001", itens: [{ tenderItemId: "i1", catalogItemId: "c1", lot: 1, number: 1, descricao: "Produto", quantidade: 2, valor_unitario: 5 }] },
    { ...base, id: "PED-000002", itens: [{ tenderItemId: "i2", catalogItemId: "c1", lot: 1, number: 2, descricao: "Produto", quantidade: 3, valor_unitario: 5 }] }
  ] });
  assert.equal((get("tableResults").innerHTML.match(/<tr>/g) || []).length, 4);
});

test("solicitador não recebe ações de liberação e encerramento de sessão limpa a tabela", async () => {
  const { get, submit, state, events, calls } = await setup({ userRole: "solicitador" });
  assert.doesNotMatch(get("tableResults").innerHTML, /class="table-release"/);
  await submit("PED-000001");
  assert.equal(calls.length, 0);
  state.token = "";
  await events.authchange();
  assert.equal(get("tableContent").hidden, true);
  assert.equal(get("tableResults").innerHTML, "");
  assert.match(get("tableStatus").textContent, /Entre com uma conta/);
});

test("falhas de carregamento são informadas e nenhum dado antigo é exibido", async () => {
  const { get } = await setup({ error: "API indisponível" });
  assert.equal(get("tableContent").hidden, true);
  assert.match(get("tableStatus").textContent, /API indisponível/);
});

test("fornecedor não acessa a tabela de pedidos", async () => {
  const { get } = await setup({ userRole: "fornecedor" });
  assert.equal(get("tableContent").hidden, true);
  assert.match(get("tableStatus").textContent, /Somente solicitadores e compradores/);
});
