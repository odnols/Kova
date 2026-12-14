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
    this.style = {};
    this.value = "";
    this.textContent = "";
    this.validity = { valid: true };
    const classes = new Set();
    this.classList = { add(name) { classes.add(name); }, remove(name) { classes.delete(name); },
      toggle(name, force) { if (force) classes.add(name); else classes.delete(name); }, contains(name) { return classes.has(name); } };
  }
  append(...children) { children.forEach((child) => { child.parentElement = this; this.children.push(child); }); }
  appendChild(child) { this.append(child); }
  replaceChildren(...children) { this.children = []; this.append(...children); }
  remove() { this.parentElement.children = this.parentElement.children.filter((child) => child !== this); }
  focus() { this.focused = true; }
  select() { this.selected = true; }
  addEventListener(type, callback) { this.listeners[type] = callback; }
  setAttribute(name, value) { this[name] = value; }
  removeAttribute(name) { delete this[name]; }
  querySelector(selector) {
    if (selector.startsWith("option") || selector === 'button[type="submit"]') return new Element();
    return this.children.find((child) => selector === 'input[type="number"]' && child.type === "number") || null;
  }
  querySelectorAll(selector) {
    const children = this.children.flatMap((child) => [child, ...child.querySelectorAll(selector)]);
    if (selector === 'input[type="checkbox"]:checked') return children.filter((child) => child.type === "checkbox" && child.checked);
    if (selector === "input[data-codigo]") return children.filter((child) => child.dataset.codigo !== undefined);
    if (selector === "input") return children.filter((child) => child.tag === "input");
    return [];
  }
}

async function setup(orderOverrides = {}, role = "comprador", {
  deliveryResponse, shareError, shareCode = "AbCdEf1234", exemptionDocuments = [], documentError, popupBlocked = false,
  initialFollowing = false, confirmDelete = true, deleteError, issuedDocument = null, issuedDocumentError, issuedMetadataError
} = {}) {
  const elements = new Map();
  const events = {};
  const calls = [];
  const maps = [];
  const previews = [];
  const blobs = [];
  const revokedUrls = [];
  const timers = [];
  const clearedTimers = [];
  const alerts = [];
  const pageLocation = { search: "?id=PED-000001", href: "https://example.test/pedido.html" };
  let following = initialFollowing;
  class TestURL extends URL {
    static createObjectURL(blob) { blobs.push(blob); return "blob:preview"; }
    static revokeObjectURL(url) { revokedUrls.push(url); }
  }
  const clipboard = { values: [], fail: false, async writeText(value) {
    if (this.fail) throw new Error("Área de transferência indisponível");
    this.values.push(value);
  } };
  const suppliers = [{ id: "s1", name: "Fornecedor A" }, { id: "s2", name: "Empresa Açúcar" }];
  const order = { id: "PED-000001", origem: "dispensa", status: "aprovado", versao: 1, data_entrega: "2099-01-01", desdobros: [17],
    descricao: "Pedido", departmentName: "Saúde", comentarios: [], itens: [
      { codigo: 1, itemType: "material", descricao: "Papel", quantidade: 5, valor_unitario: 3 }
    ], ...orderOverrides };
  const document = {
    getElementById(id) { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); },
    createElement(tag) { return new Element(tag); }
  };
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedido.html"), "utf8");
  for (const match of html.matchAll(/\bid="([^"]+)"/g)) document.getElementById(match[1]);
  const orderDataWindow = { innerWidth: 800, innerHeight: 600 };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "order-data.js"), "utf8"), {
    window: orderDataWindow, document, URL, location: { href: "https://example.test/pedido.html" }, navigator: { clipboard }
  });
  const window = {
    addEventListener(type, callback) { (events[type] ||= []).push(callback); },
    dispatchEvent() {},
    confirm() { return confirmDelete; },
    alert(message) { alerts.push(message); },
    open() {
      if (popupBlocked) return null;
      const preview = { location: {}, close() { this.closed = true; } };
      previews.push(preview);
      return preview;
    },
    CommentUI: { render() {} },
    DeliveryMap: { render(container, location, title) { maps.push({ container, location, title }); }, clear() {} },
    OrderData: {
      bindUnitPriceInput: orderDataWindow.OrderData.bindUnitPriceInput,
      bindSupplierShare: orderDataWindow.OrderData.bindSupplierShare,
      displayOrderLabel: orderDataWindow.OrderData.displayOrderLabel,
      completionDate: orderDataWindow.OrderData.completionDate,
      shortItemDescription: orderDataWindow.OrderData.shortItemDescription,
      bindDescriptionTooltip: orderDataWindow.OrderData.bindDescriptionTooltip,
      bindDesdobroFields: orderDataWindow.OrderData.bindDesdobroFields,
      pickupLocationDescription: orderDataWindow.OrderData.pickupLocationDescription,
      loadOrders: async () => [order], orderLabel: (value) => value.id, orderIdentifier: (value) => value.id,
      matchesOrderIdentifier: (value, id) => value.id === id, formatDate: (value) => value, money: String,
      setStatus: async (target, status, document) => {
        calls.push({ status, document });
        return { ...target, status, ...document };
      },
      supplierKey: (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase(),
      request: async (url, options) => {
        if (url.endsWith("/issued-document/file")) {
          calls.push({ url, options });
          if (issuedDocumentError) throw new Error(issuedDocumentError);
          return new Blob(["pdf"], { type: "application/pdf" });
        }
        if (url.endsWith("/issued-document")) {
          if (!options?.method && issuedMetadataError) throw new Error(issuedMetadataError);
          if (options?.method === "POST") {
            calls.push({ url, options });
            issuedDocument = { filename: "af.pdf" };
          } else if (options?.method === "DELETE") {
            calls.push({ url, options });
            issuedDocument = null;
          }
          return issuedDocument;
        }
        if (url === "/api/exemptions/PED-000001" && options?.method === "DELETE") {
          calls.push({ url, options });
          if (deleteError) throw new Error(deleteError);
          return null;
        }
        if (url.endsWith("/supplier-share-code")) {
          if (shareError) throw new Error(shareError);
          return { code: shareCode };
        }
        if (url === "/api/suppliers") return [...suppliers];
        if (url.endsWith("/documents")) return exemptionDocuments;
        if (url.includes("/documents/")) {
          calls.push({ url, options });
          if (documentError) throw new Error(documentError);
          return new Blob(["pdf"], { type: "application/octet-stream" });
        }
        if (url.endsWith("/cancellation-attachments") || url.endsWith("/invoices")) return [];
        if (url.endsWith("/follow")) {
          if (options?.method === "PUT") {
            following = JSON.parse(options.body).following;
            calls.push({ url, options });
          }
          return { following };
        }
        if (url.endsWith("/delivery")) { calls.push(JSON.parse(options.body)); return deliveryResponse || order; }
        if (url.endsWith("/formalization-draft")) {
          const body = JSON.parse(options.body);
          calls.push(body);
          return { ...order, versao: order.versao + 1, formalizacaoRascunho: body.rascunho };
        }
        if (url.endsWith("/formalizations")) {
          calls.push(JSON.parse(options.body));
          return { children: [{ id: "PED-000002", tipo_documento: "AF", AF: "123" }] };
        }
        if (url.endsWith("/title")) {
          calls.push(JSON.parse(options.body));
          return { ...order, titulo: JSON.parse(options.body).titulo, versao: order.versao + 1 };
        }
        throw new Error(`Rota inesperada: ${url}`);
      }
    }
  };
  const sessionStorage = { getItem: (key) => key === "kova_role" ? role : "token" };
  class Option extends Element {
    constructor(label, value) { super(); this.textContent = label; this.value = value; }
  }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "pedido.js"), "utf8"), {
    document, window, sessionStorage, location: pageLocation,
    history: { replaceState() {} }, URL: TestURL, URLSearchParams, Blob, FormData, Option, Event: class {}, navigator: { clipboard },
    setTimeout() {},
    setInterval(callback, delay) { timers.push({ callback, delay }); return timers.length; },
    clearInterval(id) { clearedTimers.push(id); }
  });
  await new Promise((resolve) => setImmediate(resolve));
  return { elements, events, calls, suppliers, clipboard, previews, blobs, revokedUrls, timers, clearedTimers, maps, alerts, location: pageLocation };
}

