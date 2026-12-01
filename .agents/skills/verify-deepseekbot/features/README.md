# DeepSeekBot feature map

| Feature | Needs a model | Scripted journey | File |
| --- | --- | --- | --- |
| Anonymous Bot Session token telemetry | only for live reply proof | `scripts/e2e-token-telemetry.mjs` | [token-telemetry.md](token-telemetry.md) |
| Saved IM settings before connection checks | no | `verify-app` isolated settings path and read-mode CLI | [im-settings-loading.md](im-settings-loading.md) |
| Lightweight settings during first-Tob preparation | no | `scripts/e2e-settings-loading.mjs` | [settings-loading.md](settings-loading.md) |
| Durable timed-question answers across Host restart | yes | `verify-app` original card + `user-question-answer` | [timed-question-recovery.md](timed-question-recovery.md) |
| Tobs channel group create, rename, delete and failure recovery | no | `verify-app` sidebar path | [channel-sections.md](channel-sections.md) |
| Unsupported DSH version and missing Channels routes | no | `verify-app` Bot mode and online `doctor` | [dsh-host-compatibility.md](dsh-host-compatibility.md) |
| Complete environment backup across versions | no | `verify-app` Settings + backup CLI | [profile-backup.md](profile-backup.md) |

| Mobile concurrent paired Hosts, Chats and Activity | only for a reply | shared-device two-Host journey | [phone-multiple-hosts.md](phone-multiple-hosts.md) |
| Phone long-press Bot/group/section deletion | no | `scripts/e2e-mobile-deletion-web.mjs` | [phone-deletion.md](phone-deletion.md) |
| Native Subagent presets, live-parent CLI and background wake lifecycle | yes for child results | `verify-app` Bot DM and direct CLI | [subagent-presets.md](subagent-presets.md) |
| Bot calls: iPhone, Android and Mac or Windows desktop | yes for replies | `scripts/e2e-call-media.mjs`; `scripts/e2e-desktop-call.mjs`; `deepseekbot call-simulate` | [bot-call.md](bot-call.md) |
| Speech service pickers, account and public catalogs, Xiaomi MiMo TTS and ASR | no | none (isolated Host, Web Client and CLI) | [voice-provider-mimo.md](voice-provider-mimo.md) |
| Local Computer video: Windows to physical Android | no | Windows testing-center native journey | [local-computer-video.md](local-computer-video.md) |
| Bot Marketplace cards, filters, remembered sorting, upload/import and Tob's install review | yes | `verify-app` Bot mode path; `scripts/e2e-install-review.mjs` | [marketplace.md](marketplace.md) |
| Connect account recovery, encrypted pairing, resources and native private input | yes for DM/tool/private request; no for account recovery | `scripts/e2e-connect-account-recovery.mjs`; `verify-app` isolated Host and shared native QA | [connect-channel.md](connect-channel.md) |
| SSH tunnel to an existing Linux Host | no | `verify-app` two-Host path and system SSH | [ssh-host.md](ssh-host.md) |
| Browser Remote Host joining through Environments, icon strip, local appearance/notifications and Host-level settings | only for a reply | `verify-app` two-Host path | [remote-hosts.md](remote-hosts.md) |
| Exact remote Channel owner Bot name, models, Workspace grants and approval templates | no | `verify-app` isolated two-Host path + direct CLI | [remote-bot-settings.md](remote-bot-settings.md) |

