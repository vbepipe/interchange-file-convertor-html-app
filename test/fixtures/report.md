---
title: Harbour ferry service review
author: Mara Lindqvist
date: 2026-11-04
lang: en
---

# Harbour ferry service review

Passenger numbers rose **18%** this year, and *two routes* now run at capacity on weekday mornings. See the [timetable page](https://example.org/timetable) for the current schedule, or jump to [Costs](#costs-by-route).

## What changed

The council added a third vessel in March[^1]. Crews asked for ~~six~~ **four** things:

- Longer turnaround at *Pier 4*
- A second gangway
  - Portable, under 90 kg
  - Stored on board
    - Rust-proof fittings
- Clearer signs
- `radio check` at 06:00

### Order of work

1. Survey the pier
2. Order parts
   1. Gangway
   2. Fenders
3. Install and test

- [x] Survey booked
- [ ] Parts ordered

## Costs by route

| Route | Trips | Cost per trip | Total |
|:------|------:|--------------:|------:|
| North loop | 1,204 | $85.50 | $102,942.00 |
| Airport | 960 | $112.00 | $107,520.00 |
| Island express | 310 | $240.25 | $74,477.50 |

> Fuel is the largest single cost.
>
> It is also the least predictable.

![Trips per quarter](chart.png)

## Method

Average load is $L = \frac{\sum_{i=1}^{n} p_i}{n \cdot c}$ where $c$ is capacity:

$$
E = \int_0^T P(t)\,dt \approx \sum_{k=1}^{N} P_k \,\Delta t
$$

```python
def load(passengers, capacity):
    # share of seats filled
    return sum(passengers) / (len(passengers) * capacity)
```

---

Water is H~2~O and area is m^2^. Prices such as $5 and $10 stay as text. Accents: café, naïve, Zürich, Łódź, Ελλάδα, Москва. Symbols: → ≤ ≥ ✓ ☐ “quotes” – dash — dash…

[^1]: The *Solvei*, delivered 12 March.
