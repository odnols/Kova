(() => {
  "use strict";
  if (document.body.dataset.page !== "cadastros") return;

  const templateBase = new URL("../modelos/", document.currentScript.src);
  const button = document.getElementById("openImport");

  const dialog = document.createElement("dialog");
  dialog.className = "dialog import-dialog";
  dialog.setAttribute("aria-labelledby", "importTitle");
  dialog.setAttribute("data-backdrop-close", "closeImport");
  dialog.innerHTML = `
    <div class="dialog-head"><h2 id="importTitle">Importações</h2><button id="closeImport" class="icon-btn" type="button" aria-label="Fechar">×</button></div>
    <form id="importForm">
      <div class="field"><label for="importType">O que deseja importar?</label><select id="importType" required>
        <option value="pregoes">Pregões</option><option value="fornecedores">Fornecedores</option><option value="itens">Itens</option>
      </select></div>
      <div class="field"><label id="importFileLabel" for="importFile">Planilha de pregão (.xlsx, até 5 MB)</label><input id="importFile" type="file" accept=".xlsx" required></div>
      <p id="importTemplate" class="small"><a id="downloadImportTemplate" download>Baixar modelo de pregão em Excel</a></p>
      <button id="previewImport" class="btn btn-secondary" type="button">Gerar prévia</button>
      <div id="importPreview" class="hidden">
        <p class="muted small">Confira e corrija os dados antes de importar. Itens sem lote informado usam lote 1. Cadastros existentes não serão alterados.</p>
        <div id="importTenderField" class="field"><label for="importTenderName">Identificação do pregão</label><input id="importTenderName" maxlength="120"></div>
        <div id="importNumberField" class="field"><label for="importTenderNumber">Número do pregão</label><input id="importTenderNumber" maxlength="30" pattern="[0-9]{1,20}/[0-9]{4}" placeholder="Ex.: 010/2026"></div>
        <div id="importExpirationField" class="field"><label for="importExpiration">Data de expiração</label><input id="importExpiration" type="date"></div>
        <div class="table-scroll"><table class="items-table"><thead id="importHead"></thead><tbody id="importRows"></tbody></table></div>
        <p id="importHint" class="muted small"></p>
      </div>
      <p id="importError" class="error" role="alert"></p>
      <p id="importStatus" class="muted" role="status"></p>
      <div id="importProgress" class="field hidden"><label id="importProgressLabel" for="importProgressBar">Processando importação</label><progress id="importProgressBar"></progress></div>
      <div class="dialog-actions"><button id="confirmImport" class="btn btn-primary" type="submit" disabled>Confirmar importação</button></div>
    </form>`;
  document.body.appendChild(dialog);
  const $ = (id) => dialog.querySelector(`#${id}`);
  const form = $("importForm");
  let busy = false;
  let preview = null;
  const updateAccess = () => {
    const allowed = Boolean(sessionStorage.getItem("kova_token")) && ["comprador", "administrador"].includes(sessionStorage.getItem("kova_role"));
    button.classList.toggle("hidden", !allowed);
    if (!allowed && dialog.open) dialog.close();
  };
  const clearPreview = () => {
    preview = null;
    $("importPreview").classList.add("hidden");
    $("importRows").replaceChildren();
    $("confirmImport").disabled = true;
    $("importError").textContent = "";
    $("importStatus").textContent = "";
    $("importTenderName").required = false;
    $("importTenderNumber").required = false;
    $("importExpiration").required = false;
  };
  const updateFileType = () => {
    const tender = $("importType").value === "pregoes";
    const models = {
      pregoes: ["pregão", "modelo-pregao.xlsx"],
      fornecedores: ["fornecedores", "modelo-fornecedores.xlsx"],
      itens: ["itens", "modelo-itens.xlsx"]
    };
    const [label, filename] = models[$("importType").value];
    $("importFileLabel").textContent = tender ? "Planilha de pregão (.xlsx, até 5 MB)" : "Planilha Excel ou homologação em PDF (até 5 MB)";
    $("importFile").accept = tender ? ".xlsx" : ".xlsx,.pdf,application/pdf";
    $("downloadImportTemplate").href = new URL(filename, templateBase).href;
    $("downloadImportTemplate").textContent = `Baixar modelo de ${label} em Excel`;
  };
  const setBusy = (value, label = "") => {
    busy = value;
    $("importProgress").classList.toggle("hidden", !value);
    $("importProgressLabel").textContent = label;
    $("closeImport").disabled = value;
    $("previewImport").disabled = value;
    $("importType").disabled = value;
    $("importFile").disabled = value;
    $("confirmImport").disabled = value || !preview;
  };
  const column = (label, field, options = {}) => ({ label, field, ...options });
  const columns = (type) => {
    const supplier = [column("Fornecedor", "supplierName", { max: 120 }), column("CPF/CNPJ", "supplierCnpj", { max: 18 })];
    const product = [column("Descrição completa", "description", { max: 2000 }), column("Unidade", "unit", { max: 20 })];
    if (type === "fornecedores") return [...supplier,
      column("Endereço", "address", { max: 300, optional: true }), column("Telefone", "phone", { max: 30, optional: true }),
      column("E-mail", "email", { max: 254, optional: true }), column("CEP", "cep", { max: 9, optional: true }),
      column("Número", "supplierNumber", { max: 30, optional: true }), column("Complemento", "complement", { max: 120, optional: true }),
      column("Observação", "observation", { max: 500, optional: true })];
    if (type === "itens") return [column("Nome abreviado", "shortName", { max: 100 }), ...product];
    return [column("Lote", "lot", { numeric: true, min: 1, step: 1 }), column("Item", "number", { numeric: true, min: 1, step: 1 }),
      product[0], column("Marca", "brand", { max: 120, optional: true }), product[1], column("Quantidade", "quantity", { numeric: true, min: 1, step: 1 }),
      column("Preço unitário", "price", { numeric: true, min: 0, step: 0.01, optional: true }),
      ...[supplier[1], supplier[0]].map((field) => ({ ...field, optional: true }))];
  };
  const showPreview = (data) => {
    const type = $("importType").value;
    const unique = new Set();
    const records = data.items.filter((item) => {
      if (type === "pregoes" || /\.xlsx$/i.test($("importFile").files[0].name)) return true;
      const key = type === "fornecedores" ? item.supplierCnpj : `${item.description.trim().toLocaleLowerCase("pt-BR")}\u0000${item.unit.trim().toLocaleLowerCase("pt-BR")}`;
      if (unique.has(key)) return false;
      unique.add(key);
      return true;
    });
    preview = { type, records };
    $("importTenderField").classList.toggle("hidden", type !== "pregoes");
    $("importNumberField").classList.toggle("hidden", type !== "pregoes");
    $("importExpirationField").classList.toggle("hidden", type !== "pregoes");
    $("importTenderName").required = type === "pregoes";
    $("importTenderNumber").required = type === "pregoes";
    $("importExpiration").required = type === "pregoes";
    $("importTenderName").value = data.name;
    $("importTenderNumber").value = data.number;
    $("importExpiration").value = data.expiresOn || "";
    const fields = columns(type);
    const header = document.createElement("tr");
    fields.forEach(({ label }) => {
      const th = document.createElement("th");
      th.textContent = label;
      header.appendChild(th);
    });
    $("importHead").replaceChildren(header);
    const rows = records.map((record, index) => {
      const row = document.createElement("tr");
      fields.forEach(({ label, field, numeric, min, step, max, optional }) => {
        const cell = document.createElement("td");
        const input = document.createElement(field === "description" ? "textarea" : "input");
        input.dataset.field = field;
        input.setAttribute("aria-label", `${label}, registro ${index + 1}`);
        input.required = !optional;
        if (numeric) {
          input.type = "number";
          input.min = String(min);
          input.max = "1000000000";
          input.step = String(step);
        } else if (max) input.maxLength = max;
        input.value = String(record[field] ?? (field === "shortName" ? record.description.trim().replace(/\s+/g, " ").slice(0, 100).trimEnd() : ""));
        if (field === "price") window.OrderData.bindUnitPriceInput(input);
        cell.appendChild(input);
        row.appendChild(cell);
      });
      if (type === "pregoes") {
        const supplierName = row.querySelector('[data-field="supplierName"]');
        const supplierCnpj = row.querySelector('[data-field="supplierCnpj"]');
        const updateWinner = () => {
          const awarded = Boolean(supplierName.value.trim() || supplierCnpj.value.trim());
          [supplierName, supplierCnpj, row.querySelector('[data-field="brand"]'), row.querySelector('[data-field="price"]')]
            .forEach((input) => { input.required = awarded; });
        };
        supplierName.addEventListener("input", updateWinner);
        supplierCnpj.addEventListener("input", updateWinner);
        updateWinner();
      }
      return row;
    });
    $("importRows").replaceChildren(...rows);
    $("importHint").textContent = type === "pregoes"
      ? `${records.length} ite${records.length === 1 ? "m" : "ns"}. Informe quantidades inteiras. Deixe fornecedor e CPF/CNPJ vazios para itens desertos. O saldo será compartilhado entre os departamentos.`
      : `${records.length} registros. Para informar contatos, preencha endereço, telefone e e-mail. Cadastros existentes não serão alterados.`;
    if (type === "itens") $("importHint").textContent = `${records.length} registros. Unidades ainda não cadastradas serão criadas.`;
    $("importPreview").classList.remove("hidden");
    $("confirmImport").disabled = !records.length;
  };
  button.addEventListener("click", () => { form.reset(); clearPreview(); updateFileType(); dialog.showModal(); });
  $("closeImport").addEventListener("click", () => { if (!busy) dialog.close(); });
  dialog.addEventListener("cancel", (event) => { if (busy) event.preventDefault(); });
  $("importType").addEventListener("change", () => { $("importFile").value = ""; clearPreview(); updateFileType(); });
  $("importFile").addEventListener("change", clearPreview);
  $("previewImport").addEventListener("click", async () => {
    clearPreview();
    if (!$("importFile").files.length) { $("importError").textContent = "Selecione um arquivo para importar."; return; }
    setBusy(true, "Gerando prévia...");
    try {
      const body = new FormData();
      body.append("type", $("importType").value);
      body.append("file", $("importFile").files[0]);
      const data = await window.OrderData.request("/api/imports/preview", { method: "POST", auth: true, body });
      if (!data || !Array.isArray(data.items) || !data.items.length || typeof data.name !== "string" || typeof data.number !== "string") {
        throw new Error("A API retornou uma prévia inválida.");
      }
      showPreview(data);
    } catch (error) { $("importError").textContent = error.message; }
    finally { setBusy(false); }
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!preview || !form.reportValidity()) return;
    $("importError").textContent = "";
    $("importStatus").textContent = "";
    const items = [...$("importRows").rows].map((row) => {
      const result = {};
      row.querySelectorAll("[data-field]").forEach((input) => {
        result[input.dataset.field] = input.type === "number" ? (input.value === "" ? null : Number(input.value)) : input.value.trim();
      });
      return result;
    });
    const body = { type: preview.type, name: $("importTenderName").value.trim(), number: $("importTenderNumber").value.trim(),
      expiresOn: $("importExpiration").value };
    if (preview.type === "pregoes") {
      body.batches = [];
      for (let index = 0; index < items.length; index += 200) body.batches.push(items.slice(index, index + 200));
    } else {
      body.items = items;
    }
    setBusy(true, "Importando registros...");
    try {
      const result = await window.OrderData.request("/api/imports", { method: "POST", auth: true,
        body: JSON.stringify(body) });
      preview = null;
      $("importStatus").textContent = `Importação concluída: ${result.suppliers} fornecedor(es), ${result.units} unidade(s) e ${result.items} ite${result.items === 1 ? "m" : "ns"} criado${result.items === 1 ? "" : "s"}.${result.tenderId ? " Pregão criado com saldo de uso geral." : ""}`;
      window.dispatchEvent(new Event("catalogimport"));
    } catch (error) { $("importError").textContent = error.message; }
    finally { setBusy(false); }
  });
  window.addEventListener("authchange", updateAccess);
  updateAccess();
})();
