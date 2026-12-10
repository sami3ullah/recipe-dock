/**
 * Search use cases: single FTS5 search over Published Recipes the Member can
 * see, plus live suggestions for the search screen and desktop dropdown.
 */
import { Effect, Option } from "effect"
import * as Schema from "effect/Schema"

import type { GroupId } from "./group.ts"
import { GroupNotAvailable } from "./group.ts"
import type { MemberId } from "./member.ts"
import { MemberProfile } from "./member.ts"
import { GroupStore, MemberStore, RecipeStore } from "./ports.ts"
import { RecipeSummary } from "./recipe.ts"
import type { TotalTimeRange } from "./recipe-total-time.ts"
import { searchTerms } from "./search-query.ts"

const SEARCH_PAGE = 30

/** One matching Recipe with its author, for search results and suggestions. */
export const SearchResult = Schema.Struct({
  recipe: RecipeSummary,
  author: MemberProfile,
})
export type SearchResult = typeof SearchResult.Type

/** One page of search results, ranked own > Group > Public, title matches first, then newest. */
export const SearchPage = Schema.Struct({
  recipes: Schema.Array(SearchResult),
  totalCount: Schema.Int,
  nextCursor: Schema.NullOr(Schema.String),
})
export type SearchPage = typeof SearchPage.Type

/** Live suggestions while typing in the search screen or desktop dropdown. */
export const SearchSuggestions = Schema.Struct({
  count: Schema.Int,
  recipes: Schema.Array(SearchResult),
  tags: Schema.Array(Schema.String),
  ingredients: Schema.Array(Schema.String),
  people: Schema.Array(MemberProfile),
})
export type SearchSuggestions = typeof SearchSuggestions.Type

const requireGroupMember = Effect.fn(function* (member: MemberId, groupId: GroupId) {
  const groups = yield* GroupStore
  const found = yield* groups.find(groupId)
  if (Option.isNone(found)) yield* new GroupNotAvailable()
  const members = yield* groups.members(groupId)
  if (!members.some(({ memberId }) => memberId === member)) yield* new GroupNotAvailable()
})

const withAuthors = Effect.fn(function* (recipes: ReadonlyArray<RecipeSummary>) {
  if (recipes.length === 0) return [] as ReadonlyArray<SearchResult>
  const authors = yield* (yield* MemberStore).profiles([
    ...new Set(recipes.map(({ ownerId }) => ownerId)),
  ])
  const byId = new Map(authors.map((author) => [author.id, author]))
  return recipes.flatMap((recipe) => {
    const author = byId.get(recipe.ownerId)
    return author === undefined ? [] : [{ recipe, author }]
  })
})

/**
 * Searches Published Recipes `member` can see, optionally scoped to `groupId`
 * and narrowed by `totalTime`. Drafts and Step text are never searched.
 */
export const searchRecipes = Effect.fn("searchRecipes")(function* (
  member: MemberId,
  options: {
    readonly query: string
    readonly groupId: GroupId | null
    readonly totalTime: TotalTimeRange | null
    readonly cursor: string | null
  },
) {
  if (options.groupId !== null) yield* requireGroupMember(member, options.groupId)
  if (searchTerms(options.query).length === 0) {
    return { recipes: [], totalCount: 0, nextCursor: null } satisfies SearchPage
  }
  const page = yield* (yield* RecipeStore).search(member, { ...options, limit: SEARCH_PAGE })
  return {
    recipes: yield* withAuthors(page.recipes),
    totalCount: page.totalCount,
    nextCursor: page.nextCursor,
  } satisfies SearchPage
})

/**
 * Live suggestions for `query`: total match count plus suggested Recipes,
 * Tags, Ingredients and people within the Member's visible scope.
 */
export const searchSuggestions = Effect.fn("searchSuggestions")(function* (
  member: MemberId,
  options: {
    readonly query: string
    readonly groupId: GroupId | null
    readonly totalTime: TotalTimeRange | null
  },
) {
  if (options.groupId !== null) yield* requireGroupMember(member, options.groupId)
  if (searchTerms(options.query).length === 0) {
    return {
      count: 0,
      recipes: [],
      tags: [],
      ingredients: [],
      people: [],
    } satisfies SearchSuggestions
  }
  const found = yield* (yield* RecipeStore).searchSuggestions(member, options)
  const memberIds = [
    ...new Set([...found.recipes.map(({ ownerId }) => ownerId), ...found.peopleIds]),
  ]
  const profiles = memberIds.length === 0 ? [] : yield* (yield* MemberStore).profiles(memberIds)
  const byId = new Map(profiles.map((profile) => [profile.id, profile]))
  return {
    count: found.count,
    recipes: found.recipes.flatMap((recipe) => {
      const author = byId.get(recipe.ownerId)
      return author === undefined ? [] : [{ recipe, author }]
    }),
    tags: found.tags,
    ingredients: found.ingredients,
    people: found.peopleIds.flatMap((id) => {
      const profile = byId.get(id)
      return profile === undefined ? [] : [profile]
    }),
  } satisfies SearchSuggestions
})
