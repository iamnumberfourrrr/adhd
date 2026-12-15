// Turns each .x-tabs into an ARIA tab widget: arrow keys move between tabs, Home/End jump to the ends.
(() => {
  let count = 0;
  for (const root of document.querySelectorAll(".x-tabs:not([data-ready])")) {
    const panels = [...root.children].filter((el) => el.classList.contains("x-tab"));
    if (panels.length === 0) continue;
    const id = `x-tabs-${++count}`;
    const list = document.createElement("div");
    list.className = "x-tabs-list";
    list.setAttribute("role", "tablist");
    const tabs = panels.map((panel, i) => {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.className = "x-tabs-tab";
      tab.id = `${id}-tab-${i}`;
      tab.textContent = panel.dataset.label ?? `Tab ${i + 1}`;
      tab.setAttribute("role", "tab");
      panel.id = `${id}-panel-${i}`;
      tab.setAttribute("aria-controls", panel.id);
      panel.setAttribute("role", "tabpanel");
      panel.setAttribute("aria-labelledby", tab.id);
      panel.tabIndex = 0;
      tab.addEventListener("click", () => select(i, false));
      list.append(tab);
      return tab;
    });
    const select = (index, focus) => {
      tabs.forEach((tab, i) => {
        const on = i === index;
        tab.setAttribute("aria-selected", String(on));
        tab.tabIndex = on ? 0 : -1;
        panels[i].hidden = !on;
      });
      if (focus) tabs[index].focus();
    };
    list.addEventListener("keydown", (event) => {
      const current = tabs.indexOf(document.activeElement);
      if (current < 0) return;
      const last = tabs.length - 1;
      const next =
        event.key === "ArrowRight" ? (current === last ? 0 : current + 1)
        : event.key === "ArrowLeft" ? (current === 0 ? last : current - 1)
        : event.key === "Home" ? 0
        : event.key === "End" ? last
        : -1;
      if (next < 0) return;
      event.preventDefault();
      select(next, true);
    });
    root.prepend(list);
    root.dataset.ready = "";
    select(0, false);
  }
})();
