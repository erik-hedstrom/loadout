# Lists vs Tuples in Python

## The short version

- A **list** is a collection you can change after you create it.
- A **tuple** is a collection you cannot change after you create it.

Both store an ordered sequence of items, and both let you access items by position.

## 1. Syntax

```python
fruits = ["apple", "banana", "cherry"]   # list: square brackets
point = (3, 4)                           # tuple: parentheses
single = ("only one",)                   # one-item tuple: needs a trailing comma
not_a_tuple = ("only one")               # no comma: this is just a string
empty = ()                               # empty tuple
```

The comma is what makes a tuple, not the parentheses. `(3, 4)` and `3, 4` are both tuples. The parentheses are there mainly for readability.

Both work the same way for reading:

```python
print(fruits[0])   # apple
print(point[1])    # 4
print(len(point))  # 2
```

## 2. Mutable (lists) vs immutable (tuples)

**Mutable** means the object can be changed in place.
**Immutable** means it cannot.

```python
fruits = ["apple", "banana", "cherry"]
fruits.append("date")      # OK: adds an item
fruits[0] = "avocado"      # OK: replaces an item
fruits.remove("banana")    # OK: removes an item
print(fruits)              # ['avocado', 'cherry', 'date']

point = (3, 4)
point[0] = 10              # TypeError: 'tuple' object does not support item assignment
point.append(5)            # AttributeError: 'tuple' object has no attribute 'append'
```

If you need a "changed" tuple, you make a new one:

```python
point = (3, 4)
point = (10, 4)            # a brand-new tuple; the old one is discarded
```

## 3. What they have in common

- Both are ordered: items keep the order you put them in.
- Both can hold any type of item, mixed together: `["a", 1, True]` or `(3.5, "x", None)`.
- Both allow indexing (`x[0]`), slicing (`x[1:3]`), `len()`, `in`, and `for` loops.
- Both can contain other lists or tuples.

## 4. When to choose each

**Choose a list when the collection changes or its size varies:**

- A shopping cart: items get added and removed.
- Scores from a game as they come in.
- A to-do list.
- Lines read from a file, one after another.

**Choose a tuple when the group of values is a fixed unit that should not change:**

- A coordinate: `(x, y)` or a colour `(255, 128, 0)`.
- A date: `(2026, 12, 24)`.
- One row from a database: `("Erik", 42, "London")`.
- Several values returned from a function: `return min_val, max_val`.
- A dictionary key. Lists cannot be dictionary keys because they can change; tuples can.

```python
locations = {(3, 4): "cafe"}   # works
locations = {[3, 4]: "cafe"}   # TypeError: unhashable type: 'list'
```

Tuples are also slightly lighter than lists, but that rarely matters for a beginner. Choose based on whether the data should change.

## 5. Common misunderstandings about immutability

1. **"Immutable means I can't reassign the variable."** You can. `point = (10, 20)` is allowed. What you cannot do is change the tuple object itself. The name can point to something new.

2. **"A tuple is fully locked, everything inside is locked."** Only the tuple's own slots are fixed. If a tuple holds a list, the list can still change:

   ```python
   row = ([1, 2], 3)
   row[0].append(99)
   print(row)   # ([1, 2, 99], 3)
   ```

   The tuple did not change its contents; the list inside it did. Tuples are only as immutable as what they contain.

3. **"`t += (5,)` changes the tuple."** It does not. It builds a new tuple and points `t` at it. Lists behave differently: `lst += [5]` extends the same list object in place. This difference is easy to miss.

## 6. Rule of thumb

> **Start with a list. Use a tuple when the values form one fixed group that should never change, or when you need a dictionary key.**

If you find yourself wanting to add, remove, or change items, you need a list.

## Demo

Run the example file in this folder to see every idea above in action:

```
python list_vs_tuple_demo.py
```
