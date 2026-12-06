"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

class Element {
  constructor() {
    this.listeners = {};
    this.dataset = {};
    this.value = "";
    this.innerHTML = "";
    this.textContent = "";
    this.hidden = false;
    this.open = false;
    this.classList = { toggle() {} };
  }
  addEventListener(type, handler) { this.listeners[type] = handler; }
  setAttribute(name, value) { this[name] = value; }
  replaceChildren() { this.innerHTML = ""; }
  querySelector() { return this.button ||= new Element(); }
  querySelectorAll() { return this.buttons || []; }
  showModal() { this.open = true; }
  close() { this.open = false; if (this.listeners.close) this.listeners.close(); }
}

async function setup({ userRole = "comprador", token = "token", error = "", releaseError = "", orders: suppliedOrders } = {}) {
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
  const state = { token };
  const window = {
    addEventListener(name, callback) { events[name] = callback; },
    OrderData: {
      money: (value) => `R$ ${value.toFixed(2)}`,
      orderIdentifier: (order) => order.id,
      loadOrders: async () => { if (error) throw new Error(error); return orders; },
      request: async (url) => {
        if (url === "/api/me") return { role: userRole };
        if (url === "/api/tenders") return [{ id: "t1", number: "01/2026", name: "Materiais" }, { id: "t2", name: "Outro" }];
        throw new Error(`Rota inesperada: ${url}`);
      },
      setStatus: async (order, status, document) => {
        calls.push({ id: order.id, status, ...document });
        if (releaseError) throw new Error(releaseError);
        orders = orders.map((entry) => entry.id === order.id ? { ...entry, status, ...document } : entry);
      }
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "tabela.js"), "utf8"), {
    window, document: { getElementById: get }, sessionStorage: { getItem: () => state.token },
    Intl, Date
  });
  await new Promise((resolve) => setImmediate(resolve));
  const click = (id, dataset) => get(id).listeners.click({ target: { closest: () => ({ dataset }) } });
  return { get, click, calls, state, events };
}

test("página e navegação disponibilizam a tabela aos perfis autorizados", () => {
  const page = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "tabela.html"), "utf8");
  for (const id of ["tableStatus", "tableContent", "tenderFilters", "statusFilters", "tableTenderTitle", "tableResults",
    "tableDescriptionDialog", "tableDescriptionText", "closeTableDescription", "tableStatusDialog", "tableStatusForm",
    "tableStatusType", "tableStatusNumber", "tableStatusError", "closeTableStatus"]) {
    assert.ok(page.includes(`id="${id}"`), id);
  }
  assert.match(page, /src="\.\.\/\.\.\/js\/tabela\.js"/);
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
  assert.match(orders, /class="btn btn-success create-link hidden" href="tabela.html">Tabela/);
});

test("agrupa itens por fornecedor e soma departamentos apenas de pedidos ativos", async () => {
  const { get } = await setup();
  const html = get("tableResults").innerHTML;
  assert.match(get("tenderFilters").innerHTML, /01\/2026 - Materiais/);
  assert.equal(get("tableTenderTitle").textContent, "01/2026 - Materiais");
  assert.match(html, /Fornecedor A/);
  assert.match(html, /Fornecedor B/);
  assert.match(html, /<th>Educação<\/th><th>Saúde<\/th>/);
  assert.match(html, /Qtd\. pedido/);
  assert.match(html, />17<\/span>/);
  assert.match(html, />3<\/span>/);
  assert.match(html, />14<\/span>/);
  assert.match(html, /PED-000001: R\$ 5\.00/);
  assert.match(html, /PED-000002: R\$ 7\.00/);
  assert.match(html, /PED-000002: 456, 789/);
  assert.match(html, /data-description="Papel &lt;completo&gt;"/);
  assert.doesNotMatch(html, /PED-00000[6789]/);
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

test("comprador libera somente o pedido selecionado e mantém os demais", async () => {
  const { get, click, calls } = await setup();
  click("tableResults", { action: "release", id: "PED-000001" });
  assert.equal(get("tableStatusDialog").open, true);
  assert.equal(get("tableStatusType").value, "AF");
  get("tableStatusNumber").value = "99";
  await get("tableStatusForm").listeners.submit({ preventDefault() {}, currentTarget: get("tableStatusForm") });
  assert.deepEqual(calls, [{ id: "PED-000001", status: "em aberto", tipo_documento: "AF", AF: "99" }]);
  assert.equal(get("tableStatusDialog").open, false);
  assert.match(get("tableResults").innerHTML, /PED-000001<\/a>: AF 99/);
  assert.match(get("tableResults").innerHTML, /data-id="PED-000003"/);
});

test("erro ao liberar preserva o formulário para nova tentativa", async () => {
  const { get, click } = await setup({ releaseError: "Pedido alterado." });
  click("tableResults", { action: "release", id: "PED-000001" });
  get("tableStatusNumber").value = "99";
  await get("tableStatusForm").listeners.submit({ preventDefault() {}, currentTarget: get("tableStatusForm") });
  assert.equal(get("tableStatusDialog").open, true);
  assert.equal(get("tableStatusNumber").value, "99");
  assert.equal(get("tableStatusError").textContent, "Pedido alterado.");
  assert.match(get("tableResults").innerHTML, /data-id="PED-000001"/);
});

test("itens antigos sem identificação não são agrupados incorretamente", async () => {
  const item = { descricao: "Produto", quantidade: 2, valor_unitario: 5 };
  const base = { status: "pendente", tenderId: "t1", departmentId: "d1", departmentName: "Saúde",
    fornecedor: "Fornecedor A", codigo_fornecedor: "a".repeat(16), itens: [item] };
  const { get } = await setup({ orders: [{ ...base, id: "PED-000001" }, { ...base, id: "PED-000002" }] });
  const html = get("tableResults").innerHTML;
  assert.equal((html.match(/<tr>/g) || []).length, 3);
  assert.equal((html.match(/>2<\/span>/g) || []).length, 4);
});

test("itens diferentes do pregão não se misturam mesmo quando usam o mesmo produto", async () => {
  const base = { status: "pendente", tenderId: "t1", departmentId: "d1", departmentName: "Saúde",
    fornecedor: "Fornecedor A", codigo_fornecedor: "a".repeat(16) };
  const { get } = await setup({ orders: [
    { ...base, id: "PED-000001", itens: [{ tenderItemId: "i1", catalogItemId: "c1", lot: 1, number: 1, descricao: "Produto", quantidade: 2, valor_unitario: 5 }] },
    { ...base, id: "PED-000002", itens: [{ tenderItemId: "i2", catalogItemId: "c1", lot: 1, number: 2, descricao: "Produto", quantidade: 3, valor_unitario: 5 }] }
  ] });
  assert.equal((get("tableResults").innerHTML.match(/<tr>/g) || []).length, 3);
});

test("solicitador não recebe ações de liberação e encerramento de sessão limpa a tabela", async () => {
  const { get, click, state, events, calls } = await setup({ userRole: "solicitador" });
  assert.doesNotMatch(get("tableResults").innerHTML, /data-action="release"/);
  click("tableResults", { action: "release", id: "PED-000001" });
  assert.equal(get("tableStatusDialog").open, false);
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
