# UI design standard

[中文](ui-design.zh.md)

This is the shared design standard for every new or changed product interface: Web, desktop and native mobile. It also governs design reviews. Platform guides specify the components; [UI copy](ui-copy.md) specifies wording. Existing screens adopt this standard when touched; this document does not claim a completed product-wide redesign.

**Use layout, icons and interaction to explain the interface. Keep it simple.** A person should recognize the object, current state and next action from the screen's structure and controls. Labels name things and actions; descriptive prose supplies only information the interface cannot communicate clearly and safely.

## Product principles

These apply to every implementation, not only one feature.

1. **Common actions within easy reach.** Design from how people use the product: the frequent action is the most visible one. Buttons, cards and lists read clearly; separate areas with background colour and spacing rather than borders.
2. **Layout tells the story.** Use arrangement and icons to show what a feature does instead of long descriptions. When an explanation is genuinely needed, put it behind an info icon button as a tooltip or popover shown on hover or click.
3. **Shortest natural path.** The flow follows what people are trying to do, so the common 80% of tasks take the fewest steps.
4. **Never leave people lost.** Every empty state guides to the next useful action. Split a hard configuration with sequential decisions into a stepper; keep related decisions together on one step.
5. **Help is one click away.** Link to the relevant documentation, or offer a one-click copyable prompt that people can ask a Bot directly.

## Design rules

