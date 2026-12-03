(() => {
  "use strict";
  const drawer = document.getElementById("commentsDrawer");
  const trigger = document.getElementById("openComments");
  trigger.addEventListener("click", () => {
    drawer.showModal();
    trigger.setAttribute("aria-expanded", "true");
  });
  document.getElementById("closeComments").addEventListener("click", () => drawer.close());
  drawer.addEventListener("close", () => trigger.setAttribute("aria-expanded", String(drawer.open)));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && drawer.open && !event.defaultPrevented) {
      event.preventDefault();
      drawer.close();
    }
  });
  window.addEventListener("authchange", () => {
    if (!sessionStorage.getItem("kova_token") && drawer.open) drawer.close();
  });
})();
