# Finances

A simple personal finance tracker for expenses, income and savings goals.
It runs entirely in your browser: no server, no account, no install.

## Run it

Open `index.html` in any modern browser. That's it.

(Optional) serve it locally: `python3 -m http.server` and visit http://localhost:8000.

## Features

- **Dashboard**: monthly income, expenses, net and saving rate; a 6-month income vs expenses chart (click a month to jump to it); spending by category; savings goal progress; budget tracking.
- **Transactions**: add, edit and delete income or expenses, then filter by type, category, text or month.
- **Savings goals**: set a target and an optional target date, then record deposits and withdrawals. It shows how much to save per month to hit the date.
- **Budgets & categories**: add or rename categories, pick colors and set monthly spending limits.
- **Backup**: download or restore a JSON backup, or export transactions to CSV.
- **Currencies**: Maldivian Rufiyaa (MVR) is the main currency by default (you can change it in the top bar).
- **Dollar savings**: a separate USD savings section with its own goals and totals. Its value in MVR is shown using an exchange rate you can edit in the Data tab (default 1 USD = 15.42 MVR).
- Light/dark theme.

## Your data

Everything is saved in your browser's `localStorage` on this device only.
Clearing browser data erases it, so use **Data → Download backup** regularly.
