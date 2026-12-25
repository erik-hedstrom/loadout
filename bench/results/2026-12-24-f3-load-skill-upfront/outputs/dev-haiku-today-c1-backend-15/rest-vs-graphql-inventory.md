# REST vs GraphQL for a Small Inventory Application

**Status:** Proposed
**Date:** 2026-12-24
**Deciders:** Application owner and small dev team

## 1. Assumptions

Scope and context used for this recommendation. If any of these are wrong, see section 6.

| Area | Assumption |
|---|---|
| Entities | Products (SKU, name, attributes), Locations (warehouse, shelf, or bin), StockLevels (on-hand quantity per product per location), InventoryAdjustments (receive, ship, damage, count correction, transfer) |
| Clients | One primary client (a web app, with possibly a later mobile view), built by the same small team |
| Team | 2 to 4 developers, comfortable with HTTP and SQL, little or no GraphQL production experience |
| Load | Hundreds of users at most; well under 100 writes/second in aggregate; per-SKU contention is low to moderate |
| Data store | A relational database (PostgreSQL or similar) with transactions |
| Auth | Internal users with roles (viewer, operator, manager) |
| Deployment | One service, one database, no multi-tenancy |
| Horizon | Maintained by the small team for 2+ years |

## 2. Decision

**Use REST (JSON over HTTP, described with OpenAPI).** Keep the write path as explicit, idempotent action endpoints that create ledger entries inside a database transaction. Use GraphQL only if the requirements in section 6 materialize.

Why, in one paragraph: with one client, a small team, and a domain where most writes are business actions (adjust, transfer, count) rather than arbitrary graph edits, REST gives the same correctness guarantees with less machinery. Its per-route authorization, HTTP caching, status-code errors, and per-endpoint metrics are all straightforward to build and operate. GraphQL's main payoff (client-chosen response shapes across many consumers) doesn't apply to a single client, and its costs (resolver-level authorization, N+1 control, query-cost limits, a schema to govern, no free HTTP caching) are paid by the team every day.

## 3. Comparison

| Dimension | REST | GraphQL | Edge for this scope |
|---|---|---|---|
| **Implementation effort** | Low. One route per use case, handlers map straight to service calls. Estimated 1x baseline. | Moderate. Schema, resolvers, DataLoader for batching, codegen for the client, and error-union design. Estimated 1.5 to 2x for the same scope. (Judgment-based estimate, not measured.) | REST |
| **Client data access** | Fixed response shapes per endpoint. Client composes with a few calls, or a dedicated `GET /v1/products/{id}?include=stockLevels` for the common view. | Client asks for exactly the fields and nesting it needs in one request. | GraphQL, but only matters with several clients or deep nested screens |
| **Filtering and pagination** | Query params (`?locationId=&belowReorderPoint=true&sort=-updatedAt`) and cursor pagination. Simple to document and test. | Typed `filter` input and Relay-style connections. More expressive, more code to validate and index. | REST for this scope |
| **Validation** | JSON Schema or OpenAPI on request bodies, validated once at the boundary. Business rules (no negative stock, valid transfer) in the service layer. | Input types validate shape. Business rules still in the service layer, but failures need to be returned as typed `userErrors` rather than generic errors. | Tie. Same rules, different plumbing |
| **Authorization** | Per-route middleware (`requireRole('operator')` on adjustment POSTs). Easy to audit: one line per route. | Per-field or per-resolver checks. Easy to leak data through a nested field nobody checked. Needs a shared policy layer to be safe. | REST |
| **Caching** | HTTP-native: `ETag` and `If-Match` for optimistic concurrency, `Cache-Control` per route, CDN-friendly. Stock levels should be `Cache-Control: no-store` or very short max-age. | `POST` to one endpoint defeats HTTP caching. Needs persisted queries, or client-side normalized cache (e.g., Apollo). | REST |
| **Error handling** | HTTP status codes plus one error envelope (`code`, `message`, `details`). Standard tooling understands them. | Usually HTTP 200 with an `errors` array. Business errors belong in typed result unions (`AdjustStockResult = Success \| InsufficientStock \| ...`), which the team must design and enforce. | REST, simpler |
| **Observability** | Access logs and metrics per route (latency, status, count) come for free from standard middleware. | Metrics per operation name; needs persisted-operation IDs or query parsing to be useful. Resolver-level tracing needed to find N+1 and slow fields. | REST |
| **API evolution** | `/v1` path, additive changes, deprecation headers (`Sunset`, `Deprecation`). Versioning is explicit. | Additive schema changes plus `@deprecated`. No version number, so discipline is required. Hyrum's Law applies: every observable field becomes a contract. | Tie for one client; REST is easier to reason about for external consumers |
| **Operational complexity** | Low. Standard load balancers, WAF rules, and gateways work without configuration. | Moderate. Query depth and cost limits, introspection policy, persisted queries, DataLoader scope per request, schema registry if the team grows. | REST |

