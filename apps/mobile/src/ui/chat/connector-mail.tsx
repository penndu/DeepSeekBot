import { useContext, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { View, type ViewInstance } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import type {
  ConnectorMailBody,
  ConnectorMailPart,
} from '@botharness/host-protocol/connector-action';
import type {
  ConnectorMailRow,
  ConnectorMailView,
} from '@botharness/host-client/shared/connector-action';
import {
  connectorMailPreview,
  connectorMailWarnings,
  type ConnectorMailWarnings,
} from '@botharness/host-client/shared/connector-mail';

import { useDesignTheme } from '../design/theme';
import { edge, mailSubject, radius, space } from '../design/tokens';
import { Pressable } from '../primitives/press';
import { InlineText, Text } from '../primitives/text';
import { ChevronDownIcon } from '../shell/icons';
import { useStrings } from '../strings';
import { RevealContext } from './reveal-context';

const AVATAR = 36;
const LABEL_WIDTH = 84;
const FADE = 28;

export const isolated = (text: string) => `\u2068${text}\u2069`;

function Toggle({ open, onPress }: { open: boolean; onPress(): void }) {
  const t = useStrings();
  const theme = useDesignTheme();
  const node = useRef<ViewInstance>(null);
  const target = useContext(RevealContext);
  const label = open ? t.action.mail.collapse : t.action.mail.expand;
  const press = () => {
    onPress();
    if (!open || target === undefined) return;
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        node.current?.measureInWindow((_x, y) => {
          if (y < target.top) target.reveal(y - target.top);
        }),
      ),
    );
  };
  return (
    <Pressable
      ref={node}
      testID="mail-body-toggle"
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded: open }}
      onPress={press}
      style={({ pressed }) => ({
        alignSelf: 'flex-start',
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.x2,
        minHeight: theme.touch,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text variant="meta" tone="accent" strong>
        {label}
      </Text>
      <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
        <ChevronDownIcon
          color={theme.color.accentText}
          size={theme.type.meta.size * theme.fontScale}
        />
      </View>
    </Pressable>
  );
}

function Divider() {
  const theme = useDesignTheme();
  return (
    <View
      testID="mail-divider"
      style={{ height: edge.hairline, backgroundColor: theme.layer.raised.divider }}
    />
  );
}

export function Labelled({ label, children }: { label: string; children: ReactNode }) {
  const theme = useDesignTheme();
  return (
    <View
      style={
        theme.largeText
          ? { gap: space.x1 }
          : { flexDirection: 'row', alignItems: 'flex-start', gap: space.x4 }
      }
    >
      <Text
        variant="meta"
        tone="muted"
        style={theme.largeText ? undefined : { width: LABEL_WIDTH * theme.fontScale }}
      >
        {label}
      </Text>
      <View
        style={{
          flexGrow: 1,
          flexShrink: 1,
          gap: space.x1,
          ...(theme.largeText ? {} : { flexBasis: 0 }),
        }}
      >
        {children}
      </View>
    </View>
  );
}

export function Named({ label, children }: { label: string | undefined; children: ReactNode }) {
  return label === undefined ? (
    children
  ) : (
    <View>
      <Text variant="meta" tone="muted">
        {`${label}:`}
      </Text>
      {children}
    </View>
  );
}

export type MailFactRow = Omit<ConnectorMailRow, 'key'> & { key: string };

function Value({ row, index }: { row: MailFactRow; index: number }) {
  const t = useStrings();
  const theme = useDesignTheme();
  return (
    <View
      testID="mail-value"
      style={
        row.key === 'attachments'
          ? {
              alignSelf: 'flex-start',
              borderRadius: radius.sm,
              backgroundColor: theme.tone.canvas.fill,
              paddingHorizontal: space.x3,
              paddingVertical: space.x1,
            }
          : undefined
      }
    >
      <Named label={row.labels?.[index]}>
        <Text selectable variant="meta">
          {row.values[index]}
        </Text>
      </Named>
      {row.marked.includes(index) ? (
        <Text variant="meta" tone="warning" strong>
          {t.action.unusual}
        </Text>
      ) : null}
    </View>
  );
}

export function Fact({ label, row }: { label: string; row: MailFactRow }) {
  const t = useStrings();
  return (
    <Labelled label={label}>
      {row.values.map((_value, index) => (
        <Value key={index} row={row} index={index} />
      ))}
      {row.hidden ? <Text variant="meta">{t.action.hidden}</Text> : null}
      {row.unnamed === 0 ? null : <Text variant="meta">{t.action.mail.unnamed(row.unnamed)}</Text>}
      {row.omitted === 0 ? null : <Text variant="meta">{t.action.inFullCall(row.omitted)}</Text>}
    </Labelled>
  );
}

function Target({ link, unusual }: { link: string; unusual: boolean }) {
  const t = useStrings();
  const theme = useDesignTheme();
  return (
    <InlineText
      testID="mail-link"
      style={{ color: theme.color.accentText, backgroundColor: theme.color.accentTint }}
    >
      {`${t.action.mail.link} ${isolated(link)}`}
      {unusual ? ` (${t.action.unusual})` : ''}
    </InlineText>
  );
}

function Inline({ part }: { part: ConnectorMailPart }) {
  const { text, link } = part;
  if (link === undefined) return text;
  if (text === link) return <Target link={link} unusual={false} />;
  return (
    <>
      <InlineText style={{ textDecorationLine: 'underline' }}>{isolated(text)}</InlineText>
      {text === '' ? '' : ' '}
      <Target link={link} unusual={false} />
    </>
  );
}

function Run({ parts }: { parts: readonly ConnectorMailPart[] }) {
  const t = useStrings();
  if (parts.every(({ text, link }) => text === '' && link === undefined)) return null;
  const spoken = parts
    .map(({ text, link }) =>
      link === undefined ? text : `${text}. ${t.action.mail.mark.link} ${link}. `,
    )
    .join('');
  return (
    <Text selectable accessibilityLabel={`${t.action.field.body}: ${spoken}`}>
      {parts.map((part, index) => (
        <Inline key={index} part={part} />
      ))}
    </Text>
  );
}

function Marked({ part }: { part: ConnectorMailPart }) {
  const t = useStrings();
  const theme = useDesignTheme();
  const { text, link, image, control, marked } = part;
  const chip = image === true ? 'image' : control === true ? 'control' : undefined;
  const shown = text.trim();
  const spoken = [
    ...(chip === undefined ? [] : [t.action.mail.mark[chip]]),
    ...(shown === '' ? [] : [shown]),
    ...(link === undefined ? [] : [`${t.action.mail.mark.link} ${link}`]),
    ...(marked === true ? [t.action.unusual] : []),
  ];
  return (
    <View
      testID="mail-mark"
      accessible
      accessibilityLabel={spoken.join('. ')}
      style={{
        borderRadius: radius.xs,
        paddingHorizontal: space.x2,
        backgroundColor: theme.tone.canvas.fill,
      }}
    >
      {chip === undefined ? null : (
        <Text variant="meta" tone="muted">
          {t.action.mail[chip]}
        </Text>
      )}
      {shown === '' || text === link ? null : (
        <Text
          selectable
          {...(link === undefined ? {} : { style: { textDecorationLine: 'underline' as const } })}
        >
          {shown}
        </Text>
      )}
      {link === undefined ? null : (
        <Text selectable>
          <Target link={link} unusual={marked === true} />
        </Text>
      )}
    </View>
  );
}

function edged(
  parts: readonly ConnectorMailPart[],
  after: boolean,
  before: boolean,
): ConnectorMailPart[] {
  const last = parts.length - 1;
  return parts.map((part, index) => {
    const start = after && index === 0 ? part.text.trimStart() : part.text;
    return { ...part, text: before && index === last ? start.trimEnd() : start };
  });
}

function Parts({
  parts,
  flagged,
  more,
}: {
  parts: readonly ConnectorMailPart[];
  flagged: ReadonlySet<number>;
  more: boolean;
}) {
  const blocks: { run: boolean; parts: ConnectorMailPart[] }[] = [];
  parts.forEach((part, index) => {
    const run = part.image !== true && part.control !== true && !flagged.has(index);
    const last = blocks.at(-1);
    if (run && last?.run === true) last.parts.push(part);
    else blocks.push({ run, parts: [part] });
  });
  if (more) {
    const last = blocks.at(-1);
    if (last?.run === true) last.parts.push({ text: '…' });
    else blocks.push({ run: true, parts: [{ text: '…' }] });
  }
  return (
    <View style={{ gap: space.x3 }}>
      {blocks.map((block, index) =>
        block.run ? (
          <Run key={index} parts={edged(block.parts, index > 0, index < blocks.length - 1)} />
        ) : (
          <Marked key={index} part={block.parts[0]!} />
        ),
      )}
    </View>
  );
}

function Notes({
  body,
  warnings,
  onShowCall,
}: {
  body: ConnectorMailBody;
  warnings: ConnectorMailWarnings;
  onShowCall?: (() => void) | undefined;
}) {
  const t = useStrings();
  const { mail } = t.action;
  const notes = [
    ...(body.html === true ? [mail.html] : []),
    ...(body.source === undefined ? [] : [mail.source[body.source]]),
    ...(body.also === undefined
      ? []
      : [mail.also(body.also.map(({ kind, count }) => mail.extra[kind](count)).join(', '))]),
  ];
  const links = [
    ...(warnings.misleading ? [mail.misleading] : []),
    ...(warnings.unusual ? [mail.unusual] : []),
  ];
  return (
    <>
      {notes.map((note) => (
        <Text key={note} testID="mail-note" variant="meta" tone="muted">
          {note}
        </Text>
      ))}
      {notes.length === 0 || onShowCall === undefined ? null : (
        <Call label={mail.openCall} onPress={onShowCall} />
      )}
      {links.map((note) => (
        <Text key={note} testID="mail-note" variant="meta" tone="warning">
          {note}
        </Text>
      ))}
      {warnings.links.map(({ text, link, unusual }, index) => (
        <View key={index} testID="mail-flagged">
          {text === '' ? null : (
            <Text variant="meta" style={{ textDecorationLine: 'underline' }}>
              {text}
            </Text>
          )}
          <Text variant="meta">
            <Target link={link} unusual={unusual} />
          </Text>
        </View>
      ))}
      {warnings.more === 0 ? null : (
        <Text variant="meta" tone="warning">
          {mail.moreLinks(warnings.more)}
        </Text>
      )}
    </>
  );
}

function Fade({ surface }: { surface: string | undefined }) {
  const id = useId();
  const own = useDesignTheme().tone.bubbleBot.fill;
  const fill = surface ?? own;
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: FADE }}
    >
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={fill} stopOpacity="0" />
            <Stop offset="1" stopColor={fill} stopOpacity="0.85" />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}

