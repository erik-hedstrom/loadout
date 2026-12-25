"""Runnable checks for the examples in list_vs_tuple.md."""

# Syntax
fruits = ["apple", "banana", "cherry"]
point = (3, 4)
single_item_tuple = (5,)
no_brackets = 3, 4
print("single:", type(single_item_tuple).__name__, single_item_tuple)
print("no brackets:", type(no_brackets).__name__, no_brackets)

# Mutability
scores = [90, 75, 88]
scores[1] = 80
scores.append(95)
print("scores:", scores)

coords = (10, 20)
try:
    coords[0] = 99
except TypeError as e:
    print("tuple error:", e)

# Shared sequence behaviour
items = ["a", "b", "c"]
print(items[0], items[-1], items[0:2], len(items), "b" in items)
print(("a", "b", "c")[0:2])  # slicing a tuple gives a tuple

# Tuple as dictionary key; list as key fails
city_temps = {(51.5, -0.1): "London"}
try:
    city_temps[[51.5, -0.1]] = "x"
except TypeError as e:
    print("list key error:", e)

# Returning multiple values
def min_max(numbers):
    return min(numbers), max(numbers)

low, high = min_max([4, 9, 1])
print("low, high:", low, high)

# Misunderstanding a: mutable object inside a tuple
t = ([1, 2], 3)
t[0].append(99)
print("inner list changed:", t)
try:
    t[0] = [5]
except TypeError as e:
    print("slot error:", e)

# Misunderstanding c: += on tuple vs list
tup = (1, 2)
old_id = id(tup)
tup += (3,)
print("tuple new object:", id(tup) != old_id)
lst = [1, 2]
old_id = id(lst)
lst += [3]
print("list same object:", id(lst) == old_id, lst)
