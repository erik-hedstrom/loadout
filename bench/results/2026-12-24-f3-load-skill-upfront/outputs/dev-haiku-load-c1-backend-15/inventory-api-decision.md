# ADR-001: REST vs GraphQL for the Inventory Application API

**Status:** Proposed
**Date:** 2026-12-24
**Deciders:** Application owner and the small dev team

---

## 1. Assumptions

No existing code, schema, or data was attached, so these are the working assumptions. Section 7 lists what would change the answer.

| Area | Assumption |
|---|---|
| Scope | Products (SKU, name, category, reorder point), locations (warehouses, bins, stores), stock levels (on-hand per product per location), inventory adjustments (receive, issue, damage, count, transfer). |
| Clients | One primary client: an internal web SPA (React). No mobile app, no partner or third-party consumers, no public API. |
| Team | 2 to 3 full-stack developers. No dedicated API or platform team. |
| Volume | About 10k to 50k SKUs, about 20 to 100 locations, a few thousand adjustments per day at peak. |
| Tenancy | Single tenant. |
| Auth | Users authenticate through an existing OIDC provider. Roles are coarse (viewer, operator, manager). |
| Store | PostgreSQL. |
| Real-time | Not required. Staff refresh or poll. |
| Offline | Not required. |

---

## 2. Comparison

Effort figures are relative estimates for this scope, not measurements.

| Dimension | REST (JSON, OpenAPI) | GraphQL (schema, resolvers) |
|---|---|---|
| **Implementation effort** | **Lower.** Route handlers call a service layer. Typed client generated from OpenAPI. Roughly 1x baseline. | **Higher.** Schema, resolvers, DataLoader for batching, codegen for the client, and tuning. Roughly 1.5x baseline for the same scope. Pays off mainly with many read shapes. |
| **Client data access** | Fixed endpoints. Known shapes. The SPA may need 2 to 3 requests for a product page (`/products/:id`, `/products/:id/stock-levels`, `/products/:id/adjustments`). Use `?include=` for common combinations. | Client asks for exactly the fields it needs in one round trip. Good for screens that combine product, stock by location, and recent adjustments. The benefit is smaller with one client that the team controls. |
| **Filtering and pagination** | Query params with an explicit allowlist (`category`, `belowReorderPoint`, `locationId`, `sort`). Cursor pagination (`limit`, `cursor`). Simple and cacheable. | Typed `filter` input and Relay-style connections (`first`, `after`, `pageInfo`). Equally capable, but more to implement and test. Arbitrary client filters need guardrails. |
| **Validation** | Schema validation at the edge (OpenAPI/JSON Schema or Zod). Business rules (no negative stock, valid location) in the service layer. | The type system validates shape. Business rules are the same and still live in the service layer. Errors are less uniform unless you add a `userErrors` pattern. |
| **Authorization** | Route middleware checks role per endpoint. Object checks (location access) in the service layer. Easy to audit. | Authorization must run in resolvers, including nested fields. Forgetting a check on a nested field is the typical GraphQL leak. Mitigate by putting checks in the service layer, not resolvers. |
| **Caching** | `GET` is cacheable by URL. ETag and `If-Match` give optimistic concurrency on product edits. Client cache via TanStack Query. | Everything is `POST` by default, so no HTTP caching. Needs persisted queries or GET for CDN caching. A normalized client cache (Apollo, urql) works well for an SPA. |
| **Error handling** | RFC 9457 problem details (`application/problem+json`). Real HTTP status codes (409, 412, 422). One shape everywhere. | HTTP 200 with an `errors` array for resolver failures, and partial data is possible. Business errors need typed union payloads (`... on InsufficientStockError`), which the team must maintain by convention. |
| **Observability** | Per-route latency, status code, and access logs out of the box. Simple dashboards. | Operation-level metrics need the operation name. Per-resolver tracing needs setup. Latency blame is harder. Query cost and depth need monitoring. |
| **API evolution** | `/v1` prefix. Additive changes are safe. Breaking changes need a new version or a deprecation header (`Deprecation`, `Sunset`). Diff OpenAPI in CI. | Add fields freely. Deprecate fields with `@deprecated`. Removing fields is safe only if you can see the usage, which needs client-side metrics. With one client you control both ends, so this is fine either way. |
| **Operational complexity** | Low. Standard HTTP stack and tooling. | Moderate. Needs depth and complexity limits, persisted queries (recommended), and N+1 guards. Schema and client codegen in the build. |

