(() => {
  "use strict";
  const cache = new Map();
  const maps = new Map();
  let queue = Promise.resolve();
  let lastLookup = 0;
  const lookup = (query) => {
    if (cache.has(query)) return cache.get(query);
    const task = queue.then(async () => {
      await new Promise((resolve) => setTimeout(resolve, Math.max(0, lastLookup + 1100 - Date.now())));
      lastLookup = Date.now();
      const response = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1`);
      if (!response.ok) throw new Error(`Consulta de mapa indisponível (HTTP ${response.status}).`);
      const results = await response.json();
      const lat = Number(results[0]?.lat), lon = Number(results[0]?.lon);
      if (!results.length || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
        throw new Error("Endereço não encontrado no mapa.");
      }
      return [lat, lon];
    });
    queue = task.catch(() => {}); // The caller still receives the failure; keep later lookups runnable.
    cache.set(query, task);
    task.catch(() => cache.delete(query));
    return task;
  };
  const clear = (root) => {
    for (const [element, state] of maps) {
      if (root === element || root.contains(element)) {
        state.observer?.disconnect();
        state.map?.remove();
        maps.delete(element);
      }
    }
  };
  const render = (container, location, title = "Local de entrega", { eager = false } = {}) => {
    clear(container);
    container.replaceChildren();
    const heading = document.createElement("strong");
    heading.textContent = `${title}: ${location?.name || "não informado"}`;
    const status = document.createElement("p");
    status.className = "muted small";
    container.appendChild(heading);
    if (!location?.description) {
      container.appendChild(status);
      status.textContent = "Endereço não disponível para exibir o mapa.";
      return;
    }
    const addressLine = document.createElement("p");
    addressLine.className = "delivery-map-address muted small";
    addressLine.textContent = location.description;
    container.append(addressLine, status);
    const address = location.description.match(/^CEP:\s*([\d-]+),\s*Nº\s*(\d+)(?:\s*-\s*(.*))?$/i);
    const street = address?.[3]?.replace(/,\s*Complemento:\s*.*$/i, "");
    const query = address ? [street, address[2], address[1], "Brasil"].filter(Boolean).join(", ") : location.description;
    const canvas = document.createElement("div");
    canvas.className = "delivery-map-canvas";
    canvas.hidden = true;
    canvas.setAttribute("aria-label", `Mapa do ${title.toLocaleLowerCase("pt-BR")} ${location.name}`);
    container.appendChild(canvas);
    const state = {};
    maps.set(container, state);
    const load = async () => {
      state.observer?.disconnect();
      status.textContent = "Carregando mapa...";
      try {
        if (!window.L) throw new Error("Não foi possível carregar o mapa.");
        const point = await lookup(query);
        if (maps.get(container) !== state || !container.isConnected) return;
        canvas.hidden = false;
        state.map = window.L.map(canvas).setView(point, 18);
        window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "© OpenStreetMap contributors", maxZoom: 19
        }).addTo(state.map);
        window.L.marker(point).addTo(state.map);
        status.textContent = "";
      } catch (error) {
        if (maps.get(container) === state) status.textContent = error.message;
      }
    };
    if (!eager && "IntersectionObserver" in window) {
      state.observer = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) void load();
      }, { rootMargin: "150px" });
      state.observer.observe(container);
    } else void load();
  };
  window.DeliveryMap = Object.freeze({ render, clear });
})();
