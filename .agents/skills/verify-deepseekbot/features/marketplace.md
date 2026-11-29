# Bot Marketplace

## Sources

- `packages/market/**`
- `packages/core/src/marketplace/**`
- `packages/core/src/features/marketplace/**`
- `packages/host-client/src/marketplace-avatars.ts`
- `packages/client/src/client/marketplace-report.tsx`
- `packages/client/src/client/{marketplace,marketplace-browse-controls,market-panel,market-all,market-yours,market-avatars,market-avatar-apply,market-avatar-mine,market-mine,market-skills,market-skill-dialog,market-skill-external,market-skill-update,personabot-avatar-crop}.tsx`
- `packages/host-protocol/src/marketplace-skill.ts`
- `packages/core/src/cli/cli-skills.ts`
- `packages/core/src/features/tob/cli-skill-operations.ts`
- `packages/client/src/client/{profile-header,bot-sidebar-channel-actions}.tsx`
- `packages/client/src/client/marketplace-install-review.tsx`
- `packages/client/src/client/standing-import-usage.tsx`
- `apps/mobile/src/marketplace/**`
- `apps/mobile/src/ui/shell/marketplace-*`
- `apps/mobile/app/marketplace*.tsx`

## Terms

- Bot Marketplace
- Marketplace Digest
- Marketplace Ranking
- Install Receipt
- Share Draft
- Listing
- Marketplace Skill
- Indexed Skill Repository

## Sub-features

- Flat borderless cards show the indexed Bot banner (pixel recipe or uploaded image) and a primary Import action. No banner keeps a neutral strip.
- Search, Upload Bot and sort controls share a 32px outer height; the row wraps inside a narrow dock.
- When the Panel is 380px wide or narrower, the sort tabs give way to a Sort menu with the same three choices, so no choice is clipped.
- Topic selection uses a filled surface without a border.
- A fresh browser defaults to most stars; changing sort persists on this browser origin, shared by the Panel and Marketplace modal. Invalid or blocked storage falls back to stars without blocking browsing.
- Sharing a Bot goes through a Share Draft (ADR-0267): Bot profile **⋯ → Share to Marketplace** (or Upload Bot → Share a Bot) shows the Check step; **Check with Tob** starts the draft, sends Tob a DM and closes the dialog. When Tob runs `share-draft-finish`, the upload form reopens on the draft at Check with the kept/rewritten/dropped counts, then Where (Tobs Marketplace or My GitHub).
- Most stars orders by stars, last push, creation time and stable ID, all descending. The Worker owns the order and cursor; the Client never reorders a page.

## How to get to it (user POV)

Enter Bot mode, dismiss the first-run welcome, and choose **Bot Marketplace / Bot 市场** in the Control Rail. The fallback sidebar's New menu also opens the shared Marketplace modal.

## Driving it with verify-app

Launch a task-owned instance with `node scripts/verify-app.mjs launch --name <n>` and run `doctor`. Use its login URL in the browser, click the accessible controls, and retain screenshots, ARIA and console evidence.

1. With no `botharness.marketplace.sort` key, open the Panel and observe Most stars selected. Read `botharness/marketplaceList` with `{"sort":"stars"}` for the canonical catalog.
2. Compare light/dark cards to `banner` in that response. Measure all three toolbar children at 32px and cards/topic/import borders at 0px. Open a card to prove its banner and identity share the detail target.
3. Select Latest created, close/reopen the Panel, then reload. The selected tab and request remain `created`. Repeat with Recently updated and Most stars. Search on Enter and clear the query; the selected sort remains unchanged. The same choice appears in the fallback modal.
4. Select a topic and verify the visible filtered cards match the Host list call. Open Import and inspect the confirmation; cancel without cloning. Open Upload Bot and inspect the existing dialog.
7. Share Draft: on a Bot profile choose **⋯ → Share to Marketplace → Check with Tob**. Prove with `deepseekbot share-draft-show <bot>` that a `reviewing` draft exists and that `git -C <memory> status --porcelain` stays empty. Drive the decisions through Tob's DM (or `share-draft-decide`), run `share-draft-finish`, and observe the dialog reopen on Check with the counts; continue to Where.
5. Resize the dock narrow enough to wrap controls. Verify each control remains 32px high and cards do not overflow horizontally.
6. Open five full-height columns at 1440px (Bot Marketplace, Messages, Activity Center, Generated files, Channels). The Market column shows a Sort menu instead of tabs; open it, pick Recently updated, and confirm the list request and the tabs (after widening) both read `updated`.

