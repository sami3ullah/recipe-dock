# Dish Book

Dish Book is a recipe management application where users save, organize, and filter recipes they have access to.

## Language

**Recipe**:
A cooking entry stored in Dish Book that a user can view, search, and filter.

**Food Category**:
A curated, multi-value dish-type classification belonging to a **Recipe** (for example, Soups, Salads, Rice Dishes, or Pasta), kept non-overlapping with **Cuisine** and **Meal Type**.
_Avoid_: Category, dish type

**Cuisine**:
A curated, multi-value regional or culinary-tradition classification belonging to a **Recipe** (for example, Pakistani, Italian, or Japanese).

**Meal Type**:
A curated, multi-value eating-occasion classification belonging to a **Recipe** (for example, Breakfast, Lunch, Dinner, or Evening Snacks).
_Avoid_: Meal, occasion

**Tag**:
A freeform label belonging to a **Recipe** for ad-hoc organization, visible to anyone with access to the **Recipe** and separate from structured classifications (**Food Category**, **Cuisine**, **Meal Type**).

**Total Time**:
The combined preparation and cooking duration of a **Recipe**, falling back to whichever duration is specified.

**Time Filter**:
A single-select duration threshold (such as `≤ 15 min`, `≤ 30 min`, `≤ 45 min`, `≤ 1 hr`, or `> 1 hr`) matched against a **Recipe**'s **Total Time**.

**Quick Filter**:
An individual filter value (from **Food Category**, **Cuisine**, **Meal Type**, **Time Filter**, or **Tag**) pinned by a user to their main-screen filter bar for one-tap toggling.
_Avoid_: Default filter, pinned category, main-screen filter

**All Filters**:
The full collapsible filter panel exposing all five filter groups (**Time Filter**, **Meal Type**, **Cuisine**, **Food Category**, and **Tag**) with matching counts, sharing a single active filter state with **Quick Filters**.
