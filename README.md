# BookMyShow Expense & Ticket Tracker (Chrome Extension)

A lightweight, privacy-first **Manifest V3** Chrome extension that calculates your total BookMyShow spending and displays a visual gallery of all your booked movie and event tickets with posters—running 100% locally in your browser.

---

## Features

* **Total Spend Calculation:** Automatically scans visible orders on your BookMyShow **Your Orders** page and calculates the cumulative amount paid (`₹`).
* **Visual Poster Gallery:** Extracts movie/event poster thumbnails, titles, venue/date metadata, and individual ticket totals into a scrollable dark-mode popup.
* **Zero External Servers:** All DOM parsing happens locally in your active tab. No booking history, account data, or personal information is ever transmitted or stored externally.
* **Lazy-Load & Fallback Support:** Handles BookMyShow's lazy-loaded poster URLs (`src` / `data-src`) and gracefully displays a placeholder badge if an older booking lacks a poster.

---

## Project Structure

```text
bms-expense-tracker/
├── manifest.json   # Manifest V3 configuration and host permissions
├── popup.html      # Extension popup layout and dark-theme styling
├── popup.js        # DOM scraper and gallery renderer
└── README.md       # Documentation