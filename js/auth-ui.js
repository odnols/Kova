(() => {
  "use strict";
  const siteRoot = new URL("../", document.currentScript.src);
  const button = document.getElementById("authButton");
  const registrationsLink = document.createElement("a");
  registrationsLink.href = new URL("pages/adm/usuarios.html", siteRoot).href;
  registrationsLink.className = "nav-link hidden";
  registrationsLink.textContent = "Cadastros";
  if (location.pathname.split("/").pop() === "usuarios.html") {
    registrationsLink.classList.add("active");
    registrationsLink.setAttribute("aria-current", "page");
  }
  button.before(registrationsLink);
  const dialog = document.createElement("dialog");
  dialog.className = "dialog login-dialog";
  dialog.setAttribute("aria-labelledby", "loginTitle");
  dialog.innerHTML = `
    <div class="dialog-head">
      <h2 id="loginTitle">Entrar</h2>
      <button type="button" class="icon-btn" id="closeLogin" aria-label="Fechar">×</button>
    </div>
    <p id="authDescription" class="muted">Entre com sua conta para acessar o sistema.</p>
    <p id="authStatus" class="notice hidden" role="status"></p>
    <form id="loginForm">
      <div class="field"><label for="username">Usuário</label><input id="username" autocomplete="username" maxlength="50" autofocus required></div>
      <div class="field"><label for="password">Senha</label><input id="password" type="password" autocomplete="current-password" maxlength="128" required></div>
      <p id="loginError" class="error" role="alert"></p>
      <button class="btn btn-primary btn-wide" type="submit">Entrar</button>
      <button class="btn btn-ghost btn-wide" id="showRegister" type="button">Criar conta</button>
    </form>
    <form id="registerForm" class="hidden">
      <div class="field"><label for="registerName">Nome ou razão social</label><input id="registerName" name="displayName" maxlength="120" minlength="2" required></div>
      <div class="field"><label for="registerUsername">Usuário</label><input id="registerUsername" name="username" autocomplete="username" minlength="3" maxlength="50" pattern="[A-Za-z0-9._\\-]{3,50}" required><span class="field-hint">Use letras, números, ponto, traço ou sublinhado.</span></div>
      <div class="field"><label for="registerRole">Perfil</label><select id="registerRole" name="role" required><option value="solicitador">Solicitador</option><option value="fornecedor">Fornecedor</option></select></div>
      <div class="field hidden" id="registerSupplierField"><label for="registerSupplierCode">Código do fornecedor</label><input id="registerSupplierCode" name="supplierCode" minlength="16" maxlength="16" pattern="[A-Fa-f0-9]{16}"><span class="field-hint">Informe o código recebido para consultar seus pedidos.</span></div>
      <div class="field"><label for="registerPassword">Senha</label><input id="registerPassword" name="password" type="password" autocomplete="new-password" minlength="12" maxlength="128" required><span class="field-hint">Mínimo de 12 caracteres.</span></div>
      <div class="field"><label for="registerConfirmation">Confirme a senha</label><input id="registerConfirmation" type="password" autocomplete="new-password" minlength="12" maxlength="128" required></div>
      <p id="registerError" class="error" role="alert"></p>
      <button class="btn btn-primary btn-wide" type="submit">Solicitar cadastro</button>
      <button class="btn btn-ghost btn-wide" id="showLogin" type="button">Voltar para entrar</button>
    </form>`;
  document.body.appendChild(dialog);
  const form = dialog.querySelector("#loginForm");
  const registration = dialog.querySelector("#registerForm");
  const submitButton = form.querySelector('button[type="submit"]');
  const registerButton = registration.querySelector('button[type="submit"]');
  const closeButton = dialog.querySelector("#closeLogin");
  const error = dialog.querySelector("#loginError");
  const registerError = dialog.querySelector("#registerError");
  const status = dialog.querySelector("#authStatus");
  const role = registration.elements.role;
  const supplierField = dialog.querySelector("#registerSupplierField");
  const supplierCode = registration.elements.supplierCode;
  const showForm = (registering) => {
    form.classList.toggle("hidden", registering);
    registration.classList.toggle("hidden", !registering);
    dialog.querySelector("#loginTitle").textContent = registering ? "Criar conta" : "Entrar";
    dialog.querySelector("#authDescription").textContent = registering
      ? "O acesso será liberado após a aprovação de um comprador."
      : "Entre com sua conta para acessar o sistema.";
    error.textContent = "";
    registerError.textContent = "";
    status.classList.add("hidden");
    (registering ? registration.elements.displayName : form.elements.username).focus();
  };
  role.addEventListener("change", () => {
    const isSupplier = role.value === "fornecedor";
    supplierField.classList.toggle("hidden", !isSupplier);
    supplierCode.required = isSupplier;
    if (!isSupplier) supplierCode.value = "";
  });
  dialog.querySelector("#showRegister").addEventListener("click", () => showForm(true));
  dialog.querySelector("#showLogin").addEventListener("click", () => showForm(false));
  let next = "";
  const openLogin = (destination = "") => {
    next = destination;
    dialog.showModal();
    showForm(false);
  };
  dialog.addEventListener("close", () => {
    form.reset();
    registration.reset();
    supplierCode.required = false;
    supplierField.classList.add("hidden");
    error.textContent = "";
  });
  dialog.addEventListener("cancel", (event) => {
    if (closeButton.disabled) event.preventDefault();
  });
  dialog.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !closeButton.disabled) {
      event.preventDefault();
      dialog.close();
    }
  });
  closeButton.addEventListener("click", () => dialog.close());
  document.addEventListener("click", (event) => {
    const link = event.target.closest("[data-login]");
    if (!link) return;
    event.preventDefault();
    openLogin(link.dataset.loginNext === "pedidos.html" ? new URL("pages/pedidos/pedidos.html", siteRoot).href : "");
  });
  registration.addEventListener("submit", async (event) => {
    event.preventDefault();
    registerError.textContent = "";
    if (registration.elements.password.value !== dialog.querySelector("#registerConfirmation").value) {
      registerError.textContent = "As senhas não coincidem.";
      return;
    }
    registerButton.disabled = true;
    closeButton.disabled = true;
    dialog.querySelector("#showLogin").disabled = true;
    try {
      await window.OrderData.request("/api/register", {
        method: "POST",
        body: JSON.stringify({
          displayName: registration.elements.displayName.value,
          username: registration.elements.username.value,
          password: registration.elements.password.value,
          role: role.value,
          supplierCode: supplierCode.value.trim()
        })
      });
      registration.reset();
      supplierCode.required = false;
      supplierField.classList.add("hidden");
      showForm(false);
      status.textContent = "Cadastro enviado. Aguarde a aprovação de um comprador antes de entrar.";
      status.classList.remove("hidden");
    } catch (failure) {
      registerError.textContent = failure.message;
    } finally {
      registerButton.disabled = false;
      closeButton.disabled = false;
      dialog.querySelector("#showLogin").disabled = false;
    }
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    submitButton.disabled = true;
    closeButton.disabled = true;
    dialog.querySelector("#showRegister").disabled = true;
    error.textContent = "";
    try {
      const result = await window.OrderData.request("/api/login", {
        method: "POST",
        body: JSON.stringify({ username: form.elements.username.value, password: form.elements.password.value })
      });
      sessionStorage.setItem("kova_token", result.token);
      sessionStorage.setItem("kova_user", result.username);
      sessionStorage.setItem("kova_role", result.role);
      if (next) {
        location.href = next;
      } else {
        const url = new URL(location.href);
        url.searchParams.delete("login");
        location.replace(url.href);
      }
    } catch (failure) {
      error.textContent = failure.message;
    } finally {
      submitButton.disabled = false;
      closeButton.disabled = false;
      dialog.querySelector("#showRegister").disabled = false;
    }
  });
  const render = () => {
    const username = sessionStorage.getItem("kova_user");
    const role = sessionStorage.getItem("kova_role");
    document.querySelectorAll(".create-link").forEach((link) => link.classList.toggle("hidden", !["solicitador", "comprador"].includes(role)));
    registrationsLink.classList.toggle("hidden", role !== "comprador" || !sessionStorage.getItem("kova_token"));
    button.textContent = username ? "Sair" : "Entrar";
    button.title = username ? `Conectado como ${username}` : "";
    button.href = username ? "#" : "#login";
  };
  window.addEventListener("authchange", render);
  button.addEventListener("click", async (event) => {
    event.preventDefault();
    if (!sessionStorage.getItem("kova_token")) {
      openLogin();
      return;
    }
    try {
      await window.OrderData.request("/api/logout", { method: "POST", auth: true });
      sessionStorage.removeItem("kova_token");
      sessionStorage.removeItem("kova_user");
      sessionStorage.removeItem("kova_role");
      location.reload();
    } catch (error) {
      window.alert(error.message);
    }
  });
  render();
  if (new URLSearchParams(location.search).get("login") === "1" && !sessionStorage.getItem("kova_token")) openLogin();
})();
