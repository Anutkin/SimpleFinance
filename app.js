let state = null;
let originalDocumentTitle = document.title;
let activePrintTitle = "";

const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "THB",
});

const els = {
  viewTitle: document.querySelector("#viewTitle"),
  navItems: document.querySelectorAll(".nav-item"),
  views: document.querySelectorAll(".view"),
  companyForm: document.querySelector("#companyForm"),
  customerForm: document.querySelector("#customerForm"),
  invoiceForm: document.querySelector("#invoiceForm"),
  receiptForm: document.querySelector("#receiptForm"),
  invoiceItems: document.querySelector("#invoiceItems"),
  lineTemplate: document.querySelector("#lineItemTemplate"),
  printDialog: document.querySelector("#printDialog"),
  printArea: document.querySelector("#printArea"),
  printHost: document.querySelector("#printHost"),
};

document.addEventListener("DOMContentLoaded", async () => {
  bindNavigation();
  bindForms();
  bindButtons();
  await loadData();
  renderAll();
});

async function loadData() {
  state = await apiFetch("/api/bootstrap");
}

async function apiFetch(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: "Request failed" }));
    throw new Error(error.message || "Request failed");
  }
  if (response.status === 204) return null;
  return response.json();
}

function bindNavigation() {
  els.navItems.forEach((button) => {
    button.addEventListener("click", () => showView(button.dataset.view));
  });

  document.querySelectorAll("[data-view-jump]").forEach((button) => {
    button.addEventListener("click", () => showView(button.dataset.viewJump));
  });
}

function bindButtons() {
  document.querySelector("#quickInvoiceButton").addEventListener("click", () => {
    showView("invoices");
    startInvoice();
  });
  document.querySelector("#resetDemoButton").addEventListener("click", async () => {
    await apiFetch("/api/demo/reset", { method: "POST" });
    await loadData();
    renderAll();
  });
  document.querySelector("#newCustomerButton").addEventListener("click", clearCustomerForm);
  document.querySelector("#cancelCustomerButton").addEventListener("click", clearCustomerForm);
  document.querySelector("#newInvoiceButton").addEventListener("click", startInvoice);
  document.querySelector("#clearInvoiceButton").addEventListener("click", startInvoice);
  document.querySelector("#addInvoiceItemButton").addEventListener("click", () => addItemRow());
  document.querySelector("#newReceiptButton").addEventListener("click", startReceipt);
  document.querySelector("#clearReceiptButton").addEventListener("click", startReceipt);
  document.querySelector("#closePrintButton").addEventListener("click", () => closePrintPreview());
  document.querySelector("#printButton").addEventListener("click", () => {
    if (activePrintTitle) document.title = activePrintTitle;
    window.print();
  });
  window.addEventListener("afterprint", () => {
    document.title = originalDocumentTitle;
  });
  document.querySelector("#invoiceVat").addEventListener("input", updateInvoiceTotals);
  document.querySelector("#receiptInvoice").addEventListener("change", syncReceiptInvoice);
}

