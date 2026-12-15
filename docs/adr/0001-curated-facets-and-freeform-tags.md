# Use curated structured facets alongside freeform tags

We model **Food Category**, **Cuisine**, and **Meal Type** as first-class, curated, non-overlapping multi-value attributes on a **Recipe**, and keep **Tags** separate for freeform user-defined labels. Because users filter across all recipes they have access to (including shared recipes), curated system-defined facets keep filtering consistent, predictable, and free of duplicates or typos, while freeform tags preserve flexibility for personal or ad-hoc labels.

## Considered Options

- **Tags-only (or namespaced tags like `cuisine:pakistani`)**: Simpler schema up front, but makes structured filter sections, clean defaults, and duplicate/typo prevention fragile across shared recipes.
- **User-extensible facets**: Letting each user add custom values to Food Category, Cuisine, or Meal Type would fragment the filter vocabulary whenever recipes are shared across users.
