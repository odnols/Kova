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
    this.attributes = {};
    this.classes = new Set();
    this.classList = {
      add: (name) => this.classes.add(name),
      remove: (name) => this.classes.delete(name),
      contains: (name) => this.classes.has(name),
      toggle: (name, force) => {
        const enabled = force === undefined ? !this.classes.has(name) : force;
        if (enabled) this.classes.add(name);
        else this.classes.delete(name);
        return enabled;
      }
    };
    this.textContent = "";
    this.hidden = false;
    this.open = false;
  }
  set className(value) {
    this.classes = new Set(value.split(/\s+/).filter(Boolean));
  }
  get className() { return [...this.classes].join(" "); }
  set innerHTML(value) { this._innerHTML = value; }
  get innerHTML() { return this._innerHTML || ""; }
  appendChild(child) { this.children.push(child); return child; }
  append(...children) { children.forEach((child) => this.appendChild(child)); }
  replaceChildren(...children) { this.children = children; }
  addEventListener(type, callback) { this.listeners[type] = callback; }
  setAttribute(name, value) { this.attributes[name] = value; }
  querySelector(selector) {
    if (selector === ".notification-badge") return this.badge;
    if (selector === "#notificationList") return this.list;
    if (selector === "#notificationError") return this.error;
    if (selector === "#notificationHint") return this.hint;
    if (selector === "#closeNotifications") return this.closeButton;
    return null;
  }
  showModal() { this.open = true; }
  close() { this.open = false; }
}

test("falhas de conexão limpam a contagem e mostram erro em vez de notificação fantasma", async () => {
  const nav = new Element("nav");
  const body = new Element("body");
  const badge = new Element("span");
  const list = new Element("div");
  const error = new Element("p");
  const hint = new Element("p");
  const closeButton = new Element("button");
  const document = {
    currentScript: { src: "http://localhost:8765/js/notifications-ui.js" },
    hidden: false,
    body,
    querySelector: () => nav,
    createElement(tag) {
      return new Element(tag);
    }
  };
  const dialogFactory = document.createElement;
  document.createElement = (tag) => {
    const element = dialogFactory(tag);
    if (tag === "button" && !element.badge) element.badge = badge;
    if (tag === "dialog") Object.assign(element, { list, error, hint, closeButton });
    return element;
  };
  const tokenStore = new Map([["kova_token", "token"]]);
  const sessionStorage = { getItem: (key) => tokenStore.get(key) || null };
  const outcomes = [
    { unread: 0, events: [] },
    new Error("API indisponível"),
    { unread: 1, events: [{ id: "event1", orderId: "PED-1", orderLabel: "PED-1", text: "Nota nova",
      date: "2026-12-04T12:00:00.000Z", read: false }] },
    new Error("API indisponível"),
    new Error("API indisponível")
  ];
  const window = {
    addEventListener() {},
    OrderData: {
      async request() {
        const outcome = outcomes.shift();
        if (outcome instanceof Error) throw outcome;
        return outcome;
      }
    }
  };
  let interval;
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "notifications-ui.js"), "utf8"), {
    document, window, sessionStorage, URL, setInterval: (callback) => { interval = callback; }
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(badge.textContent, "0");
  interval();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(badge.textContent, "0");
  assert.equal(badge.classList.contains("hidden"), true);

  interval();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(badge.textContent, "1");
  interval();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(badge.textContent, "0");
  assert.equal(badge.classList.contains("hidden"), true);
  assert.match(nav.children[0].title, /API indisponível/);

  nav.children[0].listeners.click();
  await new Promise((resolve) => setImmediate(resolve));
  assert.match(list.children[0].textContent, /Não foi possível carregar as notificações/);
  assert.match(error.textContent, /API indisponível/);
});

