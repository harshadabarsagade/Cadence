(function () {
  var panel = document.getElementById("assistant-panel");
  if (!panel) return;

  var collapseButton = document.getElementById("collapse-assistant-btn");
  var orbToggle = document.getElementById("rail-orb-toggle");
  var openPill = document.getElementById("open-assistant-pill");
  var assistantInput = document.getElementById("assistant-input");
  var onboardingKey = "cadence-assistant-onboarding-dismissed";

  function showOnboarding() {
    var onboarding = document.createElement("section");
    onboarding.className = "assistant-onboarding";
    onboarding.setAttribute("aria-labelledby", "assistant-onboarding-title");

    var title = document.createElement("h2");
    title.id = "assistant-onboarding-title";
    title.textContent = "A quick note";

    var message = document.createElement("p");
    message.textContent =
      "I'll be hiding here next time. Tap the Cadence orb in the sidebar whenever you need me.";

    var dismissButton = document.createElement("button");
    dismissButton.type = "button";
    dismissButton.className = "assistant-onboarding-dismiss";
    dismissButton.textContent = "Okay";
    dismissButton.addEventListener("click", function () {
      window.localStorage.setItem(onboardingKey, "true");
      onboarding.remove();
      setPanelOpen(false);
      if (orbToggle) orbToggle.focus();
    });

    onboarding.append(title, message, dismissButton);
    panel.appendChild(onboarding);
    dismissButton.focus();
  }

  function setPanelOpen(isOpen) {
    panel.classList.toggle("assistant-panel-collapsed", !isOpen);
    panel.setAttribute("aria-hidden", String(!isOpen));

    if (isOpen) {
      panel.removeAttribute("inert");
    } else {
      panel.setAttribute("inert", "");
    }

    if (orbToggle) orbToggle.setAttribute("aria-expanded", String(isOpen));
    if (!openPill) return;

    if (isOpen) {
      openPill.classList.add("hidden");
      openPill.classList.remove("inline-flex");
    } else {
      openPill.classList.remove("hidden");
      openPill.classList.add("inline-flex");
    }
  }

  if (collapseButton) {
    collapseButton.addEventListener("click", function () {
      setPanelOpen(false);
      if (orbToggle) orbToggle.focus();
    });
  }

  if (orbToggle) {
    orbToggle.addEventListener("click", function () {
      setPanelOpen(panel.classList.contains("assistant-panel-collapsed"));
    });
  }

  if (openPill) {
    openPill.addEventListener("click", function () {
      setPanelOpen(true);
      if (assistantInput) assistantInput.focus();
    });
  }

  if (window.localStorage.getItem(onboardingKey) === "true") {
    setPanelOpen(false);
  } else {
    setPanelOpen(true);
    showOnboarding();
  }

  window.CadenceAssistantPanel = { setPanelOpen: setPanelOpen };
})();
