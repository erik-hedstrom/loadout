// SAMPLE DATA - fictional listings. Replace with your real listings in the same shape.
// bedrooms: 0 means studio. rent: whole dollars per month.
(function (root) {
  const LISTINGS = [
    { id: 1, title: "Sunlit studio by the footbridge", neighborhood: "Riverside", bedrooms: 0, bathrooms: 1, rent: 1450 },
    { id: 2, title: "Brick one-bed with balcony", neighborhood: "Riverside", bedrooms: 1, bathrooms: 1, rent: 1850 },
    { id: 3, title: "Corner two-bed over the water", neighborhood: "Riverside", bedrooms: 2, bathrooms: 2, rent: 2600 },
    { id: 4, title: "Compact studio near the market", neighborhood: "Old Town", bedrooms: 0, bathrooms: 1, rent: 1350 },
    { id: 5, title: "One-bed with original floors", neighborhood: "Old Town", bedrooms: 1, bathrooms: 1, rent: 1700 },
    { id: 6, title: "Two-bed courtyard flat", neighborhood: "Old Town", bedrooms: 2, bathrooms: 1, rent: 2400 },
    { id: 7, title: "Three-bed townhouse floor", neighborhood: "Old Town", bedrooms: 3, bathrooms: 2, rent: 3200 },
    { id: 8, title: "High-floor one-bed", neighborhood: "Harbor View", bedrooms: 1, bathrooms: 1, rent: 2250 },
    { id: 9, title: "Two-bed with harbor outlook", neighborhood: "Harbor View", bedrooms: 2, bathrooms: 2, rent: 3100 },
    { id: 10, title: "Penthouse three-bed", neighborhood: "Harbor View", bedrooms: 3, bathrooms: 2, rent: 4200 },
    { id: 11, title: "Quiet one-bed on a tree-lined street", neighborhood: "Elm Park", bedrooms: 1, bathrooms: 1, rent: 1600 },
    { id: 12, title: "Garden two-bed", neighborhood: "Elm Park", bedrooms: 2, bathrooms: 1, rent: 2100 },
    { id: 13, title: "Family three-bed near the park", neighborhood: "Elm Park", bedrooms: 3, bathrooms: 2, rent: 2800 },
    { id: 14, title: "Renovated one-bed loft", neighborhood: "Riverside", bedrooms: 1, bathrooms: 1, rent: 2000 },
  ];

  if (typeof module !== "undefined" && module.exports) module.exports = LISTINGS;
  else root.LISTINGS = LISTINGS;
})(this);