| VRM companion Panel | yes for speaking | `scripts/e2e-vrm-companion.mjs` | [vrm-companion.md](vrm-companion.md) |
| Desktop whole-window zoom (controlled S1 / Windows candidate) | no | `scripts/e2e-desktop-zoom-launch.mjs`, `scripts/e2e-desktop-zoom-windows.mjs`, `scripts/e2e-dock-zoom.mjs`, `scripts/e2e-workspace-chrome.mjs` | [desktop-window-zoom.md](desktop-window-zoom.md) |
| Global search: Alt/Option+K, settings results and pinyin matching | no | `verify-app` Bot mode path | [global-search.md](global-search.md) |
| Team mode: Owner password, members, member sign-in, automatic Channel membership, M15 security suite | no | `verify-app` Owner path + member browser + `deepseekbot --as`, `scripts/e2e-team-auto-join.mjs`, `scripts/e2e-team-human-dm.mjs`, `scripts/e2e-team-profile-setup.mjs`, `scripts/e2e-team-security.mjs`, `scripts/e2e-team-security-engines.mjs` | [team-mode.md](team-mode.md) |
| DeepSeekBot device-local appearance | no | `scripts/e2e-local-appearance.mjs` | [local-appearance.md](local-appearance.md) |
| Selected-Client preferences, layout and shortcuts from the CLI and Tob | only for `--natural` | `scripts/e2e-client-settings.mjs`, `scripts/e2e-client-settings-tob.mjs` | [client-settings.md](client-settings.md) |
| Functional Panel appearance | no | `scripts/e2e-panel-appearance.mjs`, `scripts/e2e-nested-appearance.mjs` | [panel-appearance.md](panel-appearance.md) |
| Global panel materials | no | `scripts/e2e-global-materials.mjs` | [global-materials.md](global-materials.md) |
| Tob DM and App management grants, including management, grant changes and typed CLI admission | yes for model reply; no for typed CLI approval | `scripts/e2e-tob-home.mjs`, `scripts/e2e-tob-model-runtime.mjs`, `scripts/e2e-tob-bot-management.mjs`, `scripts/e2e-tob-channel-management.mjs`, `scripts/e2e-tob-group-settings.mjs`, `scripts/e2e-tob-group-decisions.mjs`, `scripts/e2e-tob-delegation.mjs`, `scripts/e2e-team-security.mjs` | [tob-home.md](tob-home.md) |
| DSH Session list Bot folders | for fresh execution | `scripts/e2e-bot-session-folders.mjs` | [bot-session-folders.md](bot-session-folders.md) |
| Subscription Engine Session context, Model Choice, idle resume and lost-session recovery | yes | `verify-app` isolated Host, `deepseekbot session-model` and `deepseekbot engine use` | [engine-session-context.md](engine-session-context.md) |

One file per user-facing feature. Each file has four sections: `Sub-features`, `How to get to it (user POV)`, `Driving it with verify-app`, and `Gotchas`.

