# AX connector credentials

## Set up once per machine

Run `node scripts/dev-connectors.mjs setup` from a local terminal. Enter the Composio project API key, the Google OAuth client ID and secret, or both. Press Enter to skip a provider. The terminal hides the API key and client secret.

- Use `--composio` or `--google` to select one provider. Use `--replace` to update credentials while keeping any provider you skip.
- Import a downloaded Google **Web application** OAuth client with `node scripts/dev-connectors.mjs setup --google-json <path>`. Set the download's mode to `0600` first on POSIX. The importer stores the client ID and secret.
- For automation, add `--from-env` and supply `COMPOSIO_API_KEY`, or both `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`, through your local secret manager.
- The script stores credentials in `~/.config/botharness/ax-connectors.json` with mode `0600` on POSIX. Run `node scripts/dev-connectors.mjs remove` to delete the machine-local file.

## Launch connector QA

```bash
node scripts/dev-connectors.mjs check
node scripts/verify-app.mjs launch --name <task-name> --connectors
```

Confirm `check` reports `configured` for the provider you need. The launcher applies the saved credentials through the DeepSeekBot CLI and lists the configured providers when the Host is ready. Google accounts still need OAuth consent in the isolated Profile. Stop the Host with `node scripts/verify-app.mjs stop --name <task-name>` after QA.

Direct launches also accept `node scripts/dev-instance.mjs --home <isolated-DSH_HOME> --connectors`. Both launchers default to port `4310` with `--connectors`. If occupied, pass `--port` with another available port from `4311` to `4314`.

## Register Google redirect URIs

In Google Cloud, add these authorized redirect URIs to the **Web application** OAuth client. `deepseekbot connector setup google` returns the exact URI for the running Host. Open the consent link in a browser on the Host machine. [Google Workspace CLI setup](../bot-cli.md#app-connections-google-workspace-with-your-oauth-client)

```text
http://127.0.0.1:4310/botharness/connectors/oauth/callback
http://127.0.0.1:4311/botharness/connectors/oauth/callback
http://127.0.0.1:4312/botharness/connectors/oauth/callback
http://127.0.0.1:4313/botharness/connectors/oauth/callback
http://127.0.0.1:4314/botharness/connectors/oauth/callback
http://localhost:4310/botharness/connectors/oauth/callback
http://localhost:4311/botharness/connectors/oauth/callback
http://localhost:4312/botharness/connectors/oauth/callback
http://localhost:4313/botharness/connectors/oauth/callback
http://localhost:4314/botharness/connectors/oauth/callback
```