test("título dos itens acompanha o tipo do pedido e mantém alternativa para pedidos antigos", async () => {
  for (const [type, title] of [["AF", "Itens da AF"], ["OS", "Itens da OS"], ["", "Itens do pedido"]]) {
    const { elements } = await setup({ origem: "licitacao", tipo_documento: type });
    assert.equal(elements.get("orderItemsTitle").textContent, title);
  }
});

test("tabela de detalhes mantém a largura extra dentro do contêiner com scroll horizontal", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedido.html"), "utf8");
  const css = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");
  assert.match(html, /<div class="table-scroll">\s*<table class="items-table supplier-items order-detail-items"/);
  assert.match(css, /\.table-scroll\s*\{[^}]*min-width:\s*0[^}]*overflow-x:\s*auto/s);
  assert.match(css, /\.regular-order-items-layout>\.panel\s*\{[^}]*min-width:\s*0/s);
});

test("acompanhamento fica ao lado de voltar e identifica a ação disponível", async () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedido.html"), "utf8");
  assert.match(html, /id="followOrder"[^>]*>[^<]*<\/button><a class="btn btn-secondary" href="pedidos\.html">Voltar<\/a>/);
  const { elements, calls } = await setup({ origem: "licitacao", tipo_documento: "AF" });
  const button = elements.get("followOrder");
  assert.equal(button.textContent, "🔔 Acompanhar");
  assert.equal(button["aria-pressed"], "false");
  await button.listeners.click();
  assert.equal(JSON.parse(calls.at(-1).options.body).following, true);
  assert.equal(button.textContent, "🔕 Não acompanhar");
  assert.equal(button["aria-pressed"], "true");
  await button.listeners.click();
  assert.equal(JSON.parse(calls.at(-1).options.body).following, false);
  assert.equal(button.textContent, "🔔 Acompanhar");
  const initiallyFollowing = await setup({ origem: "licitacao" }, "comprador", { initialFollowing: true });
  assert.equal(initiallyFollowing.elements.get("followOrder").textContent, "🔕 Não acompanhar");
});

test("anexo sem PDF identifica o tipo do documento", async () => {
  for (const type of ["AF", "OS"]) {
    const { elements } = await setup({
      origem: "licitacao", identificado: true, tipo_documento: type, AF: "42",
      codigo_documento: `${type}42.2026`, data: "2026-12-01", status: "em aberto"
    }, "comprador", { issuedDocument: null });
    assert.equal(elements.get("issuedDocumentHeading").textContent, `PDF da ${type}`);
    assert.equal(elements.get("issuedDocumentList").children[0].textContent, `Nenhum PDF da ${type} anexado.`);
    assert.equal(elements.get("issuedDocumentFileLabel").textContent, `Anexar PDF da ${type} (até 5 MB)`);
    assert.equal(elements.get("issuedDocumentForm").classList.contains("hidden"), false);
  }
});

test("PDF da AF/OS pode ser visualizado por todos e gerenciado pelo comprador", async () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedido.html"), "utf8");
  assert.ok(html.indexOf('id="issuedDocumentSection"') < html.indexOf('id="invoicesSection"'));
  const order = { origem: "licitacao", identificado: true, tipo_documento: "OS", AF: "42",
    codigo_documento: "OS42.2026", data: "2026-12-01", status: "em aberto" };
  for (const role of ["comprador", "administrador", "solicitador", "fornecedor"]) {
    const result = await setup(order, role, { issuedDocument: { filename: "os.pdf" } });
    assert.equal(result.elements.get("issuedDocumentSection").classList.contains("hidden"), false);
    assert.equal(result.elements.get("issuedDocumentHeading").textContent, "PDF da OS");
    const item = result.elements.get("issuedDocumentList").children[0];
    assert.equal(item.children[0].textContent, "🔗 os.pdf");
    assert.equal(item.children.length, ["comprador", "administrador"].includes(role) ? 2 : 1);
    assert.equal(result.elements.get("issuedDocumentForm").classList.contains("hidden"), true);
    await item.children[0].listeners.click();
    assert.equal(result.calls.at(-1).url, "/api/orders/PED-000001/issued-document/file");
    assert.equal(result.previews[0].location.href, "blob:preview");
    assert.equal(result.blobs[0].type, "application/pdf");
  }
  const buyer = await setup(order, "comprador", { issuedDocument: { filename: "os.pdf" } });
  await buyer.elements.get("issuedDocumentList").children[0].children[1].listeners.click();
  assert.equal(buyer.calls.at(-1).options.method, "DELETE");
  assert.equal(buyer.elements.get("issuedDocumentForm").classList.contains("hidden"), false);
  assert.match(buyer.elements.get("issuedDocumentList").children[0].textContent, /Nenhum PDF/);
  buyer.elements.get("issuedDocumentFile").files = [new Blob(["%PDF-1.4"], { type: "application/pdf" })];
  const form = buyer.elements.get("issuedDocumentForm");
  await form.listeners.submit({ preventDefault() {}, currentTarget: form });
  assert.equal(buyer.calls.at(-1).options.method, "POST");
  assert.equal(buyer.elements.get("issuedDocumentForm").classList.contains("hidden"), true);
  assert.equal(buyer.elements.get("issuedDocumentList").children[0].children[0].textContent, "🔗 af.pdf");
  const pending = await setup({ origem: "licitacao", identificado: false }, "comprador");
  assert.equal(pending.elements.get("issuedDocumentSection").classList.contains("hidden"), true);
  const unavailable = await setup(order, "comprador", { issuedMetadataError: "API indisponível" });
  assert.match(unavailable.elements.get("detailsError").textContent, /API indisponível/);
  assert.equal(unavailable.elements.get("detailsContent").classList.contains("hidden"), false);
  assert.equal(unavailable.elements.get("issuedDocumentForm").classList.contains("hidden"), true);
  const blocked = await setup(order, "fornecedor", { issuedDocument: { filename: "os.pdf" }, popupBlocked: true });
  await blocked.elements.get("issuedDocumentList").children[0].children[0].listeners.click();
  assert.match(blocked.elements.get("detailsError").textContent, /pop-up/);
  const failure = await setup(order, "solicitador", { issuedDocument: { filename: "os.pdf" }, issuedDocumentError: "Falha na leitura" });
  await failure.elements.get("issuedDocumentList").children[0].children[0].listeners.click();
  assert.equal(failure.elements.get("detailsError").textContent, "Falha na leitura");
  assert.equal(failure.previews[0].closed, true);
});

test("documentos de dispensa abrem PDF autenticado e informam falhas", async () => {
  const options = { exemptionDocuments: [{ type: "termo", filename: "termo.pdf" }] };
  const result = await setup({}, "comprador", options);
  assert.equal(result.elements.get("exemptionDocumentsSection").classList.contains("hidden"), false);
  assert.equal(result.elements.get("invoicesSection").classList.contains("hidden"), true);
  assert.equal(result.elements.get("cancellationSection").classList.contains("hidden"), true);
  const button = result.elements.get("exemptionFiles").children[0];
  assert.equal(button.textContent, "🔗 Termo de referência — termo.pdf");
  assert.equal(button.className, "table-document-link");
  await button.listeners.click();
  assert.equal(result.calls[0].url, "/api/exemptions/PED-000001/documents/termo");
  assert.equal(result.calls[0].options.auth, true);
  assert.equal(result.calls[0].options.blob, true);
  assert.equal(result.previews[0].location.href, "blob:preview");
  assert.equal(result.blobs[0].type, "application/pdf");
  assert.equal(result.timers[0].delay, 1000);
  result.timers[0].callback();
  assert.deepEqual(result.revokedUrls, []);
  result.previews[0].close();
  result.timers[0].callback();
  assert.deepEqual(result.clearedTimers, [1]);
  assert.deepEqual(result.revokedUrls, ["blob:preview"]);

  const blocked = await setup({}, "comprador", { ...options, popupBlocked: true });
  await blocked.elements.get("exemptionFiles").children[0].listeners.click();
  assert.match(blocked.elements.get("detailsError").textContent, /pop-up/);
  assert.equal(blocked.calls.length, 0);
  const failure = await setup({}, "comprador", { ...options, documentError: "Documento indisponível" });
  await failure.elements.get("exemptionFiles").children[0].listeners.click();
  assert.equal(failure.previews[0].closed, true);
  assert.equal(failure.elements.get("detailsError").textContent, "Documento indisponível");
});

