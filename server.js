const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { existsSync, mkdirSync } = require("node:fs");
const { extname, join, normalize } = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { randomUUID } = require("node:crypto");

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const DATA_DIR = join(ROOT, "data");
const DB_PATH = join(DATA_DIR, "simplefinance.sqlite");

if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR);

const db = new DatabaseSync(DB_PATH);
db.exec("PRAGMA foreign_keys = ON");
db.exec(`
  CREATE TABLE IF NOT EXISTS company_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    name TEXT NOT NULL,
    tax_id TEXT,
    address TEXT NOT NULL,
    phone TEXT,
    email TEXT,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS customers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    address TEXT NOT NULL,
    tax_id TEXT,
    phone TEXT,
    email TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS invoices (
    id TEXT PRIMARY KEY,
    number TEXT NOT NULL UNIQUE,
    customer_id TEXT NOT NULL REFERENCES customers(id),
    issue_date TEXT NOT NULL,
    due_date TEXT NOT NULL,
    vat REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'draft',
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS invoice_items (
    id TEXT PRIMARY KEY,
    invoice_id TEXT NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
    code TEXT,
    description TEXT NOT NULL,
    qty REAL NOT NULL,
    price REAL NOT NULL,
    discount REAL NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS receipts (
    id TEXT PRIMARY KEY,
    number TEXT NOT NULL UNIQUE,
    invoice_id TEXT NOT NULL REFERENCES invoices(id),
    receipt_date TEXT NOT NULL,
    method TEXT NOT NULL,
    amount REAL NOT NULL,
    payment_ref TEXT,
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS document_sequences (
    type TEXT PRIMARY KEY,
    current_value INTEGER NOT NULL
  );
`);

migrate();
seedIfEmpty();

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname.startsWith("/api/")) {
      await handleApi(req, res, url);
      return;
    }
    await serveStatic(req, res, url.pathname);
  } catch (error) {
    sendJson(res, 500, { message: error.message || "Server error" });
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`SimpleFinance running at http://127.0.0.1:${PORT}`);
});

