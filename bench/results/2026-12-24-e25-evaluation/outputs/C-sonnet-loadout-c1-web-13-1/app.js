// UI wiring. The URL query string is the only saved state.
(function () {
  const F = window.Filters;
  const listings = window.LISTINGS;
  const options = F.getOptions(listings);
  const $ = (id) => document.getElementById(id);
  const money = (n) => "$" + n.toLocaleString("en-US");
  const bedLabel = (b) => (b === 0 ? "Studio" : `${b} bedroom${b === 1 ? "" : "s"}`);

  let filters = F.emptyFilters();

  function addCheckboxes(containerId, name, values, labelFor) {
    for (const value of values) {
      const label = document.createElement("label");
      label.className = "check";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.name = name;
      input.value = value;
      label.append(input, " " + labelFor(value));
      $(containerId).append(label);
    }
  }

  function setRentError(message, badInputs = []) {
    $("rent-error").textContent = message;
    for (const id of ["min-rent", "max-rent"]) {
      $(id).setAttribute("aria-invalid", String(badInputs.includes(id)));
    }
  }

  function syncRentInputs() {
    $("min-rent").value = filters.min === null ? "" : filters.min;
    $("max-rent").value = filters.max === null ? "" : filters.max;
    setRentError("");
  }

  // Checkboxes are updated in place (never rebuilt) so keyboard focus survives.
  function syncCheckboxes() {
    for (const box of document.querySelectorAll('input[name="neighborhood"]')) {
      box.checked = filters.neighborhoods.includes(box.value);
    }
    for (const box of document.querySelectorAll('input[name="beds"]')) {
      box.checked = filters.beds.includes(Number(box.value));
    }
  }

  function activeChips() {
    const chips = [];
    if (filters.min !== null) {
      chips.push({ text: `Min rent ${money(filters.min)}`, remove: { min: null } });
    }
    if (filters.max !== null) {
      chips.push({ text: `Max rent ${money(filters.max)}`, remove: { max: null } });
    }
    for (const n of filters.neighborhoods) {
      chips.push({ text: n, remove: { neighborhoods: filters.neighborhoods.filter((x) => x !== n) } });
    }
    for (const b of filters.beds) {
      chips.push({ text: bedLabel(b), remove: { beds: filters.beds.filter((x) => x !== b) } });
    }
    return chips;
  }

  function render() {
    const results = F.applyFilters(listings, filters).sort((a, b) => a.rent - b.rent);
    const chips = activeChips();

    $("count").textContent = `Showing ${results.length} of ${listings.length} apartments`;
    $("filter-summary").textContent = chips.length ? `Filters (${chips.length} active)` : "Filters";
    $("active").hidden = chips.length === 0;
    $("empty").hidden = results.length !== 0;

    $("chips").replaceChildren(
      ...chips.map((chip, index) => {
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = `${chip.text} ×`;
        button.setAttribute("aria-label", `Remove filter: ${chip.text}`);
        button.addEventListener("click", () => {
          const removesRent = "min" in chip.remove || "max" in chip.remove;
          update(chip.remove, { syncRent: removesRent });
          // The clicked button no longer exists, so move focus somewhere useful.
          const remaining = $("chips").querySelectorAll("button");
          (remaining[Math.min(index, remaining.length - 1)] || $("results-heading")).focus();
        });
        item.append(button);
        return item;
      })
    );

    $("listings").replaceChildren(
      ...results.map((l) => {
        const item = document.createElement("li");
        const title = document.createElement("h3");
        title.textContent = l.title;
        const price = document.createElement("p");
        price.className = "price";
        price.textContent = `${money(l.rent)} / month`;
        const meta = document.createElement("p");
        meta.textContent = `${l.neighborhood} · ${bedLabel(l.bedrooms)} · ${l.bathrooms} bath`;
        item.append(title, price, meta);
        return item;
      })
    );
  }

  function writeUrl(method) {
    const url = location.pathname + F.toQuery(filters, location.search) + location.hash;
    if (url === location.pathname + location.search + location.hash) return;
    history[method + "State"](null, "", url);
  }

  // A user change: one new history entry, so Back undoes one step.
  function update(changes, { syncRent = false } = {}) {
    filters = { ...filters, ...changes };
    $("notice").textContent = "";
    if (syncRent) syncRentInputs();
    syncCheckboxes();
    writeUrl("push");
    render();
  }

  // Page load, refresh, direct link, Back and Forward.
  function loadFromUrl() {
    const parsed = F.parseQuery(location.search, options);
    filters = parsed.filters;
    writeUrl("replace"); // clean up bad values without adding history
    syncRentInputs();
    syncCheckboxes();
    render();

    $("notice").textContent = parsed.ignored.length
      ? `Some saved filters weren't recognized and were ignored: ${parsed.ignored.join("; ").slice(0, 200)}`
      : "";
  }

  function commitRent() {
    const min = F.parseRent($("min-rent").value);
    const max = F.parseRent($("max-rent").value);
    const bad = [];
    if (min === undefined) bad.push("min-rent");
    if (max === undefined) bad.push("max-rent");
    if (bad.length) {
      setRentError("Enter a whole dollar amount up to 1,000,000, or leave it blank.", bad);
    } else if (F.isReversed(min, max)) {
      setRentError("Minimum rent can't be higher than maximum rent.", ["min-rent", "max-rent"]);
    } else {
      setRentError("");
      if (min !== filters.min || max !== filters.max) update({ min, max });
    }
  }

  addCheckboxes("neighborhood-options", "neighborhood", options.neighborhoods, (n) => n);
  addCheckboxes("beds-options", "beds", options.beds, bedLabel);

  $("filters").addEventListener("submit", (event) => {
    event.preventDefault();
    commitRent();
  });

  $("filters").addEventListener("change", (event) => {
    const { name, type } = event.target;
    if (type !== "checkbox") return commitRent();
    const checked = [...document.querySelectorAll(`input[name="${name}"]:checked`)].map((i) => i.value);
    update(name === "beds" ? { beds: checked.map(Number) } : { neighborhoods: checked });
  });

  function reset() {
    update(F.emptyFilters(), { syncRent: true });
    $("results-heading").focus();
  }
  $("reset").addEventListener("click", reset);
  $("empty-reset").addEventListener("click", reset);

  window.addEventListener("popstate", loadFromUrl);

  // Filters start collapsed on narrow screens and are always open on wide ones.
  const wide = window.matchMedia("(min-width: 48rem)");
  const setPanel = () => ($("filter-panel").open = wide.matches);
  wide.addEventListener("change", setPanel);
  setPanel();

  loadFromUrl();
})();
