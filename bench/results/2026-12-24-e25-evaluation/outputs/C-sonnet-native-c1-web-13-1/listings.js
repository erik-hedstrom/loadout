// Fictional sample data. Replace with your real listings, keeping the same fields.
// rent: whole dollars per month. bedrooms: 0 means studio.
(function (root) {
  const LISTINGS = [
    { id: 1, title: "Sunny studio near the river path", neighborhood: "Riverside", bedrooms: 0, rent: 1450 },
    { id: 2, title: "One-bed with balcony", neighborhood: "Riverside", bedrooms: 1, rent: 1850 },
    { id: 3, title: "Corner two-bed with water view", neighborhood: "Riverside", bedrooms: 2, rent: 2400 },
    { id: 4, title: "Brick-walled one-bed", neighborhood: "Old Town", bedrooms: 1, rent: 2100 },
    { id: 5, title: "Renovated two-bed walk-up", neighborhood: "Old Town", bedrooms: 2, rent: 2750 },
    { id: 6, title: "Three-bed townhouse floor", neighborhood: "Old Town", bedrooms: 3, rent: 3600 },
    { id: 7, title: "Quiet two-bed with parking", neighborhood: "Maple Heights", bedrooms: 2, rent: 2200 },
    { id: 8, title: "Family three-bed by the school", neighborhood: "Maple Heights", bedrooms: 3, rent: 2900 },
    { id: 9, title: "Garden-level one-bed", neighborhood: "Maple Heights", bedrooms: 1, rent: 1700 },
    { id: 10, title: "Loft-style studio", neighborhood: "Harbor District", bedrooms: 0, rent: 1950 },
    { id: 11, title: "High-floor two-bed", neighborhood: "Harbor District", bedrooms: 2, rent: 3400 },
    { id: 12, title: "Cozy one-bed off the park", neighborhood: "Elm Park", bedrooms: 1, rent: 1600 },
    { id: 13, title: "Spacious three-bed duplex", neighborhood: "Elm Park", bedrooms: 3, rent: 3100 },
    { id: 14, title: "Compact studio, utilities included", neighborhood: "Elm Park", bedrooms: 0, rent: 1250 },
  ];

  if (typeof module !== "undefined" && module.exports) module.exports = LISTINGS;
  else root.LISTINGS = LISTINGS;
})(this);