test("documentos da dispensa ficam em Anexos, sem aparecer em pedidos comuns", async () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedido.html"), "utf8");
  assert.match(html, /class="panel detail-attachments"[\s\S]*id="exemptionDocumentsSection"[\s\S]*id="exemptionFiles"/);
  assert.doesNotMatch(html, /id="exemptionSection"[\s\S]*id="exemptionFiles"[\s\S]*id="formalizationForm"/);
  const requester = await setup({}, "solicitador");
  assert.equal(requester.elements.get("exemptionDocumentsSection").classList.contains("hidden"), false);
  const regular = await setup({ origem: "pregao" });
  assert.equal(regular.elements.get("exemptionDocumentsSection").classList.contains("hidden"), true);
  assert.equal(regular.elements.get("invoicesSection").classList.contains("hidden"), false);
  assert.equal(regular.elements.get("cancellationSection").classList.contains("hidden"), false);
});

test("cancelamentos vazios usam a mesma lista estilizada que notas fiscais", async () => {
  const { elements } = await setup({ origem: "pregao" });
  const emptyList = elements.get("cancellationsList").children[0];
  assert.equal(emptyList.tag, "ul");
  assert.equal(emptyList.className, "attachment-empty-list");
  assert.equal(emptyList.children[0].tag, "li");
  assert.equal(emptyList.children[0].textContent, "Nenhuma solicitação de cancelamento.");

  const css = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");
  assert.match(css, /#invoicesList,\s*#cancellationsList \.attachment-empty-list\s*\{[^}]*padding-left:\s*20px;[^}]*font-size:\s*12px/);
});

test("itens da dispensa usam campos e descrição completos e omitem link público", async () => {
  const description = "Descrição extensa do produto para teste de visualização";
  const { elements } = await setup({ status: "formalizado", codigo_publico: "codigo", itens: [{
    codigo: 1, itemType: "material", lote: 3, numero: 4, descricao: description, fullDescription: "Descrição completa",
    unidade: "Unidade", quantidade: 2, valor_unitario: 3, supplierName: "Fornecedor",
    finalPrice: 4, formalizacaoId: "PED-2", formalizacaoIdentificador: "2026-AF-42"
  }] });
  const fields = elements.get("exemptionItems").children[0].children;
  const documentLink = elements.get("formalizedSuppliers").children[0].children[0];
  assert.equal(documentLink.textContent, "🔗 AF 42 - Fornecedor");
  assert.equal(documentLink.href, "pedido.html?id=2026-AF-42");
  assert.equal(fields[0].children[0].textContent, "3");
  assert.equal(fields[1].children[0].textContent, "4");
  assert.equal(fields[0].children[0].className, "tender-item-value");
  assert.equal(fields[2].children[0].children[0].textContent, "Descrição extensa do produto para t...");
  assert.equal(fields[2].children[0].children[1].dataset.description, "Descrição completa");
  assert.equal(fields[2].children[0].children[1].dataset.unit, "Unidade");
  assert.equal(fields[3].children[0].textContent, "Unidade");
  assert.equal(fields[4].children[0].textContent, "2");
  assert.equal(fields[5].children[0].textContent, "3");
  assert.equal(fields[6].children[0].textContent, "4");
  assert.equal(fields[7].children[0].textContent, "8");
  for (const index of [0, 1, 3, 4, 5, 6, 7]) assert.equal(fields[index].children[0].className, "tender-item-value");
  assert.equal(fields[8].children[0].children[0].disabled, true);
  const info = fields[2].children[0].children[1];
  info.closest = () => info;
  info.getBoundingClientRect = () => ({ left: 20, bottom: 40 });
  elements.get("exemptionItems").listeners.focusin({ target: info });
  assert.equal(elements.get("deliveryItemDescription").children[0].textContent, "Descrição completa");
  assert.equal(elements.get("deliveryItemDescription").children[1].textContent, "Unidade");
  assert.equal(elements.get("publicLinkSection").classList.contains("hidden"), true);
  const linked = await setup({ origem: "pregao", dispensaId: "PED-PAI", codigo_publico: "codigo" });
  assert.equal(linked.elements.get("publicLinkSection").classList.contains("hidden"), true);
  const regular = await setup({ origem: "pregao", codigo_publico: "codigo" });
  assert.equal(regular.elements.get("publicLinkSection").classList.contains("hidden"), false);
});

test("documentos formalizados exibem OS e preservam identificadores antigos", async () => {
  const { elements } = await setup({ status: "formalizado", itens: [
    { codigo: 1, itemType: "servico", descricao: "Serviço", quantidade: 1, valor_unitario: 1,
      supplierName: "Empresa", formalizacaoId: "PED-2", formalizacaoIdentificador: "2026-OS-123" },
    { codigo: 2, itemType: "material", descricao: "Item", quantidade: 1, valor_unitario: 1,
      formalizacaoId: "PED-3" }
  ] });
  const groups = elements.get("formalizedSuppliers").children;
  assert.equal(groups[0].children[0].textContent, "🔗 OS 123 - Empresa");
  assert.equal(groups[1].children[0].textContent, "🔗 PED-3 - Fornecedor");
  assert.equal(groups[1].children[0].href, "pedido.html?id=PED-3");
});

test("AF copia o link do fornecedor e mantém a pílula em novas renderizações", async () => {
  const code = "AbCdEf1234";
  const af = { origem: "pregao", status: "em aberto", identificado: true, tipo_documento: "AF", AF: "42", data: "2026-01-01" };
  const { elements, clipboard } = await setup(af, "comprador", { shareCode: code });
  const link = elements.get("supplierShareLink");
  assert.equal(link.hidden, false);
  assert.equal(link.textContent, `🔗 ${code}`);
  assert.match(link["aria-label"], /Copiar link/);
  const page = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedido.html"), "utf8");
  assert.match(page, /<button id="supplierShareLink"[^>]*type="button"/);
  await link.listeners.click();
  assert.deepEqual(clipboard.values, [`https://example.test/pedidos.html?code=${code}`]);
  assert.equal(elements.get("supplierShareStatus").textContent, "Link copiado.");
  assert.equal(elements.get("supplierShareFallback").hidden, true);
  elements.get("orderStatus").value = "indeferido";
  const form = elements.get("statusForm");
  await form.listeners.submit({ preventDefault() {}, currentTarget: form });
  assert.equal(elements.get("supplierShareLink"), link);
  assert.equal(link.textContent, `🔗 ${code}`);
});

test("falha ao copiar disponibiliza o link completo para cópia manual", async () => {
  const code = "XyZabc9876";
  const af = { origem: "pregao", status: "em aberto", identificado: true, tipo_documento: "AF", AF: "42", data: "2026-01-01" };
  const { elements, clipboard } = await setup(af, "comprador", { shareCode: code });
  clipboard.fail = true;
  await elements.get("supplierShareLink").listeners.click();
  const input = elements.get("supplierShareUrl");
  assert.equal(elements.get("supplierShareFallback").hidden, false);
  assert.equal(input.value, `https://example.test/pedidos.html?code=${code}`);
  assert.equal(input.focused, true);
  assert.equal(input.selected, true);
  assert.match(elements.get("supplierShareStatus").textContent, /manualmente/);
  clipboard.fail = false;
  await elements.get("supplierShareLink").listeners.click();
  assert.equal(elements.get("supplierShareFallback").hidden, true);
  assert.equal(elements.get("supplierShareStatus").textContent, "Link copiado.");
});

test("erro no link do fornecedor não esconde os detalhes e pedido não identificado não mostra link", async () => {
  const af = { origem: "pregao", status: "em aberto", identificado: true, tipo_documento: "AF", AF: "42", data: "2026-01-01" };
  const failure = await setup(af, "comprador", { shareError: "Fornecedor não cadastrado." });
  assert.match(failure.elements.get("detailsError").textContent, /Fornecedor não cadastrado/);
  assert.equal(failure.elements.get("detailsContent").classList.contains("hidden"), false);
  assert.equal(failure.elements.get("supplierShareLink").hidden, true);
  const pending = await setup({ origem: "pregao", status: "pendente" });
  assert.equal(pending.elements.get("supplierShareLink").hidden, true);
});

test("informa quando a API ainda retorna o código antigo de 64 caracteres", async () => {
  const af = { origem: "pregao", status: "em aberto", identificado: true, tipo_documento: "AF", AF: "42", data: "2026-01-01" };
  const outdatedApi = await setup(af, "comprador", { shareCode: "a".repeat(64) });
  assert.match(outdatedApi.elements.get("detailsError").textContent, /API publicada ainda está na versão antiga/);
  assert.equal(outdatedApi.elements.get("supplierShareLink").hidden, true);
});

test("cabeçalho separa departamento e omite o nome repetido da licitação", async () => {
  const { elements } = await setup({
    origem: "pregao", status: "em aberto", descricao: "018/2026 - Limpeza", fornecedor: "Empresa",
    tenderName: "Limpeza", departmentName: "Turismo", desdobros: [12, 45]
  });
  assert.deepEqual(elements.get("orderDescription").children.slice(0, 3).map((part) => part.textContent),
    ["018/2026 - Limpeza", " · ", "Empresa"]);
  assert.equal(elements.get("orderDescription").children[0].className, "order-detail-value");
  assert.equal(elements.get("orderDescription").children[3].className, "order-detail-date");
  assert.equal(elements.get("orderDescription").children[3].children[0].textContent, "2099-01-01");
  assert.equal(elements.get("orderDepartmentLabel").textContent, "Departamento: ");
  assert.equal(elements.get("orderDepartmentValue").textContent, "Turismo");
  assert.equal(elements.get("orderDepartment").hidden, false);
  assert.equal(elements.get("orderDesdobrosLabel").textContent, "Desdobros: ");
  assert.equal(elements.get("orderDesdobrosValue").textContent, "12, 45");
  const page = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedido.html"), "utf8");
  assert.match(page, /id="orderDepartmentValue" class="order-detail-value"/);
  assert.match(page, /id="orderDesdobrosValue" class="order-detail-value"/);
  assert.match(page, /id="regularOrderItemsLayout" class="regular-order-items-layout hidden">[\s\S]*id="statusSection"/);
  assert.match(page, /id="orderInfoPane" class="detail-right">[\s\S]*id="deliveryMap"/);
});

test("guias da dispensa exibem itens ou endereço e anexos sem perder a edição", async () => {
  const location = { name: "Almoxarifado", description: "Rua A" };
  const { elements, maps } = await setup({ deliveryLocation: location });
  assert.equal(elements.get("detailTabs").classList.contains("hidden"), false);
  assert.equal(elements.get("orderItemsPane").classList.contains("hidden"), false);
  assert.equal(elements.get("orderInfoPane").classList.contains("hidden"), true);
  assert.equal(maps.length, 0);
  const price = elements.get("exemptionItems").children[0].children[6].children[0].children[1];
  price.value = "8";
  price.listeners.input();
  elements.get("detailInfoTab").listeners.click();
  assert.equal(elements.get("orderItemsPane").classList.contains("hidden"), true);
  assert.equal(elements.get("orderInfoPane").classList.contains("hidden"), false);
  assert.equal(elements.get("detailInfoTab")["aria-selected"], "true");
  assert.equal(elements.get("detailItemsTab").tabIndex, -1);
  assert.equal(maps.length, 1);
  assert.equal(maps[0].location, location);
  elements.get("detailInfoTab").listeners.keydown({ key: "ArrowRight", preventDefault() {} });
  assert.equal(elements.get("orderItemsPane").classList.contains("hidden"), false);
  assert.equal(elements.get("orderInfoPane").classList.contains("hidden"), true);
  assert.equal(elements.get("detailItemsTab").focused, true);
  assert.equal(price.value, "8");
  elements.get("detailInfoTab").listeners.click();
  assert.equal(maps.length, 1);
  const regular = await setup({ origem: "pregao" });
  assert.equal(regular.elements.get("detailTabs").classList.contains("hidden"), false);
  assert.equal(regular.elements.get("orderItemsPane").classList.contains("hidden"), false);
  assert.equal(regular.elements.get("orderInfoPane").classList.contains("hidden"), true);
  assert.equal(regular.elements.get("regularOrderItemsLayout").classList.contains("with-status"), true);
  assert.equal(regular.elements.get("statusSection").classList.contains("hidden"), false);
});

test("local de coleta aparece com mapa na guia de informações do pedido", async () => {
  const pickupLocation = {
    name: "Almoxarifado", cep: "01001-000", number: "12",
    address: "Praça da Sé, Centro, São Paulo - SP", complement: "Portão lateral"
  };
  const { elements, maps } = await setup({
    origem: "pregao", deliveryLocation: { name: "Recebimento", description: "Rua A" },
    pickupRequired: true, pickupLocation
  });
  elements.get("detailInfoTab").listeners.click();
  assert.equal(maps.length, 1);
  assert.equal(maps[0].title, "Local de retirada");
  assert.equal(maps[0].location.name, "Almoxarifado");
  assert.equal(maps[0].location.description, "CEP: 01001-000, Nº 12 - Praça da Sé, Centro, São Paulo - SP, Complemento: Portão lateral");
});

test("guia de AF mostra todos os itens e separa status de local e anexos", async () => {
  const location = { name: "Almoxarifado", description: "Rua A" };
  const { elements, maps } = await setup({
    origem: "pregao", status: "em aberto", deliveryLocation: location,
    itens: [
      { codigo: 1, descricao: "Papel", fullDescription: "Papel A4", unidade: "Resma", quantidade: 5,
        quantidade_entregue: 2, valor_unitario: 3, valor_total: 15 },
      { codigo: 2, descricao: "Caneta", unidade: "Unidade", quantidade: 10,
        quantidade_entregue: 0, valor_unitario: 1, valor_total: 10 }
    ]
  });
  const rows = elements.get("orderItems").children;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].children[2].children[0].children[0].textContent, "Papel");
  assert.equal(rows[0].children[2].children[0].children[1].dataset.description, "Papel A4");
  assert.equal(rows[0].children[3].children[0].textContent, "Resma");
  assert.equal(rows[1].children[2].children[0].children[0].textContent, "Caneta");
  assert.equal(elements.get("orderItemsPane").classList.contains("hidden"), false);
  assert.equal(elements.get("orderInfoPane").classList.contains("hidden"), true);
  assert.equal(maps.length, 0);

  elements.get("detailInfoTab").listeners.click();
  assert.equal(elements.get("orderItemsPane").classList.contains("hidden"), true);
  assert.equal(elements.get("orderInfoPane").classList.contains("hidden"), false);
  assert.equal(maps.length, 1);
  assert.equal(maps[0].location, location);

  elements.get("detailInfoTab").listeners.keydown({ key: "ArrowLeft", preventDefault() {} });
  assert.equal(elements.get("orderItemsPane").classList.contains("hidden"), false);
  assert.equal(elements.get("orderInfoPane").classList.contains("hidden"), true);
  assert.equal(elements.get("statusSection").classList.contains("hidden"), false);
  assert.equal(elements.get("regularOrderItemsLayout").classList.contains("with-status"), true);
});

