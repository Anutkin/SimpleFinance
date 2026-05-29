# SimpleFinance Invoice & Receipt

A small browser app for managing company details, customer addresses, invoices, receipts that reference invoices, and printable invoice/receipt documents. It uses a Node.js server and a SQLite database.

## Use

Run the app:

```bash
npm start
```

Then open:

```text
http://127.0.0.1:3000
```

The database is created at `data/simplefinance.sqlite`.

## Architecture

- `server.js` serves the web app and exposes JSON API routes.
- `data/simplefinance.sqlite` stores company settings, customers, invoices, invoice items, receipts, and document sequences.
- `index.html`, `styles.css`, and `app.js` provide the browser UI.
- The UI calls the API for all create/update/delete actions.

## Features

- Save company address, tax ID, phone, and email.
- Add and edit customer address records.
- Create invoices with line items, VAT, discounts, status, due date, and notes.
- Create receipts from existing invoices.
- Print invoice and receipt documents from the document tables.
- Reset the included sample data from the dashboard.
