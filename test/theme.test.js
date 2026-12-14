"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("ícone de tema mantém identificação acessível e alterna a preferência", () => {
  const root = { dataset: {} };
  const stored = {};
  const button = {
    attributes: {},
    setAttribute(name, value) { this.attributes[name] = value; },
    addEventListener(name, callback) { this[name] = callback; }
  };
  const document = {
    documentElement: root,
    readyState: "complete",
    querySelector() { return { appendChild() {} }; },
    createElement() { return button; }
  };
  const localStorage = {
    getItem(key) { return stored[key]; },
    setItem(key, value) { stored[key] = value; }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "theme.js"), "utf8"), { document, localStorage });
  assert.equal(button.attributes["aria-label"], "Modo escuro");
  assert.equal(button.attributes["aria-pressed"], "false");
  assert.equal(button.title, "Ativar modo escuro");
  const lightIcon = button.innerHTML;
  assert.match(lightIcon, /<svg/);
  button.click();
  assert.equal(root.dataset.theme, "dark");
  assert.equal(stored.kova_theme, "dark");
  assert.equal(button.attributes["aria-pressed"], "true");
  assert.equal(button.title, "Ativar modo claro");
  assert.notEqual(button.innerHTML, lightIcon);
  button.click();
  assert.equal(root.dataset.theme, "light");
  assert.equal(stored.kova_theme, "light");
  assert.equal(button.attributes["aria-pressed"], "false");
});

test("botões secundários têm fundo distinto no tema claro e preservam o tema escuro", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");
  assert.match(css, /\.btn-secondary\s*\{[^}]*background:\s*#d7dfe6/);
  assert.match(css, /:root:not\(\[data-theme="dark"\]\) \.btn-secondary:not\(\.btn-danger\):not\(\[aria-current="page"\]\):hover:not\(:disabled\)\s*\{[^}]*background:\s*#c8d3dd/);
  assert.match(css, /\.share-code\s*\{[^}]*background:\s*#d7dfe6/);
  assert.match(css, /\[data-theme="dark"\] \.btn-secondary,[\s\S]*?background:\s*#2a3950/);
  assert.match(css, /\[data-theme="dark"\] \.share-code\s*\{[^}]*background:\s*#263f5a/);
});

test("guias inativas e importações em cadastros mantêm suas cores nos dois temas", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");
  assert.match(css, /:root:not\(\[data-theme="dark"\]\) \.admin-tabs \[data-tab\]:not\(\[aria-current="page"\]\)\s*\{[^}]*background:\s*#d7dfe6/);
  assert.match(css, /\.admin-search-toolbar \.admin-import-action\s*\{[^}]*background:\s*#fff3dc/);
  assert.match(css, /\.admin-tabs \[data-tab\]\[aria-current="page"\]\s*\{[^}]*background:\s*var\(--blue\)/);
  assert.match(css, /\[data-theme="dark"\] \.admin-search-toolbar \.admin-import-action\s*\{[^}]*background:\s*#3b3426/);
});

test("alternador e campos de coleta usam fundo escuro no tema noturno", () => {
  const css = fs.readFileSync(path.join(__dirname, "..", "css", "style.css"), "utf8");
  assert.match(css, /\[data-theme="dark"\] \.pickup-toggle,\s*\[data-theme="dark"\] \.pickup-location-fields\s*\{[^}]*background:\s*#26354a;[^}]*border-color:\s*#40506a/s);
  assert.match(css, /\[data-theme="dark"\] #pickupPreviewButton\s*\{[^}]*background:\s*#415775;[^}]*border:\s*1px solid #7185a3;[^}]*color:\s*#f1f5fc/s);
});
