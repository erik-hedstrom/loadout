# Sweep stability

Latency in ms (nearest-rank percentiles); mean cost per decision in USD. Keyword fallbacks match the stored "used keyword ranking" warning. Empty sets have Jaccard 1 with each other.

| Run | Split | Rows | Keyword fallbacks | Latency p50 | Latency p95 | Mean cost |
|---|---|---:|---:|---:|---:|---:|
| bench/results/2026-12-24T11-57-32-sweep | dev | 99 | 0 | 628.00 | 1028.00 | $0.001180 |
| bench/results/2026-12-24T11-57-32-sweep | test | 201 | 0 | 625.00 | 1158.00 | $0.001185 |
| bench/results/2026-12-24T11-57-32-sweep | all | 300 | 0 | 625.00 | 1152.00 | $0.001183 |
| bench/results/2026-12-24T11-54-52-sweep | dev | 99 | 0 | 676.00 | 1823.00 | $0.001182 |
| bench/results/2026-12-24T11-54-52-sweep | test | 201 | 0 | 717.00 | 1763.00 | $0.001185 |
| bench/results/2026-12-24T11-54-52-sweep | all | 300 | 0 | 699.00 | 1763.00 | $0.001184 |

| Split | Requests | Loaded identical in all runs | Loaded mean pairwise Jaccard | Loaded or offered identical in all runs | Loaded or offered mean pairwise Jaccard |
|---|---:|---:|---:|---:|---:|
| dev | 99 | 66.67% (66/99) | 0.725589 | 45.45% (45/99) | 0.598449 |
| test | 201 | 75.12% (151/201) | 0.768657 | 47.76% (96/201) | 0.628773 |
| all | 300 | 72.33% (217/300) | 0.754444 | 47.00% (141/300) | 0.618766 |

