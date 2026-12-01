import { describe, expect, it } from 'vitest';
import { connectorLogo, connectorLogoSvg } from '../src/shared/connector-logos';
import { connectorRequestLogo, connectorRequestText } from '../src/shared/connector-request';
import { imConnectPlatform } from '../src/shared/im-connect';
import { imPlatformSvg } from '../src/shared/im-platform-icons';

const asked = { service: 'gmail', name: 'Gmail', access: 'read' as const, reason: 'Gmail' };
const account = { accountId: 'a', label: 'Work', holder: 'shared' as const };

describe('connect request marks', () => {
  it('takes the app from what the Host resolved', () => {
    expect(connectorRequestLogo({ connectorRequest: asked })).toBe('gmail');
    expect(connectorRequestLogo({ connectorRequest: { ...asked, account } })).toBe('gmail');
    expect(connectorRequestLogo({ connectorRequest: { ...asked, name: 'gmail', account } })).toBe(
      'gmail',
    );
  });

  it('takes none from an app the Host has no name for, or from a call it did not resolve', () => {
    expect(connectorRequestLogo({})).toBeUndefined();
    expect(connectorRequestLogo({ connectorRequest: { ...asked, service: '' } })).toBeUndefined();
    expect(connectorRequestLogo({ connectorRequest: { ...asked, name: 'gmail' } })).toBeUndefined();
  });

  it('has no logo for object keys or near matches', () => {
    for (const service of ['constructor', '__proto__', 'Gmail', 'gmail ', ''])
      expect(connectorLogo(service)).toBeUndefined();
    expect(connectorLogoSvg('google_workspace')).toBe(connectorLogoSvg('gmail'));
    for (const platform of ['constructor', 'lark', ''])
      expect(imPlatformSvg(platform)).toBeUndefined();
  });

  it('reads only a supported platform from an im_connect call', () => {
    expect(imConnectPlatform('im_connect', '{"platform":"feishu"}')).toBe('feishu');
    for (const input of ['{"platform":"Feishu"}', '{"platform":["feishu"]}', '{}', 'null', 'x'])
      expect(imConnectPlatform('im_connect', input)).toBeUndefined();
    expect(imConnectPlatform('bash', '{"platform":"feishu"}')).toBeUndefined();
  });

  it('puts the reason on one line and shows hidden characters', () => {
    expect(connectorRequestText(' Find\n\nthe\tinvoice ')).toBe('Find the invoice');
    expect(connectorRequestText('a‮b​')).toBe('a\\u202eb\\u200b');
    expect(connectorRequestText(`a${'́'.repeat(8)}`)).toContain('\\u0301');
  });
});
