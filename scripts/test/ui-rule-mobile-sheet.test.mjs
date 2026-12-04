import { describe, expect, it } from 'vitest';
import { parseSource } from '../check-ui-rules.mjs';
import {
  mobileAndroidSheetClose,
  mobileSheetChoice,
  mobileSheetSurface,
} from '../ui-rule-mobile-sheet.mjs';

const file = 'apps/mobile/src/ui/chat/example-sheet.tsx';
const check = (source, path = file) =>
  mobileSheetSurface(path, parseSource(source, path)).map(({ rule, text, line }) => [
    rule,
    text,
    line,
  ]);

describe('mobile sheet surface', () => {
  it('rejects a hand-coloured sheet, page layers and a bare DrawerHeader', () => {
    expect(
      check(`
        export function Example({ visible }) {
          return (
            <Sheet visible={visible} label="x" onClose={close}>
              <View style={{ backgroundColor: theme.color.surface }}>
                <DrawerHeader title="x" onClose={close} />
                <Button label="x" on="canvas" onPress={close} />
                <View style={{ backgroundColor: pressed ? theme.layer.canvas.pressed : '#ffffff' }} />
              </View>
            </Sheet>
          );
        }
      `),
    ).toEqual([
      ['sheetSurface', 'backgroundColor: theme.color.surface', 5],
      ['sheetHeader', 'DrawerHeader', 6],
      ['sheetSurface', 'on="canvas"', 7],
      ['sheetSurface', 'backgroundColor: theme.layer.canvas.pressed', 8],
    ]);
  });

  it('follows same-file wrappers and content into the sheet', () => {
    expect(
      check(`
        function Surface({ children }) {
          return <Modal visible presentationStyle="pageSheet" backdropColor="transparent">{children}</Modal>;
        }
        function Content() {
          return <View style={{ backgroundColor: theme.layer.sheet.fill }} />;
        }
        export function Example() {
          return <Surface><Content /></Surface>;
        }
      `),
    ).toEqual([['sheetSurface', 'backgroundColor: theme.layer.sheet.fill', 6]]);
  });

  it('checks native sheet colours and the whole route that returns a sheet', () => {
    expect(
      check(`
        export default function Route({ missing }) {
          if (missing) return <View style={{ backgroundColor: theme.color.base }} />;
          return (
            <SheetScreen>
              <ModalBottomSheet containerColor={theme.layer.canvas.fill} />
              <Group modifiers={[presentationBackground(theme.color.surface)]} />
              <Group modifiers={[presentationBackground(theme.overlay.fill)]} />
            </SheetScreen>
          );
        }
      `),
    ).toEqual([
      ['sheetSurface', 'backgroundColor: theme.color.base', 3],
      ['sheetSurface', 'ModalBottomSheet containerColor', 6],
      ['sheetSurface', 'presentationBackground: theme.color.surface', 7],
      ['sheetSurface', 'presentationBackground: theme.overlay.fill', 8],
    ]);
  });

  it('accepts the sheet tokens and leaves pages alone', () => {
    expect(
      check(`
        export function Page() {
          return <View style={{ backgroundColor: theme.color.base }}><Button on="canvas" /></View>;
        }
        export function Example() {
          return (
            <Sheet visible label="x" onClose={close}>
              <SheetHeader title="x" onClose={close} trailing={<SheetSaveButton />} />
              <View style={{ backgroundColor: Platform.OS === 'android' ? theme.overlay.fill : 'transparent' }}>
                <View style={{ backgroundColor: theme.layer[SHEET_GROUP].fill }} />
                <View style={{ backgroundColor: selected ? theme.layer.raised.selected : 'transparent' }} />
                <Button label="x" on="sheet" onPress={close} />
                <Toggle on={SHEET_GROUP} />
              </View>
            </Sheet>
          );
        }
      `),
    ).toEqual([]);
  });

  it('keeps the Material container on every ModalBottomSheet', () => {
    expect(
      check(`
        export function Example() {
          return (
            <ModalBottomSheet containerColor={theme.overlay.fill} contentColor={theme.color.fg}>
              <Card containerColor={theme.overlay.fill} />
            </ModalBottomSheet>
          );
        }
      `),
    ).toEqual([
      ['sheetSurface', 'ModalBottomSheet containerColor', 4],
      ['sheetSurface', 'ModalBottomSheet contentColor', 4],
      ['sheetSurface', 'containerColor: theme.overlay.fill', 5],
    ]);
  });

  it('rejects a page sheet Modal that keeps the React Native white backdrop', () => {
    const source = `
      export function Frame({ children }) {
        return (
          <>
            <Modal visible presentationStyle="pageSheet">{children}</Modal>
            <Modal visible presentationStyle="formSheet" backdropColor={theme.color.base} />
            <Modal visible presentationStyle="pageSheet" backdropColor={sheetFill('sheetModal')} />
            <Modal visible presentationStyle="overFullScreen" />
            <Modal visible presentationStyle="pageSheet" transparent={false} />
            <Modal visible presentationStyle="pageSheet" transparent />
          </>
        );
      }
    `;
    expect(check(source)).toEqual([
      ['sheetSurface', 'Modal pageSheet without backdropColor', 5],
      ['sheetSurface', 'Modal pageSheet without backdropColor', 9],
      ['sheetSurface', 'backdropColor: theme.color.base', 6],
    ]);
    expect(check(source, 'apps/mobile/src/ui/chat/sheet-frame.ios.tsx')).toEqual([
      ['sheetSurface', 'Modal pageSheet without backdropColor', 5],
      ['sheetSurface', 'Modal pageSheet without backdropColor', 9],
    ]);
  });

  it('allows the overlay fill only where a Platform.OS check picks it', () => {
    expect(
      check(`
        export function Flow() {
          return (
            <SheetScreen>
              <Frame backgroundColor={theme.overlay.fill} />
              <Stack screenOptions={{ contentStyle: { backgroundColor: theme.overlay.fill } }} />
              <View style={{ backgroundColor: Platform.OS === 'ios' ? 'transparent' : theme.overlay.fill }} />
              <View style={{ backgroundColor: system ? 'transparent' : theme.overlay.fill }} />
            </SheetScreen>
          );
        }
      `),
    ).toEqual([
      ['sheetSurface', 'backgroundColor: theme.overlay.fill', 5],
      ['sheetSurface', 'backgroundColor: theme.overlay.fill', 6],
      ['sheetSurface', 'backgroundColor: theme.overlay.fill', 8],
    ]);
  });

  it('allows the overlay fill only on a branch that cannot run on iOS', () => {
    expect(
      check(`
        export function Flow() {
          return (
            <SheetScreen>
              <View style={{ backgroundColor: Platform.OS === 'ios' ? theme.overlay.fill : 'transparent' }} />
              <View style={{ backgroundColor: 'ios' === Platform.OS ? theme.overlay.fill : 'transparent' }} />
              <View style={{ backgroundColor: Platform.OS !== 'android' ? theme.overlay.fill : 'transparent' }} />
              <View style={{ backgroundColor: Platform.select({ ios: theme.overlay.fill, android: 'transparent' }) }} />
              <View style={{ backgroundColor: Platform.select({ default: theme.overlay.fill }) }} />
              <View style={{ backgroundColor: Platform.OS === 'android' ? theme.overlay.fill : 'transparent' }} />
              <View style={{ backgroundColor: 'ios' !== Platform.OS ? theme.overlay.fill : 'transparent' }} />
              <View style={{ backgroundColor: Platform.OS === 'ios' ? 'transparent' : theme.overlay.fill }} />
              <View style={{ backgroundColor: Platform.select({ ios: 'transparent', android: theme.overlay.fill }) }} />
            </SheetScreen>
          );
        }
      `),
    ).toEqual([
      ['sheetSurface', 'backgroundColor: theme.overlay.fill', 5],
      ['sheetSurface', 'backgroundColor: theme.overlay.fill', 6],
      ['sheetSurface', 'backgroundColor: theme.overlay.fill', 7],
      ['sheetSurface', 'backgroundColor: theme.overlay.fill', 8],
      ['sheetSurface', 'backgroundColor: theme.overlay.fill', 9],
    ]);
  });

  it('skips the sheet primitives that define the tokens', () => {
    expect(
      check(
        `export function SheetHeader() {
          return <Sheet><DrawerHeader title="x" /></Sheet>;
        }`,
        'apps/mobile/src/ui/primitives/sheet-header.tsx',
      ),
    ).toEqual([]);
  });
});

