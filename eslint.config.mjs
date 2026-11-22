import js from "@eslint/js";
import globals from "globals";

const recommended = js.configs.recommended;
const lintedJavaScriptFiles = [
  "src/**/*.js",
  "public/**/*.js",
  "console/**/*.js",
  "scripts/**/*.js",
  "scripts/**/*.mjs",
  "*.config.mjs",
];

const isNonEmptyStaticValue = (node) => {
  if (node?.type === "Literal") {
    return (typeof node.value === "string" && node.value.trim() !== "") || typeof node.value === "number";
  }

  return node?.type === "TemplateLiteral"
    && node.expressions.length === 0
    && node.quasis[0]?.value.cooked?.trim() !== "";
};

const isStyleMember = (node) => node?.type === "MemberExpression"
  && node.computed === false
  && node.property.name === "style";

const inlineMarkupRules = {
  "no-hardcoded-css": {
    meta: {
      type: "suggestion",
      docs: { description: "advierte sobre estilos CSS escritos directamente en JavaScript" },
      schema: [],
      messages: {
        inlineCss: "CSS escrito directamente en JavaScript; mueve la regla a un archivo CSS.",
      },
    },
    create(context) {
      const report = (node) => context.report({ node, messageId: "inlineCss" });
      const containsInlineCssMarkup = (value) => /<style\b|\bstyle\s*=\s*["']/i.test(value);

      return {
        AssignmentExpression(node) {
          if (isStyleMember(node.left.object) && isNonEmptyStaticValue(node.right)) report(node);
        },
        CallExpression(node) {
          const { callee, arguments: args } = node;
          if (
            isStyleMember(callee.object)
            && callee.property.name === "setProperty"
            && isNonEmptyStaticValue(args[1])
          ) {
            report(node);
            return;
          }

          if (
            callee.type === "MemberExpression"
            && callee.property.name === "setAttribute"
            && args[0]?.type === "Literal"
            && args[0].value === "style"
            && isNonEmptyStaticValue(args[1])
          ) {
            report(node);
            return;
          }

          if (
            callee.type === "MemberExpression"
            && callee.object.name === "Object"
            && callee.property.name === "assign"
            && isStyleMember(args[0])
            && args[1]?.type === "ObjectExpression"
            && args[1].properties.some((property) => isNonEmptyStaticValue(property.value))
          ) {
            report(node);
          }
        },
        Literal(node) {
          if (typeof node.value === "string" && containsInlineCssMarkup(node.value)) report(node);
        },
        TemplateLiteral(node) {
          if (node.quasis.some((quasi) => containsInlineCssMarkup(quasi.value.raw))) report(node);
        },
      };
    },
  },
  "no-hardcoded-svg": {
    meta: {
      type: "suggestion",
      docs: { description: "advierte sobre SVG embebido o construido directamente en JavaScript" },
      schema: [],
      messages: {
        inlineSvg: "SVG escrito o construido directamente en JavaScript; usa un archivo SVG o un icono compartido.",
      },
    },
    create(context) {
      const report = (node) => context.report({ node, messageId: "inlineSvg" });
      const containsSvgMarkup = (value) => /<svg(?:\s|>)/i.test(value);

      return {
        Literal(node) {
          if (typeof node.value === "string" && containsSvgMarkup(node.value)) report(node);
        },
        TemplateLiteral(node) {
          if (node.quasis.some((quasi) => containsSvgMarkup(quasi.value.raw))) report(node);
        },
        CallExpression(node) {
          const { callee, arguments: args } = node;
          if (
            callee.type === "MemberExpression"
            && callee.property.name === "createElementNS"
            && args[1]?.type === "Literal"
            && typeof args[1].value === "string"
            && args[1].value.toLowerCase() === "svg"
          ) {
            report(node);
          }
        },
      };
    },
  },
};

export default [
  {
    ignores: [
      "index.html",
      "node_modules/**",
      "output/**",
      "public/vendor/**",
      ".playwright-cli/**",
      ".playwright-mcp/**",
      ".tmp/**",
    ],
  },
  {
    files: lintedJavaScriptFiles,
    plugins: { project: { rules: inlineMarkupRules } },
    rules: {
      "project/no-hardcoded-css": "warn",
      "project/no-hardcoded-svg": "warn",
    },
  },
  {
    files: ["src/**/*.js", "public/**/*.js", "console/**/*.js"],
    ...recommended,
    languageOptions: {
      ...recommended.languageOptions,
      ecmaVersion: "latest",
      sourceType: "module",
      globals: {
        ...globals.browser,
        firebase: "readonly",
      },
    },
  },
  {
    files: ["scripts/**/*.js"],
    ...recommended,
    languageOptions: {
      ...recommended.languageOptions,
      ecmaVersion: "latest",
      sourceType: "commonjs",
      globals: globals.node,
    },
  },
  {
    files: ["scripts/verify-mobile-page.js"],
    languageOptions: {
      globals: globals.browser,
    },
  },
];
