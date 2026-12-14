(() => {
  "use strict";
  const form = document.getElementById("changePasswordForm");
  const passwordInput = document.getElementById("newPassword");
  const confirmation = document.getElementById("confirmPassword");
  const error = document.getElementById("changePasswordError");
  const status = document.getElementById("changePasswordStatus");
  const button = document.getElementById("changePasswordSubmit");

  if (!sessionStorage.getItem("kova_token")) {
    location.replace("../index.html?login=1");
    return;
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.textContent = "";
    status.textContent = "";
    if (passwordInput.value !== confirmation.value) {
      error.textContent = "As senhas não coincidem.";
      return;
    }
    if (!isStrongPassword(passwordInput.value)) {
      error.textContent = "A senha deve ter de 8 a 128 caracteres e incluir letras, números e símbolos.";
      return;
    }
    button.disabled = true;
    try {
      const result = await window.OrderData.request("/api/account/password", {
        method: "POST", auth: true, body: JSON.stringify({ password: passwordInput.value })
      });
      const inRecoveryMode = sessionStorage.getItem("kova_recovery_mode") === "true";
      sessionStorage.removeItem("kova_must_change");
      sessionStorage.removeItem("kova_recovery_mode");
      form.reset();
      status.textContent = result.message;
      window.location.replace("../index.html");
    } catch (failure) {
      error.textContent = failure.message;
      button.disabled = false;
    }
  });

  function isStrongPassword(value) {
    return typeof value === "string" && value.length >= 8 && value.length <= 128 &&
      /\p{L}/u.test(value) && /\p{N}/u.test(value) && /[\p{P}\p{S}]/u.test(value);
  }
})();
