# Phone pairing and paired devices

## Sources

- `apps/mobile/app/pair/{_layout,index,team,tailscale}.tsx`
- `apps/mobile/src/ui/shell/pair-scanner.tsx`
- `packages/host-client/src/connect-input.ts`
- `packages/host-client/src/{hosts,pairing}.ts`
- `apps/mobile/src/host/{host-session,native-carrier}.ts`
- `apps/mobile/src/host/saved-host.ts`
- `apps/mobile/app/member-pairing.tsx`
- `apps/mobile/src/host/{account-pairing,pairing-image}.ts`
- `apps/mobile/src/ui/pairing-failure.ts`
- `apps/mobile/src/ui/primitives/pairing-actions*`
- `apps/mobile/src/ui/shell/{pairing-*,use-pairing}.{ts,tsx}`
- `packages/client/src/client/{bot-intro,connection-methods,connections-dialog,paired-device-setup,paired-devices,pairing-settings,pairing-table,phone-pairing-address}.tsx`
- `packages/client/src/client/use-paired-devices.ts`
- `packages/core/src/devices/pairing.ts`
- `packages/core/src/devices/private-direct.ts`
- `deploy/private-relay/edge.go`
- `packages/core/src/devices/private-relay.ts`
- `deploy/private-relay/conformance.mjs`

## Save a LAN route on a private pairing (#6002)

Use the assigned iPhone and Android QA lanes with a task-owned Host. Start with LAN unavailable on the phone. On the Host, open **Connections & devices**, generate a private-route code, and pair the phone. Compare the fingerprint, approve the device, and open the Host Feed. Record the approved device ID privately from Devices or `deepseekbot devices`.

Join the Host's Wi-Fi and enable the Host's **Same Wi-Fi** route. From the phone's Environment picker, choose **Add computer** and scan a fresh LAN code for that same Host. Check for one Environment row and the original approved device ID. Force-quit the app on iPhone or force-stop on Android, relaunch on Wi-Fi, and open the same Host Feed. In connection details, test each saved route. Switch to cellular with Wi-Fi disabled, relaunch, and verify the private route reads a fresh Feed event with the same approved device ID. Return to Wi-Fi and verify the LAN route still works. Clear any manual route pin before testing automatic failover.

For recovery, reproduce with a previously affected build on a disposable pairing. Upgrade in place before any unrelated save can remove the old record. The pairing and device ID must survive the first relaunch without approval. If all saved addresses are unusable, the Environment remains visible offline, and a fresh LAN code for the same Host restores access. Keep iPhone and Android evidence separate and redact QR payloads and credentials.

## Private relay revocation

Use a task-owned v3 relay and Host, with two updated phones and two approved pairings on that Host. Confirm both can exchange messages. Revoke phone A from Devices or with `device-revoke <id> --confirm`. The CLI should report `relayAdmission: removed` after the relay acknowledges.

Close and reconnect both clients. Phone A's next relay upgrade must receive HTTP 403. Phone B must open a new channel and receive a Bot reply without a new pairing code. Restart the same relay with its data directory and wait until the Host reports Connected again before reconnecting either phone. Record Phone A's HTTP 403 and Phone B's Bot reply on that same relay control session. The Go restart test and relay conformance check qualify the protocol. Record native Bot-reply evidence separately.

Set `BOTHARNESS_TEST_GO_RELAY` to an absolute path to a local Go relay binary when running `packages/core/test/private-relay.test.ts`. The integration test exercises the Host's encrypted gateway with both the Go relay and the legacy Node relay.

While Phone A is connected through the updated Go relay, revoke it and confirm that it shows the pairing refusal and **Pair again**. Repeat after force-stop and relaunch with the saved pairing. An upgrade `403` followed by the relay's structured admission refusal shows pairing guidance in Feed and Connection details → Test connection. Send is disabled. `device-probe` using that saved pairing returns `device-unknown`. Repeat with an older relay that closes the socket without providing a structured refusal. A plain `403`, `429` or `503` retains **Retry**. Stop the Host with Phone B still admitted and verify that it shows **Retry**, then reconnects with the same pairing when the Host returns.

Unpair a connected phone from its Environments menu over the relay. The Host must list it as revoked and the phone must show no notice. Repeat with the Host stopped: the notice says the computer could not be reached.

On Android, select **Pair again** and scan a fresh code with the revoked pairing still saved. Verify that the Host receives the new request, compare the device fingerprint and approve it. The phone must open the same computer from the single existing environment row. Confirm the new device ID in Devices and verify that the original ID remains revoked.

## Terms

- Pairing
- Paired Device
- Host Relationship

## Self-hosted phone peer ICE (#5710)

In the Android and iOS device queues, pair an updated phone to an updated task Host through Docker relay. Capture Host and phone DNS and UDP traffic while sending a marked Bot DM and receiving its reply. Run once on separate networks with `deepseekbot private-peer disable --confirm`, then reopen the phone and verify the relay carries the reply. Repeat with `clear-stun --confirm`, verify that neither side contacts a STUN server, and check that a reachable same-network pair can open the direct channel. Repeat after `set-stun <test-server> --confirm` with a controlled server and verify that all server discovery traffic goes only to that address. Keep Android and iOS results separate. Confirm ingress with the same default and exercise Quick/Named and official Connect as controls.

## Owner sign-in over HTTPS (#4900)

