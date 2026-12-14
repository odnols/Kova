"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

async function setup(summaryError = "") {
  const elements = new Map();
  class Element {
    constructor(tag = "div") { this.tag = tag; this.children = []; this.dataset = {}; this.hidden = false; this.textContent = ""; this.value = ""; this.listeners = {}; this.style = {}; this.offsetWidth = 200; this.offsetHeight = 100; this.classList = { toggle() {} }; }
    append(...children) { children.forEach((child) => this.appendChild(child)); }
    appendChild(child) { child.parentElement = this; this.children.push(child); }
    replaceChildren(...children) { this.children = []; this.append(...children); }
    get offsetTop() {
      return this.parentElement ? Math.floor(this.parentElement.children.indexOf(this) / (this.parentElement.columns || 4)) * 200 : 0;
    }
    addEventListener(type, callback, options) { this.listeners[type] = callback; this.listenerOptions ||= {}; this.listenerOptions[type] = options; }
    matches(selector) { return selector === ".tender-items-group > .table-scroll" && this.className === "table-scroll"; }
    querySelectorAll(selector) {
      return selector === ".tender-items-group > .table-scroll"
        ? this.children.map((group) => group.children[1]).filter((child) => child?.matches(selector)) : [];
    }
    setAttribute(name, value) { this[name] = value; }
    showModal() { this.open = true; }
    close() { this.open = false; this.listeners.close?.(); }
  }
  const document = {
    getElementById(id) { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); },
    createElement(tag) { return new Element(tag); }
  };
  const values = { kova_token: "token", kova_role: "solicitador" };
  const events = {};
  const data = {
    summaryError,
    tenders: [
      { id: "a", name: "Próximo", number: "12/2026", expiresOn: "2026-12-05", canCreateOrders: true },
      { id: "b", name: "Futuro", expiresOn: "2027-02-04" },
      { id: "c", name: "Vence hoje", expiresOn: "2026-12-04", canCreateOrders: true },
      { id: "d", name: "Antigo" },
      { id: "e", name: "Prazo longo", expiresOn: "2027-04-04" },
      { id: "f", name: "Um mês", expiresOn: "2027-01-04" },
      { id: "g", name: "Três meses", expiresOn: "2027-03-04" },
      { id: "h", name: "Fracassado", expiresOn: "2026-12-03", fracassado: true }
    ],
    items: [
      { description: "Papel", fullDescription: "Papel sulfite branco A4", unit: "UN", lot: 1, number: 2, total: 2.5, supplierId: "s1", supplierName: "Loja", price: 4 },
      { description: "Caneta", unit: "UN", lot: 1, number: 3, total: 3, supplierId: "", price: null }
    ]
  };
  const toastMessages = [];
  const orderDataWindow = { innerWidth: 800, innerHeight: 600 };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "order-data.js"), "utf8"), { window: orderDataWindow, document });
  const window = {
    addEventListener(type, callback) { events[type] = callback; },
    ResizeObserver: class {
      constructor(callback) { events.resizeObserver = callback; }
      observe() {}
    },
    showSystemToast(message, type) { toastMessages.push([message, type]); },
    OrderData: {
      bindDescriptionTooltip: orderDataWindow.OrderData.bindDescriptionTooltip,
      bindSynchronizedScroll: orderDataWindow.OrderData.bindSynchronizedScroll,
      money: (value) => `R$ ${value.toFixed(2)}`,
      request: async (url) => {
        if (url === "/api/tenders/summary") {
          if (data.summaryError) throw new Error(data.summaryError);
          return { today: "2026-12-04", tenders: data.tenders };
        }
        if (url === "/api/tenders/a/items") {
          if (data.error) throw new Error(data.error);
          return { items: data.items };
        }
        throw new Error(`Rota inesperada: ${url}`);
      }
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "home.js"), "utf8"), {
    document, window, location: { search: "" }, URLSearchParams, sessionStorage: { getItem: (key) => values[key] || null }
  });
  await new Promise((resolve) => setImmediate(resolve));
  return { elements, values, events, data, toastMessages };
}

