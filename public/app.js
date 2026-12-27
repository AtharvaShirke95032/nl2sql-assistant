// public/app.js: the Ask the Store frontend.
// Security rule: everything that comes from the API (database values, AI text) is put
// into the page with textContent / DOM nodes only, never innerHTML.

"use strict";

const MAX_LEN = 500;
const MAX_CARDS = 20;
const REQUEST_TIMEOUT_MS = 90_000;
const BUSY_MESSAGE = "The service is busy or unavailable. Please try again in a moment.";

const form = document.getElementById("ask-form");
const input = document.getElementById("question");
const askBtn = document.getElementById("ask-btn");
const counter = document.getElementById("counter");
const results = document.getElementById("results");
const chips = Array.from(document.querySelectorAll(".chip"));
const themeToggle = document.getElementById("theme-toggle");

let busy = false;

// ---------------------------------------------------------------------------
// Small DOM helpers
// ---------------------------------------------------------------------------

/** Create an element. `text` is always set with textContent (safe for API data). */
function el(tag, { className, text, attrs } = {}, children = []) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  if (attrs) for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  for (const child of children) if (child) node.append(child);
  return node;
}

// Static, hard-coded icon markup only (no API data ever goes through here).
const ICONS = {
  chevron: '<path d="M9 6l6 6-6 6"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 0 1 4.8 1c0 1.7-2.3 2-2.3 3.5"/><path d="M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>',
  alert: '<path d="M12 3l9.5 16.5h-19z"/><path d="M12 10v4"/><path d="M12 17h.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  wifi: '<path d="M2 8.8a15 15 0 0 1 20 0"/><path d="M5.5 12.5a10 10 0 0 1 13 0"/><path d="M9 16.2a5 5 0 0 1 6 0"/><path d="M12 20h.01"/>',
};

function icon(name, size = 16) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", size);
  svg.setAttribute("height", size);
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  if (name === "chevron") svg.setAttribute("class", "chev");
  svg.innerHTML = ICONS[name]; // constant string from the table above
  return svg;
}

// ---------------------------------------------------------------------------
// Composer: counter, auto-grow, Enter to submit
// ---------------------------------------------------------------------------

