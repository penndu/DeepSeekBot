---
Publish: true
---

# Marketplace decisions

The Bot Marketplace catalogs Indexed Repositories and Uploaded Bots. The Worker owns the catalog, and the serving Host creates local PersonaBots.

## Public GitHub repositories opt in through a topic

<a id="adr-0131"></a>

A public GitHub repository opts into discovery with the `botharness-bot` topic. Pasting a URL requests immediate crawling under the same eligibility rules. The GitHub node ID supplies stable identity across renames and transfers. Daily discovery finds new opt-ins and hourly refresh hides entries that lose eligibility. A dedicated Worker uses D1 for the catalog and full-text search, with keyset pagination for browsing and bounded search results. Repository metadata and the README supply presentation, with optional overrides in `.botharness/bot.json`. The Client renders the README as sanitized Markdown. Submission and reporting use ALTCHA and rate limits, with moderation and blocklist controls.

The Host installs an Indexed Repository through Git-backed Bot creation. The install confirmation shows the indexed revision and the risk of bringing third-party content into Memory.

Why: The topic records consent in GitHub and makes withdrawal possible through the same repository. Reusing Git-backed Bot creation keeps the catalog separate from the local Bot lifecycle.

Enforced by: [discovery and refresh](../../packages/market/test/market-crawl.test.ts), [submission](../../packages/market/test/market-submission.test.ts), [protection and moderation](../../packages/market/test/market-protection.test.ts), [search](../../packages/market/test/market-search.test.ts), [indexed install](../../packages/core/test/marketplace-install-receipts.test.ts).

## Listing localization gives authors priority

<a id="adr-0240"></a>

The Worker serves English and Chinese author-supplied README variants and localized `name` and `bio` values on request. The default README remains the fallback. Where an author has supplied no bio for the requested language, the hourly refresh can generate one short, labeled summary. It bounds work and retries, caches by input and model configuration, and prefers available free OpenCode models before the configured paid fallback. Author text supersedes the generated summary. README bodies are served as written, and the catalog works without a summarizer key.

Why: Author text preserves the intended wording of instructions and descriptions. An optional, labeled summary improves discovery while keeping submitted catalog text untrusted and model costs bounded.

Enforced by: [localization and summary generation](../../packages/market/test/market-localization.test.ts), [language forwarding](../../packages/core/test/marketplace-bridge.test.ts).

## Connect accounts own Uploaded Bots

<a id="adr-0267"></a>

