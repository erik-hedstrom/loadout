# ADR: REST vs GraphQL for the inventory API

**Status:** Proposed
**Date:** 2026-12-24
**Deciders:** Application owner and team

---

## 1. Context and assumptions

These assumptions define the scope. Section 6 lists what would change the answer.

- **Client:** One web UI (SPA) built and owned by the same team. No mobile, partner, or public clients in the initial scope.
- **Team:** 1–3 developers, comfortable with TypeScript and SQL. No assumed GraphQL experience.
- **Scale:** Up to ~50k SKUs, ~50 locations, ~100 concurrent staff users, a few hundred adjustments per day. One region, one PostgreSQL database.
- **Scope:**
  - **Products:** SKU, name, unit of measure, reorder point.
  - **Locations:** Flat list (warehouse, shelf, bin).
  - **Stock levels:** Quantity on hand per product per location.
  - **Adjustments:** Append-only ledger. Types: receipt, shipment, damage, count correction, transfer.
- **Auth:** Staff sign in through the existing session/OIDC setup. Roles: viewer, clerk, manager.
- **Out of scope:** Real-time push, offline mode, multi-tenant isolation, third-party integrations.

---

## 2. Decision

**Use REST over HTTP and JSON, described by an OpenAPI document.**

- Reads are resource-oriented: `GET /products`, `GET /stock-levels`, and so on.
- Stock changes are **commands**, not field edits: `POST /stock-adjustments` and `POST /stock-transfers`. Nothing writes an absolute `quantity` field.
- Errors use RFC 9457 `application/problem+json`.
- Lists use cursor pagination and an allow-list of filters.
- Correctness is enforced in PostgreSQL (transactions, conditional updates, `CHECK` constraints, unique keys). The API style does not provide it.

---

## 3. Comparison

| Dimension | REST | GraphQL | Edge for this scope |
|---|---|---|---|
| **Implementation effort** | Low. One handler per workflow calls a service. OpenAPI generates client types. | Higher. Schema, resolvers, a DataLoader per relation, codegen, and a mutation design. Roughly 1.3–1.5× for the same scope (rough estimate). | REST |
| **Client data access** | Fixed response shapes. Screens use one or more endpoints, or a documented `include=` parameter. | Client selects fields in one request. Flexible. | GraphQL in principle. The benefit is small with one client and a few screens. |
| **Filtering and pagination** | Explicit query params (`locationId`, `belowReorderPoint`). Cursor pagination. Unknown params return 400. | Field arguments and input types. Relay-style connections. Unbounded filter combinations are a risk to manage. | REST (easier to bound) |
| **Validation** | OpenAPI/zod schema at the route boundary. Business rules in the service. Returns 422. | Types validate shape. Business rules still need to live in resolvers or services. | Tie |
| **Authorization** | Route middleware for roles, plus a resource check in the service. Easy to review. | Checks per resolver and per field. A forgotten nested field can leak data. | REST |
| **Caching** | `ETag` and `If-Match` on GET and PATCH. Private browser caching. | POST by default, so no HTTP caching. Relies on the client's normalized cache or persisted queries. | REST for HTTP-level control. Both work for one SPA. |
| **Error handling** | HTTP status plus problem+json. Each request has one clear outcome. | Usually HTTP 200 with an `errors` array and possibly partial `data`. Needs custom codes in `extensions`. | REST |
| **Observability** | Per-route latency, status codes, and traces. Standard tooling. | One `/graphql` endpoint. Needs operation-name metrics, resolver tracing, and N+1 detection. | REST |
| **API evolution** | Additive changes. Use `/v2` only for breaking changes. Diff the OpenAPI document in CI. | Deprecate fields with `@deprecated`. Additive changes are easy. Breaking changes are per field. | Tie for one client |
| **Operational complexity** | Low. | Needs depth and complexity limits, persisted queries or an allow-list, disabled introspection in production, and DataLoader discipline. | REST |