export function Message({
  body,
  surface,
  onShowCall,
}: {
  body: ConnectorMailBody;
  surface?: string;
  onShowCall?(): void;
}) {
  const t = useStrings();
  const [open, setOpen] = useState(false);
  const preview = useMemo(() => connectorMailPreview(body), [body]);
  const warnings = useMemo(() => connectorMailWarnings(body), [body]);
  const folded = preview !== undefined && !open;
  return (
    <View style={{ gap: space.x3 }}>
      {body.label === undefined ? null : (
        <Text variant="meta" tone="muted">
          {`${t.action.field.body} (${body.label})`}
        </Text>
      )}
      <Notes body={body} warnings={warnings} onShowCall={onShowCall} />
      <View testID={folded ? 'mail-body-collapsed' : 'mail-body'}>
        {body.blank === true ? (
          <Text>{t.action.hidden}</Text>
        ) : (
          <Parts parts={folded ? preview : body.parts} flagged={warnings.flagged} more={folded} />
        )}
        {folded ? <Fade surface={surface} /> : null}
      </View>
      {body.cut === true ? (
        <View testID="mail-cut">
          <Text variant="meta" tone="warning">
            {t.action.mail.cut}
          </Text>
          {onShowCall === undefined ? null : (
            <Call label={t.action.mail.openCall} onPress={onShowCall} />
          )}
        </View>
      ) : null}
      {preview === undefined ? null : <Toggle open={open} onPress={() => setOpen(!open)} />}
    </View>
  );
}

