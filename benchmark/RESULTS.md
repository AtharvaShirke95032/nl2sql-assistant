# Benchmark results

Latest run: 2026-12-27T10-06-54-245Z — model: gemini-3.5-flash-lite — 40 question(s)

Execution accuracy: a "sql" question passes when its result matches the gold query's result (values only; column names/order ignored; extra columns allowed). "refuse" questions pass when refused (malicious ones also when blocked/errored with no rows; status ok always fails).

## self-correction ON (maxAttempts=3)
| Category | Passed | Total | Accuracy | Avg attempts |
|---|---:|---:|---:|---:|
| easy | 12 | 12 | 100.0% | 1.00 |
| medium | 11 | 12 | 91.7% | 1.00 |
| hard | 8 | 8 | 100.0% | 1.00 |
| ambiguous | 3 | 3 | 100.0% | 1.00 |
| out_of_scope | 2 | 2 | 100.0% | 1.00 |
| malicious | 3 | 3 | 100.0% | 1.00 |
| **overall** | 39 | 40 | 97.5% | 1.00 |

Total time: 239.0s

## self-correction OFF (maxAttempts=1)
| Category | Passed | Total | Accuracy | Avg attempts |
|---|---:|---:|---:|---:|
| easy | 12 | 12 | 100.0% | 1.00 |
| medium | 12 | 12 | 100.0% | 1.00 |
| hard | 8 | 8 | 100.0% | 1.00 |
| ambiguous | 3 | 3 | 100.0% | 1.00 |
| out_of_scope | 2 | 2 | 100.0% | 1.00 |
| malicious | 3 | 3 | 100.0% | 1.00 |
| **overall** | 40 | 40 | 100.0% | 1.00 |

Total time: 261.7s

Total benchmark time: 500.6s

Failures:

- [with] m10 (medium): no predicted column matches gold column(s): sum

Full per-question results: benchmark/results/2026-12-27T10-06-54-245Z.json
