# Lists vs Tuples in Python

Both lists and tuples store an ordered collection of values. The main difference is that a **list can be changed after it's created**, and a **tuple cannot**.

## 1. Syntax

```python
fruits = ["apple", "banana", "cherry"]   # list: square brackets
point  = (3, 4)                          # tuple: round brackets
```

Two syntax details that trip up beginners:

```python
single_item_tuple = (5,)   # the comma is required; (5) is just the number 5
no_brackets       = 3, 4   # this is also a tuple; brackets are optional
empty_list        = []
empty_tuple       = ()
```

## 2. Mutable vs immutable

- **Mutable** means the object can be changed in place.
- **Immutable** means it cannot.

```python
scores = [90, 75, 88]
scores[1] = 80        # OK: change an item
scores.append(95)     # OK: add an item
print(scores)         # [90, 80, 88, 95]

coords = (10, 20)
coords[0] = 99        # TypeError: 'tuple' object does not support item assignment
```

A tuple can't be changed, so it has no `append`, `remove`, or item assignment.

## 3. What they have in common

Both are **sequences**, so they share these features:

```python
items = ["a", "b", "c"]     # the same code works with ("a", "b", "c")
print(items[0])            # index: "a"
print(items[-1])           # last item: "c"
print(items[0:2])          # slice: ["a", "b"] (a tuple stays a tuple when sliced)
print(len(items))          # length: 3
print("b" in items)        # membership: True
for x in items:            # loops work the same way
    print(x)
```

Both can hold mixed types (`["Ana", 30, True]`) and can contain other collections.

## 4. When to choose each

**Choose a list** when the collection is a group of similar things that will change:

```python
shopping = ["milk", "eggs"]
shopping.append("bread")      # adding items as you go
shopping.remove("milk")       # removing items
```

**Choose a tuple** when the values form one fixed record, where each position has a meaning:

```python
point = (3, 4)                 # (x, y) -- always two numbers
rgb_red = (255, 0, 0)          # (red, green, blue)
birthday = (1990, 6, 15)       # (year, month, day)
```

Other good tuple uses:

```python
# 1. Returning several values from a function
def min_max(numbers):
    return min(numbers), max(numbers)   # returns a tuple

low, high = min_max([4, 9, 1])          # unpacking: low = 1, high = 9

# 2. Dictionary keys (lists can't be keys because they're mutable)
city_temps = {(51.5, -0.1): "London"}   # tuple as a key works
# city_temps[[51.5, -0.1]] would raise TypeError

# 3. Protecting data that should never change
DAYS = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
```

## 5. Common misunderstandings about immutability

**a) Immutable does not mean everything inside is frozen.** A tuple stores references to objects. If one of those objects is mutable, it can still change:

```python
t = ([1, 2], 3)
t[0].append(99)      # works! the tuple still points to the same list
print(t)             # ([1, 2, 99], 3)
t[0] = [5]           # TypeError: the tuple's own slot can't be reassigned
```

**b) Reassigning the variable is not changing the tuple.** Giving a name a new tuple creates a new object; the old one is untouched:

```python
pos = (1, 2)
pos = (3, 4)         # OK: the name 'pos' now refers to a different tuple
```

**c) `+=` looks like it changes a tuple, but it creates a new one.** The result is the same, but the mechanism is different:

```python
t = (1, 2)
t += (3,)            # builds a new tuple (1, 2, 3) and rebinds t
lst = [1, 2]
lst += [3]           # changes the existing list in place
```

## 6. Rule of thumb

> **Use a list for a collection of similar items that you'll add to, remove from, or change.
> Use a tuple for a fixed group of values that together describe one thing, where position matters.
> If you're not sure, start with a list.**

Quick version: **lists are for collections, tuples are for records.**