test("solicitações aparecem junto a eventos de pedidos e são marcadas como lidas individualmente", async () => {
  const nav = new Element("nav");
  const badge = new Element("span");
  const list = new Element("div");
  const error = new Element("p");
  const hint = new Element("p");
  const closeButton = new Element("button");
  const events = {};
  const calls = [];
  let userLoadFailure = false;
  const userNotification = { id: "new-1", username: "novo", displayName: "Novo usuário", role: "solicitador",
    createdAt: "2026-12-05T12:00:00.000Z", readBy: [] };
  const document = {
    currentScript: { src: "http://localhost:8765/js/notifications-ui.js" },
    hidden: false, body: new Element("body"), querySelector: () => nav,
    createElement(tag) {
      const element = new Element(tag);
      if (tag === "button") element.badge = badge;
      if (tag === "dialog") Object.assign(element, { list, error, hint, closeButton });
      return element;
    }
  };
  const values = { kova_token: "token", kova_role: "comprador", kova_user: "bia" };
  const sessionStorage = { getItem: (key) => values[key] || null };
  const window = {
    addEventListener(type, callback) { events[type] = callback; },
    OrderData: { async request(url) {
      calls.push(url);
      if (url === "/api/notifications") return { unread: 1, events: [
        { id: "event1", orderId: "PED-1", orderLabel: "2026-AF-5172", text: "Nota nova", date: "2026-12-04T12:00:00.000Z", read: false },
        { id: "event2", orderId: "PED-2", orderLabel: "2027-OS-0042", text: "OS", date: "2026-12-03T12:00:00.000Z", read: true },
        { id: "event3", orderId: "PED-3", orderLabel: "PED-3", text: "Pedido", date: "2026-12-02T12:00:00.000Z", read: true }
      ] };
      if (url === "/api/notifications/users") {
        if (userLoadFailure) throw new Error("Cadastros indisponíveis");
        return { unread: userNotification.readBy.length ? 0 : 1, notifications: [userNotification] };
      }
      if (url === "/api/notifications/users/new-1/read") { userNotification.readBy.push("bia"); return; }
      throw new Error("Rota inesperada");
    } }
  };
  const location = { href: "" };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "notifications-ui.js"), "utf8"), {
    document, window, sessionStorage, location, URL, setInterval() {}
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(badge.textContent, "2");
  nav.children[0].listeners.click();
  await new Promise((resolve) => setImmediate(resolve));
  const orderLinks = list.children.filter((entry) => entry.href && entry.href.includes("pedido.html"));
  assert.deepEqual(orderLinks.map((entry) => entry.children[0].textContent), ["26 AF 5172", "27 OS 42", "PED-3"]);
  assert.match(orderLinks[0].href, /pedido\.html\?id=PED-1$/);
  const userLink = list.children.find((entry) => entry.href.includes("cadastros.html"));
  assert.match(userLink.href, /cadastros\.html\?tab=users$/);
  assert.match(userLink.children[2].textContent, /Novo usuário/);
  let prevented = false;
  await userLink.listeners.click({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(location.href, userLink.href);
  assert.equal(badge.textContent, "1");
  assert.ok(calls.includes("/api/notifications/users/new-1/read"));
  assert.equal(userLink.classList.contains("notification-unread"), false);
  assert.equal(error.textContent, "");
  assert.ok(events.userschange);
  userLoadFailure = true;
  events.userschange();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(badge.textContent, "1");
  assert.match(error.textContent, /Cadastros indisponíveis/);
  assert.ok(list.children.some((entry) => entry.href && entry.href.includes("pedido.html")));
});

test("fornecedor não consulta notificações administrativas", async () => {
  const nav = new Element("nav");
  const calls = [];
  const document = {
    currentScript: { src: "http://localhost:8765/js/notifications-ui.js" }, hidden: false,
    body: new Element("body"), querySelector: () => nav,
    createElement(tag) {
      const element = new Element(tag);
      if (tag === "button") element.badge = new Element();
      if (tag === "dialog") Object.assign(element, { list: new Element(), error: new Element(),
        hint: new Element(), closeButton: new Element() });
      return element;
    }
  };
  const window = { addEventListener() {}, OrderData: { async request(url) {
    calls.push(url);
    return { unread: 0, events: [] };
  } } };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "..", "js", "notifications-ui.js"), "utf8"), {
    document, window, URL, setInterval() {},
    sessionStorage: { getItem: (key) => ({ kova_token: "token", kova_role: "fornecedor" })[key] || null }
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, ["/api/notifications"]);
});
