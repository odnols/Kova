(() => {
  "use strict";
  const next = new URLSearchParams(location.search).get("next") || "index.html";
  const destination = /^(?:index|pedidos|criar|pedido)\.html(?:\?(?:id=PED-\d{6,}|code=[a-f0-9]{16}))?$/i.test(next) ? next : "index.html";
  location.replace(`${destination}${destination.includes("?") ? "&" : "?"}login=1`);
})();