test("falha ao carregar pregões aparece como aviso temporário fora do painel", async () => {
  const { elements, toastMessages } = await setup("API em inicialização.");
  assert.equal(elements.get("homeTendersStatus").textContent, "");
  assert.deepEqual(toastMessages, [["API em inicialização.", "error"]]);
});

test("início lista pregões, filtra nome e número e restringe o início do pedido", async () => {
  const { elements, values, events } = await setup();
  const list = elements.get("homeTendersList");
  assert.equal(elements.get("homeTenders").hidden, false);
  assert.deepEqual(list.children.slice(0, 2).map((row) => row.children.find((child) => child.textContent.startsWith("Expir")).textContent), [
    "Expirando em 1 dia", "Expirando em 2 meses"
  ]);
  assert.equal(list.children[2].children[1].textContent, "Data de expiração não informada");
  const expirationClass = (name) => list.children.find((row) => row.children[0].textContent === name).children
    .find((child) => child.textContent.startsWith("Expir") || child.textContent.startsWith("Data de expiração")).className;
  assert.equal(expirationClass("Próximo"), "deadline-pill overdue");
  assert.equal(expirationClass("Futuro"), "deadline-pill warning");
  assert.equal(expirationClass("Antigo"), "deadline-pill");
  assert.equal(expirationClass("Prazo longo"), "deadline-pill on-time");
  assert.equal(expirationClass("Um mês"), "deadline-pill warning");
  assert.equal(expirationClass("Três meses"), "deadline-pill warning");
  elements.get("homeTendersClosed").listeners.click();
  assert.equal(expirationClass("Vence hoje"), "deadline-pill expired");
  const failed = list.children.find((row) => row.children[0].textContent === "Fracassado");
  const failedStatus = failed.children.find((child) => String(child.className || "").startsWith("deadline-pill"));
  assert.equal(failedStatus.textContent, "Fracassado");
  assert.equal(failedStatus.className, "deadline-pill expired");
  const expiredActions = list.children.find((row) => row.children[0].textContent === "Vence hoje").children.at(-1);
  assert.ok(!expiredActions.children.some((child) => child.tag === "a"));
  assert.equal(expiredActions.children.at(-1).textContent, "Indisponível para novos pedidos");
  elements.get("homeTendersAll").listeners.click();
  const css = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");
  assert.match(css.match(/\.btn\s*\{([^}]+)\}/)[1], /text-decoration:\s*none/);
  const expiredStyle = css.match(/\.deadline-pill\.expired\s*\{([^}]+)\}/);
  assert.ok(expiredStyle);
  assert.match(expiredStyle[1], /background:\s*#000/);
  assert.match(expiredStyle[1], /color:\s*#fff/);
  assert.match(css, /\[data-theme="dark"\] \.deadline-pill:not\(\.on-time\):not\(\.overdue\):not\(\.warning\):not\(\.expired\)/);
  const actions = list.children[0].children.at(-1);
  assert.equal(actions.children[0].textContent, "📋 Ver itens");
  assert.equal(actions.children[0]["aria-label"], "Ver itens");
  assert.equal(actions.children[1].href, "pages/pedidos/criar.html?tender=a");
  assert.equal(list.children[1].children.at(-1).children[1].tag, "span");
  const search = elements.get("homeTenderSearch");
  search.value = "proximo";
  search.listeners.input();
  assert.equal(list.children.length, 1);
  search.value = "12/2026";
  search.listeners.input();
  assert.equal(list.children[0].children[0].textContent, "Próximo");
  search.value = "inexistente";
  search.listeners.input();
  assert.equal(elements.get("homeTendersStatus").textContent, "Nenhum pregão encontrado.");
  values.kova_role = "fornecedor";
  await events.authchange();
  assert.equal(elements.get("homeTenders").hidden, true);
  assert.equal(list.children.length, 0);
});

