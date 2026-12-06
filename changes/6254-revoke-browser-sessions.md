---
section: Security
---

## en

- **Sign out every browser.** Settings → Connections & devices → Signed-in browsers → Sign out all (Owner only), or `deepseekbot host revoke-browser-sessions --confirm`, removes the Host's browser sign-in key and restarts the Host. Every browser that was signed in, including one that used a leaked launch link, has to sign in again with the new link. Paired phones, API keys and other saved credentials stay, and a Bot cannot run it. The action is recorded in the Host audit log ([#6254](https://github.com/BotHarness/DeepSeekBot/issues/6254)).

## zh

- **让所有浏览器退出。** 设置 → 连接与设备 → 已登录的浏览器 → 全部退出（仅 Owner），或运行 `deepseekbot host revoke-browser-sessions --confirm`，会删除 Host 的浏览器登录密钥并重启 Host。之前登录过的浏览器（包括用泄露的启动链接登录的）都要用新链接重新登录。已配对的手机、API 密钥和其他已保存的凭据保留，Bot 不能执行此操作。操作会记入 Host 审计记录（[#6254](https://github.com/BotHarness/DeepSeekBot/issues/6254)）。
