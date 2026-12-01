import babelTraverse from '@babel/traverse';

const traverse = babelTraverse.default ?? babelTraverse;
const MODULE = /\/src\/ui\/surface\//u;
const ANDROID = /\.android\.tsx?$/u;
const GLASS_NAMES = new Set(['glassEffect', 'GlassView', 'isLiquidGlassAvailable', 'iosMajor']);
const GLASS_STYLES = new Set(['glass', 'glassProminent']);
const CLEAR_BARS = new Set(['contentStyle', 'headerStyle', 'tabBarStyle', 'sceneStyle']);
const COMPARE = new Set(['<', '<=', '>', '>=', '===', '!==', '==', '!=']);
const LIQUID_GLASS = 26;

function platformMember(node, name) {
  return (
    node.type === 'MemberExpression' &&
    node.object.type === 'Identifier' &&
    node.object.name === 'Platform' &&
    (node.computed ? node.property.value === name : node.property.name === name)
  );
}

function androidTest(node) {
  if (node.type === 'LogicalExpression' && node.operator === '&&')
    return androidTest(node.left) || androidTest(node.right);
  if (node.type !== 'BinaryExpression' || node.operator !== '===') return false;
  const sides = [node.left, node.right];
  return (
    sides.some((side) => platformMember(side, 'OS')) &&
    sides.some((side) => side.type === 'StringLiteral' && side.value === 'android')
  );
}

function onlyAndroid(path) {
  return (
    path.findParent((parent) => {
      const { node } = parent;
      if (node.type === 'LogicalExpression' && node.operator === '&&')
        return androidTest(node.left);
      if (node.type !== 'IfStatement' && node.type !== 'ConditionalExpression') return false;
      const inside = path.find(
        (child) => child.parentPath === parent && child.key === 'consequent',
      );
      return inside !== null && androidTest(node.test);
    }) !== null
  );
}

export function mobileSystemSurface(file, ast) {
  const found = [];
  if (MODULE.test(file)) return found;
  const add = (node, text) =>
    found.push({ rule: 'systemSurface', file, line: node.loc.start.line, text });
  traverse(ast, {
    MemberExpression(path) {
      if (!platformMember(path.node, 'Version')) return;
      if (ANDROID.test(file) || onlyAndroid(path)) return;
      add(path.node, 'Platform.Version');
    },
    ObjectPattern(path) {
      const init = path.parent.type === 'VariableDeclarator' ? path.parent.init : undefined;
      if (init?.type !== 'Identifier' || init.name !== 'Platform' || ANDROID.test(file)) return;
      for (const property of path.node.properties)
        if (property.key?.name === 'Version') add(property, 'Platform.Version');
    },
    BinaryExpression(path) {
      const { operator, left, right } = path.node;
      if (!COMPARE.has(operator) || ANDROID.test(file)) return;
      const sides = [left, right];
      if (!sides.some((side) => side.type === 'NumericLiteral' && side.value === LIQUID_GLASS))
        return;
      if (sides.some((side) => /version|major|ios/iu.test(nameOf(side))))
        add(path.node, 'iOS 26 check');
    },
    ImportSpecifier(path) {
      const name = path.node.imported.name ?? path.node.imported.value;
      if (GLASS_NAMES.has(name)) add(path.node, `import ${name}`);
    },
    CallExpression(path) {
      if (!path.get('callee').isIdentifier({ name: 'buttonStyle' })) return;
      path.traverse({
        StringLiteral(text) {
          if (GLASS_STYLES.has(text.node.value))
            add(text.node, `buttonStyle('${text.node.value}')`);
        },
      });
    },
    ObjectProperty(path) {
      const key = path.node.key.name ?? path.node.key.value;
      if (!CLEAR_BARS.has(key)) return;
      path.get('value').traverse({
        StringLiteral(text) {
          if (text.node.value === 'transparent' || text.node.value === 'clear')
            add(text.node, `${key} ${text.node.value}`);
        },
      });
    },
  });
  return found;
}

function nameOf(node) {
  if (node.type === 'Identifier') return node.name;
  if (node.type === 'CallExpression') return nameOf(node.callee);
  if (node.type === 'MemberExpression') return node.property.name ?? '';
  return '';
}