function bindForms() {
  els.companyForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    state.company = await apiFetch("/api/company", {
      method: "PUT",
      body: JSON.stringify({
        name: value("#companyName"),
        taxId: value("#companyTaxId"),
        address: value("#companyAddress"),
        phone: value("#companyPhone"),
        email: value("#companyEmail"),
        website: value("#companyWebsite"),
        preparedBy: value("#companyPreparedBy"),
        bankName: value("#companyBankName"),
        accountName: value("#companyAccountName"),
        accountNumber: value("#companyAccountNumber"),
      }),
    });
    renderAll();
  });

  els.customerForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const id = value("#customerId");
    const payload = {
      name: value("#customerName"),
      address: value("#customerAddress"),
      taxId: value("#customerTaxId"),
      phone: value("#customerPhone"),
      email: value("#customerEmail"),
    };
    if (id) {
      await apiFetch(`/api/customers/${id}`, { method: "PUT", body: JSON.stringify(payload) });
    } else {
      await apiFetch("/api/customers", { method: "POST", body: JSON.stringify(payload) });
    }
    await loadData();
    clearCustomerForm();
    renderAll();
  });

  els.invoiceForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const id = value("#invoiceId");
    const payload = {
      number: value("#invoiceNumber"),
      customerId: value("#invoiceCustomer"),
      date: value("#invoiceDate"),
      dueDate: value("#invoiceDueDate"),
      vat: numberValue("#invoiceVat"),
      status: value("#invoiceStatus"),
      notes: value("#invoiceNotes"),
      items: readItemRows(),
    };
    if (id) {
      await apiFetch(`/api/invoices/${id}`, { method: "PUT", body: JSON.stringify(payload) });
    } else {
      await apiFetch("/api/invoices", { method: "POST", body: JSON.stringify(payload) });
    }
    await loadData();
    startInvoice();
    renderAll();
  });

  els.receiptForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const id = value("#receiptId");
    const payload = {
      number: value("#receiptNumber"),
      invoiceId: value("#receiptInvoice"),
      date: value("#receiptDate"),
      method: value("#receiptMethod"),
      amount: numberValue("#receiptAmount"),
      paymentRef: value("#receiptPaymentRef"),
      notes: value("#receiptNotes"),
    };
    if (id) {
      await apiFetch(`/api/receipts/${id}`, { method: "PUT", body: JSON.stringify(payload) });
    } else {
      await apiFetch("/api/receipts", { method: "POST", body: JSON.stringify(payload) });
    }
    await loadData();
    startReceipt();
    renderAll();
  });
}

function showView(name) {
  els.navItems.forEach((item) => item.classList.toggle("active", item.dataset.view === name));
  els.views.forEach((view) => view.classList.toggle("active", view.id === `${name}View`));
  els.viewTitle.textContent = titleCase(name);
}

function renderAll() {
  renderCompany();
  renderCustomers();
  renderInvoiceOptions();
  renderReceiptOptions();
  renderInvoices();
  renderReceipts();
  renderDashboard();
  if (!value("#invoiceId")) startInvoice(false);
  if (!value("#receiptId")) startReceipt(false);
}

function renderCompany() {
  setValue("#companyName", state.company.name);
  setValue("#companyTaxId", state.company.taxId);
  setValue("#companyAddress", state.company.address);
  setValue("#companyPhone", state.company.phone);
  setValue("#companyEmail", state.company.email);
  setValue("#companyWebsite", state.company.website);
  setValue("#companyPreparedBy", state.company.preparedBy);
  setValue("#companyBankName", state.company.bankName);
  setValue("#companyAccountName", state.company.accountName);
  setValue("#companyAccountNumber", state.company.accountNumber);
}

function renderCustomers() {
  const body = document.querySelector("#customersBody");
  body.innerHTML = state.customers.map((customer) => `
    <tr>
      <td><strong>${escapeHtml(customer.name)}</strong><br><span>${escapeHtml(customer.email || "")}</span></td>
      <td>${escapeHtml(customer.taxId || "-")}</td>
      <td>${escapeHtml(customer.phone || "-")}</td>
      <td class="row-actions">
        <button class="small-button" type="button" data-edit-customer="${customer.id}">Edit</button>
        <button class="small-button danger" type="button" data-delete-customer="${customer.id}">Delete</button>
      </td>
    </tr>
  `).join("") || emptyRow(4, "No customers yet");

  body.querySelectorAll("[data-edit-customer]").forEach((button) => {
    button.addEventListener("click", () => editCustomer(button.dataset.editCustomer));
  });
  body.querySelectorAll("[data-delete-customer]").forEach((button) => {
    button.addEventListener("click", () => deleteCustomer(button.dataset.deleteCustomer));
  });
}

function renderInvoiceOptions() {
  const options = state.customers.map((customer) => (
    `<option value="${customer.id}">${escapeHtml(customer.name)}</option>`
  )).join("");
  document.querySelector("#invoiceCustomer").innerHTML = options || "<option value=''>Add a customer first</option>";
}

