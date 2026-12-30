(() => {
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js")
        .catch(error => console.error("PWA registration failed:", error));
    });
  }

  let installPrompt = null;

  const button = document.createElement("button");
  button.textContent = "⬇ Install KK Studio AI";
  button.setAttribute("aria-label", "Install KK Studio AI");

  Object.assign(button.style, {
    position: "fixed",
    right: "16px",
    bottom: "16px",
    zIndex: "99999",
    padding: "13px 18px",
    border: "0",
    borderRadius: "12px",
    background: "#7c3aed",
    color: "#ffffff",
    fontSize: "14px",
    fontWeight: "700",
    boxShadow: "0 5px 20px rgba(0,0,0,.3)",
    cursor: "pointer"
  });

  document.addEventListener("DOMContentLoaded", () => {
    if (window.matchMedia("(display-mode: standalone)").matches ||
        window.navigator.standalone === true) {
      return;
    }

    document.body.appendChild(button);
  });

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installPrompt = event;
  });

  button.addEventListener("click", async () => {
    if (installPrompt) {
      installPrompt.prompt();
      await installPrompt.userChoice;
      installPrompt = null;
      return;
    }

    if (/iphone|ipad|ipod/i.test(navigator.userAgent)) {
      alert("To install KK Studio AI:\n\n1. Open this website in Safari.\n2. Tap the Share button.\n3. Select Add to Home Screen.\n4. Tap Add.");
    } else {
      alert("To install KK Studio AI, open your browser menu and select Install app or Add to Home Screen, if available.");
    }
  });
})();
