(() => {
  "use strict";
  const token = new URLSearchParams(location.hash.slice(1)).get("token") || "";
  history.replaceState(null, "", location.pathname);
  const form = document.getElementById("resetForm");
  const error = document.getElementById("resetError");
  const status = document.getElementById("resetStatus");
  const button = document.getElementById("resetSubmit");
  if (!/^[a-f0-9]{64}$/.test(token)) {
    error.textContent = "Link inválido. Solicite outro link de redefinição.";
    button.disabled = true;
    return;
  }
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.textContent = "";
    status.textContent = "";
    const password = document.getElementById("newPassword").value;
    if (password !== document.getElementById("confirmPassword").value) {
      error.textContent = "As senhas não coincidem.";
      return;
    }
    button.disabled = true;
    try {
      const result = await window.OrderData.request("/api/password-reset/confirm", {
        method: "POST", body: JSON.stringify({ token, password })
      });
      form.reset();
      status.textContent = result.message;
    } catch (failure) {
      error.textContent = failure.message;
      button.disabled = false;
    }
  });
})();
