// x-command: reveal the copy buttons (they stay hidden without JS) and copy only the commands, not prompts or output.
(() => {
  for (const button of document.querySelectorAll(".x-command-copy")) button.hidden = false;

  const fallbackCopy = (text) => {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.className = "x-command-clipboard";
    document.body.append(area);
    area.select();
    const ok = document.execCommand("copy");
    area.remove();
    return ok ? Promise.resolve() : Promise.reject(new Error("copy failed"));
  };

  document.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest(".x-command-copy") : null;
    if (!button) return;
    const figure = button.closest(".x-command");
    const text = [...figure.querySelectorAll(".x-command-cmd")].map((el) => el.textContent).join("\n");
    const copy = navigator.clipboard ? navigator.clipboard.writeText(text) : fallbackCopy(text);
    copy
      .catch(() => fallbackCopy(text))
      .then(
        () => (button.textContent = "Copied"),
        () => (button.textContent = "Select and copy"),
      )
      .finally(() => setTimeout(() => (button.textContent = "Copy"), 1500));
  });
})();