function renderReceiptOptions() {
  const options = state.invoices.map((invoice) => {
    const customer = findCustomer(invoice.customerId);
    return `<option value="${invoice.id}">${escapeHtml(invoice.number)} - ${escapeHtml(customer?.name || "Unknown customer")}</option>`;
  }).join("");
  document.querySelector("#receiptInvoice").innerHTML = options || "<option value=''>Create an invoice first</option>";
}

function renderInvoices() {
  const body = document.querySelector("#invoicesBody");
  body.innerHTML = state.invoices.map((invoice) => invoiceRow(invoice)).join("") || emptyRow(6, "No invoices yet");
  body.querySelectorAll("[data-edit-invoice]").forEach((button) => {
    button.addEventListener("click", () => editInvoice(button.dataset.editInvoice));
  });
  body.querySelectorAll("[data-print-invoice]").forEach((button) => {
    button.addEventListener("click", () => printInvoice(button.dataset.printInvoice));
  });
  body.querySelectorAll("[data-receipt-from-invoice]").forEach((button) => {
    button.addEventListener("click", () => {
      showView("receipts");
      startReceipt(true, button.dataset.receiptFromInvoice);
    });
  });
}

function invoiceRow(invoice) {
  const customer = findCustomer(invoice.customerId);
  const totals = calculateInvoice(invoice);
  return `
    <tr>
      <td><strong>${escapeHtml(invoice.number)}</strong></td>
      <td>${escapeHtml(customer?.name || "Unknown customer")}</td>
      <td>${formatDate(invoice.date)}</td>
      <td><span class="status ${invoice.status}">${escapeHtml(invoice.status)}</span></td>
      <td class="right">${money.format(totals.total)}</td>
      <td class="row-actions">
        <button class="small-button" type="button" data-edit-invoice="${invoice.id}">Edit</button>
        <button class="small-button primary" type="button" data-print-invoice="${invoice.id}">Print</button>
        <button class="small-button primary" type="button" data-receipt-from-invoice="${invoice.id}">Receipt</button>
      </td>
    </tr>
  `;
}

function renderReceipts() {
  const body = document.querySelector("#receiptsBody");
  body.innerHTML = state.receipts.map((receipt) => {
    const invoice = findInvoice(receipt.invoiceId);
    const customer = invoice ? findCustomer(invoice.customerId) : null;
    return `
      <tr>
        <td><strong>${escapeHtml(receipt.number)}</strong></td>
        <td>${escapeHtml(invoice?.number || "-")}</td>
        <td>${escapeHtml(customer?.name || "Unknown customer")}</td>
        <td>${formatDate(receipt.date)}</td>
        <td class="right">${money.format(receipt.amount)}</td>
        <td class="row-actions">
          <button class="small-button" type="button" data-edit-receipt="${receipt.id}">Edit</button>
          <button class="small-button primary" type="button" data-print-receipt="${receipt.id}">Print</button>
        </td>
      </tr>
    `;
  }).join("") || emptyRow(6, "No receipts yet");

  body.querySelectorAll("[data-edit-receipt]").forEach((button) => {
    button.addEventListener("click", () => editReceipt(button.dataset.editReceipt));
  });
  body.querySelectorAll("[data-print-receipt]").forEach((button) => {
    button.addEventListener("click", () => printReceipt(button.dataset.printReceipt));
  });
}

function renderDashboard() {
  document.querySelector("#statInvoices").textContent = state.invoices.length;
  document.querySelector("#statUnpaid").textContent = state.invoices.filter((item) => item.status !== "paid").length;
  document.querySelector("#statReceipts").textContent = state.receipts.length;
  document.querySelector("#statReceived").textContent = money.format(
    state.receipts.reduce((sum, receipt) => sum + Number(receipt.amount || 0), 0)
  );
  document.querySelector("#recentInvoicesBody").innerHTML = state.invoices
    .slice(-5)
    .reverse()
    .map((invoice) => {
      const customer = findCustomer(invoice.customerId);
      return `
        <tr>
          <td>${escapeHtml(invoice.number)}</td>
          <td>${escapeHtml(customer?.name || "Unknown customer")}</td>
          <td>${formatDate(invoice.date)}</td>
          <td><span class="status ${invoice.status}">${escapeHtml(invoice.status)}</span></td>
          <td class="right">${money.format(calculateInvoice(invoice).total)}</td>
        </tr>
      `;
    }).join("") || emptyRow(5, "No invoices yet");
}

