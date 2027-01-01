---
title: Harbour handbook
author: Harbour Lines
---

[TOC]

# Harbour handbook :ferry:

A paragraph with **bold**, *italic*, ***both***, ~~struck~~, `code`, ==marked==, H~2~O, x^2^, <kbd>Ctrl</kbd>+<kbd>C</kbd>, <u>underlined</u>, a [link](https://example.org "Title"), https://auto.example.org, and :warning: :white_check_mark: emoji ✅.
Second line of the same paragraph.  
After a hard break.\
After a backslash break. Escaped \*stars\* and &copy; &mdash; entities.

<!-- a hidden comment -->

## Lists

1. First
   - nested bullet
     - deeper
       1. numbered deep
   
   A second paragraph in the item.

   ```js
   const a = 1; // in a list
   ```
2. Second
5. Fifth
- [x] Done task
- [ ] Open task
  - [ ] Nested task
* loose one

* loose two

Term
: Definition of the term
: Second definition

## Table

| Left | Centre | Right | Code |
|:-----|:------:|------:|------|
| a | b | 1,234.50 | `x | y` |
| **bold** | line<br>break | 12 | a \| b |
| [link](https://example.org) | ✅ | | ![buoy](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAA8CAIAAAAiz+n/AAABFUlEQVR42u3aQQqDMBCF4WTwLj1MwcP0ID2M4GF6mnRR6CpQMSZ9M/nfUhDk4znRkFxKSaR/DAKggSZAy2bx9LB7rly8+1jMs4OvjqqvN3Ft6IPEHrgtlPLpu+aFbvGStLZoyqrWFlBZ0tpiKutZ88MyIXSPAsqUmkYDDbSbuaE0PWg00LHyY1NpfQ56ju3W8QVfX4N2mrYHjWZ0AE0iQvcbo8MGNI2m0UCHmR4ic4NGzwp9bQF16qzY6Kt0pJRFR0e7kZqy7oxukRJUll4Mz3lpKifxQ44ftYMbe7LEbk6TfgWr4uK+Lo/tejHlhwVooAnQQBOggQaaAA00ARpooAnQKdCxXUKjgSZAAw00ARpoAvT/8gaFG07nnvDnkQAAAABJRU5ErkJggg==) |

## Code

```python
def greet(name: str) -> str:
    """Say hello."""
    return f"Hello, {name}!"  # comment
```

```diff
- old line
+ new line
```

    indented code

```json
{"a": [1, 2, null], "long": "a very long line that has to wrap somewhere because it is far wider than one page of paper allows it to be, really"}
```

## Quotes and call-outs

> Quote line one
>
> > nested quote
>
> - list in quote

> [!NOTE]
> Useful information.

> [!WARNING]
> Be careful
> with this.

:::tip
A container tip
:::

## Diagram

```mermaid
flowchart LR
  A[Start] --> B{Ready?}
  B -- yes --> C[Sail]
  B -- no --> D[Wait]
  D --> B
```

## Maths

Inline $E = mc^2$ and $\alpha_i$, costs $5 and $10.

$$
\int_0^1 x^2\,dx = \frac{1}{3}
$$

```math
\sum_{i=1}^n i = \frac{n(n+1)}{2}
```

## HTML

<details>
<summary>Click to open</summary>

Hidden **content** here.

</details>

<div align="center">

Centred text

<img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAHgAAAA8CAIAAAAiz+n/AAABFUlEQVR42u3aQQqDMBCF4WTwLj1MwcP0ID2M4GF6mnRR6CpQMSZ9M/nfUhDk4znRkFxKSaR/DAKggSZAy2bx9LB7rly8+1jMs4OvjqqvN3Ft6IPEHrgtlPLpu+aFbvGStLZoyqrWFlBZ0tpiKutZ88MyIXSPAsqUmkYDDbSbuaE0PWg00LHyY1NpfQ56ju3W8QVfX4N2mrYHjWZ0AE0iQvcbo8MGNI2m0UCHmR4ic4NGzwp9bQF16qzY6Kt0pJRFR0e7kZqy7oxukRJUll4Mz3lpKifxQ44ftYMbe7LEbk6TfgWr4uK+Lo/tejHlhwVooAnQQBOggQaaAA00ARpooAnQKdCxXUKjgSZAAw00ARpoAvT/8gaFG07nnvDnkQAAAABJRU5ErkJggg==" width="50%" alt="A buoy">

</div>

[[Timetable|the timetable]] and ![[map.png|300]] as Obsidian writes them.

### A heading with a name {#own-name}

Back to [it](#own-name).

<table><tr><th rowspan="2">R</th><th>A</th></tr><tr><td>B</td></tr></table>

## Notes

A note[^1] and another[^long]. See [Table](#table).

[^1]: Short note.
[^long]: Long note with `code`.

    Second paragraph.

* * *

Setext heading
--------------

#### Level four
##### Level five
###### Level six

\newpage

!!! danger "High water"
    Keep **clear**.

The end.