---

## 3. Shared Correctness Design

Both options share the same stock model. The API style does not change correctness. The database does.

### 3.1 Data model

```sql
products(id pk, sku unique, name, category, reorder_point int)
locations(id pk, code unique, name)
stock_levels(
  product_id fk, location_id fk,
  on_hand int not null check (on_hand >= 0),   -- DB rejects negative stock
  version int not null default 0,              -- for absolute counts
  primary key (product_id, location_id)
)
inventory_adjustments(             -- append-only ledger
  id pk, product_id, location_id,
  quantity_delta int not null,                 -- signed change
  reason_code text not null,
  on_hand_after int not null,
  actor_id text not null,
  idempotency_key text not null,
  request_hash text not null,
  created_at timestamptz not null default now(),
  unique (actor_id, idempotency_key)
)
```

### 3.2 Applying an adjustment (one transaction)

1. Insert the ledger row, or claim the idempotency key with its unique constraint. On a unique violation, replay the stored result if the request hash matches, otherwise reject with 422.
2. Apply the change with a single conditional statement, not read-then-write in application code:

   ```sql
   UPDATE stock_levels
      SET on_hand = on_hand + $delta, version = version + 1
    WHERE product_id = $1 AND location_id = $2
   RETURNING on_hand;
   ```

   The `CHECK (on_hand >= 0)` constraint rejects an update that would go negative. Map that error to `422 INSUFFICIENT_STOCK`. Create the `stock_levels` row first with an upsert if it does not exist.
3. Write `on_hand_after` into the ledger row. Commit.

### 3.3 Concurrency rules

- **Deltas commute.** Two concurrent "receive 5" and "issue 3" operations both apply correctly in any order. Prefer deltas for receipts, issues, and damage.
- **Absolute sets need a guard.** A physical count ("the shelf has 12") can lose updates if two people count at once. Require `expectedOnHand` (or `version`) and return `409 STOCK_CHANGED` on mismatch. The count is then rejected rather than silently overwriting a newer value.
- **Transfers are two adjustments in one transaction.** Lock or update the two `stock_levels` rows in a fixed order (sorted by `product_id, location_id`) to avoid deadlocks.
- **Retries are safe.** The client generates an `Idempotency-Key` once per user intent and reuses it on retry. A timeout is "unknown", so the client retries with the same key.
- **Duplicate in flight:** return `409` and let the client retry. Do not let a second request through.
- **Retention:** keep idempotency records for at least 7 days, longer than any retry path.

Both API styles call the same service functions, so this logic is written once.

---

## 4. Workflows and Representative API Examples

### 4.1 REST

**A. Receive stock (delta, idempotent)**

```http
POST /v1/inventory-adjustments
Idempotency-Key: 3f9c2a8e-7b1d-4c55-9e0a-2d6f1b7a4c10
Content-Type: application/json

{
  "productId": "prd_1042",
  "locationId": "loc_WH1",
  "quantityDelta": 24,
  "reasonCode": "RECEIPT",
  "note": "PO-5531, carton 2 of 3"
}
```

```http
201 Created
Location: /v1/inventory-adjustments/adj_88231

{
  "id": "adj_88231",
  "productId": "prd_1042",
  "locationId": "loc_WH1",
  "quantityDelta": 24,
  "reasonCode": "RECEIPT",
  "onHandAfter": 41,
  "createdBy": "usr_12",
  "createdAt": "2026-12-24T10:15:02Z"
}
```