function startInvoice(reset = true) {
  if (reset) els.invoiceForm.reset();
  setValue("#invoiceId", "");
  setValue("#invoiceNumber", state.nextNumbers.invoice);
  setValue("#invoiceDate", today());
  setValue("#invoiceDueDate", addDays(7));
  setValue("#invoiceVat", 7);
  setValue("#invoiceStatus", "draft");
  els.invoiceItems.innerHTML = "";
  addItemRow();
  updateInvoiceTotals();
}

function editInvoice(id) {
  const invoice = findInvoice(id);
  if (!invoice) return;
  setValue("#invoiceId", invoice.id);
  setValue("#invoiceNumber", invoice.number);
  setValue("#invoiceCustomer", invoice.customerId);
  setValue("#invoiceDate", invoice.date);
  setValue("#invoiceDueDate", invoice.dueDate);
  setValue("#invoiceVat", invoice.vat);
  setValue("#invoiceStatus", invoice.status);
  setValue("#invoiceNotes", invoice.notes);
  els.invoiceItems.innerHTML = "";
  invoice.items.forEach((item) => addItemRow(item));
  updateInvoiceTotals();
}

function addItemRow(item = {}) {
  const row = els.lineTemplate.content.firstElementChild.cloneNode(true);
  row.querySelector(".item-description").value = item.description || "";
  row.querySelector(".item-code").value = item.code || "";
  row.querySelector(".item-qty").value = item.qty ?? 1;
  row.querySelector(".item-price").value = item.price ?? 0;
  row.querySelector(".item-discount").value = item.discount ?? 0;
  row.querySelector(".remove-item").addEventListener("click", () => {
    row.remove();
    if (!els.invoiceItems.children.length) addItemRow();
    updateInvoiceTotals();
  });
  row.querySelectorAll("input").forEach((input) => input.addEventListener("input", updateInvoiceTotals));
  els.invoiceItems.appendChild(row);
}

function readItemRows() {
  return [...els.invoiceItems.querySelectorAll(".item-row")].map((row) => ({
    code: row.querySelector(".item-code").value,
    description: row.querySelector(".item-description").value,
    qty: Number(row.querySelector(".item-qty").value || 0),
    price: Number(row.querySelector(".item-price").value || 0),
    discount: Number(row.querySelector(".item-discount").value || 0),
  })).filter((item) => item.description);
}

function updateInvoiceTotals() {
  const invoice = {
    vat: numberValue("#invoiceVat"),
    items: readItemRows(),
  };
  document.querySelector("#invoiceTotals").innerHTML = totalsHtml(calculateInvoice(invoice));
}

function startReceipt(reset = true, invoiceId = "") {
  if (reset) els.receiptForm.reset();
  setValue("#receiptId", "");
  setValue("#receiptNumber", state.nextNumbers.receipt);
  setValue("#receiptDate", today());
  if (invoiceId) setValue("#receiptInvoice", invoiceId);
  syncReceiptInvoice();
}

function editReceipt(id) {
  const receipt = state.receipts.find((item) => item.id === id);
  if (!receipt) return;
  setValue("#receiptId", receipt.id);
  setValue("#receiptNumber", receipt.number);
  setValue("#receiptInvoice", receipt.invoiceId);
  setValue("#receiptDate", receipt.date);
  setValue("#receiptMethod", receipt.method);
  setValue("#receiptAmount", receipt.amount);
  setValue("#receiptPaymentRef", receipt.paymentRef);
  setValue("#receiptNotes", receipt.notes);
  syncReceiptInvoice(false);
}

