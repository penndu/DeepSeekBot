import babelTraverse from '@babel/traverse';

const traverse = babelTraverse.default ?? babelTraverse;
const COMPOSE = '@expo/ui/jetpack-compose';
const PRIMITIVE = /\/primitives\/loading-indicator(?:\.\w+)?\.tsx$/u;
const PULL = /\/primitives\/pull-to-refresh(?:\.\w+)?\.tsx$/u;
const CIRCULAR = new Set(['CircularProgressIndicator', 'CircularWavyProgressIndicator']);

function importOf(path) {
  const binding = path.scope.getBinding(path.node.name)?.path;
  if (!binding?.isImportSpecifier()) return undefined;
  return { name: binding.node.imported.name, source: binding.parent.source.value };
}

function spinner(element, file) {
  const name = element.get('name');
  if (!name.isJSXIdentifier()) return undefined;
  const imported = importOf(name);
  if (imported === undefined) return undefined;
  if (imported.source === 'react-native') {
    if (imported.name === 'ActivityIndicator' && !PRIMITIVE.test(file)) return imported.name;
    if (imported.name === 'RefreshControl' && !PULL.test(file)) return imported.name;
    return undefined;
  }
  if (imported.source !== COMPOSE || !CIRCULAR.has(imported.name)) return undefined;
  const measured = element.node.attributes.some(
    (attribute) => attribute.type === 'JSXAttribute' && attribute.name.name === 'progress',
  );
  return measured ? undefined : imported.name;
}

export function mobileLoadingIndicator(file, ast) {
  const found = [];
  traverse(ast, {
    JSXOpeningElement(element) {
      const text = spinner(element, file);
      if (text !== undefined)
        found.push({ rule: 'loadingIndicator', file, line: element.node.loc.start.line, text });
    },
  });
  return found;
}