async function handleApi(req, res, url) {
  const method = req.method;
  const path = url.pathname;

  if (method === "GET" && path === "/api/bootstrap") {
    sendJson(res, 200, bootstrap());
    return;
  }

  if (method === "POST" && path === "/api/demo/reset") {
    resetDemoData();
    sendJson(res, 200, bootstrap());
    return;
  }

  if (method === "PUT" && path === "/api/company") {
    const body = await readJson(req);
    validateRequired(body, ["name", "address"]);
    const now = timestamp();
    db.prepare(`
      INSERT INTO company_settings (id, name, tax_id, address, phone, email, updated_at)
      VALUES (1, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        tax_id = excluded.tax_id,
        address = excluded.address,
        phone = excluded.phone,
        email = excluded.email,
        updated_at = excluded.updated_at
    `).run(body.name, body.taxId || "", body.address, body.phone || "", body.email || "", now);
    db.prepare(`
      UPDATE company_settings
      SET website = ?, prepared_by = ?, bank_name = ?, account_name = ?, account_number = ?
      WHERE id = 1
    `).run(body.website || "", body.preparedBy || "", body.bankName || "", body.accountName || "", body.accountNumber || "");
    sendJson(res, 200, getCompany());
    return;
  }

  if (method === "POST" && path === "/api/customers") {
    const body = await readJson(req);
    validateRequired(body, ["name", "address"]);
    const now = timestamp();
    const id = randomUUID();
    db.prepare(`
      INSERT INTO customers (id, name, address, tax_id, phone, email, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, body.name, body.address, body.taxId || "", body.phone || "", body.email || "", now, now);
    sendJson(res, 201, getCustomer(id));
    return;
  }

  const customerMatch = path.match(/^\/api\/customers\/([^/]+)$/);
  if (customerMatch && method === "PUT") {
    const id = customerMatch[1];
    const body = await readJson(req);
    validateRequired(body, ["name", "address"]);
    db.prepare(`
      UPDATE customers
      SET name = ?, address = ?, tax_id = ?, phone = ?, email = ?, updated_at = ?
      WHERE id = ?
    `).run(body.name, body.address, body.taxId || "", body.phone || "", body.email || "", timestamp(), id);
    sendJson(res, 200, getCustomer(id));
    return;
  }

  if (customerMatch && method === "DELETE") {
    const id = customerMatch[1];
    const used = db.prepare("SELECT COUNT(*) AS count FROM invoices WHERE customer_id = ?").get(id).count;
    if (used) {
      sendJson(res, 409, { message: "This customer is used by an invoice and cannot be deleted." });
      return;
    }
    db.prepare("DELETE FROM customers WHERE id = ?").run(id);
    res.writeHead(204).end();
    return;
  }

  if (method === "POST" && path === "/api/invoices") {
    const body = await readJson(req);
    validateInvoice(body);
    const id = randomUUID();
    const now = timestamp();
    const invoiceNumber = nextDocumentNumber("invoice", "IV");
    db.prepare(`
      INSERT INTO invoices (id, number, customer_id, issue_date, due_date, vat, status, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, invoiceNumber, body.customerId, body.date, body.dueDate, body.vat || 0, body.status || "draft", body.notes || "", now, now);
    saveInvoiceItems(id, body.items);
    sendJson(res, 201, getInvoice(id));
    return;
  }

  const invoiceMatch = path.match(/^\/api\/invoices\/([^/]+)$/);
  if (invoiceMatch && method === "PUT") {
    const id = invoiceMatch[1];
    const body = await readJson(req);
    validateInvoice(body);
    db.prepare(`
      UPDATE invoices
      SET customer_id = ?, issue_date = ?, due_date = ?, vat = ?, status = ?, notes = ?, updated_at = ?
      WHERE id = ?
    `).run(body.customerId, body.date, body.dueDate, body.vat || 0, body.status || "draft", body.notes || "", timestamp(), id);
    db.prepare("DELETE FROM invoice_items WHERE invoice_id = ?").run(id);
    saveInvoiceItems(id, body.items);
    sendJson(res, 200, getInvoice(id));
    return;
  }

  if (method === "POST" && path === "/api/receipts") {
    const body = await readJson(req);
    validateRequired(body, ["invoiceId", "date", "method"]);
    const id = randomUUID();
    const now = timestamp();
    const receiptNumber = nextDocumentNumber("receipt", "RT");
    db.prepare(`
      INSERT INTO receipts (id, number, invoice_id, receipt_date, method, amount, payment_ref, notes, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, receiptNumber, body.invoiceId, body.date, body.method, Number(body.amount || 0), body.paymentRef || "", body.notes || "", now, now);
    updateInvoicePaidStatus(body.invoiceId);
    sendJson(res, 201, getReceipt(id));
    return;
  }

  const receiptMatch = path.match(/^\/api\/receipts\/([^/]+)$/);
  if (receiptMatch && method === "PUT") {
    const id = receiptMatch[1];
    const body = await readJson(req);
    validateRequired(body, ["invoiceId", "date", "method"]);
    const previous = db.prepare("SELECT invoice_id FROM receipts WHERE id = ?").get(id);
    db.prepare(`
      UPDATE receipts
      SET invoice_id = ?, receipt_date = ?, method = ?, amount = ?, payment_ref = ?, notes = ?, updated_at = ?
      WHERE id = ?
    `).run(body.invoiceId, body.date, body.method, Number(body.amount || 0), body.paymentRef || "", body.notes || "", timestamp(), id);
    if (previous) updateInvoicePaidStatus(previous.invoice_id);
    updateInvoicePaidStatus(body.invoiceId);
    sendJson(res, 200, getReceipt(id));
    return;
  }

  sendJson(res, 404, { message: "Not found" });
}

async function serveStatic(req, res, pathname) {
  const requested = pathname === "/" ? "/index.html" : pathname;
  const safePath = normalize(decodeURIComponent(requested)).replace(/^(\.\.[/\\])+/, "");
  const filePath = join(ROOT, safePath);
  if (!filePath.startsWith(ROOT)) {
    sendJson(res, 403, { message: "Forbidden" });
    return;
  }
  const content = await readFile(filePath);
  res.writeHead(200, { "Content-Type": contentType(filePath) });
  res.end(content);
}

function bootstrap() {
  return {
    company: getCompany(),
    customers: getCustomers(),
    invoices: getInvoices(),
    receipts: getReceipts(),
    nextNumbers: {
      invoice: previewDocumentNumber("invoice", "IV"),
      receipt: previewDocumentNumber("receipt", "RT"),
    },
  };
}

function getCompany() {
  const row = db.prepare("SELECT * FROM company_settings WHERE id = 1").get();
  return {
    name: row.name,
    taxId: row.tax_id,
    address: row.address,
    phone: row.phone,
    email: row.email,
    website: row.website,
    preparedBy: row.prepared_by,
    bankName: row.bank_name,
    accountName: row.account_name,
    accountNumber: row.account_number,
  };
}

function getCustomers() {
  return db.prepare("SELECT * FROM customers ORDER BY name").all().map(mapCustomer);
}

function getCustomer(id) {
  const row = db.prepare("SELECT * FROM customers WHERE id = ?").get(id);
  return row ? mapCustomer(row) : null;
}

function getInvoices() {
  return db.prepare("SELECT * FROM invoices ORDER BY issue_date DESC, number DESC").all().map((row) => getInvoice(row.id));
}

function getInvoice(id) {
  const row = db.prepare("SELECT * FROM invoices WHERE id = ?").get(id);
  if (!row) return null;
  return {
    id: row.id,
    number: row.number,
    customerId: row.customer_id,
    date: row.issue_date,
    dueDate: row.due_date,
    vat: row.vat,
    status: row.status,
    notes: row.notes,
    items: db.prepare("SELECT * FROM invoice_items WHERE invoice_id = ? ORDER BY sort_order").all(id).map(mapInvoiceItem),
  };
}

function getReceipts() {
  return db.prepare("SELECT * FROM receipts ORDER BY receipt_date DESC, number DESC").all().map(mapReceipt);
}

function getReceipt(id) {
  const row = db.prepare("SELECT * FROM receipts WHERE id = ?").get(id);
  return row ? mapReceipt(row) : null;
}

function mapCustomer(row) {
  return {
    id: row.id,
    name: row.name,
    address: row.address,
    taxId: row.tax_id,
    phone: row.phone,
    email: row.email,
  };
}

function mapInvoiceItem(row) {
  return {
    id: row.id,
    code: row.code,
    description: row.description,
    qty: row.qty,
    price: row.price,
    discount: row.discount,
  };
}

function mapReceipt(row) {
  return {
    id: row.id,
    number: row.number,
    invoiceId: row.invoice_id,
    date: row.receipt_date,
    method: row.method,
    amount: row.amount,
    paymentRef: row.payment_ref,
    notes: row.notes,
  };
}

function saveInvoiceItems(invoiceId, items) {
  const insert = db.prepare(`
    INSERT INTO invoice_items (id, invoice_id, code, description, qty, price, discount, sort_order)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  items.forEach((item, index) => {
    insert.run(randomUUID(), invoiceId, item.code || "", item.description, Number(item.qty || 0), Number(item.price || 0), Number(item.discount || 0), index);
  });
}

function updateInvoicePaidStatus(invoiceId) {
  const invoice = getInvoice(invoiceId);
  if (!invoice) return;
  const total = invoiceTotal(invoice);
  const paid = db.prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM receipts WHERE invoice_id = ?").get(invoiceId).total;
  if (paid >= total) {
    db.prepare("UPDATE invoices SET status = 'paid', updated_at = ? WHERE id = ?").run(timestamp(), invoiceId);
  }
}

function invoiceTotal(invoice) {
  const subtotal = invoice.items.reduce((sum, item) => {
    return sum + Math.max(0, Number(item.qty || 0) * Number(item.price || 0) - Number(item.discount || 0));
  }, 0);
  return subtotal + subtotal * (Number(invoice.vat || 0) / 100);
}

function validateInvoice(body) {
  validateRequired(body, ["customerId", "date", "dueDate"]);
  if (!Array.isArray(body.items) || body.items.length === 0) {
    const error = new Error("Invoice needs at least one item.");
    error.status = 422;
    throw error;
  }
}

function validateRequired(body, fields) {
  for (const field of fields) {
    if (!body[field]) {
      const error = new Error(`${field} is required.`);
      error.status = 422;
      throw error;
    }
  }
}

function nextDocumentNumber(type, prefix) {
  const row = db.prepare("SELECT current_value FROM document_sequences WHERE type = ?").get(type);
  const next = Number(row.current_value) + 1;
  db.prepare("UPDATE document_sequences SET current_value = ? WHERE type = ?").run(next, type);
  return formatDocumentNumber(prefix, next);
}

function previewDocumentNumber(type, prefix) {
  const row = db.prepare("SELECT current_value FROM document_sequences WHERE type = ?").get(type);
  return formatDocumentNumber(prefix, Number(row.current_value) + 1);
}

function formatDocumentNumber(prefix, value) {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  return `${prefix}-${year}${month}${String(value).padStart(4, "0")}`;
}

function migrate() {
  const columns = db.prepare("PRAGMA table_info(company_settings)").all().map((column) => column.name);
  const additions = [
    ["website", "TEXT"],
    ["prepared_by", "TEXT"],
    ["bank_name", "TEXT"],
    ["account_name", "TEXT"],
    ["account_number", "TEXT"],
  ];
  additions.forEach(([name, type]) => {
    if (!columns.includes(name)) {
      db.exec(`ALTER TABLE company_settings ADD COLUMN ${name} ${type}`);
    }
  });

  const itemColumns = db.prepare("PRAGMA table_info(invoice_items)").all().map((column) => column.name);
  if (!itemColumns.includes("code")) {
    db.exec("ALTER TABLE invoice_items ADD COLUMN code TEXT");
  }

  normalizeDocumentNumbers("invoices");
  normalizeDocumentNumbers("receipts");
}

function normalizeDocumentNumbers(table) {
  const select = db.prepare(`SELECT id, number FROM ${table}`);
  const update = db.prepare(`UPDATE ${table} SET number = ? WHERE id = ?`);
  select.all().forEach((row) => {
    const normalized = row.number.replace(/^(IV|RT)-(\d{6})0(\d{4})$/, "$1-$2$3");
    if (normalized !== row.number) update.run(normalized, row.id);
  });
}

function seedIfEmpty() {
  const hasCompany = db.prepare("SELECT COUNT(*) AS count FROM company_settings").get().count;
  if (!hasCompany) resetDemoData();
}

function resetDemoData() {
  db.exec(`
    DELETE FROM receipts;
    DELETE FROM invoice_items;
    DELETE FROM invoices;
    DELETE FROM customers;
    DELETE FROM company_settings;
    DELETE FROM document_sequences;
  `);
  const now = timestamp();
  db.prepare(`
    INSERT INTO company_settings (id, name, tax_id, address, phone, email, updated_at)
    VALUES (1, ?, ?, ?, ?, ?, ?)
  `).run("Your Company Co., Ltd.", "0105559000000", "123 Business Road\nBangkok 10110\nThailand", "+66 2 000 0000", "finance@example.com", now);
  db.prepare(`
    UPDATE company_settings
    SET website = ?, prepared_by = ?, bank_name = ?, account_name = ?, account_number = ?
    WHERE id = 1
  `).run("-", "Nuttawut Tangpong", "Kasikorn Bank", "Your Company Co., Ltd.", "730-2-84609-4");

  const customerId = randomUUID();
  db.prepare(`
    INSERT INTO customers (id, name, address, tax_id, phone, email, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(customerId, "Acme Trading Co., Ltd.", "88 Customer Street\nBangkok 10500\nThailand", "0105566000001", "+66 2 111 2222", "accounting@acme.example", now, now);

  const invoiceId = randomUUID();
  db.prepare(`
    INSERT INTO invoices (id, number, customer_id, issue_date, due_date, vat, status, notes, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(invoiceId, "IV-2026050001", customerId, "2026-05-29", "2026-06-05", 7, "sent", "Payment due within 7 days.", now, now);
  saveInvoiceItems(invoiceId, [{ code: "PTTEP", description: "Consulting service", qty: 1, price: 25000, discount: 0 }]);
  db.prepare("INSERT INTO document_sequences (type, current_value) VALUES ('invoice', 1), ('receipt', 0)").run();
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        req.destroy();
        reject(new Error("Request body too large."));
      }
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("Invalid JSON."));
      }
    });
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json" });
  res.end(JSON.stringify(payload));
}

function contentType(filePath) {
  const types = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
  };
  return types[extname(filePath).toLowerCase()] || "application/octet-stream";
}

function timestamp() {
  return new Date().toISOString();
}
