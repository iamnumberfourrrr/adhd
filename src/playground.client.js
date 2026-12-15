// Playground client: edits re-render the preview through the serve render route, debounced; the Chrome's Theme
// switcher (`adhd:theme`) and Mode toggle (`data-mode`) re-render it too. The source lives in the URL hash, so a
// reload or a shared link brings the same edit back.
(() => {
  const data = JSON.parse(document.getElementById("adhd-play-data").textContent);
  const byName = new Map(data.components.map((c) => [c.name, c]));
  const $ = (name) => document.querySelector(`[data-play="${name}"]`);
  const pick = $("component");
  const source = $("source");
  const frame = $("frame");
  const status = $("status");
  const problems = $("problems");
  const root = document.documentElement;

  const encode = (text) => {
    const bytes = new TextEncoder().encode(text);
    let bin = "";
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };
  const decode = (code) => {
    const bin = atob(code.replace(/-/g, "+").replace(/_/g, "/"));
    return new TextDecoder().decode(Uint8Array.from(bin, (ch) => ch.charCodeAt(0)));
  };
  const mode = () => root.dataset.mode || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");

  // The preview is sandboxed without same-origin access, so it reports its scroll position by message and the
  // next render restores it: typing must not throw the reader back to the top.
  let scrollY = 0;
  addEventListener("message", (e) => {
    if (e.source === frame.contentWindow && typeof e.data?.adhdScroll === "number") scrollY = e.data.adhdScroll;
  });
  const withScroll = (page) =>
    page.replace(
      "</body>",
      `<script>addEventListener("load",()=>scrollTo(0,${scrollY}));addEventListener("scroll",()=>parent.postMessage({adhdScroll:scrollY},"*"),{passive:true})<\/script></body>`,
    );

  const showProblems = (list) => {
    status.textContent = list.length === 0 ? "No problems" : `${list.length} problem${list.length === 1 ? "" : "s"}`;
    status.dataset.state = list.length === 0 ? "ok" : "error";
    problems.replaceChildren(
      ...list.map((d) => {
        const li = document.createElement("li");
        const code = document.createElement("span");
        code.className = "u-muted";
        code.textContent = ` [${d.code}]`;
        li.append(`${d.line}:${d.col} ${d.message}`, code);
        return li;
      }),
    );
    problems.hidden = list.length === 0;
  };

  let pending;
  let inflight;
  const render = async () => {
    clearTimeout(pending);
    inflight?.abort();
    const ctrl = new AbortController();
    inflight = ctrl;
    status.textContent = "Rendering…";
    status.dataset.state = "busy";
    try {
      const res = await fetch(data.render, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ source: source.value, theme: root.dataset.theme, mode: mode() }),
        signal: ctrl.signal,
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || res.statusText);
      frame.srcdoc = withScroll(body.page);
      showProblems(body.diagnostics);
    } catch (err) {
      if (err.name === "AbortError") return;
      status.textContent = `Preview failed: ${err.message}`;
      status.dataset.state = "error";
    }
  };
  const schedule = () => {
    clearTimeout(pending);
    pending = setTimeout(render, 200);
  };

  const reference = (c) => {
    $("ref-name").textContent = `x-${c.name}`;
    $("ref-use").textContent = c.useWhen;
    const box = $("ref-props");
    if (c.props.length === 0) {
      box.textContent = "No props.";
      return;
    }
    const table = document.createElement("table");
    table.innerHTML = "<thead><tr><th>Prop</th><th>Type</th><th>Default</th></tr></thead>";
    const body = table.createTBody();
    for (const p of c.props) {
      const row = body.insertRow();
      const name = document.createElement("code");
      name.textContent = p.name + (p.required ? "" : "?");
      row.insertCell().append(name);
      row.insertCell().textContent = p.type;
      row.insertCell().textContent = p.default ?? (p.required ? "required" : "");
    }
    box.replaceChildren(table);
  };

  const saveUrl = () => {
    const u = new URL(location.href);
    u.searchParams.set("component", pick.value);
    u.hash = source.value === byName.get(pick.value).example ? "" : `src=${encode(source.value)}`;
    history.replaceState(null, "", u);
  };
  const load = (name, text) => {
    pick.value = name;
    source.value = text ?? byName.get(name).example;
    reference(byName.get(name));
    saveUrl();
    scrollY = 0;
    render();
  };

  pick.addEventListener("change", () => load(pick.value));
  $("reset").addEventListener("click", () => load(pick.value));
  source.addEventListener("input", () => {
    saveUrl();
    schedule();
  });
  source.addEventListener("keydown", (e) => {
    if (e.key === "Tab" && !e.shiftKey && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      source.setRangeText("  ", source.selectionStart, source.selectionEnd, "end");
      source.dispatchEvent(new Event("input"));
    } else if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      render();
    }
  });

  const flash = (button, text) => {
    const label = button.textContent;
    button.textContent = text;
    setTimeout(() => (button.textContent = label), 1200);
  };
  const copy = async (button, text) => {
    try {
      await navigator.clipboard.writeText(text);
      flash(button, "Copied");
    } catch {
      flash(button, "Copy failed");
    }
  };
  $("copy").addEventListener("click", (e) => copy(e.currentTarget, source.value));
  $("share").addEventListener("click", (e) => copy(e.currentTarget, location.href));

  document.addEventListener("adhd:theme", render);
  new MutationObserver(render).observe(root, { attributes: true, attributeFilter: ["data-mode"] });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => root.dataset.mode || render());

  // The server rendered the requested Component's example; a hash holds an edit to restore on top of it.
  const hash = new URLSearchParams(location.hash.slice(1)).get("src");
  let restored;
  try {
    restored = hash ? decode(hash) : undefined;
  } catch {
    restored = undefined;
  }
  reference(byName.get(pick.value));
  if (restored !== undefined) load(pick.value, restored);
  // Without a forced Mode the server-rendered preview already follows the system setting by CSS.
  else if (root.dataset.mode) render();
})();
