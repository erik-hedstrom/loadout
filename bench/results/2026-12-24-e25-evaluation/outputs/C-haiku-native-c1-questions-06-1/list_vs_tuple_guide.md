# Lists vs. Tuples in Python

## 1. Syntax

```python
fruits = ["apple", "banana", "cherry"]   # list: square brackets
point = (3, 4)                           # tuple: parentheses
one_item = (5,)                          # one-item tuple NEEDS the trailing comma
not_a_tuple = (5)                        # this is just the number 5
empty = ()
```

Both can also be created with `list(...)` and `tuple(...)`:

```python
tuple(fruits)   # ('apple', 'banana', 'cherry')
list(point)     # [3, 4]
```

## 2. Mutable vs. immutable

- **List = mutable.** You can change it after you create it.
- **Tuple = immutable.** Once created, you can't change its items.

```python
fruits.append("date")    # OK: list grows
fruits[0] = "avocado"    # OK: list item replaced
point[0] = 10            # TypeError: 'tuple' object does not support item assignment
```

## 3. What they have in common

Both are **ordered sequences**. So both support:

```python
len(fruits), len(point)          # length
fruits[1], point[-1]             # indexing (starts at 0; -1 is the last item)
fruits[0:2], point[:1]           # slicing
"banana" in fruits               # membership test
for item in point: ...           # looping
```

They can both hold mixed types (`("Ana", 31, True)`) and even other lists or tuples.

## 4. When to choose each (practical situations)

**Use a list when the collection changes or has many items of the same kind:**

```python
shopping = ["milk", "eggs"]
shopping.append("bread")           # adding items as you go

scores = []
for player in ["Ana", "Ben"]:
    scores.append(0)               # building a collection in a loop
```

**Use a tuple when the values form one fixed record, where position gives meaning:**

```python
home = (51.5074, -0.1278)          # latitude, longitude
red = (255, 0, 0)                  # RGB colour
date = (2026, 12, 24)              # year, month, day

def min_and_max(numbers):
    return min(numbers), max(numbers)   # returns a tuple

low, high = min_and_max([4, 9, 1])      # unpacking: low=1, high=9
```

**Use a tuple when you need a dictionary key or set item.** Dictionary keys must be hashable, and tuples are; lists are not:

```python
grid_labels = {(0, 0): "start", (3, 4): "treasure"}
grid_labels[(3, 4)]                # 'treasure'
```

**Use a tuple to protect data from accidental change**, e.g. a fixed set of allowed settings:

```python
ALLOWED_SIZES = ("small", "medium", "large")
```

Speed and memory differences exist but are small. Don't choose a tuple for speed as a beginner; choose it for meaning and safety.

## 5. Common misunderstandings about immutability

1. **"Immutable means everything inside is frozen."** No. Immutability applies to the tuple's own slots. If a tuple holds a list, that list can still change:
   ```python
   pair = ([1, 2], "label")
   pair[0].append(3)     # works: pair is now ([1, 2, 3], 'label')
   ```
2. **"Reassigning a tuple variable changes the tuple."** No. `location = (30, 40)` gives the *name* a new tuple. The old tuple is not modified. Immutability stops changes to the object, not rebinding of a name.
3. **"`+=` always mutates."** It depends on the type. For tuples, `t += (3,)` builds a new tuple. For lists, `nums += [3]` changes the same list in place, so any other name pointing to that list sees the change.

## 6. Rule of thumb

> **If the items are a collection you'll add to, remove from, or change, use a list.
> If the values are one fixed group whose position gives meaning (x and y, year/month/day, a record), use a tuple.**

If you're unsure, start with a list. Switch to a tuple when you want the data protected from change, or need it as a dictionary key.

## Runnable examples

See `list_vs_tuple_examples.py` in this folder.
