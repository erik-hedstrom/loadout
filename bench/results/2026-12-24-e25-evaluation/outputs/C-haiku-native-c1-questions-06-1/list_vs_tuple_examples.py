# list_vs_tuple_examples.py
# Run with:  python list_vs_tuple_examples.py

# ---------- 1. Syntax ----------
fruits = ["apple", "banana", "cherry"]   # list: square brackets
point = (3, 4)                           # tuple: parentheses
one_item = (5,)                          # one-item tuple NEEDS the trailing comma
not_a_tuple = (5)                        # this is just the number 5
empty_tuple = ()

print("1. Syntax")
print(type(fruits), type(point), type(one_item), type(not_a_tuple))
print()

# ---------- 2. Mutability ----------
print("2. Mutability")
fruits.append("date")        # lists can grow
fruits[0] = "avocado"        # lists can change an item in place
print(fruits)                # ['avocado', 'banana', 'cherry', 'date']

try:
    point[0] = 10            # tuples cannot change an item
except TypeError as error:
    print("Error:", error)   # 'tuple' object does not support item assignment
print()

# ---------- 3. Things they have in common ----------
print("3. Common behaviour")
print(len(fruits), len(point))         # length
print(fruits[1], point[-1])            # indexing (starts at 0, negatives count from end)
print(fruits[0:2], point[:1])          # slicing
print("banana" in fruits, 4 in point)  # membership test
for value in point:                    # looping
    print("  value:", value)
print()

# ---------- 4. Misunderstanding: immutability covers the container, not what's inside ----------
print("4. Contents of a tuple can still be mutable")
pair = ([1, 2], "label")     # tuple holding a list
pair[0].append(3)            # changing the list INSIDE the tuple works
print(pair)                  # ([1, 2, 3], 'label')
print()

# ---------- 5. Misunderstanding: reassigning a name is not changing the object ----------
print("5. Reassigning a variable vs. changing an object")
location = (10, 20)
location = (30, 40)          # allowed: the name now points to a NEW tuple
print(location)

t = (1, 2)
old_id = id(t)
t += (3,)                    # tuples: += builds a NEW tuple and rebinds the name
print(t, "same object?", id(t) == old_id)    # same object? False

nums = [1, 2]
alias = nums
nums += [3]                  # lists: += changes the SAME list in place
print(nums, alias)           # [1, 2, 3] [1, 2, 3]  (both names see the change)
print()

# ---------- 6. Practical difference: dictionary keys ----------
print("6. Hashability (tuples can be dict keys, lists cannot)")
treasure_map = {}
treasure_map[(3, 4)] = "gold"      # works: tuple key
try:
    treasure_map[[3, 4]] = "gold"  # fails: list key
except TypeError as error:
    print("Error:", error)         # unhashable type: 'list'
print()

# ---------- 7. Unpacking ----------
print("7. Unpacking a tuple")
x, y = point
print("x =", x, "y =", y)