function syncReceiptInvoice(fillAmount = true) {
  const invoice = findInvoice(value("#receiptInvoice"));
  if (!invoice) {
    setValue("#receiptAmount", 0);
    document.querySelector("#receiptSummary").innerHTML = "";
    return;
  }
  const total = calculateInvoice(invoice).total;
  if (fillAmount) setValue("#receiptAmount", total);
  document.querySelector("#receiptSummary").innerHTML = `
    <div class="total-line"><span>Invoice total</span><strong>${money.format(total)}</strong></div>
    <div class="total-line"><span>Customer</span><strong>${escapeHtml(findCustomer(invoice.customerId)?.name || "")}</strong></div>
  `;
}

function clearCustomerForm() {
  els.customerForm.reset();
  setValue("#customerId", "");
}

function editCustomer(id) {
  const customer = findCustomer(id);
  if (!customer) return;
  setValue("#customerId", customer.id);
  setValue("#customerName", customer.name);
  setValue("#customerAddress", customer.address);
  setValue("#customerTaxId", customer.taxId);
  setValue("#customerPhone", customer.phone);
  setValue("#customerEmail", customer.email);
}

async function deleteCustomer(id) {
  try {
    await apiFetch(`/api/customers/${id}`, { method: "DELETE" });
    await loadData();
    renderAll();
  } catch (error) {
    alert(error.message);
  }
}

function printInvoice(id) {
  const invoice = findInvoice(id);
  if (!invoice) return;
  const customer = findCustomer(invoice.customerId);
  const totals = calculateInvoice(invoice);
  openPrint(documentHtml({
    titleThai: "ใบแจ้งหนี้/ใบกำกับภาษี",
    titleEnglish: "Invoice/Tax Invoice",
    number: invoice.number,
    dateLabel: "Issue date",
    date: invoice.date,
    secondaryLabel: "Due date",
    secondaryDate: invoice.dueDate,
    refLabel: "Ref",
    refValue: "-",
    customer,
    items: invoice.items,
    totals,
    notes: invoice.notes,
    kind: "invoice",
  }), invoice.number);
}

function printReceipt(id) {
  const receipt = state.receipts.find((item) => item.id === id);
  if (!receipt) return;
  const invoice = findInvoice(receipt.invoiceId);
  const customer = invoice ? findCustomer(invoice.customerId) : null;
  openPrint(documentHtml({
    titleThai: "ใบเสร็จรับเงิน",
    titleEnglish: "Receipt",
    number: receipt.number,
    dateLabel: "Receipt date",
    date: receipt.date,
    secondaryLabel: "Ref",
    secondaryDate: invoice?.number || "-",
    refLabel: "Ref",
    refValue: invoice?.number || "-",
    customer,
    receipt,
    items: invoice?.items || [],
    totals: invoice ? calculateInvoice(invoice) : { subtotal: 0, vatAmount: 0, total: receipt.amount },
    notes: receipt.notes,
    kind: "receipt",
  }), receipt.number);
}

function openPrint(html, title) {
  activePrintTitle = title || "";
  if (activePrintTitle) document.title = activePrintTitle;
  els.printArea.innerHTML = html;
  els.printHost.innerHTML = html;
  els.printDialog.showModal();
}

function closePrintPreview() {
  els.printDialog.close();
  els.printArea.innerHTML = "";
  els.printHost.innerHTML = "";
  activePrintTitle = "";
  document.title = originalDocumentTitle;
}

function documentHtml(data) {
  return ["ต้นฉบับ / original", "สำเนา / copy"].map((copyLabel) => printPageHtml(data, copyLabel)).join("");
}

