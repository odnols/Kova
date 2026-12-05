(() => {
  "use strict";
  const root = new URL("../", document.currentScript.src);
  const nav = document.querySelector(".main-nav");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "nav-link nav-utility theme-toggle notification-trigger hidden";
  button.setAttribute("aria-label", "Notificações");
  button.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 4h16v16H4z"/><path d="M4 14h5l2 3h2l2-3h5"/></svg><span class="notification-badge hidden"></span>';
  nav.appendChild(button);
  const badge = button.querySelector(".notification-badge");
  const dialog = document.createElement("dialog");
  dialog.className = "dialog comments-drawer notification-drawer";
  dialog.setAttribute("aria-labelledby", "notificationsTitle");
  dialog.setAttribute("data-backdrop-close", "closeNotifications");
  dialog.innerHTML = '<div class="dialog-head"><h2 id="notificationsTitle">Notificações</h2><button id="closeNotifications" class="icon-btn" type="button" aria-label="Fechar notificações">×</button></div><p class="muted small">Passe o cursor ou use o teclado para marcar uma notificação como vista.</p><p id="notificationHint" class="muted small"></p><p id="notificationError" class="error" role="alert"></p><div id="notificationList" class="comments-list" aria-live="polite"></div>';
  document.body.appendChild(dialog);
  const list = dialog.querySelector("#notificationList");
  const error = dialog.querySelector("#notificationError");
  let unread = 0;
  let generation = 0;
  let loading = false;
  let refreshRequested = false;
  let renderRequested = false;
  let readRevision = 0;
  const pending = new Map();
  const setCount = (count) => {
    unread = count;
    badge.textContent = String(count);
    badge.classList.toggle("hidden", count === 0);
    button.setAttribute("aria-label", count ? `Notificações: ${count} não lidas` : "Notificações");
    button.title = "";
  };
  const markRead = (entry, link) => {
    if (entry.read) return Promise.resolve(true);
    if (pending.has(entry.id)) return pending.get(entry.id);
    const activeGeneration = generation;
    const promise = window.OrderData.request(`/api/orders/${encodeURIComponent(entry.orderId)}/notifications/${encodeURIComponent(entry.id)}/read`, {
      method: "POST", auth: true
    }).then(() => {
      if (activeGeneration !== generation) return false;
      entry.read = true;
      link.classList.remove("notification-unread");
      readRevision++;
      setCount(Math.max(0, unread - 1));
      error.textContent = "";
      return true;
    }).catch((failure) => {
      if (activeGeneration === generation) error.textContent = `Não foi possível marcar como vista: ${failure.message}`;
      return false;
    }).finally(() => pending.delete(entry.id));
    pending.set(entry.id, promise);
    return promise;
  };
  const render = (events) => {
    list.replaceChildren();
    if (!events.length) {
      const empty = document.createElement("p");
      empty.className = "comments-empty";
      empty.textContent = "Nenhuma notificação.";
      list.appendChild(empty);
      return;
    }
    events.forEach((entry) => {
      const link = document.createElement("a");
      link.className = `comment notification-entry${entry.read ? "" : " notification-unread"}`;
      const target = new URL("pages/pedidos/pedido.html", root);
      target.searchParams.set("id", entry.orderId);
      link.href = target.href;
      const title = document.createElement("strong");
      title.textContent = entry.orderLabel;
      const date = document.createElement("time");
      date.dateTime = entry.date;
      date.textContent = new Date(entry.date).toLocaleString("pt-BR");
      const text = document.createElement("p");
      text.textContent = entry.text;
      link.append(title, date, text);
      link.addEventListener("mouseenter", () => { void markRead(entry, link); });
      link.addEventListener("focus", () => { void markRead(entry, link); });
      link.addEventListener("click", async (event) => {
        if (entry.read) return;
        event.preventDefault();
        if (await markRead(entry, link)) location.href = link.href;
      });
      list.appendChild(link);
    });
  };
  const refresh = async (renderList = false) => {
    if (!sessionStorage.getItem("kova_token")) return;
    if (loading) {
      refreshRequested = true;
      renderRequested ||= renderList;
      return;
    }
    loading = true;
    const activeGeneration = generation;
    const activeRevision = readRevision;
    try {
      const result = await window.OrderData.request("/api/notifications", { auth: true });
      if (activeGeneration !== generation) return;
      if (activeRevision !== readRevision) {
        refreshRequested = true;
        renderRequested ||= renderList;
        return;
      }
      if (!result || !Number.isSafeInteger(result.unread) || result.unread < 0 || !Array.isArray(result.events)) {
        throw new Error("Resposta de notificações inválida.");
      }
      setCount(result.unread);
      if (renderList) {
        dialog.querySelector("#notificationHint").textContent = result.unread > result.events.filter((entry) => !entry.read).length
          ? "Há mais notificações não lidas. Feche e abra a caixa após visualizar as exibidas." : "";
        render(result.events);
      }
      error.textContent = "";
    } catch (failure) {
      if (activeGeneration === generation) {
        const message = `Não foi possível carregar as notificações: ${failure.message}`;
        error.textContent = message;
        setCount(0);
        button.title = message;
        if (renderList) {
          list.replaceChildren();
          const unavailable = document.createElement("p");
          unavailable.className = "comments-empty";
          unavailable.textContent = "Não foi possível carregar as notificações. Verifique a conexão e tente novamente.";
          list.appendChild(unavailable);
        }
      }
    } finally {
      loading = false;
      if (refreshRequested) {
        const shouldRender = renderRequested;
        refreshRequested = false;
        renderRequested = false;
        void refresh(shouldRender);
      }
    }
  };
  button.addEventListener("click", () => { dialog.showModal(); void refresh(true); });
  dialog.querySelector("#closeNotifications").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => { if (sessionStorage.getItem("kova_token")) void refresh(); });
  const updateAccess = () => {
    generation++;
    const allowed = Boolean(sessionStorage.getItem("kova_token"));
    button.classList.toggle("hidden", !allowed);
    if (!allowed) {
      if (dialog.open) dialog.close();
      list.replaceChildren();
      error.textContent = "";
      dialog.querySelector("#notificationHint").textContent = "";
      setCount(0);
    } else void refresh();
  };
  window.addEventListener("authchange", updateAccess);
  window.addEventListener("notificationchange", () => { if (!dialog.open) void refresh(); });
  window.addEventListener("focus", () => { if (!dialog.open) void refresh(); });
  setInterval(() => { if (!document.hidden && !dialog.open) void refresh(); }, 30000);
  updateAccess();
})();
