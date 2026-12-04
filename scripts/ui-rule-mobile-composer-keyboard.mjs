import babelTraverse from '@babel/traverse';

const traverse = babelTraverse.default ?? babelTraverse;
const LIST = /\/primitives\/chat-list$/u;
const COMPOSER = /\/composer$/u;
const FRAMES = new Set(['ChatTimelineFrame', 'KeyboardChatFrame']);

function importOf(path) {
  const binding = path.scope.getBinding(path.node.name)?.path;
  if (!binding?.isImportSpecifier()) return undefined;
  return { name: binding.node.imported.name, source: binding.parent.source.value };
}

function insideTimelineList(element) {
  let path = element.parentPath;
  while (path) {
    if (path.isJSXAttribute() && path.node.name.name === 'list') {
      const owner = path.parentPath;
      if (owner.isJSXOpeningElement() && owner.node.name.name === 'ChatKeyboardTimeline')
        return true;
    }
    path = path.parentPath;
  }
  return false;
}

export function mobileComposerKeyboard(file, ast) {
  const found = [];
  const composers = [];
  let framed = false;
  traverse(ast, {
    JSXOpeningElement(element) {
      const name = element.get('name');
      if (!name.isJSXIdentifier()) return;
      if (FRAMES.has(name.node.name)) framed = true;
      const imported = importOf(name);
      if (imported === undefined) return;
      if (
        imported.name === 'ChatList' &&
        LIST.test(imported.source) &&
        !insideTimelineList(element)
      )
        found.push({
          rule: 'composerKeyboard',
          file,
          line: element.node.loc.start.line,
          text: 'ChatList',
        });
      if (imported.name === 'Composer' && COMPOSER.test(imported.source))
        composers.push(element.node.loc.start.line);
    },
  });
  if (!framed)
    for (const line of composers)
      found.push({ rule: 'composerKeyboard', file, line, text: 'Composer' });
  return found;
}
