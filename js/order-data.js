(() => {
  "use strict";
  const roundMoney = (value) => Number(value.toFixed(2));
  const money = (value) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(value) || 0);
  const shortItemDescription = (value, limit = 35) => {
    const characters = Array.from(value);
    return characters.length > limit ? `${characters.slice(0, limit).join("")}...` : value;
  };
  const natureLabel = (nature) => [nature.emoji, nature.name].filter(Boolean).join(" ");
  const bindSupplierShare = ({ button, status, fallback, input, request, onError }) => {
    let order;
    let code = "";
    let supplierCode = "";
    const render = (nextOrder) => {
      order = nextOrder;
      button.hidden = !order?.identificado || order.pedidoPai || !code || supplierCode !== order.codigo_fornecedor;
      if (button.hidden) {
        fallback.hidden = true;
        status.textContent = "";
      } else {
        button.textContent = `🔗 ${code}`;
        button.setAttribute("aria-label", `Copiar link de pedidos do fornecedor: ${code}`);
        button.title = "Copiar link da consulta pública do fornecedor";
      }
    };
    button.addEventListener("click", async () => {
      const link = new URL("pedidos.html", location.href);
      link.searchParams.set("code", code);
      try {
        await navigator.clipboard.writeText(link.href);
        fallback.hidden = true;
        status.textContent = "Link copiado.";
      } catch {
        input.value = link.href;
        fallback.hidden = false;
        input.focus();
        input.select();
        status.textContent = "Não foi possível copiar. Copie o link selecionado manualmente.";
      }
    });
    const load = async (nextOrder) => {
      render(nextOrder);
      if (!nextOrder.identificado || nextOrder.pedidoPai || (!button.hidden && code)) return;
      const orderId = nextOrder.id;
      const requestedSupplier = nextOrder.codigo_fornecedor;
      try {
        const result = await request(`/api/orders/${encodeURIComponent(orderId)}/supplier-share-code`, { method: "POST", auth: true });
        if (/^[a-f0-9]{64}$/i.test(result?.code || "")) {
          throw new Error("A API publicada ainda está na versão antiga. Publique a versão atualizada do KovAPI e tente novamente.");
        }
        if (!/^[A-Za-z0-9]{10}$/.test(result?.code || "")) throw new Error("A API retornou um código de compartilhamento inválido.");
        if (order?.id !== orderId || order.codigo_fornecedor !== requestedSupplier) return;
        code = result.code;
        supplierCode = requestedSupplier;
        render(order);
      } catch (error) {
        if (order?.id === orderId && order.codigo_fornecedor === requestedSupplier) {
          onError(new Error(`Não foi possível gerar o link do fornecedor: ${error.message}`));
        }
      }
    };
    return { render, load };
  };
  const formatDeliveryAddress = (description) => {
    const value = String(description || "").trim();
    if (!value) return value;

    // Aceita tanto o formato armazenado atualmente (CEP no início) quanto
    // cadastros/endereços antigos que trazem o CEP ao final da descrição.
    const prefixMatch = value.match(/^CEP:\s*([\d-]+),\s*Nº\s*([^,]+?)(?:\s*-\s*(.*))?$/i);
    const suffixMatch = value.match(/^(.*?)(?:[;,]\s*)CEP:\s*([\d-]+)\s*$/i);
    let cep, number, rawAddress;

    if (prefixMatch) {
      [, cep, number, rawAddress = ""] = prefixMatch;
    } else if (suffixMatch) {
      rawAddress = suffixMatch[1].trim().replace(/[;,\s]+$/, "");
      cep = suffixMatch[2];
      const numberMatch = rawAddress.match(/(?:^|[,;]\s*|\s-\s*)Nº\s*([^,;\s-]+)\s*/i);
      if (!numberMatch) return value;
      number = numberMatch[1];
      rawAddress = rawAddress.replace(numberMatch[0], ", ").replace(/^\s*[,;-]+|[,;\s]+$/g, "");
    } else {
      return value;
    }

    const parts = rawAddress.split(",").map((part) => part.trim()).filter(Boolean);
    const complementIndex = parts.findIndex((part) => /^Complemento:/i.test(part));
    const complement = complementIndex >= 0 ? parts.splice(complementIndex).join(", ") : "";
    if (parts.length < 3) return value;
    const street = parts[0];
    const neighborhood = parts[1];
    const municipality = parts.slice(2).join(", ").match(/^(.*?)\s*-\s*([A-Z]{2})$/i);
    if (!municipality) return value;
    const formatted = `${street}, n° ${number} - ${neighborhood} - ${municipality[1].trim()} / ${municipality[2].toUpperCase()}; CEP: ${cep}`;
    return complement ? `${formatted} (${complement})` : formatted;
  };
  const deliveryLocationLabel = (location) => [location.name, formatDeliveryAddress(location.description)].filter(Boolean).join(" — ");
  const pickupLocationDescription = (location) => {
    if (!location) return "";
    const address = [location.address, location.complement && `Complemento: ${location.complement}`].filter(Boolean).join(", ");
    return `CEP: ${location.cep}, Nº ${location.number}${address ? ` - ${address}` : ""}`;
  };
  const pickupLocationLabel = (location) => formatDeliveryAddress(pickupLocationDescription(location));
  const nationalHolidays = (year) => {
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k + 700) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const easter = h + l - 7 * m + 114;
    const goodFriday = new Date(0);
    goodFriday.setFullYear(year, Math.floor(easter / 31) - 1, (easter % 31) + 1);
    goodFriday.setDate(goodFriday.getDate() - 2);
    return new Set([
      "01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25",
      `${String(goodFriday.getMonth() + 1).padStart(2, "0")}-${String(goodFriday.getDate()).padStart(2, "0")}`
    ]);
  };
  const estimateDeadline = (dateValue) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateValue)) return "";
    const [year, month, day] = dateValue.split("-").map(Number);
    const date = new Date(0);
    date.setHours(12, 0, 0, 0);
    date.setFullYear(year, month - 1, day);
    const holidays = new Map();
    let businessDays = 0;
    while (businessDays < 7) {
      date.setDate(date.getDate() + 1);
      const currentYear = date.getFullYear();
      if (!holidays.has(currentYear)) holidays.set(currentYear, nationalHolidays(currentYear));
      const monthDay = `${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
      if (date.getDay() !== 0 && date.getDay() !== 6 && !holidays.get(currentYear).has(monthDay)) businessDays++;
    }
    return `${String(date.getFullYear()).padStart(4, "0")}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  };
  const bindUnitPriceInput = (input) => {
    const format = () => {
      if (!input.value || !input.validity.valid) return;
      const value = Number(input.value);
      if (Number.isFinite(value) && Math.abs(value) < 1e21) {
        const formatted = value.toFixed(2);
        if (Number(formatted) === value) input.value = formatted;
      }
    };
    format();
    input.addEventListener("blur", format);
  };
  const renderItemDescription = (detail, description, unit) => {
    const text = document.createElement("p");
    text.textContent = description;
    detail.replaceChildren(text);
    if (unit) {
      const label = document.createElement("span");
      label.className = "requested-item-unit";
      label.textContent = unit;
      detail.appendChild(label);
    }
  };
  const positionDescriptionTooltip = (detail, x, y) => {
    const width = window.innerWidth || document.documentElement?.clientWidth || 1024;
    const height = window.innerHeight || document.documentElement?.clientHeight || 768;
    detail.style.left = `${Math.max(8, Math.min(x + 14, width - detail.offsetWidth - 8))}px`;
    detail.style.top = `${Math.max(8, Math.min(y + 14, height - detail.offsetHeight - 8))}px`;
  };
  const scrollDescriptionTooltip = (detail, event) => {
    if (detail.hidden || detail.scrollHeight <= detail.clientHeight) return;
    detail.scrollTop += event.deltaY;
    event.preventDefault();
  };
  const bindDescriptionTooltip = (container, detail) => {
    const hide = () => { detail.hidden = true; };
    const show = (button, event) => {
      renderItemDescription(detail, button.dataset.description, button.dataset.unit);
      detail.hidden = false;
      const bounds = button.getBoundingClientRect();
      positionDescriptionTooltip(detail, event.clientX ?? bounds.left, event.clientY ?? bounds.bottom);
    };
    for (const [eventName, handler] of [["pointerover", show], ["focusin", show]]) {
      container.addEventListener(eventName, (event) => {
        const button = event.target.closest("button[data-description]");
        if (button) handler(button, event);
      });
    }
    container.addEventListener("pointermove", (event) => {
      if (!detail.hidden && event.target.closest("button[data-description]")) {
        positionDescriptionTooltip(detail, event.clientX, event.clientY);
      }
    });
    container.addEventListener("wheel", (event) => {
      if (event.target.closest("button[data-description]")) scrollDescriptionTooltip(detail, event);
    }, { passive: false });
    for (const eventName of ["pointerout", "focusout"]) {
      container.addEventListener(eventName, (event) => {
        const button = event.target.closest("button[data-description]");
        if (button && (!event.relatedTarget || !button.contains(event.relatedTarget))) hide();
      });
    }
    return hide;
  };
  const bindSynchronizedScroll = (container, selector, enabled = () => true) => {
    const positions = new WeakMap();
    container.addEventListener("scroll", (event) => {
      const source = event.target;
      if (!enabled() || !source.matches(selector)) return;
      const position = source.scrollLeft;
      // Programmatic scroll events may report a position clamped by a shorter table.
      if (positions.get(source) === position) return;
      positions.delete(source);
      container.querySelectorAll(selector).forEach((target) => {
        if (target === source) return;
        const previous = target.scrollLeft;
        target.scrollLeft = position;
        if (target.scrollLeft !== previous) positions.set(target, target.scrollLeft);
      });
    }, true);
  };
  const bindDesdobroFields = (primary, additional, addButton) => {
    const inputs = () => [primary, ...additional.querySelectorAll("input")];
    const add = (value = "") => {
      const row = document.createElement("div");
      row.className = "desdobro-row";
      const input = document.createElement("input");
      input.type = "text";
      input.inputMode = "numeric";
      input.pattern = "[0-9]+";
      input.required = true;
      input.value = String(value);
      input.setAttribute("aria-label", "Desdobro adicional");
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "btn btn-secondary btn-small";
      remove.textContent = "Remover";
      remove.setAttribute("aria-label", "Remover desdobro");
      remove.addEventListener("click", () => row.remove());
      row.append(input, remove);
      additional.appendChild(row);
      return input;
    };
    addButton.addEventListener("click", () => add().focus());
    return {
      set(values = []) {
        primary.value = values.length ? String(values[0]) : "";
        additional.replaceChildren();
        values.slice(1).forEach(add);
      },
      setEnabled(enabled) {
        inputs().forEach((input) => { input.disabled = !enabled; });
        addButton.disabled = !enabled;
      },
      read() {
        const values = inputs().map((input) => input.value.trim());
        const numbers = values.map(Number);
        if (values.some((value, index) => !/^\d+$/.test(value) || !Number.isSafeInteger(numbers[index]) || numbers[index] <= 0) ||
            new Set(numbers).size !== numbers.length) {
          throw new Error("Informe desdobros em números inteiros positivos, sem repetição.");
        }
        return numbers;
      }
    };
  };
  const dateFormatter = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" });
  const formatDate = (value) => {
    if (!value) return "Não informado";
    const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T00:00:00Z`) : new Date(NaN);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return "Data inválida";
    return dateFormatter.format(date);
  };
  const localDate = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };
  const supplierKey = (name) => String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
  const normalizeTaxDocument = (value) => String(value || "").toUpperCase().replace(/[\s./-]/g, "");
  const formatCep = (value) => {
    const digits = String(value || "").replace(/\D/g, "").slice(0, 8);
    return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
  };
  const lookupCep = async (value) => {
    const digits = String(value).replace(/\D/g, "");
    if (digits.length !== 8) throw new Error("CEP deve ter 8 dígitos.");
    const response = await fetch(`https://viacep.com.br/ws/${digits}/json/`);
    if (!response.ok) throw new Error(`Consulta de CEP indisponível (HTTP ${response.status}).`);
    const data = await response.json();
    if (data.erro) throw new Error("CEP não encontrado.");
    return data;
  };
  const cepAddress = (data) => [data.logradouro, data.bairro, [data.localidade, data.uf].filter(Boolean).join(" - ")].filter(Boolean).join(", ");
  const bindCepAddress = (input, address, status, onResolved = () => {}, onFailure = () => {}) => {
    let sequence = 0;
    let lastFilled = "";
    const invalidate = () => { sequence++; lastFilled = ""; status.textContent = ""; };
    input.addEventListener("input", async () => {
      const current = ++sequence;
      input.value = formatCep(input.value);
      if (lastFilled && address.value === lastFilled) address.value = "";
      lastFilled = "";
      status.textContent = "";
      if (input.value.replace(/\D/g, "").length !== 8) return;
      const originalAddress = address.value;
      status.textContent = "Consultando CEP...";
      try {
        const data = await lookupCep(input.value);
        if (sequence !== current) return;
        if (!data.logradouro) {
          status.textContent = "CEP sem logradouro. Informe o endereço manualmente.";
          onFailure(new Error("CEP sem logradouro."));
          return;
        }
        if (address.value !== originalAddress) {
          status.textContent = "Endereço alterado durante a consulta; confira os dados.";
          return;
        }
        lastFilled = cepAddress(data);
        address.value = lastFilled;
        address.dispatchEvent(new Event("input", { bubbles: true }));
        status.textContent = "Endereço preenchido pelo CEP; confira os dados.";
        onResolved(data);
      } catch (error) {
        if (sequence === current) {
          status.textContent = `${error.message} Informe o endereço manualmente.`;
          onFailure(error);
        }
      }
    });
    return invalidate;
  };
  const supplierContactSummary = (contact) => [
    contact.address, contact.number && `Nº ${contact.number}`, contact.complement, contact.cep && `CEP ${contact.cep}`,
    contact.phone && `Telefone: ${contact.phone}`, contact.email && `E-mail: ${contact.email}`
  ].filter(Boolean).join(" · ");
  const formatTaxDocument = (value) => {
    const upper = String(value || "").toUpperCase();
    if (/[^A-Z0-9\s./-]/.test(upper)) return upper;
    const document = normalizeTaxDocument(upper);
    const cpf = /^\d*$/.test(document) && document.length <= 11;
    const sizes = cpf ? [3, 3, 3, 2] : [2, 3, 3, 4, 2];
    const separators = cpf ? [".", ".", "-"] : [".", ".", "/", "-"];
    let formatted = "", offset = 0;
    sizes.forEach((size, index) => {
      const part = document.slice(offset, offset + size);
      if (part && index) formatted += separators[index - 1];
      formatted += part;
      offset += size;
    });
    return formatted + document.slice(offset);
  };
  const formatTaxDocumentInput = (input) => {
    const value = input.value.toUpperCase();
    if (/[^A-Z0-9\s./-]/.test(value)) return;
    const start = normalizeTaxDocument(value.slice(0, input.selectionStart)).length;
    const end = normalizeTaxDocument(value.slice(0, input.selectionEnd)).length;
    const formatted = formatTaxDocument(value);
    const position = (count) => {
      if (!count) return 0;
      let seen = 0;
      for (let index = 0; index < formatted.length; index++) {
        if (/[A-Z0-9]/.test(formatted[index]) && ++seen === count) return index + 1;
      }
      return formatted.length;
    };
    input.value = formatted;
    input.setSelectionRange(position(start), position(end));
  };
  const supplierCodeFromDocument = async (value) => {
    const document = normalizeTaxDocument(value);
    if (!/^(?:\d{11}|[A-Z0-9]{14})$/.test(document)) {
      throw new Error("Informe um CPF com 11 dígitos ou um CNPJ com 14 caracteres.");
    }
    if (!globalThis.crypto?.subtle) throw new Error("Este navegador não oferece suporte à geração segura do código.");
    const kind = document.length === 11 ? "CPF" : "CNPJ";
    const input = new TextEncoder().encode(`${kind}:${document}`);
    const hash = await globalThis.crypto.subtle.digest("SHA-256", input);
    return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("").slice(0, 16);
  };
  const normalizeOrder = (order) => {
    if (!order || typeof order !== "object" || !/^PED-\d{6,}$/.test(String(order.id || "")) || !Array.isArray(order.itens)) {
      throw new Error("Há um pedido inválido no arquivo de dados.");
    }
    const statusValue = String(order.status || "").toLocaleLowerCase("pt-BR");
    const status = ["concluido", "concluído"].includes(statusValue) ? "concluido" :
      ["pendente", "aprovado", "indeferido", "formalizado", "cancelado"].includes(statusValue) ? statusValue : "em aberto";
    const supplierCode = String(order.codigo_fornecedor || "").toLowerCase();
    if (supplierCode && !/^[0-9a-f]{16}$/.test(supplierCode)) {
      throw new Error(`O vínculo do fornecedor do pedido ${order.id} é inválido. Solicite a regularização do cadastro.`);
    }
    if (order.tipo_documento !== undefined && !["", "AF", "OS"].includes(order.tipo_documento)) {
      throw new Error(`O pedido ${order.id} tem um tipo de documento inválido.`);
    }
    if (order.desdobros !== undefined && (!Array.isArray(order.desdobros) ||
      order.desdobros.some((value) => !Number.isSafeInteger(value) || value <= 0) ||
      new Set(order.desdobros).size !== order.desdobros.length)) {
      throw new Error(`O pedido ${order.id} tem desdobros inválidos.`);
    }
    if (order.codigos_documento !== undefined && (!Array.isArray(order.codigos_documento) ||
      order.codigos_documento.some((code) => typeof code !== "string"))) {
      throw new Error(`O pedido ${order.id} tem códigos de documento inválidos.`);
    }
    const pickupRequired = order.pickupRequired === undefined ? false : order.pickupRequired;
    if (typeof pickupRequired !== "boolean") {
      throw new Error(`O pedido ${order.id} tem uma indicação de coleta inválida.`);
    }
    const pickupLocation = pickupRequired ? order.pickupLocation : null;
    if (pickupRequired && (!pickupLocation || typeof pickupLocation !== "object" || Array.isArray(pickupLocation) ||
      typeof pickupLocation.name !== "string" || !pickupLocation.name.trim() ||
      typeof pickupLocation.cep !== "string" || !/^\d{5}-\d{3}$/.test(pickupLocation.cep) ||
      typeof pickupLocation.number !== "string" || !/^\d{1,12}$/.test(pickupLocation.number) ||
      typeof pickupLocation.address !== "string" || !pickupLocation.address.trim() ||
      (pickupLocation.complement !== undefined && typeof pickupLocation.complement !== "string"))) {
      throw new Error(`O pedido ${order.id} tem um local de coleta inválido.`);
    }
    const shareCode = String(order.codigo_compartilhamento || "");
    if (shareCode && !/^[A-F0-9]{8}$/.test(shareCode)) {
      throw new Error(`O pedido ${order.id} tem um código de compartilhamento inválido.`);
    }
    const comments = order.comentarios === undefined ? [] : order.comentarios;
    if (!Array.isArray(comments) || comments.some((comment) =>
      !comment || typeof comment !== "object" || typeof comment.texto !== "string" ||
      !comment.texto.trim() || typeof comment.data !== "string" || !Number.isFinite(Date.parse(comment.data)))) {
      throw new Error(`O pedido ${order.id} tem comentários inválidos.`);
    }
    const items = order.itens.map((item, index) => {
      if (!item || typeof item !== "object") throw new Error(`O pedido ${order.id} tem um item inválido.`);
      const quantity = Number(item.quantidade);
      const delivered = Number(item.quantidade_entregue || 0);
      const canceled = item.quantidade_cancelada === undefined ? 0 : Number(item.quantidade_cancelada);
      const price = Number(item.valor_unitario);
      if (!String(item.descricao || "").trim() || !Number.isFinite(quantity) || quantity <= 0 ||
        !Number.isFinite(delivered) || delivered < 0 || !Number.isFinite(canceled) || canceled < 0 || delivered + canceled > quantity + 1e-9 ||
        !Number.isFinite(price) || price < 0) {
        throw new Error(`O pedido ${order.id} tem um item com quantidade ou valor inválido.`);
      }
      const total = roundMoney((quantity - canceled) * price);
      const deliveredValue = roundMoney(delivered * price);
      return {
        ...item,
        codigo: Number(item.codigo) || index + 1,
        descricao: String(item.descricao).trim(),
        quantidade: quantity,
        quantidade_entregue: delivered,
        valor_unitario: price,
        valor_total: total,
        valor_entregue: deliveredValue,
        valor_aberto: roundMoney(total - deliveredValue)
      };
    });
    const total = roundMoney(items.reduce((sum, item) => sum + item.valor_total, 0));
    const delivered = roundMoney(items.reduce((sum, item) => sum + item.valor_entregue, 0));
    const supplierTaxId = String(order.cnpj_fornecedor || order.cpf_fornecedor || order.supplier_tax || "");
    return {
      ...order,
      id: String(order.id),
      data: String(order.data || localDate()),
      data_entrega: String(order.data_entrega || ""),
      descricao: String(order.descricao || ""),
      fornecedor: String(order.fornecedor || ""),
      codigo_fornecedor: supplierCode,
      cnpj_fornecedor: supplierTaxId,
      AF: String(order.AF || order.af || ""),
      tipo_documento: order.tipo_documento || "",
      pickupRequired, pickupLocation,
      desdobros: order.desdobros || [],
      status,
      codigo_compartilhamento: shareCode,
      comentarios: comments,
      itens: items,
      total,
      valor_entregue: delivered,
      valor_aberto: roundMoney(total - delivered)
    };
  };
  const startupMessage = "API em inicialização.";
  const notifyApiStartup = () => {
    const show = () => {
      if (typeof window.showSystemToast === "function") window.showSystemToast(startupMessage, "error");
    };
    if (typeof window.showSystemToast === "function") show();
    else if (typeof document !== "undefined" && document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", show, { once: true });
    }
  };
  const request = async (path, options = {}) => {
    if (!window.API_BASE_URL) throw new Error("Configure o endereço da API em config/config.js.");
    const headers = { ...options.headers };
    if (options.body && !(options.body instanceof FormData)) headers["Content-Type"] = "application/json";
    if (options.auth) {
      const token = sessionStorage.getItem("kova_token");
      if (!token && options.auth !== "optional") throw new Error("Entre na sua conta para acessar esta função.");
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    let response;
    try {
      response = await fetch(`${window.API_BASE_URL}${path}`, { ...options, headers, cache: "no-store" });
    } catch (error) {
      throw new Error("Não foi possível conectar à API. Verifique a conexão e o endereço configurado.");
    }
    if (!response.ok) {
      if (response.status === 401 && options.auth) {
        sessionStorage.removeItem("kova_token");
        sessionStorage.removeItem("kova_user");
        sessionStorage.removeItem("kova_role");
        sessionStorage.removeItem("kova_must_change");
        window.dispatchEvent(new Event("authchange"));
      }
      const result = await response.json().catch(() => null);
      if (response.status === 503 && result?.error === startupMessage) notifyApiStartup();
      throw new Error(result?.error || `Erro na API (HTTP ${response.status}).`);
    }
    return response.status === 204 ? null : options.blob ? response.blob() : response.json();
  };
  const waitForApi = async () => {
    if (!window.API_BASE_URL) throw new Error("Configure o endereço da API em config/config.js.");
    const deadline = Date.now() + 30000;
    let networkFailure = false;
    let startupNotified = false;
    while (Date.now() < deadline) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), Math.min(5000, deadline - Date.now()));
      let response;
      try {
        response = await fetch(`${window.API_BASE_URL}/api/health`, { cache: "no-store", signal: controller.signal });
      } catch (error) {
        networkFailure = true;
      } finally {
        clearTimeout(timeout);
      }
      if (response?.ok) {
        const result = await response.json().catch(() => null);
        if (result?.ready === true) return;
        throw new Error("A API retornou uma resposta de inicialização inválida.");
      }
      if (response && ![502, 503, 504].includes(response.status)) {
        throw new Error(`Não foi possível verificar a API (HTTP ${response.status}).`);
      }
      if (!startupNotified && response?.status === 503) {
        const result = await response.json().catch(() => null);
        if (result?.error === startupMessage) {
          notifyApiStartup();
          startupNotified = true;
        }
      }
      if (response) networkFailure = false;
      const remaining = deadline - Date.now();
      if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, Math.min(1000, remaining)));
    }
    if (networkFailure) throw new Error("Não foi possível conectar à API. Verifique a conexão e o endereço configurado.");
    throw new Error("A API ainda não está disponível. Tente novamente em instantes.");
  };
  const normalizeOrders = (data) => {
    if (!Array.isArray(data)) throw new Error("A API retornou uma lista de pedidos inválida.");
    const orders = data.map(normalizeOrder);
    const ids = new Set();
    for (const order of orders) {
      if (ids.has(order.id)) throw new Error(`O número ${order.id} está duplicado no arquivo de dados.`);
      ids.add(order.id);
    }
    return orders;
  };
  const loadOrders = async (code = "") => normalizeOrders(await request(
    `/api/orders${code ? `?code=${encodeURIComponent(code)}` : ""}`, { auth: "optional" }));
  const loadDeliveryOrders = async () => normalizeOrders(await request("/api/delivery-orders", { auth: true }));
  const saveOrder = async (order, id) => normalizeOrder(await request(id ? `/api/orders/${encodeURIComponent(id)}` : "/api/orders", {
    method: id ? "PUT" : "POST", auth: true, body: JSON.stringify(order)
  }));
  const orderIdentifier = (order) => order.identificado && order.tipo_documento && order.AF && order.codigo_documento
    ? `${order.data.slice(0, 4)}-${order.tipo_documento}-${order.AF.replace(/^0+(?=\d)/, "")}` : order.id;
  const orderLabel = orderIdentifier;
  const completionDate = (order) => {
    const comment = [...(order.comentarios || [])].reverse()
      .find((entry) => typeof entry.texto === "string" && entry.texto.startsWith("Pedido concluído por "));
    const value = order.completedAt || comment?.data;
    return value ? String(value).slice(0, 10) : "";
  };
  const displayOrderLabel = (order) => order.identificado && order.tipo_documento && order.AF
    ? `${order.data.slice(2, 4)} ${order.tipo_documento} ${order.AF.replace(/^0+(?=\d)/, "")}`
    : orderLabel(order);
  const matchesOrderIdentifier = (order, value) => {
    if (order.id === value || orderIdentifier(order) === value) return true;
    if (!order.identificado) return false;
    const match = /^(\d{4})-(AF|OS)-(\d+)$/i.exec(value);
    const legacy = match ? `${match[2].toUpperCase()}${match[3].replace(/^0+(?=\d)/, "")}.${match[1]}` : value;
    return order.codigo_documento === legacy || (order.codigos_documento || []).includes(legacy);
  };
  const generateShareCode = async (order) => {
    if (order.codigo_compartilhamento) return order.codigo_compartilhamento;
    if (!globalThis.crypto?.subtle) throw new Error("Este navegador não oferece suporte à geração segura do código.");
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2, 10);
    const input = new TextEncoder().encode(`${order.id}:${timestamp}:${random}`);
    const hash = await globalThis.crypto.subtle.digest("SHA-256", input);
    const hex = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const code = hex.substring(0, 8).toUpperCase();
    return code;
  };
  const setStatus = async (order, status, document = {}) => {
    const updateData = { ...document, status, versao: order.versao };
    if (status === "em aberto" && !order.codigo_compartilhamento) {
      updateData.codigo_compartilhamento = await generateShareCode(order);
    }
    return normalizeOrder(await request(`/api/orders/${encodeURIComponent(order.id)}/status`, {
      method: "PATCH", auth: true, body: JSON.stringify(updateData)
    }));
  };
  window.OrderData = Object.freeze({ money, shortItemDescription, natureLabel, bindSupplierShare, formatDeliveryAddress, deliveryLocationLabel, pickupLocationDescription, pickupLocationLabel, estimateDeadline, bindUnitPriceInput, renderItemDescription, positionDescriptionTooltip, scrollDescriptionTooltip, bindDescriptionTooltip, bindSynchronizedScroll, bindDesdobroFields, formatDate, normalizeOrder, loadOrders, loadDeliveryOrders, saveOrder, setStatus, orderLabel, displayOrderLabel, orderIdentifier, completionDate, matchesOrderIdentifier, request, waitForApi, supplierCodeFromDocument, supplierKey, normalizeTaxDocument, formatTaxDocument, formatTaxDocumentInput, formatCep, lookupCep, cepAddress, bindCepAddress, supplierContactSummary, generateShareCode });
})();