---

## 4. Concrete workflows

### A. Low-stock list for a warehouse

**REST**

```http
GET /stock-levels?locationId=loc_wh1&belowReorderPoint=true&sort=product.name&limit=50
Accept: application/json
```

```json
{
  "data": [
    {
      "productId": "prd_102",
      "locationId": "loc_wh1",
      "quantityOnHand": 12,
      "reorderPoint": 30,
      "product": { "sku": "BOLT-M8-50", "name": "M8 bolt 50 mm" }
    }
  ],
  "nextCursor": "eyJuYW1lIjoiTTgifQ"
}
```

**GraphQL**

```graphql
query LowStock($loc: ID!, $after: String) {
  stockLevels(locationId: $loc, belowReorderPoint: true, first: 50, after: $after, orderBy: PRODUCT_NAME) {
    edges { node { quantityOnHand reorderPoint product { sku name } } }
    pageInfo { endCursor hasNextPage }
  }
}
```

**Read:** Both are short. GraphQL is slightly more precise about shape. REST is simpler to bound and cache.

### B. Product detail screen (product, stock at every location, last 10 adjustments)

**REST:** Three parallel calls, each cacheable on its own.

```http
GET /products/prd_102
GET /stock-levels?productId=prd_102
GET /stock-adjustments?productId=prd_102&limit=10&sort=-createdAt
```

**GraphQL:** One query.

```graphql
query ProductDetail($id: ID!) {
  product(id: $id) {
    sku name reorderPoint
    stockLevels { location { code } quantityOnHand }
    adjustments(first: 10) { edges { node { delta reason createdAt } } }
  }
}
```

**Read:** This is the case where GraphQL helps most. With one screen, three REST calls are acceptable. If this screen multiplies into many variants, the calculation changes.

### C. Receive 24 units (command)

**REST**

```http
POST /stock-adjustments
Content-Type: application/json
Idempotency-Key: 6f1c2a9e-3b7d-4e1a-9c55-0d2f8a7b1e44

{ "productId": "prd_102", "locationId": "loc_wh1", "delta": 24,
  "reason": "RECEIPT", "reference": "PO-1182" }
```

```http
HTTP/1.1 201 Created
Location: /stock-adjustments/adj_9981

{ "id": "adj_9981", "delta": 24, "quantityOnHand": 36, "createdAt": "2026-12-24T09:14:02Z" }
```

A retry with the same key returns the original result with `Idempotent-Replayed: true`. The same key with a different body returns 422.

**GraphQL**

```graphql
mutation Receive($input: AdjustStockInput!) {
  adjustStock(input: $input) {
    adjustment { id delta }
    stockLevel { quantityOnHand }
    userErrors { code message }
  }
}
# variables: { "input": { "idempotencyKey": "6f1c...", "productId": "prd_102",
#   "locationId": "loc_wh1", "delta": 24, "reason": "RECEIPT", "reference": "PO-1182" } }
```

**Read:** Equivalent. With GraphQL the key must be an input field or a header on a POST to a single endpoint. Business errors arrive as data, so every caller must check `userErrors`.

### D. Physical count (counted 40, system has 36)

**REST**

```http
POST /stock-adjustments
Idempotency-Key: 9a2e...

{ "productId": "prd_102", "locationId": "loc_wh1", "type": "COUNT", "countedQuantity": 40 }
```

The server locks the balance row, computes `delta = +4`, and records the adjustment. The client never computes the delta, so this cannot lose an update.

**GraphQL:** Same mutation shape, with `type: COUNT` and `countedQuantity`. The server logic is identical.

### E. Transfer 10 units from `loc_wh1` to `loc_shelfA` (atomic)

**REST**

```http
POST /stock-transfers
Idempotency-Key: 41bd...

{ "productId": "prd_102", "fromLocationId": "loc_wh1", "toLocationId": "loc_shelfA", "quantity": 10 }
```