For Worker tie/paging proof run `pnpm exec vitest run packages/market/test/market-search.test.ts`; it walks 1/2/3/50-item pages through the production Worker and D1 adapter with independent ties at every level. A live Host can point at a task-local Worker using the existing `marketplaceUrl` Plugin configuration, then exercise `deepseekbot marketplace-list --sort stars`.

## Marketplace Avatars on Web

1. Point a task-owned Host at an isolated Marketplace Worker with its D1 migrations and R2 binding. Sign the owner in to Connect and accept upload terms.
2. Open **Avatars → Publish Avatar**, choose a rectangular image with both sides at least 256 px, move the crop, and save. Fill in the name, description and tags. Verify the confirmation identifies the author by display name and Author ID and explains that applied copies stay with other Bots.
3. Publish and compare the detail image with the form preview. Verify the description, tags, author and Apply Count of 0. Read the canonical result with `deepseekbot marketplace-avatar-detail <id>`. Confirm a file with a 255 px side is refused.
4. Seed more than 24 listings from at least two accounts, use **Load more**, and compare the visible IDs with `deepseekbot marketplace-avatar-list [--cursor <cursor>]`. Browse as a Team member, verify the publish entry is absent, and verify a member publish call receives `permission-required`.
5. Return to **Bots** and verify the current search, sort and cards are preserved. Initial Bots browsing makes no Avatar list request.
6. With listed Avatars tagged `Blue` and `blue`, open **Avatars** and verify that the `blue` chip shows their combined count. Select the chip, enter a keyword from a listing's name, description or tags, and press Enter. Compare the cards and each subsequent page with `deepseekbot marketplace-avatar-list --query <keyword> --tag BLUE`, and compare counts with `deepseekbot marketplace-avatar-tags`. Search for an absent keyword and verify the filtered empty state. Clear the keyword and select **All** to restore the full grid. Hide or remove a listing in the isolated Worker and verify it disappears from search and counts.
7. Seed Avatar applies from both seven-day windows and run the daily Worker job. Open **Avatars** and select **Hot**, **New** and **Rising** beside the search field. Compare the ordered cards with `deepseekbot marketplace-avatar-list --sort <hot|new|rising>`. Select a tag and search within a ranking, then return to **All Avatars** and confirm the filters remain applied. After a later run with no qualifying entries, confirm the ranking shows its empty state.

### Publish a Bot's current Avatar

1. As the Host owner, set a 256 × 256 PNG on a Bot. Open its profile, then **More** → **Publish Avatar**. Repeat from the Bot's DM context menu.
2. Zoom in one step. Confirm the 256 px crop message and disabled Save action. Return the slider to minimum, save, and publish using the existing author form. Compare the detail image with the crop and read it with `deepseekbot marketplace-avatar-detail <id>`.
3. Repeat with a Bot that has an Avatar Appearance. Verify the published still matches the Bot's appearance. Verify both menu entries are absent for a Blobatar-only Bot and for a Team member with `bots.manageAll`.
4. Run `deepseekbot marketplace-avatar-publish --from-bot <bot> --name <name> --confirm` as owner. Use a compliant stored image for success. Verify `no-stored-avatar` for a Blobatar, `unprocessed-image` with a Web instruction for a noncompliant image, and `permission-required` as a member.

## Tob install review

The import confirmation shows the standing memory usage and effective limits from the staged files. Check an older Bot Marketplace entry that exceeds a default limit and an entry carrying a valid custom pair. Before confirming, compare the usage to the CLI's `marketplace-install <listing-id>` review result. After confirming, read the new Bot's standing memory limits.

