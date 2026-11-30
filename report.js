document.addEventListener("DOMContentLoaded", async () => {
  const bmsExportData = JSON.parse(localStorage.getItem("bmsExportData") || "null");
  if (!bmsExportData || !bmsExportData.bookings) return;

  document.getElementById("exportDate").textContent = `Exported on ${bmsExportData.exportedAt}`;
  document.getElementById("reportCount").textContent = bmsExportData.bookings.length;
  document.getElementById("reportTotal").textContent = `₹${bmsExportData.totalAmount.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;

  const grid = document.getElementById("posterGrid");
  const imagePromises = [];

  bmsExportData.bookings.forEach((item) => {
    const card = document.createElement("div");
    card.className = "poster-card";

    if (item.poster) {
      const img = document.createElement("img");
      img.src = item.poster;
      img.alt = item.title;

      const p = new Promise((resolve) => {
        img.onload = resolve;
        img.onerror = () => {
          const fallback = document.createElement("div");
          fallback.className = "no-img";
          fallback.textContent = "No Poster";
          img.replaceWith(fallback);
          resolve();
        };
      });
      imagePromises.push(p);
      card.appendChild(img);
    } else {
      const fallback = document.createElement("div");
      fallback.className = "no-img";
      fallback.textContent = "No Poster";
      card.appendChild(fallback);
    }

    const body = document.createElement("div");
    body.className = "card-body";

    const title = document.createElement("div");
    title.className = "card-title";
    title.textContent = item.title;

    const meta = document.createElement("div");
    meta.className = "card-meta";
    meta.textContent = item.subtitle || "Movie / Event Ticket";

    const price = document.createElement("div");
    price.className = "card-price";
    price.textContent = `₹${item.amount.toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    })}`;

    body.appendChild(title);
    body.appendChild(meta);
    body.appendChild(price);
    card.appendChild(body);
    grid.appendChild(card);
  });

  document.getElementById("manualPrintBtn").addEventListener("click", () => window.print());

  // Wait for all posters to load (max 4 seconds) before opening the Save as PDF dialog
  await Promise.race([
    Promise.all(imagePromises),
    new Promise((resolve) => setTimeout(resolve, 4000))
  ]);

  window.print();
});