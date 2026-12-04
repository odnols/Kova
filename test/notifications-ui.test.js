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
