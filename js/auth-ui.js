(() => {
  "use strict";
  const siteRoot = new URL("../", document.currentScript.src);
  const passwordChangeUrl = new URL("pages/alterar-senha.html", siteRoot).href;
  const button = document.getElementById("authButton");
  const deliveryLink = document.createElement("a");
  deliveryLink.href = new URL("pages/pedidos/entregas.html", siteRoot).href;
  deliveryLink.className = "nav-link nav-delivery-link hidden";
  deliveryLink.textContent = "Entregas";
  if (location.pathname.split("/").pop() === "entregas.html") {
    deliveryLink.classList.add("active");
    deliveryLink.setAttribute("aria-current", "page");
  }
  button.before(deliveryLink);
  const catalogLink = document.createElement("a");
  catalogLink.href = new URL("pages/adm/cadastros.html", siteRoot).href;
  catalogLink.className = "nav-link nav-admin-action hidden";
  catalogLink.textContent = "Cadastros";
  if (location.pathname.split("/").pop() === "cadastros.html") {
    catalogLink.classList.add("active");
    catalogLink.setAttribute("aria-current", "page");
  }
  button.before(catalogLink);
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
      <div class="field"><label for="password">Senha ou código aprovado</label><input id="password" type="password" autocomplete="current-password" maxlength="128" required><span class="field-hint">Após a aprovação do pedido, use o código recebido como senha temporária.</span></div>
      <p id="loginError" class="error" role="alert"></p>
      <button class="btn btn-primary btn-wide" type="submit">Entrar</button>
      <button class="btn btn-ghost btn-wide" id="showPasswordReset" type="button">Esqueci minha senha</button>
      <button class="btn btn-ghost btn-wide" id="showRegister" type="button">Criar conta</button>
    </form>
    <form id="resetRequestForm" class="hidden">
      <div class="field"><label for="resetEmail">E-mail da conta</label><input id="resetEmail" type="email" name="email" autocomplete="email" maxlength="254" required></div>
      <p id="resetError" class="error" role="alert"></p>
      <p id="resetStatus" class="muted" role="status"></p>
      <button class="btn btn-primary btn-wide" type="submit">Solicitar aprovação</button>
      <button class="btn btn-ghost btn-wide" id="resetBack" type="button">Voltar para entrar</button>
    </form>
    <form id="registerForm" class="hidden">
      <div class="field"><label for="registerName">Nome ou razão social</label><input id="registerName" name="displayName" maxlength="120" minlength="2" required></div>
      <div class="field"><label for="registerUsername">Usuário</label><input id="registerUsername" name="username" autocomplete="username" minlength="3" maxlength="50" pattern="[A-Za-z0-9._\\-]{3,50}" required><span class="field-hint">Seu @ dentro do sistema, use letras, números, ponto, traço ou sublinhado.</span></div>
      <div class="field"><label for="registerEmail">E-mail da conta</label><input id="registerEmail" name="email" type="email" autocomplete="email" maxlength="254" required><span class="field-hint">Use um e-mail exclusivo para recuperar a senha.</span></div>
      <div class="field"><label for="registerRole">Perfil</label><select id="registerRole" name="role" required><option value="solicitador">Solicitador</option><option value="fornecedor">Fornecedor</option></select></div>
      <fieldset class="field department-field hidden" id="registerDepartmentField">
        <legend>Departamentos</legend>
        <p class="field-hint">Departamentos serão atribuídos pelo comprador/moderador na aprovação.</p>
        <div id="registerDepartments" class="department-options"></div>
        <p id="registerDepartmentStatus" class="field-hint" role="status"></p>
        <button id="retryDepartments" class="btn btn-secondary btn-small hidden" type="button">Tentar novamente</button>
      </fieldset>
      <div class="hidden" id="registerSupplierField">
        <div class="field"><label for="registerSupplierCode">CPF ou CNPJ do fornecedor</label><input id="registerSupplierCode" name="supplierCode" maxlength="18"><span class="field-hint">O fornecedor deve estar previamente cadastrado. A representação depende de aprovação.</span></div>
        <div class="field"><label for="registerSupplierCep">CEP</label><input id="registerSupplierCep" name="supplierCep" inputmode="numeric" maxlength="9" pattern="[0-9]{5}-?[0-9]{3}" placeholder="00000-000"><span id="registerSupplierCepStatus" class="field-hint" role="status"></span></div>
        <div class="field"><label for="registerSupplierNumber">Número</label><input id="registerSupplierNumber" name="supplierNumber" maxlength="30" placeholder="Ex.: 123 ou S/N"></div>
        <div class="field"><label for="registerSupplierAddress">Endereço</label><input id="registerSupplierAddress" name="supplierAddress" maxlength="300"></div>
        <div class="field"><label for="registerSupplierComplement">Complemento</label><input id="registerSupplierComplement" name="supplierComplement" maxlength="120"></div>
        <div class="field"><label for="registerSupplierPhone">Telefone</label><input id="registerSupplierPhone" name="supplierPhone" type="tel" maxlength="30"></div>
        <div class="field"><label for="registerSupplierEmail">E-mail</label><input id="registerSupplierEmail" name="supplierEmail" type="email" maxlength="254"></div>
        <p class="field-hint">Após a aprovação, estes dados substituirão o endereço e os contatos do fornecedor. CEP, número e complemento são opcionais.</p>
      </div>
      <div class="field" id="registerPasswordField"><label for="registerPassword">Senha</label><input id="registerPassword" name="password" type="password" autocomplete="new-password" minlength="8" maxlength="128" required><span class="field-hint">Mínimo de 8 caracteres, com letras, números e símbolos.</span></div>
      <div class="field"><label for="registerConfirmation">Confirme a senha</label><input id="registerConfirmation" type="password" autocomplete="new-password" minlength="8" maxlength="128" required></div>
      <p id="registerError" class="error" role="alert"></p>
      <button class="btn btn-primary btn-wide" type="submit">Solicitar cadastro</button>
      <button class="btn btn-ghost btn-wide" id="showLogin" type="button">Voltar para entrar</button>
    </form>`;
  document.body.appendChild(dialog);
  const form = dialog.querySelector("#loginForm");
  const registration = dialog.querySelector("#registerForm");
  const resetRequest = dialog.querySelector("#resetRequestForm");
  const submitButton = form.querySelector('button[type="submit"]');
  const registerButton = registration.querySelector('button[type="submit"]');
  const closeButton = dialog.querySelector("#closeLogin");
  const error = dialog.querySelector("#loginError");
  const registerError = dialog.querySelector("#registerError");
  const status = dialog.querySelector("#authStatus");
  const role = registration.elements.role;
  const supplierField = dialog.querySelector("#registerSupplierField");
  const supplierCode = registration.elements.supplierCode;
  const departmentField = dialog.querySelector("#registerDepartmentField");
  const departmentOptions = dialog.querySelector("#registerDepartments");
  const departmentStatus = dialog.querySelector("#registerDepartmentStatus");
  const retryDepartments = dialog.querySelector("#retryDepartments");
  supplierCode.addEventListener("input", () => window.OrderData.formatTaxDocumentInput(supplierCode));
  const resetSupplierCep = window.OrderData.bindCepAddress(registration.elements.supplierCep,
    registration.elements.supplierAddress, dialog.querySelector("#registerSupplierCepStatus"));
  const requiredSupplierFields = [supplierCode, registration.elements.supplierAddress, registration.elements.supplierPhone, registration.elements.supplierEmail];
  let departmentSequence = 0;
  let registrationBusy = false;
  let resizeFrame = 0;
  let resizeTimer = 0;
  const stopResize = () => {
    cancelAnimationFrame(resizeFrame);
    clearTimeout(resizeTimer);
    dialog.classList.remove("dialog-resizing");
    dialog.style.height = "";
  };
  const resizeDialog = (update) => {
    if (!dialog.open || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      stopResize();
      update();
      return;
    }
    const start = dialog.getBoundingClientRect().height;
    stopResize();
    update();
    const end = dialog.getBoundingClientRect().height;
    dialog.style.height = `${start}px`;
    void dialog.offsetHeight;
    dialog.classList.add("dialog-resizing");
    resizeFrame = requestAnimationFrame(() => { dialog.style.height = `${end}px`; });
    resizeTimer = setTimeout(stopResize, 330);
  };
  const updateRegisterButton = () => {
    registerButton.disabled = registrationBusy;
  };
  const loadDepartments = async () => {
    const sequence = ++departmentSequence;
    resizeDialog(() => {
      departmentOptions.replaceChildren();
      departmentStatus.textContent = "Carregando departamentos...";
      retryDepartments.classList.add("hidden");
    });
    try {
      const items = await window.DepartmentData.load();
      if (sequence !== departmentSequence) return;
      resizeDialog(() => {
        window.DepartmentData.renderChoices(departmentOptions, items);
        departmentStatus.textContent = items.length ? "" : "Nenhum departamento cadastrado. Entre em contato com um comprador.";
        retryDepartments.classList.toggle("hidden", items.length > 0);
      });
    } catch (failure) {
      if (sequence !== departmentSequence) return;
      resizeDialog(() => {
        departmentStatus.textContent = failure.message;
        retryDepartments.classList.remove("hidden");
      });
    } finally {
      if (sequence === departmentSequence) updateRegisterButton();
    }
  };
  const showForm = (registering) => {
    resizeDialog(() => {
      form.classList.toggle("hidden", registering);
      registration.classList.toggle("hidden", !registering);
      resetRequest.classList.add("hidden");
      dialog.querySelector("#loginTitle").textContent = registering ? "Criar conta" : "Entrar";
      dialog.querySelector("#authDescription").textContent = registering
        ? "O acesso será liberado após a aprovação."
        : "Entre com sua conta para acessar o sistema.";
      error.textContent = "";
      registerError.textContent = "";
      status.classList.add("hidden");
    });
    (registering ? registration.elements.displayName : form.elements.username).focus();
  };
  role.addEventListener("change", () => {
    const isSupplier = role.value === "fornecedor";
    resizeDialog(() => {
      supplierField.classList.toggle("hidden", !isSupplier);
      requiredSupplierFields.forEach((field) => { field.required = isSupplier; });
    });
    updateRegisterButton();
  });
  retryDepartments.addEventListener("click", loadDepartments);
  dialog.querySelector("#showRegister").addEventListener("click", () => {
    showForm(true);
  });
  dialog.querySelector("#showLogin").addEventListener("click", () => showForm(false));
  dialog.querySelector("#resetBack").addEventListener("click", () => showForm(false));
  dialog.querySelector("#showPasswordReset").addEventListener("click", () => {
    resizeDialog(() => {
      form.classList.add("hidden");
      registration.classList.add("hidden");
      resetRequest.classList.remove("hidden");
      dialog.querySelector("#loginTitle").textContent = "Redefinir senha";
      dialog.querySelector("#authDescription").textContent = "Informe o e-mail vinculado à sua conta.";
      dialog.querySelector("#resetError").textContent = "";
      dialog.querySelector("#resetStatus").textContent = "";
      status.classList.add("hidden");
    });
    resetRequest.elements.email.focus();
  });
  resetRequest.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submit = resetRequest.querySelector('button[type="submit"]');
    const resetError = dialog.querySelector("#resetError");
    const resetStatus = dialog.querySelector("#resetStatus");
    submit.disabled = true;
    closeButton.disabled = true;
    dialog.querySelector("#resetBack").disabled = true;
    resetError.textContent = "";
    resetStatus.textContent = "";
    try {
      const result = await window.OrderData.request("/api/password-reset/request", {
        method: "POST", body: JSON.stringify({ email: resetRequest.elements.email.value })
      });
      resetStatus.textContent = result.code
        ? `${result.message} Código da solicitação: ${result.code}. Informe-o pessoalmente ao comprador ou administrador até ${new Date(result.expiresAt).toLocaleString("pt-BR")}. Após a aprovação, use esse código como senha temporária para entrar e criar uma nova senha.`
        : result.message;
    } catch (failure) { resetError.textContent = failure.message; }
    finally {
      submit.disabled = false;
      closeButton.disabled = false;
      dialog.querySelector("#resetBack").disabled = false;
    }
  });
  let next = "";
  const openLogin = (destination = "") => {
    next = destination;
    dialog.showModal();
    showForm(false);
  };
  dialog.addEventListener("close", () => {
    stopResize();
    resetSupplierCep();
    form.reset();
    resetSupplierCep();
    registration.reset();
    resetRequest.reset();
    departmentSequence++;
    departmentOptions.replaceChildren();
    departmentField.classList.add("hidden");
    requiredSupplierFields.forEach((field) => { field.required = false; });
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
    if (!isStrongPassword(registration.elements.password.value)) {
      registerError.textContent = "A senha deve ter de 8 a 128 caracteres e incluir letras, números e símbolos.";
      return;
    }
    registrationBusy = true;
    updateRegisterButton();
    closeButton.disabled = true;
    dialog.querySelector("#showLogin").disabled = true;
    try {
      let registrationSupplierCode = "";
      if (role.value === "fornecedor") {
        registrationSupplierCode = await window.OrderData.supplierCodeFromDocument(supplierCode.value);
      }
      await window.OrderData.request("/api/register", {
        method: "POST",
        body: JSON.stringify({
          displayName: registration.elements.displayName.value,
          username: registration.elements.username.value,
          email: registration.elements.email.value,
          password: registration.elements.password.value,
          role: role.value,
          supplierCode: registrationSupplierCode,
          ...(role.value === "fornecedor" ? { supplierContact: {
            cep: registration.elements.supplierCep.value, number: registration.elements.supplierNumber.value,
            address: registration.elements.supplierAddress.value, complement: registration.elements.supplierComplement.value,
            phone: registration.elements.supplierPhone.value, email: registration.elements.supplierEmail.value
          } } : {})
        })
      });
      registration.reset();
      departmentSequence++;
      departmentOptions.replaceChildren();
      departmentField.classList.add("hidden");
      requiredSupplierFields.forEach((field) => { field.required = false; });
      supplierField.classList.add("hidden");
      showForm(false);
      resizeDialog(() => {
        status.textContent = "Cadastro enviado. Aguarde a aprovação de um comprador antes de entrar.";
        status.classList.remove("hidden");
      });
    } catch (failure) {
      registerError.textContent = failure.message;
    } finally {
      registrationBusy = false;
      updateRegisterButton();
      closeButton.disabled = false;
      dialog.querySelector("#showLogin").disabled = false;
    }
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    submitButton.disabled = true;
    closeButton.disabled = true;
    dialog.querySelector("#showRegister").disabled = true;
    dialog.querySelector("#showPasswordReset").disabled = true;
    error.textContent = "";
    try {
      status.textContent = "Conectando à API...";
      status.classList.remove("hidden");
      await window.OrderData.waitForApi();
      status.classList.add("hidden");
      const result = await window.OrderData.request("/api/login", {
        method: "POST",
        body: JSON.stringify({ username: form.elements.username.value, password: form.elements.password.value })
      });
      sessionStorage.setItem("kova_token", result.token);
      sessionStorage.setItem("kova_user", result.username);
      sessionStorage.setItem("kova_role", result.role);
      if (result.inRecoveryMode) {
        sessionStorage.setItem("kova_recovery_mode", "true");
        sessionStorage.setItem("kova_must_change", "true");
        location.href = passwordChangeUrl;
        return;
      }
      if (result.mustChangePassword) {
        sessionStorage.setItem("kova_must_change", "true");
        location.href = passwordChangeUrl;
        return;
      }
      sessionStorage.removeItem("kova_must_change");
      sessionStorage.removeItem("kova_recovery_mode");
      if (next) {
        location.href = next;
      } else {
        const url = new URL(location.href);
        url.searchParams.delete("login");
        location.replace(url.href);
      }
    } catch (failure) {
      status.classList.add("hidden");
      error.textContent = failure.message;
    } finally {
      submitButton.disabled = false;
      closeButton.disabled = false;
      dialog.querySelector("#showRegister").disabled = false;
      dialog.querySelector("#showPasswordReset").disabled = false;
    }
  });
  const render = () => {
    const username = sessionStorage.getItem("kova_user");
    const role = sessionStorage.getItem("kova_role");
    if (sessionStorage.getItem("kova_must_change") === "true" &&
        !location.pathname.endsWith("/pages/alterar-senha.html")) {
      location.replace(passwordChangeUrl);
      return;
    }
    document.querySelectorAll(".main-nav .nav-link").forEach((link) => {
      if (!link.classList.contains("nav-admin-action") &&
          !link.classList.contains("nav-utility") &&
          !link.classList.contains("nav-auth-action")) {
        link.classList.add("nav-primary");
      }
    });
    document.querySelectorAll(".create-link").forEach((link) => link.classList.toggle("hidden", !["solicitador", "comprador", "administrador"].includes(role)));
    deliveryLink.classList.toggle("hidden", !sessionStorage.getItem("kova_token") ||
      !["solicitador", "comprador", "administrador", "fornecedor"].includes(role));
    catalogLink.classList.toggle("hidden", !["comprador", "administrador"].includes(role) || !sessionStorage.getItem("kova_token"));
    button.classList.add("nav-auth-action");
    button.classList.toggle("is-danger", Boolean(username));
    button.classList.toggle("is-login", !username);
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
    if (!window.confirm("Tem certeza que deseja sair?")) {
      return;
    }
    try {
      await window.OrderData.request("/api/logout", { method: "POST", auth: true });
      sessionStorage.removeItem("kova_token");
      sessionStorage.removeItem("kova_user");
      sessionStorage.removeItem("kova_role");
      sessionStorage.removeItem("kova_must_change");
      sessionStorage.removeItem("kova_recovery_mode");
      location.reload();
    } catch (error) {
      window.alert(error.message);
    }
  });
  render();
  if (new URLSearchParams(location.search).get("login") === "1" && !sessionStorage.getItem("kova_token")) openLogin();

  function isStrongPassword(value) {
    return typeof value === "string" && value.length >= 8 && value.length <= 128 &&
      /\p{L}/u.test(value) && /\p{N}/u.test(value) && /[\p{P}\p{S}]/u.test(value);
  }
})();
