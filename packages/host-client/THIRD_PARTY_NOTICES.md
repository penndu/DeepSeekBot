# Third-party notices

This package vendors the following third-party material.

## IM app marks

- Source: the channel logos in [dsh-im](https://github.com/DoodleBears/dsh-im) (`plugin-src/client/channel-logos.js`)
- License: the WeChat, QQ and Discord marks use path data published by [Simple Icons](https://simpleicons.org) under CC0 1.0 Universal. The Lark / Feishu and Slack marks are inline vectors used for channel identification.
- Used for: IM app icons in `packages/host-client/src/shared/im-platform-icons.ts`, drawn by the mobile IM apps and External contacts pages and by the request card that connects a chat platform on desktop, Web and phone. The logos are trademarks of their owners and identify the IM app a Bot is connected through.

## Connected app logos

- Source: the logo of each catalog app as served by Composio (`https://logos.composio.dev/api/<service>`), fetched by `scripts/connector-logos.mjs`
- License: Composio states no licence for these files, and its MIT licence covers its own code. The logos are trademarks of their owners and are not covered by this project's licence.
- Used for: app logos in `packages/host-client/src/shared/connector-logos.ts`, drawn unchanged by the desktop Client's App connections settings, the Team workbench and the request cards on desktop and Web, only to identify the app a connection is for. The phone draws the same logos; the few that use masks or blur filters, which react-native-svg does not draw, are redrawn with clip paths and gradients in `packages/host-client/src/shared/connector-logos-phone.ts`.

## LobeHub Icons

- Package: `@lobehub/icons-static-svg` 1.103.0
- License: MIT
- Source: <https://github.com/lobehub/lobe-icons>
- Used for: model family and provider logos in `packages/host-client/src/shared/model-brand-icons.ts` (SVG paths vendored as source), drawn by the desktop Client header chip, speech settings pickers and mobile chat header. The logos are trademarks of their owners and identify their model families or providers. The Soniox mark comes from the [Soniox brand resources](https://soniox.com/brand).

```
MIT License

Copyright (c) 2023 LobeHub

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