In the shared device QA lanes, use two isolated Hosts with separate Feed markers and trusted HTTPS addresses. On each platform, start without a saved Host, then open **Pair with your computer**, type the Host's HTTPS address into the scan-or-enter field and choose **Connect**. Choose **Sign in with username and password**, sign in with the Owner username and password, and open **View Host fingerprint** to compare it. **Approve on the computer** must show where to open the pairing code and return to the scanner. Repeat with a member username and confirm the member path continues to the password change. A Host without password sign-in must show the scan-a-code guidance before any password field. Paste an invitation link into the same field and confirm it opens member sign-in. The Host records an Owner password-enrolled device and the phone opens its Feed. Open the workspace drawer, choose **Add computer**, and sign in to the second Host through the same entry. Open each Feed and verify the markers stay scoped to their Host. Confirm a duplicate attempt leaves the original saved grant intact.

Exercise an untrusted certificate, a redirect and a changed key for a saved Host. In each case, verify the Host receives no password. Correct a wrong credential and retry with the address and username still populated. Verify QR pairing, fingerprint comparison and approval from the same menu. Repeat the form with the software keyboard and default, intermediate and maximum text sizes in both themes. Save redacted visuals for the menu and form on each platform.

For #5047, use the navigation bar Back from each chooser option and confirm the same Host chooser reappears without re-entering the address. Repeat with iOS edge swipe, Android system Back and iOS accessibility Escape. Navigation bar Back from the chooser returns to Pair. The Scan code action still returns directly to Pair, as does Back from the scan-a-code guidance when discovery reports password sign-in is disabled.

## Connect desktop self-check (#4170)

In a task-owned signed-in Host, open Connections → Tobs Connect and verify automatic check progress after sign-in/connector recovery. Compare the card and `deepseekbot connect-check` with `connect-status` through the same authenticated Host. A running connector alone must remain neutral. Require relay online plus a fresh Host-pinned public encrypted handshake before success; observe checked time and copy only bounded diagnostics. Inject task-owned DNS/TLS/HTTP/handshake failures, retry after recovery, expire the observation and fail the snapshot/retry request: none may retain green success. Opening the dialog must not start extra probes. Transient public failures retry at most four attempts with 1/3/6-second waits within the same 20-second deadline; certificate/identity failures refuse immediately, including incomplete certificate chains. Handshake payloads are limited to1KiB without compression before Noise decoding. A stale checking snapshot must allow retry when no local request is active; manual requests time out after25seconds and abort on card close. Each completed check refreshes the account computer list once without closing an existing management confirmation. A health refresh that interrupts a post-revoke list read must start a replacement read and leave controls usable. Do not change production DNS, other Host bindings or device grants. Record official-service versus isolated transport-fixture proof separately; desktop self-check does not qualify every phone network or reproduce a customer fault.

## Mobile app installation guidance (#4737)

Open Mobile app in the Control Rail, then choose Start pairing to open the
installation guide in Connections. In both views, verify the first Android
link opens the Tobs listing on Google Play and iOS opens TestFlight. Check that
Discord and the QQ group number remain visible under the Android beta guidance.
Copy the QQ group number and confirm it matches the displayed number. Repeat
the visual check in light and dark mode and in English and Chinese. The guide
stays on its installation step when opening an external link.

## Advanced connection guidance (#4078)