function updateComposer() {
  const len = input.value.length;
  counter.textContent = `${len} / ${MAX_LEN}`;
  counter.classList.toggle("is-near", len >= MAX_LEN - 50 && len < MAX_LEN);
  counter.classList.toggle("is-full", len >= MAX_LEN);
  askBtn.disabled = busy || input.value.trim().length === 0;

  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 220)}px`;
}

input.addEventListener("input", updateComposer);

input.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    form.requestSubmit();
  }
});

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const question = input.value.trim();
  if (!question || busy) return;
  ask(question);
});

for (const chip of chips) {
  chip.addEventListener("click", () => {
    if (busy) return;
    input.value = chip.dataset.q;
    updateComposer();
    ask(chip.dataset.q);
  });
}

// "/" focuses the question box from anywhere on the page
document.addEventListener("keydown", (e) => {
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? "");
  if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
    e.preventDefault();
    input.focus();
  }
});

function setBusy(value) {
  busy = value;
  askBtn.classList.toggle("is-loading", value);
  askBtn.querySelector(".btn__label").textContent = value ? "Asking…" : "Ask";
  askBtn.setAttribute("aria-busy", String(value));
  for (const chip of chips) chip.disabled = value;
  updateComposer();
}

// ---------------------------------------------------------------------------
// Theme toggle (persisted)
// ---------------------------------------------------------------------------

themeToggle.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("theme", next); } catch { /* private mode */ }
});

// ---------------------------------------------------------------------------
// Asking
// ---------------------------------------------------------------------------

async function ask(question) {
  setBusy(true);
  const card = createCard(question);
  const stopLoading = showLoading(card);
  results.prepend(card.root);
  trimHistory();

  const started = performance.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response;
  let data = null;
  try {
    response = await fetch("/ask", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
      signal: controller.signal,
    });
    try { data = await response.json(); } catch { data = null; }
  } catch {
    response = null;
  } finally {
    clearTimeout(timeout);
    stopLoading();
  }

  card.setElapsed(performance.now() - started);

  try {
    if (!response) {
      renderBusy(card);
    } else if (response.status === 429) {
      renderRateLimited(card, response.headers.get("Retry-After"));
    } else if (response.status === 400) {
      renderValidation(card, data?.error);
    } else if (response.status === 503) {
      renderBusy(card);
    } else if (data?.status === "ok") {
      renderOk(card, data);
    } else if (data?.status === "refused") {
      renderRefused(card, data);
    } else if (data?.status === "error") {
      renderError(card, data);
    } else {
      renderError(card, { error: `Unexpected response from the server (HTTP ${response.status}).` });
    }
  } catch (err) {
    // A rendering bug should never leave the UI stuck
    console.error(err);
    renderError(card, { error: "Something went wrong while showing this answer." });
  }

  setBusy(false);
}

function trimHistory() {
  while (results.children.length > MAX_CARDS) results.lastElementChild.remove();
}

// ---------------------------------------------------------------------------
// Card skeleton
// ---------------------------------------------------------------------------

function createCard(question) {
  const status = el("span", { className: "badge badge--muted", text: "running" });
  const elapsed = el("span", { text: "" });
  const meta = el("div", { className: "card__meta" }, [elapsed, status]);
  const head = el("div", { className: "card__head" }, [
    el("p", { className: "card__question", text: question }),
    meta,
  ]);
  const body = el("div", { className: "card__body" });
  const root = el("article", { className: "card" }, [head, body]);

  return {
    root,
    body,
    question,
    setStatus(text, variant) {
      status.textContent = text;
      status.className = `badge badge--${variant}`;
    },
    setElapsed(ms) {
      elapsed.textContent = `${(ms / 1000).toFixed(1)}s`;
    },
  };
}

function showLoading(card) {
  const label = el("span", { text: "Writing and checking the SQL…" });
  const seconds = el("span", { className: "muted", text: "0s" });
  card.body.append(
    el("div", { className: "loading-row" }, [el("span", { className: "spinner" }), label, seconds]),
    el("div", {}, [
      el("div", { className: "skeleton", attrs: { style: "width: 72%" } }),
      el("div", { className: "skeleton", attrs: { style: "width: 54%" } }),
      el("div", { className: "skeleton", attrs: { style: "width: 63%" } }),
    ]),
  );
  const t0 = performance.now();
  const timer = setInterval(() => {
    const s = Math.floor((performance.now() - t0) / 1000);
    seconds.textContent = `${s}s`;
    if (s === 8) label.textContent = "Still working, some questions take a little longer…";
  }, 250);
  return () => {
    clearInterval(timer);
    card.body.replaceChildren();
  };
}

// ---------------------------------------------------------------------------
// Renderers, one per response type
// ---------------------------------------------------------------------------

function renderOk(card, data) {
  card.setStatus("ok", "ok");
  const { body } = card;

  if (data.answer) body.append(el("p", { className: "answer", text: data.answer }));

  body.append(renderTable(data.columns ?? [], data.rows ?? [], data.rowCount));

  if (data.sql) body.append(renderSqlBlock(data.sql));

  if (data.explanation) {
    body.append(
      el("div", {}, [
        el("div", { className: "section-label", text: "What the query does" }),
        el("p", { className: "explanation", text: data.explanation }),
      ]),
    );
  }

  if (Array.isArray(data.assumptions) && data.assumptions.length > 0) {
    body.append(
      el("div", { className: "assumptions" }, [
        el("div", { className: "section-label", text: "Assumptions the assistant made" }),
        el("ul", {}, data.assumptions.map((a) => el("li", { text: a }))),
      ]),
    );
  }

  body.append(attemptsFooter(data.attempts));
}

function renderRefused(card, data) {
  card.setStatus("needs input", "refused");
  const reason = String(data.reason ?? "The assistant could not answer this question.");
  const isQuestion = reason.trim().endsWith("?");
  card.body.append(
    callout({
      variant: "info",
      iconName: isQuestion ? "help" : "info",
      title: isQuestion ? "Could you clarify?" : "The assistant can't answer that",
      text: reason,
      action: editButton(card.question, isQuestion ? "Rephrase question" : "Edit question"),
    }),
  );
}

function renderError(card, data) {
  card.setStatus("error", "error");
  const { body } = card;
  body.append(
    callout({
      variant: "error",
      iconName: "alert",
      title: "Couldn't answer this question",
      text: data.error ?? "Something went wrong.",
    }),
  );

  if (Array.isArray(data.failedAttempts) && data.failedAttempts.length > 0) {
    const list = data.failedAttempts.map((a, i) =>
      el("div", { className: "attempt" }, [
        el("div", { className: "attempt__head", text: `Attempt ${i + 1}` }),
        el("p", { className: "attempt__error", text: a.error ?? "" }),
        a.sql ? highlightSql(a.sql) : null,
      ]),
    );
    body.append(
      el("details", { className: "block" }, [
        el("summary", {}, [
          icon("chevron", 14),
          el("span", { text: `Details · ${data.failedAttempts.length} failed attempt${data.failedAttempts.length === 1 ? "" : "s"}` }),
        ]),
        ...list,
      ]),
    );
  }

  if (data.attempts) body.append(attemptsFooter(data.attempts));
}

function renderValidation(card, message) {
  card.setStatus("invalid", "warn");
  card.body.append(
    callout({
      variant: "warn",
      iconName: "alert",
      title: "Please check your question",
      text: message || "The question was not accepted.",
    }),
  );
}

function renderRateLimited(card, retryAfterHeader) {
  card.setStatus("429", "warn");
  let remaining = Math.max(1, Math.ceil(Number(retryAfterHeader)) || 60);
  const textNode = el("p", { className: "callout__text" });
  const update = () => {
    textNode.textContent =
      remaining > 0
        ? `You're asking too fast. Try again in ${remaining} second${remaining === 1 ? "" : "s"}.`
        : "You can ask again now.";
  };
  update();
  const timer = setInterval(() => {
    remaining -= 1;
    update();
    if (remaining <= 0 || !card.root.isConnected) clearInterval(timer);
  }, 1000);

  card.body.append(
    calloutShell("warn", "clock", "Slow down a little", [textNode]),
  );
}

