export function redactTobCliOutput(
  text: string,
  broker: { token: string; endpoint: string },
): string {
  return text
    .replaceAll(broker.token, '[redacted]')
    .replaceAll(encodeURIComponent(broker.token), '[redacted]')
    .replaceAll(broker.endpoint, '[scoped-cli]');
}
