export const BUG_REPORT_ISSUE_BASE =
  'https://github.com/BotHarness/DeepSeekBot/issues/new?template=01-bug.yml';

export const BUG_REPORT_LIMITS = {
  maxBytes: 25 * 1024 * 1024,
  maxAttachments: 20,
  titleChars: 200,
  descriptionChars: 8000,
  issueDescriptionChars: 2000,
  issueUrlChars: 6000,
  nameChars: 120,
  defaultHours: 24,
  maxHours: 168,
} as const;

export function bugReportIssueUrl(options: {
  title: string;
  description: string;
  environment: string;
  fileName: string;
}): string {
  const build = (behavior: string) =>
    `${BUG_REPORT_ISSUE_BASE}&${new URLSearchParams({
      title: options.title,
      environment: `${options.environment}\nReport bundle: ${options.fileName}`,
      behavior,
      evidence: `Drag ${options.fileName} here before submitting.`,
    })}`;
  let kept = [...options.description].slice(0, BUG_REPORT_LIMITS.issueDescriptionChars);
  let url = build(
    kept.length < [...options.description].length ? `${kept.join('')}…` : options.description,
  );
  while (url.length > BUG_REPORT_LIMITS.issueUrlChars && kept.length > 0) {
    kept = kept.slice(0, Math.floor(kept.length * 0.8));
    url = build(`${kept.join('')}…`);
  }
  return url;
}