function printPageHtml(data, copyLabel) {
  return `
    <article class="print-document peak-document">
      <header class="print-document-heading">
        <div>
          <h1>${escapeHtml(data.titleThai)}</h1>
          <h2>${escapeHtml(data.titleEnglish)}</h2>
        </div>
        <p>( ${copyLabel} )</p>
      </header>

      <section class="print-top-grid">
        <div class="print-customer">
          <p><strong>ลูกค้า / Customer</strong> ${escapeHtml(data.customer?.name || "Unknown customer")}</p>
          <p><strong>ที่อยู่ / Address</strong> ${escapeHtml(data.customer?.address || "")}</p>
          <p><strong>เลขผู้เสียภาษี / Tax ID</strong> ${escapeHtml(data.customer?.taxId || "-")} <strong>E:</strong> ${escapeHtml(data.customer?.email || "-")}</p>
          <p><strong>ผู้ติดต่อ / Attention</strong> - <strong>T:</strong> ${escapeHtml(data.customer?.phone || "-")}</p>
        </div>
        <div class="print-meta">
          <div><span>เลขที่ / No.</span><strong>${escapeHtml(data.number)}</strong></div>
          <div><span>วันที่ / Issue Date</span><strong>${formatDate(data.date)}</strong></div>
          ${data.kind === "invoice" ? `<div><span>ครบกำหนด / Due Date</span><strong>${formatDate(data.secondaryDate)}</strong></div>` : ""}
          <div><span>อ้างอิง / Ref</span><strong>${escapeHtml(data.refValue || data.secondaryDate || "-")}</strong></div>
        </div>
      </section>

      <section class="issuer-block">
        <div>
          <h3>ผู้ออก<br><span>Issuer</span></h3>
        </div>
        <div>
          <strong>${escapeHtml(state.company.name)}</strong>
          <p>${escapeHtml(state.company.address)}</p>
          <p><strong>เลขผู้เสียภาษี / Tax ID</strong> ${escapeHtml(state.company.taxId || "-")}</p>
          <p><strong>T:</strong> ${escapeHtml(state.company.phone || "-")} <strong>E:</strong> ${escapeHtml(state.company.email || "-")}</p>
          <p><strong>W:</strong> ${escapeHtml(state.company.website || "-")}</p>
        </div>
      </section>

      <section class="print-items">
        <table>
          <thead>
            <tr>
              <th>รหัส<br>ID No.</th>
              <th>คำอธิบาย<br>Description</th>
              <th class="right">จำนวน<br>Quantity</th>
              <th class="right">ราคาต่อหน่วย<br>Unit Price</th>
              <th class="right">มูลค่าก่อนภาษี<br>Pre-Tax Amount</th>
            </tr>
          </thead>
          <tbody>
            ${data.items.map((item) => `
              <tr>
                <td>${escapeHtml(item.code || "-")}</td>
                <td>${escapeHtml(item.description)}</td>
                <td class="right">${formatNumber(item.qty)}</td>
                <td class="right">${formatCurrencyNumber(item.price)}</td>
                <td class="right">${formatCurrencyNumber(item.qty * item.price - item.discount)}</td>
              </tr>
            `).join("")}
            ${Array.from({ length: Math.max(0, 4 - data.items.length) }, () => `<tr class="blank-row"><td>&nbsp;</td><td></td><td></td><td></td><td></td></tr>`).join("")}
          </tbody>
        </table>
      </section>

      <section class="summary-grid">
        <div>
          <strong>หมายเหตุ / Remarks</strong>
          <p>${escapeHtml(data.notes || "-")}</p>
        </div>
        <div class="thai-totals">
          <div><span>ราคาสุทธิสินค้าที่เสียภาษี (บาท) / Pre-VAT Amount</span><strong>${formatCurrencyNumber(data.totals.subtotal)}</strong></div>
          <div><span>ภาษีมูลค่าเพิ่ม (บาท) / VAT</span><strong>${formatCurrencyNumber(data.totals.vatAmount)}</strong></div>
          <div><span>จำนวนเงินรวมทั้งสิ้น (บาท) / Grand Total</span><strong>${formatCurrencyNumber(data.totals.total)}</strong></div>
        </div>
      </section>

      <p class="amount-words"><strong>จำนวนเงินรวมทั้งสิ้น</strong> ${thaiBahtText(data.totals.total)}</p>

      <section class="payment-signature-grid">
        ${data.kind === "invoice" ? `
          <div class="payment-block">
            <strong>การชำระเงิน / Payment</strong>
            <table>
              <thead><tr><th>ธนาคาร</th><th>ชื่อบัญชี</th><th>เลขที่บัญชี</th></tr></thead>
              <tbody><tr>
                <td>• ${escapeHtml(state.company.bankName || "-")}</td>
                <td>${escapeHtml(state.company.accountName || state.company.name)}</td>
                <td>${escapeHtml(state.company.accountNumber || "-")}</td>
              </tr></tbody>
            </table>
          </div>
        ` : "<div></div>"}
        <div class="signature-grid">
          <div>
            <p>อนุมัติโดย / Approved by</p>
            <span></span>
            <p>วันที่ / Date ..............................</p>
          </div>
          <div>
            <p>${data.kind === "receipt" ? "รับชำระ / Received by" : "ผู้รับใบแจ้งหนี้ / Accepted by"}</p>
            <span></span>
            <p>วันที่ / Date ..............................</p>
          </div>
        </div>
      </section>
      <p class="prepared">หน้า 1/1</p>
    </article>
  `;
}