Install opens a review step: Tob reads the staged files and the step shows **Tob found nothing risky**, the findings (prompt injection, sends data out, script) with **Install anyway**, or **Tob couldn't review this Bot** with **Install without review**. Back creates nothing. The real-model journey is `node scripts/e2e-install-review.mjs`: it serves a local Marketplace with a planted-injection Bot and a clean Bot, launches an isolated Host pointed at it, and asserts the planted file is flagged, the clean Bot is not, a review creates no Bot, and `marketplace-install <id> --review <review-id> --confirm` installs. Use the AX model selection on the newest DeepSeek model.

## Marketplace Skills

The Worker indexes public repositories tagged `tobs-skill`; each folder with a `SKILL.md` is one entry pinned to a commit. A malicious scan finding keeps the entry unlisted; a warning lists it with a tag.

1. Serve a task-local Worker: wrap `handlerForEnv` with a local SQLite D1 and the real GitHub client, run the skills discovery phase (in-scope repositories only, for example `BotHarness/DeepSeekBot`), and set `marketplaceUrl` in the Host profile. Node needs `NODE_USE_ENV_PROXY=1` and the proxy CA to reach GitHub from a cloud session.
2. `shot <label> --bot-mode --click Marketplace --click-text Skills --wait-text <name>` shows the grid. Use `--click-text Skills`, not `--click`: the accessible name is not unique. Search, then open a card: the dialog shows SKILL.md, the Has scripts list, the scan warning and the file list. Compare with `deepseekbot marketplace-skill-list --query <q>` and `marketplace-skill-detail <id>`.
3. **Add…** downloads and re-scans the files on the Host. Tick a Bot and **Global (every Bot)**, then **Add**. Prove canonical state: one commit `skills: add <name> from Marketplace` in the Bot's memory repository, `metadata.tobs-source/tobs-repository/tobs-hash` in its `SKILL.md`, `<DSH home>/skills/<name>/` for global, `rpc botharness/botSkills '{"slug":"<slug>"}'` lists it, typing `/<name>` in the Bot's composer offers it, and the Worker install count rises by one per target.
4. Add again: the targets show the name conflict and the dialog asks to add renamed (`<name>-2`) or replace. `deepseekbot skills-add <id> --bot <slug> --confirm --on-conflict rename` gives the same result.

### Pasted links, updates and app connections

skills.sh search was dropped on 2026-11-30 (its API requires authentication), so Skills search covers the Tobs Marketplace only. Serve a task-local Marketplace stub with one uploaded Skill whose `SKILL.md` declares `metadata.required-app-connections: [gmail]`, and a switch that bumps the upload revision.

1. On **Skills**, search for the stub Skill and compare with `deepseekbot market skills search <q>`. Only Tobs results appear, and rankings stay hidden while searching.
2. **Paste a link… / 粘贴链接…**, enter a public GitHub folder URL or a skills.sh link and **Review / 检查**. The S1 review card shows the source link and the external-source note. Add it to a Bot; `deepseekbot skills added` lists the copy with `external` set. Typing a Skill link into search offers **Review and add…** instead of searching. On a Bot's profile, the Skills card's **Add from a link… / 从链接添加…** opens the same flow with that Bot ticked.
3. Add the Gmail-declaring Skill to a Bot without a Gmail grant. The result shows **Connect apps for this Skill / 还需要连接应用** with **Connect gmail**, which opens the Connect app dialog on Gmail.
4. Bump the stub revision. **Yours / 你的** marks the Skill **Update / 有更新** and `skills added` reports `updateAvailable`. Opening it shows the per-copy diff; nothing changes until **Update / 更新**. Afterwards that copy's hash changes and its `updateAvailable` clears, matching `deepseekbot skills diff` / `skills update`.

### Read Skill rankings from the CLI

With the Host pointed at a task-local Worker, run `deepseekbot market skills sections` before the daily job and expect three sections with empty entries. Seed listed Skills and receipts in both seven-day windows, then run the daily job. Compare each section's ordered Skills and scores with the corresponding `GET /v1/skills/sections/{section}` response. Run `deepseekbot market skills sections --section rising` and expect only Rising in the JSON array.

### Bot Skill installs from chat

1. Start an isolated Host with the AX OpenCode Go profile and
   `--no-deepseek-secret`. Create a Bot without App management grants.
