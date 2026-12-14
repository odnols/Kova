"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function setup(reducedMotion = false, popover = false, random = Math.random) {
  const events = {};
  const documentEvents = {};
  const classes = new Set();
  const nav = {};
  const timers = [];
  let toast;
  const makeElement = () => {
    const elementClasses = new Set();
    const element = {
      id: "", className: "", style: {}, children: [], events: {}, textContent: "",
      classList: {
        add(name) { elementClasses.add(name); },
        remove(name) { elementClasses.delete(name); },
        contains(name) { return elementClasses.has(name); }
      },
      setAttribute(name, value) { this[name] = value; },
      appendChild(element) { this.children.push(element); },
      addEventListener(type, handler) { this.events[type] = handler; }
    };
    if (popover) {
      element.showPopover = () => { element.popoverVisible = true; };
      element.hidePopover = () => { element.popoverVisible = false; };
    }
    return element;
  };
  const bar = {
    offsetHeight: 70,
    children: [],
    classList: {
      remove(name) { classes.delete(name); },
      toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); }
    },
    before(element) { this.spacer = element; },
    appendChild(element) { this.children.push(element); },
    getBoundingClientRect() { return { bottom: classes.has("topbar-fixed") ? 54 : this.offsetHeight }; },
    querySelector(selector) { return selector === ".main-nav" ? nav : null; }
  };
  const document = {
    body: { appendChild(element) { toast = element; } },
    querySelector() { return bar; },
    getElementById() { return null; },
    addEventListener(type, handler) { documentEvents[type] = handler; },
    createElement() { return makeElement(); }
  };
  const window = {
    scrollY: 0,
    addEventListener(type, handler) { events[type] = handler; },
    matchMedia() { return { matches: reducedMotion }; },
    scrollTo(options) { this.scrollOptions = options; },
    setTimeout(callback, delay) { timers.push({ callback, delay }); return timers.length - 1; },
    clearTimeout(id) { if (timers[id]) timers[id].cancelled = true; }
  };
  let observer;
  class MutationObserver {
    constructor(callback) { observer = callback; }
    observe() {}
  }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "topbar.js"), "utf8"),
    { document, window, MutationObserver, Math: Object.assign(Object.create(Math), { random }) });
  return { bar, button: bar.children[0].children[0], toast, classes, events, documentEvents, timers, window, mutate: () => observer() };
}

test("fixa perto do fim da barra, preserva o espaço e retorna ao estado inicial", () => {
  const { bar, button, classes, events, window } = setup();
  assert.equal(bar.spacer.hidden, true);
  assert.equal(button.tabIndex, -1);
  window.scrollY = 57;
  events.scroll();
  assert.equal(classes.has("topbar-fixed"), false);
  window.scrollY = 58;
  events.scroll();
  assert.equal(classes.has("topbar-fixed"), true);
  assert.equal(bar.spacer.hidden, false);
  assert.equal(bar.spacer.style.height, "70px");
  assert.equal(button.tabIndex, 0);
  window.scrollY = 0;
  events.scroll();
  assert.equal(classes.has("topbar-fixed"), false);
  assert.equal(bar.spacer.hidden, true);
  assert.equal(button.tabIndex, -1);
});

test("recalcula a altura ao redimensionar e alterar a navegação", () => {
  const { bar, classes, events, window, mutate } = setup();
  window.scrollY = 90;
  events.scroll();
  bar.offsetHeight = 120;
  events.resize();
  assert.equal(bar.spacer.style.height, "120px");
  assert.equal(classes.has("topbar-fixed"), false);
  bar.offsetHeight = 80;
  mutate();
  assert.equal(bar.spacer.style.height, "80px");
  assert.equal(classes.has("topbar-fixed"), true);
});

test("volta ao topo respeitando movimento reduzido", () => {
  for (const reduced of [false, true]) {
    const { button, window } = setup(reduced);
    button.events.click();
    assert.equal(window.scrollOptions.top, 0);
    assert.equal(window.scrollOptions.behavior, reduced ? "auto" : "smooth");
  }
});