test("detalhes indicam ausência de desdobro em pedido antigo", async () => {
  const { elements } = await setup({ desdobros: undefined });
  assert.equal(elements.get("orderDesdobrosLabel").textContent, "Desdobro: ");
  assert.equal(elements.get("orderDesdobrosValue").textContent, "Não informado");
});

test("aviso de entrega é exibido somente em pedidos cancelados", async () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedido.html"), "utf8");
  assert.match(html, /⚠️ Pedidos cancelados não devem ser entregues, pois não serão recebidos nem pagos\./);
  assert.ok(html.indexOf('id="cancelledOrderNotice"') < html.indexOf('id="detailTabs"'));
  for (const role of ["comprador", "fornecedor"]) {
    for (const [status, hidden] of [["cancelado", false], ["em aberto", true], ["concluido", true]]) {
      const { elements } = await setup({ origem: "pregao", status }, role);
      assert.equal(elements.get("cancelledOrderNotice").classList.contains("hidden"), hidden);
    }
  }
});

test("atalho de edição aparece somente para comprador em AF editável", async () => {
  const af = { origem: "pregao", status: "em aberto", identificado: true, tipo_documento: "AF", AF: "42", data: "2026-01-01" };
  const buyer = await setup(af, "comprador");
  assert.equal(buyer.elements.get("editOrderLink").classList.contains("hidden"), false);
  assert.equal(buyer.elements.get("editOrderLink").href, "criar.html?id=PED-000001");
  const supplier = await setup(af, "fornecedor");
  assert.equal(supplier.elements.get("editOrderLink").classList.contains("hidden"), true);
  const protectedOrder = await setup({ ...af, dispensaId: "dispensa" }, "comprador");
  assert.equal(protectedOrder.elements.get("editOrderLink").classList.contains("hidden"), false);
});