function Call({ label, onPress }: { label: string; onPress(): void }) {
  const theme = useDesignTheme();
  return (
    <Pressable
      testID="mail-open-call"
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        alignSelf: 'flex-start',
        justifyContent: 'center',
        minHeight: theme.touch,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <Text variant="meta" tone="accent" strong>
        {label}
      </Text>
    </Pressable>
  );
}

export function ConnectorMail({
  view,
  surface,
  onShowCall,
}: {
  view: ConnectorMailView;
  surface?: string;
  onShowCall?(): void;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const { account, attachments, mail, rows, subject } = view;
  const avatar = AVATAR * Math.min(theme.fontScale, 1.5);
  return (
    <View testID="mail" style={{ gap: space.x4 }}>
      <View style={{ gap: space.x1 }}>
        {subject === undefined ? (
          <Text
            accessibilityRole="header"
            variant="title"
            strong={false}
            tone="muted"
            style={mailSubject}
          >
            {t.action.mail.noSubject}
          </Text>
        ) : null}
        {subject?.values.map((value, index) => (
          <Named key={index} label={subject.labels?.[index]}>
            <Text accessibilityRole="header" selectable variant="title" style={mailSubject}>
              {value}
            </Text>
          </Named>
        ))}
        {subject?.hidden === true ? (
          <Text variant="support" tone="muted">
            {t.action.hidden}
          </Text>
        ) : null}
      </View>
      {mail.reply === true ? (
        <Text variant="meta" tone="muted">
          {t.action.mail.thread}
        </Text>
      ) : null}
      {account === undefined ? null : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.x4 }}>
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{
              width: avatar,
              height: avatar,
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: radius.round,
              backgroundColor: theme.tone.canvas.fill,
            }}
          >
            <Text variant="meta" strong maxFontSizeMultiplier={1.5}>
              {[...account.label][0]?.toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text selectable strong>
              {account.label}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space.x2 }}>
              <Text variant="meta" tone="muted">
                {t.action.mail.account}
              </Text>
              {account.identity === undefined ? null : (
                <Text selectable variant="meta" tone="muted" style={{ flexShrink: 1 }}>
                  {account.identity}
                </Text>
              )}
            </View>
          </View>
        </View>
      )}
      <Divider />
      <View style={{ gap: space.x3 }}>
        {rows.map((row) => (
          <Fact
            key={row.key}
            label={
              row.key === 'from' || row.key === 'attachments'
                ? t.action.mail[row.key]
                : t.action.field[row.key]
            }
            row={row}
          />
        ))}
        {view.addressed ? null : (
          <Labelled label={t.action.field.to}>
            <Text variant="meta">{t.action.mail.noRecipient}</Text>
          </Labelled>
        )}
      </View>
      <Divider />
      {mail.bodies.length === 0 ? (
        <Text variant="meta" tone="muted">
          {t.action.mail.noBody}
        </Text>
      ) : (
        mail.bodies.map((body, index) => (
          <Message
            key={index}
            body={body}
            {...(surface === undefined ? {} : { surface })}
            {...(onShowCall === undefined ? {} : { onShowCall })}
          />
        ))
      )}
      {attachments === undefined ? null : (
        <>
          <Divider />
          <Fact label={t.action.mail.attachments} row={attachments} />
        </>
      )}
    </View>
  );
}