Replaying the same key and body returns `200` with the original response and `Idempotent-Replayed: true`. Reusing the key with a different body returns `422`.

**B. Issue more than is on hand**

```http
POST /v1/inventory-adjustments
Idempotency-Key: 81d0e4f2-...

{ "productId": "prd_1042", "locationId": "loc_WH1", "quantityDelta": -50, "reasonCode": "ISSUE" }
```

```http
422 Unprocessable Content
Content-Type: application/problem+json

{
  "type": "https://api.example.internal/problems/insufficient-stock",
  "title": "Insufficient stock",
  "status": 422,
  "code": "INSUFFICIENT_STOCK",
  "detail": "Adjustment would make on-hand negative.",
  "onHand": 41,
  "requestedDelta": -50
}
```

**C. Physical count with a concurrency guard**

```http
POST /v1/stock-counts
Idempotency-Key: 0b7e...

{ "productId": "prd_1042", "locationId": "loc_WH1", "countedQuantity": 38, "expectedOnHand": 41 }
```

If someone changed the stock after the count sheet was printed:

```http
409 Conflict

{ "code": "STOCK_CHANGED", "detail": "On-hand changed since the count was taken.", "onHand": 33 }
```

**D. Transfer (two ledger rows, one transaction)**

```http
POST /v1/transfers
Idempotency-Key: 5a2c...

{ "productId": "prd_1042", "fromLocationId": "loc_WH1", "toLocationId": "loc_STORE4", "quantity": 6 }
```

```http
201 Created

{
  "id": "trf_3102",
  "adjustments": ["adj_88240", "adj_88241"],
  "createdAt": "2026-12-24T10:20:44Z"
}
```

**E. Low-stock product list (filter, sort, cursor)**

```http
GET /v1/products?category=fasteners&belowReorderPoint=true&locationId=loc_WH1&sort=name&limit=25&include=stock
```

```json
{
  "data": [
    {
      "id": "prd_1042",
      "sku": "FST-M8-30",
      "name": "M8 bolt 30 mm",
      "reorderPoint": 50,
      "stock": [{ "locationId": "loc_WH1", "onHand": 41 }]
    }
  ],
  "nextCursor": "eyJuYW1lIjoiTTggYm9sdCAzMCBtbSIsImlkIjoicHJkXzEwNDIifQ",
  "hasMore": true
}
```

**F. Product edit with optimistic concurrency**

```http
PATCH /v1/products/prd_1042
If-Match: "prd_1042-v7"

{ "reorderPoint": 60 }
```

If the `ETag` is stale, the response is `412 Precondition Failed`.

### 4.2 GraphQL (for comparison)

**A. Low-stock list with the fields the screen needs**

```graphql
query LowStock($loc: ID!, $after: String) {
  products(
    filter: { category: "fasteners", belowReorderPoint: true, locationId: $loc }
    first: 25
    after: $after
  ) {
    pageInfo { hasNextPage endCursor }
    edges {
      node {
        id sku name reorderPoint
        stockAt(locationId: $loc) { onHand }
      }
    }
  }
}
```

**B. Receive stock**

```graphql
mutation Receive($input: AdjustInventoryInput!) {
  adjustInventory(input: $input) {
    ... on AdjustInventorySuccess { adjustment { id onHandAfter } }
    ... on InsufficientStockError { onHand requestedDelta }
    ... on ValidationError { field message }
  }
}
# variables
{ "input": {
    "idempotencyKey": "3f9c2a8e-7b1d-4c55-9e0a-2d6f1b7a4c10",
    "productId": "prd_1042", "locationId": "loc_WH1",
    "quantityDelta": 24, "reasonCode": "RECEIPT" } }
```

