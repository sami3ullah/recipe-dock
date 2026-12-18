import { describe, expect, it } from "vitest"

import {
  createGroup,
  type GroupDetailJson,
  groupOf,
  join,
  joined,
  openGroup,
  post,
} from "./groups.ts"
import { setup } from "./harness.ts"
import { json } from "./recipes.ts"

type Api = ReturnType<typeof setup>

/** A Group made by Aisha that Bilal has joined. */
const family = async (api: Api) => {
  const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
  const bilal = await api.signUpWithGoogle({ name: "Bilal Khan" })
  const group = await createGroup(api, aisha, "Khan family", "Sunday lunches")
  await joined(api, bilal, group.inviteToken)
  return { aisha, bilal, group }
}

describe("Creating a Group", () => {
  it("the creator becomes the Group Admin and its only member", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })

    const res = await api.call("/api/groups", {
      as: aisha,
      method: "POST",
      ...json({ name: "  Khan family ", description: "Sunday lunches" }),
    })

    expect(res.status).toBe(200)
    const group = await res.json<GroupDetailJson>()
    expect(group).toMatchObject({
      name: "Khan family",
      description: "Sunday lunches",
      adminId: aisha,
      members: [{ member: { id: aisha, displayName: "Aisha Khan" } }],
    })
    expect(group.inviteToken.length).toBeGreaterThanOrEqual(20)
  })

  it("needs a name of up to 50 characters and a description of up to 300", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const create = (body: unknown) => post(api, aisha, "/api/groups", body)

    expect((await create({ name: "   ", description: "" })).status).toBe(400)
    expect((await create({ name: "a".repeat(51), description: "" })).status).toBe(400)
    expect((await create({ name: "Khans", description: "a".repeat(301) })).status).toBe(400)
    expect((await create({ name: "a".repeat(50), description: "a".repeat(300) })).status).toBe(200)
  })

  it("names need not be unique", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })

    const first = await createGroup(api, aisha, "Family")
    const second = await createGroup(api, aisha, "Family")

    expect(second.id).not.toBe(first.id)
    const res = await api.call("/api/me/groups", { as: aisha })
    expect(await res.json()).toHaveLength(2)
  })
})

describe("Joining through the invite link", () => {
  it("the join screen shows name, description, Group Admin and member count, even logged out", async () => {
    const api = setup()
    const { group } = await family(api)

    const res = await api.call(`/api/invites/${group.inviteToken}`)

    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({
      groupId: group.id,
      name: "Khan family",
      description: "Sunday lunches",
      admin: { displayName: "Aisha Khan" },
      memberCount: 2,
    })
  })

  it("joining needs a sign-in", async () => {
    const api = setup()
    const { group } = await family(api)

    const res = await api.call(`/api/invites/${group.inviteToken}/join`, { method: "POST" })

    expect(res.status).toBe(401)
  })

  it("every member sees the invite link and the member list, longest-standing first", async () => {
    const api = setup()
    const { aisha, bilal, group } = await family(api)

    const seen = await groupOf(api, bilal, group.id)

    expect(seen.inviteToken).toBe(group.inviteToken)
    expect(seen.members.map(({ member }) => member.id)).toEqual([aisha, bilal])
    expect(seen.members[1]?.member.displayName).toBe("Bilal Khan")
  })

  it("joining twice changes nothing", async () => {
    const api = setup()
    const { bilal, group } = await family(api)

    const again = await joined(api, bilal, group.inviteToken)

    expect(again.members).toHaveLength(2)
  })

  it("a link that never existed leads nowhere", async () => {
    const api = setup()
    const chris = await api.signUpWithGoogle({ name: "Chris" })

    expect((await api.call("/api/invites/not-a-token")).status).toBe(404)
    expect((await join(api, chris, "not-a-token")).status).toBe(404)
  })

  it("a non-member can't open the Group or its Recipes", async () => {
    const api = setup()
    const { group } = await family(api)
    const chris = await api.signUpWithGoogle({ name: "Chris" })

    expect((await openGroup(api, chris, group.id)).status).toBe(404)
    expect((await api.call(`/api/groups/${group.id}/recipes`, { as: chris })).status).toBe(404)
  })

  it("the Groups tab lists the Member's Groups with their member counts", async () => {
    const api = setup()
    const { aisha, bilal, group } = await family(api)

    const res = await api.call("/api/me/groups", { as: bilal })

    expect(await res.json()).toEqual([
      {
        id: group.id,
        name: "Khan family",
        description: "Sunday lunches",
        adminId: aisha,
        memberCount: 2,
        recipeCount: 0,
      },
    ])
  })
})