test("avisos temporários aparecem abaixo da barra e saem após alguns segundos", () => {
  const { events, classes, toast, timers, window } = setup();
  assert.equal(toast.style.top, "82px");
  window.showSystemToast("Outro aviso.", "error");
  assert.equal(toast.textContent, "Outro aviso.");
  assert.equal(toast.role, "alert");
  assert.equal(toast["aria-live"], "assertive");
  assert.equal(toast.style.top, "82px");
  assert.equal(toast.classList.contains("toast-error"), true);
  assert.equal(toast.classList.contains("show"), true);
  assert.equal(timers[0].delay, 3600);

  window.scrollY = 58;
  events.scroll();
  assert.equal(toast.style.top, "66px");
  timers[0].callback();
  assert.equal(toast.classList.contains("show"), false);

  const css = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");
  assert.match(css, /\.toast\s*\{[\s\S]*transform:\s*translate\(-50%, -8px\)/);
  assert.match(css, /\.toast\.show\s*\{[\s\S]*transform:\s*translate\(-50%, 0\)/);
  assert.match(css, /prefers-reduced-motion:\s*reduce[\s\S]*\.toast\s*\{[\s\S]*transition:\s*none/);
});

test("aviso fica acima de diálogos e notificações repetidas não prolongam a exibição", () => {
  const { toast, timers, window } = setup(false, true);
  window.showSystemToast("API em inicialização.", "error");
  assert.equal(toast.popover, "manual");
  assert.equal(toast.popoverVisible, true);
  window.showSystemToast("API em inicialização.", "error");
  assert.equal(timers.length, 1);
  timers[0].callback();
  timers[1].callback();
  assert.equal(toast.popoverVisible, false);
  window.showSystemToast("API em inicialização.", "error");
  assert.equal(toast.popoverVisible, true);
});

test("aviso de inicialização varia entre exibições sem reiniciar notificações repetidas", () => {
  let randomValue = 0;
  const { toast, timers, window } = setup(false, false, () => randomValue);
  window.showSystemToast("API em inicialização.", "error");
  const first = toast.textContent;
  randomValue = 0.99;
  window.showSystemToast("API em inicialização.", "error");
  assert.equal(toast.textContent, first);
  assert.equal(timers.length, 1);
  timers[0].callback();
  window.showSystemToast("API em inicialização.", "error");
  assert.notEqual(toast.textContent, first);
  assert.match(toast.textContent, /API/);
  assert.equal(toast.role, "alert");
  window.showSystemToast("Erro não relacionado.", "error");
  assert.equal(toast.textContent, "Erro não relacionado.");
});

test("clique fora fecha somente diálogos habilitados e respeita botões bloqueados", () => {
  const { documentEvents } = setup();
  let closed = 0;
  const button = { disabled: false, click() { closed++; } };
  const dialog = {
    open: true,
    matches(selector) { return selector === "dialog[data-backdrop-close]"; },
    getBoundingClientRect() { return { left: 100, right: 400, top: 100, bottom: 400 }; },
    getAttribute() { return "closeImport"; },
    querySelector(selector) { assert.equal(selector, "#closeImport"); return button; }
  };
  const outside = { target: dialog, button: 0, clientX: 50, clientY: 200 };
  const inside = { ...outside, clientX: 200 };
  documentEvents.pointerdown(inside);
  documentEvents.click(inside);
  assert.equal(closed, 0);
  documentEvents.pointerdown(inside);
  documentEvents.click(outside);
  assert.equal(closed, 0);
  documentEvents.pointerdown(outside);
  documentEvents.click(inside);
  assert.equal(closed, 0);
  button.disabled = true;
  documentEvents.pointerdown(outside);
  documentEvents.click(outside);
  assert.equal(closed, 0);
  button.disabled = false;
  documentEvents.pointerdown(outside);
  documentEvents.click(outside);
  assert.equal(closed, 1);
  documentEvents.pointerdown(outside);
  documentEvents.pointercancel();
  documentEvents.click(outside);
  assert.equal(closed, 1);
});

test("clique em campo de data editável abre o calendário nativo", () => {
  const { documentEvents } = setup();
  let opened = 0;
  const input = {
    matches: (selector) => selector === 'input[type="date"]:not(:disabled):not([readonly])',
    showPicker() { opened++; }
  };
  let prevented = false;
  const click = { target: input, button: 0, preventDefault() { prevented = true; } };
  documentEvents.click(click);
  assert.equal(opened, 1);
  assert.equal(prevented, true);
  documentEvents.click({ ...click, button: 2 });
  documentEvents.click({ ...click, defaultPrevented: true });
  documentEvents.click({ ...click, target: { matches: () => false, showPicker() { opened++; } } });
  documentEvents.click({ ...click, target: { matches: () => true } });
  assert.equal(opened, 1);
});

test("todas as páginas mantêm o símbolo como link para o início e o favicon azul", () => {
  const pages = [
    ["index.html", "index.html", "img/favicon.svg"],
    ["pages/alterar-senha.html", "../index.html", "../img/favicon.svg"],
    ["pages/redefinir-senha.html", "../index.html", "../img/favicon.svg"],
    ["pages/adm/cadastros.html", "../../index.html", "../../img/favicon.svg"],
    ["pages/pedidos/criar.html", "../../index.html", "../../img/favicon.svg"],
    ["pages/pedidos/entregas.html", "../../index.html", "../../img/favicon.svg"],
    ["pages/pedidos/pedido.html", "../../index.html", "../../img/favicon.svg"],
    ["pages/pedidos/pedidos.html", "../../index.html", "../../img/favicon.svg"],
    ["pages/pedidos/tabela.html", "../../index.html", "../../img/favicon.svg"]
  ];
  pages.forEach(([file, home, icon]) => {
    const html = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    const brand = html.match(/<a class="brand"[^>]*>.*?<\/a>/)?.[0];
    assert.ok(brand, file);
    assert.ok(brand.includes(`href="${home}"`), file);
    assert.ok(brand.includes('aria-label="Kovarex - Início"'), file);
    assert.match(brand, /<span class="brand-mark" aria-hidden="true">K<\/span><\/a>$/);
    assert.match(html, new RegExp(`<a class="nav-link home-nav-link" href="${home.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}">Início</a>`));
    assert.ok(html.includes(`rel="icon" type="image/svg+xml" href="${icon}"`), file);
  });
  const favicon = fs.readFileSync(path.join(__dirname, "..", "img", "favicon.svg"), "utf8");
  assert.match(favicon, /<rect[^>]*fill="#4169f5"/);
  assert.match(favicon, /fill="#fff"[^>]*>K<\/text>/);
});

test("atalho Início fica junto ao K e é ocultado em telas pequenas", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");
  assert.match(css, /\.main-nav\s+\.nav-admin-action\s*\{[^}]*border:\s*1px solid #ffffff24/s);
  assert.match(css, /\.brand-group\s*\{[^}]*display:\s*flex/s);
  assert.match(css, /@media\s*\(max-width:\s*760px\)[\s\S]*?\.home-nav-link\s*\{\s*display:\s*none/s);
  const primaryRule = css.match(/\.main-nav\s+\.nav-primary\s*\{([^}]*)\}/);
  assert.ok(primaryRule);
  const primaryOrder = Number(primaryRule[1].match(/\border:\s*(\d+)/)?.[1]);
  assert.ok(Number.isFinite(primaryOrder));
  const createRules = [...css.matchAll(/\.main-nav\s+\.nav-primary\.create-link\s*\{([^}]*)\}/g)];
  for (const rule of createRules) {
    const order = rule[1].match(/\border:\s*(\d+)/);
    if (order) assert.ok(Number(order[1]) <= primaryOrder);
  }
  assert.match(css, /\.main-nav\s+\.nav-table-link[\s\S]*?order:\s*21/);
  assert.match(css, /\.main-nav\s+\.nav-table-link[\s\S]*?#3d9b63/);
  const pages = [
    ["index.html", "pages/pedidos/criar.html", "pages/pedidos/pedidos.html", "pages/pedidos/tabela.html"],
    ["pages/adm/cadastros.html", "../pedidos/criar.html", "../pedidos/pedidos.html", "../pedidos/tabela.html"],
    ["pages/pedidos/criar.html", "criar.html", "pedidos.html", "tabela.html"],
    ["pages/pedidos/pedido.html", "criar.html", "pedidos.html", "tabela.html"],
    ["pages/pedidos/pedidos.html", "criar.html", "pedidos.html", "tabela.html"],
    ["pages/pedidos/tabela.html", "criar.html", "pedidos.html", "tabela.html"]
  ];
  pages.forEach(([file, createHref, ordersHref, tableHref]) => {
    const html = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    const nav = html.match(/<nav class="main-nav"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
    assert.ok(nav, file);
    const createPosition = nav.indexOf(`href="${createHref}"`);
    const ordersPosition = nav.indexOf(`href="${ordersHref}"`);
    const tablePosition = nav.indexOf(`href="${tableHref}"`);
    assert.ok(createPosition >= 0, file);
    assert.ok(ordersPosition > createPosition, file);
    assert.ok(tablePosition > ordersPosition, file);
    assert.match(nav.slice(createPosition), /Novo pedido<\/a>/);
    assert.match(nav.slice(ordersPosition), /Pedidos<\/a>/);
    assert.match(nav.slice(tablePosition), /Tabela<\/a>/);
    assert.doesNotMatch(nav, /Consultar pedidos/);
  });

});

test("detalhes do pedido identificam a seção Pedidos na navegação", () => {
  const html = fs.readFileSync(path.join(__dirname, "..", "pages", "pedidos", "pedido.html"), "utf8");
  const nav = html.match(/<nav class="main-nav"[^>]*>([\s\S]*?)<\/nav>/)[1];
  assert.match(nav, /<a\s+[^>]*href="pedidos\.html"[^>]*aria-current="location"/);
});
