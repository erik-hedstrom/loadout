/*
 * Sample apartment listings. Replace with real data.
 * Fields: id, title, neighborhood, bedrooms (0 = studio), rent (USD per month, whole dollars).
 * Exposes window.LISTINGS in the browser and module.exports in Node (tests).
 */
(function (root, factory) {
  var data = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = data;
  } else {
    root.LISTINGS = data;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';
  return [
    { id: 'l1', title: 'Sunny corner studio', neighborhood: 'Old Town', bedrooms: 0, rent: 1250 },
    { id: 'l2', title: 'Brick-walled loft', neighborhood: 'Old Town', bedrooms: 1, rent: 1650 },
    { id: 'l3', title: 'Two-bed near the market', neighborhood: 'Old Town', bedrooms: 2, rent: 2300 },
    { id: 'l4', title: 'Quiet garden one-bed', neighborhood: 'Riverside', bedrooms: 1, rent: 1480 },
    { id: 'l5', title: 'Riverside family flat', neighborhood: 'Riverside', bedrooms: 3, rent: 2950 },
    { id: 'l6', title: 'Riverside two-bed with balcony', neighborhood: 'Riverside', bedrooms: 2, rent: 2180 },
    { id: 'l7', title: 'Maple Street studio', neighborhood: 'Maple Heights', bedrooms: 0, rent: 1100 },
    { id: 'l8', title: 'Maple Heights one-bed', neighborhood: 'Maple Heights', bedrooms: 1, rent: 1390 },
    { id: 'l9', title: 'Maple Heights three-bed townhouse', neighborhood: 'Maple Heights', bedrooms: 3, rent: 3100 },
    { id: 'l10', title: 'Eastgate bright two-bed', neighborhood: 'Eastgate', bedrooms: 2, rent: 1750 },
    { id: 'l11', title: 'Eastgate one-bed by the park', neighborhood: 'Eastgate', bedrooms: 1, rent: 1290 },
    { id: 'l12', title: 'Harbor View penthouse', neighborhood: 'Harbor View', bedrooms: 3, rent: 3400 }
  ];
});
