import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { materialType } from '../src/ui/design/material-tokens';

const root = fileURLToPath(new URL('..', import.meta.url));

const LEGACY = new Set([
  'app/inbox/[id].tsx',
  'src/ui/approval-view.tsx',
  'src/ui/floating-exit.tsx',
  'src/ui/question-view.tsx',
  'src/ui/request-parts.tsx',
]);

const LITERAL_COLOR =
  /['"`](?:#[0-9a-f]{3,8}|rgba?\(|hsla?\()|[cC]olor\s*:\s*['"`](?!transparent['"`])[a-z]+['"`]/i;
const LITERAL_SCALE =
  /\b(?:fontSize|lineHeight|fontWeight|letterSpacing|gap|rowGap|columnGap|padding\w*|margin\w*|border\w*Radius|borderRadius|border\w*Width)\s*:\s*(?:-?[1-9]|['"`]\d)/;

const TRANSLUCENT_FILL =
  /backgroundColor[^,]*theme\.color\.(?:hover|selected|divider|border|borderStrong|borderField|dangerSoft)\b/;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'design' ? [] : sources(path);
    return /\.tsx?$/.test(name) ? [relative(root, path).replaceAll('\\', '/')] : [];
  });
}

function violations(file: string): string[] {
  return readFileSync(join(root, file), 'utf8')
    .split('\n')
    .flatMap((line, index) =>
      LITERAL_COLOR.test(line) || LITERAL_SCALE.test(line)
        ? [`${file}:${index + 1}: ${line.trim()}`]
        : [],
    );
}

const files = [...sources(join(root, 'app')), ...sources(join(root, 'src/ui'))];
const everyFile = [...sources(join(root, 'app')), ...sources(join(root, 'src'))];

function kotlin(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === 'build' || name === 'node_modules' || name === 'ios') return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return kotlin(path);
    return name.endsWith('.kt') && !path.includes('Test') ? [path] : [];
  });
}

