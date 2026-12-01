# Connection decisions

How phones, browsers and other Hosts reach a Host: the device gateway and its per-device credential, the one Host Feed every client reads, the routes (LAN, Tailscale, Tobs Connect, private tunnels and relays, SSH), the encrypted channel that runs over all of them except loopback and plain Tailscale, the hosted Connect service, and the durable Host Relationships between a Human's own Hosts. How it works lives in [the architecture](../architecture/botharness-architecture.md), the [Connect channel wire contract](../architecture/connect-channel-v1.md), the [LAN contract](../architecture/lan-phone-v1.md) and the [Environment panel design](../architecture/environment-panel.md); terms live in [`GLOSSARY.md`](../../GLOSSARY.md). Each section states the current decision, the reasons a reader cannot get from the code, and what enforces it. History is in Git: this file replaces ADR-0199, 0241, 0242, 0243, 0244, 0246, 0253, 0309, 0313, 0316, 0325, 0326, 0327, 0333, 0334, 0335, 0337, 0338, 0339, 0340 and 0350, and each section lists the ADRs it absorbed. Host member identity and sign-in are covered in the [Team mode decisions](team-mode.md#adr-0336).

Two rules run through every section:

- **Device Pairing is the only device authority.** A route, a relay, an account or a Host Relationship can carry or request enrollment, but only the Host's Device Pairing owner issues, records and revokes a device grant. No route keeps a second credential store, and no client holds a DSH credential.
- **Reachability never changes trust, and an uncertain write is never replayed.** Learning a new address, switching routes or recovering DNS keeps the pinned Host key and the encryption requirement. A request whose acknowledgement was lost stays unknown until the same Host confirms it; nothing retries it on another route.

## 1. A same-listener device gateway with a per-device credential

<a id="adr-0199"></a>
<a id="adr-0242"></a>
_Formerly ADR-0199 and ADR-0242._

