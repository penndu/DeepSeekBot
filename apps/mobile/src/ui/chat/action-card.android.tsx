import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import {
  Box,
  Card,
  Column,
  FlowRow,
  Host,
  Icon,
  RNHostView,
  Row,
  Text,
  TextButton,
  TextField,
  useNativeState,
} from '@expo/ui/jetpack-compose';
import {
  background,
  clip,
  fillMaxWidth,
  padding,
  paddingAll,
  semantics,
  Shapes,
  testID as composeTestID,
} from '@expo/ui/jetpack-compose/modifiers';

import { hostTheme, materialType } from '../design/material-tokens';
import { useDesignTheme } from '../design/theme';
import { edge, radius, space } from '../design/tokens';
import { ComposeTreeContext } from '../primitives/compose-tree';
import { LoadingIndicator } from '../primitives/loading-indicator';
import { Text as NativeText } from '../primitives/text';
import { ROW_ICON_SOURCES } from '../primitives/row-icon-source.android';
import { useStrings } from '../strings';
import { stacksCardButtons } from './card-buttons';
import type {
  ActionCard as SharedActionCard,
  CardField as SharedCardField,
  CardNote as SharedCardNote,
  CardPreview as SharedCardPreview,
  DetailRow as SharedDetailRow,
} from './action-card';

type Props<T extends (...args: never[]) => unknown> = Parameters<T>[0];

function Well({ children }: { children: ReactNode }) {
  const theme = useDesignTheme();
  return (
    <Column
      verticalArrangement={{ spacedBy: space.x4 }}
      modifiers={[
        fillMaxWidth(),
        clip(Shapes.RoundedCorner(radius.md)),
        background(theme.color.sheet),
        padding(space.x4, space.x3, space.x4, space.x3),
      ]}
    >
      {children}
    </Column>
  );
}

function StatusPill({ label }: { label: string }) {
  const theme = useDesignTheme();
  return (
    <Box
      modifiers={[
        clip(Shapes.RoundedCorner(radius.round)),
        background(theme.tone.special.fill),
        padding(space.x4, space.x1, space.x4, space.x1),
      ]}
    >
      <Text
        color={theme.tone.special.ink}
        style={{ typography: materialType.meta, fontWeight: 'bold' }}
      >
        {label}
      </Text>
    </Box>
  );
}

function Details({
  open,
  onToggle,
  children,
}: {
  open: boolean;
  onToggle(): void;
  children: ReactNode;
}) {
  const t = useStrings();
  const theme = useDesignTheme();
  return (
    <Column verticalArrangement={{ spacedBy: space.x2 }} modifiers={[fillMaxWidth()]}>
      <TextButton
        onClick={onToggle}
        contentPadding={{ start: 0, top: space.x3, end: space.x4, bottom: space.x3 }}
        modifiers={[composeTestID('action-card-details')]}
      >
        <Row horizontalArrangement={{ spacedBy: space.x2 }} verticalAlignment="center">
          <Text>{t.details}</Text>
          <Icon
            source={ROW_ICON_SOURCES[open ? 'collapse' : 'expand']}
            size={(space.x5 + space.x1) * theme.fontScale}
          />
        </Row>
      </TextButton>
      {open ? <Well>{children}</Well> : null}
    </Column>
  );
}

export function DetailRow({ label, value, mono = true }: Props<typeof SharedDetailRow>) {
  const theme = useDesignTheme();
  return (
    <Column verticalArrangement={{ spacedBy: space.x1 }}>
      {label === '' ? null : (
        <Text color={theme.color.muted} style={{ typography: materialType.meta }}>
          {label}
        </Text>
      )}
      <Text
        style={{
          typography: materialType.meta,
          ...(mono ? { fontFamily: 'monospace' as const } : {}),
        }}
      >
        {value}
      </Text>
    </Column>
  );
}

export function CardNote({ children, variant = 'note', testID }: Props<typeof SharedCardNote>) {
  const theme = useDesignTheme();
  return (
    <Text
      {...(variant === 'note' ? { color: theme.color.muted } : {})}
      style={{ typography: variant === 'note' ? materialType.meta : materialType.body }}
      modifiers={testID ? [composeTestID(testID)] : []}
    >
      {children}
    </Text>
  );
}

export function CardPreview({
  text,
  well = true,
  mono = false,
  variant = 'meta',
  tone = 'fg',
  maxLines,
}: Props<typeof SharedCardPreview>) {
  const theme = useDesignTheme();
  const body = (
    <Text
      {...(tone === 'muted' ? { color: theme.color.muted } : {})}
      {...(maxLines === undefined ? {} : { maxLines, overflow: 'ellipsis' as const })}
      style={{
        typography: variant === 'meta' ? materialType.meta : materialType.body,
        ...(mono ? { fontFamily: 'monospace' } : {}),
      }}
    >
      {text}
    </Text>
  );
  return well ? <Well>{body}</Well> : body;
}

