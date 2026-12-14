"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

test("formata mensagens antigas de cancelamento sem alterar o histórico ou outras mensagens", () => {
  const document = { createElement: () => ({
    children: [], append(...children) { this.children.push(...children); },
    appendChild(child) { this.children.push(child); }, replaceChildren() { this.children = []; }
  }) };
  const window = {};
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "order-data.js"), "utf8"), { window, document });
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "comment-ui.js"), "utf8"), { window, document });
  const list = document.createElement("div");
  const old = "AF 3164 cancelado para 2026-12-11 por gustavo (Administrador).";
  const comments = [
    { tipo: "sistema", texto: old },
    { tipo: "sistema", texto: "OS 22 cancelado para 2026-01-01 por bia (Comprador)." },
    { tipo: "sistema", texto: "Data de cancelamento atualizada para 2026-12-12 por bia (Comprador)." },
    { tipo: "sistema", texto: "AF 3164 cancelado para 2026-02-30 por gustavo (Administrador)." },
    { texto: old }
  ].map((comment) => ({ data: "2026-12-14T12:00:00Z", ...comment }));
  window.CommentUI.render(list, comments, "");
  assert.deepEqual(list.children.map((entry) => entry.children[1].textContent), [
    "AF 3164 cancelada em 11 de dezembro de 2026 por gustavo (Administrador).",
    "OS 22 cancelada em 01 de janeiro de 2026 por bia (Comprador).",
    "Data de cancelamento atualizada para 12 de dezembro de 2026 por bia (Comprador).",
    comments[3].texto,
    old
  ]);
  assert.equal(comments[0].texto, old);
});