describe('mobile style guard', () => {
  it('keeps app-owned native alerts behind the platform dialog adapter', () => {
    expect(
      files
        .filter((file) => file !== 'src/ui/primitives/app-dialog.ts')
        .filter((file) => /\bAlert\s*\.\s*alert\s*\(/.test(readFileSync(join(root, file), 'utf8'))),
    ).toEqual([]);
  });
  it('keeps loading and pull-to-refresh behind the native loading primitives', () => {
    expect(
      files
        .filter(
          (file) =>
            !/^src\/ui\/primitives\/(?:loading-indicator|pull-to-refresh)(?:\.android)?\.tsx$/.test(
              file,
            ),
        )
        .filter((file) =>
          /<(?:ActivityIndicator|RefreshControl)\b/.test(readFileSync(join(root, file), 'utf8')),
        ),
    ).toEqual([]);
  });
  it('keeps every spring on the motion tokens, in every mobile source folder', () => {
    const inline = /\bwithSpring\([^;]*?\b(?:mass|damping|dampingRatio|stiffness|duration)\s*:/s;
    expect(
      everyFile
        .filter((file) => !file.startsWith('src/ui/design/') && !/\.ios\.tsx?$/.test(file))
        .filter((file) => {
          const source = readFileSync(join(root, file), 'utf8');
          return [...source.matchAll(/\bwithSpring\([^;]*;/gs)].some(([call]) => inline.test(call));
        }),
    ).toEqual([]);
  });
  it('keeps every corner on the radius tokens, in every mobile source folder', () => {
    expect(
      everyFile
        .filter((file) => !file.startsWith('src/ui/design/') && !LEGACY.has(file))
        .filter((file) =>
          /\b(?:border\w*Radius|cornerRadius)\s*:\s*[1-9]|RoundedCorner\(\s*[1-9]/.test(
            readFileSync(join(root, file), 'utf8'),
          ),
        ),
    ).toEqual([]);
  });
  it('keeps corners and springs in local Compose modules on named values', () => {
    expect(
      kotlin(join(root, 'modules'))
        .filter((path) =>
          /RoundedCornerShape\(\s*\d|\bspring\(\s*(?:dampingRatio\s*=\s*)?\d/.test(
            readFileSync(path, 'utf8'),
          ),
        )
        .map((path) => relative(root, path).replaceAll('\\', '/')),
    ).toEqual([]);
  });
  it('keeps Compose typography inside the seven type roles', () => {
    const roles = new Set([...Object.values(materialType), 'titleSmall']);
    expect(
      files.flatMap((file) =>
        [...readFileSync(join(root, file), 'utf8').matchAll(/typography: '(\w+)'/g)]
          .filter(([, name]) => !roles.has(name as never))
          .map(([, name]) => file + ' ' + name),
      ),
    ).toEqual([]);
  });
  it('keeps secondary text off the body role', () => {
    const owned =
      /src\/ui\/(?:chat\/(?:action-card|grant-request-card|conversation-request-card|approval-|question-)|approval-view|question-view|request-parts)/;
    expect(
      files
        .filter((file) => !owned.test(file))
        .filter((file) =>
          [...readFileSync(join(root, file), 'utf8').matchAll(/<Text\b([^<>]*)>/g)].some(
            ([, attributes]) =>
              /\btone="(?:muted|subtle)"/.test(attributes!) && !/\bvariant=/.test(attributes!),
          ),
        ),
    ).toEqual([]);
  });
  it('gives every control the shared press feedback', () => {
    const exempt = new Set([
      'src/ui/primitives/press.tsx',
      'src/ui/shell/activity-feed.tsx',
      'src/ui/approval-view.tsx',
      'src/ui/question-view.tsx',
      'src/ui/request-parts.tsx',
      'src/ui/chat/conversation-row.tsx',
      'src/ui/chat/hidden-chat-row.tsx',
      'src/ui/chat/hidden-chats-entry.tsx',
      'src/ui/chat/message-bubble.tsx',
      'src/ui/chat/action-card.tsx',
      'src/ui/chat/approval-preset-picker.tsx',
      'src/ui/chat/approval-preset-picker.android.tsx',
      'src/ui/chat/question-fields.tsx',
      'src/ui/chat/question-options.tsx',
    ]);
    expect(
      files
        .filter((file) => !/\.(?:ios|web)\.tsx?$/.test(file) && !exempt.has(file))
        .filter((file) =>
          /import \{[^}]*\bPressable\b[^}]*\} from 'react-native'/.test(
            readFileSync(join(root, file), 'utf8'),
          ),
        ),
    ).toEqual([]);
  });
  it('keeps Android sheet headers leading-aligned', () => {
    expect(
      [
        'src/ui/primitives/drawer-header.android.tsx',
        'src/ui/chat/bot-picker-sheet.android.tsx',
      ].filter((file) => /textAlign: 'center'/.test(readFileSync(join(root, file), 'utf8'))),
    ).toEqual([]);
  });
  it('builds every Android menu row in the shared native menu', () => {
    expect(
      files
        .filter((file) => file !== 'src/ui/primitives/material-menu.android.tsx')
        .filter((file) =>
          /<(?:DropdownMenu|DropdownMenuPopup|DropdownMenuItem|SelectableDropdownMenuItem|DropdownMenuGroup)\b/.test(
            readFileSync(join(root, file), 'utf8'),
          ),
        ),
    ).toEqual([]);
  });
  it('keeps short notices on the native snackbar, never an Android toast', () => {
    expect(
      files.filter((file) => /\bToastAndroid\b/.test(readFileSync(join(root, file), 'utf8'))),
    ).toEqual([]);
    expect(
      files
        .filter((file) => !/^src\/ui\/primitives\/native-snackbar\.android\.tsx$/.test(file))
        .filter((file) => /<Snackbar(?:Host)?\b/.test(readFileSync(join(root, file), 'utf8'))),
    ).toEqual([]);
  });
  it('keeps colour, type, spacing, radius and edge values on the design tokens', () => {
    expect(files.filter((file) => !LEGACY.has(file)).flatMap(violations)).toEqual([]);
  });

  it('paints fills from opaque layer states, never a translucent role', () => {
    expect(
      files.flatMap((file) =>
        readFileSync(join(root, file), 'utf8')
          .split('\n')
          .flatMap((line, index) =>
            TRANSLUCENT_FILL.test(line) ? [`${file}:${index + 1}: ${line.trim()}`] : [],
          ),
      ),
    ).toEqual([]);
  });

  it('drops a legacy file from the list once it is on the tokens', () => {
    expect(
      [...LEGACY].filter((file) => !files.includes(file) || violations(file).length === 0),
    ).toEqual([]);
  });
});
