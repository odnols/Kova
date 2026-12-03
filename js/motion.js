(() => {
  "use strict";
  if (!("IntersectionObserver" in window)) return;
  const selector = ".panel, .stat-card, .supplier-summary, .supplier-card, .order-row, .comment";
  const seen = new WeakSet();
  const observer = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add("reveal-visible");
      observer.unobserve(entry.target);
    });
  }, { threshold: 0 });
  const watch = (node) => {
    if (!(node instanceof Element)) return;
    const candidates = node.matches(selector) ? [node, ...node.querySelectorAll(selector)] : node.querySelectorAll(selector);
    candidates.forEach((element) => {
      if (seen.has(element)) return;
      seen.add(element);
      element.classList.add("reveal-pending");
      observer.observe(element);
    });
  };
  const initialize = () => {
    watch(document.body);
    new MutationObserver((records) => {
      records.forEach((record) => record.addedNodes.forEach(watch));
    }).observe(document.body, { childList: true, subtree: true });
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initialize);
  else initialize();
})();
