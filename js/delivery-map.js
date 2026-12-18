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
      const controller = new AbortController();
      let timeout;
      let results;
      try {
        results = await Promise.race([
          (async () => {
            const response = await fetch(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1&countrycodes=br&accept-language=pt-BR&addressdetails=1`,
              { signal: controller.signal });
            if (!response.ok) throw new Error(`Consulta de mapa indisponível (HTTP ${response.status}).`);
            return response.json();
          })(),
          new Promise((resolve, reject) => {
            timeout = setTimeout(() => {
              reject(new Error("A consulta do mapa demorou demais. Tente novamente."));
              controller.abort();
            }, 10000);
          })
        ]);
      } finally { clearTimeout(timeout); }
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

  const lookupStructured = async ({ cep, number, street, city, state }) => {
    const cacheKey = `structured:${cep}:${number}:${street}:${city}:${state}`;
    if (cache.has(cacheKey)) return cache.get(cacheKey);
    const task = queue.then(async () => {
      await new Promise((resolve) => setTimeout(resolve, Math.max(0, lastLookup + 1100 - Date.now())));
      lastLookup = Date.now();
      const params = new URLSearchParams({
        street: `${number} ${street}`,
        postalcode: cep,
        city: city || "",
        state: state || "São Paulo",
        country: "Brasil",
        countrycodes: "br",
        format: "jsonv2",
        addressdetails: "1",
        limit: "10",
        "accept-language": "pt-BR"
      });
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error(`Consulta de mapa indisponível (HTTP ${response.status}).`);
        const results = await response.json();
        // Nunca posiciona no centro da rua/CEP: exige correspondência do número predial.
        const exact = results.find((item) => String(item.address?.house_number || "").trim().toLocaleLowerCase("pt-BR") === String(number).trim().toLocaleLowerCase("pt-BR"));
        if (!exact) throw new Error(`O endereço exato não foi encontrado no OpenStreetMap, em caso de dúvida, verifique o Street View.`);
        const lat = Number(exact.lat), lon = Number(exact.lon);
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) throw new Error("Coordenadas inválidas retornadas pelo mapa.");
        return [lat, lon];
      } finally { clearTimeout(timeout); }
    });
    queue = task.catch(() => {});
    cache.set(cacheKey, task);
    task.catch(() => cache.delete(cacheKey));
    return task;
  };
  const lookupCep = async (cep) => {
    const cleanCep = String(cep || "").replace(/\D/g, "");
    if (!/^\d{8}$/.test(cleanCep)) throw new Error("CEP inválido para consulta do endereço.");
    const response = await fetch(`https://viacep.com.br/ws/${cleanCep}/json/`);
    if (!response.ok) throw new Error("Não foi possível consultar os dados do CEP.");
    const data = await response.json();
    if (data.erro || !data.logradouro || !data.localidade) throw new Error("O CEP não retornou logradouro e município suficientes para localizar o imóvel.");
    return data;
  };

  const lookupPhoton = async (query) => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=1&lang=pt`, {
        signal: controller.signal
      });
      if (!response.ok) throw new Error(`Consulta alternativa do mapa indisponível (HTTP ${response.status}).`);
      const data = await response.json();
      const feature = data.features?.[0];
      const coordinates = feature?.geometry?.coordinates;
      const country = feature?.properties?.countrycode;
      if (!Array.isArray(coordinates) || coordinates.length < 2 || (country && country.toUpperCase() !== "BR")) {
        throw new Error("Endereço não encontrado no mapa.");
      }
      const lon = Number(coordinates[0]);
      const lat = Number(coordinates[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
        throw new Error("Coordenadas inválidas retornadas pelo serviço de mapa.");
      }
      return [lat, lon];
    } finally {
      clearTimeout(timeout);
    }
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
  const render = (container, location, title = "Local de entrega", { eager = false, onStatus } = {}) => {
    clear(container);
    container.replaceChildren();
    const heading = document.createElement("strong");
    heading.textContent = `${title}: ${location?.name || "Não informado"}`;
    const status = document.createElement("p");
    status.className = "muted small";
    const setStatus = (message) => {
      status.textContent = message;
      if (onStatus) onStatus(message);
    };
    container.appendChild(heading);
    if (!location?.description) {
      container.appendChild(status);
      setStatus("Endereço não disponível para exibir o mapa.");
      return;
    }
    const addressLine = document.createElement("p");
    addressLine.className = "delivery-map-address muted small";
    addressLine.textContent = window.OrderData?.formatDeliveryAddress?.(location.description) || location.description;
    container.append(addressLine, status);
    // Interpreta CEP, número e endereço sem perder bairro/município/UF.
    const addressMatch = location.description.match(/^CEP:\s*([\d-]+),\s*Nº\s*(\d+)(?:\s*-\s*(.*))?$/i);
    const addressText = addressMatch?.[3]?.replace(/,\s*Complemento:\s*.*$/i, "").trim();
    const cep = addressMatch?.[1]?.replace(/\D/g, "");
    const number = addressMatch?.[2];
    const queries = addressMatch
      ? [...new Set([
          // Prioriza logradouro + número + bairro/cidade presentes no cadastro.
          [addressText, number, "Brasil"],
          [addressText, "Brasil"],
          // O CEP pode identificar o logradouro mesmo quando o nome não é indexado.
          [cep, number, addressText, "Brasil"],
          [cep, addressText, "Brasil"],
          [cep, "Brasil"]
        ].map((parts) => parts.filter(Boolean).join(", ")))]
      : [...new Set([location.description, `${location.description}, Brasil`])];
    const canvas = document.createElement("div");
    canvas.className = "delivery-map-canvas";
    canvas.hidden = true;
    canvas.setAttribute("aria-label", `Mapa do ${title.toLocaleLowerCase("pt-BR")} ${location.name}`);
    const streetViewLink = document.createElement("a");
    streetViewLink.className = "delivery-map-streetview";
    streetViewLink.textContent = "🔗 Ver no Street View";
    streetViewLink.target = "_blank";
    streetViewLink.rel = "noopener noreferrer";
    streetViewLink.setAttribute("aria-label", "Abrir esta localização no Google Maps em uma nova aba");
    // O link fica disponível mesmo quando a consulta ou os tiles do OpenStreetMap falham.
    // Até obter coordenadas, abre a pesquisa do endereço no Google Maps.
    streetViewLink.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location.description)}`;
    streetViewLink.hidden = false;
    container.append(canvas, streetViewLink);
    const state = {};
    maps.set(container, state);
    const load = async () => {
      state.observer?.disconnect();
      setStatus("Carregando mapa...");
      try {
        if (!window.L) throw new Error("Não foi possível carregar o mapa.");
        let point = null;
        let lastError = null;
        if (addressMatch && cep && number) {
          // Para endereços com CEP e número, resolve primeiro o logradouro pelo CEP
          // e consulta o número predial de forma estruturada. Não aceita centroide de rua/CEP.
          try {
            const cepData = await lookupCep(cep);
            point = await lookupStructured({
              cep: cepData.cep || cep,
              number,
              street: cepData.logradouro,
              city: cepData.localidade,
              state: cepData.uf
            });
          } catch (error) { lastError = error; }
          if (!point) {
            // Se o serviço postal não fornecer o logradouro, tenta o texto cadastrado,
            // ainda exigindo que o resultado do OSM contenha exatamente o número.
            const street = (addressText || "").split(/,| - /)[0].trim();
            if (street && !/^complemento:/i.test(street)) {
              try {
                const cepData = await lookupCep(cep);
                point = await lookupStructured({ cep, number, street, city: cepData.localidade, state: cepData.uf });
              } catch (error) { lastError = error; }
            }
          }
        } else {
          for (const candidate of queries) {
            try { point = await lookup(candidate); break; }
            catch (error) { lastError = error; }
          }
          if (!point) {
            for (const candidate of queries.slice(0, 3)) {
              try { point = await lookupPhoton(candidate); break; }
              catch (error) { lastError = error; }
            }
          }
        }
        if (!point) throw lastError || new Error("Endereço não encontrado no mapa.");
        if (maps.get(container) !== state || !container.isConnected) return;
        canvas.hidden = false;
        state.map = window.L.map(canvas).setView(point, 18);
        window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution: "© OpenStreetMap contributors", maxZoom: 19
        }).addTo(state.map);
        window.L.marker(point).addTo(state.map);
        // Abre o panorama mais próximo disponível no Google Maps para as coordenadas do mapa.
        streetViewLink.href = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${encodeURIComponent(`${point[0]},${point[1]}`)}`;
        streetViewLink.hidden = false;
        setStatus(onStatus ? "Confira o endereço e a prévia do mapa." : "");
      } catch (error) {
        if (maps.get(container) === state) setStatus(error.name === "TypeError"
          ? "Não foi possível consultar o mapa. Verifique a conexão e tente novamente."
          : error.message || "Não foi possível carregar o mapa.");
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