test("filtros de pregões combinam status com pesquisa e mantêm fechados separados", async () => {
  const { elements, data, events } = await setup();
  data.tenders.push({ id: "i", name: "Fracassado futuro", number: "30/2026", expiresOn: "2027-01-04", fracassado: true });
  await events.focus();
  const list = elements.get("homeTendersList");
  const names = () => list.children.map((row) => row.children[0].textContent);
  assert.deepEqual(names(), ["Próximo", "Futuro", "Antigo", "Prazo longo", "Um mês", "Três meses"]);
  const soon = elements.get("homeTendersSoon");
  soon.listeners.click();
  assert.deepEqual(names(), ["Próximo", "Futuro", "Um mês", "Três meses"]);
  assert.equal(soon["aria-pressed"], "true");
  assert.equal(elements.get("homeTendersAll")["aria-pressed"], "false");
  const search = elements.get("homeTenderSearch");
  search.value = "12/2026";
  search.listeners.input();
  assert.deepEqual(names(), ["Próximo"]);
  elements.get("homeTendersClosed").listeners.click();
  assert.deepEqual(names(), []);
  assert.equal(elements.get("homeTendersStatus").textContent, "Nenhum pregão encontrado.");
  search.value = "";
  search.listeners.input();
  assert.deepEqual(names(), ["Vence hoje", "Fracassado", "Fracassado futuro"]);
  assert.equal(list.children[2].children.find((child) => child.className === "deadline-pill expired").textContent, "Fracassado");
  assert.ok(!list.children[2].children.at(-1).children.some((child) => child.tag === "a"));
  elements.get("homeTendersAll").listeners.click();
  assert.equal(elements.get("homeTendersAll")["aria-pressed"], "true");
  assert.equal(elements.get("homeTendersClosed")["aria-pressed"], "false");
});

test("início limita resultados a duas linhas e a pesquisa alcança pregões ocultos", async () => {
  const { elements, events, data } = await setup();
  data.tenders = Array.from({ length: 10 }, (_, index) => ({
    id: String(index), name: `Pregão ${index + 1}`, number: `N${index + 1}`, canCreateOrders: true
  }));
  const list = elements.get("homeTendersList");
  list.columns = 3;
  await events.focus();
  const visible = () => list.children.filter((card) => !card.hidden);
  assert.equal(visible().length, 6);
  assert.match(elements.get("homeTendersStatus").textContent, /Exibindo 6 de 10/);
  list.columns = 1;
  events.resize();
  assert.equal(visible().length, 2);
  list.columns = 2;
  events.resizeObserver([{ contentRect: { width: 650 } }]);
  assert.equal(visible().length, 4);
  list.columns = 4;
  events.resize();
  assert.equal(visible().length, 8);
  const search = elements.get("homeTenderSearch");
  search.value = "N10";
  search.listeners.input();
  assert.equal(visible().length, 1);
  assert.equal(visible()[0].children[0].textContent, "Pregão 10");
  assert.equal(elements.get("homeTendersStatus").textContent, "");
  search.value = "pregao";
  search.listeners.input();
  assert.equal(visible().length, 8);
  assert.match(elements.get("homeTendersStatus").textContent, /Pesquise/);
  search.value = "";
  search.listeners.input();
  list.columns = 6;
  events.resize();
  assert.equal(visible().length, 10);
  assert.equal(elements.get("homeTendersStatus").textContent, "");
});

