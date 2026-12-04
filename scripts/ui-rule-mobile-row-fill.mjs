import babelTraverse from '@babel/traverse';

const traverse = babelTraverse.default ?? babelTraverse;

function key(property) {
  if (!property.isObjectProperty() || property.node.computed) return undefined;
  const name = property.get('key');
  if (name.isIdentifier()) return name.node.name;
  return name.isStringLiteral() ? name.node.value : undefined;
}

function styleObjects(path) {
  if (!path?.node) return [];
  if (path.isObjectExpression()) return [path];
  if (path.isArrayExpression()) return path.get('elements').flatMap(styleObjects);
  if (path.isConditionalExpression())
    return [...styleObjects(path.get('consequent')), ...styleObjects(path.get('alternate'))];
  if (path.isLogicalExpression()) return styleObjects(path.get('right'));
  if (path.isArrowFunctionExpression()) return styleObjects(path.get('body'));
  if (path.isIdentifier()) {
    const binding = path.scope.getBinding(path.node.name);
    const init = binding?.path.isVariableDeclarator() ? binding.path.get('init') : undefined;
    return init ? styleObjects(init) : [];
  }
  return [];
}

function styleOf(element) {
  const attribute = element
    .get('openingElement.attributes')
    .find((attr) => attr.isJSXAttribute() && attr.node.name.name === 'style');
  const value = attribute?.get('value');
  return value?.isJSXExpressionContainer() ? styleObjects(value.get('expression')) : [];
}

function says(value, text) {
  if (value.isStringLiteral()) return value.node.value === text;
  if (value.isConditionalExpression())
    return says(value.get('consequent'), text) || says(value.get('alternate'), text);
  return false;
}

function isRow(element) {
  return styleOf(element).some((object) =>
    object
      .get('properties')
      .some((property) => key(property) === 'flexDirection' && says(property.get('value'), 'row')),
  );
}

function stuckFill(object) {
  const properties = object.get('properties');
  const shrinks = (property) =>
    key(property) === 'flexShrink' ||
    (property.isSpreadElement() && property.get('argument').isIdentifier({ name: 'rowFill' }));
  if (properties.some(shrinks)) return undefined;
  return properties.find((property) => {
    if (key(property) !== 'flex') return false;
    const value = property.get('value');
    return value.isNumericLiteral() && value.node.value > 0;
  });
}

function rendered(path) {
  if (!path?.node) return [];
  if (path.isJSXElement()) return [path];
  if (path.isJSXFragment()) return path.get('children').flatMap(rendered);
  if (path.isJSXExpressionContainer()) return rendered(path.get('expression'));
  if (path.isParenthesizedExpression()) return rendered(path.get('expression'));
  if (path.isConditionalExpression())
    return [...rendered(path.get('consequent')), ...rendered(path.get('alternate'))];
  if (path.isLogicalExpression()) return rendered(path.get('right'));
  if (path.isArrowFunctionExpression()) {
    const body = path.get('body');
    if (!body.isBlockStatement()) return rendered(body);
    return body
      .get('body')
      .filter((statement) => statement.isReturnStatement())
      .flatMap((statement) => rendered(statement.get('argument')));
  }
  if (path.isCallExpression()) return path.get('arguments').flatMap(rendered);
  return [];
}

export function mobileRowFill(file, ast) {
  const found = [];
  const seen = new Set();
  const report = (flex) => {
    if (seen.has(flex.node)) return;
    seen.add(flex.node);
    found.push({ rule: 'rowFill', file, line: flex.node.loc.start.line, text: 'flex' });
  };
  traverse(ast, {
    ObjectExpression(object) {
      const flex = stuckFill(object);
      if (flex && object.get('properties').some((property) => key(property) === 'minWidth'))
        report(flex);
    },
    JSXElement(element) {
      if (!isRow(element)) return;
      for (const child of element.get('children').flatMap(rendered)) {
        for (const object of styleOf(child)) {
          const flex = stuckFill(object);
          if (flex) report(flex);
        }
      }
    },
  });
  return found;
}
