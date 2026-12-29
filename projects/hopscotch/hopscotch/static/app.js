"use strict";

const EXAMPLES = [
  "spacecraft sends back pictures of a ringed planet",
  "company cuts thousands of jobs to save money",
  "storm forces people to leave their homes in Florida",
  "swimmer wins another gold medal in Athens",
  "new web browser challenges Microsoft",
];
const LABELS = { semantic: "Meaning", keyword: "Keywords", hybrid: "Hybrid" };

const $ = (id) => document.getElementById(id);
let latest = 0; // ignores answers to searches that have been replaced

// Builds an element. Text is always set as text, never as HTML.
function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c != null));
  return node;
}

async function api(path, params = {}) {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  const response = await fetch(`/api/${path}?${query}`);
  if (!response.ok) throw new Error(`The server answered ${response.status}`);
  return response.json();
}

function highlight(text, words) {
  if (!words.length) return [text];
  const known = new Set(words);
  return text.split(/((?:\p{L}\.){2,}|[\p{L}\p{N}]+(?:[.,]\p{N}+)*)/u).map((part) => {
    const plain = /^(\p{L}\.)+$/u.test(part) ? part.toLowerCase().replaceAll(".", "") : part.toLowerCase();
    return known.has(plain) ? el("mark", { textContent: part }) : part;
  });
}

function sectionName(r) {
  return el("b", { className: r.category.replace("/", ""), textContent: r.category });
}

function resultCard(r) {
  const more = el("button", { type: "button", className: "link", textContent: "Similar stories" });
  more.setAttribute("aria-expanded", "false");
  const card = el("article", {},
    el("div", { className: "meta" }, sectionName(r), r.source ? el("span", { textContent: r.source }) : null),
    el("h3", {}, ...highlight(r.title, r.matched)),
    el("p", {}, ...highlight(r.text, r.matched)),
    el("div", { className: "meta foot" }, more,
      r.semantic === null ? null : el("span", { textContent: `Meaning match ${Math.round(r.semantic * 100)}%` }),
      r.matched.length ? null : el("span", { textContent: "Shares no key words with your search" })));
  let list = null;
  more.addEventListener("click", async () => {
    if (list) { list.remove(); list = null; more.setAttribute("aria-expanded", "false"); return; }
    more.disabled = true;
    try {
      const { results } = await api(`similar/${r.id}`, { k: 4 });
      list = el("ul", { className: "similar" }, ...results.map((s) =>
        el("li", {}, el("span", { textContent: s.title }), sectionName(s))));
      card.append(list);
      more.setAttribute("aria-expanded", "true");
    } catch (error) {
      $("status").textContent = `Could not load similar stories. ${error.message}`;
    }
    more.disabled = false;
  });
  return card;
}

function resultList(results) {
  if (!results.length) return [el("p", { textContent: "Nothing found. Try other words, or search by meaning." })];
  return results.map(resultCard);
}

function drawPath(t) {
  const aside = $("path");
  aside.replaceChildren();
  aside.hidden = !t.hops.length;
  if (aside.hidden) return;
  const hop = (h, n) => el("li", {}, el("span", { className: "n", textContent: n + 1 }),
    el("span", {}, h.title, el("small", { textContent: `Layer ${h.layer}, ${Math.max(0, Math.round(h.semantic * 100))}% match` })));
  let steps = t.hops.map(hop);
  if (steps.length > 7) {
    const hidden = steps.length - 6;
    steps = [...steps.slice(0, 3),
      el("li", { className: "skip" }, el("span"), el("span", { textContent: `${hidden} more hops` })),
      ...steps.slice(-3)];
  }
  const share = (100 * t.comparisons / t.articles).toFixed(1);
  aside.append(
    el("h2", { id: "path-title", textContent: "How the index got there" }),
    el("p", { textContent: `Each hop lands on a closer article. It checked ${t.comparisons.toLocaleString()} of ${t.articles.toLocaleString()} (${share}%).` }),
    el("ol", { className: "court" }, ...steps),
    el("dl", { className: "timing" },
      el("dt", { textContent: "Index" }), el("dd", { textContent: `${t.index_ms.toFixed(2)} ms` }),
      el("dt", { textContent: "Checking every article" }), el("dd", { textContent: `${t.exact_ms.toFixed(2)} ms` }),
      el("dt", { textContent: "Same results" }), el("dd", { textContent: `${t.found} of ${t.k}` })));
}

async function run() {
  const q = $("q").value.trim();
  const mode = document.querySelector("[name=mode]:checked").value;
  const category = $("category").value;
  const ticket = ++latest;
  $("start").hidden = Boolean(q);
  $("layout").hidden = !q;
  document.title = q ? `${q} - Hopscotch` : "Hopscotch news search";
  if (!q) { $("status").textContent = ""; return; }
  $("status").textContent = "Searching";
  try {
    if (mode === "compare") {
      const sides = await Promise.all(["keyword", "semantic"].map((m) => api("search", { q, mode: m, category, k: 5 })));
      if (ticket !== latest) return;
      $("layout").className = "compare";
      $("path").hidden = true;
      $("results").replaceChildren(el("div", { className: "columns" }, ...sides.map((s, i) => el("section", {},
        el("h2", { textContent: ["Keywords", "Meaning"][i] }),
        el("p", { className: "quiet", textContent: ["Counts shared words (BM25)", "Compares what the text is about"][i] }),
        ...resultList(s.results)))));
      $("status").textContent = "The same search, two ways";
      return;
    }
    const wantPath = mode !== "keyword" && !category;
    const [found, trace] = await Promise.all([
      api("search", { q, mode, category }), wantPath ? api("trace", { q }) : { hops: [] }]);
    if (ticket !== latest) return;
    $("results").replaceChildren(...resultList(found.results));
    drawPath(trace);
    $("layout").className = trace.hops.length ? "" : "compare";
    $("status").textContent = found.results.length
      ? `Top ${found.results.length} by ${LABELS[mode].toLowerCase()}, in ${found.ms.total.toFixed(1)} ms` : "";
  } catch (error) {
    if (ticket === latest) $("status").textContent = `Search failed. ${error.message}. Try again.`;
  }
}

function readAddress() {
  const p = new URLSearchParams(location.search);
  $("q").value = p.get("q") ?? "";
  $("category").value = p.get("category") ?? "";
  const mode = [...document.getElementsByName("mode")].find((m) => m.value === p.get("mode"));
  (mode ?? document.getElementsByName("mode")[0]).checked = true;
  run();
}

function go() {
  const p = new URLSearchParams({ q: $("q").value.trim() });
  const mode = document.querySelector("[name=mode]:checked").value;
  if (mode !== "hybrid") p.set("mode", mode);
  if ($("category").value) p.set("category", $("category").value);
  history.pushState(null, "", p.get("q") ? `?${p}` : "/");
  run();
}

$("form").addEventListener("submit", (e) => { e.preventDefault(); go(); });
$("modes").addEventListener("change", go);
$("category").addEventListener("change", go);
addEventListener("popstate", readAddress);
$("examples").append(...EXAMPLES.map((text) => {
  const button = el("button", { type: "button", textContent: text });
  button.addEventListener("click", () => { $("q").value = text; go(); });
  return el("li", {}, button);
}));

api("stats").then((s) => {
  $("category").append(...s.categories.map((c) => el("option", { value: c, textContent: c })));
  $("stats").textContent = `${s.articles.toLocaleString()} articles, ${(s.parameters / 1e6).toFixed(1)}M-parameter model`;
}).catch(() => { $("stats").textContent = "The server is not responding"; }).finally(readAddress);