test("atalho de edição identifica AF ou OS e mantém alternativa para pedidos antigos", async () => {
  for (const [type, label] of [["AF", "Editar AF"], ["OS", "Editar OS"], ["", "Editar AF/OS"]]) {
    const { elements } = await setup({ identificado: true, tipo_documento: type }, "comprador");
    assert.equal(elements.get("editOrderLink").classList.contains("hidden"), false);
    assert.equal(elements.get("editOrderLabel").textContent, label);
  }
});

test("dispensa aprovada pode ser excluída nos detalhes por comprador e administrador", async () => {
  for (const role of ["comprador", "administrador"]) {
    const { elements, calls, location, alerts } = await setup({}, role);
    const button = elements.get("deleteApprovedExemption");
    assert.equal(button.classList.contains("hidden"), false);
    await button.listeners.click();
    const deletion = calls.find((call) => call.options?.method === "DELETE");
    assert.equal(deletion.url, "/api/exemptions/PED-000001");
    assert.equal(deletion.options.auth, true);
    assert.deepEqual(JSON.parse(deletion.options.body), { versao: 1 });
    assert.equal(location.href, "pedidos.html");
    assert.match(alerts[0], /excluídas/);
  }
  for (const [changes, role] of [[{}, "solicitador"], [{ status: "pendente" }, "comprador"], [{ origem: "pregao" }, "comprador"]]) {
    const { elements } = await setup(changes, role);
    assert.equal(elements.get("deleteApprovedExemption").classList.contains("hidden"), true);
  }
});

test("cancelamento ou falha da exclusão mantém a dispensa nos detalhes", async () => {
  const cancelled = await setup({}, "comprador", { confirmDelete: false });
  await cancelled.elements.get("deleteApprovedExemption").listeners.click();
  assert.equal(cancelled.calls.some((call) => call.options?.method === "DELETE"), false);
  const failed = await setup({}, "comprador", { deleteError: "Dispensa alterada." });
  await failed.elements.get("deleteApprovedExemption").listeners.click();
  assert.equal(failed.elements.get("detailsError").textContent, "Dispensa alterada.");
  assert.equal(failed.elements.get("deleteApprovedExemption").disabled, false);
  assert.equal(failed.location.href, "https://example.test/pedido.html");
});

test("prazo nos detalhes distingue pedidos em dia, atrasados e finalizados", async () => {
  const scenarios = [
    [{ status: "em aberto", data_entrega: "2099-01-01" }, "deadline-pill on-time", "2099-01-01"],
    [{ status: "em aberto", data_entrega: "2000-01-01" }, "deadline-pill overdue", "2000-01-01"],
    [{ status: "concluido", data_entrega: "2099-01-01", completedAt: "2026-12-10T12:00:00Z" }, "status-pill concluido completion-date-pill", "Finalizado em: 2026-12-10"],
    [{ status: "concluido", comentarios: [{ texto: "Pedido concluído por comprador.", data: "2026-11-10T12:00:00Z" }] }, "status-pill concluido completion-date-pill", "Finalizado em: 2026-11-10"],
    [{ status: "concluido" }, "status-pill concluido completion-date-pill", "Finalizado em: Não informado"],
    [{ status: "cancelado", data_entrega: "2099-01-01", cancelledAt: "2026-12-10" }, "status-pill cancelado cancellation-date-pill", "Cancelado em: 2026-12-10"],
    [{ status: "cancelado" }, "status-pill cancelado cancellation-date-pill", "Cancelado em: Não informado"],
    [{ status: "em aberto", data_entrega: "" }, "deadline-pill", ""]
  ];
  for (const [order, expected, text] of scenarios) {
    const { elements } = await setup(order);
    assert.equal(elements.get("orderDescription").children[3].children[0].className, expected);
    assert.equal(elements.get("orderDescription").children[3].children[0].textContent, text);
  }
});

test("mapa mostra o endereço cadastrado mesmo quando não é possível carregar o mapa", () => {
  const window = {};
  const document = { createElement: () => new Element() };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "delivery-map.js"), "utf8"), {
    window, document
  });
  const container = new Element();
  window.DeliveryMap.render(container, { name: "Prefeitura", description: "CEP: 12345-678, Nº 10 - Rua A, Centro, Cidade - SP" });
  assert.equal(container.children[0].textContent, "Local de entrega: Prefeitura");
  assert.equal(container.children[1].textContent, "CEP: 12345-678, Nº 10 - Rua A, Centro, Cidade - SP");
  assert.equal(container.children[2].textContent, "Não foi possível carregar o mapa.");

  window.DeliveryMap.render(container, null);
  assert.equal(container.children[1].textContent, "Endereço não disponível para exibir o mapa.");
});

test("mapa do pedido aproxima o endereço encontrado", async () => {
  let view, markerPoint, loaded;
  const mapLoaded = new Promise((resolve) => { loaded = resolve; });
  const map = { setView(point, zoom) { view = { point, zoom }; return this; } };
  const window = { L: {
    map: () => map,
    tileLayer: () => ({ addTo() {} }),
    marker: (point) => { markerPoint = point; return { addTo() { loaded(); } }; }
  } };
  const document = { createElement: () => new Element() };
  const fetch = async () => ({ ok: true, json: async () => [{ lat: "-23.55", lon: "-46.63" }] });
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "delivery-map.js"), "utf8"), {
    window, document, fetch, setTimeout, clearTimeout, AbortController
  });
  const container = new Element();
  container.isConnected = true;
  window.DeliveryMap.render(container, { name: "Prefeitura", description: "Rua A, Cidade" });
  await mapLoaded;
  assert.deepEqual(Array.from(view.point), [-23.55, -46.63]);
  assert.ok(view.zoom >= 18);
  assert.deepEqual(Array.from(markerPoint), [-23.55, -46.63]);
  assert.equal(container.children[3].hidden, false);
});

test("prévia de coleta carrega sem esperar rolagem e exclui complemento da busca", async () => {
  let url, loaded;
  const mapLoaded = new Promise((resolve) => { loaded = resolve; });
  const map = { setView() { return this; } };
  const window = { IntersectionObserver: class {
    constructor() { throw new Error("A prévia não deve aguardar visibilidade."); }
  }, L: {
    map: () => map,
    tileLayer: () => ({ addTo() {} }),
    marker: () => ({ addTo() { loaded(); } })
  } };
  const document = { createElement: () => new Element() };
  const fetch = async (value) => {
    url = value;
    return { ok: true, json: async () => [{ lat: "-23.55", lon: "-46.63" }] };
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "delivery-map.js"), "utf8"), {
    window, document, fetch, setTimeout, clearTimeout, AbortController
  });
  const container = new Element();
  container.isConnected = true;
  window.DeliveryMap.render(container, {
    name: "Almoxarifado", description: "CEP: 01001-000, Nº 12 - Praça da Sé, Centro, São Paulo - SP, Complemento: Portão lateral"
  }, "Local de coleta", { eager: true });
  await mapLoaded;
  assert.equal(new URL(url).searchParams.get("q"), "Praça da Sé, Centro, São Paulo - SP, 12, 01001-000, Brasil");
  assert.match(container.children[1].textContent, /Complemento: Portão lateral/);
  assert.equal(container.children[3].hidden, false);
});

test("mapa informa tempo esgotado e permite nova tentativa", async () => {
  const callbacks = [];
  const statuses = [];
  let fetches = 0;
  const window = { L: {
    map: () => ({ setView() { return this; } }),
    tileLayer: () => ({ addTo() {} }),
    marker: () => ({ addTo() {} })
  } };
  const document = { createElement: () => new Element() };
  const fetch = async () => {
    fetches++;
    return fetches === 1 ? new Promise(() => {}) : { ok: true, json: async () => [{ lat: "-23.55", lon: "-46.63" }] };
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "delivery-map.js"), "utf8"), {
    window, document, fetch, AbortController, clearTimeout() {},
    setTimeout(callback, delay) { if (delay === 10000) callbacks.push(callback); else queueMicrotask(callback); }
  });
  const container = new Element();
  container.isConnected = true;
  const location = { name: "Loja", description: "Rua A, Cidade" };
  const options = { eager: true, onStatus: (message) => statuses.push(message) };
  window.DeliveryMap.render(container, location, "Local de coleta", options);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(statuses.at(-1), "Carregando mapa...");
  callbacks[0]();
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(statuses.at(-1), /demorou demais/);
  window.DeliveryMap.render(container, location, "Local de coleta", options);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(fetches, 2);
  assert.equal(statuses.at(-1), "Confira o endereço e a prévia do mapa.");
  assert.equal(container.children[3].hidden, false);
});

