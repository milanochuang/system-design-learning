# Week 3: Caching

## Outline

1. Why: Latency, load, and trade-offs
2. What: Cacheable data
3. Where: Client, CDN, and Redis
4. How: Reads and writes, TTL, and LRU
5. Risks: Consistency, hot keys, and failures
6. Evaluation: Metrics and case studies

## 1. Why cache: latency, load, and trade-offs

A cache keeps a reusable copy of data or a computed result in a faster or closer layer. On a cache hit, the request can avoid repeating the original database query, remote call, or computation. This can reduce response latency and the load on the source. On a miss, the system still has to fetch or compute the result, so the benefit depends on reuse, not just on adding a cache.

### Cache hit and miss

```mermaid
flowchart TD
R[Request] --> C{Cache lookup}
C -- Hit --> H[Return result]
C -- Miss --> S[Fetch or compute from source]
S --> F[Store result in cache]
F --> H
```

### When does caching help?

Start with a bottleneck: is a read path slow, is request volume high, or is the database under pressure? Caching is a good candidate when the same results are requested repeatedly, are expensive to obtain, and can be reused for long enough to justify storing them.

- **Repeated reads:** Many users request the same product details or other relatively stable data. Serving hits from a cache avoids repeated work at the database.
- **Hot items and traffic bursts:** A popular key receives many requests in a short time. Hits absorb some of that traffic, although misses or expiry can still send a burst to the source.
- **Expensive computations:** A frequently requested aggregate or report can be reused instead of recalculated on every request, if its freshness requirements allow it.
- **Distance from users:** Static assets or other reusable content can be served from a nearby edge cache, reducing network round trips to the origin.

### Example: QR-code redirect

In the existing QR Code Generator case study, a token lookup checks Redis and falls back to the database before redirecting. If the same code is scanned often, cache hits avoid repeated database lookups. When the destination changes, the cache must be updated or invalidated; otherwise users may see an old destination. The acceptable staleness determines whether this is a good trade-off.

### Trade-offs and limits

- **Freshness:** A cached copy can lag behind the source. Expiry and invalidation limit staleness but add design work. For decisions requiring current inventory or payment state, validate against the authoritative system rather than relying on a potentially stale copy.
- **Cost and complexity:** Cache capacity, infrastructure, monitoring, and keeping copies aligned all cost resources. The savings must outweigh these costs.
- **Misses and failures:** A cold, expired, or unavailable cache can shift traffic back to the source. Plan for fallback and bursts rather than assuming the cache is always warm.
- **Poor fit:** Data that changes rapidly, is rarely reused, or cannot tolerate staleness may gain little from caching and can be harder to keep correct.

Before deciding, compare the expected latency and source-load reduction with the freshness requirement, hit rate, and operating cost. Measure these in the actual workload; caching is not automatically an improvement.

### Metrics for caching

#### General metrics

Choose targets for the workload before rollout. Compare with and without caching under the same traffic, including cold-cache and failure conditions.

| Metric | What to measure |
| --- | --- |
| Latency | End-to-end p50, p95 and p99 response times. |
| Hit rate | The fraction of eligible requests served from the cache. |
| Origin load | Requests to the source, such as QPS, and resource use such as CPU. |
| Freshness | Stale-response rate or age, and invalidation delay or failures. |
| Reliability | Errors, timeouts and fallback behavior when the cache misses or fails. |
| Cost | Cache capacity, infrastructure and operating cost against the source-load savings. |

#### Metrics for different cases

Prioritize metrics and targets according to the workload and its tolerance for stale data. The QR-code redirect case maps a scanned code to a destination URL, as described above. The remaining cases are illustrative examples.

| Case | Priorities |
| --- | --- |
| QR-code redirects | Track p95 latency, hit rate, origin reads and freshness when destinations change. |
| Product catalog | Track stale responses, latency and origin load; set an acceptable staleness window. |
| Inventory or payment | Put correctness and freshness first. Validate critical state against the authoritative source and monitor stale or failed updates. |
| Static assets (CDN) | For images and scripts, track edge hit rate, p95 latency and origin bandwidth; check freshness on releases. |
| Analytics dashboards | For cached aggregates, track data age, p95 latency and source query load; set an acceptable refresh interval. |


_Based on the existing Caching Interview Guide (steps 1-2) and QR Code Generator case study._
