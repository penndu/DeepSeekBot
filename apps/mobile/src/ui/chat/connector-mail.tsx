import { useRef, useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';

import type {
  ConnectorMailBody,
  ConnectorMailPart,
} from '@botharness/host-protocol/connector-action';
import type {
  ConnectorMailRow,
  ConnectorMailView,
} from '@botharness/host-client/shared/connector-action';

import { useDesignTheme } from '../design/theme';
import { radius, space } from '../design/tokens';
import { InlineText, Text } from '../primitives/text';
import { useStrings } from '../strings';

const BODY_HEIGHT = 260;
const LABEL_WIDTH = 84;

const isolated = (text: string) => `\u2068${text}\u2069`;

function Chip({ value, label, marked }: { value: string; label?: string; marked: boolean }) {
  const t = useStrings();
  const theme = useDesignTheme();
  return (
    <View
      testID="mail-value"
      style={{
        maxWidth: '100%',
        borderRadius: radius.sm,
        backgroundColor: theme.layer.raised.fill,
        paddingHorizontal: space.x3,
        paddingVertical: space.x1,
      }}
    >
      {label === undefined ? null : (
        <Text variant="meta" tone="muted">
          {`${label}:`}
        </Text>
      )}
      <Text selectable variant="meta">
        {value}
      </Text>
      {marked ? (
        <Text variant="meta" tone="warning" strong>
          {t.action.unusual}
        </Text>
      ) : null}
    </View>
  );
}

const SEPARATE: ReadonlySet<string> = new Set([
  'to',
  'cc',
  'bcc',
  'attendees',
  'from',
  'attachments',
]);

function Fact({ label, row }: { label: string; row: ConnectorMailRow }) {
  const t = useStrings();
  return (
    <Labelled label={label}>
      {row.values.map((value, index) => {
        const name = row.labels?.[index];
        return SEPARATE.has(row.key) ? (
          <Chip
            key={index}
            value={value}
            marked={row.marked.includes(index)}
            {...(name === undefined ? {} : { label: name })}
          />
        ) : (
          <Text key={index} selectable variant="meta">
            {name === undefined ? value : `${name}: ${value}`}
          </Text>
        );
      })}
      {row.hidden ? <Text variant="meta">{t.action.hidden}</Text> : null}
      {row.unnamed === 0 ? null : <Text variant="meta">{t.action.mail.unnamed(row.unnamed)}</Text>}
      {row.omitted === 0 ? null : <Text variant="meta">{t.action.inFullCall(row.omitted)}</Text>}
    </Labelled>
  );
}

function Labelled({ label, children }: { label: string; children: ReactNode }) {
  const theme = useDesignTheme();
  return (
    <View
      style={
        theme.largeText
          ? { gap: space.x1 }
          : { flexDirection: 'row', alignItems: 'flex-start', gap: space.x3 }
      }
    >
      <Text
        variant="meta"
        tone="muted"
        style={
          theme.largeText
            ? undefined
            : { width: LABEL_WIDTH * theme.fontScale, paddingVertical: space.x1 }
        }
      >
        {label}
      </Text>
      <View
        style={{
          flexGrow: 1,
          flexShrink: 1,
          flexDirection: 'row',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: space.x2,
          ...(theme.largeText ? {} : { flexBasis: 0 }),
        }}
      >
        {children}
      </View>
    </View>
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

function Message({ body, bounded }: { body: ConnectorMailBody; bounded: boolean }) {
  const t = useStrings();
  const theme = useDesignTheme();
  const measures = useRef({ height: 0, content: 0, offset: 0 });
  const [below, setBelow] = useState(false);
  const measure = (change: Partial<typeof measures.current>) => {
    Object.assign(measures.current, change);
    const { height, content, offset } = measures.current;
    setBelow(height > 0 && content - offset - height > 1);
  };
  const notes = body.notes ?? [];
  const text = (
    <Text selectable>
      {body.blank === true
        ? t.action.hidden
        : body.parts.map((part, index) => <Part key={index} part={part} />)}
    </Text>
  );
  const surface = {
    borderRadius: radius.sm,
    backgroundColor: theme.layer.raised.fill,
  };
  const inset = { padding: space.x3 };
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
      {notes.map((note) => (
        <Text key={note} testID="mail-note" variant="meta" tone="warning">
          {t.action.mail.note[note]}
        </Text>
      ))}
      {bounded ? (
        <ScrollView
          testID="mail-body"
          accessibilityLabel={t.action.field.body}
          nestedScrollEnabled
          persistentScrollbar
          style={{ ...surface, maxHeight: BODY_HEIGHT * theme.fontScale }}
          contentContainerStyle={inset}
          scrollEventThrottle={32}
          onLayout={({ nativeEvent }) => measure({ height: nativeEvent.layout.height })}
          onContentSizeChange={(_width, content) => measure({ content })}
          onScroll={({ nativeEvent }) => measure({ offset: nativeEvent.contentOffset.y })}
        >
          {text}
        </ScrollView>
      ) : (
        <View testID="mail-body" style={{ ...surface, ...inset }}>
          {text}
        </View>
      )}
      {below ? (
        <Text testID="mail-more" variant="meta" tone="muted">
          {`↓ ${t.action.mail.more}`}
        </Text>
      ) : null}
      {body.cut === true ? (
        <Text testID="mail-cut" variant="meta" tone="warning">
          {t.action.mail.cut}
        </Text>
      ) : null}
    </View>
  );
}

export function ConnectorMail({
  view,
  bounded = true,
}: {
  view: ConnectorMailView;
  bounded?: boolean;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  const { account, attachments, mail, rows, subject } = view;
  return (
    <View
      testID="mail-sheet"
      style={{
        gap: space.x4,
        padding: space.x4,
        borderRadius: radius.md,
        backgroundColor: theme.layer.well.fill,
      }}
    >
      <View accessibilityRole="header" style={{ gap: space.x1 }}>
        {subject === undefined ? <Text tone="muted">{t.action.mail.noSubject}</Text> : null}
        {subject?.values.map((value, index) => {
          const label = subject.labels?.[index];
          return (
            <Text key={index} selectable strong>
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
      <View style={{ gap: space.x2 }}>
        {account === undefined ? null : (
          <Labelled label={t.action.mail.account}>
            <Text selectable variant="meta" style={{ flexShrink: 1, paddingVertical: space.x1 }}>
              {account.identity === undefined
                ? account.label
                : `${account.identity} · ${account.label}`}
            </Text>
          </Labelled>
        )}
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
            <Text variant="meta" style={{ paddingVertical: space.x1 }}>
              {t.action.mail.noRecipient}
            </Text>
          </Labelled>
        )}
      </View>
      {mail.bodies.length === 0 ? (
        <Text variant="meta" tone="muted">
          {t.action.mail.noBody}
        </Text>
      ) : (
        mail.bodies.map((body, index) => <Message key={index} body={body} bounded={bounded} />)
      )}
      {attachments === undefined ? null : (
        <Fact label={t.action.mail.attachments} row={attachments} />
      )}
    </View>
  );
}
