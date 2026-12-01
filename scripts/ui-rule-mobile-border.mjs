import babelTraverse from '@babel/traverse';

const traverse = babelTraverse.default ?? babelTraverse;
const IOS = /\.ios\.tsx?$/u;
const TOKENS = /\/src\/ui\/design\//u;
const CONTROLS = new Set([
  'apps/mobile/src/ui/account/sign-in-brand-button.tsx',
  'apps/mobile/src/ui/chat/question-fields.android.tsx',
  'apps/mobile/src/ui/chat/question-fields.tsx',
  'apps/mobile/src/ui/chat/question-options.tsx',
  'apps/mobile/src/ui/primitives/text-field.tsx',
]);

function hairline(node) {
  if (node.type === 'NumericLiteral') return node.value > 0 && node.value <= 1;
  if (node.type === 'ConditionalExpression')
    return hairline(node.consequent) || hairline(node.alternate);
  return (
    node.type === 'MemberExpression' &&
    !node.computed &&
    ((node.object.name === 'edge' && node.property.name === 'hairline') ||
      (node.object.name === 'StyleSheet' && node.property.name === 'hairlineWidth'))
  );
}

export function mobileSurfaceBorder(file, ast) {
  const found = [];
  if (IOS.test(file) || TOKENS.test(file) || CONTROLS.has(file)) return found;
  const add = (node, text) =>
    found.push({ rule: 'surfaceBorder', file, line: node.loc.start.line, text });
  traverse(ast, {
    ObjectProperty({ node }) {
      const key = node.key.name ?? node.key.value;
      if (key === 'borderWidth' && hairline(node.value)) add(node, 'borderWidth');
    },
    JSXOpeningElement({ node }) {
      if (node.name.name === 'OutlinedButton' || node.name.name === 'OutlinedIconButton')
        add(node, node.name.name);
    },
    JSXAttribute({ node }) {
      if (node.name.name === 'variant' && node.value?.value === 'outlined') add(node, 'outlined');
    },
    CallExpression({ node }) {
      if (node.callee.name === 'border' && node.arguments[0] && hairline(node.arguments[0]))
        add(node, 'border');
    },
  });
  return found;
}