test("detalhes agrupam todos os itens por fornecedor e destacam desertos", async () => {
  const { elements, data } = await setup();
  const button = elements.get("homeTendersList").children[0].children.at(-1).children[0];
  await button.listeners.click();
  assert.equal(elements.get("tenderItemsTitle").textContent, "Itens de Próximo");
  assert.equal(elements.get("tenderItemsNumber").textContent, "Número: 12/2026");
  assert.equal(elements.get("tenderItemsNumber").hidden, false);
  const groups = elements.get("tenderItemsList").children;
  assert.equal(groups[0].children[0].textContent, "Loja");
  const table = groups[0].children[1].children[0];
  const row = table.children[1].children[0];
  assert.deepEqual(table.children[0].children[0].children.map((cell) => cell.textContent),
    ["Lote", "Item", "Descrição", "", "Unidade", "Quantidade licitada", "Valor unitário", "Valor total"]);
  assert.equal(table.children[0].children[0].children[3]["aria-label"], "Descrição completa");
  assert.equal(table.children[0].children[0].children[5].className, "tender-quantity-column");
  assert.deepEqual(row.children.map((cell) => cell.children[0]?.textContent || cell.textContent),
    ["1", "2", "Papel", "", "UN", "2,5", "R$ 4.00", "R$ 10.00"]);
  for (const index of [0, 1, 2, 4, 5, 6, 7]) assert.equal(row.children[index].children[0].className, "tender-item-value");
  assert.equal(row.children[0].className, "tender-numeric-cell");
  assert.equal(row.children[1].className, "tender-numeric-cell");
  assert.equal(row.children[4].className, "tender-unit-cell");
  assert.equal(row.children[6].className, "tender-numeric-cell");
  assert.equal(row.children[7].className, "tender-numeric-cell");
  const info = row.children[3].children[0];
  assert.match(info.innerHTML, /<svg/);
  assert.equal(info.dataset.description, "Papel sulfite branco A4");
  assert.equal(info.dataset.unit, "UN");
  assert.equal(info["aria-label"], "Descrição completa: Papel sulfite branco A4");
  assert.equal(info["aria-describedby"], "tenderItemDescription");
  assert.equal(groups[0].children[2].textContent, "Valor total da ATA: R$ 10.00");
  assert.equal(groups[1].children[0].textContent, "Itens desertos (sem fornecedor)");
  const desert = groups[1].children[1].children[0].children[1].children[0];
  assert.equal(desert.className, "tender-desert");
  assert.equal(desert.children[3].children[0].dataset.description, "Caneta");
  assert.equal(desert.children[6].children[0].textContent, "—");
  elements.get("tenderItemsDialog").close();
  data.error = "Não foi possível consultar.";
  data.tenders[0].number = "";
  await button.listeners.click();
  assert.equal(elements.get("tenderItemsNumber").hidden, true);
  assert.equal(elements.get("tenderItemsNumber").textContent, "");
  assert.equal(elements.get("tenderItemsStatus").textContent, data.error);
});

test("itens desertos aparecem após todos os fornecedores independentemente da ordem original", async () => {
  const { elements, data } = await setup();
  data.items = [
    { description: "Deserto inicial", supplierId: "" },
    { description: "Primeiro fornecedor", supplierId: "s1", supplierName: "Loja" },
    { description: "Deserto posterior", supplierId: "" },
    { description: "Segundo fornecedor", supplierId: "s2", supplierName: "Outro" }
  ];
  await elements.get("homeTendersList").children[0].children.at(-1).children[0].listeners.click();
  const groups = elements.get("tenderItemsList").children;
  assert.deepEqual(groups.map((group) => group.children[0].textContent), ["Loja", "Outro", "Itens desertos (sem fornecedor)"]);
  const rows = groups[2].children[1].children[0].children[1].children;
  assert.deepEqual(rows.map((row) => row.children[2].children[0].textContent), ["Deserto inicial", "Deserto posterior"]);
});