test("comprador pode indeferir pedido de pregão sem exigir número de AF ou OS", async () => {
  const { elements, calls } = await setup({ origem: "pregao", tenderId: "t1", status: "em aberto" });
  const page = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedido.html"), "utf8");
  assert.match(page, /<option value="indeferido">Indeferido<\/option>/);
  elements.get("orderStatus").value = "indeferido";
  elements.get("orderStatus").listeners.change();
  assert.equal(elements.get("statusDocumentType").required, false);
  assert.equal(elements.get("statusDocumentNumber").required, false);
  const form = elements.get("statusForm");
  await form.listeners.submit({ preventDefault() {}, currentTarget: form });
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [{ status: "indeferido", document: {} }]);
});

test("comprador cancela AF informando data, exibida nos detalhes", async () => {
  const { elements, calls } = await setup({
    origem: "pregao", data: "2026-12-01", status: "em aberto", identificado: true, tipo_documento: "AF", AF: "42"
  });
  elements.get("orderStatus").value = "cancelado";
  elements.get("orderStatus").listeners.change();
  assert.equal(elements.get("cancellationDateField").classList.contains("hidden"), false);
  assert.equal(elements.get("cancellationDate").required, true);
  elements.get("cancellationDate").value = "2026-12-10";
  const form = elements.get("statusForm");
  await form.listeners.submit({ preventDefault() {}, currentTarget: form });
  assert.deepEqual(JSON.parse(JSON.stringify(calls)), [
    { status: "cancelado", document: { cancelledAt: "2026-12-10" } }
  ]);
  assert.equal(elements.get("detailsError").textContent, "");
  assert.equal(elements.get("detailsStatus").textContent, "Status atualizado.");
  assert.equal(elements.get("cancelledOrderNotice").classList.contains("hidden"), false);
  assert.equal(elements.get("orderDescription").children[3].children[0].textContent, "Cancelado em: 2026-12-10");
  assert.equal(elements.get("orderDescription").children[3].children[0].className, "status-pill cancelado cancellation-date-pill");
});

test("entrega e cancelamento usam quantidades inteiras sem enviar o campo de cancelamento como entrega", async () => {
  const { elements, calls } = await setup({ status: "em aberto", itens: [
    { codigo: 1, descricao: "Papel", quantidade: 5, quantidade_entregue: 2, valor_unitario: 3 }
  ] }, "fornecedor");
  const row = elements.get("deliveryItems").children[0];
  const delivered = row.children[4].children[0];
  const [type, amount] = row.children[5].children;
  assert.equal(delivered.step, "1");
  assert.equal(amount.step, "1");
  assert.equal(amount.disabled, true);
  type.value = "parcial";
  type.listeners.change();
  assert.equal(amount.disabled, false);
  amount.value = "1";
  const form = elements.get("deliveryForm");
  await form.listeners.submit({ preventDefault() {}, currentTarget: form });
  assert.deepEqual(calls[0].itens, [{ codigo: 1, quantidade_entregue: 2 }]);
  type.value = "total";
  type.listeners.change();
  assert.equal(amount.disabled, true);
});

test("solicitador atualiza somente entregas de AF e OS identificadas em aberto", async () => {
  const base = { origem: "pregao", status: "em aberto", identificado: true, tipo_documento: "AF", AF: "42", data: "2026-01-01",
    itens: [{ codigo: 7, descricao: "Papel", quantidade: 5, quantidade_entregue: 2, quantidade_cancelada: 1, valor_unitario: 3 }] };
  for (const tipo_documento of ["AF", "OS"]) {
    const { elements, calls } = await setup({ ...base, tipo_documento, ...(tipo_documento === "OS" ? { dispensaId: "PED-000002" } : {}) }, "solicitador");
    assert.equal(elements.get("deliverySection").classList.contains("hidden"), false);
    assert.equal(elements.get("statusSection").classList.contains("hidden"), true);
    assert.equal(elements.get("deliveryCancelHeader").hidden, true);
    assert.equal(elements.get("deliveryPriceHeader").hidden, false);
    const row = elements.get("deliveryItems").children[0];
    assert.equal(row.children[3].children[0].textContent, "5 (cancelado: 1)");
    assert.equal(row.children[5].children[0].textContent, "3");
    const delivered = row.children[4].children[0];
    assert.equal(delivered.max, "4");
    delivered.value = "3";
    const form = elements.get("deliveryForm");
    await form.listeners.submit({ preventDefault() {}, currentTarget: form });
    assert.deepEqual(calls[0].itens, [{ codigo: 7, quantidade_entregue: 3 }]);
  }
  for (const changes of [{ status: "concluido" }, { identificado: false }, { pedidoPai: true }, { tipo_documento: "" }]) {
    const { elements } = await setup({ ...base, ...changes }, "solicitador");
    assert.equal(elements.get("deliverySection").classList.contains("hidden"), true);
  }
});

test("entregas mostram lote, item e descrição com dica acessível, inclusive após atualização", async () => {
  const item = { codigo: 1, catalogItemId: "c1", itemType: "material", lot: 2, number: 12, descricao: "Papel", fullDescription: "Papel completo", unidade: "Pacote",
    quantidade: 5, quantidade_entregue: 2, valor_unitario: 3 };
  const { fullDescription, ...savedItem } = item;
  const { elements } = await setup({ status: "em aberto", itens: [item] }, "fornecedor", {
    deliveryResponse: { id: "PED-000001", origem: "dispensa", status: "em aberto", versao: 2, data_entrega: "2099-01-01",
      desdobros: [17], descricao: "Pedido", comentarios: [], itens: [savedItem] }
  });
  let row = elements.get("deliveryItems").children[0];
  assert.equal(row.children[0].children[0].textContent, "2");
  assert.equal(row.children[1].children[0].textContent, "12");
  assert.equal(row.children[2].children[0].children[0].textContent, "Papel");
  const button = row.children[2].children[0].children[1];
  assert.equal(button["aria-describedby"], "deliveryItemDescription");
  button.getBoundingClientRect = () => ({ left: 20, bottom: 40 });
  button.closest = () => button;
  const detail = elements.get("deliveryItemDescription");
  detail.offsetWidth = 200;
  detail.offsetHeight = 100;
  const list = elements.get("deliveryItems");
  list.listeners.pointerover({ target: button });
  assert.equal(detail.hidden, false);
  assert.equal(detail.children[0].textContent, fullDescription);
  assert.equal(detail.children[1].textContent, "Pacote");
  assert.equal(detail.children[1].className, "requested-item-unit");
  list.listeners.pointerout({ target: button });
  assert.equal(detail.hidden, true);
  list.listeners.focusin({ target: button });
  assert.equal(detail.hidden, false);
  list.listeners.focusout({ target: button });
  assert.equal(detail.hidden, true);
  const form = elements.get("deliveryForm");
  await form.listeners.submit({ preventDefault() {}, currentTarget: form });
  row = elements.get("deliveryItems").children[0];
  assert.equal(row.children[2].children[0].children[1].dataset.description, fullDescription);
  assert.equal(row.children[2].children[0].children[1].dataset.unit, "Pacote");

  const page = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedido.html"), "utf8");
  assert.match(page, /<th>Lote<\/th><th>Item<\/th><th>Descrição do item<\/th><th>Qtd\. total<\/th><th>Qtd\. entregue<\/th>/);
  assert.match(page, /id="deliveryItemDescription" class="requested-item-detail" role="tooltip" hidden/);
});

test("entregas aceitam lote e item antigos e indicam valores ausentes", async () => {
  const base = { descricao: "<Produto>", quantidade: 1, quantidade_entregue: 0, valor_unitario: 1 };
  const { elements } = await setup({ status: "em aberto", itens: [
    { ...base, codigo: 1, lote: 3, numero: 4 },
    { ...base, codigo: 2 }
  ] }, "fornecedor");
  const [legacy, missing] = elements.get("deliveryItems").children;
  assert.equal(legacy.children[0].children[0].textContent, "3");
  assert.equal(legacy.children[1].children[0].textContent, "4");
  assert.equal(missing.children[0].children[0].textContent, "—");
  assert.equal(missing.children[1].children[0].textContent, "—");
  assert.equal(missing.children[2].children[0].children[0].textContent, "<Produto>");
  assert.equal(missing.children[2].children[0].children[1].dataset.description, "<Produto>");
});

