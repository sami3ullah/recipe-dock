import { describe, expect, it } from "vitest"

import { chooseTechnique, techniques } from "../src/index.ts"

describe("Choosing a Cook Mode technique drawing from Step words", () => {
  it("lists all 15 techniques in the fixed priority order with pot (boil/simmer) last", () => {
    expect(techniques).toEqual([
      "oven",
      "grill",
      "pan",
      "blend",
      "knife",
      "grate",
      "roll",
      "drain",
      "pour",
      "fridge",
      "wait",
      "bowl",
      "sprinkle",
      "plate",
      "pot",
    ])
  })

  it.each([
    // 1. Bake / roast
    ["Preheat the oven to 180°C.", "oven"],
    ["Bake for 25 minutes until golden.", "oven"],
    ["Roast the peppers until blistered.", "oven"],
    // 2. Grill / toast
    ["Grill the skewers until charred.", "grill"],
    ["Broil for 3 minutes.", "grill"],
    ["Toast the cumin seeds in a dry pan.", "grill"],
    ["Char the aubergines over an open flame.", "grill"],
    ["Cook over the barbecue or in a tandoor.", "grill"],
    // 3. Fry / brown
    ["Fry the onions until deep golden.", "pan"],
    ["Sauté the garlic until fragrant.", "pan"],
    ["Saute the shallots gently.", "pan"],
    ["Sear the lamb on high heat.", "pan"],
    ["Brown the chicken pieces.", "pan"],
    ["Do a slow bhuna until the oil separates.", "pan"],
    ["Make the tadka and temper the spices.", "pan"],
    // 4. Blend / grind
    ["Blend until completely smooth.", "blend"],
    ["Purée the soup with a stick blender.", "blend"],
    ["Puree the tomatoes.", "blend"],
    ["Grind the cardamom pods in a mortar.", "blend"],
    ["Pulse in a food processor into a coarse paste.", "blend"],
    // 5. Chop / slice
    ["Chop the onions finely.", "knife"],
    ["Slice the ginger into thin matchsticks.", "knife"],
    ["Dice the potatoes evenly.", "knife"],
    ["Cut the chicken into bite-sized pieces.", "knife"],
    ["Mince the garlic and shred the cabbage.", "knife"],
    // 6. Grate / peel
    ["Grate the nutmeg over the custard.", "grate"],
    ["Peel the mangoes.", "grate"],
    ["Zest one lemon.", "grate"],
    // 7. Knead / roll
    ["Knead the dough for 8 minutes.", "roll"],
    ["Roll out into thin circles.", "roll"],
    ["Shape into flat rounds and stretch gently.", "roll"],
    // 8. Drain / rinse
    ["Drain the chickpeas well.", "drain"],
    ["Strain the stock through a fine sieve.", "drain"],
    ["Rinse and wash the rice three times.", "drain"],
    ["Soak the lentils for 30 minutes.", "drain"],
    // 9. Pour
    ["Pour in the coconut milk.", "pour"],
    ["Add the water and bring up the heat.", "pour"],
    ["Add the milk slowly.", "pour"],
    ["Add the stock to the pot.", "pour"],
    ["Add the cream.", "pour"],
    ["Deglaze with a splash of vinegar.", "pour"],
    // 10. Chill / freeze
    ["Chill for at least an hour.", "fridge"],
    ["Refrigerate overnight.", "fridge"],
    ["Put the tray in the fridge.", "fridge"],
    ["Freeze until firm.", "fridge"],
    // 11. Rest / marinate
    ["Rest the meat for 10 minutes.", "wait"],
    ["Wait until the bubbles settle.", "wait"],
    ["Marinate the chicken for two hours.", "wait"],
    ["Proof until doubled in size.", "wait"],
    ["Let it rise in a warm spot.", "wait"],
    ["Leave to cool completely.", "wait"],
    // 12. Mix / whisk
    ["Mix everything together.", "bowl"],
    ["Stir well so nothing sticks.", "bowl"],
    ["Whisk the eggs and sugar.", "bowl"],
    ["Beat until pale and fluffy.", "bowl"],
    ["Combine the dry spices and fold in the cream.", "bowl"],
    ["Coat the pieces evenly.", "bowl"],
    // 13. Season / garnish
    ["Sprinkle with flaky salt.", "sprinkle"],
    ["Season to taste.", "sprinkle"],
    ["Garnish with fresh mint.", "sprinkle"],
    ["Top with crispy onions.", "sprinkle"],
    ["Scatter the coriander over the dish.", "sprinkle"],
    ["Spread the chutney on the warm bread.", "sprinkle"],
    // 14. Serve
    ["Serve immediately with warm naan.", "plate"],
    ["Plate up while piping hot.", "plate"],
    ["Enjoy right away.", "plate"],
    // 15. Boil / simmer
    ["Boil the potatoes until tender.", "pot"],
    ["Simmer gently for 20 minutes.", "pot"],
    ["Poach the pears in syrup.", "pot"],
    ["Blanch the spinach briefly.", "pot"],
    ["Warm in a heavy saucepan.", "pot"],
  ])("matches %s -> %s", (text, expected) => {
    expect(chooseTechnique(text)).toBe(expected)
  })

  it("falls back to pot (boil/simmer) when no technique words appear", () => {
    expect(chooseTechnique("Check the seasoning and adjust as you like.")).toBe("pot")
    expect(chooseTechnique("")).toBe("pot")
  })

  it("picks the earlier technique in the fixed order when several match", () => {
    // oven (1) beats knife (5) and sprinkle (13)
    expect(chooseTechnique("Chop the garlic, sprinkle with salt and roast for 20 minutes.")).toBe(
      "oven",
    )
    // grill (2) beats pan (3)
    expect(chooseTechnique("Fry the spices, then toast the bread.")).toBe("grill")
    // pan (3) beats bowl (12) and pot (15)
    expect(chooseTechnique("Stir the onions, fry until brown, then simmer.")).toBe("pan")
    // knife (5) beats wait (11)
    expect(chooseTechnique("Rest the dough, then slice into strips.")).toBe("knife")
    // bowl (12) beats plate (14)
    expect(chooseTechnique("Stir gently and serve warm.")).toBe("bowl")
  })

  it("matches case-insensitively and handles common inflections without false positives", () => {
    expect(chooseTechnique("CHOPPING the herbs finely.")).toBe("knife")
    expect(chooseTechnique("Baked until crisp.")).toBe("oven")
    expect(chooseTechnique("Sautéed gently.")).toBe("pan")
    // "chard" should not match "char" (grill); "cutlet" should not match "cut" (knife)
    expect(chooseTechnique("Warm the Swiss chard gently.")).toBe("pot")
    expect(chooseTechnique("Warm the cutlet through.")).toBe("pot")
  })
})
