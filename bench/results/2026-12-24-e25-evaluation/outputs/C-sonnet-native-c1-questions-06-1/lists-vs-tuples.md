# Lists vs. tuples in Python

Both hold several values, in order, under one variable name. The main difference is that **you can change a list after creating it, but you can't change a tuple.**

## Syntax

```python
shopping = ["milk", "eggs", "bread"]   # list: square brackets
birthday = (14, "March")               # tuple: parentheses
```

It's really the **comma** that makes a tuple. This matters when there is only one item:

```python
a = ("milk")    # just a string in parentheses
b = ("milk",)   # a tuple with one item
c = 14, "March" # also a tuple, without parentheses

empty_list = []
empty_tuple = ()
```

## What they have in common

```python
colors_list = ["red", "green", "blue"]
colors_tuple = ("red", "green", "blue")

print(colors_list[0])        # red      (positions start at 0)
print(colors_tuple[-1])      # blue     (-1 means the last item)
print(len(colors_tuple))     # 3
print("green" in colors_list)  # True
print(colors_tuple[0:2])     # ('red', 'green')

for color in colors_tuple:   # looping works the same for both
    print(color)
```

Both can also hold repeated values and a mix of types, such as `["Ana", 30, True]`.

## Mutable: a list can change

"Mutable" means the object itself can be modified.

```python
shopping = ["milk", "eggs"]
shopping.append("bread")     # add to the end
shopping[0] = "oat milk"     # replace an item
shopping.remove("eggs")      # delete an item
print(shopping)              # ['oat milk', 'bread']
```

## Immutable: a tuple can't

Once a tuple exists, you can't add, remove or replace its items.

```python
birthday = (14, "March")
birthday[0] = 15
# TypeError: 'tuple' object does not support item assignment
```

A tuple has no `append` or `remove` methods either.

## When to choose each

**Use a list for a collection that may grow, shrink or be edited.** The items are usually the same kind of thing, and you often don't know how many there will be.

```python
todo = []
todo.append("wash car")
todo.append("call mom")
todo.remove("wash car")      # done!
```

**Use a tuple for a fixed group of values that belong together.** Each position often has its own meaning.

```python
location = (59.33, 18.07)    # (latitude, longitude)
latitude, longitude = location   # "unpacking" into two variables
```

Functions that return several values give you a tuple:

```python
def min_and_max(numbers):
    return min(numbers), max(numbers)

lowest, highest = min_and_max([4, 9, 1])
print(lowest, highest)       # 1 9
```

A tuple can be a dictionary key (a label you look values up by), as long as everything inside it is also unchangeable. A list can't.

```python
places = {(59.33, 18.07): "Stockholm"}
print(places[(59.33, 18.07)])   # Stockholm
```

The two often work together, for example a list of tuples:

```python
scores = [("Ana", 91), ("Ben", 78)]
scores.append(("Cleo", 85))          # the list of players can grow
for name, score in scores:           # each pair stays a fixed record
    print(name, score)
```

## Common misunderstandings

**1. "A tuple variable can never change."** The tuple can't change, but the variable can be pointed at a different tuple.

```python
point = (1, 2)
point = (3, 4)         # fine: a new tuple, same variable name

point = point + (5,)   # also fine: builds another new tuple
print(point)           # (3, 4, 5)
```

**2. "Everything inside a tuple is frozen."** A tuple fixes *which objects* it holds. If one of them is a list, that list can still change.

```python
team = ("Red", ["Ana", "Ben"])
team[1].append("Cleo")
print(team)            # ('Red', ['Ana', 'Ben', 'Cleo'])
```

**A related surprise with lists:** assignment does not make a copy.

```python
a = [1, 2]
b = a                  # two names for ONE list
b.append(3)
print(a)               # [1, 2, 3]

c = a.copy()           # a separate list
c.append(4)
print(a)               # [1, 2, 3]
```

## Rule of thumb

> **Will I want to add, remove or replace items? Use a list. Is it a fixed bundle of values that belong together? Use a tuple.**

If you're unsure, start with a list. It's easy to convert later with `tuple(my_list)`, or back with `list(my_tuple)`.