## 4. Concurrency and Inventory Correctness

This section matters more than the REST/GraphQL choice. Both approaches need the same database design; the transport only changes how the idempotency key arrives.

### 4.1 Core rules

1. **Record movements, derive balances.** `inventory_adjustments` is an append-only ledger (one row per movement, with signed `delta`). `stock_levels.on_hand` is a balance maintained in the same transaction as the ledger insert. The ledger is the audit trail; the balance is the fast read.
2. **Send deltas, never absolute quantities, for normal operations.** "Set on-hand to 10" loses concurrent updates. "Ship 2" composes correctly. Physical counts are the exception: they are a request to reconcile, and the server computes the delta under a lock (section 4.3).
3. **Enforce non-negative stock in the database**, not only in code: `CHECK (on_hand >= 0)` on `stock_levels`, plus the conditional update below. Code checks alone fail under concurrency.
4. **Idempotency keys are claimed atomically.** A unique constraint on `(idempotency_key)` picks the winner. Never a select-then-insert.
5. **Every adjustment is one transaction**: insert ledger row, update balance, commit. A crash leaves either both or neither.

### 4.2 Adjustment algorithm (both transports)

```sql
BEGIN;
-- 1. Claim the idempotency key (unique constraint picks the winner)
INSERT INTO idempotency_keys (key, request_hash, state)
VALUES (:key, :hash, 'in_progress');          -- unique violation -> replay or 409/422

-- 2. Apply the balance change atomically; the WHERE clause is the guard
UPDATE stock_levels
   SET on_hand = on_hand + :delta,
       version = version + 1,
       updated_at = now()
 WHERE product_id = :product AND location_id = :location
   AND on_hand + :delta >= 0                  -- rejects oversell atomically
RETURNING on_hand;
-- 0 rows updated -> ROLLBACK; return INSUFFICIENT_STOCK (or create the row first, see 4.4)

-- 3. Append the ledger row
INSERT INTO inventory_adjustments (id, product_id, location_id, delta, reason, created_by, created_at)
VALUES (:id, :product, :location, :delta, :reason, :user, now());

-- 4. Store the response against the key, then commit
UPDATE idempotency_keys SET state = 'succeeded', response = :body WHERE key = :key;
COMMIT;
```

Notes:
- The single conditional `UPDATE` is what prevents overselling. Two concurrent shipments of 3 when 4 are on hand: one succeeds (balance 1), the other updates zero rows and gets `INSUFFICIENT_STOCK`. No application-level read-then-write is involved.
- Under `READ COMMITTED` this single statement is safe because the row lock taken by the `UPDATE` serializes concurrent writers on the same row. No `SERIALIZABLE` isolation needed.
- The idempotency row and the balance change commit together, so a retry after a crash either replays the stored response or re-runs a transaction that never committed.

### 4.3 Physical counts (absolute set, reconciled)

A cycle count says "we counted 17." Do not write `on_hand = 17`. Instead:

```sql
BEGIN;
SELECT on_hand FROM stock_levels WHERE product_id=:p AND location_id=:l FOR UPDATE;
-- delta = counted - on_hand (computed under the lock)
-- then the same UPDATE + INSERT as 4.2, with reason = 'COUNT_CORRECTION'
COMMIT;
```

