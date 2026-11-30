let latestScanData = null;

document.getElementById("scanBtn").addEventListener("click", async () => {
  const statusEl = document.getElementById("status");
  const totalEl = document.getElementById("total");
  const countEl = document.getElementById("count");
  const listEl = document.getElementById("ticketList");
  const scanBtn = document.getElementById("scanBtn");
  const exportPdfBtn = document.getElementById("exportPdfBtn");

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab.url || !tab.url.includes("bookmyshow.com")) {
    statusEl.textContent = "Please open in.bookmyshow.com/my-profile/purchase-history first.";
    return;
  }

  scanBtn.disabled = true;
  exportPdfBtn.disabled = true;
  statusEl.textContent = "Clicking 'View older bookings' until all history loads... Keep popup open.";

  chrome.scripting.executeScript(
    {
      target: { tabId: tab.id },
      func: loadAllPagesAndScrapeBookMyShow
    },
    (results) => {
      scanBtn.disabled = false;

      if (chrome.runtime.lastError || !results || !results[0]) {
        statusEl.textContent = "Could not read page. Refresh BookMyShow and try again.";
        return;
      }

      const { totalAmount, bookings, clicksPerformed } = results[0].result;
      latestScanData = {
        totalAmount,
        bookings,
        exportedAt: new Date().toLocaleDateString("en-IN", {
          day: "numeric",
          month: "short",
          year: "numeric"
        })
      };

      localStorage.setItem("bmsExportData", JSON.stringify(latestScanData));

      totalEl.textContent = `₹${totalAmount.toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })}`;
      countEl.textContent = bookings.length;
      listEl.innerHTML = "";

      if (bookings.length === 0) {
        statusEl.textContent = "No bookings found. Make sure you are on Purchase History.";
        return;
      }

      exportPdfBtn.disabled = false;
      statusEl.textContent = `Expanded ${clicksPerformed} older page(s) • Scanned ${bookings.length} total booking(s).`;

      bookings.forEach((item) => {
        const card = document.createElement("div");
        card.className = "ticket-item";

        if (item.poster) {
          const img = document.createElement("img");
          img.className = "poster";
          img.src = item.poster;
          img.alt = item.title;
          img.onerror = () => {
            img.replaceWith(createPlaceholder());
          };
          card.appendChild(img);
        } else {
          card.appendChild(createPlaceholder());
        }

        const info = document.createElement("div");
        info.className = "ticket-info";

        const title = document.createElement("div");
        title.className = "movie-title";
        title.textContent = item.title;
        title.title = item.title;

        const meta = document.createElement("div");
        meta.className = "ticket-meta";
        meta.textContent = item.subtitle || "Movie / Event Ticket";

        const price = document.createElement("div");
        price.className = "ticket-price";
        price.textContent = `₹${item.amount.toLocaleString("en-IN", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2
        })}`;

        info.appendChild(title);
        info.appendChild(meta);
        info.appendChild(price);
        card.appendChild(info);
        listEl.appendChild(card);
      });
    }
  );
});

document.getElementById("exportPdfBtn").addEventListener("click", () => {
  if (!latestScanData || latestScanData.bookings.length === 0) return;
  chrome.tabs.create({ url: chrome.runtime.getURL("report.html") });
});

function createPlaceholder() {
  const div = document.createElement("div");
  div.className = "poster-placeholder";
  div.innerHTML = `
    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24"
         fill="none" stroke="currentColor" stroke-width="2"
         stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <rect width="18" height="18" x="3" y="3" rx="2"/>
      <path d="M7 3v18"/><path d="M3 7.5h4"/><path d="M3 12h18"/><path d="M3 16.5h4"/>
      <path d="M17 3v18"/><path d="M17 7.5h4"/><path d="M17 16.5h4"/>
    </svg>`;
  return div;
}