```json
{ "id": "trf_330",
  "adjustments": [
    { "id": "adj_9982", "locationId": "loc_wh1",    "delta": -10 },
    { "id": "adj_9983", "locationId": "loc_shelfA", "delta": 10 }
  ] }
```

Both ledger rows and both balance updates commit in one transaction, or neither does.

**GraphQL:** A `transferStock` mutation calling the same service. Same guarantees.

### F. Edit a product name (lost-update risk)

**REST**

```http
GET /products/prd_102        -> 200, ETag: "7"
PATCH /products/prd_102
If-Match: "7"
{ "name": "M8 bolt, 50 mm, zinc" }
```

If someone else changed the product in the meantime, the server returns `412 Precondition Failed`.

**GraphQL:** Include a `version` field in the input and compare it in the resolver. This works, but it is an extra convention you must build and document.

---

## 5. Concurrency and correctness

These rules hold in either API style. The API style does not provide them.

1. **No client-computed absolute stock.** Changes are relative deltas (receipt, shipment) or counts computed under a lock on the server. The only lost-update risk is a client that reads a value, computes a new one, and writes it back.
2. **Every change is a ledger row plus a balance update in one transaction.** A scheduled query checks that `stock_levels.quantity_on_hand` equals the sum of `stock_adjustments.delta` for each product and location.
3. **Non-negative stock is enforced twice:** a conditional update and a `CHECK` constraint.
4. **Idempotency is claimed by a unique index in the same transaction** as the change, so there is no window in which the stock changes but the key is not recorded.
5. **Editable entities (product fields) use optimistic concurrency:** `ETag` and `If-Match` in REST, or a `version` field in GraphQL.

### Schema sketch

```sql
CREATE TABLE stock_levels (
  product_id        bigint  NOT NULL,
  location_id       bigint  NOT NULL,
  quantity_on_hand  integer NOT NULL CHECK (quantity_on_hand >= 0),
  PRIMARY KEY (product_id, location_id)
);

CREATE TABLE stock_adjustments (
  id               bigserial PRIMARY KEY,
  product_id       bigint  NOT NULL,
  location_id      bigint  NOT NULL,
  delta            integer NOT NULL CHECK (delta <> 0),
  reason           text    NOT NULL,
  reference        text,
  idempotency_key  text    NOT NULL UNIQUE,
  request_hash     text    NOT NULL,
  created_by       bigint  NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now()
);
```

### Adjustment transaction (pseudo-SQL)

```sql
BEGIN;  -- READ COMMITTED is sufficient; the conditional UPDATE re-checks under its row lock

INSERT INTO stock_levels (product_id, location_id, quantity_on_hand)
VALUES ($product, $location, 0)
ON CONFLICT DO NOTHING;

UPDATE stock_levels
   SET quantity_on_hand = quantity_on_hand + $delta
 WHERE product_id = $product AND location_id = $location
   AND quantity_on_hand + $delta >= 0
RETURNING quantity_on_hand;
-- 0 rows returned  -> ROLLBACK, respond 409 INSUFFICIENT_STOCK

INSERT INTO stock_adjustments (product_id, location_id, delta, reason, reference,
                               idempotency_key, request_hash, created_by)
VALUES (...);
-- unique violation on idempotency_key -> ROLLBACK, then replay (same hash) or 422 (different hash)

COMMIT;
```

**How concurrent requests behave:**

- **Two clerks take the last 5 units at once.** The first `UPDATE` takes the row lock. The second waits, then re-evaluates `quantity_on_hand + delta >= 0` against the committed value and returns 409. No overdraw.
- **A retry races the original request.** The second insert waits on the unique index until the first commits, then sees the conflict and replays the stored response. It is never applied twice.
- **A count races a receipt.** The count takes `SELECT ... FOR UPDATE`, so it sees the receipt or does not, and the recorded delta matches what was on hand.
- **Transfers lock two rows.** Always lock in a fixed order (for example, ascending `location_id`) to avoid deadlocks.

