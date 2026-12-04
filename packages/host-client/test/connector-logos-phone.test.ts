import { describe, expect, it } from 'vitest';
import { connectorLogoServices, connectorLogoSvg } from '../src/shared/connector-logos';
import {
  phoneConnectorLogoServices,
  phoneConnectorLogoSvg,
} from '../src/shared/connector-logos-phone';

const UNSUPPORTED = /<(?:mask|filter)\b|\b(?:mask|filter)=/i;

describe('phone connector logos', () => {
  it('draws every app without masks or filters, which react-native-svg renders flat', () => {
    for (const service of connectorLogoServices())
      expect(phoneConnectorLogoSvg(service), service).not.toMatch(UNSUPPORTED);
  });

  it('keeps a phone version only for a logo that needs one', () => {
    for (const service of phoneConnectorLogoServices()) {
      expect(connectorLogoSvg(service), service).toMatch(UNSUPPORTED);
      expect(phoneConnectorLogoSvg(service)).toContain('<svg');
    }
  });

  it('uses the shared logo and aliases everywhere else', () => {
    expect(phoneConnectorLogoSvg('gmail')).toBe(connectorLogoSvg('gmail'));
    expect(phoneConnectorLogoSvg('google_workspace')).toBe(connectorLogoSvg('gmail'));
    expect(phoneConnectorLogoSvg('constructor')).toBeUndefined();
  });
});
