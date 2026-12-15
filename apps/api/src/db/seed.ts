import type { Cuisine, FoodCategory, MealType, RecipeIconKind } from "@dish-book/shared";
import { eq } from "drizzle-orm";
import { db } from "./db.js";
import {
  recipeCuisinesTable,
  recipeFoodCategoriesTable,
  recipeMealTypesTable,
  recipeSharesTable,
  recipesTable,
  recipeTagsTable,
  usersTable,
} from "./schema.js";

export const DEMO_USER_EMAIL = "demo@dishbook.local";

interface SeedRecipe {
  title: string;
  servings: string;
  prepMinutes: number | null;
  cookMinutes: number | null;
  mealTypes: MealType[];
  cuisines: Cuisine[];
  foodCategories: FoodCategory[];
  tags: string[];
  icon: RecipeIconKind;
  sharedBy?: "Amna" | "Zainab" | "Omar";
  status?: "Draft";
}

const SEED_RECIPES: SeedRecipe[] = [
  {
    title: "Karachi Sindhi Chicken Biryani",
    servings: "6 people",
    prepMinutes: 25,
    cookMinutes: 50,
    mealTypes: ["Lunch", "Dinner"],
    cuisines: ["Pakistani"],
    foodCategories: ["Rice Dishes", "Main Course"],
    tags: ["Weekend", "Family Favorite", "Spicy"],
    icon: "pot",
  },
  {
    title: "Lahori Chana Masala & Crisp Paratha",
    servings: "4 people",
    prepMinutes: 10,
    cookMinutes: 20,
    mealTypes: ["Breakfast", "Lunch"],
    cuisines: ["Pakistani"],
    foodCategories: ["Main Course", "Breads & Parathas"],
    tags: ["Make Ahead", "High Protein"],
    icon: "bowl",
  },
  {
    title: "15-Minute Cacio e Pepe",
    servings: "2 people",
    prepMinutes: 5,
    cookMinutes: 10,
    mealTypes: ["Lunch", "Dinner"],
    cuisines: ["Italian"],
    foodCategories: ["Pasta", "Main Course"],
    tags: ["Weeknight", "5 Ingredients"],
    icon: "bowl",
  },
  {
    title: "Turkish Menemen with Whipped Feta",
    servings: "2 people",
    prepMinutes: 5,
    cookMinutes: 10,
    mealTypes: ["Breakfast"],
    cuisines: ["Turkish", "Middle Eastern"],
    foodCategories: ["Main Course"],
    tags: ["Weeknight", "One Pan"],
    icon: "pot",
    sharedBy: "Amna",
  },
  {
    title: "Charred Seekh Kebabs with Mint Chutney",
    servings: "4 people",
    prepMinutes: 20,
    cookMinutes: 15,
    mealTypes: ["Dinner", "Evening Snacks"],
    cuisines: ["Pakistani"],
    foodCategories: ["Kebabs & BBQ", "Starters"],
    tags: ["High Protein", "Spicy"],
    icon: "pot",
  },
  {
    title: "Saffron Crispy Tahdig Rice",
    servings: "4 people",
    prepMinutes: 15,
    cookMinutes: 45,
    mealTypes: ["Dinner"],
    cuisines: ["Middle Eastern"],
    foodCategories: ["Rice Dishes", "Side Dishes"],
    tags: ["Weekend", "Family Favorite"],
    icon: "bowl",
  },
  {
    title: "Cardamom & Pistachio Honey Cake",
    servings: "8 people",
    prepMinutes: 15,
    cookMinutes: 35,
    mealTypes: ["Desserts", "Evening Snacks"],
    cuisines: ["Middle Eastern", "Fusion"],
    foodCategories: ["Cakes & Bakery"],
    tags: ["Make Ahead", "Company"],
    icon: "cake",
    status: "Draft",
  },
  {
    title: "Chili Crisp Scallion Noodles",
    servings: "2 people",
    prepMinutes: 5,
    cookMinutes: 8,
    mealTypes: ["Lunch", "Dinner", "Evening Snacks"],
    cuisines: ["Chinese"],
    foodCategories: ["Pasta", "Snacks & Fast Food"],
    tags: ["Weeknight", "Spicy", "5 Ingredients"],
    icon: "bowl",
  },
  {
    title: "Lebanese Fattoush with Sumac Croutons",
    servings: "4 people",
    prepMinutes: 15,
    cookMinutes: 0,
    mealTypes: ["Lunch", "Dinner"],
    cuisines: ["Arabic", "Middle Eastern"],
    foodCategories: ["Salads", "Side Dishes"],
    tags: ["Fresh", "No Cook"],
    icon: "fridge",
    sharedBy: "Zainab",
  },
  {
    title: "Slow-Braised Beef Nihari",
    servings: "6 people",
    prepMinutes: 20,
    cookMinutes: 120,
    mealTypes: ["Breakfast", "Dinner"],
    cuisines: ["Pakistani"],
    foodCategories: ["Main Course", "Soups"],
    tags: ["Weekend", "Family Favorite", "Spicy"],
    icon: "pot",
  },
  {
    title: "Creamy Roasted Tomato & Basil Soup",
    servings: "4 people",
    prepMinutes: 10,
    cookMinutes: 30,
    mealTypes: ["Lunch", "Dinner"],
    cuisines: ["Italian"],
    foodCategories: ["Soups", "Starters"],
    tags: ["Weeknight", "Make Ahead"],
    icon: "pot",
  },
  {
    title: "Iced Karak Chai with Crushed Cardamom",
    servings: "2 people",
    prepMinutes: 2,
    cookMinutes: 10,
    mealTypes: ["Breakfast", "Evening Snacks", "Drinks"],
    cuisines: ["Pakistani", "Arabic"],
    foodCategories: ["Snacks & Fast Food"],
    tags: ["5 Ingredients"],
    icon: "fridge",
  },
  {
    title: "Gochujang Honey Glazed Salmon Bowl",
    servings: "2 people",
    prepMinutes: 10,
    cookMinutes: 18,
    mealTypes: ["Lunch", "Dinner"],
    cuisines: ["Korean", "Fusion"],
    foodCategories: ["Rice Dishes", "Main Course"],
    tags: ["Weeknight", "High Protein"],
    icon: "bowl",
    sharedBy: "Omar",
  },
  {
    title: "Wood-Fired Style Skillet Margherita Pizza",
    servings: "3 people",
    prepMinutes: 20,
    cookMinutes: 15,
    mealTypes: ["Dinner"],
    cuisines: ["Italian"],
    foodCategories: ["Pizza", "Main Course"],
    tags: ["Family Favorite"],
    icon: "cake",
  },
  {
    title: "Crispy Smash Burgers with Garlic Aioli",
    servings: "4 people",
    prepMinutes: 10,
    cookMinutes: 15,
    mealTypes: ["Lunch", "Dinner"],
    cuisines: ["American"],
    foodCategories: ["Burgers & Sandwiches", "Snacks & Fast Food"],
    tags: ["Weeknight", "Family Favorite"],
    icon: "pot",
  },
  {
    title: "Smoky Chipotle Chicken Quesadillas",
    servings: "3 people",
    prepMinutes: 10,
    cookMinutes: 12,
    mealTypes: ["Lunch", "Evening Snacks"],
    cuisines: ["Mexican"],
    foodCategories: ["Snacks & Fast Food", "Burgers & Sandwiches"],
    tags: ["Weeknight", "One Pan"],
    icon: "pot",
  },
  {
    title: "Matcha Tiramisu Cups",
    servings: "4 people",
    prepMinutes: 15,
    cookMinutes: 0,
    mealTypes: ["Desserts"],
    cuisines: ["Japanese", "Italian", "Fusion"],
    foodCategories: ["Cakes & Bakery"],
    tags: ["No Cook", "Make Ahead", "Company"],
    icon: "cake",
    status: "Draft",
  },
  {
    title: "Roasted Garlic & Tahini Yogurt Dip",
    servings: "6 people",
    prepMinutes: 5,
    cookMinutes: 25,
    mealTypes: ["Evening Snacks"],
    cuisines: ["Middle Eastern", "Arabic"],
    foodCategories: ["Sauces & Dips", "Starters"],
    tags: ["Make Ahead", "Company"],
    icon: "fridge",
  },
];