The `FOR UPDATE` lock makes the delta computation consistent with the write. Alternatively, `If-Match` on the stock level (section 5) detects that the count was based on a stale balance and returns `412`.

### 4.4 Creating stock-level rows

An adjustment against a `(product, location)` pair with no row yet should insert the row with `ON CONFLICT DO NOTHING` before the conditional update. Otherwise two concurrent first-receipts can both see "no row" and one fails spuriously.

### 4.5 Retries and the three outcomes

Every adjustment call has three outcomes: success, failure, and *unknown* (timeout). Clients must send an `Idempotency-Key` generated once per intended adjustment (for example, a UUID stored with the pending scan) and reuse it on retry. Retention for keys should exceed the longest retry path, including any offline queue. Same key with a different body returns `422`; same key while the first is still `in_progress` returns `409`.

### 4.6 Same logic, different transport

| Concern | REST | GraphQL |
|---|---|---|
| Idempotency key location | `Idempotency-Key` header, a standard convention | Required `idempotencyKey` field in the mutation input |
| Retry safety by HTTP method | `POST` is not retried automatically; the client controls it via the key | Mutations are `POST` to one endpoint; generic retry middleware can't tell reads from writes, so it must not retry mutations without the key |
| Business errors | Status `409` / `422` plus `code` | Typed result union, e.g., `InsufficientStock { available }` |
| Concurrency token | `ETag` / `If-Match` | Pass `expectedVersion` in the input |

## 5. Representative API Examples

### 5.1 REST

**Record a shipment (idempotent, guarded):**

```http
POST /v1/locations/loc_wh1/stock-adjustments HTTP/1.1
Authorization: Bearer <token>
Idempotency-Key: 6f1d2c8e-4b7a-4e2f-9a31-0c5d8e7b2a10
Content-Type: application/json

{
  "productId": "prd_1042",
  "delta": -3,
  "reason": "SHIPMENT",
  "reference": "SO-88121"
}
```

```http
HTTP/1.1 201 Created
Location: /v1/stock-adjustments/adj_7781
Content-Type: application/json

{
  "id": "adj_7781",
  "productId": "prd_1042",
  "locationId": "loc_wh1",
  "delta": -3,
  "reason": "SHIPMENT",
  "reference": "SO-88121",
  "quantityOnHand": 9,
  "createdAt": "2026-12-24T14:02:11Z",
  "createdBy": "usr_204"
}
```

Replay of the same key and body returns `200` with the identical body and `Idempotent-Replayed: true`. Same key, different body returns `422 IDEMPOTENCY_KEY_REUSED`. Same key while in progress returns `409 IDEMPOTENCY_IN_PROGRESS`.

**Insufficient stock:**

```http
HTTP/1.1 409 Conflict
Content-Type: application/json

{
  "error": {
    "code": "INSUFFICIENT_STOCK",
    "message": "Cannot ship 3 units of prd_1042 from loc_wh1",
    "details": { "requested": 3, "available": 1 }
  }
}
```

**Read stock with filters and cursor pagination:**

```http
GET /v1/stock-levels?locationId=loc_wh1&belowReorderPoint=true&sort=-updatedAt&limit=50 HTTP/1.1
```

```json
{
  "data": [
    { "productId": "prd_1042", "locationId": "loc_wh1", "quantityOnHand": 1,
      "reorderPoint": 5, "updatedAt": "2026-12-24T14:02:11Z" }
  ],
  "page": { "limit": 50, "nextCursor": null }
}
```

**Product with optimistic concurrency on edits:**

```http
GET /v1/products/prd_1042  ->  ETag: "p-17"

PATCH /v1/products/prd_1042
If-Match: "p-17"
Content-Type: application/json

{ "reorderPoint": 8 }
```

A stale `If-Match` returns `412 Precondition Failed`.

### 5.2 GraphQL (same behavior)

```graphql
mutation RecordShipment($input: AdjustStockInput!) {
  adjustStock(input: $input) {
    __typename
    ... on AdjustStockSuccess {
      adjustment { id delta reason }
      stockLevel { quantityOnHand }
    }
    ... on InsufficientStock {
      requested
      available
    }
    ... on IdempotencyKeyReused { message }
  }
}
```

