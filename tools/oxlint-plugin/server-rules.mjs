const hasConcurrencyOption = (arg) => {
  if (!arg) return false
  if (arg.type !== "ObjectExpression") return true
  return arg.properties.some(
    (prop) =>
      prop.type === "SpreadElement" ||
      (prop.type === "Property" &&
        !prop.computed &&
        ((prop.key.type === "Identifier" && prop.key.name === "concurrency") ||
          (prop.key.type === "Literal" && prop.key.value === "concurrency"))),
  )
}

export const requireEffectAllConcurrency = {
  meta: {
    type: "problem",
    docs: {
      description: "Require explicit concurrency option on Effect.all() in packages/server/src",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (
          node.callee.type !== "MemberExpression" ||
          node.callee.computed ||
          node.callee.object.type !== "Identifier" ||
          node.callee.object.name !== "Effect" ||
          node.callee.property.type !== "Identifier" ||
          node.callee.property.name !== "all"
        ) {
          return
        }
        if (node.arguments.length < 2 || !hasConcurrencyOption(node.arguments[1])) {
          context.report({
            node,
            message:
              'Effect.all() in packages/server/src must specify an explicit `concurrency` option (e.g. { concurrency: "unbounded" } or { concurrency: 1 }) to avoid accidental sequential D1 round-trips.',
          })
        }
      },
    }
  },
}