async function upsertUser(input: {
  email: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
}) {
  const [existing] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.email, input.email))
    .limit(1);
  if (existing) return existing;

  const [created] = await db
    .insert(usersTable)
    .values({
      ...input,
      passwordHash: "seeded_demo_password_hash",
    })
    .returning();
  return created;
}

async function seed() {
  const demoUser = await upsertUser({
    email: DEMO_USER_EMAIL,
    firstName: "Sami",
    lastName: "Ullah",
    dateOfBirth: "1996-05-12",
  });

  const collaborators = {
    Amna: await upsertUser({
      email: "amna@dishbook.local",
      firstName: "Amna",
      lastName: "Khan",
      dateOfBirth: "1997-08-20",
    }),
    Zainab: await upsertUser({
      email: "zainab@dishbook.local",
      firstName: "Zainab",
      lastName: "Malik",
      dateOfBirth: "1995-03-14",
    }),
    Omar: await upsertUser({
      email: "omar@dishbook.local",
      firstName: "Omar",
      lastName: "Tariq",
      dateOfBirth: "1994-11-02",
    }),
  };

  // Clear existing seeded recipes for idempotent reseeding
  await db.delete(recipesTable);

  for (const item of SEED_RECIPES) {
    const owner = item.sharedBy ? collaborators[item.sharedBy] : demoUser;
    const [recipe] = await db
      .insert(recipesTable)
      .values({
        ownerId: owner.id,
        title: item.title,
        servings: item.servings,
        prepMinutes: item.prepMinutes,
        cookMinutes: item.cookMinutes,
        status: item.status ?? null,
        icon: item.icon,
      })
      .returning();

    if (item.sharedBy) {
      await db.insert(recipeSharesTable).values({
        recipeId: recipe.id,
        userId: demoUser.id,
        role: "viewer",
      });
    }

    if (item.mealTypes.length > 0) {
      await db
        .insert(recipeMealTypesTable)
        .values(item.mealTypes.map((mealType) => ({ recipeId: recipe.id, mealType })));
    }
    if (item.cuisines.length > 0) {
      await db
        .insert(recipeCuisinesTable)
        .values(item.cuisines.map((cuisine) => ({ recipeId: recipe.id, cuisine })));
    }
    if (item.foodCategories.length > 0) {
      await db
        .insert(recipeFoodCategoriesTable)
        .values(item.foodCategories.map((foodCategory) => ({ recipeId: recipe.id, foodCategory })));
    }
    if (item.tags.length > 0) {
      await db
        .insert(recipeTagsTable)
        .values(item.tags.map((tag) => ({ recipeId: recipe.id, tag })));
    }
  }

  console.log(`Seeded ${SEED_RECIPES.length} recipes for ${DEMO_USER_EMAIL}`);
}

await seed();
