document.getElementById("scanBtn").addEventListener("click", async () => {
  const statusEl = document.getElementById("status");
  const totalEl = document.getElementById("total");
  const countEl = document.getElementById("count");
  const listEl = document.getElementById("ticketList");

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab.url || !tab.url.includes("bookmyshow.com")) {
    statusEl.textContent = "Please navigate to your BookMyShow Orders page first.";
    return;
  }

  statusEl.textContent = "Scanning bookings and posters...";

  chrome.scripting.executeScript(
    {
      target: { tabId: tab.id },
      func: scrapeBookMyShowWithPosters
    },
    (results) => {
      if (chrome.runtime.lastError || !results || !results[0]) {
        statusEl.textContent = "Could not read page. Refresh and try again.";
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
        statusEl.textContent = "No bookings found. Make sure you are on 'Your Orders' and scroll down.";
        return;
      }

      statusEl.textContent = "Scroll further down on BookMyShow and scan again to load older movies.";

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
  div.textContent = "No Poster";
  return div;
}

function scrapeBookMyShowWithPosters() {
  const bookings = [];
  const seenCards = new Set();
  let totalAmount = 0;

  // Find leaf elements containing currency amounts
  const allElements = Array.from(document.querySelectorAll("div, span, p"));
  const priceNodes = allElements.filter((el) => {
    if (el.children.length > 0) return false;
    const text = el.textContent.trim();
    return /^(?:₹|Rs\.?)\s*[\d,]+(?:\.\d{1,2})?$/i.test(text);
  });

  priceNodes.forEach((priceEl) => {
    const rawAmount = parseFloat(priceEl.textContent.replace(/[^\d.]/g, ""));
    if (isNaN(rawAmount) || rawAmount <= 50) return;

    // Walk up the DOM to find the enclosing order card that contains a poster <img> and multiple text lines
    let card = priceEl.parentElement;
    let foundCard = null;

    for (let depth = 0; depth < 8 && card && card !== document.body; depth++) {
      const imgs = Array.from(card.querySelectorAll("img")).filter((img) => {
        const src = img.currentSrc || img.src || img.getAttribute("data-src") || "";
        return src.startsWith("http") && !src.includes("icon") && !src.includes("logo");
      });

      const lines = card.innerText
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);

      // A valid order card typically has 1 poster image and 3–12 lines of text (title, venue, date, amount)
      if (imgs.length >= 1 && lines.length >= 3 && lines.length <= 15) {
        foundCard = { card, img: imgs[0], lines };
        break;
      }
      card = card.parentElement;
    }

    if (foundCard && !seenCards.has(foundCard.card)) {
      seenCards.add(foundCard.card);

      const posterUrl =
        foundCard.img.currentSrc ||
        foundCard.img.src ||
        foundCard.img.getAttribute("data-src") ||
        "";

      // Filter out generic labels to pick the movie title and theater/date subtitle
      const cleanLines = foundCard.lines.filter(
        (l) =>
          !/^(?:₹|Rs\.?|Amount Paid|Booking ID|M-Ticket|Box Office|Confirmed|Cancelled|Failed)/i.test(l) &&
          l.length > 1
      );

      const title = cleanLines[0] || "BookMyShow Order";
      const subtitle = cleanLines[1] || "";

      totalAmount += rawAmount;
      bookings.push({
        title,
        subtitle,
        amount: rawAmount,
        poster: posterUrl
      });
    }
  });

  return { totalAmount, bookings };
}