1. **Structure before explanation.** Use hierarchy, proximity, spacing and grouping to show what belongs together and what matters now. If a paragraph is needed to explain where to look or which control to use, revise the layout or control first. A supporting description is optional, not a required row decoration.
2. **Recognizable controls and icons.** Use the owning platform or shell's components and familiar symbols. On mobile, follow the native component rules in [Mobile design](../../apps/mobile/DESIGN.md); Bottom sheets and pickers follow the [native-sheet standard](../../apps/mobile/DESIGN.md#bottom-sheets) (the Composer Model Choice picker: system sheet background, a native List with semantic colours, the native close button), which `pnpm lint` enforces with no baseline, and a sheet's scrolling body scrolls before the sheet itself drags (rule 4 there); Web and desktop follow [DSH UI](../../.agents/skills/dsh-ui/SKILL.md). Icons help identify objects, actions and states. Give every icon-only action an accessible name on Web, desktop and mobile. Pair unfamiliar or consequential actions with short visible labels. Colour alone must not carry meaning.
3. **Let the flow explain the task.** Show the current decision and its relevant information together. Give the primary action clear emphasis, acknowledge input immediately, and show progress, success or a recoverable failure where the action happens. Use focused steps for genuinely sequential decisions; keep a simple task in one place.
4. **Reveal detail when it is useful.** Keep secondary explanations, background and diagnostics behind a clearly labelled disclosure or help entry. Keep information needed for the current decision visible beside its action. Do not add a disclosure just to hide essential instructions or consequences.
5. **Retain essential text and facts.** Short labels, units, current values, permission scope, privacy limits, irreversible consequences and actionable errors remain explicit. Security comparisons must expose the complete required values before confirmation. Simplicity never means truncating a fingerprint, silently choosing for the user or weakening consent.
6. **Keep the design usable across modes.** Preserve reading order, keyboard/focus access, screen-reader names and reachable actions. Allow wrapping and scrolling at large text sizes. Apply the same hierarchy in both themes and maintained languages; use each platform's controls rather than copying another platform's appearance.
7. **One design language across panels.** The [Desktop/Web UI decisions](../decisions/desktop-ui.md#adr-0028) link the active design-system contracts. A selection changes colour and label weight only, never borders or size. Surfaces are separated by a gap that shows the canvas, not a line; borders belong to inputs and focus rings.
8. **Content scrolls freely under a sticky header.** A released drag ends where the platform's own scroll physics, including momentum, leave it, with no app-added snap, as on iOS and Android; only an iOS large title or a Material collapsing top app bar settles. Programmatic scrolls, such as a keyboard reveal, must not stop inside a heading block ([#5186](https://github.com/BotHarness/DeepSeekBot/issues/5186)).

Desktop style literals, viewport breakpoints and motion are enforced by [UI rules 1, 2 and 6](../../scripts/check-ui-rules.mjs) and the [design token guard](../../scripts/check-design-tokens.mjs).

[UI rules 3–5](../../scripts/check-ui-rules.mjs) check recognizable static cases for desktop icon sources, accessible names, status labels, focus rings and disabled styles. During review, inspect runtime spread props, distant wrappers and other cases the checker may miss. Verify rendered names and focus order for composed controls.

Use the shared primitives in the [desktop/Web component catalogue](../../packages/client/src/client/ds/README.md), enforced by [UI rule 7](../../scripts/check-ui-rules.mjs). Review whether differently named components duplicate a catalogue primitive.

Settings-row slots, descriptions of at most two lines and primary actions within one dialog are enforced by [UI rule 11](../../scripts/check-ui-rules.mjs). Review descriptions at large text sizes and verify one primary action per surface, including actions added by separate components or runtime data.

## Large text

Content grows with the system text size; fixed chrome stays its size and offers another way to read it. Each control falls in one of three cases:

| Where                                                            | At large text                                                                                                                                                                                                                                              |
| ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Body text, list rows, forms                                      | Everything grows. Text wraps and is never truncated to save room; at accessibility sizes (AX1–AX5, `theme.largeText`) side-by-side items stack.                                                                                                            |
| Buttons and rows with an icon and a label                        | Keep the icon and grow it with the label: size it from the label's text role times `theme.fontScale`, or give a SwiftUI symbol a `textStyle` font. When the row runs out of room, wrap the label or stack the controls; do not hide the icon.              |
| Icon-only buttons in navigation bars, toolbars and sheet headers | Do not grow with text. Use the native bar button where one exists, so iOS shows its Large Content Viewer on long press; custom ones share the header-action `xxxLarge` ceiling. Every one has an accessible name and a 44pt (iOS) / 48dp (Android) target. |

`node scripts/check-ui-rules.mjs` (in `pnpm lint`) rejects a glyph with a fixed size beside a text label (`unscaledLabelIcon`), a scaled glyph inside a fixed box (`fixedIconScale`) and a text-scaled Compose icon button (`scaledActionBox`). [Mobile code rule 2](../../apps/mobile/DESIGN.md#code-rules) and the [large-text acceptance contract](../../apps/mobile/DESIGN.md#system-text-and-large-text-acceptance) hold the platform details.

## Examples

| Situation                        | What communicates it                                                                                    | Text that remains                                                                                                 |
| -------------------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Pair a computer                  | Computer identity, grouped fingerprint card, one verification step, then a separate phone-approval step | Full fingerprints, a short comparison instruction, explicit match/cancel actions; explanation available on demand |
| Choose a setting                 | Grouped row, current value and the appropriate switch, picker or segmented control                      | Name and value; a hint only for a consequence the control cannot convey                                           |
| Save or retry                    | Immediate pending state, visible success, or an error next to the affected action                       | Specific action label and a brief recovery instruction                                                            |
| Grant access or remove something | Named target and scope beside the confirmation, clear primary/secondary actions                         | Permission scope, irreversible consequences and meaningful cancel/confirm labels                                  |

## Review gate

For each changed flow, reviewers verify:

- The object, current state and next action are recognizable without reading a block of explanatory prose.
- Every description adds a needed fact; layout, controls and feedback carry the interaction itself.
- Details are optional, while the facts required for an informed decision remain visible.
- Icons, labels and accessibility names convey the same meaning; no meaning depends on colour alone.
- The flow works with the platform's input methods, large text, both themes and maintained languages. Record untested platforms and accessibility modes separately.

Use the relevant platform's runtime verification and PR evidence requirements. A shorter paragraph or an attractive screenshot alone does not demonstrate a usable interaction.

## Message actions and read failures

Use the Web `ds/action-button` module or the native `primitives/button` adapter for card actions. Callers supply a semantic icon, a short action label, tone, pending state and their existing callback. The adapter owns the filled surface, icon colour, wrapping, disabled treatment and accessible pending state. Secondary actions must remain distinguishable from their containing message bubble or settings surface. Derived action colours resolve from global DSH tokens so portaled settings do not depend on Bot-mode ancestor variables. Keep the action name visible while pending; do not turn every action into an identical loading label.

Use `ds/read-failure` or native `primitives/read-failure` for standalone failed reads. Keep the summary short and native diagnostic details behind a disclosure. Reloading a failed read is valid; it must not replay an approval, message or other mutation. Approval and question cards retain their owning request guards and keyboard/focus contract.

Session maintenance uses the shared `session-maintenance` controller, scoped to a Host client and Bot DM. Failure cards and usage panels observe the same in-flight operation and outcome. Compact and new Session never resend messages. Group channels and Assignment failures do not expose these actions; the Host remains authoritative for busy and permission refusals.

## Request cards

Approval, question, grant and other request cards in a chat, Activity or companion surface follow one layout rule.

- **One content inset.** Every row starts at the same left edge. On desktop and Web the inset is `space.x4` (12px). The chat bubble supplies it in a chat, and the card's `inset` style supplies it elsewhere, never both. Native cards use `space.x5` (16px).
- **One row gap.** The heading, subject, warnings, notes and the action group are separated by one gap: `space.x3` (8px) on desktop and Web and `space.x4` (12px) on native cards. A nested group inside the card, such as a sentence above its command, repeats the same gap rather than a tighter one.
- **Nested blocks line up.** A well such as a command, diff or option list keeps its own inner padding, but its outer edge sits on the content inset. A primitive used as a row, such as the clickable summary `Button`, resets its padding with `paddingBlock`/`paddingInline`: StyleX resolves by property specificity, so a `padding` shorthand in `xstyle` loses to the primitive's own longhand.
- **Reading order.** Heading and state, then the subject (sentence and command or file), then irreversible effects and risks the Human must read before choosing, then the outcome, and the actions last. Context the Human can look up (rule scope, Host access, working folder, origin) goes behind the info icon or Details, not in a caption line on the card. Nothing sits above the card.

A request whose content has a familiar form uses it: an email as a letter, an event with a date block, a chat message as a message, a Skill with what it brings, a site as an address bar. Icons, names and origin come from the Host, and an unknown action keeps the general card ([#5902](../decisions/approvals.md#request-scenes)).

[UI rule `xstyleShorthand`](../../scripts/check-ui-rules.mjs) rejects a `padding` or `margin` shorthand in a style passed through `xstyle`. Review the rest with a rendered card: measure that row edges and gaps match in both themes.

## Component names and motion

**Name the component.** When discussing, planning, reviewing or implementing UI (issues, PRs, commits, code comments, chat), name the concrete component by its platform term from `GLOSSARY.md` → Native UI components: the Material 3 name on Android, the HIG name on iOS, and the API name (Compose, SwiftUI, UIKit, `@expo/ui`) when you mean code. Say "Android `ModalBottomSheet`" or "iOS pull-down button", not "popup", "弹窗", "drawer", "dropdown" or "the bottom thing". When a change covers both platforms, name both sides of the pair (Android `ModalBottomSheet` ↔ iOS form sheet). If a job has no counterpart, say so and name the custom surface recorded in `apps/mobile/DESIGN.md`. A component missing from the table is added to `GLOSSARY.md` and `GLOSSARY.zh.md` in the same change.

Animation is part of the product's feel. Any new or changed animation on web, desktop or mobile follows Emil Kowalski's skills (third-party, locked in `skills-lock.json`): `animate` to build web motion, `animate-expo` for React Native and Expo, `review-animations` before you ship it, `improve-animations` to audit existing motion, `animation-performance` for dropped frames, and `emil-design-eng` / `animation-vocabulary` for the shared rules and words. They decide whether something animates, which properties and its reduced-motion behavior. On mobile the platform decides the curve: iOS uses SwiftUI's springs and Android uses Material 3 Expressive springs, through the `spring` roles in `apps/mobile/src/ui/design/motion.ts` ([ADR-0264](../decisions/mobile-ui.md#adr-0264)).

Motion tokens and same-style reduced-motion overrides are enforced by [UI rule 6](../../scripts/check-ui-rules.mjs).