Business failures return as typed payload members, so the client gets them in the `data` path. Transport and unexpected failures come back in `errors` with HTTP 200.

---

## 5. Recommendation

**Use REST with JSON over HTTP, described by an OpenAPI document, backed by a shared service layer and PostgreSQL.**

Reasons, tied to the scope above:

1. **One client, small team.** GraphQL's main benefit is letting many clients shape their own reads. Here the team controls the only client, so the flexibility has little value. The cost (schema, resolvers, DataLoader, codegen, query limits) falls on the smallest team.
2. **The write path is command-shaped.** Most of the important operations are actions: adjust, count, transfer. REST expresses these directly as `POST` to a resource, with idempotency keys and clear status codes. GraphQL mutations can do this too, but gain nothing here.
3. **Correctness is in the database, not the API.** Section 3 holds for either style. REST does not weaken it.
4. **Operational simplicity.** HTTP caching, standard status codes, and per-route metrics come for free. No query-cost management is needed.
5. **Authorization is easier to audit** when each route has one role check and nested data is not reachable through unguarded fields.

Practical notes:

- Write the OpenAPI spec first and generate the typed client from it.
- Use RFC 9457 problem responses from day one.
- Use `?include=` for the few composite reads the SPA needs. Add a dedicated endpoint for any screen that needs more than three.
- Put `/v1` in the path. Make changes additive and check the OpenAPI diff in CI.

### When GraphQL would be the better choice

Switch to GraphQL (or at least reconsider) if any of these become true:

- **Several clients with different shapes**, such as a mobile app that needs slim product payloads and a BI tool that needs deep joins.
- **Partner or third-party consumers** who need to query without waiting for backend changes.
- **Deep, varied read graphs** where the SPA needs many nested combinations (product to locations to adjustments to users) and `?include=` sprawls.
- **Frontend team larger than the backend team**, so the frontend needs to change its data needs without backend work.
- **Real-time subscriptions** to stock changes across many screens (GraphQL subscriptions fit well here, though a separate event channel also works).

---

## 6. Consequences

**Easier with REST:**
- Smaller surface to build, test, and document.
- Standard tooling for caching, logging, rate limits, and gateways.
- Clear per-route authorization.

**Harder with REST:**
- Composite screens may need several requests or a dedicated endpoint.
- Over-fetching or under-fetching is possible, and more endpoints accumulate over time.

**To revisit:**
- If the number of composite endpoints passes about ten, or a second client appears, reassess (see section 5).
- Whether the ledger needs an event stream once other systems consume stock changes.

---

## 7. Requirements That Would Change the Recommendation

| If this becomes true | Effect |
|---|---|
| Multiple clients with divergent read shapes | Favors GraphQL |
| Public or partner API consumers | Favors REST with strict versioning and a gateway, or GraphQL with strict limits |
| Multi-tenant with per-tenant rules | Neutral. Adds tenant scoping to the service layer for both |
| Offline mobile sync | Favors a sync-oriented design (commands queued on device), not either style as is |
| Heavy write load across many sites (thousands per second) | Neutral for the API style. Favors an event log and async projections |
| Strict audit requirements | Neutral. Ledger design in section 3 already supports it |
| Team of 6+ with a dedicated platform team | Makes GraphQL's setup cost easier to absorb |

---

## 8. Action Items

1. [ ] Write `openapi.yaml` for products, locations, stock levels, adjustments, counts, and transfers.
2. [ ] Create the schema in section 3.1 with the `CHECK` constraint and the unique idempotency constraint.
3. [ ] Implement the adjustment transaction in section 3.2 and test concurrent adjustments against a real Postgres.
4. [ ] Add concurrency tests: parallel issues that would overdraw stock, parallel counts, and retries with the same key.
5. [ ] Adopt RFC 9457 problem responses and one error code list.
6. [ ] Add a CI check for OpenAPI breaking changes.
7. [ ] Set idempotency record retention to at least 7 days.