test("rolagem sincroniza fornecedores e itens desertos, inclusive após reabrir", async () => {
  const { elements, data } = await setup();
  data.items.push({ description: "Outro", supplierId: "s2", supplierName: "Outro fornecedor" });
  const button = elements.get("homeTendersList").children[0].children.at(-1).children[0];
  const list = elements.get("tenderItemsList");
  const open = async () => {
    await button.listeners.click();
    return list.children.map((group, index) => {
      const scroller = group.children[1];
      let position = 0;
      const limit = index === 1 ? 100 : 300;
      Object.defineProperty(scroller, "scrollLeft", {
        get: () => position,
        set: (value) => { position = Math.max(0, Math.min(limit, value)); }
      });
      return scroller;
    });
  };
  const scroll = (element, position) => {
    if (position !== undefined) element.scrollLeft = position;
    list.listeners.scroll({ target: element });
  };
  assert.equal(list.listenerOptions.scroll, true);
  let [first, desert, last] = await open();
  scroll(first, 200);
  assert.deepEqual([first.scrollLeft, desert.scrollLeft, last.scrollLeft], [200, 100, 200]);
  scroll(desert);
  scroll(last);
  assert.deepEqual([first.scrollLeft, desert.scrollLeft, last.scrollLeft], [200, 100, 200]);
  scroll(desert, 50);
  assert.deepEqual([first.scrollLeft, desert.scrollLeft, last.scrollLeft], [50, 50, 50]);
  elements.get("tenderItemsDialog").close();
  [first, desert, last] = await open();
  scroll(last, 75);
  assert.deepEqual([first.scrollLeft, desert.scrollLeft, last.scrollLeft], [75, 75, 75]);
});

test("descrições mostram até 30 caracteres sem alterar o texto completo", async () => {
  const { elements, data } = await setup();
  const exact = "A".repeat(30);
  const long = `${"😀".repeat(30)}a`;
  data.items = [
    { description: exact, lot: 1, number: 1, supplierId: "s1", supplierName: "Loja" },
    { description: long, lot: 1, number: 2, supplierId: "s1", supplierName: "Loja" },
    { description: "  curta  ", fullDescription: "Descrição completa", lot: 1, number: 3, supplierId: "s1", supplierName: "Loja" }
  ];
  await elements.get("homeTendersList").children[0].children.at(-1).children[0].listeners.click();
  const rows = elements.get("tenderItemsList").children[0].children[1].children[0].children[1].children;
  assert.equal(rows[0].children[2].children[0].textContent, exact);
  assert.equal(rows[1].children[2].children[0].textContent, `${"😀".repeat(30)}...`);
  assert.equal(rows[1].children[3].children[0].dataset.description, long);
  assert.equal(rows[2].children[2].children[0].textContent, "curta");
  assert.equal(rows[2].children[3].children[0].dataset.description, "Descrição completa");
});

test("descrição estilizada aparece ao passar o mouse ou focar e fecha com o diálogo", async () => {
  const { elements } = await setup();
  await elements.get("homeTendersList").children[0].children.at(-1).children[0].listeners.click();
  const list = elements.get("tenderItemsList");
  const button = list.children[0].children[1].children[0].children[1].children[0].children[3].children[0];
  button.closest = () => button;
  button.getBoundingClientRect = () => ({ left: 790, bottom: 590 });
  const tooltip = elements.get("tenderItemDescription");
  list.listeners.pointerover({ target: button });
  assert.equal(tooltip.hidden, false);
  assert.equal(tooltip.children[0].textContent, "Papel sulfite branco A4");
  assert.equal(tooltip.children[1].textContent, "UN");
  assert.equal(tooltip.children[1].className, "requested-item-unit");
  assert.equal(tooltip.style.left, "592px");
  assert.equal(tooltip.style.top, "492px");
  list.listeners.pointerout({ target: button });
  assert.equal(tooltip.hidden, true);
  list.listeners.focusin({ target: button });
  assert.equal(tooltip.hidden, false);
  list.listeners.focusout({ target: button });
  assert.equal(tooltip.hidden, true);
  button.dataset.unit = "";
  list.listeners.focusin({ target: button });
  assert.equal(tooltip.children.length, 1);
  button.dataset.unit = "UN";
  list.listeners.focusin({ target: button });
  elements.get("tenderItemsDialog").close();
  assert.equal(tooltip.hidden, true);
  const page = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
  assert.match(page, /id="tenderItemDescription" class="requested-item-detail" role="tooltip" hidden/);
});
