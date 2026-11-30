import { useId, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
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
  connectorMailLinks,
  connectorMailPreview,
  connectorMailShown,
} from '@botharness/host-client/shared/connector-mail';

import { useDesignTheme } from '../design/theme';
import { edge, radius, space } from '../design/tokens';
import { InlineText, Text } from '../primitives/text';
import { ChevronDownIcon } from '../shell/icons';
import { useStrings } from '../strings';

const AVATAR = 36;
const LABEL_WIDTH = 84;
const FADE = 28;

const isolated = (text: string) => `⁨${text}⁩`;

function Toggle({
  testID,
  open,
  closed,
  onPress,
}: {
  testID: string;
  open: boolean;
  closed: string;
  onPress(): void;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const label = open ? t.action.mail.collapse : closed;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded: open }}
      onPress={onPress}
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
  return <View style={{ height: edge.hairline, backgroundColor: theme.layer.raised.divider }} />;
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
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

function Value({ row, index }: { row: ConnectorMailRow; index: number }) {
  const t = useStrings();
  const theme = useDesignTheme();
  const label = row.labels?.[index];
  const shown = label === undefined ? row.values[index] : `${label}: ${row.values[index]}`;
  return (
    <View
      testID="mail-value"
      style={
        row.key === 'attachments'
          ? {
              alignSelf: 'flex-start',
              borderRadius: radius.sm,
              backgroundColor: theme.layer.well.fill,
              paddingHorizontal: space.x3,
              paddingVertical: space.x1,
            }
          : undefined
      }
    >
      <Text selectable variant="meta">
        {shown}
      </Text>
      {row.marked.includes(index) ? (
        <Text variant="meta" tone="warning" strong>
          {t.action.unusual}
        </Text>
      ) : null}
    </View>
  );
}

function Fact({ label, row }: { label: string; row: ConnectorMailRow }) {
  const t = useStrings();
  const [open, setOpen] = useState(false);
  const few = connectorMailShown(row);
  const shown = few === undefined || open ? row.values.map((_value, index) => index) : few;
  return (
    <Labelled label={label}>
      {shown.map((index) => (
        <Value key={index} row={row} index={index} />
      ))}
      {row.hidden ? <Text variant="meta">{t.action.hidden}</Text> : null}
      {row.unnamed === 0 ? null : <Text variant="meta">{t.action.mail.unnamed(row.unnamed)}</Text>}
      {row.omitted === 0 ? null : <Text variant="meta">{t.action.inFullCall(row.omitted)}</Text>}
      {few === undefined ? null : (
        <Toggle
          testID={`mail-${row.key}-toggle`}
          open={open}
          closed={t.action.mail.showAll(row.values.length)}
          onPress={() => setOpen(!open)}
        />
      )}
    </Labelled>
  );
}

function Part({ part }: { part: ConnectorMailPart }) {
  const t = useStrings();
  const theme = useDesignTheme();
  const { text, link, image, hidden, marked } = part;
  const target = link !== undefined && text === link && image !== true;
  return (
    <InlineText
      {...(hidden === true ? { style: { backgroundColor: theme.color.warningSoft } } : {})}
    >
      {hidden === true ? (
        <InlineText style={{ color: theme.color.warning, fontWeight: theme.weight.strong }}>
          {`[${t.action.mail.hidden}] `}
        </InlineText>
      ) : null}
      {image === true ? (
        <InlineText style={{ color: theme.color.muted }}>
          {`[${t.action.mail.image}${text === '' ? '' : `: ${isolated(text)}`}]`}
        </InlineText>
      ) : target ? null : link === undefined ? (
        text
      ) : (
        <InlineText style={{ textDecorationLine: 'underline' }}>{isolated(text)}</InlineText>
      )}
      {link === undefined ? null : (
        <>
          {target || (text === '' && image !== true) ? '' : ' '}
          <InlineText
            testID="mail-link"
            style={{ color: theme.color.accentText, backgroundColor: theme.color.accentTint }}
          >
            {`${t.action.mail.link} ${isolated(link)}`}
            {marked === true ? ` (${t.action.unusual})` : ''}
          </InlineText>
        </>
      )}
    </InlineText>
  );
}

function Fade() {
  const id = useId();
  const fill = useDesignTheme().layer.raised.fill;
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

function Message({ body, onShowCall }: { body: ConnectorMailBody; onShowCall?(): void }) {
  const t = useStrings();
  const [open, setOpen] = useState(false);
  const preview = connectorMailPreview(body);
  const folded = preview !== undefined && !open;
  const links = connectorMailLinks(body);
  const warnings = [
    ...(body.notes ?? []),
    ...(links.misleading ? (['misleading'] as const) : []),
    ...(links.unusual ? (['unusual'] as const) : []),
  ];
  return (
    <View style={{ gap: space.x2 }}>
      {body.label === undefined ? null : (
        <Text variant="meta" tone="muted">
          {`${t.action.field.body} (${body.label})`}
        </Text>
      )}
      {body.html === true ? (
        <Text variant="meta" tone="muted">
          {t.action.mail.html}
        </Text>
      ) : null}
      {warnings.map((note) => (
        <Text key={note} testID="mail-note" variant="meta" tone="warning">
          {t.action.mail.note[note]}
        </Text>
      ))}
      <View testID={folded ? 'mail-body-collapsed' : 'mail-body'}>
        <Text selectable>
          {body.blank === true
            ? t.action.hidden
            : (folded ? preview : body.parts).map((part, index) => (
                <Part key={index} part={part} />
              ))}
          {folded ? '…' : ''}
        </Text>
        {folded ? <Fade /> : null}
      </View>
      {body.cut === true && !folded ? (
        <View testID="mail-cut">
          <Text variant="meta" tone="warning">
            {t.action.mail.cut}
          </Text>
          {onShowCall === undefined ? null : (
            <Call label={t.action.mail.openCall} onPress={onShowCall} />
          )}
        </View>
      ) : null}
      {preview === undefined ? null : (
        <Toggle
          testID="mail-body-toggle"
          open={open}
          closed={t.action.mail.expand}
          onPress={() => setOpen(!open)}
        />
      )}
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
  onShowCall,
}: {
  view: ConnectorMailView;
  onShowCall?(): void;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const { account, attachments, mail, rows, subject } = view;
  const avatar = AVATAR * Math.min(theme.fontScale, 1.5);
  return (
    <View testID="mail" style={{ gap: space.x4 }}>
      <View accessibilityRole="header" style={{ gap: space.x1 }}>
        {subject === undefined ? (
          <Text variant="title" strong={false} tone="muted">
            {t.action.mail.noSubject}
          </Text>
        ) : null}
        {subject?.values.map((value, index) => {
          const label = subject.labels?.[index];
          return (
            <Text key={index} selectable variant="title">
              {label === undefined ? value : `${label}: ${value}`}
            </Text>
          );
        })}
        {subject?.hidden === true ? <Text tone="muted">{t.action.hidden}</Text> : null}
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
              backgroundColor: theme.layer.well.fill,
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
            <Text selectable variant="meta" tone="muted">
              {account.identity === undefined
                ? t.action.mail.account
                : `${t.action.mail.account} · ${account.identity}`}
            </Text>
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
          <Message key={index} body={body} {...(onShowCall === undefined ? {} : { onShowCall })} />
        ))
      )}
      {attachments === undefined ? null : (
        <Fact label={t.action.mail.attachments} row={attachments} />
      )}
      <Divider />
    </View>
  );
}