2. Send the Bot a DM asking it to find a PDF Skill and install it for itself
   through the CLI. Give it a public GitHub folder URL or skills.sh link when
   the Tobs Marketplace has no match. `skills add` without flags only previews; the Bot installs
   with `--review <reviewId> --confirm`, which follows the Bot's approval
   rules: under the default template the owner sees a card, so approve it;
   after setting the Bot to always-allow, a second clean Skill installs without
   a card. A warning scan always raises a card. Confirm the Bot
   replies with what it installed and where it came from. Use
   `deepseekbot skills added` to verify the source and hash.
3. Ask the same Bot to install the Skill globally. Observe the owner DM card
   showing the scan and target before any global copy appears. Reject the card
   and verify the global copy remains absent.

## All tab, Yours and the wide view

1. Point the Host at a task-local Marketplace (Worker or a stub serving `/v1/sections/hot`, `/v1/skills`, `/v1/skills/<id>` with uploaded files, and `/v1/avatars/sections/hot`). Add one Skill to a Bot and globally, and a second Skill to the Bot only, with `marketplaceSkillReview` and `marketplaceSkillAdd`. Seed one `connector_accounts` row with status `expired` and one `active`.
2. Open the Marketplace. **全部 / All** is selected and **你的 / Yours** sits above the type sections: the expired connection with **Reconnect**, then each added Skill once with its targets (`Skill · Helper、全局`). The active connection is absent. Compare the Skills with `deepseekbot skills added`. Clicking a Skill row opens its detail dialog; a Host with nothing added and no broken connection shows no Yours section.
3. In the narrow Side column each grid is one column and the scrolling page's `scrollWidth` equals its `clientWidth`. Drag the Side column sash to about 900px: the type grids lay out three columns and Yours spans the width.
4. The Skills tab shows **Hot**, **New** and **Rising** above **All Skills** only when the Host's `marketplaceSkillSections` returns entries; an older Host without it, or empty rankings, shows the plain list. Searching hides the rankings.

## Gotchas

- Install source is an optional named gateway argument (`list`, `hot`, `new`, `rising`, `digest`). A source-bearing `/api/botharness/marketplaceInstall` request must reach the review owner, not fail with `unexpected "source"`. An expired review must still be refused; reaching that refusal proves admission only, not a successful installation. Qualify installation with a real staged review separately.

- The default `verify-app shot` locale is English; Chinese accessible names require `--locale zh`. The fresh Profile welcome dialog must be dismissed before market interaction.
- Production tie ordering changes only after the Worker and migration `0011_star_tiebreaks.sql` deploy. Old three-field stars cursors receive `invalid-cursor`; reopening/retrying starts from page one. Other cursors remain compatible.
- Browser sorting preferences are device-local; target-Client CLI preference control remains tracked by #2096. The existing `marketplace-list --sort` exercises each catalog order directly.

### Apply a Marketplace Avatar

1. Open a published Avatar in the Marketplace on the connected Host. Click **Apply** and select a Bot with a plain avatar. Confirm that the picker shows the Bot and omits the replacement warning.
2. Choose a Bot with an editable Appearance. Confirm the warning appears before the write, apply the Avatar, and open the Bot’s profile to check the new image. Check the same Bot with the CLI.
3. After the receipt reaches the Worker, run `deepseekbot marketplace-avatar-detail <id>` to confirm the increment. Apply again to the same Bot and check that the count stays the same.


### Report a Marketplace Avatar

1. Publish an Avatar on the isolated Worker and apply it to a test Bot. Open the loaded Avatar detail as a browsing Human. Click **Report**, add a reason, submit, and wait for **Report received**.
2. Run `deepseekbot marketplace-avatar-report <id> --reason <text>` from the same Host. Confirm the combined reports from that source count once.
3. On the isolated Worker, complete the report challenge from enough distinct sources to reach the configured threshold. Confirm the Avatar disappears from the list, its detail and image return 404, and another attempt to apply it is refused. Reopen the original Bot profile and compare its local Avatar.
4. With the isolated Worker's admin token and URL in the CLI environment, use `deepseekbot marketplace-blocklist restore avatar <id>` and confirm the original Apply Count. Use `block` and `restore` again and check that the same visibility rule applies.

