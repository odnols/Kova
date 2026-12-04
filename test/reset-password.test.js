"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function setup(hash) {
  const elements = Object.fromEntries(["resetForm", "resetError", "resetStatus", "resetSubmit", "newPassword", "confirmPassword"]
    .map((id) => [id, { value: "", textContent: "", disabled: false }]));
  elements.resetForm.addEventListener = (name, handler) => { elements.resetForm.submit = handler; };
  elements.resetForm.reset = () => { elements.newPassword.value = ""; elements.confirmPassword.value = ""; };
  const requests = [];
  let url;
  const context = {
    URLSearchParams, location: { hash, pathname: "/pages/redefinir-senha.html" },
    history: { replaceState: (state, title, value) => { url = value; } },
    document: { getElementById: (id) => elements[id] },
    window: { OrderData: { request: async (target, options) => {
      requests.push({ target, body: JSON.parse(options.body) });
      return { message: "Senha redefinida." };
    } } }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "reset-password.js"), "utf8"), context);
  return { elements, requests, url };
}

test("redefinição remove token da URL e exige senhas coincidentes", async () => {
  const token = "a".repeat(64);
  const { elements, requests, url } = setup(`#token=${token}`);
  assert.equal(url, "/pages/redefinir-senha.html");
  elements.newPassword.value = "nova senha segura";
  elements.confirmPassword.value = "outra senha segura";
  await elements.resetForm.submit({ preventDefault() {} });
  assert.match(elements.resetError.textContent, /não coincidem/);
  assert.equal(requests.length, 0);
  elements.confirmPassword.value = elements.newPassword.value;
  await elements.resetForm.submit({ preventDefault() {} });
  assert.deepEqual(requests[0], { target: "/api/password-reset/confirm", body: { token, password: "nova senha segura" } });
  assert.equal(elements.resetStatus.textContent, "Senha redefinida.");
  assert.equal(elements.resetSubmit.disabled, true);
  assert.equal(elements.newPassword.value, "");
});

test("link inválido não permite enviar a redefinição", () => {
  const { elements, requests, url } = setup("#token=invalido");
  assert.equal(url, "/pages/redefinir-senha.html");
  assert.equal(elements.resetSubmit.disabled, true);
  assert.match(elements.resetError.textContent, /Link inválido/);
  assert.equal(requests.length, 0);
});