function calculateInvoice(invoice) {
  const subtotal = invoice.items.reduce((sum, item) => {
    return sum + Math.max(0, Number(item.qty || 0) * Number(item.price || 0) - Number(item.discount || 0));
  }, 0);
  const vatAmount = subtotal * (Number(invoice.vat || 0) / 100);
  return { subtotal, vatAmount, total: subtotal + vatAmount };
}

function totalsHtml(totals) {
  return `
    <div class="total-line"><span>Subtotal</span><strong>${money.format(totals.subtotal)}</strong></div>
    <div class="total-line"><span>VAT</span><strong>${money.format(totals.vatAmount)}</strong></div>
    <div class="total-line grand"><span>Total</span><strong>${money.format(totals.total)}</strong></div>
  `;
}

function findCustomer(id) {
  return state.customers.find((customer) => customer.id === id);
}

function findInvoice(id) {
  return state.invoices.find((invoice) => invoice.id === id);
}

function titleCase(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function addDays(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function formatDate(value) {
  if (!value) return "-";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  return new Date(`${value}T00:00:00`).toLocaleDateString("en-GB");
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function formatCurrencyNumber(value) {
  return Number(value || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function thaiBahtText(value) {
  const number = Math.round(Number(value || 0) * 100) / 100;
  const baht = Math.floor(number);
  const satang = Math.round((number - baht) * 100);
  const bahtText = `${thaiIntegerText(baht)}บาท`;
  return satang ? `${bahtText}${thaiIntegerText(satang)}สตางค์` : `${bahtText}ถ้วน`;
}

function thaiIntegerText(value) {
  if (value === 0) return "ศูนย์";
  const digits = ["ศูนย์", "หนึ่ง", "สอง", "สาม", "สี่", "ห้า", "หก", "เจ็ด", "แปด", "เก้า"];
  const units = ["", "สิบ", "ร้อย", "พัน", "หมื่น", "แสน"];
  const textGroup = (group) => {
    const chars = String(group).padStart(6, "0").split("").map(Number);
    let text = "";
    chars.forEach((digit, index) => {
      if (!digit) return;
      const position = 5 - index;
      if (position === 1 && digit === 1) text += "สิบ";
      else if (position === 1 && digit === 2) text += "ยี่สิบ";
      else if (position === 0 && digit === 1 && text) text += "เอ็ด";
      else text += `${digits[digit]}${units[position]}`;
    });
    return text;
  };
  const groups = [];
  let remaining = value;
  while (remaining > 0) {
    groups.unshift(remaining % 1000000);
    remaining = Math.floor(remaining / 1000000);
  }
  return groups.map((group, index) => {
    const text = textGroup(group);
    return index < groups.length - 1 ? `${text}ล้าน` : text;
  }).join("");
}

function value(selector) {
  return document.querySelector(selector).value.trim();
}

function numberValue(selector) {
  return Number(document.querySelector(selector).value || 0);
}

function setValue(selector, value) {
  document.querySelector(selector).value = value ?? "";
}

function emptyRow(columns, text) {
  return `<tr><td class="empty" colspan="${columns}">${text}</td></tr>`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}
