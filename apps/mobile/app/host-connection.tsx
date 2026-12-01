import { useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { installedAppVersion } from '../src/host/app-version';
import { useHostSession, useHostSnapshot } from '../src/host/host-session';
import {
  isConnectRoute,
  isLanRoute,
  isLoopbackRoute,
  isTailscaleRoute,
} from '@botharness/host-protocol/route';
import { moveRoute, preferredRoutes } from '@botharness/host-client/learned-routes';
import { shownHostName } from '@botharness/host-client/ui/design/host-look';
import { useHostLook } from '../src/host/native-host-look';
import { SHEET_GROUP } from '../src/ui/chat/sheet';
import { space } from '../src/ui/design/tokens';
import { SheetHeader } from '../src/ui/primitives/sheet-header';
import { SettingsForm, SettingsFormItem } from '../src/ui/primitives/settings-form';
import { SettingsRow, SettingsSection } from '../src/ui/primitives/settings-row';
import { SheetScreen } from '../src/ui/primitives/sheet-screen';
import { Text } from '../src/ui/primitives/text';
import { useMounted } from '../src/ui/mounted';
import { useStrings } from '../src/ui/strings';
import { PreferenceRow } from '../src/ui/primitives/preference-row';

export default function HostConnectionScreen() {
  const t = useStrings();
  const copy = t.connectionRoutes;
  const router = useRouter();
  const { hostId } = useLocalSearchParams<{ hostId?: string }>();
  const session = useHostSession(hostId);
  const host = session.hosts.find((item) => item.hostId === (hostId ?? session.saved?.hostId));
  const look = useHostLook(host?.hostId);
  const automaticHint = host?.encryption?.privateRelay ? copy.privateAutomatic : copy.automatic;
  const client = session.client;
  const snapshot = useHostSnapshot(client);
  const [busy, setBusy] = useState<string>();
  const [preferenceFailed, setPreferenceFailed] = useState(false);
  const savingPreference = useRef(false);
  const saveSelection = async (save: () => Promise<void> | undefined) => {
    if (savingPreference.current) return;
    savingPreference.current = true;
    setBusy('preference');
    setPreferenceFailed(false);
    try {
      await save();
    } catch {
      setPreferenceFailed(true);
    } finally {
      savingPreference.current = false;
      setBusy(undefined);
    }
  };
  const selectRoute = (value: string) =>
    saveSelection(() => client?.setRoutePreference?.(value === 'automatic' ? undefined : value));
  const orderRoutes = (order: string[]) => saveSelection(() => client?.setRouteOrder?.(order));
  const [copied, setCopied] = useState<string>();
  const copiedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const mount = useMounted(() => () => clearTimeout(copiedTimer.current), []);
  const showCopied = (url: string) => {
    clearTimeout(copiedTimer.current);
    setCopied(url);
    copiedTimer.current = setTimeout(() => setCopied(undefined), 1500);
  };
  const routes = (
    snapshot.routes ??
    (host &&
      preferredRoutes(host.routes, host.routeOrder).map((url) => ({
        url,
        status: 'unchecked' as const,
      }))) ??
    []
  ).filter(({ url }) => host?.encryption?.loopback === 'encrypted' || !isLoopbackRoute(url));
  const customOrder = ((snapshot.routeOrder ?? host?.routeOrder)?.length ?? 0) > 0;
  const hiddenActiveLoopback =
    host?.encryption?.loopback !== 'encrypted' &&
    snapshot.connection.status === 'connected' &&
    isLoopbackRoute(snapshot.connection.route);
  const header = (
    <SheetHeader
      title={copy.title}
      {...(host ? { subtitle: shownHostName(look, host.hostName) } : {})}
      onClose={() => router.back()}
    />
  );
  return (
    <SheetScreen onMount={mount}>
      <SettingsForm header={header} testID="host-connection">
        {host?.member ? (
          <SettingsSection on={SHEET_GROUP}>
            <SettingsRow
              on={SHEET_GROUP}
              icon="account"
              title={t.memberPairing.signedInAs.replace('{name}', host.member.displayName)}
              {...(host.member.username ? { detail: `@${host.member.username}` } : {})}
            />
            <SettingsRow
              on={SHEET_GROUP}
              icon="qr"
              testID="member-pair-another"
              title={t.memberPairing.pairAnother}
              detail={t.memberPairing.pairAnotherDetail}
              disclosure
              onPress={() =>
                router.push({ pathname: '/member-pairing', params: { hostId: host.hostId } })
              }
            />
          </SettingsSection>
        ) : null}
        {host && client ? (
          <SettingsSection on={SHEET_GROUP} footer={copy.preferenceScope}>
            {busy === 'preference' ? (
              <SettingsRow
                on={SHEET_GROUP}
                title={copy.preference}
                detail={snapshot.routePreference ?? copy.autoChoice}
                control={{ kind: 'busy' }}
              />
            ) : (
              <PreferenceRow
                on={SHEET_GROUP}
                title={copy.preference}
                icon="computer"
                testID="connection-route-preference"
                value={snapshot.routePreference ?? 'automatic'}
                options={[
                  { value: 'automatic', label: copy.autoChoice, icon: 'computer' },
                  ...[
                    ...new Set([
                      ...routes.map(({ url }) => url),
                      ...(snapshot.routePreference === undefined ? [] : [snapshot.routePreference]),
                    ]),
                  ].map((url) => ({ value: url, label: url, icon: 'computer' as const })),
                ]}
                onChange={(value) => void selectRoute(value)}
              />
            )}
            {customOrder && client.setRouteOrder ? (
              <SettingsRow
                on={SHEET_GROUP}
                icon="refresh"
                title={copy.resetOrder}
                testID="connection-reset-route-order"
                onPress={busy ? undefined : () => void orderRoutes([])}
              />
            ) : null}
            {snapshot.routeChangePending ? (
              <SettingsRow on={SHEET_GROUP} title={copy.switchPending} control={{ kind: 'busy' }} />
            ) : null}
            {preferenceFailed ? (
              <SettingsRow on={SHEET_GROUP} title={copy.preferenceFailed} tone="danger" />
            ) : null}
            {snapshot.routePreference === undefined ? null : (
              <SettingsRow
                on={SHEET_GROUP}
                title={copy.returnAutomatic}
                detail={copy.manualHint}
                icon="computer"
                testID="connection-return-automatic"
                onPress={busy ? undefined : () => void selectRoute('automatic')}
              />
            )}
          </SettingsSection>
        ) : null}
        {host && (routes.length > 0 || hiddenActiveLoopback) ? null : (
          <SettingsFormItem>
            <Text variant="support" tone="muted" style={{ paddingHorizontal: space.x5 }}>
              {host ? automaticHint : t.hostLookMissing}
            </Text>
          </SettingsFormItem>
        )}
        {host && (snapshot.connection.status !== 'connected' || hiddenActiveLoopback) ? (
          <SettingsSection on={SHEET_GROUP}>
            {hiddenActiveLoopback ? (
              <SettingsRow
                on={SHEET_GROUP}
                icon="computer"
                title={copy.localActive}
                detail={copy.localActiveHint}
              />
            ) : null}
            <SettingsRow
              on={SHEET_GROUP}
              icon="qr"
              title={copy.scan}
              detail={copy.scanHint}
              disclosure
              testID="connection-scan-update"
              onPress={() => router.push('/pair/tailscale')}
            />
          </SettingsSection>
        ) : null}
        {routes.map((route, index) => {
          const { url, status } = route;
          const current =
            snapshot.connection.status === 'connected' && snapshot.connection.route === url;
          const [kind, icon] = isLanRoute(url)
            ? ([copy.lan, 'lan'] as const)
            : isConnectRoute(url)
              ? (['Connect', 'encrypted'] as const)
              : isTailscaleRoute(url)
                ? (['Tailscale', 'encrypted'] as const)
                : isLoopbackRoute(url)
                  ? ([copy.ssh, 'encrypted'] as const)
                  : ([copy.address, 'computer'] as const);
          return (
            <SettingsSection
              key={url}
              title={kind}
              on={SHEET_GROUP}
              {...(index === routes.length - 1 &&
              snapshot.routePreference === undefined &&
              !customOrder
                ? { footer: automaticHint }
                : {})}
            >
              <SettingsRow
                on={SHEET_GROUP}
                icon={icon}
                title={
                  current
                    ? copy.current
                    : route.status === 'unreachable' && route.reason !== undefined
                      ? copy.unreachableBecause(copy.failure[route.reason])
                      : copy[status]
                }
                tone={
                  !current && (status === 'unreachable' || status === 'refused') ? 'danger' : 'fg'
                }
                detail={url}
                control={busy === url ? { kind: 'busy' } : current ? { kind: 'check' } : undefined}
              />
              {client?.setRouteOrder
                ? ([-1, 1] as const).map((offset) => {
                    if (!routes[index + offset]) return null;
                    const title = offset < 0 ? copy.moveUp : copy.moveDown;
                    const order = routes.map(({ url }) => url);
                    return (
                      <SettingsRow
                        key={offset}
                        on={SHEET_GROUP}
                        icon={offset < 0 ? 'chevronUp' : 'chevronDown'}
                        title={title}
                        accessibilityLabel={`${title}, ${kind}, ${url}`}
                        testID={`connection-move-route-${offset < 0 ? 'up' : 'down'}-${index}`}
                        onPress={
                          busy ? undefined : () => void orderRoutes(moveRoute(order, index, offset))
                        }
                      />
                    );
                  })
                : null}
              <SettingsRow
                on={SHEET_GROUP}
                icon="copy"
                title={copied === url ? copy.copied : copy.copy}
                testID={`connection-copy-${index}`}
                onPress={() => {
                  void Clipboard.setStringAsync(url).then(() => showCopied(url));
                }}
              />
              <SettingsRow
                on={SHEET_GROUP}
                icon="testRoute"
                title={busy === url ? copy.testing : copy.test}
                testID={`connection-test-${index}`}
                onPress={
                  busy
                    ? undefined
                    : () => {
                        setBusy(url);
                        void client?.testRoute?.(url).finally(() => setBusy(undefined));
                      }
                }
              />
            </SettingsSection>
          );
        })}
        {host ? (
          <SettingsSection
            title={copy.versions}
            on={SHEET_GROUP}
            {...(snapshot.compatibility?.update === 'host'
              ? { footer: t.hostCompatibility.updateHost }
              : snapshot.compatibility?.update === 'app'
                ? { footer: t.hostCompatibility.updateApp }
                : {})}
          >
            <SettingsRow
              on={SHEET_GROUP}
              icon="computer"
              title={t.hostCompatibility.hostVersion}
              testID="connection-host-version"
              detail={
                snapshot.compatibility?.hostVersion ??
                (snapshot.compatibility?.update === 'host' ? t.hostCompatibility.olderThan170 : '—')
              }
            />
            <SettingsRow
              on={SHEET_GROUP}
              icon="version"
              title={t.hostCompatibility.appVersion}
              detail={installedAppVersion() ?? '—'}
            />
          </SettingsSection>
        ) : null}
      </SettingsForm>
    </SheetScreen>
  );
}