**Private relay admission follows Device Pairing.** Each approved device reconnects with a v3 bearer derived from the existing device grant and the relay origin. The Device Pairing owner remains the durable source of approval. The Host synchronizes a bounded set of admission hashes over the authenticated control socket, and the relay acknowledges replacement only after persistence. The original shared bearer is retired at v3 activation. Pairing invitations have separate, expiring bearers and revocation cancels outstanding invitations. Relationship control uses a separate bearer derived from the pinned peer key and relationship generation. Derivation lets offline approved phones move to v3 without a rescan and avoids rolling out a replacement secret through live encrypted channels. See [the protocol and upgrade order](../private-relay-standard.md#v3-device-admission) and [#5689](https://github.com/BotHarness/DeepSeekBot/issues/5689). When a device unpairs itself over an encrypted channel, the Host commits the revocation and ends its other streams first, keeps only that channel for the reply (until the phone closes it, at most two seconds), and then withdraws relay admission. An owner revocation ends every stream and withdraws admission at once. A relay refusal alone never proves a revocation ([#5896](https://github.com/BotHarness/DeepSeekBot/issues/5896)).

BotHarness serves a device gateway on DSH's own web server under `/botharness-device`. A paired device sends its per-device credential (`Authorization: Device <id>.<secret>`) to BotHarness routes, and the gateway forwards the request to the native `/api` carrier and the Remote stream mux over loopback with a DSH cookie that never leaves the Host. The device speaks the same envelopes as the Web Client; only the prefix and the credential differ. Management (create an offer, list, revoke) sits on the authenticated `/api` carrier, so only the Human's own session reaches it.

The restricted LAN listener saves its last successful port even when off. Closing the listener disconnects LAN sockets. Re-enabling tries the same port so phones can continue to use their saved route. A busy port requires an explicit choice before it can change. The disabled preference omits the legacy `port` field so an earlier Host leaves LAN off. See the [LAN contract](../architecture/lan-phone-v1.md#authority-and-lifecycle) and [#6007](https://github.com/BotHarness/BotHarness/issues/6007).

A pairing offer is one-time and lives only in Host memory for 10 minutes. A device record holds id, name, created, last seen and revoked, and the secret is stored only as a hash and never logged or printed. Every request is checked against the current record, so revocation refuses the next request and closes the device's open streams and in-flight responses at once, with coded refusals (`device-revoked`, `device-unknown`, `device-credential-missing`). A browser pairs a Remote Host the same way and keeps its record in its own origin-local storage; the gateway answers cross-origin requests only from Host-shaped origins without cookies, and a browser opens streams with a 30-second single-use ticket because it cannot set a WebSocket header. The phone's full Host Web Client in a WebView has been removed on every route.

Why: DSH's cookie names no device, cannot be revoked per device and has no hook to close streams the mux already accepted. A second port or reverse proxy is more attack surface. The full WebView client was removed because a page loaded through a relay can be replaced by that relay.

Enforced by: `packages/core/test/device-gateway.test.ts`, `device-pairing.test.ts`, `device-pairing-resume.test.ts`, `cli-devices.test.ts`, `scripts/e2e-device-pairing.mjs`.

## 2. One Host Feed for every client; the device owns its alerts

<a id="adr-0243"></a>
_Formerly ADR-0243._

Every client reads every Host, This Host included, through one **Host Feed** over the device gateway, using the shared Host client in `packages/host-client` and `apps/mobile/src/host/`. New synced state is added to the Feed once. The Web Client moves its reads of This Host onto the Feed one area at a time. The Host decides what deserves attention from its Human Inbox; the **Device Notification Preference** belongs to each device, which pushes a copy to every Host it is paired with so the Host can decide sends while the app is closed. A phone is only ever a Paired Device. A browser on Host A is a Paired Device of Host B; A never relays B or stores B's credential. Host icons, colours and names are device-local, and the UI says This Host and Remote Host (本机 and 远程), never Computer.

Why: building every piece of synced state twice, once for the bridge and once for the phone, was the cost this removes. Attention belongs with the Host that saw the work; whether a person is alerted belongs with the device they hold.

Enforced by: `apps/mobile/test/host-client.test.ts`, `packages/core/test/cli-device-notifications.test.ts`.

## 3. Routes: LAN, Tailscale, Connect, private tunnels and SSH, chosen per client

<a id="adr-0246"></a>
<a id="adr-0309"></a>
<a id="adr-0333"></a>
<a id="adr-0338"></a>
<a id="adr-0350"></a>
_Formerly ADR-0246, ADR-0309, ADR-0333, ADR-0338 and ADR-0350, with the route amendments of ADR-0241._

One pairing can carry several routes for the same Host identity. LAN and Tailscale are independent optional preparations, and Connect has its own settings. Automatic selection defaults to LAN, then Tailscale, then Connect. Each Client can save a different order for a paired Host. It can still pin one route to force it and show failures without fallback. Learned addresses are accepted only for the same Host ID and pinned key. Switching drains in-flight calls and uploads first.

**Why:** A saved LAN address can be silent or belong to another machine after the phone changes networks. Parallel identity checks let Tailscale or Connect connect without waiting for the LAN request timeout. LAN proves the pinned Host key with a throwaway Noise key before device admission. HTTPS can use the public identity read where available. Actual device admission runs in sequence and retains its existing refusal rules.

**Enforced by:** the shared Host client, existing Client-local Saved Host stores, and the virtual-clock route selection tests in `packages/host-client/test/route-selection.test.ts`.

- **Tailscale.** Enabling persists a managed intent and publishes the Host with `tailscale serve`, keeping unrelated Serve entries. Disable removes only a mapping this owner created and still matches. The managed mapping targets an in-process ingress bound to `127.0.0.1` that stamps a process-random tag, so member password sign-in trusts only that owned hop together with `x-forwarded-proto: https`; forwarded headers or hostnames alone are never trusted.
- **Private tunnels and relays.** One private connection owner manages three slots, `quick` (Quick Tunnel), `custom` (Named Tunnel or HTTPS ingress) and `direct` ([public direct connection](#public-direct-connection), Linux only), sharing one admission token in the credentials Provider. `direct` never takes sign-in by address. The Docker private relay serves up to 16 Hosts, each with its own claim and tokens, and forwards ciphertext only. Relay or tunnel admission grants no Host control: the encrypted gateway still checks the pinned Host key and the exact approved device key. The Host Owner can opt the `custom` slot, and only that slot, into **sign-in by address** ([#5183](https://github.com/BotHarness/DeepSeekBot/issues/5183)). The slot then forwards the unauthenticated discovery `GET /botharness-device/channel` and the Noise WebSocket `GET` upgrade without the admission token, so Host Members can sign in by typing its HTTPS address. Every other path and method keeps the admission check, and a wrong or garbled token is still refused. The discovery reply keeps only its content type, cache and CORS headers. The opt-in is refused with `private-route-address-sign-in-lan` on an HTTPS ingress whose origin also listens on the LAN, because that origin speaks plain HTTP and anyone on the LAN could then rewrite the discovered Host key on the proxy-to-Host hop. It is refused with `private-route-address-sign-in-unavailable` while no password sign-in is available (Team mode off and Owner password sign-in off), and the route stops admitting by address if that later becomes true. The tunnel origin stamps channels opened by address with a process-random route tag, after stripping any client-sent route or Noise peer header, so the gateway gives them their own sign-in rate-limit keys instead of the shared loopback address. The encrypted gateway allows at most 8 of them at a time that have not yet admitted a paired device, inside its shared 32-channel limit. Channels through Connect and through the managed TLS ingress, which also reach the gateway without a token, get their own 8-channel caps, so a flood of unadmitted channels on one route can hold at most 8 of the shared 32 channels ([#5234](https://github.com/BotHarness/DeepSeekBot/issues/5234)). The trade-off: a slot is taken at the upgrade, before the handshake, so anyone who can reach the Connect hostname can keep new Connect channels refused with `503` by holding 8 idle upgrades open and reopening them as the 10-second handshake and 30-second admission deadlines close them. Admitted devices and the Host stay unaffected. Other routes keep working while the shared 32-channel limit has room; when other channels (admitted, or unadmitted on other routes) already hold most of it, the 8 held Connect upgrades can fill the rest, and new channels on any route get `403` until one closes. Before the per-route cap, the same idle upgrades filled the shared 32 channels and blocked every route. A per-client limit would need a trusted client address from the relay and is not built. A channel stops counting once it admits a device, or once a valid pairing code is waiting for Owner approval (`pair-pending`). On every route, a channel that has not admitted a device or reached `pair-pending` closes after 30 seconds, even if it keeps sending messages. Sign-in, relationship and enrollment requests each open their own short channel and finish well within that. On every route (Connect, LAN, private tunnels and the address route), only one channel waits on each pairing code, and a newer one closes the older, so a leaked pairing code cannot hold the shared 32 channels while the Owner has not answered ([#5212](https://github.com/BotHarness/DeepSeekBot/issues/5212), [#5231](https://github.com/BotHarness/DeepSeekBot/issues/5231)). A phone admits device connections one at a time. Its parallel identity checks never submit a pairing code. A socket that is already closed when the upgrade starts never takes an address slot. Admitted channels have no address-specific cap, so a Team of any size can stay connected by address. A flood of unadmitted channels can still briefly delay new sign-ins and reconnects by address. It never closes admitted channels, and it affects token routes only when other channels (admitted, or unadmitted on other routes) already hold most of the shared 32, in which case new channels on any route get `403` until one closes. If password sign-in later becomes unavailable (Owner password sign-in off, Team mode off, or the last Member removed), the route refuses new channels at once. Unadmitted ones cannot sign in and close within 30 seconds. Admitted ones stay, because each carries an exact approved device key that the Owner revokes separately; removing a Member already revokes their devices. Quick Tunnel stays token-only because its random name changes on every restart. The Docker private relay also stays token-only: it serves up to 16 Hosts under one operator who may not be any of their Owners, and a per-Host opt-in would need a new claim protocol and a relay redeploy. The setting persists with the slot and defaults to off. Replacing the slot's configuration turns it off. Turning it off restores token-only admission at once and closes channels opened without the token, even when the setting cannot be saved; that failure is then reported and the stored setting returns on the next restart. Token-admitted channels stay open.
- **SSH.** The computer CLI runs system OpenSSH in strict, batch mode and forwards a local loopback port to the Host's existing listener. SSH gives reachability only; pairing, the pinned Noise channel and revocation are unchanged, and the forwarded port admits only the Noise WebSocket path, with cookies stripped.
- **DNS recovery.** For official Connect and Quick Tunnel names only, an `ENOTFOUND` from the system lookup triggers one fresh IPv4 query inside the request deadline. TLS, the hostname and the pinned key are unchanged, and the product never edits system DNS.

**Private relay deployment.** The bundled Go relay terminates public HTTPS with Let's Encrypt. It uses a short-lived certificate for an IP address, keeps ACME state in the relay data directory, and can listen on loopback behind an existing HTTPS proxy. The Go relay reuses the Node relay's hashed claim records and release tombstones, so changing the server binary preserves Host claims and phone admission. The wire contract is independent of the certificate and deployment mode. See [the self-hosted relay guide](../private-relay.md) and [#5376](https://github.com/BotHarness/BotHarness/issues/5376).

**Expiring Host claim credentials.** New provisioning uses a versioned connect code that binds the relay origin to a named claim credential for one paste. The relay owns expiry and reuse decisions. The existing slot file, including a release tombstone, remains the authority for whether a Host name can be claimed. This allows reissue before a successful claim without changing the established owner and phone tokens. The same POST supports legacy keys so upgraded installations can still use keys already issued. See [the standard](../private-relay-standard.md#expiring-connect-codes) and [#5690](https://github.com/BotHarness/DeepSeekBot/issues/5690).

**Upgrading a Profile to two private routes.** The private connection owner migrates its credentials into a form the previous Host binary cannot read, so reverting the packages alone is not a rollback. Before first starting the upgraded Host, stop that Host and its private tunnel processes, take a complete protected backup of the Profile and its credentials Provider storage (machine-local, under the same secret protection, never in Git, logs or review evidence), record the matching pre-upgrade package revision privately, and check that the backup restores. To roll back, stop the upgraded Host and every tunnel it owns, restore that whole backup, then start the matching old packages; do not overwrite only the credentials record while an owner runs. Configuration and grants made after the backup are lost and must be reconciled by hand. A downgraded phone may reject an entry with two saved routes: rescan a single-route invitation with the same Host identity, never bypassing the fingerprint check.

Why: a person moves between home, office and mobile networks, so one Host needs several routes without several identities. Every route is a carrier; keeping trust in the pin and the device grant means a new route can never become a way in.

Enforced by: `packages/core/test/private-tunnel-address-sign-in.test.ts`, `packages/core/test/open-route-admission.test.ts`, `packages/core/test/private-tunnel-configuration-revisions.test.ts`, `packages/core/test/private-tunnel-dns-recovery.test.ts`, `packages/core/test/private-tunnel-managed-routes.test.ts`, `packages/core/test/private-tunnel-phone-admission.test.ts`, `packages/core/test/private-tunnel-public-probes.test.ts`, `private-relay.test.ts`, `private-browser-admission.test.ts`, `managed-tls-ingress.test.ts`, `ssh-tunnel.test.ts`, `bot-tailnet.test.ts`, `connect-health.test.ts`, `apps/mobile/test/route-preference.test.ts`, `learned-routes.test.ts`, `deploy/private-relay/conformance.mjs`.

### Public direct connection

<a id="public-direct-connection"></a>

The Device Pairing Plugin Fiber owns an application-defined public direct route. It starts the bundled Linux `tobs-relay edge` child after explicit enablement, restores it from the Profile's saved intent, and stops it on disposal. The child terminates public HTTPS on TCP 443 using TLS-ALPN-01. Port 80 can stay closed or serve another application. Bare IPs use the Let's Encrypt short-lived profile. The edge picks one public address, with a DNS name available as an explicit CLI override.

On Linux, deploy the edge with permission to bind TCP 443. Grant `CAP_NET_BIND_SERVICE` to the binary or through the Host's service configuration. For a non-root container, publish TCP 443 from the container and grant the edge the same bind permission or set the container's unprivileged-port floor to 443. The Host never elevates itself, changes firewall rules, or displaces a process already serving 443. When the wildcard bind on 443 fails because another process owns it on one interface (typically `tailscale serve` on a Tailscale address), the edge binds 443 on each remaining non-loopback, non-Tailscale interface address instead; `tobs-relay edge --listen` overrides the address.

The edge forwards only the exact device WebSocket upgrade and the one-time readiness probe to the Host-owned loopback ingress. A successful CA challenge and a trusted HTTPS probe gate first use. A cached certificate enables restart without an ACME reissue, so the Host checks the public URL again on restart. A probe from the Host cannot establish whether every carrier can reach the route.

The route uses the existing private-route admission token as a transport gate. The pinned Noise handshake, exact phone-key approval and per-device grant remain the authority. Revocation closes the device on every route. The direct route cannot be used for sign-in by address. Public direct shares the same Host identity as other routes. Pairing offers stay within the existing two-address wire limit.

Why: the dedicated edge can serve a phone on the public network while DSH administration stays on its existing address. TLS-ALPN-01 avoids needing a second public port or taking over an HTTP service. Keeping the device grant at the Host preserves revocation without creating relay credentials or a second approval flow.

Enforced by: the Go edge HTTP allowlist, the private-route owner, the Host readiness probe and the existing Device Pairing gateway.

## 4. Device traffic is encrypted against pinned Host keys

<a id="adr-0244"></a>
_Formerly ADR-0244._

Connect, LAN, private routes and SSH carry application traffic inside a `Noise_XK_25519_ChaChaPoly_SHA256` channel that ends in the client and the Host process, before the device gateway admits a request. The Host's long-lived X25519 key lives in the DSH Credentials Provider; a device keeps its private key in Keychain or Keystore. The client pins the full Host key at pairing, together with the requirement to encrypt. No application data flows until the handshake finishes and the device is admitted, and pairing itself runs inside the channel, so no device credential, offer secret or private input travels in a header, cookie, URL or subprotocol. The one exception is the private-route admission token: a browser sends it in a WebSocket credential subprotocol, and the tunnel ingress or private relay checks and strips it before forwarding. It only opens the route and grants no device authority. A `custom` private route with sign-in by address enabled also accepts the Noise WebSocket without it (section 3). Unary calls, streams, uploads, approvals, private input and push registration all go through it. A key mismatch, a missing pin or an unsupported version is refused with its own code, and there is never a plaintext retry. Loopback and plain Tailscale keep their earlier contract. Viewer signalling and media on Connect stay unavailable until separately qualified.

Why: on Connect, TLS ends at Cloudflare's edge, and the Human rejected Cloudflare being able to read device traffic. Pinning the key, not the relay's word, keeps a relay from substituting a Host. Forward secrecy protects completed sessions if the Host key is stolen later; it does not protect a compromised endpoint.

Enforced by: `packages/core/test/connect-noise.test.ts`, `connect-encrypted-gateway.test.ts`, `connect-channel.test.ts`, `connect-secret-route.test.ts`, `device-lan.test.ts`.

### Remote Host password sign-in uses the same encrypted device channel on every route

Accepted design for [#4896](https://github.com/BotHarness/DeepSeekBot/issues/4896). The first delivery covers standalone Owner sign-in over HTTPS in the desktop and Web Clients. [#4898](https://github.com/BotHarness/DeepSeekBot/issues/4898)

Desktop, iOS, and Android can add a Remote Host with a Host-owned username and password. The Web Client shares the path when its existing Owner-authorized Add remote action is available. Clients verify a saved Host key or a fingerprint supplied over a trusted channel before submitting a password. For a first connection by address alone, the Human supplies a trusted HTTPS origin. The Client validates its certificate and uses that origin to establish initial trust in the Host key.

A Host sign-in link or QR code supplies the route and fingerprint for first contact, including on an HTTP-only LAN. The Client can also use a fingerprint the Human verifies independently. A first-time HTTP address alone can discover a Host and requires proof of its identity before sign-in. A saved key mismatch ends the attempt before credential submission. Changing a route retains the Host identity and its pinned key.

The Client and Host complete their authenticated Noise channel before exchanging credentials. Tailscale, Cloudflare Tunnel, Quick Tunnel, and other proxies can carry the channel if they forward it to the device gateway. The Host uses the same admission checks on every route. A sign-in link carries public Host discovery data and requires the Human's own credentials. The existing pairing QR continues to obtain approval on the Host.

Clients connecting by HTTPS address read `signIn.password` from `GET /botharness-device/channel`. It is true when the Owner has enabled password sign-in or Team mode has an active member with a password credential. A private tunnel, HTTPS ingress or Docker relay route never answers that discovery without its admission token: it returns `404 {"code":"private-route"}` with no Host identity (readable cross-origin so browser Clients can show it), and Clients tell the Human to use a pairing code or sign-in link instead. The one exception is a `custom` private route whose Owner has turned on **Allow sign-in by address** ([#5183](https://github.com/BotHarness/DeepSeekBot/issues/5183)). That route forwards the discovery to the Host and answers like a direct HTTPS origin. Clients need no change. First-contact trust comes from the TLS certificate of the typed HTTPS origin, which holds only while the proxy reaches the Host over loopback; that is why a LAN-listening ingress origin is refused. The password travels only inside the finished Noise channel, and member invitations list the route as a sign-in address. The address becomes discoverable on the public internet and anyone can try a password, which the Owner UI states in one line. Behind the tunnel every attempt reaches the Host from loopback, so the gateway keys the Team rate limit by the route's stamp instead: one address bucket (20 attempts a minute) shared by everyone using the route, and per-username buckets (5 a minute) that count only attempts through the route. Attempts through the route therefore never rate-limit Connect, token tunnels, the relay, SSH or Host-local sign-in. The trade-off: anyone can keep a known username, such as the Owner's default `owner`, from signing in by address. A password sprayer is bounded more tightly than on a direct origin, but can briefly delay legitimate sign-ins on that route. A Docker relay answers this way only after its operator redeploys a relay image that includes it; an older relay still answers `not-found`, which Clients show as unreachable ([#5001](https://github.com/BotHarness/DeepSeekBot/issues/5001)). The Noise gateway accepts one unified password attempt per channel and resolves the role from the Host's credential store. An unknown username and a wrong password both perform an Argon2id verification and return the same refusal. When Owner password sign-in is off, the unified password attempt returns the distinct `owner-sign-in-disabled` refusal for the Host Owner's Member Credential only after password verification; the older Owner-only sign-in request (`signInOwnerDevice`) returns the same refusal before any password check, because it only ever targets the Host Owner. [#4962](https://github.com/BotHarness/DeepSeekBot/issues/4962)

After authentication, the Host enrolls the exact Client device key with a revocable grant for that Human. The current Host Owner receives the same authority as an Owner-paired device. A Team member receives a member grant and completes any required first-password change before normal access. The Host records how it issued the device grant so the Host Owner can revoke password-enrolled Owner devices together when changing the password. See [Host password policy](team-mode.md#host-password-sign-in-and-team-mode).

Password-enrolled Owner devices keep the Noise requirement on HTTPS, including Tailscale. Browser and Computer viewers need their own media and signaling support on the encrypted device channel. They remain available through direct Host access and the existing QR-paired Tailscale path.

Why. The URL controls how a Client reaches the Host. The authenticated Host key controls which Host receives the password. This supports HTTP-only LANs and TLS-terminating relays with the same credential protection.

Enforced by the [Remote Hosts verification journey](../../.agents/skills/verify-deepseekbot/features/remote-hosts.md#standalone-owner-password-sign-in-4898) and the remaining acceptance cases in [#4896](https://github.com/BotHarness/DeepSeekBot/issues/4896).

## 5. Tobs Connect: an account discovers Hosts; a managed tunnel carries ciphertext

<a id="adr-0241"></a>
<a id="adr-0313"></a>
<a id="adr-0326"></a>
<a id="adr-0327"></a>
_Formerly ADR-0241, ADR-0313, ADR-0326 and ADR-0327._

A WorkOS AuthKit account (in the Tobs environment) discovers Hosts and brokers enrollment. Connect is opt-in per Host. The relay Worker in `packages/connect-relay` provisions one Cloudflare Tunnel and DNS record per online Host. The Host runs a pinned `cloudflared` whose ingress admits only `/botharness-device/*`. Sign-in uses PKCE on the phone, CLI Auth on the Host, and email/password through four bounded relay routes when the relay advertises it. WorkOS stays the only password authority.

**Enrollment.** When a phone or a desktop Client is signed into the same account as a Host, the account's Host list authorizes enrollment directly. The Host verifies the relay signature, the exact account and registration, the offer freshness and the verifier hash. It then approves only the exact Noise peer key, so no operator is needed at the computer. QR, pasted and private pairing keep explicit approval of the device on the Host. Trusting the account means a compromised account or relay can enroll a new device, and the Human accepted this. Existing pins still cannot be replaced. Signing out stops discovery and new enrollment but does not revoke existing devices. Remote sign-out of another linked computer writes a session tombstone before removing its tunnel, so a still-valid token cannot re-link.

**Capacity.** A DNS record lives exactly as long as its tunnel, and a re-created Host gets a fresh random label because resolvers cache a missing name for 30 minutes. The relay's database row is authoritative. A once-a-minute reconciler repairs differences within a bounded call budget. It reclaims tunnels that have been offline for 5 minutes. Zones form one pool, capped at 980 tunnels, and each account can link at most 3 Hosts. When the pool is full, the relay evicts gone, then offline, then least recently used idle tunnels. A tunnel is always kept for 30 minutes after it connects and for 30 minutes after its last use. Hosts that find no slot wait in one queue, and the Host and phone show their place in line and the earliest free time.

Why: signing in with the same account is the setup the Human chose instead of making every tester install Tailscale. The tunnel gives a plain HTTPS origin without writing a relay transport. The encrypted channel (section 4) keeps the content private from that tunnel. The pool rules came from production: DNS records, not tunnels, ran out first.

Enforced by: `packages/connect-relay/test/connect-relay.test.ts`, `tunnel-lifecycle.test.ts`, `password-auth.test.ts`, `packages/core/test/connect-account.test.ts`, `account-enrollment.test.ts`, `connect-pairing.test.ts`, `connect-zones.test.ts`, `cli-connect.test.ts`.

## 6. Onboarding targets the owning Client, and old releases keep working

<a id="adr-0253"></a>
<a id="adr-0325"></a>
<a id="adr-0335"></a>
_Formerly ADR-0253, ADR-0325 and ADR-0335._

One Connections entry with **Add connection** covers both inviting a device to This Host and joining a Remote Host. A command to enroll a Remote Host goes through a bounded control relay to one explicitly chosen Client, which runs its own pairing and keeps the credential in its own origin-local storage. This Host only carries the command. Phone onboarding first shows the install guide and waits for an explicit "App installed". It completes only when that exact device reports its first loaded roster (`feed_read_at`), not when it is approved or admitted.

The phone and the computer ship separately, so each tolerates the other's older release. A missing bridge method (HTTP 404) means "update Tobs on the computer", not an outage. `ping` returns the Host's version and `minAppVersion`. The phone sends `x-tobs-app-version` on every JSON bridge call. Each side recommends a minimum for the other (`MIN_PHONE_APP_VERSION`, `MIN_HOST_VERSION`) and never blocks: a version below the floor shows a dismissible chip. A missing, `0.x` or malformed version never trips a floor. A floor rises only with the release that needs it, to a version already shipped.

Why: a credential generated in a CLI process does not add a Remote Host to a browser, so the command must reach the Client that will hold the credential. Treating a missing method as an outage made a new phone drop an older Remote Host every 20 seconds.

Enforced by: `packages/core/test/client-compat.property.test.ts`. That property test checks the following for any version string:

- A missing, development or malformed version is never below a floor.
- A release is below a floor exactly when it orders before it.
- Version order is a total order with SemVer prerelease precedence.

Other tests: `cli-connection.test.ts`, `onboarding.test.ts`, `apps/mobile/test/home-host-compatibility.test.tsx`.

## 7. Host Relationships enroll each Client independently and durably

<a id="adr-0334"></a>
<a id="adr-0337"></a>
<a id="adr-0339"></a>
<a id="adr-0340"></a>
_Formerly ADR-0334, ADR-0337, ADR-0339 and ADR-0340._

A **Host Relationship** is a durable link between two of the Human's Hosts. Each side owns it in its operational database. One side starts it, and the other approves it once (or same-account trust qualifies it, section 5). From a relationship, each supported desktop or Web Client obtains its own revocable device grant. A relationship is not a shared credential, a Feed mirror or Bot collaboration. Phones still enroll each Host on their own. In Team mode, relationships serve only the Host Owner's Clients. Authorization and reachability are tracked separately, and each direction is checked on its own; a relationship is shown as bidirectional only after both directions verify.

- **Durable enrollment.** The source writes an intent before it asks for an offer, with the 10-minute offer deadline. The target redeems atomically against that intent. Cancellation writes a tombstone and revokes matching devices in the same transaction, so a late reply or a late offer cannot leave an unknown grant active. Cleanup retries at most 8 times. Records are capped at 1,024, and new intents are refused instead of evicting authority.
- **Disconnect.** Disconnect revokes the derived grants and keeps phone grants. It suppresses automatic re-enrollment until an explicit reconnect. When the peer is offline, the revocation stays pending, with at most 8 automatic retries per budget. Up to 256 relationships are retained, and an old acknowledgement never retires a later generation.
- **Uncertain writes.** A management write that can cut its own route (revoke, LAN off, stop a private route, sign out) records an execution guard before it is sent. The guard is released only by a readback from the same pinned Host. It binds an opaque configuration revision, so an old confirmation cannot stop a replaced route. At most 32 unresolved writes are kept, and the guard is never turned into a replay queue.

Why: a reply can be lost after the Host has already acted, so cancellation must not depend on knowing the device ID, and a retry must not mint a second grant. Copying one Client's credential to others would make independent devices impossible to revoke one by one.

Enforced by: `verification/enrollment/Enrollment.tla`, checked by `node scripts/verify-tla.mjs enrollment`. The model checks four properties:

- A key gets at most one grant.
- A cancelled key has no active grant.
- No grant is issued after the deadline.
- A grant whose reply was lost is eventually revoked, assuming cleanup keeps getting a turn (weak fairness). The model does not bound attempts. In the code, automatic cleanup stops after 8 failed attempts; a manual cleanup attempt resets that budget, and revocation needs a cleanup that succeeds.

Other tests: `packages/core/test/host-relationships.test.ts`, `account-relationships.test.ts`, `relationship-admission.test.ts`, `relationship-control.test.ts`, `cli-relationships.test.ts`, `cli-relationship-deadline.test.ts`, `cli-relationship-private-file.test.ts`.

## 8. Host capabilities degrade or fail with an actionable code

<a id="adr-0316"></a>

Tobs keeps the [DSH admission floor](release.md#adr-0087) and probes tool API shapes in the Host compatibility adapter. Missing optional tool presentation or a signature `TypeError` lets setup continue and records `botharness.host_capability.degraded` with the capability and DSH version. Model-selection installation is also optional. Missing required native execution reports `HOST_INCOMPATIBLE` with update guidance and retains the original error when present. Other refusals propagate through the selected API.

The daily canary checks the npm `next` release until that version passes. It starts a Bot DM and accepts a reply or a model-credential refusal as evidence that Orchestrator setup reached the model boundary. Any degraded capability in the canary run fails qualification.

Tobs 1.8 distinguishes the Channel runtime support window from the open installation floor. The read-only Owner route on the UI Plugin reports the running DSH and Tobs versions independently of the core Plugin. Startup and `doctor` attempt their usual core route and use version evidence to explain possible causes if that route is missing. The Client reuses the bug-report and log exporters, with a bounded in-memory connection log available if the Host routes cannot respond. A missing roster route still stops live subscriptions at startup, and ordinary transport errors keep their reconnect path.

Why: An open floor admits compatible Hosts as they ship. Capability-specific handling preserves working turns across API changes, and the canary exposes a degraded setup before it becomes routine.

Enforced by: [native API compatibility](../../packages/core/test/native-agent-compat.test.ts), [Host cast guard](../../scripts/check-host-casts.mjs), [canary results](../../scripts/test/dsh-canary.test.mjs), and [scheduled canary](../../.github/workflows/dsh-canary.yml).
