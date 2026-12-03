(() => {
  "use strict";
  const roundMoney = (value) => Number(value.toFixed(2));
  const money = (value) => new Intl.NumberFormat("pt-BR", {style:"currency",currency:"BRL"}).format(Number(value) || 0);
  const localDate = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  };
  const supplierKey = (name) => String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLocaleLowerCase("pt-BR");
  const normalizeTaxDocument = (value) => String(value || "").toUpperCase().replace(/[\s./-]/g, "");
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
    const status = ["concluido", "concluído"].includes(statusValue) ? "concluido" : "em aberto";
    const supplierCode = String(order.codigo_fornecedor || "").toLowerCase();
    if (supplierCode && !/^[0-9a-f]{16}$/.test(supplierCode)) {
      throw new Error(`O pedido ${order.id} tem um código de fornecedor inválido. Use os primeiros 16 caracteres hexadecimais do código antigo.`);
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
      const price = Number(item.valor_unitario);
      if (!String(item.descricao || "").trim() || !Number.isFinite(quantity) || quantity <= 0 ||
          !Number.isFinite(delivered) || delivered < 0 || delivered > quantity ||
          !Number.isFinite(price) || price < 0) {
        throw new Error(`O pedido ${order.id} tem um item com quantidade ou valor inválido.`);
      }
      const total = roundMoney(quantity * price);
      const deliveredValue = roundMoney(delivered * price);
      return {
        ...item,
        codigo:Number(item.codigo) || index + 1,
        descricao:String(item.descricao).trim(),
        quantidade:quantity,
        quantidade_entregue:delivered,
        valor_unitario:price,
        valor_total:total,
        valor_entregue:deliveredValue,
        valor_aberto:roundMoney(total - deliveredValue)
      };
    });
    const total = roundMoney(items.reduce((sum, item) => sum + item.valor_total, 0));
    const delivered = roundMoney(items.reduce((sum, item) => sum + item.valor_entregue, 0));
    return {
      ...order,
      id:String(order.id),
      data:String(order.data || localDate()),
      data_entrega:String(order.data_entrega || ""),
      descricao:String(order.descricao || ""),
      fornecedor:String(order.fornecedor || ""),
      codigo_fornecedor:supplierCode,
      AF:String(order.AF || order.af || ""),
      status,
      comentarios:comments,
      itens:items,
      total,
      valor_entregue:delivered,
      valor_aberto:roundMoney(total - delivered)
    };
  };
  const loadOrders = async () => {
    const response = await fetch("data/pedidos.json", {cache:"no-store"});
    if (!response.ok) throw new Error(`Não foi possível carregar os pedidos (HTTP ${response.status}).`);
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error("O arquivo data/pedidos.json precisa conter uma lista JSON.");
    const orders = data.map(normalizeOrder);
    const ids = new Set();
    for (const order of orders) {
      if (ids.has(order.id)) throw new Error(`O número ${order.id} está duplicado no arquivo de dados.`);
      ids.add(order.id);
    }
    return orders;
  };
  const downloadOrders = (orders) => {
    const blob = new Blob([`${JSON.stringify(orders, null, 2)}\n`], {type:"application/json"});
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "pedidos.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return orders;
  };
  window.OrderData = Object.freeze({money, normalizeOrder, loadOrders, downloadOrders, supplierCodeFromDocument, supplierKey});
})();
