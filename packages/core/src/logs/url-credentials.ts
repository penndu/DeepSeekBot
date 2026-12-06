export const URL_CREDENTIAL_MARKER = '[redacted]';

const NAME = String.raw`(?:(?:[A-Za-z0-9]+[_.-])*(?:token|key|secret|password|passwd|pwd|signature|credentials?)|apikey|code|sig|auth)`;
const VALUE = String.raw`[^&#;,\s"'\x60<>()\[\]\\]+`;
const PARAMETER = new RegExp(String.raw`([?&#;]${NAME}=)(${VALUE})`, 'giu');
const USERINFO = new RegExp(
  String.raw`(\b[A-Za-z][A-Za-z0-9+.-]*:\/\/[^\s/?#@:"'<>\\]*:)([^\s/?#@"'<>\\]+)(?=@)`,
  'gu',
);

export interface UrlCredentialRedaction {
  marker?: string;
  onHit?: () => void;
}

export function redactUrlCredentials(text: string, options: UrlCredentialRedaction = {}): string {
  if (!text.includes('=') && !text.includes('@')) return text;
  const marker = options.marker ?? URL_CREDENTIAL_MARKER;
  const replace = (_match: string, prefix: string, value: string): string => {
    if (value !== marker && value !== URL_CREDENTIAL_MARKER) options.onHit?.();
    return prefix + marker;
  };
  return text.replace(PARAMETER, replace).replace(USERINFO, replace);
}