| Feature                                                                                            | Needs a model              | Scripted journey                                                                                     | File                                                 |
| -------------------------------------------------------------------------------------------------- | -------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Bot mode entry and the default DeepSeek Bot                                                        | no                         | `scripts/e2e-bot-mode-sidebar.mjs`, `scripts/e2e-panel-workspace.mjs`, `scripts/e2e-bot-mode-exit.mjs`                                                                   | [bot-mode.md](bot-mode.md)                           |
| Bot mode layout (unified Sessions, Channel header, Profile, settings, files and Inbox) | no | `scripts/e2e-panel-workspace.mjs`, `scripts/e2e-windows-caption-strip.mjs`, `scripts/e2e-channel-sessions.mjs`, `scripts/e2e-bot-subpanels.mjs`, `scripts/e2e-browser-computer-subpanels.mjs`, `scripts/e2e-panel-size-persistence.mjs`, `scripts/e2e-panel-resize-stability.mjs`, `scripts/e2e-nested-channel-panels.mjs`, `scripts/e2e-channel-sessions-desktop.mjs`, `scripts/e2e-bot-mode-sidebar.mjs`, `scripts/e2e-subpanel-drag.mjs`, `scripts/e2e-avatar-scroll.mjs` | [bot-mode-dock.md](bot-mode-dock.md) |
| Composer main/task model settings, presets and Orchestrator shortcuts | yes, for reply evidence | `scripts/e2e-model-picker-alignment.mjs` | [orchestrator-model-switch.md](orchestrator-model-switch.md) |
| Model Presets and shared configuration | no | `scripts/e2e-team-security.mjs` (C4) | [model-presets.md](model-presets.md) |
| Model providers and permission | yes, for reply evidence | `scripts/e2e-team-security.mjs` (C2 and C3) | [model-providers.md](model-providers.md) |
| Subscription Engines in Routing Groups | no | `verify-app` model settings and `deepseekbot model-group-create` / `model-group-update` | [routing-group-engine-members.md](routing-group-engine-members.md) |
| Native model settings handoff | no | `verify-app` settings path | [native-settings-handoff.md](native-settings-handoff.md) |
| Live IM Bot pickers | no | `verify-app` settings path | [im-bot-pickers.md](im-bot-pickers.md) |
| Private input with mixed local/IM sources | yes, for native tool/approval proof | `scripts/e2e-private-input-origin.mjs` | [private-input-origin.md](private-input-origin.md) |
| Bot DM reply, cross-Host route continuity and LAN admission                                                                       | yes                        | `scripts/e2e-llm-scenarios.mjs --scenario dm-reply`                                                  | [bot-dm-reply.md](bot-dm-reply.md)                   |
| Bot-to-Bot Group mentions and wake                                                                 | yes                        | `scripts/e2e-llm-scenarios.mjs` (nightly)                                                            | [bot-group-mention.md](bot-group-mention.md)         |
| Group send review | yes for A/B; no for direct tools | `scripts/e2e-group-send-review.mjs`, `scripts/e2e-group-peer-review.mjs`, `scripts/e2e-group-busy-review.mjs`, `scripts/e2e-group-responsibility.mjs` | [group-send-review.md](group-send-review.md) |
| Group member selection and invitations | no | `verify-app` Create channel and Group Members paths | [group-invitations.md](group-invitations.md) |
| Conversation timeline: static ordinary avatars, memory display, new-messages divider, return to latest, bidirectional pages, kept place, folding, image preview, reactions, search, member mention, iOS/Android raw-source selection, GenUI documents and reports | for replies; GenUI model optional | `scripts/e2e-context-overflow.mjs`, `scripts/e2e-timeline-navigation.mjs`, `scripts/e2e-genui-reports.mjs`, `scripts/e2e-genui-documents.mjs` | [conversation-timeline.md](conversation-timeline.md) |
| PersonaBot creation and restart persistence                                                        | for Bot-created Bots       | `scripts/e2e-personabot-create.mjs` (CI)                                                             | [personabot-create.md](personabot-create.md)         |
| Stop a working Bot (Web Client)                                                                    | yes                        | `scripts/e2e-web-stop.mjs`                                                                           | [bot-stop.md](bot-stop.md)                           |
| Phone pairing, inbound Connections, onboarding Quick connect, QR images and route guidance | no | `scripts/e2e-mobile-pairing-web.mjs`, `scripts/e2e-device-pairing.mjs`, `scripts/e2e-mobile-sim.mjs`, `scripts/e2e-mobile-pair-android.mjs`, `scripts/e2e-phone-recovery.mjs` | [phone-pairing.md](phone-pairing.md) |
| Phone Environment sheet, Chats header and Android Host accent | no | none (shared-device native path) | [phone-drawer-views.md](phone-drawer-views.md) |
| Phone tab long-press menus (recent conversations, Sessions and pending Activity) | no | none (shared-device native path) | [phone-tab-menus.md](phone-tab-menus.md) |
| Phone Sessions navigation style (Drawer / Stacked) and landing settings | no | none (shared-device native path) | [phone-sessions-navigation.md](phone-sessions-navigation.md) |
| Phone Chats swipe actions and Remote Host section creation | no | none (shared-device native path) | [phone-chat-row-actions.md](phone-chat-row-actions.md) |
| Phone Remote Host sections and Pinned list | no | shared-device queue; `scripts/e2e-mobile-sim.mjs` | [phone-pinned-list.md](phone-pinned-list.md) |
| Native mobile quiet send, connection/loading feedback, history entry/retry and Cloud row opening | no (except live-reply regression) | none (shared-device native path) | [phone-qol.md](phone-qol.md) |
| Native mobile message composer | no (except Bot reply) | `scripts/e2e-mobile-chat-resume.mjs` (assigned physical iOS session; other checks use the shared-device native path) | [phone-composer.md](phone-composer.md) |
| Native Bot Session detail and Model Choice | yes for live turns | Assigned iOS/Android device and isolated Host | [phone-session-detail.md](phone-session-detail.md) |
| Native mobile Profile paging/cache, Channel files, preview/share and original message | no | none (shared-device native path) | [phone-channel-files.md](phone-channel-files.md) |
| Mobile press feedback, semantic haptics and local setting | no (except seeding a real decision) | none (shared-device native and physical-device path) | [phone-haptic-feedback.md](phone-haptic-feedback.md) |
| Native Bot creation entries, Marketplace cards/profiles, Git/Zip import and recovery | no | `scripts/e2e-personabot-create.mjs` + imported `scripts/e2e-zip-import-proof.mjs` (Host/CLI only; native uses shared-device path) | [phone-bot-create.md](phone-bot-create.md) |
| Native mobile chat backgrounds | no (except live-reply regression) | none (shared-device native path) | [phone-chat-backgrounds.md](phone-chat-backgrounds.md) |
| Android launch, sheets, shell and chat presentation | no | Launch: queued native check; interactions: `scripts/e2e-mobile-android-interactions.mjs` | [phone-android-interactions.md](phone-android-interactions.md) |
| Phone Routing Group editing | no | shared-device queue and Host CLI readback | [phone-routing-groups.md](phone-routing-groups.md) |
| Phone notifications and paired computers (iOS Simulator)                                           | for the approval step      | `scripts/e2e-mobile-sim.mjs` (Mac)                                                                   | [phone-notifications.md](phone-notifications.md)     |
| Bot Browser on the phone                                                                           | no                         | `scripts/e2e-mobile-browser-web.mjs`                                                                 | [phone-browser.md](phone-browser.md)                 |
| Voice services on the phone: TTS/ASR Providers, catalogs, samples and defaults | no | none (shared-device native path, provider fixture) | [phone-voice-settings.md](phone-voice-settings.md) |
| Token usage on the phone                                                                           | yes                        | `scripts/e2e-mobile-usage-web.mjs`                                                                   | [phone-usage.md](phone-usage.md)                     |
| Routines on the phone                                                                              | no                         | `scripts/e2e-mobile-routines-web.mjs`                                                                | [phone-routines.md](phone-routines.md)               |
| Approval Templates, the Approval Reviewer and its self-escalation guard                            | for the reviewer and guard | none                                                                                                 | [approval-templates.md](approval-templates.md)       |
| Native activity rows, explicit menu navigation and swipe triage | no for rows; yes for the swipe web journey | `scripts/e2e-mobile-activity-swipe-web.mjs` (web preview; native rows stay a shared-device manual path) | [phone-activity.md](phone-activity.md) |
| Clear all BotHarness data (preview, second confirmation, restart removal) | no | none (disposable Host only) | [data-reset.md](data-reset.md) |
| Storage used, chat media cleanup (by chat, age, type) and old message cleanup (by chat, age); preview then confirm | no | none (disposable Host only) | [storage-cleanup.md](storage-cleanup.md) |
| About and running product identity | no (source-only observation; packaged/restart pending) | none (manual path) | [release-identity.md](release-identity.md) |
| Historical Overview: idle PersonaBot (retired by #2026) | no | `scripts/e2e-activity-idle.mjs` | [activity-center-idle.md](activity-center-idle.md) |
| Temporary Workspace Grant authorization, read and revocation | no | `scripts/e2e-workspace-grant.mjs` | [workspace-grant.md](workspace-grant.md) |
| App connections: Composio, remote MCP and Google Workspace, per-Bot access, CLI | no (yes for a live Bot turn) | `dev-connectors.mjs check`, then `verify-app launch --connectors` for saved credentials | [app-connections.md](app-connections.md) |
| Default Bot Browser open, observe, stop and Access refusal | no | `scripts/e2e-browser-lifecycle.mjs` | [browser-lifecycle.md](browser-lifecycle.md) |
| Skill Invocation from `/` and Bot-installed Skills in a Bot DM or Group Channel | yes for the reply | `verify-app` DM/Group; `skills-list`, `send --skill` / `channelSend` | [skill-invocation.md](skill-invocation.md) |
| Composer footer customization and optional reply speed | yes for a speed sample | none (Web interaction path) | [composer-footer.md](composer-footer.md) |
| Disposable Memory history, restore, stale-head refusal and member own-Bot CLI | no | `scripts/e2e-memory-restore.mjs`, `scripts/e2e-team-bot-memory.mjs` | [memory-restore.md](memory-restore.md) |
| Version-bound Memory images, Markdown previews and CLI export | no | `scripts/e2e-memory-images.mjs`, `scripts/e2e-memory-markdown.mjs`, `scripts/e2e-memory-formats.mjs` | [memory-images.md](memory-images.md) |

| Activity Center: shared header Environment selector, per-item source badges, approvals, Remote Host actions, Channel mute and independent control-rail indicator; page and Dock | yes (real pending requests) | `scripts/e2e-inbox-tool-approval.mjs`, `scripts/e2e-activity-live.mjs`, `scripts/e2e-activity-approve-sync.mjs`, `scripts/e2e-activity-load.mjs` | [activity-inline-approval.md](activity-inline-approval.md) |

| Assignment Report identity, continuation, restart and refusals | no for reads; yes to produce reports | none (isolated Host CLI journey) | [assignment-report-continuation.md](assignment-report-continuation.md) |
| Steer a running Subscription Engine Assignment | yes (Codex or Claude subscription) | none (isolated Host CLI journey) | [engine-assignment-steering.md](engine-assignment-steering.md) |
| Steer a Subscription Engine Orchestrator from a Group or DM | yes (Codex or Claude subscription) | `verify-app` isolated Host, authenticated Team members and `session-transcript` | [engine-orchestrator-steering.md](engine-orchestrator-steering.md) |

| Container Computer start, real frame and stop (candidate; Engine prerequisite) | no | `scripts/e2e-computer-lifecycle.mjs` | [computer-lifecycle.md](computer-lifecycle.md) |

## Coverage and maintenance

| IM DM commands, current authority and canonical reply outcomes | no for commands; yes for ordinary follow-up | none (isolated Host, CLI and authorized native IM path) | [im-dm-commands.md](im-dm-commands.md) |

The index routes verification; it is not a list of features proven on the current commit.
Some files contain manual paths or API-only journeys. Read each file's preconditions and
limits. Native journeys run only through the [shared device QA queue](../../../../docs/agents/device-qa.md).
After a failed drive use [observation](../references/observation.md) before retrying.

Run `node scripts/verification-report.mjs` for the complete behavior/script inventory and
selected runtime evidence. See the [coverage report guide](../../../../docs/agents/verification-inventory.md)
for metrics, evidence selection and contributor requirements.

Run `node scripts/check-feature-map.mjs` for reference and inventory integrity.
The check fails for a missing feature row, required section, local link or script, and when
an index row's scripted journeys disagree with its feature file. It runs in lint. Passing
checks only reference integrity: update and run the affected paths when the product changes.

| Cloud Agent Host connections | yes for Agent response; no for credential management | isolated Host plus real TOB UAT, two Hosts for collaboration | [cloud-host-connections.md](cloud-host-connections.md) |
| IM conversation mirroring and forwarding settings | no for settings; yes for a model-generated reply | `verify-app` settings path; real IM destination required for delivery | [im-conversation-mirroring.md](im-conversation-mirroring.md) |
| Memory working and commit diffs | no | `scripts/e2e-memory-diff-wrap.mjs` | [memory-diffs.md](memory-diffs.md) |

## Not mapped yet

Legacy issue-era journeys often expect a prepared Host, fixed port or seeded fixture. Being
present under `scripts/` does not make a journey current or safe to run indiscriminately.
Prioritize gaps touched by the current PR; add a map entry after its path works against an
isolated instance, with the visible result and canonical read described.

Known gaps include standalone Activity Center/Inbox workflows, broader Memory recovery,
desktop Browser/Computer lifecycle and IM connection/delivery. Some have partial
coverage inside other feature files and CLI commands, but no complete feature-map entry.
The unmapped inventory is a discovery list, not a claim that each script is broken.

Historical failures from 2026-10-14 (not requalified by this audit):

- `scripts/e2e-activity-entry.mjs` passed login, then timed out on `.bh-overview` behind onboarding.
- `scripts/e2e-harvest.mjs` needed a model reply and timed out without one.

| Image wallpaper | no | `scripts/e2e-image-wallpaper.mjs` | [image-wallpaper.md](image-wallpaper.md) |

| Video wallpaper | no | `scripts/e2e-video-wallpaper.mjs` | [video-wallpaper.md](video-wallpaper.md) |

| Appearance recovery | no | `scripts/e2e-appearance-recovery.mjs`, `scripts/e2e-message-history-mask.mjs` | [appearance-recovery.md](appearance-recovery.md) |

| Three-action tool approval, CLI Shell prefixes, and coherent Full Access | yes | `scripts/e2e-tool-approval-simple.mjs`, `scripts/e2e-mobile-shell-scope-keyboard.mjs` | [tool-approval-simple.md](tool-approval-simple.md) |
| Workspace request read/write approval and original-task continuation | yes | `scripts/e2e-workspace-request-write.mjs`, `scripts/e2e-mobile-folder-browse-web.mjs` | [workspace-request-write.md](workspace-request-write.md) |

| Phone language and appearance | no | Queued native checks; preference and mounted composer regression tests | [phone-interface.md](phone-interface.md) |

| Mobile group/Bot avatars and separate chat backgrounds | no | none (Expo and shared-device user path) | [phone-channel-avatars.md](phone-channel-avatars.md) |


| Mobile workspace history and source transitions | no | shared Android/iOS device lanes; two paired QA Hosts and two Cloud accounts | [phone-workspace-navigation.md](phone-workspace-navigation.md) |