test("entregas limitam o nome a 35 caracteres sem alterar a descrição completa", async () => {
  const names = ["A".repeat(35), "A".repeat(34) + "📦B"];
  const { elements } = await setup({ status: "em aberto", itens: names.map((descricao, index) => ({
    codigo: index + 1, descricao, quantidade: 1, quantidade_entregue: 0
  })) }, "fornecedor");
  const rows = elements.get("deliveryItems").children;
  assert.equal(rows[0].children[2].children[0].children[0].textContent, names[0]);
  assert.equal(rows[1].children[2].children[0].children[0].textContent, "A".repeat(34) + "📦...");
  assert.equal(rows[1].children[2].children[0].children[1].dataset.description, names[1]);
});

function addSupplier(elements, query) {
  const search = elements.get("formalizationSupplier");
  search.value = query;
  search.listeners.input();
  elements.get("formalizationSupplierResults").children[0].listeners.click();
}

function assign(elements, index, value) {
  const row = elements.get("exemptionItems").children[index];
  const group = elements.get("formalizationSuppliers").children.find((child) => child.dataset.supplierId === value);
  const transfer = { setData(type, data) { this.value = data; }, getData() { return this.value; } };
  row.listeners.dragstart({ dataTransfer: transfer });
  group.listeners.drop({ preventDefault() {}, dataTransfer: transfer });
}

function markFailed(elements, index, value = true) {
  const toggle = elements.get("exemptionItems").children[index].children[8].children[0].children[0];
  toggle.checked = value;
  toggle.listeners.change();
}

function documentNumber(elements, groupIndex, type, value) {
  const group = elements.get("formalizationSuppliers").children[groupIndex];
  const field = group.children.find((child) => child.className === "field" && child.children[0].textContent.includes(` ${type} `));
  const input = field.children[1];
  input.value = value;
  input.listeners.input();
}

test("distribuição mostra a quantidade de itens vinculados no singular e no plural", async () => {
  const { elements } = await setup({ itens: [
    { codigo: 1, itemType: "material", descricao: "Papel", quantidade: 1, valor_unitario: 3 },
    { codigo: 2, itemType: "material", descricao: "Caneta", quantidade: 1, valor_unitario: 3 }
  ] });
  addSupplier(elements, "Fornecedor A");
  const hint = () => elements.get("formalizationSuppliers").children[0].children[1].children[0].textContent;
  assert.equal(hint(), "0 itens vinculados. Solte itens aqui.");
  assign(elements, 0, "s1");
  assert.equal(hint(), "1 item vinculado. Solte itens aqui.");
  assign(elements, 1, "s1");
  assert.equal(hint(), "2 itens vinculados. Solte itens aqui.");
});

async function submitFormalization(elements) {
  const form = elements.get("formalizationForm");
  await form.listeners.submit({ preventDefault() {}, currentTarget: form });
}

test("distribuição agrupa itens por fornecedor e tipo e exige classificar todos", async () => {
  const { elements, calls } = await setup({
    desdobrosAF: [11], desdobrosOS: [22], itens: [
      { codigo: 1, itemType: "material", descricao: "Papel", quantidade: 2, valor_unitario: 3 },
      { codigo: 2, itemType: "material", descricao: "Caneta", quantidade: 1, valor_unitario: 10 },
      { codigo: 3, itemType: "material", descricao: "Lápis", quantidade: 1, valor_unitario: 2 },
      { codigo: 4, itemType: "servico", descricao: "Diária", quantidade: 1, valor_unitario: 10 },
      { codigo: 5, itemType: "material", descricao: "Mesa", quantidade: 1, valor_unitario: 15 }
    ]
  });
  addSupplier(elements, "fornecedor");
  addSupplier(elements, "acucar");
  assign(elements, 0, "s1");
  assign(elements, 1, "s1");
  assign(elements, 2, "s2");
  assign(elements, 3, "s2");
  await submitFormalization(elements);
  assert.match(elements.get("detailsError").textContent, /Distribua todos/);
  assert.equal(calls.length, 0);
  markFailed(elements, 4);
  const priceField = elements.get("exemptionItems").children[0].children[6].children[0];
  assert.equal(priceField.children[0].textContent, "R$");
  const price = priceField.children[1];
  price.value = "4";
  price.listeners.input();
  assert.equal(elements.get("exemptionItems").children[0].children[7].children[0].textContent, "8");
  documentNumber(elements, 0, "AF", "101");
  documentNumber(elements, 1, "AF", "102");
  documentNumber(elements, 1, "OS", "202");
  await submitFormalization(elements);
  assert.deepEqual(calls[0].formalizacoes.map(({ supplierId, numero, itens }) => [supplierId, numero, itens]), [
    ["s1", "101", [{ codigo: 1, preco: 4 }, { codigo: 2, preco: 10 }]],
    ["s2", "102", [{ codigo: 3, preco: 2 }]],
    ["s2", "202", [{ codigo: 4, preco: 10 }]]
  ]);
  assert.deepEqual(calls[0].fracassados, [5]);
  assert.equal(calls[0].encerrar, true);
});

test("distribuição exige despesa por item e agrupa documentos por desdobro", async () => {
  const options = { desdobrosAF: [11, 22], desdobros: [11, 22], itens: [
    { codigo: 1, itemType: "material", descricao: "Papel", quantidade: 1, valor_unitario: 3 },
    { codigo: 2, itemType: "material", descricao: "Caneta", quantidade: 1, valor_unitario: 4 },
    { codigo: 3, itemType: "material", descricao: "Mesa", quantidade: 1, valor_unitario: 5 }
  ] };
  const { elements, calls } = await setup(options);
  addSupplier(elements, "fornecedor");
  [0, 1, 2].forEach((index) => assign(elements, index, "s1"));
  await submitFormalization(elements);
  assert.match(elements.get("detailsError").textContent, /Selecione a despesa/);
  const choose = (index, value) => {
    const fields = elements.get("formalizationSuppliers").children[0].children.filter((child) =>
      child.className === "field formalization-expense");
    const select = fields[index].children[1];
    select.value = String(value);
    select.listeners.change();
  };
  choose(0, 11);
  choose(1, 22);
  choose(2, 11);
  const fields = elements.get("formalizationSuppliers").children[0].children.filter((child) =>
    child.className === "field formalization-number-compact");
  assert.equal(fields.length, 2);
  for (const [field, number] of fields.map((field, index) => [field, String(101 + index)])) {
    field.children[1].value = number;
    field.children[1].listeners.input();
  }
  await elements.get("saveFormalizationDraft").listeners.click();
  const draft = calls[0].rascunho;
  assert.deepEqual(draft.itens.map((item) => item.desdobro), [11, 22, 11]);
  const restored = await setup({ ...options, formalizacaoRascunho: draft });
  const restoredFields = restored.elements.get("formalizationSuppliers").children[0].children.filter((child) =>
    child.className === "field formalization-number-compact");
  assert.deepEqual(restoredFields.map((field) => field.children[1].value), ["101", "102"]);
  await submitFormalization(restored.elements);
  assert.deepEqual(restored.calls[0].formalizacoes.map(({ desdobro, numero, itens }) => [desdobro, numero, itens]), [
    [11, "101", [{ codigo: 1, preco: 3 }, { codigo: 3, preco: 5 }]],
    [22, "102", [{ codigo: 2, preco: 4 }]]
  ]);
});

test("rascunho restaura fornecedores, preços e fracassados e pode ser salvo novamente", async () => {
  const { elements, calls } = await setup({ formalizacaoRascunho: {
    itens: [{ codigo: 1, supplierId: "s1", preco: 8, fracassado: false }],
    documentos: [{ supplierId: "s1", tipo_documento: "AF", numero: "123" },
      { supplierId: "s1", tipo_documento: "OS", numero: "" }]
  } });
  assert.equal(elements.get("formalizationSuppliers").children[0].children[1].children[1].children[0].textContent, "Papel");
  assert.equal(elements.get("exemptionItems").children[0].children[6].children[0].children[1].value, "8.00");
  await elements.get("saveFormalizationDraft").listeners.click();
  assert.equal(calls[0].rascunho.documentos[0].numero, "123");
  assert.equal(calls[0].rascunho.itens[0].preco, 8);
  assert.equal(elements.get("detailsStatus").textContent, "Rascunho da distribuição salvo.");
});

