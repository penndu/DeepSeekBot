# Docker private relay

Run the Tobs relay on a server you control. One deployment supports up to 16 computers with independent claims and admission. No official Tobs account or Cloudflare account is required. See [Choose a private connection](private-connect.md) for the other options.

**You need a public HTTPS endpoint reachable by both your phone and computer.** Use an existing public server, or a home/NAS endpoint with correctly configured public connectivity. A domain alone or Docker running only behind home NAT does not provide remote access. This setup does not purchase infrastructure, open router ports, configure DNS, or guarantee connectivity across every carrier.

## Prepare the server

Install Docker with the Compose plugin. Copy the complete `deploy/private-relay` directory from a [Tobs release](https://github.com/BotHarness/DeepSeekBot/releases) that includes `tobs-relay` to a directory you control. Record the release tag. Multi-Host claims require Tobs 1.7.0 or later on the computer.

Use a public DNS name pointing at the VPS, or the server's bare public IPv4 or IPv6 address. Open **inbound TCP 80 and 443 in your cloud firewall or security group** and in the server firewall. By default the relay handles Let's Encrypt HTTP-01 on port 80, redirects other requests to HTTPS on port 443, and renews DNS and short-lived IP certificates automatically. When it registers an ACME account, it accepts the certificate authority's terms. Review the [Let's Encrypt Subscriber Agreement](https://letsencrypt.org/repository/) before starting the relay. Use the bare address for setup and bracket an IPv6 address in an HTTPS URL.

### Docker Compose

In Bash on the VPS, replace the directory and address with yours. Run setup once on a fresh deployment.

```bash
cd /opt/botharness-private
docker build -t tobs-relay:local .
docker run --rm -it --log-driver=none --user "$(id -u):$(id -g)" -v "$PWD:/config" \
  tobs-relay:local setup --config-dir /config relay.example.com
docker compose --project-name botharness-private --project-directory /opt/botharness-private \
  --file /opt/botharness-private/compose.yaml up --build --detach --remove-orphans
```

Setup prints a single-line connect code and a QR in an interactive terminal. The code includes the HTTPS origin and expires after 15 minutes or after one successful claim. Keep both private. The relay runs as an unprivileged user and stores only the credential hash and expiry. Use `setup --ttl 30m relay.example.com` if deployment takes longer.

Use a filesystem that supports hard links for the setup files and relay data. The relay uses them to ensure each claim key can be used only once.

On Linux, `tailscale serve` can already own port 443 on a Tailscale address such as `100.x.x.x` or `fd7a:…`. In that case the wildcard bind can fail. In `.env`, set `RELAY_BIND_ADDRESS` to the local address of the interface that receives public traffic. For example, if cloud NAT forwards the public IP to `10.0.0.4` on `eth0`, use `RELAY_BIND_ADDRESS=10.0.0.4`. Use brackets for an IPv6 bind address.

`RELAY_BIND_ADDRESS` selects one address. For a DNS name with an AAAA record, Let's Encrypt can validate over IPv6. If you bind only IPv4, remove the AAAA record or add separate IPv6 port mappings for the same relay and ensure they are publicly reachable.

### Docker without Compose

Build the same image, then initialize a named volume and start one relay container. Keep the connect code printed during setup for the desktop claim.

```bash
docker build -t tobs-relay:local .
docker run --rm -it --log-driver=none -v botharness-private-data:/data tobs-relay:local setup relay.example.com
docker run -d --name botharness-private --restart unless-stopped --read-only --cap-drop ALL --security-opt no-new-privileges:true -p 80:8080 -p 443:8443 -v botharness-private-data:/data tobs-relay:local
```

### Static binary

To run on a VPS with neither Docker nor Node, extract `/tobs-relay` from the image built for that VPS's architecture. Run `container=$(docker create tobs-relay:local)`, `docker cp "$container:/tobs-relay" ./tobs-relay` and `docker rm -v "$container"` on the build machine. Copy the binary to the VPS and keep its working directory private. On Linux, grant access to privileged ports with `sudo setcap cap_net_bind_service=+ep ./tobs-relay`, then run as your regular user.

```bash
./tobs-relay setup relay.example.com
./tobs-relay serve
```

This keeps claims and ACME state in `./relay-data`. If `tailscale serve` owns 443 on its interface, run `./tobs-relay serve --http-listen 10.0.0.4:80 --https-listen 10.0.0.4:443` with the VPS ingress interface address. To validate solely over port 443, pass `--acme-challenge tls-alpn-01`. If an existing HTTPS proxy owns both ports, run `./tobs-relay serve --tls=off --listen 127.0.0.1:8080` and have the proxy forward HTTP requests and WebSocket upgrades to that loopback address. Use the proxy's public HTTPS origin when pairing.

## Claim and pair

From outside the server, open `/health` at the public HTTPS origin. The `protocols` list contains `botharness-private-v1`, `botharness-private-v2`, and `botharness-private-v3`. Verify phone access in the pairing steps.

1. On your trusted desktop, open **Bot settings → Connections & devices**. Under **Advanced**, select **Docker relay**.
2. Copy the single line starting with `tobs-relay-v1:` from the server terminal and paste it into **Connect code**. Keep it out of chats, logs and command arguments. For an existing `bootstrap.secret` or `host-*.secret`, choose **Use a legacy setup key** and enter the HTTPS origin and key.
3. Choose **Claim and connect** and wait for **Connected**.
4. Scan the pairing QR at the top of **Connections**. While viewing the connected relay, you can also use **Show phone pairing code**. To reopen that view later, select **Manage Docker relay** under **Existing connections**. On your phone, verify the full Host fingerprint against the trusted desktop. On the desktop, compare and approve the exact phone key.
5. Send a Bot message from the phone and check the actual reply. For external-access acceptance use mobile data, not only home Wi-Fi.

The first successful claim wins. A repeated or competing claim is refused. The pinned Host key and per-device approval authorize Host access. Keep the pairing QR private. Connections shows whether the relay uses shared or per-device admission. The Host keeps shared admission until all approved devices on that route report support. In per-device mode, revoking a phone removes its relay admission and expires outstanding relay invitations. Other approved phones keep their pairing. See [protocol negotiation](private-relay-standard.md#v3-device-admission).

## Direct phone traffic

The relay carries authentication and WebRTC signaling. If the phone and Host can reach each other directly, the phone can move supported traffic to a direct data channel. The direct attempt uses local network addresses by default and contacts no STUN server. If it fails, Bot messages and replies continue through the relay.

Use `deepseekbot private-peer disable --confirm` on the Host to keep traffic on the relay, then reopen the phone app. You can also configure your own STUN server. See [Direct phone path](private-connect.md#direct-phone-path).

## More computers on one relay

One deployment serves up to 16 computers. Each computer can hold one control socket and 32 phone channels, for up to 528 upgraded WebSockets. Each listener separately allows 128 pending TCP and HTTP connections, with up to 32 per peer IP. A successful upgrade frees the pending slot. With a reverse proxy, pending connections are counted against the proxy's peer IP.

Each computer gets its own one-time claim key, owner credential and phone admission. A phone paired with one computer can only reach that computer through the relay. Releasing a claim affects only that computer.

On the server, issue a connect code for each extra computer. Pass `--ttl` before the name to change its lifetime. If you use a different Compose project name, substitute that project’s relay data volume.

```bash
cd /opt/botharness-private
docker run --rm -i --log-driver=none --user "$(id -u):$(id -g)" \
  -v "$PWD:/config" -v botharness-private_relay-data:/data \
  tobs-relay:local add-host --config-dir /config office-mac
```

The command writes the connect code to stdout and the warning to stderr. It also works over non-interactive SSH. To save the code, redirect stdout to a file that only you can read. Paste the code on the new computer. The relay reads newly issued codes without a restart.

If a code expires, repeat the command with `--reissue` before the name. For the first computer, use `tobs-relay add-host --reissue default`. Reissuing invalidates the previous code and preserves all existing claims and pairings. If a code was already used, continue on the original computer or run `add-host` with a new name for another computer.

For standalone Docker, run `docker run --rm -i --log-driver=none -v botharness-private-data:/data tobs-relay:local add-host office-mac`. For the binary, run `./tobs-relay add-host office-mac` in the setup directory.

## Upgrade or move a Compose deployment

Make a private backup of the deployment directory before upgrading. Keep `.env`, `hosts/keys`, the setup key files, and the `relay-data` volume. If the old deployment has no `hosts` directory, run `mkdir -p hosts` before starting Compose.

- **Upgrade Node and Caddy in the same project.** Replace the deployment files in the same directory and run only the Compose `up --build --detach --remove-orphans` command above with the same project name. Compose removes the old Caddy container even if it is already stopped and keeps the `caddy-data` and `caddy-config` volumes. The Go relay starts on the released ports with the existing claims and pairings.
- **Move from another project that uses the same volume.** For example, a test deployment in another directory may already use the volume. Before running `up` for the new project, run `docker compose down` with the old project's name, directory, and Compose file. This releases the ports and stops the old relay from using the volume. Omit `--volumes` to keep its data. In the new Compose file, set `name` to the existing Docker volume name and set `external: true` under `volumes.relay-data`. Carry over `hosts/keys` if you move directories.

To roll back to Node and Caddy, stop the Go deployment with `docker compose down` without `--volumes`. Use the previous release's deployment files or your backup, together with the preserved `relay-data`, `caddy-data`, and `caddy-config` volumes. The Node deployment files (`server.mjs`, `setup.mjs`, `Caddyfile`, and the Node entry points in `package.json`) and `scripts/test/private-relay.test.mjs` are legacy rollback material until [real-device acceptance #3746](https://github.com/BotHarness/DeepSeekBot/issues/3746) passes. See [the relay standard](private-relay-standard.md) for the wire protocol and the conformance script for Go and third-party relays.

## Failures and recovery

- **Cannot reach the service:** check public DNS, inbound ports, HTTPS certificate and Docker status. Do not disable certificate validation. The app does not silently use the official relay.
- **Already claimed:** continue from the original desktop/Profile. Do not delete the relay data volume to make the error disappear.
- **Control connection refused:** `private-relay-busy` means the relay still sees a control connection for this computer. Close any other running copy, or wait for the relay to drop the old connection after an abrupt exit. The Host retries automatically. `private-relay-owner-refused` means the relay no longer recognizes this computer's claim. Check the relay's persistent data and whether the claim was accepted or released. Preserve the Profile and relay state for diagnosis. There is currently no repeat-claim recovery procedure.
- **Connection could not be established:** `private-relay-unreachable` indicates a transport failure. Check the relay address, TLS and network access. `private-relay-upgrade-refused` means the server answered the upgrade request but the Host could not confirm the cause. Check that the HTTPS address points to the intended relay and that any proxy forwards WebSocket upgrades.
- **Phone admission refused:** ask the computer owner to show a fresh pairing code and scan it. If the new code also fails, ask the owner to check the relay in Connections.
- **Server restart:** retain the relay data directory or volume and the desktop credential store. The same owner and phone pairing should reconnect. Removing a volume is destructive recovery, not an upgrade step.
- **Phone lost:** use the Host's existing paired-device revoke control. If all trusted Host credentials are lost, rebuild and re-pair; a server account cannot recover the original Host identity.

Stop only this deployment with the same absolute Compose path and project name, using `down` **without** `--volumes`. Do not touch unrelated stacks. This candidate has no cloud offline queue, no remote wake, no new media promise, and no guaranteed free hosting allowance. Mainland ordinary-network qualification remains an explicit release gate.

CLI operators can use [the private connection commands](bot-cli.md#docker-private-connectivity). Native acceptance evidence is tracked in [#3746](https://github.com/BotHarness/DeepSeekBot/issues/3746); this guide does not claim that acceptance has passed.

## Copy to your agent

Copy this whole block. Provide public deployment inputs and authorized server access separately; keep connect codes and legacy keys out of chat.

```text
Deploy a Tobs Docker private relay on my own server and connect my existing Host. Read https://tobs.app/en/docs/private-relay/ and https://tobs.app/en/docs/private-relay-standard/. If unavailable, read https://github.com/BotHarness/DeepSeekBot/blob/main/docs/private-relay.md and https://github.com/BotHarness/DeepSeekBot/blob/main/docs/private-relay-standard.md. Ask for the public DNS name or IP address, authorized server access, deployment directory and target Host if missing.

1. Inspect the Host version/Profile/private mode and server DNS/inbound connectivity, Docker Compose and existing projects and port ownership. A home-only container/domain does not create internet reachability. Preserve other stacks and Host data/pairings. Docker relay is exclusive: ask before changing an existing private mode.
2. Agree on concrete resources. Do not purchase infrastructure, activate paid services, replace unrelated DNS or stop another service on 80/443. Use the source release/tag matching the supported installed Host, record its immutable revision and copy the complete deploy/private-relay directory. Let me complete provider login/privileged confirmation when needed.
3. Only for a new deployment, run tobs-relay setup with the agreed DNS name or IP address, then Compose with an explicit project name and directory. Keep .env, connect codes, legacy keys and owner tokens private. Secrets enter through protected local input/files/stdin, never chat, process arguments or logs. Preserve existing setup files/volumes; do not reset or repeat initialization to force a claim.
4. Verify public trusted HTTPS and /health. Claim from the actual local Host using its UI or private-connect --code-stdin --confirm with the code from a private file. Never automatically replay an unknown-outcome claim; inspect the same Profile/status. Do not fall back to official Connect.
5. Let me scan locally, compare the Host fingerprint and approve the exact phone key. Keep the QR out of chat. Verify a real Bot reply on mobile data/outside Wi-Fi, then an authorized restart retaining persistent volumes and phone reconnect. Additional computers each need a separate add-host code and independent approval.
6. Report service health, Host connection, actual phone reply and pending checks separately. Provide diagnostics without secrets and upgrade/rollback instructions retaining relay data, any legacy Caddy volumes and the Host Profile. Shutdown uses the same project's down without --volumes. Revoke a test phone only when authorized; retiring the relay is not phone revocation.
```