function renderBusy(card) {
  card.setStatus("unavailable", "error");
  card.body.append(
    callout({ variant: "error", iconName: "wifi", title: "Service unavailable", text: BUSY_MESSAGE }),
  );
}

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

function callout({ variant, iconName, title, text, action }) {
  const children = [el("p", { className: "callout__text", text })];
  if (action) children.push(el("div", { className: "callout__actions" }, [action]));
  return calloutShell(variant, iconName, title, children);
}

function calloutShell(variant, iconName, title, children) {
  return el("div", { className: `callout callout--${variant}`, attrs: { role: variant === "error" ? "alert" : "status" } }, [
    el("span", { className: "callout__icon" }, [icon(iconName, 15)]),
    el("div", {}, [el("p", { className: "callout__title", text: title }), ...children]),
  ]);
}

function editButton(question, label) {
  const btn = el("button", { className: "btn btn--ghost", text: label, attrs: { type: "button" } });
  btn.addEventListener("click", () => {
    input.value = question;
    updateComposer();
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  return btn;
}

function attemptsFooter(attempts) {
  const n = Number(attempts) || 1;
  return el("div", { className: "foot" }, [
    el("span", { className: `badge ${n > 1 ? "badge--warn" : "badge--muted"}`, text: `attempts: ${n}` }),
  ]);
}

// ---------- Result table ----------

const numberFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
const ISO_MIDNIGHT = /^(\d{4}-\d{2}-\d{2})T00:00:00(?:\.000)?Z$/;
const ISO_TIMESTAMP = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?Z$/;

// Columns whose numbers are identifiers or calendar values, not quantities
const looksLikeCode = (name) => /(^|_)(id|year|month|day|week|quarter|zip|code)$/i.test(name);

function formatCell(value, column) {
  if (value === null || value === undefined) return { text: "NULL", className: "null" };
  if (typeof value === "number") {
    return { text: looksLikeCode(column) ? String(value) : numberFormat.format(value), className: "num" };
  }
  if (typeof value === "boolean") return { text: String(value) };
  if (typeof value === "string") {
    const midnight = value.match(ISO_MIDNIGHT);
    if (midnight) return { text: midnight[1] };
    const ts = value.match(ISO_TIMESTAMP);
    if (ts) return { text: `${ts[1]} ${ts[2]} UTC` };
    return { text: value };
  }
  return { text: JSON.stringify(value) };
}

function renderTable(columns, rows, rowCount) {
  const count = typeof rowCount === "number" ? rowCount : rows.length;
  const label = el("div", { className: "section-label" }, [
    el("span", { text: "Result" }),
    el("span", { text: `${numberFormat.format(count)} row${count === 1 ? "" : "s"}${count >= 100 ? " (limited to 100)" : ""}` }),
  ]);

  if (rows.length === 0) {
    return el("div", {}, [label, el("div", { className: "empty", text: "No matching data" })]);
  }

  // A column is numeric (right-aligned) if all its non-null values are numbers
  const numeric = columns.map((c) =>
    rows.every((r) => r[c] === null || r[c] === undefined || typeof r[c] === "number"),
  );

  const thead = el("thead", {}, [
    el("tr", {}, columns.map((c, i) => el("th", { className: numeric[i] ? "num" : "", text: c, attrs: { scope: "col" } }))),
  ]);
  const tbody = el(
    "tbody",
    {},
    rows.map((row) =>
      el(
        "tr",
        {},
        columns.map((c) => {
          const { text, className } = formatCell(row[c], c);
          return el("td", { className, text });
        }),
      ),
    ),
  );

  return el("div", {}, [
    label,
    el("div", { className: "table-wrap", attrs: { tabindex: "0", role: "region", "aria-label": "Query result" } }, [
      el("table", {}, [thead, tbody]),
    ]),
  ]);
}

// ---------- SQL block ----------

function renderSqlBlock(sql) {
  const copyBtn = el("button", { className: "btn btn--ghost copy-btn", attrs: { type: "button", "aria-label": "Copy SQL" } }, [
    icon("copy", 13),
    el("span", { text: "Copy" }),
  ]);
  copyBtn.addEventListener("click", async (e) => {
    e.preventDefault(); // don't toggle the <details>
    e.stopPropagation();
    const ok = await copyText(sql);
    copyBtn.replaceChildren(icon(ok ? "check" : "copy", 13), el("span", { text: ok ? "Copied" : "Copy failed" }));
    copyBtn.classList.toggle("is-done", ok);
    setTimeout(() => {
      copyBtn.replaceChildren(icon("copy", 13), el("span", { text: "Copy" }));
      copyBtn.classList.remove("is-done");
    }, 1600);
  });

  return el("details", { className: "block", attrs: { open: "" } }, [
    el("summary", {}, [icon("chevron", 14), el("span", { text: "Generated SQL" }), el("span", { className: "spacer" }), copyBtn]),
    highlightSql(sql),
  ]);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback for non-secure contexts
    const ta = el("textarea", { attrs: { readonly: "", style: "position:fixed;opacity:0" } });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    ta.remove();
    return ok;
  }
}

const SQL_KEYWORDS = new Set(
  ("select from where and or not in is null as on join left right inner outer full cross group by order " +
    "having limit offset distinct with union all except intersect case when then else end asc desc between " +
    "like ilike exists interval true false over partition filter nulls first last any some using lateral " +
    "extract date timestamp numeric integer int text cast recursive values").split(" "),
);

// Keywords that start a new line when the model returns a one-line query
const CLAUSE_START = new Set(["from", "where", "group", "order", "having", "limit", "offset", "join", "left", "right", "inner", "full", "cross", "union", "except", "intersect"]);
const JOIN_PREFIX = new Set(["left", "right", "inner", "full", "cross", "outer"]);

const TOKEN_RE = /(--[^\n]*)|('(?:[^']|'')*'?)|("(?:[^"]|"")*"?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_$]*)|(\s+)|([\s\S])/g;