test("arrastar item altera fornecedor, e atualizações não apagam dados", async () => {
  const { elements, events, suppliers } = await setup();
  addSupplier(elements, "fornecedor");
  const group = elements.get("formalizationSuppliers").children[0];
  group.listeners.drop({ preventDefault() {}, dataTransfer: { getData: () => "1" } });
  assert.equal(elements.get("formalizationSuppliers").children[0].children[1].children[1].children[0].textContent, "Papel");
  documentNumber(elements, 0, "AF", "42");
  await events.focus[0]();
  assert.equal(elements.get("formalizationSuppliers").children[0].children[2].children[1].value, "42");
  suppliers.shift();
  await events.focus[0]();
  assert.match(elements.get("detailsError").textContent, /não está mais disponível/);
  await submitFormalization(elements);
  assert.match(elements.get("detailsError").textContent, /não está mais disponível/);
});

test("item fracassado não pode ser arrastado; distribuição também funciona pelo teclado", async () => {
  const { elements } = await setup();
  addSupplier(elements, "fornecedor");
  markFailed(elements, 0);
  const failed = elements.get("exemptionItems").children[0];
  assert.notEqual(failed.draggable, true);
  elements.get("formalizationSuppliers").children[0].listeners.drop({
    preventDefault() {}, dataTransfer: { getData: () => "1" }
  });
  assert.equal(elements.get("formalizationSuppliers").children[0].children[1].children[1].children.length, 0);
  markFailed(elements, 0, false);
  const row = elements.get("exemptionItems").children[0];
  row.listeners.keydown({ target: row, key: "Enter", preventDefault() {} });
  elements.get("formalizationSuppliers").children[0].children[1].listeners.keydown({ key: "Enter", preventDefault() {} });
  assert.equal(elements.get("formalizationSuppliers").children[0].children[1].children[1].children[0].textContent, "Papel");
});

test("atalhos movem itens selecionados ou todos entre fornecedores sem incluir fracassados e formalizados", async () => {
  const { elements, calls } = await setup({ itens: [
    { codigo: 1, itemType: "material", descricao: "Papel", quantidade: 1, valor_unitario: 3 },
    { codigo: 2, itemType: "material", descricao: "Caneta", quantidade: 1, valor_unitario: 4 },
    { codigo: 3, itemType: "material", descricao: "Mesa", quantidade: 1, valor_unitario: 5 },
    { codigo: 4, itemType: "material", descricao: "Concluído", quantidade: 1, valor_unitario: 6, formalizacaoId: "PED-2" }
  ] });
  addSupplier(elements, "fornecedor");
  addSupplier(elements, "acucar");
  assign(elements, 1, "s1");
  markFailed(elements, 2);
  const select = (index) => elements.get("exemptionItems").children[index].children[2].children[0].children[2];
  assert.equal(select(2).disabled, true);
  assert.equal(select(3), undefined);
  select(0).checked = true;
  select(0).listeners.change();
  select(1).checked = true;
  select(1).listeners.change();
  const move = (supplierIndex, buttonIndex) =>
    elements.get("formalizationSuppliers").children[supplierIndex].children.at(-1).children[buttonIndex];
  move(1, 0).listeners.click();
  assert.equal(move(1, 0).disabled, true);
  assert.equal(select(0).checked, false);
  await elements.get("saveFormalizationDraft").listeners.click();
  assert.deepEqual(calls[0].rascunho.itens.map(({ codigo, supplierId, fracassado }) => [codigo, supplierId, fracassado]), [
    [1, "s2", false], [2, "s2", false], [3, "", true]
  ]);
  move(0, 1).listeners.click();
  documentNumber(elements, 0, "AF", "101");
  await submitFormalization(elements);
  assert.deepEqual(calls[1].formalizacoes.map(({ supplierId, itens }) => [supplierId, itens]), [
    ["s1", [{ codigo: 1, preco: 3 }, { codigo: 2, preco: 4 }]]
  ]);
  assert.deepEqual(calls[1].fracassados, [3]);
});

test("marcar item selecionado como fracassado o remove da seleção", async () => {
  const { elements } = await setup();
  addSupplier(elements, "fornecedor");
  const checkbox = elements.get("exemptionItems").children[0].children[2].children[0].children[2];
  checkbox.checked = true;
  checkbox.listeners.change();
  markFailed(elements, 0);
  const actions = elements.get("formalizationSuppliers").children[0].children.at(-1);
  assert.equal(actions.children[0].disabled, true);
  assert.equal(actions.children[1].disabled, true);
  markFailed(elements, 0, false);
  assert.equal(elements.get("exemptionItems").children[0].children[2].children[0].children[2].checked, false);
});

test("dispensa antiga exige desdobros e permite encerrar todos fracassados", async () => {
  const { elements, calls } = await setup({ desdobros: undefined });
  addSupplier(elements, "fornecedor");
  assign(elements, 0, "s1");
  documentNumber(elements, 0, "AF", "42");
  await submitFormalization(elements);
  assert.match(elements.get("detailsError").textContent, /desdobros em números inteiros positivos/);
  elements.get("formalizationAFDesdobro").value = "12";
  await submitFormalization(elements);
  assert.deepEqual(calls[0].formalizacoes[0].desdobros, [12]);
  const failed = await setup({ desdobros: undefined });
  markFailed(failed.elements, 0);
  await submitFormalization(failed.elements);
  assert.deepEqual(failed.calls[0].formalizacoes, []);
  assert.deepEqual(failed.calls[0].fracassados, [1]);
});

test("dispensa antiga permite distribuir desdobros informados na formalização", async () => {
  const { elements, calls } = await setup({ desdobros: undefined, itens: [
    { codigo: 1, itemType: "material", descricao: "Papel", quantidade: 1, valor_unitario: 3 },
    { codigo: 2, itemType: "material", descricao: "Caneta", quantidade: 1, valor_unitario: 4 }
  ] });
  addSupplier(elements, "fornecedor");
  assign(elements, 0, "s1");
  assign(elements, 1, "s1");
  elements.get("formalizationAFDesdobro").value = "11";
  elements.get("formalizationAFAddDesdobro").listeners.click();
  const additional = elements.get("formalizationAFAdditionalDesdobros");
  additional.children[0].children[0].value = "22";
  additional.listeners.change();
  let expenses = elements.get("formalizationSuppliers").children[0].children.filter((child) =>
    child.className === "field formalization-expense");
  expenses[0].children[1].value = "11";
  expenses[0].children[1].listeners.change();
  expenses = elements.get("formalizationSuppliers").children[0].children.filter((child) =>
    child.className === "field formalization-expense");
  expenses[1].children[1].value = "22";
  expenses[1].children[1].listeners.change();
  const fields = elements.get("formalizationSuppliers").children[0].children.filter((child) =>
    child.className === "field formalization-number-compact");
  fields.forEach((field, index) => {
    field.children[1].value = String(101 + index);
    field.children[1].listeners.input();
  });
  await submitFormalization(elements);
  assert.deepEqual(calls[0].formalizacoes.map((doc) => [doc.desdobro, doc.desdobros]), [[11, [11, 22]], [22, [11, 22]]]);
});

test("comprador edita o título compartilhado e abre a edição de AF/OS de dispensa finalizada", async () => {
  const { elements, calls } = await setup({
    dispensaId: "PED-PAI", identificado: true, tipo_documento: "AF", AF: "42", status: "concluido",
    titulo: "Título anterior"
  });
  const editLink = elements.get("editOrderLink");
  assert.equal(editLink.classList.contains("hidden"), false);
  assert.equal(editLink.href, "criar.html?id=PED-000001");
  const titleForm = elements.get("exemptionTitleForm");
  assert.equal(titleForm.classList.contains("hidden"), false);
  elements.get("exemptionTitle").value = "Título revisado";
  await titleForm.listeners.submit({ preventDefault() {} });
  assert.equal(calls[0].versao, 1);
  assert.equal(calls[0].titulo, "Título revisado");
  assert.equal(elements.get("exemptionTitle").value, "Título revisado");
});

test("detalhes omitem relações entre pedidos e mantêm espaçamento entre blocos", async () => {
  const { elements } = await setup({ origem: "pregao", pedidoPai: true, pedidoPaiId: "PED-000011" });
  const description = elements.get("orderDescription").textContent;
  assert.doesNotMatch(description, /Pedido pai|Sub-pedido|PED-000011/);
  assert.equal(elements.has("subOrdersSection"), false);

  const page = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedido.html"), "utf8");
  assert.match(page, /integrity="sha256-20nQCchB9co0qIjJZRGuk2\/Z9VM\+kNiyxNV1lvTlZBo="/);
  assert.doesNotMatch(page, /subOrdersSection|Sub-pedidos/);
  const styles = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");
  assert.match(styles, /#detailsContent\s*\{[^}]*gap:\s*16px/s);
});