describe("What only the Group Admin may do", () => {
  it("rename the Group and edit its description", async () => {
    const api = setup()
    const { aisha, bilal, group } = await family(api)
    const update = (as: string, body: unknown) =>
      api.call(`/api/groups/${group.id}`, { as, method: "PATCH", ...json(body) })

    const res = await update(aisha, { name: "The Khans", description: "" })

    expect(res.status).toBe(200)
    expect(await groupOf(api, bilal, group.id)).toMatchObject({
      name: "The Khans",
      description: "",
    })
    expect((await update(bilal, { name: "Bilal's" })).status).toBe(403)
  })

  it("reset the invite link, so the old one stops working", async () => {
    const api = setup()
    const { aisha, bilal, group } = await family(api)
    const chris = await api.signUpWithGoogle({ name: "Chris" })

    expect((await post(api, bilal, `/api/groups/${group.id}/invite/reset`)).status).toBe(403)
    const res = await post(api, aisha, `/api/groups/${group.id}/invite/reset`)

    const reset = await res.json<GroupDetailJson>()
    expect(reset.inviteToken).not.toBe(group.inviteToken)
    expect((await join(api, chris, group.inviteToken)).status).toBe(404)
    expect((await join(api, chris, reset.inviteToken)).status).toBe(200)
  })

  it("remove a member, also resetting the invite link when asked", async () => {
    const api = setup()
    const { aisha, bilal, group } = await family(api)
    const remove = (as: string, who: string, resetInvite: boolean) =>
      post(api, as, `/api/groups/${group.id}/members/${who}/remove`, { resetInvite })

    expect((await remove(bilal, aisha, false)).status).toBe(403)
    expect((await remove(aisha, bilal, true)).status).toBe(204)

    const after = await groupOf(api, aisha, group.id)
    expect(after.members.map(({ member }) => member.id)).toEqual([aisha])
    expect(after.inviteToken).not.toBe(group.inviteToken)
    expect((await openGroup(api, bilal, group.id)).status).toBe(404)
  })

  it("removing a member keeps the invite link when not asked to reset it", async () => {
    const api = setup()
    const { aisha, bilal, group } = await family(api)

    await post(api, aisha, `/api/groups/${group.id}/members/${bilal}/remove`, {
      resetInvite: false,
    })

    expect((await groupOf(api, aisha, group.id)).inviteToken).toBe(group.inviteToken)
    expect((await join(api, bilal, group.inviteToken)).status).toBe(200)
  })

  it('hand the role to another member with "Make admin", becoming a plain member', async () => {
    const api = setup()
    const { aisha, bilal, group } = await family(api)

    const res = await post(api, aisha, `/api/groups/${group.id}/members/${bilal}/make-admin`)

    expect(res.status).toBe(200)
    expect((await res.json<GroupDetailJson>()).adminId).toBe(bilal)
    expect((await post(api, aisha, `/api/groups/${group.id}/invite/reset`)).status).toBe(403)
  })

  it("the role can only go to a member", async () => {
    const api = setup()
    const { aisha, group } = await family(api)
    const chris = await api.signUpWithGoogle({ name: "Chris" })

    const res = await post(api, aisha, `/api/groups/${group.id}/members/${chris}/make-admin`)

    expect(res.status).toBe(422)
  })

  it("delete the Group, only by typing its name", async () => {
    const api = setup()
    const { aisha, bilal, group } = await family(api)
    const remove = (as: string, name: string) =>
      post(api, as, `/api/groups/${group.id}/delete`, { name })

    expect((await remove(bilal, "Khan family")).status).toBe(403)
    expect((await remove(aisha, "Khan")).status).toBe(422)
    expect((await remove(aisha, "Khan family")).status).toBe(204)

    expect((await openGroup(api, aisha, group.id)).status).toBe(404)
    expect((await api.call(`/api/invites/${group.inviteToken}`)).status).toBe(404)
  })
})