**GraphQL-specific risk:** Clients may batch several mutations into one POST, and many GraphQL clients retry failed POSTs automatically. Without idempotency keys, a network retry can apply a receipt twice. REST clients usually do not retry POST, but the same keys are still required.

---

## 6. Recommendation and what would change it

**Recommendation: REST.**

- One client with fixed screens does not need field-level selection.
- Inventory is a set of commands against a ledger. REST's resource-plus-command style matches this directly.
- Authorization, error handling, caching, and observability are simpler, and the team can carry them without a GraphQL platform.
- A small team pays the setup and maintenance cost of GraphQL without getting the benefits it is designed for.

**Reconsider GraphQL if any of these become true:**

- A second client (mobile scanner app, dashboard, partner portal) needs a materially different shape of the same data.
- Screens multiply into many nested combinations, such as product → locations → stock → adjustments → supplier → purchase order.
- The team already operates GraphQL, which removes most of the learning and platform cost.
- Live stock updates to screens are required (subscriptions).

**Stay with REST, even with these changes:**

- External partners consume the API. REST with OpenAPI is the more common expectation for third parties.
- You need HTTP-level caching or CDN delivery for reads.

**If the UI later needs more composite reads,** add a purpose-built endpoint, such as `GET /products/{id}/inventory-summary`, before considering a switch.

---

## 7. Endpoints and error codes

**Endpoints (initial):**

| Method and path | Purpose |
|---|---|
| `GET /products`, `POST /products` | List and create products |
| `GET /products/{id}`, `PATCH /products/{id}` | Read and update (`If-Match`) |
| `GET /locations`, `POST /locations` | List and create locations |
| `GET /stock-levels` | Filter by `productId`, `locationId`, `belowReorderPoint` |
| `GET /stock-adjustments` | Ledger history, filterable and paginated |
| `POST /stock-adjustments` | Receipt, shipment, damage, or count (`Idempotency-Key`) |
| `POST /stock-transfers` | Atomic move between two locations (`Idempotency-Key`) |

**Error codes (problem+json `code` field):**

| Status | Code | Meaning |
|---|---|---|
| 400 | `UNKNOWN_PARAMETER` | Filter or field not on the allow-list |
| 412 | `PRECONDITION_FAILED` | `If-Match` does not match the current ETag |
| 422 | `VALIDATION_ERROR` | Input fails the schema or a business rule |
| 422 | `IDEMPOTENCY_KEY_REUSED` | Same key, different body |
| 409 | `INSUFFICIENT_STOCK` | Change would drop a balance below zero |
| 409 | `IDEMPOTENCY_IN_PROGRESS` | Same key is still being processed |

```http
HTTP/1.1 409 Conflict
Content-Type: application/problem+json

{
  "type": "https://inventory.example/problems/insufficient-stock",
  "title": "Insufficient stock",
  "status": 409,
  "code": "INSUFFICIENT_STOCK",
  "detail": "Only 36 units on hand at loc_wh1; requested delta -40.",
  "available": 36
}
```

---

## 8. Action items

1. [ ] Write the OpenAPI document for the endpoints above, and generate client types for the SPA.
2. [ ] Create the schema and migrations in section 5, including the `CHECK` constraints and unique idempotency key.
3. [ ] Implement the adjustment transaction exactly as sketched, with one service function shared by the adjustment and transfer endpoints.
4. [ ] Add concurrency tests: two parallel requests for the last unit (exactly one succeeds), a retry racing its original (one applied), and a transfer under contention (no deadlock).
5. [ ] Add a nightly reconciliation query comparing balances with ledger sums.
6. [ ] Define the authorization matrix (viewer, clerk, manager) per endpoint.
7. [ ] Revisit this decision if any trigger in section 6 occurs.

---

*Design-level only. The examples are illustrative and have not been run against a server or database.*
