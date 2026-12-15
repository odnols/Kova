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
  const notificationOrderLabel = (label) => {
    const match = /^(\d{4})-(AF|OS)-(\d+)$/i.exec(label);
    return match ? `${match[1].slice(2)} ${match[2].toUpperCase()} ${match[3].replace(/^0+(?=\d)/, "")}` : label;
  };
  const setCount = (count) => {
    unread = count;
    badge.textContent = String(count);
    badge.classList.toggle("hidden", count === 0);
    button.setAttribute("aria-label", count ? `🔔 Notificações: ${count} não lidas` : "🔔 Notificações");
    button.title = "";
  };
  const markRead = (entry, link) => {
    if (entry.read) return Promise.resolve(true);
    const key = `${entry.kind}:${entry.id}`;
    if (pending.has(key)) return pending.get(key);
    const activeGeneration = generation;
    const endpoint = entry.kind === "user"
      ? `/api/notifications/users/${encodeURIComponent(entry.id)}/read`
      : `/api/orders/${encodeURIComponent(entry.orderId)}/notifications/${encodeURIComponent(entry.id)}/read`;
    const promise = window.OrderData.request(endpoint, {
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
      if (activeGeneration === generation) error.textContent = `⛓️‍💥 Não foi possível marcar como vista: ${failure.message}`;
      return false;
    }).finally(() => { if (pending.get(key) === promise) pending.delete(key); });
    pending.set(key, promise);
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
      const target = new URL(entry.kind === "user" ? "pages/adm/cadastros.html" : "pages/pedidos/pedido.html", root);
      target.searchParams.set(entry.kind === "user" ? "tab" : "id", entry.kind === "user" ? "users" : entry.orderId);
      if (entry.kind === "user" && entry.type === "passwordReset") target.hash = "passwordResetRequestsPanel";
      link.href = target.href;
      const title = document.createElement("strong");
      title.textContent = entry.kind !== "user" ? notificationOrderLabel(entry.orderLabel)
        : entry.type === "passwordReset" ? "🔑 Solicitação de redefinição de senha" : "👤 Solicitação de cadastro";
      const date = document.createElement("time");
      date.dateTime = entry.date;
      date.textContent = new Date(entry.date).toLocaleString("pt-BR");
      const text = document.createElement("p");
      text.textContent = entry.kind === "user"
        ? entry.type === "passwordReset" ? `${entry.displayName} (@${entry.username}) solicitou redefinição de senha.`
          : `${entry.displayName} (@${entry.username}) · ${entry.role === "fornecedor" ? "Fornecedor" : "Solicitador"}`
        : entry.text;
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
      const role = sessionStorage.getItem("kova_role");
      const username = sessionStorage.getItem("kova_user");
      const requests = [window.OrderData.request("/api/notifications", { auth: true })];
      if (["comprador", "administrador"].includes(role)) {
        requests.push(window.OrderData.request("/api/notifications/users", { auth: true }));
      }
      const responses = await Promise.allSettled(requests);
      if (activeGeneration !== generation) return;
      if (activeRevision !== readRevision) {
        refreshRequested = true;
        renderRequested ||= renderList;
        return;
      }
      const events = [];
      let totalUnread = 0;
      const failures = [];
      responses.forEach((response, index) => {
        if (response.status === "rejected") {
          failures.push(response.reason.message);
          return;
        }
        const result = response.value;
        const entries = index === 0 ? result?.events : result?.notifications;
        if (!result || !Number.isSafeInteger(result.unread) || result.unread < 0 || !Array.isArray(entries) ||
            (index === 1 && !username)) {
          failures.push("⛓️‍💥 Resposta de notificações inválida.");
          return;
        }
        totalUnread += result.unread;
        events.push(...entries.map((entry) => index === 0 ? { ...entry, kind: "order" } : {
          ...entry, kind: "user", date: entry.createdAt, read: Array.isArray(entry.readBy) && entry.readBy.includes(username)
        }));
      });
      events.sort((a, b) => Number(a.read) - Number(b.read) || String(b.date).localeCompare(String(a.date)));
      setCount(totalUnread);
      const message = failures.length ? `🚫 Não foi possível carregar todas as notificações: ${failures.join(" ")}` : "";
      error.textContent = message;
      button.title = message;
      if (renderList) {
        dialog.querySelector("#notificationHint").textContent = totalUnread > events.filter((entry) => !entry.read).length
          ? "📫 Há mais notificações não lidas. Feche e abra a caixa após visualizar as exibidas." : "";
        render(events);
        if (!events.length && failures.length) {
          list.children[0].textContent = "🚫 Não foi possível carregar as notificações. Verifique a conexão e tente novamente.";
        }
      }
    } catch (failure) {
      if (activeGeneration === generation) {
        const message = `🚫 Não foi possível carregar as notificações: ${failure.message}`;
        error.textContent = message;
        setCount(0);
        button.title = message;
        if (renderList) {
          list.replaceChildren();
          const unavailable = document.createElement("p");
          unavailable.className = "comments-empty";
          unavailable.textContent = "🚫 Não foi possível carregar as notificações. Verifique a conexão e tente novamente.";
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
    pending.clear();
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
  window.addEventListener("userschange", () => { void refresh(dialog.open); });
  window.addEventListener("focus", () => { if (!dialog.open) void refresh(); });
  setInterval(() => { if (!document.hidden && !dialog.open) void refresh(); }, 30000);
  updateAccess();
})();
