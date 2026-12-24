# Sweep stability

Latency in ms (nearest-rank percentiles); mean cost per decision in USD. Keyword fallbacks match the stored "used keyword ranking" warning. Empty sets have Jaccard 1 with each other.

| Run | Split | Rows | Keyword fallbacks | Latency p50 | Latency p95 | Mean cost |
|---|---|---:|---:|---:|---:|---:|
| bench/results/2026-12-24T11-54-52-sweep | dev | 99 | 0 | 676.00 | 1823.00 | $0.001182 |
| bench/results/2026-12-24T11-54-52-sweep | test | 201 | 0 | 717.00 | 1763.00 | $0.001185 |
| bench/results/2026-12-24T11-54-52-sweep | all | 300 | 0 | 699.00 | 1763.00 | $0.001184 |
| bench/results/2026-12-24T12-00-10-sweep | dev | 99 | 0 | 613.00 | 809.00 | $0.001183 |
| bench/results/2026-12-24T12-00-10-sweep | test | 201 | 0 | 616.00 | 927.00 | $0.001185 |
| bench/results/2026-12-24T12-00-10-sweep | all | 300 | 0 | 614.00 | 846.00 | $0.001184 |

| Split | Requests | Loaded identical in all runs | Loaded mean pairwise Jaccard | Loaded or offered identical in all runs | Loaded or offered mean pairwise Jaccard |
|---|---:|---:|---:|---:|---:|
| dev | 99 | 92.93% (92/99) | 0.934343 | 91.92% (91/99) | 0.939538 |
| test | 201 | 97.01% (195/201) | 0.972637 | 93.53% (188/201) | 0.966086 |
| all | 300 | 95.67% (287/300) | 0.960000 | 93.00% (279/300) | 0.957325 |

