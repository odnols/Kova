(() => {
  "use strict";

  const bar = document.querySelector(".topbar");
  if (!bar) return;
  const nav = bar.querySelector(".main-nav");
  const toast = document.getElementById("toast") || document.createElement("div");
  if (!toast.id) {
    toast.id = "toast";
    toast.className = "toast";
    document.body.appendChild(toast);
  }
  toast.setAttribute("role", "status");
  toast.setAttribute("aria-live", "polite");
  toast.setAttribute("aria-atomic", "true");
  const usePopover = typeof toast.showPopover === "function" && typeof toast.hidePopover === "function";
  if (usePopover) toast.setAttribute("popover", "manual");
  let popoverOpen = false;

  let toastTimer;
  let toastCleanupTimer;
  let toastSource = "";
  const startupMessages = [
    "Sincronizando dados...",
    "Preparando as coisas...",
    "Organizando tudo por aqui...",
    "Ajeitando os últimos detalhes...",
    "Acordando os servidores...",
    "Rebobinando os pedidos...",
    "Quase tudo pronto...",
    "Só um minutinho...",
    "Esquentando os motores...",
    "Deixando tudo nos trinques...",
    "Carregando as informações..."
  ];
  const positionToast = () => {
    const bottom = bar.getBoundingClientRect ? bar.getBoundingClientRect().bottom : bar.offsetHeight;
    toast.style.top = `${Math.ceil(bottom + 12)}px`;
  };
  window.showSystemToast = (message, type = "info") => {
    const source = String(message || "").trim();
    if (!source) return;
    const kind = ["error", "success", "info"].includes(type) ? type : "info";
    if (toast.classList.contains("show") && toastSource === source && toast.classList.contains(`toast-${kind}`)) return;
    const text = source === "API em inicialização." && kind === "error"
      ? startupMessages[Math.floor(Math.random() * startupMessages.length)] : source;
    if (toast.classList.contains("show") && toast.textContent === text && toast.classList.contains(`toast-${kind}`)) return;
    window.clearTimeout(toastTimer);
    window.clearTimeout(toastCleanupTimer);
    toastSource = source;
    toast.textContent = text;
    ["error", "success", "info"].forEach((kind) => toast.classList.remove(`toast-${kind}`));
    toast.classList.add(`toast-${kind}`);
    toast.setAttribute("role", kind === "error" ? "alert" : "status");
    toast.setAttribute("aria-live", kind === "error" ? "assertive" : "polite");
    positionToast();
    if (usePopover && !popoverOpen) {
      toast.showPopover();
      popoverOpen = true;
    }
    if (!toast.classList.contains("show")) void toast.offsetWidth;
    toast.classList.add("show");
    toastTimer = window.setTimeout(() => {
      toast.classList.remove("show");
      toastCleanupTimer = window.setTimeout(() => {
        if (!toast.classList.contains("show")) {
          toast.textContent = "";
          if (popoverOpen) {
            toast.hidePopover();
            popoverOpen = false;
          }
        }
      }, 320);
    }, 3600);
  };

  const spacer = document.createElement("div");
  spacer.hidden = true;
  spacer.setAttribute("aria-hidden", "true");
  bar.before(spacer);

  const tab = document.createElement("div");
  tab.className = "back-to-top-tab";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn-primary back-to-top";
  button.textContent = "Voltar ao topo";
  button.tabIndex = -1;
  tab.appendChild(button);
  bar.appendChild(tab);

  let height = 0;
  let fixed = false;
  const update = () => {
    const shouldFix = window.scrollY >= Math.max(1, height - 12);
    if (shouldFix !== fixed) {
      fixed = shouldFix;
      spacer.hidden = !fixed;
      bar.classList.toggle("topbar-fixed", fixed);
      button.tabIndex = fixed ? 0 : -1;
    }
    positionToast();
  };
  const measure = () => {
    bar.classList.remove("topbar-fixed");
    spacer.hidden = true;
    height = bar.offsetHeight;
    spacer.style.height = `${height}px`;
    fixed = false;
    button.tabIndex = -1;
    update();
  };

  button.addEventListener("click", () => {
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
  });
  positionToast();
  window.addEventListener("scroll", update, { passive: true });
  window.addEventListener("resize", measure);
  new MutationObserver(measure).observe(nav, {
    childList: true, subtree: true, attributes: true, characterData: true
  });
  measure();

  const isBackdrop = (event) => {
    const dialog = event.target;
    if (!dialog?.matches?.("dialog[data-backdrop-close]") || !dialog.open) return false;
    const bounds = dialog.getBoundingClientRect();
    return event.clientX < bounds.left || event.clientX > bounds.right ||
      event.clientY < bounds.top || event.clientY > bounds.bottom;
  };
  let pressedBackdrop = null;
  document.addEventListener("pointerdown", (event) => {
    pressedBackdrop = event.button === 0 && isBackdrop(event) ? event.target : null;
  }, true);
  document.addEventListener("pointercancel", () => { pressedBackdrop = null; }, true);
  document.addEventListener("click", (event) => {
    const input = event.target;
    if (event.button === 0 && !event.defaultPrevented &&
        input?.matches?.('input[type="date"]:not(:disabled):not([readonly])') &&
        typeof input.showPicker === "function") {
      try {
        input.showPicker();
        event.preventDefault();
      } catch (error) {
        if (!["NotAllowedError", "SecurityError", "InvalidStateError"].includes(error.name)) throw error;
        console.warn("Não foi possível abrir o calendário automaticamente:", error.message);
      }
    }
    const dialog = pressedBackdrop;
    pressedBackdrop = null;
    if (event.button !== 0 || !dialog || event.target !== dialog || !isBackdrop(event)) return;
    const closeButton = dialog.querySelector(`#${dialog.getAttribute("data-backdrop-close")}`);
    if (closeButton && !closeButton.disabled) closeButton.click();
  }, true);
})();
