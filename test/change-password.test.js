"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function setup(hasToken = true, inRecoveryMode = false) {
  const elements = Object.fromEntries(["changePasswordForm", "changePasswordError", "changePasswordStatus", "changePasswordSubmit", "newPassword", "confirmPassword"]
    .map((id) => [id, { value: "", textContent: "", disabled: false }]));
  elements.changePasswordForm.addEventListener = (name, handler) => { elements.changePasswordForm.submit = handler; };
  elements.changePasswordForm.reset = () => { elements.newPassword.value = ""; elements.confirmPassword.value = ""; };
  const requests = [];
  const removed = [];
  let url;
  const values = hasToken
    ? { 
        kova_token: "session-token", 
        kova_must_change: "true",
        ...(inRecoveryMode ? { kova_recovery_mode: "true" } : {})
      }
    : {};
  const context = {
    location: { replace: (value) => { url = value; } },
    sessionStorage: {
      getItem: (key) => values[key] || null,
      removeItem: (key) => { removed.push(key); delete values[key]; }
    },
    document: { getElementById: (id) => elements[id] },
    window: { location: { replace: (value) => { url = value; } }, OrderData: { request: async (target, options) => {
      requests.push({ target, method: options.method, auth: options.auth, body: JSON.parse(options.body) });
      return { message: "Senha alterada." };
    } } }
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "change-password.js"), "utf8"), context);
  return { elements, requests, removed, getUrl: () => url };
}

test("troca obrigatória valida senha e envia a alteração autenticada", async () => {
  const { elements, requests, removed, getUrl } = setup();
  elements.newPassword.value = "SenhaNova1!";
  elements.confirmPassword.value = "SenhaDiferente1!";
  await elements.changePasswordForm.submit({ preventDefault() {} });
  assert.match(elements.changePasswordError.textContent, /não coincidem/);
  assert.equal(requests.length, 0);
  elements.newPassword.value = "semnumero!";
  elements.confirmPassword.value = "semnumero!";
  await elements.changePasswordForm.submit({ preventDefault() {} });
  assert.match(elements.changePasswordError.textContent, /letras, números e símbolos/);
  assert.equal(requests.length, 0);
  elements.newPassword.value = "SenhaNova1!";
  elements.confirmPassword.value = elements.newPassword.value;
  await elements.changePasswordForm.submit({ preventDefault() {} });
  assert.deepEqual(requests[0], {
    target: "/api/account/password", method: "POST", auth: true, body: { password: "SenhaNova1!" }
  });
  assert.deepEqual(removed, ["kova_must_change", "kova_recovery_mode"]);
  assert.equal(getUrl(), "../index.html");
  assert.equal(elements.newPassword.value, "");
});

test("em modo de recuperação, remove ambas as flags após salvar", async () => {
  const { elements, requests, removed, getUrl } = setup(true, true);
  elements.newPassword.value = "SenhaNova1!";
  elements.confirmPassword.value = "SenhaNova1!";
  await elements.changePasswordForm.submit({ preventDefault() {} });
  assert.deepEqual(requests[0], {
    target: "/api/account/password", method: "POST", auth: true, body: { password: "SenhaNova1!" }
  });
  assert.deepEqual(removed.sort(), ["kova_must_change", "kova_recovery_mode"].sort());
  assert.equal(getUrl(), "../index.html");
});

test("sem sessão, redireciona para entrar e não registra o formulário", () => {
  const { elements, requests, getUrl } = setup(false);
  assert.equal(getUrl(), "../index.html?login=1");
  assert.equal(elements.changePasswordForm.submit, undefined);
  assert.equal(requests.length, 0);
});
