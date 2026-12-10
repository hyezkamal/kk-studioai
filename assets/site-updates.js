(() => {
  "use strict";

  const escapeHTML = (value) =>
    String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);

  async function loadSiteUpdates() {
    const noticeBox = document.getElementById("siteNotice");
    const announcementsBox = document.getElementById("announcements");

    try {
      const response = await fetch("/api/tools", {
        method: "GET",
        headers: { "Accept": "application/json" },
        cache: "no-store"
      });

      if (!response.ok) throw new Error("Could not load site updates");

      const data = await response.json();

      if (noticeBox) {
        const notice = String(data.siteNotice || "").trim();

        noticeBox.replaceChildren();

        if (notice) {
          const heading = document.createElement("h3");
          heading.textContent = "Notice";

          const paragraph = document.createElement("p");
          paragraph.textContent = notice;

          noticeBox.append(heading, paragraph);
          noticeBox.hidden = false;
        } else {
          noticeBox.hidden = true;
        }
      }

      if (announcementsBox) {
        announcementsBox.replaceChildren();

        const announcements = Array.isArray(data.announcements)
          ? data.announcements
          : [];

        announcements.forEach((item) => {
          const card = document.createElement("article");
          card.className = "announcement-card";

          const heading = document.createElement("h3");
          heading.textContent = item.title || "Announcement";

          const paragraph = document.createElement("p");
          paragraph.textContent = item.message || "";

          card.append(heading, paragraph);
          announcementsBox.appendChild(card);
        });

        announcementsBox.hidden = announcements.length === 0;
      }

      if (Array.isArray(data.tools)) {
        data.tools.forEach((tool) => {
          const cards = document.querySelectorAll(
            `[data-tool-id="${CSS.escape(tool.id)}"]`
          );

          cards.forEach((card) => {
            const disabled = Number(tool.enabled) === 0;
            const maintenance = Number(tool.maintenance) === 1;

            card.hidden = disabled;

            let status = card.querySelector(".tool-live-status");

            if (!status) {
              status = document.createElement("p");
              status.className = "tool-live-status";
              card.appendChild(status);
            }

            if (maintenance) {
              status.textContent = "Temporarily under maintenance";
              status.hidden = false;

              const link = card.querySelector("a");
              if (link) {
                link.setAttribute("aria-disabled", "true");
                link.dataset.maintenance = "true";
              }
            } else {
              status.textContent = "";
              status.hidden = true;

              const link = card.querySelector("a");
              if (link) {
                link.removeAttribute("aria-disabled");
                delete link.dataset.maintenance;
              }
            }
          });
        });
      }
    } catch (error) {
      console.error("KK Studio site updates:", error);
    }
  }

  document.addEventListener("click", (event) => {
    const link = event.target.closest('a[data-maintenance="true"]');

    if (link) {
      event.preventDefault();
      alert("This tool is temporarily under maintenance. Please try again later.");
    }
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", loadSiteUpdates);
  } else {
    loadSiteUpdates();
  }
})();
