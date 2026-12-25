# Python Lists vs. Tuples

A **list** and a **tuple** both hold several values in order. The main difference: you can change a list after creating it, but you can't change a tuple.

## Syntax

A list uses square brackets. A tuple is written with commas, usually inside parentheses.

```python
shopping_list = ["eggs", "milk", "bread"]   # list
screen_size = (1920, 1080)                  # tuple
```

Watch out for tuples with one item. The **comma** makes the tuple, not the parentheses.

```python
not_a_tuple = ("red")
one_item = ("red",)

print(type(not_a_tuple))   # <class 'str'>
print(type(one_item))      # <class 'tuple'>
```

Empty ones look like this: `[]` is an empty list and `()` is an empty tuple.

## What they have in common

Both keep their items in order, allow duplicates, and can hold different types of values. You read from them the same way.

```python
colors_list = ["red", "green", "blue", "red"]
colors_tuple = ("red", "green", "blue", "red")

print(colors_list[0], colors_tuple[0])        # red red     (counting starts at 0)
print(colors_list[-1], colors_tuple[-1])      # red red     (-1 is the last item)
print(colors_list[1:3])                       # ['green', 'blue']
print(colors_tuple[1:3])                      # ('green', 'blue')
print(len(colors_list), len(colors_tuple))    # 4 4
print("blue" in colors_tuple)                 # True
print(colors_tuple.count("red"))              # 2

for color in colors_tuple:                    # looping works on both
    print(color)
```

## Mutable: a list can change

*Mutable* means you can change the object itself: replace, add, or remove items.

```python
tasks = ["wash dishes", "study"]

tasks[0] = "do laundry"       # replace
tasks.append("call home")     # add
tasks.remove("study")         # remove

print(tasks)                  # ['do laundry', 'call home']
```

## Immutable: a tuple can't change

*Immutable* means that once the tuple exists, you can't replace, add, or remove its items.

```python
birthday = (14, "March")
birthday[0] = 15
# TypeError: 'tuple' object does not support item assignment
```

Tuples have no `append` or `remove` methods.

## When to choose each

**Choose a list for a collection that may grow, shrink, or be edited.** The items are usually the same kind of thing, and how many there are can vary.

```python
cart = []
cart.append("notebook")
cart.append("pen")
print(cart)                   # ['notebook', 'pen']
```

Other examples: a to-do list, quiz scores as they come in, players in a game lobby.

**Choose a tuple for a fixed group of values that belong together.** Each position often has its own meaning.

```python
location = (59.33, 18.07)     # (latitude, longitude)
latitude, longitude = location   # "unpacking" into two variables
print(latitude)               # 59.33
```

Other examples: an RGB color `(255, 0, 0)`, a date `(2026, 12, 24)`, a function that returns two results:

```python
def lowest_and_highest(numbers):
    return min(numbers), max(numbers)    # this is a tuple

low, high = lowest_and_highest([7, 2, 9])
print(low, high)              # 2 9
```

A tuple can also be used as a dictionary key, as long as everything inside it is immutable too. A list can't.

```python
treasure_map = {(2, 5): "gold"}
print(treasure_map[(2, 5)])   # gold
```

## Common misunderstandings about immutability

**1. "A tuple variable can never change."** The *tuple* can't change, but the variable can be pointed at a new one.

```python
point = (1, 2)
point = (3, 4)                # fine: a different tuple, same variable name
print(point)                  # (3, 4)
```

**2. "Everything inside a tuple is frozen."** A tuple fixes *which objects* it holds. If one of those objects is a list, that list can still change.

```python
student = ("Sam", [80, 90])
student[1].append(100)        # changes the list, not which list the tuple holds
print(student)                # ('Sam', [80, 90, 100])
```

A related surprise with lists: `=` does not make a copy.

```python
a = [1, 2]
b = a                         # two names for the SAME list
b.append(3)
print(a)                      # [1, 2, 3]

c = a.copy()                  # a separate list
c.append(4)
print(a)                      # [1, 2, 3]
```

## Rule of thumb

> **Will I want to add, remove, or replace items? Use a list. Is it a fixed bundle of values that belong together? Use a tuple.**

If you're unsure, start with a list. You can convert later with `tuple(my_list)`, or go the other way with `list(my_tuple)`.

## Try it yourself

Which would you use for each?

1. The songs in a playlist you keep editing
2. The width and height of an image
3. The temperatures you record every day

*Answers: 1. list, 2. tuple, 3. list*
