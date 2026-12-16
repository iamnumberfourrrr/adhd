// A built site's client behaviour: the phone menu, the reader's Theme menu, the version menu and search. Loaded by every site Page.
(() => {
  const root = document.documentElement;

  const menu = document.querySelector(".adhd-site-menu");
  menu?.addEventListener("click", () => {
    const open = document.body.toggleAttribute("data-nav-open");
    menu.setAttribute("aria-expanded", String(open));
  });

  // The stylesheet was already swapped before first paint (see the head script); keep the menu in step and remember changes.
  const themes = document.querySelector(".adhd-toggle[data-toggle=site-theme]");
  if (themes) {
    themes.value = root.dataset.theme;
    themes.addEventListener("change", () => {
      document.getElementById("adhd-theme").href = themes.selectedOptions[0].dataset.href;
      root.dataset.theme = themes.value;
      try {
        localStorage.setItem("adhd-theme", themes.value);
      } catch {}
    });
  }

  // The version menu: each option's value is that version's index page.
  const versions = document.querySelector(".adhd-toggle[data-toggle=version]");
  versions?.addEventListener("change", () => {
    location.href = versions.value;
  });

  const box = document.querySelector(".adhd-search");
  if (!box) return;
  const input = box.querySelector("input");
  const list = box.querySelector("ul");
  let index;
  let loading;
  // A script, not fetch(): fetch is blocked for pages opened from disk (file://), which is how built sites are often read.
  const load = () =>
    (loading ??= new Promise((done) => {
      const script = document.createElement("script");
      script.src = box.dataset.index;
      script.onload = script.onerror = () => {
        index = window.__adhdSearch ?? [];
        done();
      };
      document.head.append(script);
    }));
  const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const show = () => {
    const query = input.value.trim().toLowerCase();
    if (!query || !index) {
      list.hidden = true;
      list.innerHTML = "";
      return;
    }
    const terms = query.split(/\s+/);
    const hits = [];
    for (const doc of index) {
      const haystack = `${doc.t} ${doc.h.map((h) => h[0]).join(" ")} ${doc.x}`.toLowerCase();
      if (!terms.every((t) => haystack.includes(t))) continue;
      let score = 1;
      let anchor = "";
      let heading = "";
      for (const t of terms) if (doc.t.toLowerCase().includes(t)) score += 10;
      for (const [text, id] of doc.h) {
        if (!terms.every((t) => text.toLowerCase().includes(t))) continue;
        score += 5;
        if (!anchor) [anchor, heading] = [`#${id}`, text];
      }
      const at = doc.x.toLowerCase().indexOf(terms[0]);
      const snippet = at < 0 ? "" : `${at > 40 ? "…" : ""}${doc.x.slice(Math.max(0, at - 40), at + 80)}…`;
      hits.push({ doc, score, anchor, heading, snippet });
    }
    hits.sort((a, b) => b.score - a.score);
    list.innerHTML =
      hits
        .slice(0, 8)
        .map(
          (h) =>
            `<li><a href="${escape(box.dataset.root + h.doc.u + h.anchor)}"><strong>${escape(h.doc.t)}</strong>${h.heading ? ` › ${escape(h.heading)}` : ""}${h.snippet ? `<span>${escape(h.snippet)}</span>` : ""}</a></li>`,
        )
        .join("") || '<li class="adhd-search-empty">No results</li>';
    list.hidden = false;
  };
  input.addEventListener("focus", load);
  input.addEventListener("input", async () => {
    await load();
    show();
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      input.value = "";
      show();
      input.blur();
    } else if (e.key === "Enter") {
      const first = list.querySelector("a");
      if (first) location.href = first.href;
    }
  });
  document.addEventListener("click", (e) => {
    if (!box.contains(e.target)) list.hidden = true;
  });
})();
