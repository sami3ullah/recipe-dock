const GLOBAL_TARGETS = new Set(["window", "document", "globalThis"])
const KEY_EVENTS = new Set(["keydown", "keyup", "keypress"])
const HAND_ROLLED_ROLES = new Set([
  "menu",
  "menuitem",
  "dialog",
  "listbox",
  "tablist",
  "tab",
  "tabpanel",
])
const SETTER_RE = /^set[A-Z]/
const BUILTIN_SETTERS = new Set(["setTimeout", "setInterval", "setImmediate"])
const isStateSetterName = (name) => SETTER_RE.test(name) && !BUILTIN_SETTERS.has(name)
const URL_SIDE_EFFECTS = new Set(["createObjectURL", "revokeObjectURL"])
const STORAGE_OBJECTS = new Set(["localStorage", "sessionStorage"])
const STORAGE_MUTATIONS = new Set(["setItem", "removeItem", "clear"])
const FUNCTION_NODE_TYPES = new Set([
  "ArrowFunctionExpression",
  "FunctionExpression",
  "FunctionDeclaration",
])

const getStaticString = (node) => {
  if (!node) return null
  if (node.type === "Literal" && typeof node.value === "string") return node.value
  if (
    node.type === "TemplateLiteral" &&
    node.expressions.length === 0 &&
    node.quasis.length === 1
  ) {
    return node.quasis[0].value.cooked ?? node.quasis[0].value.raw
  }
  if (node.type === "JSXExpressionContainer") return getStaticString(node.expression)
  return null
}

const containsSrOnly = (node) => {
  if (!node) return false
  if (node.type === "Literal" && typeof node.value === "string")
    return /\bsr-only\b/.test(node.value)
  if (node.type === "TemplateLiteral")
    return node.quasis.some((q) => /\bsr-only\b/.test(q.value.raw))
  if (node.type === "JSXExpressionContainer") return containsSrOnly(node.expression)
  if (node.type === "CallExpression") return node.arguments.some(containsSrOnly)
  if (node.type === "ConditionalExpression")
    return containsSrOnly(node.consequent) || containsSrOnly(node.alternate)
  if (node.type === "LogicalExpression")
    return containsSrOnly(node.left) || containsSrOnly(node.right)
  if (node.type === "ArrayExpression") return node.elements.some(containsSrOnly)
  return false
}

const isNegativeOneAttr = (attr) => {
  if (!attr || !attr.value) return false
  if (attr.value.type === "Literal") {
    return attr.value.value === -1 || attr.value.value === "-1"
  }
  if (attr.value.type === "JSXExpressionContainer") {
    const expr = attr.value.expression
    if (expr.type === "Literal") return expr.value === -1 || expr.value === "-1"
    if (
      expr.type === "UnaryExpression" &&
      expr.operator === "-" &&
      expr.argument.type === "Literal" &&
      expr.argument.value === 1
    ) {
      return true
    }
  }
  return false
}

const isAriaHiddenTrue = (attr) => {
  if (!attr) return false
  if (attr.value === null) return true
  if (attr.value.type === "Literal") return attr.value.value === "true" || attr.value.value === true
  if (attr.value.type === "JSXExpressionContainer") {
    const expr = attr.value.expression
    return expr.type === "Literal" && (expr.value === true || expr.value === "true")
  }
  return false
}

const unwrapWindow = (node) => {
  if (
    node &&
    node.type === "MemberExpression" &&
    !node.computed &&
    node.object.type === "Identifier" &&
    (node.object.name === "window" || node.object.name === "globalThis") &&
    node.property.type === "Identifier"
  ) {
    return node.property.name
  }
  if (node && node.type === "Identifier") return node.name
  return null
}

const describeForbiddenUpdaterCall = (callNode) => {
  const { callee } = callNode
  if (callee.type === "Identifier") {
    if (isStateSetterName(callee.name)) return `${callee.name}(...)`
    if (callee.name === "navigate") return "navigate(...)"
    return null
  }
  if (
    callee.type === "MemberExpression" &&
    !callee.computed &&
    callee.property.type === "Identifier"
  ) {
    const prop = callee.property.name
    const objName = unwrapWindow(callee.object)
    if (objName === "URL" && URL_SIDE_EFFECTS.has(prop)) return `URL.${prop}(...)`
    if (objName === "history") return `history.${prop}(...)`
    if (objName !== null && STORAGE_OBJECTS.has(objName) && STORAGE_MUTATIONS.has(prop)) {
      return `${objName}.${prop}(...)`
    }
  }
  return null
}