/** Build a highlighted <pre> from DOM nodes (textContent only). */
function highlightSql(sql) {
  const pre = el("pre", { className: "code" });
  const code = el("code");
  pre.append(code);

  const reflow = !sql.includes("\n");
  let prevWord = "";
  let pendingSpace = "";
  let depth = 0;
  let first = true;

  const push = (text, cls) => {
    if (pendingSpace) {
      code.append(document.createTextNode(pendingSpace));
      pendingSpace = "";
    }
    code.append(cls ? el("span", { className: cls, text }) : document.createTextNode(text));
    first = false;
  };

  for (const m of sql.matchAll(TOKEN_RE)) {
    const [tok, comment, str, ident, num, word, space] = m;
    if (space !== undefined) {
      pendingSpace = first ? "" : reflow ? " " : space;
      continue;
    }
    if (comment) { push(tok, "tok-com"); continue; }
    if (str) { push(tok, "tok-str"); prevWord = ""; continue; }
    if (ident) { push(tok); prevWord = ""; continue; }
    if (num) { push(tok, "tok-num"); prevWord = ""; continue; }
    if (word) {
      const lower = word.toLowerCase();
      const isKw = SQL_KEYWORDS.has(lower);
      const nextChar = sql[m.index + word.length];
      if (reflow && isKw && depth === 0 && !first && CLAUSE_START.has(lower) &&
          !(lower === "join" && JOIN_PREFIX.has(prevWord))) {
        pendingSpace = "\n";
      }
      push(word, isKw ? "tok-kw" : nextChar === "(" ? "tok-fn" : "");
      prevWord = lower;
      continue;
    }
    if (tok === "(") depth += 1;
    if (tok === ")") depth = Math.max(0, depth - 1);
    push(tok);
    prevWord = "";
  }
  return pre;
}

// ---------------------------------------------------------------------------
updateComposer();