export function CardEmbed({ children }: { children: ReactNode }) {
  return (
    <RNHostView matchContents={{ vertical: true }} modifiers={[fillMaxWidth()]}>
      <ComposeTreeContext.Provider value={undefined}>{children}</ComposeTreeContext.Provider>
    </RNHostView>
  );
}

export function CardGroup({ children }: { children: ReactNode }) {
  return (
    <Column verticalArrangement={{ spacedBy: space.x5 }} modifiers={[fillMaxWidth()]}>
      {children}
    </Column>
  );
}

export function CardField({
  label,
  accessibilityLabel = label,
  placeholder = label,
  value,
  editable = true,
  testID,
  onChangeText,
}: Props<typeof SharedCardField>) {
  const text = useNativeState(value);
  const echoes = useRef<string[]>([]);
  useLayoutEffect(() => {
    const echoed = echoes.current.indexOf(value);
    if (echoed >= 0) echoes.current.splice(0, echoed + 1);
    else if (text.get() !== value) text.set(value);
  }, [text, value]);
  return (
    <TextField
      value={text}
      onValueChange={(next) => {
        echoes.current.push(next);
        onChangeText(next);
      }}
      enabled={editable}
      minLines={2}
      modifiers={[
        fillMaxWidth(),
        semantics({ contentDescription: accessibilityLabel }),
        ...(testID === undefined ? [] : [composeTestID(testID)]),
      ]}
    >
      <TextField.Label>
        <Text>{label}</Text>
      </TextField.Label>
      {placeholder === label ? null : (
        <TextField.Placeholder>
          <Text>{placeholder}</Text>
        </TextField.Placeholder>
      )}
    </TextField>
  );
}

export function CardButtons({ children, stack = false }: { children: ReactNode; stack?: boolean }) {
  return stacksCardButtons(children, stack) ? (
    <ComposeTreeContext.Provider value={{ fill: true }}>
      <Column verticalArrangement={{ spacedBy: space.x3 }} modifiers={[fillMaxWidth()]}>
        {children}
      </Column>
    </ComposeTreeContext.Provider>
  ) : (
    <ComposeTreeContext.Provider value={{ fill: false }}>
      <FlowRow
        horizontalArrangement={{ spacedBy: space.x3 }}
        verticalArrangement={{ spacedBy: space.x3 }}
        modifiers={[fillMaxWidth()]}
      >
        {children}
      </FlowRow>
    </ComposeTreeContext.Provider>
  );
}

export function ActionCard({
  category,
  status,
  title,
  heading = false,
  preview,
  details,
  detailsOpen,
  onDetails,
  focused = false,
  error,
  busy = false,
  wide = false,
  children,
}: Props<typeof SharedActionCard>) {
  const [own, setOwn] = useState(false);
  const open = detailsOpen ?? own;
  const theme = useDesignTheme();
  return (
    <View style={{ paddingHorizontal: space.x4, paddingTop: space.x3 }}>
      <Host
        matchContents={{ vertical: true }}
        {...hostTheme(theme)}
        ignoreSafeAreaKeyboardInsets
        style={{ width: wide ? '100%' : '92%' }}
      >
        <ComposeTreeContext.Provider value={{ fill: true }}>
          <Card
            colors={{
              containerColor: theme.tone.bubbleBot.fill,
              contentColor: theme.tone.bubbleBot.ink,
            }}
            {...(focused ? { border: { width: edge.focus, color: theme.color.accent } } : {})}
            modifiers={[fillMaxWidth(), composeTestID('action-card')]}
          >
            <Column
              verticalArrangement={{ spacedBy: space.x4 }}
              modifiers={[fillMaxWidth(), paddingAll(space.x5)]}
            >
              <Column verticalArrangement={{ spacedBy: space.x2 }} modifiers={[fillMaxWidth()]}>
                <FlowRow
                  horizontalArrangement="spaceBetween"
                  verticalArrangement={{ spacedBy: space.x2 }}
                  modifiers={[fillMaxWidth()]}
                >
                  <Text style={{ typography: 'titleSmall', fontWeight: 'bold' }}>{category}</Text>
                  {status === undefined ? null : <StatusPill label={status} />}
                </FlowRow>
                {heading ? (
                  <CardEmbed>
                    <NativeText
                      accessibilityRole="header"
                      textBreakStrategy="balanced"
                      style={{ color: theme.tone.bubbleBot.ink }}
                    >
                      {title}
                    </NativeText>
                  </CardEmbed>
                ) : (
                  <Text style={{ typography: 'bodyLarge', lineBreak: 'heading' }}>{title}</Text>
                )}
              </Column>
              {preview}
              {details === undefined ? null : (
                <Details
                  open={open}
                  onToggle={() => (onDetails === undefined ? setOwn(!open) : onDetails(!open))}
                >
                  {details}
                </Details>
              )}
              {busy ? <LoadingIndicator /> : children}
              {error === undefined ? null : (
                <Text color={theme.color.danger} style={{ typography: materialType.meta }}>
                  {error}
                </Text>
              )}
            </Column>
          </Card>
        </ComposeTreeContext.Provider>
      </Host>
    </View>
  );
}
