# list_vs_tuple_demo.py
# Run with:  python list_vs_tuple_demo.py
# Each section shows one idea from the lesson.

# ---------- 1. Syntax ----------
fruits = ["apple", "banana", "cherry"]   # list: square brackets
point = (3, 4)                           # tuple: parentheses (the commas do the real work)
single_tuple = ("only one",)             # one-item tuple needs a trailing comma
not_a_tuple = ("only one")               # no comma: this is just a string in brackets
empty_tuple = ()

print("1. Syntax")
print("   list:", fruits, type(fruits).__name__)
print("   tuple:", point, type(point).__name__)
print("   single_tuple type:", type(single_tuple).__name__)
print("   not_a_tuple type:", type(not_a_tuple).__name__)
print()

# ---------- 2. Mutability: lists can change ----------
fruits.append("date")          # add to the end
fruits[0] = "avocado"          # replace an item
fruits.remove("banana")        # remove an item
print("2. Mutable list after changes:", fruits)
print()

# ---------- 3. Immutability: tuples cannot change ----------
print("3. Trying to change a tuple:")
try:
    point[0] = 10
except TypeError as error:
    print("   Error:", error)

try:
    point.append(5)
except AttributeError as error:
    print("   Error:", error)
print()

# ---------- 4. Reassigning a name is NOT changing the object ----------
# The variable 'point' can point to a brand-new tuple. The old one is untouched.
old_point = point
point = (10, 20)
print("4. Reassigning the name:")
print("   point now:", point)
print("   old_point still:", old_point)
print()

# ---------- 5. A tuple can hold a list; the list inside is still mutable ----------
row = ([1, 2], 3)
row[0].append(99)              # changes the list INSIDE the tuple
print("5. Tuple holding a list:", row)
print()

# ---------- 6. Unpacking: a common use of tuples ----------
x, y = point
print("6. Unpacked:", "x =", x, "y =", y)
print()

# ---------- 7. Tuples as dictionary keys; lists are not allowed ----------
cafe_locations = {(3, 4): "cafe"}          # fine: tuple keys
print("7. Tuple key lookup:", cafe_locations[(3, 4)])
try:
    bad = {[3, 4]: "cafe"}                 # list keys are not allowed
except TypeError as error:
    print("   Error:", error)
print()

# ---------- 8. Converting between them ----------
as_tuple = tuple(fruits)
as_list = list(point)
print("8. Converted:", as_tuple, as_list)