The Worker HTTP coverage is in `packages/market/test/market-avatars.test.ts`. The Host copy check is in `packages/core/test/marketplace-avatar-apply.test.ts`.

### Manage Marketplace Avatars

1. Sign the Host owner into a test Connect account on an isolated Marketplace and publish two Avatars. Apply one to a Bot. From **Avatars**, open the cube action **My uploads**. Compare the published rows and Apply Counts with `deepseekbot marketplace-avatar-mine`.
2. Edit the name, description and tags. Compare the public detail and image with the original, and confirm that the image bytes are identical. Check that search finds the new name and tag, and that filtering by the old tag excludes the edited Avatar. Verify a Team member cannot open the dialog.
3. Keep the Avatar detail open in a second browser. Delete the Avatar from My Avatars. Check that the listing disappears and the second browser displays **This Avatar is no longer available** when applying to a Bot. Confirm the Bot that already applied it still has the same bytes. Delete the test Connect account and check that the remaining listing and its R2 image are removed.

## Marketplace topics on Tobs mobile

The topic and tag filters (`ui/shell/marketplace-topics.tsx`) are a `SystemListSheet` (#5682). On iOS it is a SwiftUI `List` on the system sheet glass at the medium detent, with the native close button. On Android it is a Material `ModalBottomSheet` with `ListItem` rows. Neither paints a fill. The web build falls back to the `Sheet` shell.

Use the native iOS and Android lanes, in light and dark, with the Marketplace loaded. No Host is needed for Bots topics. Avatar tags need `EXPO_PUBLIC_MARKETPLACE_AVATARS=on`.

1. Open **Marketplace** and tap **Topics / 主题** in the header. The sheet lists **All topics / 全部主题** and then each topic with its count. A loading row shows while the list refreshes, and an error note with **Retry** replaces it on failure.
2. Pick a topic. The sheet dismisses and the visible cards match the topic filter (`deepseekbot marketplace-list --topic <topic>`, or the `topic=` request).
3. Reopen it. The chosen topic has the trailing checkmark, and **All topics** clears the filter.
4. Dismiss it by swipe-down, by the close button on iOS, and by Back on Android. Each time the screen underneath stays as it was.
5. Repeat with **Avatars → tags**, which uses the same sheet with tag counts.

## Marketplace Avatars on Tobs mobile

Set `EXPO_PUBLIC_MARKETPLACE_AVATARS=on` before exporting the bundle or starting Metro. The EAS development profiles and mobile verification job set it. Restart Metro after changing the flag. Store bundles leave it unset until Human QA passes on both platforms. With the flag unset, the Marketplace shows Bots, Bot settings hides Publish Avatar, and direct Avatar links return to the Marketplace.

Use the native iOS and Android lanes. Repeat at default, intermediate and maximum system text in light and dark. Capture matched English light and Chinese dark before and after frames with loaded data. Use a paired Host pointed at an isolated Marketplace seeded with several pages and shared tags.

1. Open **Marketplace → Avatars**. Use the header search and filter to search by name and combine the search with a tag, check the tag count and load another page. Open a result and compare its image, name, description, tags, author ID and Apply Count with the existing CLI.
2. Apply to a plain Bot and then to one with an editable Appearance. Confirm Apply starts disabled and the picker shows portraits for the eligible Bots. Select each Bot and check its selection mark, then confirm the replacement warning appears for the editable Appearance. Apply and check that the Bot profile updates. Repeat with a member on the paired Host.
3. As the Host owner, open Publish Avatar from the header menu and choose a rectangular photo, crop it with the system picker, publish and compare the detail image. Try a 255 px crop and verify the refusal. Open Settings on a Bot with a stored Avatar and publish its still image. Verify the owner controls are hidden for a member and the Bot action is hidden for a Blobatar-only Bot.
4. Open **My Avatars** from the header menu, edit the details and confirm search returns the new name and tags. Keep the detail open in a second Client, delete the listing and verify a new apply is refused. Restart the Host and the app and check the applied Bot still shows its local Avatar.
5. Report a seeded Avatar and verify the acknowledgement. Try the soft keyboard in search, name, description, tags and report reason. At each scale, move between fields and scroll to submission, then retry a refused request with the same draft.
