(function () {
  const F = window.Filters;
  const listings = window.LISTINGS;
  const options = F.deriveOptions(listings);
  const $ = (id) => document.getElementById(id);

  const form = $("filters");
  const minInput = $("min");
  const maxInput = $("max");
  let state = F.emptyState();

  function addCheckbox(container, name, value, label) {
    const wrapper = document.createElement("label");
    wrapper.className = "choice";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.name = name;
    box.value = value;
    wrapper.append(box, " " + label);
    $(container).append(wrapper);
  }

  function checkedValues(name) {
    return [...form.querySelectorAll(`input[name="${name}"]:checked`)].map((box) => box.value);
  }

  function setRentError(message, minBad, maxBad) {
    $("rent-error").textContent = message;
    minInput.setAttribute("aria-invalid", String(minBad));
    maxInput.setAttribute("aria-invalid", String(maxBad));
  }

  // Makes the controls match `state`.
  function syncForm() {
    minInput.value = state.min === null ? "" : state.min;
    maxInput.value = state.max === null ? "" : state.max;
    form.querySelectorAll('input[name="neighborhood"]').forEach((box) => {
      box.checked = state.neighborhoods.includes(box.value);
    });
    form.querySelectorAll('input[name="beds"]').forEach((box) => {
      box.checked = state.beds.includes(Number(box.value));
    });
    setRentError("", false, false);
  }

  function render() {
    const results = F.applyFilters(listings, state).sort((a, b) => a.rent - b.rent);
    const chips = F.activeFilters(state);

    $("count").textContent = `Showing ${results.length} of ${listings.length} listings`;
    $("toggle").textContent = chips.length ? `Filters (${chips.length} active)` : "Filters";

    $("active").hidden = chips.length === 0;
    $("chips").replaceChildren(
      ...chips.map((chip, index) => {
        const item = document.createElement("li");
        const button = document.createElement("button");
        button.type = "button";
        button.className = "chip";
        button.setAttribute("aria-label", `Remove filter: ${chip.label}`);
        button.textContent = `${chip.label} ×`;
        button.addEventListener("click", () => removeChip(chip, index));
        item.append(button);
        return item;
      })
    );

    $("results").replaceChildren(
      ...results.map((listing) => {
        const item = document.createElement("li");
        item.className = "card";
        const title = document.createElement("h3");
        title.textContent = listing.title;
        const meta = document.createElement("p");
        meta.textContent = `${listing.neighborhood} · ${F.bedLabel(listing.bedrooms)}`;
        const rent = document.createElement("p");
        rent.className = "rent";
        rent.textContent = `${F.formatRent(listing.rent)} / month`;
        item.append(title, meta, rent);
        return item;
      })
    );
    $("empty").hidden = results.length > 0;
  }

  function urlFor(query) {
    return location.pathname + query + location.hash;
  }

  // A user action: adds a history entry only if something changed.
  function commit(next) {
    state = next;
    const query = F.buildQuery(state, location.search);
    if (query !== F.buildQuery(F.parseQuery(location.search, options).state, location.search)) {
      history.pushState(null, "", urlFor(query));
    }
    $("notice").textContent = "";
    render();
  }

  // Page load and Back/Forward: the URL is the source of truth.
  function loadFromUrl() {
    const parsed = F.parseQuery(location.search, options);
    state = parsed.state;
    // Clean up bad values without adding a history entry.
    history.replaceState(null, "", urlFor(F.buildQuery(state, location.search)));
    $("notice").textContent = parsed.ignored.length
      ? `Some filters in this link couldn't be used and were ignored: ${parsed.ignored.join(", ")}.`
      : "";
    syncForm();
    render();
  }

  function applyRent() {
    const min = F.parseRentInput(minInput.value);
    const max = F.parseRentInput(maxInput.value);
    if (!min.valid || !max.valid) {
      setRentError("Enter rent as a whole dollar amount, such as 1800.", !min.valid, !max.valid);
      return;
    }
    if (min.value !== null && max.value !== null && min.value > max.value) {
      setRentError("Minimum rent can't be higher than maximum rent.", true, true);
      return;
    }
    setRentError("", false, false);
    commit({ ...state, min: min.value, max: max.value });
  }

  function reset() {
    commit(F.emptyState());
    syncForm();
  }

  function removeChip(chip, index) {
    commit(F.removeFilter(state, chip));
    syncForm();
    // The clicked button no longer exists, so move focus somewhere sensible.
    const remaining = $("chips").querySelectorAll("button");
    if (remaining.length) remaining[Math.min(index, remaining.length - 1)].focus();
    else $("results-heading").focus();
  }

  options.neighborhoods.forEach((n) => addCheckbox("neighborhoods", "neighborhood", n, n));
  options.beds.forEach((b) => addCheckbox("beds", "beds", b, F.bedLabel(b)));

  form.addEventListener("change", (event) => {
    if (event.target === minInput || event.target === maxInput) {
      applyRent();
      return;
    }
    // Leaves any half-typed rent value in the inputs untouched.
    commit({
      ...state,
      neighborhoods: checkedValues("neighborhood"),
      beds: checkedValues("beds").map(Number),
    });
  });
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    applyRent();
  });
  $("reset").addEventListener("click", reset);
  $("empty-reset").addEventListener("click", () => {
    reset();
    $("results-heading").focus();
  });
  $("toggle").addEventListener("click", () => {
    const open = $("filter-panel").classList.toggle("is-open");
    $("toggle").setAttribute("aria-expanded", String(open));
  });
  window.addEventListener("popstate", loadFromUrl);

  loadFromUrl();
})();