async function loadAllPagesAndScrapeBookMyShow() {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const collectedMap = new Map();

  const JUNK_LINE_REGEX = /^(?:₹|Rs\.?|Ticket\s*price|Convenience\s*fees?|Incl\.?\s*of\s*Tax|Base\s*Amount|Integrated\s*GST|Central\s*GST|State\s*GST|IGST|CGST|SGST|Amount\s*Paid|Total\s*Amount|Sub\s*Total|Discount|Offer|Booking\s*ID|Order\s*ID|M-Ticket|Box\s*Office|Confirmed|Cancelled|Failed|Refunded|Payment\s*Mode|UPI|Credit\s*Card|Debit\s*Card|Net\s*Banking|View\s*Details|Download|Send\s*to|View\s*older\s*bookings)/i;

  // Exact selector matching <button type="button" aria-label="View older bookings">
  function getViewOlderButton() {
    const byAria = document.querySelector('button[aria-label="View older bookings"]');
    if (byAria) {
      const style = window.getComputedStyle(byAria);
      if (style.display !== "none" && style.visibility !== "hidden") {
        return byAria;
      }
    }
    // Fallback by exact button text if aria-label changes
    const buttons = Array.from(document.querySelectorAll("button"));
    return (
      buttons.find((b) => {
        const style = window.getComputedStyle(b);
        return (
          b.textContent.trim().toLowerCase() === "view older bookings" &&
          style.display !== "none" &&
          style.visibility !== "hidden"
        );
      }) || null
    );
  }

  function triggerReactClick(el) {
    el.scrollIntoView({ behavior: "instant", block: "center" });
    const rect = el.getBoundingClientRect();
    const clientX = rect.left + rect.width / 2;
    const clientY = rect.top + rect.height / 2;

    ["pointerdown", "mousedown", "pointerup", "mouseup", "click"].forEach((eventType) => {
      el.dispatchEvent(
        new MouseEvent(eventType, {
          view: window,
          bubbles: true,
          cancelable: true,
          clientX,
          clientY
        })
      );
    });
    el.click();
  }

  function countPaidLabels() {
    return (document.body.innerText.match(/(?:Amount\s*Paid|Total\s*Amount|Net\s*Payable)/gi) || []).length;
  }

  // Step 1: Click button[aria-label="View older bookings"] repeatedly until it is gone/hidden
  let clicksPerformed = 0;
  let staleCount = 0;

  for (let attempt = 0; attempt < 150; attempt++) {
    const btn = getViewOlderButton();
    if (!btn) break; // Button disappeared -> all bookings loaded

    // Wait if button is temporarily disabled while an API request is in flight
    if (btn.disabled || btn.getAttribute("aria-disabled") === "true") {
      await sleep(300);
      continue;
    }

    const beforeCount = countPaidLabels();
    triggerReactClick(btn);
    clicksPerformed++;

    // Wait up to 5 seconds for new bookings to render or for the button to disappear
    let progressed = false;
    for (let poll = 0; poll < 20; poll++) {
      await sleep(250);
      const currentBtn = getViewOlderButton();
      if (!currentBtn || countPaidLabels() > beforeCount) {
        progressed = true;
        break;
      }
    }

    if (progressed) {
      staleCount = 0;
      await sleep(250); // Brief settle pause before next click
    } else {
      staleCount++;
      if (staleCount >= 3) break;
    }
  }

  // Step 2: Scroll smoothly through the full list so lazy-loaded posters render
  const scroller = document.scrollingElement || document.documentElement;
  scroller.scrollTo({ top: 0, behavior: "instant" });
  await sleep(250);

  let prevScroll = -1;
  for (let s = 0; s < 100; s++) {
    scroller.scrollBy({ top: Math.max(500, Math.floor(window.innerHeight * 0.85)), behavior: "instant" });
    await sleep(250);
    if (Math.abs(scroller.scrollTop - prevScroll) < 5) break;
    prevScroll = scroller.scrollTop;
  }

  // Step 3: Extract every unique order card from the fully expanded DOM
  const allNodes = Array.from(document.querySelectorAll("div, span, p, td, th, strong, b"));
  const paidLabelNodes = allNodes.filter((el) => {
    if (el.children.length > 0) return false;
    return /^(?:Amount\s*Paid|Total\s*Amount|Net\s*Payable)$/i.test(el.textContent.trim());
  });

  paidLabelNodes.forEach((labelEl) => {
    let row = labelEl.parentElement;
    let finalAmount = null;

    for (let i = 0; i < 4 && row && row !== document.body; i++) {
      const moneyMatches = row.innerText.match(/(?:₹|Rs\.?)\s*([\d,]+(?:\.\d{1,2})?)/gi);
      if (moneyMatches && moneyMatches.length === 1) {
        const num = parseFloat(moneyMatches[0].replace(/[^\d.]/g, ""));
        if (!isNaN(num) && num > 0) {
          finalAmount = num;
          break;
        }
      }
      row = row.parentElement;
    }

    if (!finalAmount) return;

    let card = row ? row.parentElement : labelEl.parentElement;
    let bestCard = null;

    for (let depth = 0; depth < 12 && card && card !== document.body; depth++) {
      const paidCount = (card.innerText.match(/(?:Amount\s*Paid|Total\s*Amount)/gi) || []).length;
      if (paidCount > 1) break;

      const lines = card.innerText
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);

      const candidateTitles = lines.filter(
        (l) => !JUNK_LINE_REGEX.test(l) && !/^(?:₹|Rs\.?)\s*[\d,]+/i.test(l) && l.length > 2
      );

      const imgs = Array.from(card.querySelectorAll("img")).filter((img) => {
        const src = img.currentSrc || img.src || img.getAttribute("data-src") || "";
        const rect = img.getBoundingClientRect();
        return (
          src.startsWith("http") &&
          !src.includes("icon") &&
          !src.includes("logo") &&
          (rect.height === 0 || rect.height >= 35)
        );
      });

      if (candidateTitles.length >= 1 && imgs.length >= 1) {
        bestCard = { card, img: imgs[0], lines, candidateTitles };
        break;
      }

      if (candidateTitles.length >= 2 && !bestCard) {
        bestCard = { card, img: null, lines, candidateTitles };
      }

      card = card.parentElement;
    }

    if (!bestCard) return;

    const fullText = bestCard.lines.join(" | ");
    const bookingIdMatch = fullText.match(/(?:Booking\s*ID|Order\s*ID)\s*:?\s*([A-Z0-9]{6,})/i);

    const headingEl = bestCard.card.querySelector("h1, h2, h3, h4");
    const headingText = headingEl ? headingEl.textContent.trim() : "";

    const title =
      headingText && !JUNK_LINE_REGEX.test(headingText)
        ? headingText
        : bestCard.candidateTitles[0] || "BookMyShow Order";

    const subtitleLines = bestCard.candidateTitles.filter((l) => l !== title).slice(0, 2);
    const subtitle = subtitleLines.join(" • ");

    const posterUrl = bestCard.img
      ? bestCard.img.currentSrc ||
        bestCard.img.src ||
        bestCard.img.getAttribute("data-src") ||
        ""
      : "";

    const uniqueKey = bookingIdMatch
      ? `id_${bookingIdMatch[1]}`
      : `sig_${title}_${subtitle}_${finalAmount}`;

    const existing = collectedMap.get(uniqueKey);
    if (!existing || (!existing.poster && posterUrl)) {
      collectedMap.set(uniqueKey, {
        title,
        subtitle,
        amount: finalAmount,
        poster: posterUrl
      });
    }
  });

  scroller.scrollTo({ top: 0, behavior: "instant" });

  const bookings = Array.from(collectedMap.values());
  const totalAmount = bookings.reduce((sum, item) => sum + item.amount, 0);

  return { totalAmount, bookings, clicksPerformed };
}