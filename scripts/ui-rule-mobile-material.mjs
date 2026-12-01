import babelTraverse from '@babel/traverse';

const traverse = babelTraverse.default ?? babelTraverse;
const COMPOSE = '@expo/ui/jetpack-compose';
const HOST_SOURCES = new Set(['@expo/ui', COMPOSE]);
const DESIGN = /\/src\/ui\/design\//u;
const IOS = /\.ios\.tsx$/u;
const ROLE_HOOKS = new Set(['useMaterialRoles', 'useMaterialColors', 'materialScheme']);

function importOf(path) {
  if (!path?.isIdentifier() && !path?.isJSXIdentifier()) return undefined;
  const binding = path.scope.getBinding(path.node.name)?.path;
  if (!binding?.isImportSpecifier()) return undefined;
  return { name: binding.node.imported.name, source: binding.parent.source.value };
}

function spreadsHostTheme(element) {
  return element.get('attributes').some((attribute) => {
    if (!attribute.isJSXSpreadAttribute()) return false;
    const argument = attribute.get('argument');
    return argument.isCallExpression() && importOf(argument.get('callee'))?.name === 'hostTheme';
  });
}

export function mobileHostTheme(file, ast) {
  const found = [];
  if (IOS.test(file)) return found;
  traverse(ast, {
    JSXOpeningElement(element) {
      const host = importOf(element.get('name'));
      if (host?.name !== 'Host' || !HOST_SOURCES.has(host.source)) return;
      const seeded = element.node.attributes.some(
        (attribute) =>
          attribute.type === 'JSXAttribute' &&
          ['seedColor', 'colorScheme', 'colorOverrides'].includes(attribute.name.name),
      );
      if (!seeded && spreadsHostTheme(element)) return;
      found.push({
        rule: 'hostTheme',
        file,
        line: element.node.loc.start.line,
        text: seeded ? 'Host with its own colours' : 'Host without hostTheme',
      });
    },
  });
  return found;
}

export function mobileMaterialRole(file, ast) {
  const found = [];
  if (DESIGN.test(file)) return found;
  traverse(ast, {
    CallExpression(call) {
      const callee = importOf(call.get('callee'));
      if (callee !== undefined && ROLE_HOOKS.has(callee.name))
        found.push({
          rule: 'materialRole',
          file,
          line: call.node.loc.start.line,
          text: callee.name,
        });
    },
  });
  return found;
}