```json
{
  "input": {
    "idempotencyKey": "6f1d2c8e-4b7a-4e2f-9a31-0c5d8e7b2a10",
    "productId": "prd_1042",
    "locationId": "loc_wh1",
    "delta": -3,
    "reason": "SHIPMENT",
    "reference": "SO-88121"
  }
}
```

```graphql
query StockForLocation($locationId: ID!, $after: String) {
  stockLevels(
    filter: { locationId: $locationId, belowReorderPoint: true }
    sort: UPDATED_AT_DESC
    first: 50
    after: $after
  ) {
    edges { node { quantityOnHand reorderPoint product { id name sku } } }
    pageInfo { hasNextPage endCursor }
  }
}
```

Both examples are reasonable. The GraphQL version reads more naturally when a screen needs product, stock, and location together, but the REST version gets the same answer with one endpoint per concern and standard HTTP tooling.

## 6. Requirements That Would Change the Recommendation

| Requirement | Effect |
|---|---|
| **Three or more clients** with different data needs (web, mobile, partner portal, internal reports) | Favors GraphQL. Shape flexibility now pays for itself, and you avoid a sprawl of bespoke REST endpoints or a BFF per client. |
| **Deep nested reads dominate** (e.g., product → locations → lots → movements → supplier in one screen) | Favors GraphQL, or REST with `include` expansion if the set of shapes is small and known. |
| **Mobile clients on constrained networks** that need trimmed payloads | Favors GraphQL, or REST with sparse fieldsets (`fields=`). |
| **Real-time stock dashboards or scanner feedback** | Either works, but a subscription model (GraphQL subscriptions, or SSE/WebSocket on REST) becomes a requirement and should be scoped up front. |
| **Public or partner API** with unknown query patterns | Usually favors REST for partners (predictable caching, rate limits, docs), unless partners are sophisticated and you can run query-cost controls. |
| **Multiple warehouses with reservations, allocations, or backorders** | Doesn't change transport, but adds an `allocations` ledger and more complex invariants. Get the ledger design right before choosing transport. |
| **Multi-tenant SaaS** | Doesn't change transport. Adds tenant scoping to every query and authorization check, which is easier to enforce uniformly in REST middleware. |
| **Very high write rate** (thousands/second on the same SKU) | Doesn't change transport. Requires sharded or batched balance updates, or a per-SKU queue. |
| **Existing GraphQL expertise** and tooling on the team | Shifts the effort estimate meaningfully toward GraphQL. |
| **Heavy ERP/EDI integration** with batch file exchange | Neither transport is the bottleneck; plan for async jobs and idempotent batch imports. |

**Circumstances that favor REST even more:** a single client, a team without GraphQL experience, a need for HTTP caching or CDN delivery, and an external audience that will call the API directly.

## 7. Consequences

- **Easier:** Authorization audit, error handling, observability, caching, onboarding, and operating the service.
- **Harder:** Adding a new screen that needs a new combination of data may require a new endpoint or an `include` parameter. Mitigate with a small number of documented expansions rather than a generic query language.
- **Revisit when:** A second client appears with clearly different shape needs, or any requirement in section 6 becomes firm.

## 8. Action Items

1. [ ] Write the OpenAPI spec for the resources in section 5 and generate the client types.
2. [ ] Create the schema: `stock_levels` with `CHECK (on_hand >= 0)`, append-only `inventory_adjustments`, and `idempotency_keys` with a unique key.
3. [ ] Implement the adjustment transaction exactly as section 4.2; write concurrency tests (two parallel shipments that together exceed stock; same key sent twice in parallel).
4. [ ] Decide key retention (at least the longest offline-queue window) and the expiry job.
5. [ ] Define the error codes table (`INSUFFICIENT_STOCK`, `IDEMPOTENCY_KEY_REUSED`, `IDEMPOTENCY_IN_PROGRESS`, `PRECONDITION_FAILED`, `VALIDATION_ERROR`).
6. [ ] Set role checks per route and add per-route metrics.
7. [ ] Revisit this ADR if any requirement in section 6 is confirmed.
