"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function setup(reducedMotion = false, withImport = false) {
  const events = {};
  const classes = new Set();
  const importClasses = new Set(["nav-link", "nav-import-action", "theme-toggle", "hidden"]);
  const importButton = withImport ? {
    classList: {
      add(name) { importClasses.add(name); },
      remove(name) { importClasses.delete(name); },
      contains(name) { return importClasses.has(name); }
    },
    tabIndex: 0
  } : null;
  const nav = { querySelector(selector) { return selector === ".nav-import-action" ? importButton : null; } };
  const bar = {
    offsetHeight: 70,
    children: [],
    classList: {
      remove(name) { classes.delete(name); },
      toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); }
    },
    before(element) { this.spacer = element; },
    appendChild(element) { this.children.push(element); },
    querySelector(selector) { return selector === ".main-nav" ? nav : null; }
  };
  const document = {
    querySelector() { return bar; },
    createElement() {
      return {
        style: {}, children: [], events: {},
        setAttribute() {},
        appendChild(element) { this.children.push(element); },
        addEventListener(type, handler) { this.events[type] = handler; }
      };
    }
  };
  const window = {
    scrollY: 0,
    addEventListener(type, handler) { events[type] = handler; },
    matchMedia() { return { matches: reducedMotion }; },
    scrollTo(options) { this.scrollOptions = options; }
  };
  let observer;
  class MutationObserver {
    constructor(callback) { observer = callback; }
    observe() {}
  }
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "topbar.js"), "utf8"),
    { document, window, MutationObserver });
  return { bar, button: bar.children[0].children[bar.children[0].children.length - 1], importButton, importClasses,
    classes, events, window, mutate: () => observer() };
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

test("importações acompanha o botão de topo no menu fixo", () => {
  const { bar, importButton, importClasses, events, window } = setup(false, true);
  const tab = bar.children[0];
  assert.equal(tab.children[0], importButton);
  assert.equal(importClasses.has("nav-link"), false);
  assert.equal(importClasses.has("topbar-import-action"), true);
  assert.equal(importButton.tabIndex, -1);
  window.scrollY = 58;
  events.scroll();
  assert.equal(importButton.tabIndex, 0);
});

test("todas as páginas mantêm o símbolo azul como link para o início e o PNG como ícone", () => {
  const pages = [
    ["index.html", "index.html", "img/logo.png"],
    ["pages/adm/cadastros.html", "../../index.html", "../../img/logo.png"],
    ["pages/pedidos/criar.html", "../../index.html", "../../img/logo.png"],
    ["pages/pedidos/pedido.html", "../../index.html", "../../img/logo.png"],
    ["pages/pedidos/pedidos.html", "../../index.html", "../../img/logo.png"],
    ["pages/redefinir-senha.html", "../index.html", "../img/logo.png"]
  ];
  pages.forEach(([file, home, icon]) => {
    const html = fs.readFileSync(path.join(__dirname, "..", file), "utf8");
    const brand = html.match(/<a class="brand"[^>]*>.*?<\/a>/)?.[0];
    assert.ok(brand, file);
    assert.ok(brand.includes(`href="${home}"`), file);
    assert.ok(brand.includes('aria-label="Kovarex - Início"'), file);
    assert.match(brand, /<span class="brand-mark" aria-hidden="true">K<\/span><\/a>$/);
    assert.ok(html.includes(`rel="icon" type="image/png" href="${icon}"`), file);
  });
});
