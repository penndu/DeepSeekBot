import babelTraverse from '@babel/traverse';

const traverse = babelTraverse.default ?? babelTraverse;
const MODULE = /\/src\/ui\/surface\//u;
const ANDROID = /\.android\.tsx?$/u;
const IMPORTS = new Set([
  'glassEffect',
  'GlassView',
  'isLiquidGlassAvailable',
  'iosMajor',
  'glassHeader',
  'floatingTabBar',
  'systemSheetBackdrop',
  'navigationSurface',
]);
const GLASS_STYLES = new Set(['glass', 'glassProminent']);
const CLEAR_BARS = new Set(['contentStyle', 'headerStyle', 'tabBarStyle', 'sceneStyle']);
const BARS = /(?:Tabs|Header|Sheet|Modal)$/u;
const CLEAR = new Set(['transparent', 'clear']);
const COMPARE = new Set(['<', '<=', '>', '>=', '===', '!==', '==', '!=']);
const LIQUID_GLASS = 26;

function imported(ast, name) {
  const locals = new Set([name]);
  for (const statement of ast.program.body) {
    if (statement.type !== 'ImportDeclaration') continue;
    for (const specifier of statement.specifiers)
      if (specifier.type === 'ImportSpecifier' && specifier.imported.name === name)
        locals.add(specifier.local.name);
  }
  return locals;
}

function platformMember(node, name, platforms) {
  return (
    node.type === 'MemberExpression' &&
    node.object.type === 'Identifier' &&
    platforms.has(node.object.name) &&
    (node.computed ? node.property.value === name : node.property.name === name)
  );
}

function androidTest(node, platforms) {
  if (node.type === 'LogicalExpression' && node.operator === '&&')
    return androidTest(node.left, platforms) || androidTest(node.right, platforms);
  if (node.type !== 'BinaryExpression' || node.operator !== '===') return false;
  const sides = [node.left, node.right];
  return (
    sides.some((side) => platformMember(side, 'OS', platforms)) &&
    sides.some((side) => side.type === 'StringLiteral' && side.value === 'android')
  );
}

function onlyAndroid(path, platforms) {
  return (
    path.findParent((parent) => {
      const { node } = parent;
      if (node.type === 'LogicalExpression' && node.operator === '&&')
        return androidTest(node.left, platforms);
      if (node.type !== 'IfStatement' && node.type !== 'ConditionalExpression') return false;
      const inside = path.find(
        (child) => child.parentPath === parent && child.key === 'consequent',
      );
      return inside !== null && androidTest(node.test, platforms);
    }) !== null
  );
}

export function mobileSystemSurface(file, ast) {
  const found = [];
  if (MODULE.test(file)) return found;
  const add = (node, text) =>
    found.push({ rule: 'systemSurface', file, line: node.loc.start.line, text });
  const platforms = imported(ast, 'Platform');
  const styles = imported(ast, 'buttonStyle');
  const clear = (path, label, direct) =>
    path.traverse({
      StringLiteral(text) {
        if (!CLEAR.has(text.node.value)) return;
        const property = text.findParent((parent) => parent.isObjectProperty());
        const inside = property !== null && property.findParent((parent) => parent === path);
        const key = inside ? (property.node.key.name ?? property.node.key.value) : undefined;
        if (key === undefined ? direct : key === 'backgroundColor')
          add(text.node, `${label} ${text.node.value}`);
      },
    });
  traverse(ast, {
    MemberExpression(path) {
      if (!platformMember(path.node, 'Version', platforms)) return;
      if (ANDROID.test(file) || onlyAndroid(path, platforms)) return;
      add(path.node, 'Platform.Version');
    },
    ObjectPattern(path) {
      const init = path.parent.type === 'VariableDeclarator' ? path.parent.init : undefined;
      if (init?.type !== 'Identifier' || !platforms.has(init.name) || ANDROID.test(file)) return;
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
      if (IMPORTS.has(name)) add(path.node, `import ${name}`);
    },
    CallExpression(path) {
      if (path.node.callee.type !== 'Identifier' || !styles.has(path.node.callee.name)) return;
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
      clear(path, key, false);
    },
    JSXOpeningElement(path) {
      if (!path.get('name').isJSXIdentifier({ name: 'NativeTabs' })) return;
      const opaque = path.node.attributes.some(
        (attr) => attr.name?.name === 'disableTransparentOnScrollEdge',
      );
      if (!opaque) add(path.node, 'NativeTabs without disableTransparentOnScrollEdge');
    },
    JSXAttribute(path) {
      const name = path.node.name.name;
      if (CLEAR_BARS.has(name)) return clear(path, name, false);
      if (name !== 'backgroundColor') return;
      const tag = path.parent.name;
      const element = tag.type === 'JSXMemberExpression' ? tag.property.name : tag.name;
      if (BARS.test(element)) clear(path, `${element} backgroundColor`, true);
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
