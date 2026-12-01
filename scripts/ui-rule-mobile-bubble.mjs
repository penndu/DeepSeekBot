import babelTraverse from '@babel/traverse';

const traverse = babelTraverse.default ?? babelTraverse;
const ROLES = new Set(['accent', 'onAccent', 'surface']);

function accentRole(path) {
  if (path.isStringLiteral()) return path.node.value === 'onAccent';
  if (!path.isMemberExpression() || path.node.computed) return false;
  const role = path.node.property.name;
  const object = path.get('object');
  return (
    ROLES.has(role) &&
    object.isMemberExpression() &&
    !object.node.computed &&
    object.node.property.name === 'color'
  );
}

export function mobileBubbleTone(file, ast) {
  const found = [];
  traverse(ast, {
    ConditionalExpression(conditional) {
      const test = conditional.get('test');
      if (!test.isIdentifier({ name: 'human' })) return;
      const role = [conditional.get('consequent'), conditional.get('alternate')].find(accentRole);
      if (role === undefined) return;
      const accentOnBot =
        role.key === 'alternate' &&
        role.isMemberExpression() &&
        role.node.property.name !== 'surface';
      if (accentOnBot) return;
      found.push({
        rule: 'bubbleTone',
        file,
        line: conditional.node.loc.start.line,
        text: role.isStringLiteral() ? role.node.value : role.node.property.name,
      });
    },
  });
  return found;
}