const walkAst = (node, visit, isRoot = true) => {
  if (!node || typeof node !== "object") return
  if (!isRoot && FUNCTION_NODE_TYPES.has(node.type)) return
  visit(node)
  for (const key of Object.keys(node)) {
    if (key === "parent") continue
    const val = node[key]
    if (Array.isArray(val)) {
      for (const item of val) walkAst(item, visit, false)
    } else if (val && typeof val === "object" && typeof val.type === "string") {
      walkAst(val, visit, false)
    }
  }
}

export const noGlobalKeyListener = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow global window/document keydown/keyup/keypress listeners",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (
          node.callee.type !== "MemberExpression" ||
          node.callee.computed ||
          node.callee.property.type !== "Identifier" ||
          node.callee.property.name !== "addEventListener" ||
          node.callee.object.type !== "Identifier" ||
          !GLOBAL_TARGETS.has(node.callee.object.name)
        ) {
          return
        }
        const eventName = getStaticString(node.arguments[0])
        if (eventName !== null && KEY_EVENTS.has(eventName)) {
          context.report({
            node,
            message: `Avoid global ${node.callee.object.name}.addEventListener("${eventName}", ...). Use @recipe-dock/ui Popover/Sheet or an element onKeyDown handler.`,
          })
        }
      },
    }
  },
}

export const noHandRolledAriaWidget = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow hand-rolled ARIA overlay/widget roles in JSX outside packages/ui",
    },
  },
  create(context) {
    return {
      JSXAttribute(node) {
        if (node.name.type !== "JSXIdentifier" || node.name.name !== "role") return
        const role = getStaticString(node.value)
        if (role !== null && HAND_ROLLED_ROLES.has(role)) {
          context.report({
            node,
            message: `Avoid hand-rolled role="${role}" in JSX. Use @recipe-dock/ui primitives instead.`,
          })
        }
      },
    }
  },
}

export const pureStateUpdater = {
  meta: {
    type: "problem",
    docs: {
      description: "Disallow side-effect calls inside React state updater functions",
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (node.callee.type !== "Identifier" || !isStateSetterName(node.callee.name)) return
        const updater = node.arguments[0]
        if (
          !updater ||
          (updater.type !== "ArrowFunctionExpression" && updater.type !== "FunctionExpression")
        ) {
          return
        }
        const setterName = node.callee.name
        walkAst(updater.body, (child) => {
          if (child.type !== "CallExpression") return
          const effect = describeForbiddenUpdaterCall(child)
          if (effect !== null) {
            context.report({
              node: child,
              message: `State updater passed to ${setterName}(...) must be pure; avoid calling ${effect} inside it (React 19 StrictMode invokes updaters twice).`,
            })
          }
        })
      },
    }
  },
}

export const srOnlyFileInputA11y = {
  meta: {
    type: "problem",
    docs: {
      description:
        'Require tabIndex={-1} and aria-hidden="true" on visually hidden sr-only file inputs',
    },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type !== "JSXIdentifier" || node.name.name !== "input") return
        const attrs = new Map()
        for (const attr of node.attributes) {
          if (attr.type === "JSXAttribute" && attr.name.type === "JSXIdentifier") {
            attrs.set(attr.name.name, attr)
          }
        }
        if (getStaticString(attrs.get("type")?.value) !== "file") return
        if (!containsSrOnly(attrs.get("className")?.value)) return
        if (
          !isNegativeOneAttr(attrs.get("tabIndex")) ||
          !isAriaHiddenTrue(attrs.get("aria-hidden"))
        ) {
          context.report({
            node,
            message:
              'Visually hidden <input type="file" className="...sr-only..."> must include tabIndex={-1} and aria-hidden="true" to avoid phantom keyboard tab stops.',
          })
        }
      },
    }
  },
}
