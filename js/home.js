(() => {
  "use strict";
  const code = new URLSearchParams(location.search).get("code");
  if (code) {
    const login = new URLSearchParams(location.search).get("login") === "1" ? "&login=1" : "";
    location.replace(`pages/pedidos/pedidos.html?code=${encodeURIComponent(code)}${login}`);
    return;
  }
  if (sessionStorage.getItem("kova_token")) {
    document.getElementById("homeMessage").textContent = "Consulte e acompanhe os pedidos disponíveis para sua conta.";
    const action = document.getElementById("homeAction");
    action.textContent = "Consultar pedidos";
    action.href = "pages/pedidos/pedidos.html";
    delete action.dataset.login;
  }
  const panel = document.getElementById("homeTenders");
  const status = document.getElementById("homeTendersStatus");
  const list = document.getElementById("homeTendersList");
  const search = document.getElementById("homeTenderSearch");
  const filters = [
    { button: document.getElementById("homeTendersAll"), value: "all" },
    { button: document.getElementById("homeTendersSoon"), value: "soon" },
    { button: document.getElementById("homeTendersClosed"), value: "closed" }
  ];
  const dialog = document.getElementById("tenderItemsDialog");
  const itemsStatus = document.getElementById("tenderItemsStatus");
  const itemsList = document.getElementById("tenderItemsList");
  const hideItemDescription = window.OrderData.bindDescriptionTooltip(itemsList, document.getElementById("tenderItemDescription"));
  window.OrderData.bindSynchronizedScroll(itemsList, ".tender-items-group > .table-scroll");
  let sequence = 0;
  let itemsSequence = 0;
  let tenders = [];
  let today = "";
  let loading = false;
  let loadError = "";
  let currentFilter = "all";
  const expirationInfo = (today, expiresOn, fracassado = false) => {
    if (fracassado) return { label: "Fracassado", tone: "expired" };
    if (!expiresOn) return { label: "Data de expiração não informada", tone: "" };
    if (expiresOn <= today) return { label: "Expirado", tone: "expired" };
    const start = new Date(`${today}T00:00:00Z`);
    const end = new Date(`${expiresOn}T00:00:00Z`);
    const days = Math.round((end - start) / 86400000);
    if (!Number.isFinite(days)) return { label: "Data de expiração inválida", tone: "" };
    let months = (end.getUTCFullYear() - start.getUTCFullYear()) * 12 + end.getUTCMonth() - start.getUTCMonth();
    if (end.getUTCDate() < start.getUTCDate()) months--;
    const label = months > 0 ? `Expirando em ${months} ${months === 1 ? "mês" : "meses"}`
      : `Expirando em ${days} ${days === 1 ? "dia" : "dias"}`;
    const tone = months < 1 ? "overdue" : months <= 3 ? "warning" : "on-time";
    return { label, tone };
  };
  const makeElement = (tag, text, className) => {
    const element = document.createElement(tag);
    if (text !== undefined) element.textContent = text;
    if (className) element.className = className;
    return element;
  };
  const makeItemCell = (text, className = "") => {
    const cell = makeElement("td", undefined, className);
    cell.appendChild(makeElement("span", text, "tender-item-value"));
    return cell;
  };
  const shortItemDescription = (description) => {
    const characters = Array.from(String(description || "").replace(/\s+/g, " ").trim());
    return characters.length > 30 ? `${characters.slice(0, 30).join("")}...` : characters.join("") || "—";
  };
  const searchKey = (value) => String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
  const showItems = async (tender) => {
    const current = ++itemsSequence;
    hideItemDescription();
    document.getElementById("tenderItemsTitle").textContent = `Itens de ${tender.name}`;
    const tenderNumber = document.getElementById("tenderItemsNumber");
    tenderNumber.textContent = tender.number ? `Número: ${tender.number}` : "";
    tenderNumber.hidden = !tender.number;
    itemsList.replaceChildren();
    itemsStatus.textContent = "Carregando itens...";
    dialog.showModal();
    try {
      const result = await window.OrderData.request(`/api/tenders/${encodeURIComponent(tender.id)}/items`, { auth: true });
      if (current !== itemsSequence) return;
      if (!result || !Array.isArray(result.items)) throw new Error("A API retornou uma lista de itens inválida.");
      itemsStatus.textContent = result.items.length ? "" : "Nenhum item cadastrado neste pregão.";
      const groups = new Map();
      result.items.forEach((item) => {
        const key = item.supplierId || "";
        if (!groups.has(key)) groups.set(key, { name: key ? item.supplierName || "Fornecedor não informado" : "Itens desertos (sem fornecedor)", items: [] });
        groups.get(key).items.push(item);
      });
      if (groups.has("")) {
        const desert = groups.get("");
        groups.delete("");
        groups.set("", desert);
      }
      groups.forEach((group, supplierId) => {
        const section = makeElement("section", undefined, "tender-items-group");
        section.appendChild(makeElement("h3", group.name));
        const scroll = makeElement("div", undefined, "table-scroll");
        const table = makeElement("table", undefined, "items-table");
        const head = document.createElement("thead");
        const headRow = document.createElement("tr");
        ["Lote", "Item", "Descrição", "", "Unidade", "Quantidade licitada", "Valor unitário", "Valor total"].forEach((label, index) => {
          const heading = makeElement("th", label, index === 3 ? "tender-info-column" : index === 5 ? "tender-quantity-column" : "");
          if (index === 3) heading.setAttribute("aria-label", "Descrição completa");
          headRow.appendChild(heading);
        });
        head.appendChild(headRow);
        const body = document.createElement("tbody");
        group.items.forEach((item) => {
          const row = makeElement("tr", undefined, supplierId ? "" : "tender-desert");
          const price = typeof item.price === "number" && Number.isFinite(item.price) ? item.price : null;
          const quantity = typeof item.total === "number" && Number.isFinite(item.total) ? item.total : null;
          const values = [item.unit || "—",
            quantity === null ? "—" : quantity.toLocaleString("pt-BR", { maximumFractionDigits: 3 }),
            price === null ? "—" : window.OrderData.money(price),
            price === null || quantity === null ? "—" : window.OrderData.money(price * quantity)];
          row.appendChild(makeItemCell(String(item.lot ?? "—"), "tender-numeric-cell"));
          row.appendChild(makeItemCell(String(item.number ?? "—"), "tender-numeric-cell"));
          row.appendChild(makeItemCell(shortItemDescription(item.description), "tender-description-cell"));
          const infoCell = makeElement("td", undefined, "tender-info-column");
          const info = makeElement("button", undefined, "tender-description-info");
          info.type = "button";
          info.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/></svg>';
          info.dataset.description = item.fullDescription || item.description || "Descrição completa indisponível.";
          info.dataset.unit = item.unit || "";
          info.setAttribute("aria-label", `Descrição completa: ${info.dataset.description}`);
          info.setAttribute("aria-describedby", "tenderItemDescription");
          infoCell.appendChild(info);
          row.appendChild(infoCell);
          values.forEach((value, index) => row.appendChild(makeItemCell(value, index > 0 ? "tender-numeric-cell" : "tender-unit-cell")));
          body.appendChild(row);
        });
        table.append(head, body);
        scroll.appendChild(table);
        section.appendChild(scroll);
        if (supplierId) {
          const ataTotal = group.items.reduce((sum, item) => {
            const price = typeof item.price === "number" && Number.isFinite(item.price) ? item.price : 0;
            const quantity = typeof item.total === "number" && Number.isFinite(item.total) ? item.total : 0;
            return sum + price * quantity;
          }, 0);
          section.appendChild(makeElement("p", `Valor total da ATA: ${window.OrderData.money(ataTotal)}`, "tender-items-total"));
        }
        itemsList.appendChild(section);
      });
    } catch (error) {
      if (current === itemsSequence) itemsStatus.textContent = error.message || "Não foi possível carregar os itens.";
    }
  };
  const limitTenderRows = () => {
    if (loading || loadError) return;
    const cards = [...list.children];
    if (!cards.length) return;
    cards.forEach((card) => { card.hidden = false; });
    const positions = cards.map((card) => card.offsetTop);
    const rows = new Set();
    let visible = 0;
    cards.forEach((card, index) => {
      rows.add(positions[index]);
      card.hidden = rows.size > 2;
      if (!card.hidden) visible++;
    });
    status.textContent = visible < cards.length
      ? `Exibindo ${visible} de ${cards.length} pregões. Pesquise para encontrar os demais.`
      : "";
  };
  const renderTenders = () => {
    if (loading || loadError) return;
    const query = searchKey(search.value.trim());
    const filtered = tenders.filter((tender) => {
      const tone = expirationInfo(today, tender.expiresOn, tender.fracassado).tone;
      const matchesStatus = currentFilter === "closed" ? tone === "expired" :
        currentFilter === "soon" ? tone === "warning" || tone === "overdue" : tone !== "expired";
      return matchesStatus && [tender.name, tender.number].some((value) => searchKey(value).includes(query));
    });
    list.replaceChildren();
    status.textContent = !tenders.length ? "Nenhum pregão cadastrado." : !filtered.length ? "Nenhum pregão encontrado." : "";
    filtered.forEach((tender) => {
      const card = makeElement("article", undefined, "home-tender-card");
      const name = makeElement("strong", tender.name);
      name.title = tender.name;
      card.appendChild(name);
      if (tender.number) card.appendChild(makeElement("span", `Número: ${tender.number}`, "muted small"));
      
      const atas = Array.isArray(tender.atas) ? tender.atas : [];
      const today_date = new Date(`${today}T00:00:00Z`);
      const expiredAtas = atas.filter(ata => ata.expiresOn && ata.expiresOn <= today).length;
      const validAtas = atas.filter(ata => ata.expiresOn && ata.expiresOn > today);
      const latestAtaDate = validAtas.length > 0 
        ? validAtas.map(a => a.expiresOn).sort().reverse()[0]
        : tender.expiresOn;
      
      const expiration = expirationInfo(today, latestAtaDate, tender.fracassado);
      const expirationLabel = expiredAtas > 0 
        ? `${expiration.label} · ${expiredAtas} ${expiredAtas === 1 ? "ata expirada" : "atas expiradas"}`
        : expiration.label;
      card.appendChild(makeElement("span", `${expirationLabel}${tender.incompleta ? " · Aguardando limites" : ""}`,
        `deadline-pill${expiration.tone ? ` ${expiration.tone}` : ""}`));
      
      if (atas.length > 0) {
        card.appendChild(makeElement("span", `${atas.length} ${atas.length === 1 ? "ATA" : "ATAs"}`, "muted small"));
      }
      
      const actions = makeElement("div", undefined, "home-tender-actions");
      const itemsButton = makeElement("button", "📋 Ver itens", "btn btn-secondary btn-small");
      itemsButton.setAttribute("aria-label", "Ver itens");
      itemsButton.type = "button";
      itemsButton.addEventListener("click", () => showItems(tender));
      actions.appendChild(itemsButton);
      if (tender.canCreateOrders && expiration.tone !== "expired" && expiredAtas === 0) {
        const link = makeElement("a", "Iniciar pedido", "btn btn-primary btn-small");
        link.href = `pages/pedidos/criar.html?tender=${encodeURIComponent(tender.id)}`;
        actions.appendChild(link);
      } else {
        const unavailable = makeElement("span", "Indisponível para novos pedidos", "muted small");
        actions.appendChild(unavailable);
      }
      card.appendChild(actions);
      list.appendChild(card);
    });
    limitTenderRows();
  };
  const loadTenders = async () => {
    const current = ++sequence;
    const allowed = sessionStorage.getItem("kova_token") && ["solicitador", "comprador", "administrador"].includes(sessionStorage.getItem("kova_role"));
    panel.hidden = !allowed;
    list.replaceChildren();
    if (!allowed) {
      tenders = [];
      loading = false;
      loadError = "";
      itemsSequence++;
      itemsList.replaceChildren();
      if (dialog.open) dialog.close();
      return;
    }
    loading = true;
    loadError = "";
    status.textContent = "Carregando pregões...";
    try {
      const result = await window.OrderData.request("/api/tenders/summary", { auth: true });
      if (current !== sequence) return;
      if (!result || typeof result.today !== "string" || !Array.isArray(result.tenders)) throw new Error("A API retornou uma lista de pregões inválida.");
      tenders = result.tenders;
      today = result.today;
      loading = false;
      renderTenders();
    } catch (error) {
      if (current === sequence) {
        tenders = [];
        loading = false;
        loadError = error.message || "Não foi possível carregar os pregões.";
        status.textContent = "";
        if (typeof window.showSystemToast === "function") window.showSystemToast(loadError, "error");
        else status.textContent = loadError;
      }
    }
  };
  search.addEventListener("input", renderTenders);
  filters.forEach(({ button, value }) => button.addEventListener("click", () => {
    currentFilter = value;
    filters.forEach((filter) => {
      const active = filter.value === currentFilter;
      filter.button.classList.toggle("active", active);
      filter.button.setAttribute("aria-pressed", String(active));
    });
    renderTenders();
  }));
  window.addEventListener("resize", limitTenderRows);
  if (window.ResizeObserver) {
    let width = -1;
    new window.ResizeObserver((entries) => {
      if (entries[0].contentRect.width === width) return;
      width = entries[0].contentRect.width;
      limitTenderRows();
    }).observe(list);
  }
  document.getElementById("closeTenderItems").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => { itemsSequence++; hideItemDescription(); });
  window.addEventListener("authchange", loadTenders);
  window.addEventListener("catalogimport", loadTenders);
  window.addEventListener("focus", loadTenders);
  loadTenders();
})();