const choices = (source, path = file) =>
  mobileSheetChoice(path, parseSource(source, path)).map(({ rule, text, line }) => [
    rule,
    text,
    line,
  ]);

describe('mobile choice sheets', () => {
  it('rejects a React Native sheet of selectable rows', () => {
    expect(
      choices(`
        function Row({ item }) {
          return <SettingsRow title={item.name} control={{ kind: 'check' }} />;
        }
        export function Picker({ items }) {
          return (
            <>
              <Sheet visible label="x" onClose={close}>
                {items.map((item) => <CheckmarkRow key={item} label={item} selected />)}
              </Sheet>
              <SheetFrame visible label="y" onClose={close}>
                <FlatList data={items} renderItem={({ item }) => <Row item={item} />} />
              </SheetFrame>
              <Sheet visible label="z" onClose={close}>
                <ModelPickerRow selected={false} />
              </Sheet>
            </>
          );
        }
      `),
    ).toEqual([
      ['sheetChoice', 'Sheet with selectable rows', 8],
      ['sheetChoice', 'SheetFrame with selectable rows', 11],
      ['sheetChoice', 'Sheet with selectable rows', 14],
    ]);
  });

  it('requires a real reason in an exemption', () => {
    expect(
      choices(`
        export function Picker({ items }) {
          return (
            <>
              {/* sheet-choice-exempt: todo */}
              <Sheet visible label="x" onClose={close}>
                <CheckmarkRow label="a" selected />
              </Sheet>
              {/* sheet-choice-exempt: search field over a long virtualized list */}
              <Sheet visible label="y" onClose={close}>
                <CheckmarkRow label="b" selected />
              </Sheet>
            </>
          );
        }
      `),
    ).toEqual([['sheetChoice', 'Sheet exemption without a reason', 6]]);
  });

  it('credits a native branch only to the sheet on its fallback path', () => {
    expect(
      choices(`
        export function Independent() {
          return (
            <>
              {SystemListSheet !== undefined ? <SystemListSheet /> : null}
              <Sheet><CheckmarkRow label="a" selected /></Sheet>
            </>
          );
        }
        export function Ternary() {
          return SystemListSheet !== undefined ? (
            <SystemListSheet />
          ) : (
            <Sheet><CheckmarkRow label="b" selected /></Sheet>
          );
        }
        export function Negated() {
          return SystemListSheet === undefined ? (
            <Sheet><CheckmarkRow label="c" selected /></Sheet>
          ) : (
            <SystemListSheet />
          );
        }
        export function EarlyReturn() {
          if (SystemListSheet !== undefined) return <SystemListSheet />;
          return <Sheet><CheckmarkRow label="d" selected /></Sheet>;
        }
        export function Picker(props) {
          if (NativeSessionModelSheet !== undefined) return <NativeSessionModelSheet {...props} />;
          return <Fallback {...props} />;
        }
        function Fallback() {
          return <Sheet><CheckmarkRow label="e" selected /></Sheet>;
        }
        export function Leaky(props) {
          if (NativeSessionModelSheet !== undefined) return <NativeSessionModelSheet {...props} />;
          return <Shared {...props} />;
        }
        export function Elsewhere(props) {
          return <Shared {...props} />;
        }
        function Shared() {
          return <Sheet><CheckmarkRow label="f" selected /></Sheet>;
        }
      `),
    ).toEqual([
      ['sheetChoice', 'Sheet with selectable rows', 6],
      ['sheetChoice', 'Sheet with selectable rows', 43],
    ]);
  });

  it('accepts system list sheets, native Lists, their fallbacks and sheets without choices', () => {
    expect(
      choices(`
        export function Native({ items }) {
          return (
            <BottomSheet isPresented>
              <List>{items.map((item) => <Text key={item}>{item}</Text>)}</List>
              <RowContent selected />
            </BottomSheet>
          );
        }
        export function Form() {
          return (
            <Sheet visible label="x" onClose={close}>
              <SettingsRow title="Folder" accessory="chevron" />
              <TextField value="" />
            </Sheet>
          );
        }
      `),
    ).toEqual([]);
    expect(
      choices(`
        export function Topics({ items }) {
          if (SystemListSheet !== undefined) return <SystemListSheet visible sections={[]} />;
          return (
            <Sheet visible label="x" onClose={close}>
              {items.map((item) => <CheckmarkRow key={item} label={item} selected />)}
            </Sheet>
          );
        }
      `),
    ).toEqual([]);
    expect(
      choices(
        `export function Primitive() { return <Sheet visible><CheckmarkRow selected /></Sheet>; }`,
        'apps/mobile/src/ui/primitives/sheet-page.tsx',
      ),
    ).toEqual([]);
  });
});

describe('Android bottom sheet close button', () => {
  const sheet = (close) => `
    export function Example({ onClose }) {
      return (
        <Host>
          <ModalBottomSheet onDismissRequest={onClose}>
            <Row>
              <Text>Title</Text>
              ${close}
            </Row>
          </ModalBottomSheet>
        </Host>
      );
    }
  `;
  const close = `<IconButton onClick={onClose}><Icon source={require('../../../assets/toolbar/close.png')} /></IconButton>`;
  const run = (source, path) =>
    mobileAndroidSheetClose(path, parseSource(source, path)).map(({ rule, line }) => [rule, line]);

  it('rejects a close icon in an Android ModalBottomSheet', () => {
    expect(run(sheet(close), 'apps/mobile/src/ui/chat/example-sheet.android.tsx')).toEqual([
      ['androidSheetClose', 8],
    ]);
  });

  it('allows the sheet without a close icon and leaves iOS files alone', () => {
    expect(run(sheet(''), 'apps/mobile/src/ui/chat/example-sheet.android.tsx')).toEqual([]);
    expect(run(sheet(close), 'apps/mobile/src/ui/chat/example-sheet.ios.tsx')).toEqual([]);
  });
});
