document.getElementById("scanBtn").addEventListener("click", async () => {
  const statusEl = document.getElementById("status");
  const totalEl = document.getElementById("total");
  const countEl = document.getElementById("count");
  const listEl = document.getElementById("ticketList");
  const scanBtn = document.getElementById("scanBtn");

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab.url || !tab.url.includes("bookmyshow.com")) {
    statusEl.textContent = "Please navigate to your BookMyShow Orders page first.";
    return;
  }

  scanBtn.disabled = true;
  scanBtn.style.opacity = "0.7";
  statusEl.textContent = "Auto-scrolling and scanning all orders... Please keep this popup open.";

  chrome.scripting.executeScript(
    {
      target: { tabId: tab.id },
      func: autoScrollAndScrapeBookMyShow
    },
    (results) => {
      scanBtn.disabled = false;
      scanBtn.style.opacity = "1";

      if (chrome.runtime.lastError || !results || !results[0]) {
        statusEl.textContent = "Could not read page. Refresh BookMyShow and try again.";
        return;
      }

      const { totalAmount, bookings } = results[0].result;

      totalEl.textContent = `₹${totalAmount.toLocaleString("en-IN", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })}`;
      countEl.textContent = bookings.length;
      listEl.innerHTML = "";

      if (bookings.length === 0) {
        statusEl.textContent = "No bookings found. Open Profile -> Your Orders on BookMyShow first.";
        return;
      }

      statusEl.textContent = `Completed! Scanned ${bookings.length} unique booking(s).`;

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

async function autoScrollAndScrapeBookMyShow() {
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const collectedMap = new Map();

  // Lines that belong to fee breakdowns / metadata and should NEVER be treated as a movie title
  const JUNK_LINE_REGEX = /^(?:₹|Rs\.?|Ticket\s*price|Convenience\s*fees?|Incl\.?\s*of\s*Tax|Base\s*Amount|Integrated\s*GST|Central\s*GST|State\s*GST|IGST|CGST|SGST|Amount\s*Paid|Total\s*Amount|Sub\s*Total|Discount|Offer|Booking\s*ID|Order\s*ID|M-Ticket|Box\s*Office|Confirmed|Cancelled|Failed|Refunded|Payment\s*Mode|UPI|Credit\s*Card|Debit\s*Card|Net\s*Banking|View\s*Details|Download|Send\s*to)/i;

  function getScrollContainer() {
    const candidates = Array.from(document.querySelectorAll("div, main, section"));
    for (const el of candidates) {
      const style = window.getComputedStyle(el);
      if (/(auto|scroll)/.test(style.overflowY) && el.scrollHeight > el.clientHeight + 200) {
        return el;
      }
    }
    return document.scrollingElement || document.documentElement;
  }

  function extractVisibleCards() {
    // 1. Anchor on "Amount Paid" / "Total Amount" labels so sub-items (Ticket price, Convenience fees) are ignored
    const allNodes = Array.from(document.querySelectorAll("div, span, p, td, th, strong, b"));
    const paidLabelNodes = allNodes.filter((el) => {
      if (el.children.length > 0) return false;
      const txt = el.textContent.trim();
      return /^(?:Amount\s*Paid|Total\s*Amount|Net\s*Payable)$/i.test(txt);
    });

    paidLabelNodes.forEach((labelEl) => {
      // Find the row containing both "Amount Paid" and its ₹ value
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

      // 2. Walk higher up to the full outer booking card (must contain movie title text outside price labels, and ideally a poster <img>)
      let card = row ? row.parentElement : labelEl.parentElement;
      let bestCard = null;

      for (let depth = 0; depth < 12 && card && card !== document.body; depth++) {
        // Stop climbing if this wrapper contains MORE than one "Amount Paid" (meaning we hit the list wrapper of multiple orders)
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
          // Movie posters are vertical/rectangular thumbnails (>35px), ignoring tiny 16px UI icons
          return (
            src.startsWith("http") &&
            !src.includes("icon") &&
            !src.includes("logo") &&
            (rect.height === 0 || rect.height >= 35)
          );
        });

        // Once we find a container that holds both valid non-price text (movie title) and a poster image, lock it in
        if (candidateTitles.length >= 1 && imgs.length >= 1) {
          bestCard = { card, img: imgs[0], lines, candidateTitles };
          break;
        }

        // Keep fallback container with valid movie titles in case an older booking truly has no poster
        if (candidateTitles.length >= 2 && !bestCard) {
          bestCard = { card, img: null, lines, candidateTitles };
        }

        card = card.parentElement;
      }

      if (!bestCard) return;

      const fullText = bestCard.lines.join(" | ");
      const bookingIdMatch = fullText.match(/(?:Booking\s*ID|Order\s*ID)\s*:?\s*([A-Z0-9]{6,})/i);

      // Prefer semantic heading tags inside the card for exact movie title if BookMyShow uses them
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
  }

  const scroller = getScrollContainer();
  scroller.scrollTo({ top: 0, behavior: "instant" });
  await sleep(300);
  extractVisibleCards();

  let previousScrollTop = -1;
  let unchangedScrollCount = 0;

  for (let step = 0; step < 60; step++) {
    extractVisibleCards();

    const stepSize = Math.max(400, Math.floor(window.innerHeight * 0.75));
    scroller.scrollBy({ top: stepSize, behavior: "instant" });
    await sleep(450);

    extractVisibleCards();

    const currentScrollTop = scroller.scrollTop;
    if (Math.abs(currentScrollTop - previousScrollTop) < 5) {
      unchangedScrollCount++;
      await sleep(700);
      extractVisibleCards();
      if (unchangedScrollCount >= 3) break;
    } else {
      unchangedScrollCount = 0;
    }
    previousScrollTop = currentScrollTop;
  }

  scroller.scrollTo({ top: 0, behavior: "instant" });

  const bookings = Array.from(collectedMap.values());
  const totalAmount = bookings.reduce((sum, item) => sum + item.amount, 0);

  return { totalAmount, bookings };
}