Signed-in Connect authors can publish, replace and delete Uploaded Bots in the same catalog. Browsing and installation are public. The catalog displays an author name and stable author ID. A ready Share Draft supplies bounded, allowlisted Memory files, stored individually in R2 for browsing. Tob helps the Human prepare the draft without changing source Memory and can review incoming files before install. An unavailable review is disclosed. Install creates a fresh PersonaBot with one initial commit. Replacement and deletion affect the hosted files and listing, while installed Bots are independent copies. [Bot Zip](bots.md#adr-0135) is a separate portable form.

The Host reports completed installs from UI and CLI for both sources. A marketplace-only random Host identifier lets the Worker deduplicate per entry independently of Telemetry. Daily snapshots power Hot, New and Rising rankings and the Marketplace Digest. Digest output fills fixed text fields.

Why: Hosting files through the existing account authority opens publication to authors without GitHub. Draft review makes the selected files visible before sharing, and counting completed installs keeps catalog statistics tied to actual creation.

Enforced by: [upload ownership and file limits](../../packages/market/test/market-uploads.test.ts), [Share Draft](../../packages/core/test/share-draft.test.ts), [Host upload and install](../../packages/core/test/marketplace-uploaded-bots.test.ts), [receipts](../../packages/market/test/market-receipts.test.ts), [rankings](../../packages/market/test/market-rankings.test.ts), [digest](../../packages/market/test/market-digest.test.ts).

## Apply Count counts PersonaBots, without anti-abuse

<a id="adr-0358"></a>
_Formerly ADR-0358._

A Marketplace Avatar's Apply Count, and the Hot and Rising rankings built on it, count distinct PersonaBots, not Hosts. The Worker deduplicates on a SHA-256 of the random Marketplace Host ID together with the PersonaBot ID. Like an Install Receipt, the Host reports once, asynchronously, after the Avatar write succeeds; a failure is not retried, and there is no receipt credential, HMAC secret or retry queue. A PersonaBot re-created on another Host or imported on its own counts again. A restore keeps the PersonaBot ID, but a Profile Backup does not carry the Marketplace Host ID (`marketplace-host.json` in the data directory), so a restore that starts without that file reports under a new Host ID and counts again. ADR-0358 said a restored Bot is not counted again; the code does not guarantee that.

Why: the number people want to see is how many Bots use an Avatar. Creating a PersonaBot is cheap, so one Host can inflate the count, and we accept that, together with a lost report meaning a missed count, rather than add signed receipts and a retry queue to protect a number with nothing at stake. Revisit this before rankings or counts are used for rewards; a later change of deduplication key cannot recover what old counts meant.

Enforced by: [Host apply report](../../packages/core/test/marketplace-avatar-apply.test.ts), [Worker avatars and counts](../../packages/market/test/market-avatars.test.ts).

## Marketplace Avatar images are processed on the client

<a id="adr-0359"></a>
_Formerly ADR-0359._

The Web and mobile clients crop, resize and re-encode an Avatar image before publishing. The result is a square still PNG, JPEG or WebP, 256 to 512 pixels on a side, with no metadata, of at most 128 KiB (`MIN_MARKETPLACE_AVATAR_SIDE`, `MAX_MARKETPLACE_AVATAR_SIDE`, `MAX_MARKETPLACE_AVATAR_BYTES` in `host-protocol`), the same as the Host's Avatar limit. The Worker reads only headers and chunk structure, never pixels: signature, header dimensions, squareness and bounds, size, no animation (APNG, animated WebP) and no metadata chunk (JPEG APP1 EXIF/XMP; PNG `eXIf`, `tEXt`, `iTXt`, `zTXt`; WebP `EXIF`, `XMP`). Anything that fails is refused as unprocessed, never silently fixed. The code also refuses PNG `zTXt`, which the ADR did not list.

Why: everyone who applies an Avatar receives its image, so a published image must carry no location or other metadata and must not be a disguised file, and the Worker cannot afford to decode every upload. A metadata chunk not on the list can still pass; the fix is to add it to the list, not to decode on the server.

Enforced by: [client image processing](../../apps/mobile/test/marketplace-avatar-image.test.ts), [Worker avatar checks](../../packages/market/test/market-avatars.test.ts).

## Marketplace Skills come from indexed folders and author uploads

<a id="marketplace-skills"></a>

The Marketplace has a Skills section ([#5439](https://github.com/BotHarness/DeepSeekBot/issues/5439), spec [#5366](https://github.com/BotHarness/DeepSeekBot/issues/5366)). The Worker discovers public GitHub repositories with the `tobs-skill` topic, the same way it discovers `botharness-bot` Indexed Repositories, and lists each folder that holds a valid `SKILL.md` (Agent Skills frontmatter: kebab-case `name` of at most 64 characters, `description` of at most 1024) as one Marketplace Skill, pinned to the commit it read. An administrator can also index a repository without the topic, for example an official collection. A folder over 100 files or 1 MiB is skipped. On indexing, the Worker scans `SKILL.md` and the text and script files for secret-like strings, prompt-injection phrases, exfiltration paths and hosts, and download-and-execute pipes. Download-and-execute makes the entry rejected and unlisted; the other findings list it with a warning. Every entry records its scripts, and the UI marks it 「含脚本」.

An author with a verified Connect account and Author ID can publish one Project Skill from a Bot they own ([#5440](https://github.com/BotHarness/DeepSeekBot/issues/5440)). The Host scopes file collection to the selected Skill in the Bot's Memory Repository. Bot publishing plans for a whole Memory Repository with a different file policy. The Host scans the collected files before it sends anything ([#5570](https://github.com/BotHarness/DeepSeekBot/issues/5570)). Secret-like or malicious content is refused on the Host, so the files never leave the computer, and a scan that cannot run refuses the upload as `skill-scan-failed`. The Worker runs the same scan again. Secret-like content means a known vendor key format, or a value written after a name such as `password`, `secret`, `token` or `api_key`. Paths, file positions, code references, package versions, timestamps and placeholders are not treated as secrets. Suspicious content publishes with findings, and the listing marks scripts. The Worker stores the bundle in R2 and keeps its current revision in D1. Replacement switches that revision and retires the old bundle. Deletion hides the Skill and removes its bundle.

Adding copies the reviewed files. The Host reads an indexed Skill from GitHub at the listed commit. For an uploaded Skill it reads the listed revision from the Market Worker at `/v1/skills/{id}/files/{revision}`. The Host scans the files again and shows the review (verdict, findings, scripts, files, name conflicts) before anything is written. The Human then picks one or more Bots they own, or global. For a Bot, the folder is written to `.agents/skills/<name>/` in its Memory Repository and committed once. Global writes a Host Skill to `<DSH home>/skills/<name>/`, which the DSH filesystem provider watches. A Bot's own Project Skill with the same name still wins over the Host Skill (ADR-0345). The written `SKILL.md` records `metadata.tobs-source` (the entry id) and `tobs-hash` (a SHA-256 of the files as downloaded). Indexed Skills also record `tobs-repository`. A name already taken is refused unless the Human chooses to replace that folder or add under a free `<name>-N`, which also rewrites the `name` field. Each Bot target, and the global target, sends one Install Receipt keyed by a SHA-256 of the Marketplace Host ID and the target.

Only a Bot's owner may add to it, and only the Host owner (including the owner's own Bots through the CLI) may add globally. A Bot asked by its Human can search and add through `deepseekbot marketplace-skill-list` and `skills-add`; there is no resident search tool, and `skills-add` without `--confirm` only prints the review.

The daily ranking job snapshots up to 20 listed Skills per section. Hot scores Install Receipts from the last seven days and uses lifetime installs, stars and ID to break ties. New orders by first listing time and carries a score of zero. Rising scores the increase over the preceding seven days and requires at least three recent receipts and a positive increase. The receipt key counts each target once per Skill.

Each author can have one live upload for a given Skill name ([#5580](https://github.com/BotHarness/DeepSeekBot/issues/5580)). Publish and Replace check the `SKILL.md` name in the D1 write. A conflict returns HTTP 409 with `error.code = "skill-name-taken"` and `error.listingId`. The Host includes that ID in the CLI replacement command. Moderated listings retain their name until deletion, which releases it. `GET /v1/me/skills`, the `marketplaceSkillMine()` Host bridge, and `skills mine` return `{ skills: MarketplaceSkill[] }` for the signed-in author. Match a Bot Skill's `SKILL.md` name to a returned `name` and use its `id` for Replace.

Why: a commit or upload revision ties the review to the files that can be added. A copy in the Memory Repository keeps the Bot's history, lets the owner edit it and survives upstream replacement or deletion. The review lists every script so the Human can weigh the findings before choosing a target. Updates of an added Skill arrived in #5442; skills.sh search was dropped (see External Skill sources below).

Enforced by: [Worker indexing and scan](../../packages/market/test/market-skills.test.ts), [Worker upload lifecycle](../../packages/market/test/market-skill-uploads.test.ts), [upload secret rules](../../packages/market/test/skill-upload-secrets.test.ts), [Host review and add](../../packages/core/test/marketplace-skill-add.test.ts), [Skills section](../../packages/client/test/market-skills.test.ts).

Scheduled Bot and Skill discovery share an 800-request D1 budget. The Bot phase can spend up to 300 requests, and the Skill phase uses the remainder. Each phase checkpoints its last visited GitHub repository node ID in D1 and starts over after reaching the end. The scheduled invocation caps all D1 work, including daily rankings and digest, at 900 requests. Skill indexing batches writes per repository and reuses the indexed commit when its listing metadata and visibility are still current. The query-count regression runs both phases against 600 Skill and 100 Bot repositories. [D1 limits](https://developers.cloudflare.com/d1/platform/limits/#batch-limits)

### External Skill sources and explicit updates

skills.sh search dropped 2026-11-30 by Vain: its search API requires
authentication; external Skills come in by pasted link. Skills search and
`deepseekbot market skills search` cover the Tobs Marketplace only. An
external Skill never writes a listing or Install Receipt, and the Host never
fetches Skill files from domains other than GitHub.

For a pasted GitHub folder URL or skills.sh link, the Host resolves a GitHub
commit, bounds the tree and file download, and passes the files to the
Marketplace Skill scan and review. The installed copy records
`metadata.tobs-external` alongside the source ID and content hash. The Host
checks the source revision for Yours and binds an update review to the
selected copy and its local contents. A GitHub copy tracks the Skill folder's
tree SHA. The Host reads the folder's entry from its parent directory, or
the root tree for a root Skill, and caches the result for six hours. A review
that matches a legacy copy's content hash backfills its revision metadata.
If the content changed, confirming the update records the new revision. The
Host fetches the files when opening a review and applies them only after
explicit confirmation.

A Skill can declare a list of connector service IDs in
`metadata.required-app-connections`. After writing a Bot copy, the Host reports
the services for which that Bot lacks an active grant. The Human grants access
through App connections.

The Bot's scoped CLI uses the active Orchestrator turn as its authority.
Skill search and add need no management grant; every other scoped command
still does. A Bot's `skills add` first previews, then installs exactly that
review with `--review <reviewId> --confirm`. On 2026-11-29 Vain decided
there is no Skill-specific self-install rule; normal approvals apply. A clean
add to the Bot itself follows the Bot's approval rules like any other Bot CLI
write: under always-allow it installs without a card, and under the default
template the owner gets a card. A warning scan, a global or other-Bot target,
or a replace always needs the owner's explicit approval on a card in their DM.
A request from a Group or external IM also gets that card in the owner's DM.
The approval holds the staged scan and file list
until the install completes or the Human declines. The CLI returns the
installed name and source for the Bot to include in its reply.