describe("Leaving a Group", () => {
  it("a member can leave", async () => {
    const api = setup()
    const { aisha, bilal, group } = await family(api)

    expect((await post(api, bilal, `/api/groups/${group.id}/leave`)).status).toBe(204)

    expect((await groupOf(api, aisha, group.id)).members).toHaveLength(1)
    expect((await openGroup(api, bilal, group.id)).status).toBe(404)
  })

  it("when the Group Admin leaves, the longest-standing member becomes Group Admin", async () => {
    const api = setup()
    const { aisha, bilal, group } = await family(api)
    const chris = await api.signUpWithGoogle({ name: "Chris" })
    await api.clock.adjust("1 hour")
    await joined(api, chris, group.inviteToken)

    await post(api, aisha, `/api/groups/${group.id}/leave`)

    expect((await groupOf(api, chris, group.id)).adminId).toBe(bilal)
  })

  it("the Group is deleted when its last member leaves", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const group = await createGroup(api, aisha)

    await post(api, aisha, `/api/groups/${group.id}/leave`)

    expect((await api.call(`/api/invites/${group.inviteToken}`)).status).toBe(404)
  })
})

/** Runs `make` for 0..n-1 at once. */
const times = <A>(n: number, make: (i: number) => Promise<A>) =>
  Promise.all(Array.from({ length: n }, (_, i) => make(i)))

describe("Group limits", () => {
  it("a Member can be Group Admin of up to 20 Groups", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    await times(20, (i) => createGroup(api, aisha, `Group ${i}`))

    const res = await post(api, aisha, "/api/groups", { name: "One more", description: "" })

    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ limit: "adminOf" })
  })

  it("a Member can be in up to 50 Groups", async () => {
    const api = setup()
    const admins = await times(3, (i) => api.signUpWithGoogle({ name: `Admin ${i}` }))
    const bilal = await api.signUpWithGoogle({ name: "Bilal Khan" })
    const groups = await times(51, (i) =>
      createGroup(api, admins[Math.floor(i / 20)] ?? "", `Group ${i}`),
    )
    await times(50, (i) => joined(api, bilal, groups[i]?.inviteToken ?? ""))

    const res = await join(api, bilal, groups[50]?.inviteToken ?? "")

    expect(res.status).toBe(409)
    expect(await res.json()).toMatchObject({ limit: "groupsPerMember" })
    const create = await post(api, bilal, "/api/groups", { name: "Mine", description: "" })
    expect(create.status).toBe(409)
  })

  it("a Group holds up to 100 members, even when they join at once", async () => {
    const api = setup()
    const aisha = await api.signUpWithGoogle({ name: "Aisha Khan" })
    const group = await createGroup(api, aisha)
    const cousins = await times(101, (i) => api.signUpWithGoogle({ name: `Cousin ${i}` }))

    const statuses = await times(
      101,
      async (i) => (await join(api, cousins[i] ?? "", group.inviteToken)).status,
    )

    expect(statuses.filter((status) => status === 200)).toHaveLength(99)
    expect(statuses.filter((status) => status === 409)).toHaveLength(2)
    expect((await groupOf(api, aisha, group.id)).members).toHaveLength(100)
  })

  it("handing over the Group Admin role is allowed even past the limit", async () => {
    const api = setup()
    const { aisha, bilal, group } = await family(api)
    const other = await api.signUpWithGoogle({ name: "Other" })
    await times(20, (i) => createGroup(api, bilal, `Bilal's ${i}`))

    const res = await post(api, aisha, `/api/groups/${group.id}/members/${bilal}/make-admin`)

    expect(res.status).toBe(200)
    // And the fallback: Bilal, already Group Admin of 21, still takes over when Other leaves.
    const third = await createGroup(api, other, "Other's")
    await joined(api, bilal, third.inviteToken)
    await post(api, other, `/api/groups/${third.id}/leave`)
    expect((await groupOf(api, bilal, third.id)).adminId).toBe(bilal)
  })
})