For public direct (#5691), open **Bot settings → Connections & devices** on a fresh Linux VPS Host and select **Public direct connection** under **Advanced**. Choose **Enable public direct connection** once. Confirm the status remains unready before trusted HTTPS reaches the Host and that no QR is visible in that setup. Compare the visible status with `tobs devices` and require `direct` to reach `connected`. From outside the VPS verify the same origin returns 404 for `/api/botharness/devices`. Scan the code from Android and iOS over mobile data, compare the fingerprint, approve each exact phone, and require a real Bot reply. Restart the Host Profile and check both phones reconnect without a fresh scan. Revoke each test device and require reconnect refusal.

For the occupied-port check, stop the direct route and wait for its listener to release TCP 443. Start a competing listener on that port, resume the direct route, and verify the Host reports that the port is busy. Stop the competing listener before repeating the check with inbound TCP 443 closed. Only expose the dedicated edge and retain redacted evidence.

For each readiness failure, compare the code in `tobs devices` with the activity log and verify that the recovery text matches the status block in English and Chinese. During repeated checks with the same failure, expect one coded entry. In light and dark, the route details show one **Private connection (recommended)** heading and one **Unavailable** label in the public direct route row. A Windows Host without a direct edge binary can drive the same UI with `direct-binary-missing`.

For Docker relay, follow the [claim and pair guide](../../../../docs/private-relay.md#claim-and-pair) from **Bot settings → Connections & devices**. Check that the phone pairing sheet points to that same view in both languages and that the private pairing hint names **Manage Docker relay → Show phone pairing code**.

Open Settings → Connections & devices and find Advanced below Recommended. Choose Your own domain or Your own reverse proxy directly, return without mutating prepared routes, and check the existing private-mode replacement notice before choosing Docker. Invalid origins, untrusted certificates and failed DNS/proxy checks must provide an actionable next step and deployment guide, never a QR before verification. Tailscale setup shows its mobile VPN limitation even when its route is ready. Use a task-owned HTTPS ingress through the existing owner, compare both fingerprints, approve exactly one Simulator device and observe real Host Feed; separately qualify LAN/Tailscale presentation. Record external edge versus Named/Docker provider coverage, preserve other routes and release owned resources.

## Host grouping and scoped management (#4076)

Use the Environments panel plus to pair two disposable Hosts, then choose **Remove…** in each remote Host’s menu: Settings opens Connections & devices with that Host’s row expanded and focused, and nothing is removed yet. Give one Host LAN plus another existing supported route and verify a single row with current/verified/unreachable/unchecked route observations. Match account grouping using authenticated registration Host ID plus pinned key; same names or addresses and mismatched keys must not merge, and discovered unpaired entries have no management controls. Expand the selected Host in **Other paired computers** (its only management row; a computer on the account links to it through **Connection details**), test an alternative route, and compare `connection-hosts`/`connection-host inspect` through its explicit Client ID. Confirm that the row’s **Remove from this browser** revokes only this browser’s grant and leaves Host data and the other Host intact, while CLI `connection-host remove` keeps the grant. A Team member Host offers **Sign out** instead. Separately revoke a disposable device on the selected target, then stop one owned route while preserving an alternative. Current-route interruption must remain unconfirmed until observed, never a fabricated success. Keep all credentials/private names out of published screenshots and report account-fixture versus official-service evidence separately.

## Simple phone connection choices (#4075)

Open Settings → Connections & devices. Recommended contains Quick connect, Tobs Connect and Same Wi-Fi. Advanced contains Tailscale, Your own domain, Your own reverse proxy and Docker relay. Both groups are visible and each ListCard row opens its own setup steps. The method chips describe reachability, accounts, address stability and prerequisites. Scroll below the cards to Existing connections and check the active routes, device actions and computers on the account. With a ready route, the QR and copyable eligible HTTPS address sit above the cards. Turn on Owner password sign-in and verify its setup opens while the pairing QR stays mounted. From the intro Phone step, Quick connect starts the tunnel and opens the QR automatically. Check that approval leaves the step incomplete until the paired phone reads Feed. Other methods opens Connections, and Skip advances without preparing a route. Selecting Connect must not sign in or publish until “Sign in and connect this computer” is pressed. Verify unavailable service and capacity refusals retain truthful state, show linked-computer management on a newly received account limit, and allow Quick fallback without sign-out or stopping another route. Only a ready route enables Continue; account login alone is not phone completion. Use disposable test accounts for real capacity → unlink → reconnect acceptance; isolated identity/relay fixtures do not qualify the official service or physical devices.

## Tailscale restart and stale routes (#3565, #3566)

On a task-owned Host and isolated Serve fixture, enable automatic publishing, then restart the same Profile on a new Host port. The owned HTTPS port must remain unchanged and no `off` may precede publication. Refuse the publication command and require the old route and ownership record to remain; restore command access and retry. Repeat with unavailable or malformed Serve status after a successful command: report failure, retain ownership and recover on retry. An externally edited mapping must be preserved.

Include a separate unowned loopback proxy to a closed port. Connections → Tailscale must show its URL and target port as unavailable even while the current route is ready; `deepseekbot phone-route` must report the same `staleRoutes`. Restore the target listener and require the warning to disappear after the five-second check cache refreshes. The check must not publish, delete or adopt that route. Capture both themes and read the browser console. Process fixtures qualify the Host/CLI/Client path only; actual macOS Tailscale daemon and native phone reachability remain separate checks. Never use the Human's existing Serve rules as fixtures.

## Connection recovery (#2731)

For foreground live-stream recovery (#3336), run `pnpm exec vitest run apps/mobile/test/host-client.test.ts apps/mobile/test/phone-connection-recovery.test.ts`. In the assigned Android lane, record a matched background/foreground sequence with a populated Channel, then produce a fresh Host event after returning and verify it arrives without manual retry. Repeat across two paired Hosts and rapid resume cycles. Distinguish silent socket loss from a delivered close callback; capture reconnecting status, retained content, and canonical event IDs. Repeat with an accepted request in flight. Check that the Feed reconnects while the original request settles, and that the write is attempted only once. Source tests qualify neither Android suspension nor native before/after evidence.

Run `pnpm exec vitest run packages/client/test/phone-route-recovery.test.tsx apps/mobile/test/phone-connection-recovery.test.ts apps/mobile/test/connection-banner.test.tsx` for deterministic route loss/restoration, foreground and periodic silent-loss probes, saved-route switching, revoke refusal, stale settings and QR retry/invalidation. These tests do not qualify OS VPN transitions.

Run `node scripts/e2e-phone-recovery.mjs --name <n> --theme light` (and `--theme dark`) against a task-owned isolated Web Host. It temporarily enables only that Host's LAN access, uses a real pairing offer, injects browser-scoped status/offer failures and route removal, then restores LAN state. `--before --bundle <exact-base-client.js>` replaces only the matching served UI module for baseline captures. Evidence is cropped to exclude QR payloads and fingerprints. On Connections → Manage, also expand Tailscale and verify the Host's actual port. Cached devices remain on a failed status check, status becomes unknown and Connect a device is disabled; Retry after restoring transport must clear the warning. A failed offer has Retry without a loading label. Route changes hide the old QR/link and offer regeneration. Keep screenshots, ARIA, console and canonical route/device reads; browser-injected failures do not qualify OS networking.

In the designated native QA window, retain pairing and cached Host content while disconnecting/restoring Tailscale on each end, moving between Wi-Fi/cellular, and foregrounding after a silent loss. Retry must resume the same paired device; only an explicit revoke asks to pair again. Repeat Connect and encrypted LAN loss/restoration, both languages/themes and larger text; restore original OS networking. Keep Android, iOS and Human acceptance separate. Never alter another task's Serve mapping, phone data or shared Host.

## QR images and connection guidance (#2614)

Use the existing pairing → fingerprint comparison → exact-device approval → visible Host content journey. Input method and network route are independent: selecting a QR image must not change the offer's authority or route policy.

1. On the Web Client, open Bot settings → Connections & devices → Manage. With only loopback available, **Connect a device** is disabled. **Same local network** offers explicit **Enable local access**; **Through Tailscale** offers **Show connection steps**. Opening this page or the Tailscale disclosure must not publish a route. LAN readiness must not complete the Tailscale steps.
2. Enable local access visibly. Confirm the listener through `device-lan status`, then open **Connect a device**. Check the dialog names the actual offered connection types, has **Copy pairing link**, and explains image input. Repeat with Tailscale only and both routes. A published address is preparation, not phone reachability evidence. Capture matched base/candidate light/dark screenshots with all QR payloads, fingerprints identifying personal devices and private addresses excluded from public evidence.
3. In the assigned native device window, save a fresh task-owned QR image locally, open either mobile connection entry and tap **Choose QR image**. Use the system picker. Recognition must automatically reach the existing fingerprint/approval flow; approve only the verified task-owned key and require visible Host content plus canonical paired-device evidence. Repeat with camera permission denied, without granting it. The image stays local.
4. Cancel the picker; select an image without a QR code; select an image containing multiple distinct codes; select an unsupported QR and an expired pairing QR. Require appropriate refusal/recovery, no unexpected paired device and a successful fresh-image retry. Tap the image action twice and navigate back during picking/decoding: no second picker or late pairing may start. Retest camera, paste and direct links separately.
5. On native Android and iOS, exercise light/dark and default/intermediate/maximum system text, visible image action and errors, and keyboard-open paste submission. Native picker/decoder evidence cannot be replaced by a Web export or mocked decoder. Keep unavailable platforms explicitly untested.
6. Qualify actual LAN and actual Tailscale separately through the same approval/content flow. Preserve existing service mappings, pairings and phone data. Revoke only task-owned test devices and restore task-owned network changes. An expired code shows **New code**; a failed LAN enable remains retryable, and a listener without a local address explains how to recover.

## Encrypted LAN (#2599)

Reserve the native QA lane before starting a Host, build or device. New native builds are required for `LanChannel`; record iOS and Android separately.

1. Connections → Manage starts with local access off. `device-lan enable` without `--confirm` refuses. Capture the matched base/candidate Devices states.
2. Enable local access visibly. Choose **Use the same Wi-Fi** in the installed app, scan the computer QR and approve the exact phone key on the computer. Capture both themes and default/intermediate/maximum text. Exclude QR payloads and private addresses from public evidence.
3. Without WAN, read the real Host Feed over LAN. Separately, with a reachable model, send a marked DM and verify the visible reply and canonical timeline. A model failure is not a LAN failure.
4. Restart both peers; trust and the logical Host remain. Revoke the phone; streams close and reconnect refuses. Disable LAN and verify port release while independent remote access remains.
5. Wrong Host pins, legacy pairings without keys, reused and expired offers refuse. Denied local-network permission shows recovery guidance. This slice does not add mutation replay or proactive handover.

A Human pairs the phone app with their Host by a one-time QR code, and the phone keeps working across Host restarts until the Human revokes it. The phone holds a per-device credential and talks only to the device gateway (`/botharness-device/*`, [ADR-0199](../../../../docs/decisions/connections.md#adr-0199)).

## Sub-features

- `phone-entry`: Control Rail → Get the mobile app → Start pairing opens the standalone Connections dialog. Every phone entry first displays the shared iOS/Android installation guide. Only App installed, start connecting may proceed: an existing ready route then opens the QR directly. Check its expiry, copy link, and **Or enter this computer’s address on the phone** below it when an eligible HTTPS origin exists. Verify the address copy action and that Owner password setup opens over the QR when sign-in is off; otherwise preparation appears without automatically publishing. Bot settings → Connections & devices opens the same dialog without the settings sidebar. Verify a named Host, exact-device approval and actual phone Host Feed; close/back must leave the route running. Reopen to inspect pending/paired devices. QR/offer/credential creation alone is not connection proof. Web-only fixtures do not qualify native scanning or physical connectivity (#4071).

- `full-client-removed`: no settings/chat/Inbox/routine/create action opens the full Host WebView; old `/full-client` deep links cannot load it. Private input directs the Human to the Host or Tailscale browser.

- `offer` creates a one-time pairing offer (5 minutes) with a QR code and a `deepseekbot://pair?p=…` link.
- `app-variant` routes external public links to store and `deepseekbot-dev://pair?p=…` to Dev with both apps installed. Rebuild both variants in place; preserve each login and pairing. In-app QR/paste accepts either scheme. Check cold/warm external opens, existing/new pairing, wrong/expired payload refusals, each bundle-ID auth callback and share return; `exp+deepseekbot` must open Dev. Record exact source/binaries and actual foreground app. Configuration/unit passes alone do not qualify native OS selection.
- `pair` redeems the offer once; a second redeem answers `401 offer-invalid`.
- `link-errors` words a refusal by how the phone got the offer: a pasted or opened link that is broken, expired or already used says the link is wrong, and a pasted one empties the field; a scan keeps the code wording.
- `manual-input` keeps the empty link field and Pair button above the Android keyboard. A manually scanned or pasted offer registers the phone, loads the Host roster and survives app process restart.
- `cloud-exit` leaves the native pairing modal before opening Cloud services, so Workspaces exposes a visible, operable drawer.
- `fingerprint-steps` opens a fresh encrypted invitation. For QR images, pasted and opened links, the link form is replaced by a focused computer verification page with all 64 fingerprint digits, selectable grouped text and native actions. Expand/collapse the explanation without granting trust. A mismatch or Back must cancel without opening a channel; a fresh invitation still works. Explicitly compare with the trusted Host, tap Fingerprints match, then compare the full phone fingerprint with Host Devices and approve only that key. The phone waits without a second trust action and remains cancellable. Check light/dark and default/intermediate/maximum text; compare full fingerprints before scrolling to reachable actions. Both account and direct-link routes use the same verification view.
- `pair-return` uses the existing assigned iOS Simulator: compare the real Connect Host fingerprint, approve the exact displayed device key, then immediately open Chats, Settings (close and reopen) and Activity without restarting/reloading the app. Require no `sheetPresentationController` error or blocked taps. Repeat with the first-use notice unread/read, light/dark and default/intermediate/maximum system text. `apps/mobile/.maestro/sim/pairing-return.yaml` runs the post-approval interaction check without launching or clearing the app; keep native approval and capture evidence alongside it.
- `roster` shows the Host's PersonaBots in the app through the gateway, with the live stream.
- `restart` keeps the phone connected after a Host restart without pairing again.
- `devices` lists each phone with its pairing and last-seen time.
- `revoke` refuses the phone's next call and closes its open stream; the app shows "Pair again".

## How to get to it (user POV)

- Computer: Bot mode → settings → Connections → Same Wi-Fi → Enable and continue. The dialog shows the QR code, full Host fingerprint and exact pending device approval. Ready routes skip preparation. Existing connections retains the route and account controls. The paired-device list has Revoke.
- Phone: first use opens "Pair with your computer". From an existing session: Workspaces → Computers → Pair a new computer. Scan the code or paste the link, then tap Pair. Cloud → Join by link or QR is the separate cloud invitation path; its preview identifies organization membership versus one-channel guest access. The category tabs are the first drawer row; swipe, backdrop, Android Back and accessibility escape dismiss it.

## Driving it with verify-app

Native steps belong to the designated [shared device QA runner](../../../../docs/agents/device-qa.md). Submit them to the queue before starting a Simulator, Metro, native build or Host. The commands below describe the runner’s tools.

Both journeys own their Host: they launch a fresh instance on a free port, restart it and stop it.

- **Phone UI.** `pnpm build`, then `node scripts/e2e-mobile-pairing-web.mjs`. It exports the app for web, serves it from a phone origin at a 390 × 844 viewport, pastes the pairing link, taps Pair, restarts the Host, revokes the phone and checks every step on screen. It first pastes a broken link and checks the link wording and the emptied field (`badLinkNamesTheLink`, `badLinkClearsField`, light and dark screenshots). It prints JSON with `"result":"pass"` and `offerSingleUse`, `reconnectedWithoutPairing`, `listedWithLastSeen`, `revokeClosedStream`, `credentialNotInConsole`, `noPageErrors` and `credentialNotInHostLog` all `true`. Screenshots, ARIA trees and the console go to `.humanlayer/verify/mobile-pairing-web/evidence/`. `--skip-export` reuses an existing `apps/mobile/dist-web`; `--keep` leaves the Host running.
- **Native app (Mac).** With a development build on the iOS Simulator and Metro running, `pnpm --filter @botharness/mobile e2e:ios` checks the unpaired pair screen and the refusal of a bad pasted link; `npx agent-device` drives it by accessibility ref. Commands are in `apps/mobile/README.md` ("Drive it on the iOS Simulator"). `node scripts/e2e-mobile-sim.mjs` pairs a fresh Simulator with two live Hosts by deep link; see [phone-notifications.md](phone-notifications.md).
- **Android (queued Windows runner).** Claim the matching shared lease and open the unpaired development app with Metro running. Run `node scripts/e2e-mobile-pair-android.mjs --serial <serial> --owner <task> --batch <batch> --label keyboard` with an empty field: it focuses the input, asserts that the input and Pair button are above the real IME, and keeps PNG/XML plus JSON proof. Then start an isolated Host, seed a QA Bot and let the Human scan a fresh offer or paste its link. For USB transport, add an explicit ADB reverse mapping and use its phone-side loopback origin in the offer routes; do not expose the operator token. Once paired, run the same journey with `--paired --instance .humanlayer/verify/<name>/instance.json --expect-bot <qa-bot-name> --label paired`. It requires one live device on the isolated Host, checks the visible Host and Bot, restarts the app, and checks both again. No screenshot is taken while a credential field is present. It verifies app restart, not Host restart or revoke. Chinese IMEs may compose injected hardware keys, so the runner does not automate link typing. Never erase a Human's saved pairings to prepare the unpaired check.
- **Protocol.** `node scripts/e2e-device-pairing.mjs --home <dir> --port <n>` drives the same flow over HTTP and the WebSocket, including a device call under a tailnet Host name and a refused upgrade after revoke.
- **Web Client.** `node scripts/verify-app.mjs shot devices --name <n> --bot-mode --locale en --click "Bot settings" --click Connections --click-text Manage --click-text "Enable local access" --click-text "Connect a device" --click-text "App installed, start connecting" --click "Scan the pairing code" --wait "Pairing QR code"` opens the QR dialog on a Host with a usable LAN address. When only loopback is available, Connect a device stays disabled and the connection entries explain preparation. Open Show connection steps to verify the independent Tailscale flow. Record real phone reachability separately from Host route preparation.
- **Hosted Connect section (#2387).** Open Bot settings → Connect for "Connect without Tailscale". Without a deployed relay, launch with local stand-ins: `DEEPSEEKBOT_CONNECT_RELAY` pointing at a fake relay, a `NODE_OPTIONS=--import` preload answering `api.workos.com`, and `DEEPSEEKBOT_CLOUDFLARED` pointing at a script that prints `Registered tunnel connection` to stderr. Then `--click-text "Sign in" --wait-text "<user code>"`, approve in the stand-in, and `--wait-text Connected`; the Tailscale warning disappears and a new offer carries the Connect route. Against the real relay, `deepseekbot connect-sign-in --wait` does the same from the CLI.

## Connection routes (#2784)

Bot settings → Connections & devices groups inbound methods and existing connections. Same Wi-Fi and Tailscale open separate setup guides. The Environments plus opens desktop joining. On mobile, open the environment menu → Connections: verify current route, full saved addresses/ports, copy, and explicit test feedback without changing the selected environment.

## Unified onboarding and selected Client (#2793)

In two isolated Hosts, create a known empty Channel on the inviting Host. From Connections choose Same Wi-Fi. Verify no listener was enabled before Enable and continue. Verify the ready QR and any eligible address are above the method cards. Open the address option and compare each HTTPS origin with the current Host’s member sign-in addresses. Verify the Owner password sign-in status and open its setup in place. Paste its private link into the other browser's Environments plus dialog. Compare the full Host fingerprint, confirm, then compare and approve the exact device fingerprint on the inviting Host. The receiver must display success only after reading the Host Feed, and its sidebar must show the known Channel. The invitation must track its own receipt, not any new device. Refused, superseded or unknown receipts remove the old QR.

Close the invitation and produce another pending request: the ordinary workspace's Pending requests control must appear without opening a modal or moving focus. Click it, close it without approving, then reopen; the exact request remains. Complete approval, check it disappears, and capture the request and completed views without live links/QR payloads.

Repeat through `connection-clients` and `connection start/status/confirm/cancel --client-id <id> --connection-id <attempt>` on the receiving Client's serving Host. Read the link from a private file. Compare both identities through the existing invitation/approval owner. `connected` requires the browser's saved Remote Host and real Feed; verify the same Channel visibly and through the Host owner. Include offline target, reply-delivery timeout and cancelled redemption; none may save late credentials. Existing saved credentials survive a later Feed timeout and the UI must explain how to reopen them. See [CLI instructions](../../../../docs/bot-cli.md#connect-a-selected-browser-client).

The LAN gateway accepts supported browser origins and the fixed desktop `dsh-app://app` origin; test unrelated and malformed origins, Cookie and Authorization refusal. Source tests for the desktop Origin do not qualify a running native desktop build. Tailscale/Connect variants and Tob permissions remain follow-up slices after Human feedback on LAN and selected-Client enrollment.

In the assigned native lane, pair over LAN, enable managed Tailscale, and confirm the phone learns the address without a second enrollment. Leave Wi-Fi, then return: the same pairing recovers and eventually prefers LAN. Repeat with an upload in flight; optimization must wait and must not replay the write. Check light/dark and default/intermediate/maximum text. Tailscale startup recovery, occupied publishing port, and disable preserving another service require an isolated test publication. Expo Web screenshots are layout evidence only, not native/network qualification.

## Pair modal to Cloud services regression

In the assigned native QA window, use the signed-out app without redeeming a pairing:

1. Cold launch → Join with invitation → Connect a cloud service → Workspaces. Confirm both drawer tabs and a reachable action.
2. Computers → Pair a new computer → Cloud services → Workspaces. Confirm the drawer is visible above the page; tap Manage cloud services and check it closes the drawer.
3. Return to Join with invitation, then Connect a computer → Cloud services → Workspaces. This covers the target not already in the stack. Close with a left swipe, then Back must return to Join with invitation without a residual Pair modal.
4. Capture matched light/dark before/after screenshots. A drawer store reporting `open: true` is insufficient: the native modal can cover the root overlay.

Cloud services exits the pairing form; its unfinished local inputs are not saved. These empty-form navigation checks do not prove in-flight pairing cancellation or return to an already paired Computer. Keep those, Android and physical-device checks separate.

## Optional phone statistics

Settings shows a default-on switch at the bottom with collapsed details; pairing has no statistics control. Saved opt-outs remain off. In the shared-device QA lane, follow [the mobile statistics acceptance path](../../../../docs/mobile-statistics.md#runnable-device-acceptance): verify the one-time Web-aligned notice, privacy/source links, Settings navigation and persistent dismissal (not a collection gate), prove zero vendor requests after opt-out, then enable tagged QA and correlate pairing, live Roster and first-chat events with PostHog. Repeat on physical iOS and Android. Capture both supported languages and opt-out while offline. Web exports and injected-sender tests do not qualify device delivery.

## Contextual creation (#2195)

In the assigned UAT device window, preserve original accounts, pairings and files first. Capture baseline and candidate on the same installed native build. From Chats select Computer, All and an owner Organization, then open the separate bottom **+**. Check scoped actions; All must ask for a target even when only one is eligible. Dismiss via close/back/backdrop without changing tab or writing. Repeat on Activity and confirm inherited source and pending badge remain unchanged.

Use only designated empty test fixtures. Through the visible Computer creation flow create a message-free Channel and open the result; independently read its ID/name/membership from the Host API/CLI. Through the Cloud form create one uniquely named UAT Channel and verify its Organization/account and returned ID through the public API. Retry a pending request explicitly without duplicates. Member and channel guest controls must not expose owner actions, and direct public writes must be denied. Test source/account replacement during preflight and form entry as refusal, never fallback. Do not send messages or invoke models for these cases.

Record default/intermediate/maximum text in both themes, reachable labels, keyboard-open submit and final-row safe area. Inspect screenshots, save menu interaction video, and separately disclose Android/phone/screen-reader/Human gaps. Delete only disposable Host resources through their owner API; if the Cloud service has no deletion contract, record the bounded retained test Channel rather than editing storage. Revoke only task sessions/grants and restore original app state, preferences, QA branch and lane.

## Gotchas

- Neither journey needs a model credential.
- The Devices row title and its button are both "Connect a device", so `--click "Connect a device"` lands on the title text; `--click-text` only matches buttons.
- A browser cannot set headers on a WebSocket, and the web export runs the native carrier unchanged (`apps/mobile/AGENTS.md` keeps web-only code paths out of the app). The journey's phone origin therefore adds the `Authorization: Device …` header it last saw on the app's own unary calls to the stream upgrade, standing in for the native WebSocket header. After a revoke it forwards the same revoked header, so the refusal is real.
- The journey rewrites the pairing link's routes to its phone origin, so it does not prove route choice; `apps/mobile/test/host-client.test.ts` covers that.
- The camera scanner, Keychain/Keystore storage and the native WebSocket only run in a development build on a phone; see `apps/mobile/README.md`.

## Docker private connection (#3746)

For relay refusal diagnostics (#5423, #5424), use a disposable relay and Profile. Keep the owner's original control socket open while restoring the same claim on a second Host. The Docker relay panel and activity log show that another control connection is active, and `deepseekbot devices` reports `private-relay-busy`. Close the old socket and observe automatic recovery. Repeat with a disposable released claim for `private-relay-owner-refused`. On the native phone, scan a QR with a refused relay admission token, confirm the Host fingerprint, and check that the pairing notice says to check that the computer shows Connected and retry, or ask for a fresh code. Verify Retry stays available and copied error details say `private-relay-admission-refused`. Scan a fresh valid code in the same screen to complete pairing.

On a claim already using per-device admission, preview and confirm return `private-relay-already-per-device` with a message that no migration is needed. A connected v1/v2-only relay returns `private-relay-v3-unsupported`.

For automatic relay migration (#5689), start with exactly one approved legacy device in the migration preview. Verify that Connections and `deepseekbot devices` both show shared admission while that phone can still read Feed. Reconnect the same pairing with a v3-capable Client and verify both surfaces switch to per-device admission. In a separate disposable claim, leave a legacy phone in the roster and use `deepseekbot private-connect --relay-admission v3` to list it. Confirm with `--confirm --revision <revision>` from that listing. Check the new mode and reconnect the affected phone on the upgraded app without scanning again.

In Settings → Connections & devices → Advanced, select Docker relay. Verify the public-endpoint prerequisite appears before claiming. Deploy on an existing reachable HTTPS endpoint; unreachable endpoints must fail visibly. Paste the full one-line connect code into the Connect code field, select Claim and connect, wait for Connected, then show the phone pairing code. Verify an expired code shows the reissue command for its Host name. Use a legacy setup key exposes the existing two-field path. Compare the full Host fingerprint, approve the exact phone key, and send a Bot message from the native phone. Require the actual reply and canonical Host facts with official login/discovery/relay unavailable. Retain failed attempts and verify duplicate claim, unauthorized admission, restart persistence and revocation. Local protocol tests do not qualify this native journey.

## Quick Tunnel entry and recovery (#4072)

From Mobile app → Start pairing → App installed, start connecting → Quick Tunnel (no sign-in), verify no publication before the explicit create action and show the temporary-address notice. Pair only after the existing owner verifies the public route; exclude LAN/Tailscale from this journey. Read the actual native Host roster, restart the task Host/tunnel, and scan a fresh invitation to the same pinned Host: retain the Host row and valid device authorization, update the route, then cold-reopen the App. Explicit stop must prevent restart restoration. Record coded provider failures and uncertain-operation outcomes without claiming success or replaying writes. Use existing CLI private-tunnel enable/devices/disable and existing pairing-route-update tests; preserve other routes and shared resources.

## Optional intro phone step (#4073)

On a fresh Profile, open the Phone step in the Desktop intro. Skip for now must advance without creating an invitation, route, listener or login. Back returns to Phone. Connect phone opens the shared Connections dialog as the only dialog; Close returns to the same intro step and permits retry.

From the phone Control Rail, Connections settings and intro entries, verify the same installation guide inside the dialog, with working iOS/Android download links and no invitation before explicit App installed confirmation. Repeat with an existing ready route. Confirm that the QR opens directly after installation confirmation and that any eligible address and Owner sign-in status appear below it. Back, Close and reentry must not bypass the guide.

Create a Quick Tunnel explicitly, pair the assigned Simulator through the normal encrypted enrollment and compare the full fingerprints. Approval alone and another device's Feed acknowledgement must not complete the step. Open the intended phone's Bot list: its mobile Host client loads and publishes the actual Bot/Channel roster, then reports the read through its authenticated device gateway. Verify `devices.devices[].feedReadAt` for the exact redeemed device and the Desktop success state; Continue is explicit. Reopen and Back preserve the grant and route. Revoked grants must not produce completion. `device-probe --device-file` exercises the same read/acknowledgement owner without a model; `feedRead: unsupported` or `unconfirmed` is not a successful acknowledgement.

Capture EN/ZH, light/dark and constrained Desktop layouts without QR payloads, credentials or unrelated native Hosts. Record native source and build: older mobile builds do not send this acknowledgement, and deep-link Simulator enrollment does not prove physical camera scanning. Revoke/remove only this task's device and release its Host/tunnel/Metro/driver under the assigned device lane.


## Computer intent in shared Connections (#4074)

From Settings → Connections & devices, select an inbound method and use Back to return to the method list. From Environments → Add remote, confirm one field accepts a pairing link, Team invitation or HTTPS address. Cancel an unfinished enrollment and verify it creates no saved Host. A ready phone route must not publish a reciprocal route or bypass the Remote Host identity check.

Use two isolated Hosts and one browser served by the joining Host. Create an invitation on the target Host through its existing owner, paste the link into the computer flow, compare all Host fingerprint digits, and compare/approve the exact pending device key on the target. Verify the target name during confirmation and approval, then the actual known Bot/Channel roster in the joining browser before reporting connected. Read the original serving Host's routes and grants: they remain unchanged. The credential belongs only to the selected browser origin; a fresh browser context must not inherit it.

Repeat enrollment in a second isolated browser context with the existing targeted `connection-clients` and `connection start/status/confirm/cancel` CLI. Never print the private link or credential. Missing Client, stale request, cancelled confirmation and late responses must not save to an unintended Client. Existing public-seam tests cover deterministic refusals; preserve real two-Host UI/CLI evidence, no-publication checks and teardown. This Web Client interaction does not change native phone enrollment; distinguish its browser evidence from assigned Simulator and physical-device acceptance.

## Account environment diagnostics (#4128)

On both native platforms, pair/account → choose a synthetic computer → Add. Refuse the offer with a controlled HTTP502 or DNS failure containing sentinel credentials/private URL text. The correct failed row keeps its short summary, View details expands request stage/time/category/status in the same scrolling list, and Copy diagnostics places the same safe facts plus app/OS identity on the real clipboard. No sentinel, raw body, address, email or credential may appear. A second computer's report must remain independent; a new attempt and Refresh must clear old details/copied state. Refresh failure preserves cached rows and offers its own account diagnostic. Clipboard failure leaves a retry action.

Development-only native fixtures: `/qa/account-actions?scenario=connection-diagnostics`, `connection-diagnostics-network`, `connection-diagnostics-session`, `connection-diagnostics-invalid`, and `connection-diagnostics-list`; existing `__DEV__` plus `.dev` gates remain required. They exercise the production account request owner with controlled request responses; they qualify native rendering/copy, not the real Connect service. Run `apps/mobile/test/connection-diagnostic.test.ts`, `apps/mobile/test/connection-failure-actions.test.tsx`, `apps/mobile/test/account-panel-ios-integration.test.tsx` and account/pairing regression tests. Native acceptance covers light/dark × default/intermediate/maximum Dynamic Type, bottom action reachability, return/reopen and real clipboard readback. Record actual binary/JS source and Android UNTESTED until its queue executes the equivalent steps.

## Client-local route selection (#4077)

With a saved route that never answers and a reachable alternate, check that the first valid answer after the 500 ms head start starts verification immediately. After the silent probe expires, its route row shows the timeout, while a saved route that could not be probed retains its unchecked label. Verify Move up, Move down, and Reset route order in the Web list and the native settings rows. A custom computer name appears in the phone's Connections header. The fake-timer regression is in `packages/host-client/test/route-selection.test.ts`.

For silent LAN failover (#5667), open Chats and a DM on a Host with LAN and Tailscale saved. Drop LAN traffic in both directions without closing the socket and keep Tailscale reachable. Check for the reconnecting indicator while cached content remains visible, then create a chat on the Host and verify that it appears on the client over Tailscale. Record the time to the indicator and to the new chat separately. Check that the LAN row shows a timeout from the first reconnecting state. Repeat with a write or upload in flight. Verify that Tailscale restores the Feed while the original request settles on LAN with its existing deadline and a single attempt. Restore LAN inside the periodic retry back-off, then foreground the app and verify that it checks LAN immediately. Repeat with both routes unavailable to verify the existing failure and diagnostics actions.

With background connections disabled, confirm the app is on Tailscale, restore LAN, then background the app for three seconds and reopen it. Record when LAN becomes In use. A LAN answer within the 500 ms head start should win the first connection. If LAN answers later during startup probing, Tailscale can connect first and the app should promptly switch to LAN after verifying it. With LAN still silent on reopen, the app should stay usable on Tailscale. The stop/start and probe timing regression is in `packages/host-client/test/live-route.test.ts`.

Repeat with the pinned Tob tab and the same DM opened from Chats. Hold the recovery phase past 15 seconds and check that the DM header still shows Reconnecting. In the Computer's Chats view, compare row identities and order before, during and after reconnecting, including groups whose creation and activity order differ.

With two eligible routes to one pinned Host, open its Connections disclosure or native connection-details form sheet. Default is Automatic, with LAN first. Move Tailscale ahead of LAN with the route rows, close and reopen, and verify that the order stays saved on this Client. With LAN silent, cold-launch and measure time to the first real Feed. Restore LAN while connected over Tailscale and exercise app resume and a network change. Check that a recovered higher route waits for any active write or upload. Reset the order and repeat ordering through `connection-host <id> order-routes <first-origin> <next-origin> --client-id <id> --confirm` on Web. Choose one address through the Web Select or iOS pop-up button / Android single-choice menu; verify the saved preference separately from the actual current address. While both routes are live, a deliberate switch waits for the active write or upload to settle and leaves that operation on its original route. Stop only the selected task route: manual failure remains visible despite a usable alternate. Return to automatic and observe real content recovery. Repeat via `connection-host <id> select-route <origin-or-automatic> --client-id <id> --confirm`; reopen the Client to prove persistence. Another browser/phone keeps its own preference. Storage failure must retain prior selection; revoked authorization must fail on every route. Never add official eligibility to a private-only Host. Native default/intermediate/maximum text in both themes, Android and physical limits are reported separately. Remove task grants and release routes/processes under resource and device ownership rules.

### Independent private routes (#4079)

After the shared installed-App gate, add a Quick Tunnel and one private HTTPS ingress from Connections. Verify separate status rows and that stopping/resuming either row leaves the other usable. Replacement must explicitly name its effect; removing configuration requires confirmation and must not imply device revocation. Exercise `private-route list/add/replace/start/stop/remove` against the same Host. Pair an updated phone from the combined invitation, verify the real Host roster over each explicitly admitted origin, restart the Host with one route disabled, then recover a changed Quick address by same-key rescan without adding a duplicate Host. Revoke the device and verify both routes refuse. Retain uncertain-write failures without replay. Check old-reader single-primary QR compatibility separately. Follow ADR-0333 protected Profile backup before exercising migration and record restore limitations. Release both task-owned routes, gateways, processes and device grants afterward; Simulator does not qualify Android or physical devices.
