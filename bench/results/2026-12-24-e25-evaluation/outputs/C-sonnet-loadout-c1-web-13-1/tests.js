// Logic tests. Run `node tests.js`, or open tests.html in a browser.
(function () {
  const inNode = typeof module !== "undefined" && !!module.exports;
  const F = inNode ? require("./filters.js") : window.Filters;
  const data = inNode ? require("./data.js") : window.LISTINGS;
  const options = F.getOptions(data);
  const lines = [];
  let failed = 0;

  function test(name, actual, expected) {
    const a = JSON.stringify(actual);
    const e = JSON.stringify(expected);
    if (a !== e) failed++;
    lines.push(a === e ? `PASS ${name}` : `FAIL ${name}\n  expected ${e}\n  actual   ${a}`);
  }

  const parse = (query) => F.parseQuery(query, options);
  const ids = (query) => F.applyFilters(data, parse(query).filters).map((l) => l.id);
  const none = F.emptyFilters();

  test("neighborhood options come from data", options.neighborhoods, ["Elm Park", "Harbor View", "Old Town", "Riverside"]);
  test("bedroom options come from data", options.beds, [0, 1, 2, 3]);
  test("no filters shows everything", ids("").length, data.length);
  test("rent range is inclusive", ids("?min_rent=2000&max_rent=2600"), [3, 6, 8, 12, 14]);
  test("combined filters", ids("?max_rent=2400&neighborhood=Riverside&neighborhood=Old+Town&beds=1&beds=2"), [2, 5, 6, 14]);
  test("studio (0) is a real selection", ids("?beds=0"), [1, 4]);
  test("empty result", ids("?neighborhood=Elm+Park&beds=0"), []);

  const saved = { min: 1500, max: 3000, neighborhoods: ["Harbor View", "Old Town"], beds: [0, 2] };
  test("URL round trip (refresh)", parse(F.toQuery(saved)), { filters: saved, ignored: [] });

  test("invalid values are dropped", parse("?min_rent=abc&max_rent=-5&neighborhood=Atlantis&beds=9&beds=two"), {
    filters: none,
    ignored: ["min_rent=abc", "max_rent=-5", "neighborhood=Atlantis", "beds=9", "beds=two"],
  });
  test("valid values survive beside invalid ones", parse("?beds=2&beds=99&min_rent=1e9").filters, { ...none, beds: [2] });
  test("reversed range is dropped", parse("?min_rent=3000&max_rent=1000").filters, none);
  test("empty parameters are silent", parse("?min_rent=&beds=&neighborhood="), { filters: none, ignored: [] });
  test("duplicates and case are normalized", F.toQuery(parse("?neighborhood=old+town&neighborhood=Old+Town").filters), "?neighborhood=Old+Town");
  test("unrelated parameters are kept", F.toQuery(none, "?utm_source=ad&beds=2"), "?utm_source=ad");
  test("rent text parsing", ["", "$2,000", "0", "12.5", "2,00", "1000001"].map((t) => String(F.parseRent(t))),
    ["null", "2000", "0", "undefined", "undefined", "undefined"]);

  lines.push(failed ? `${failed} test(s) failed` : "All tests passed");
  if (inNode) {
    console.log(lines.join("\n"));
    process.exitCode = failed ? 1 : 0;
  } else {
    document.getElementById("output").textContent = lines.join("\n");
  }
})();
