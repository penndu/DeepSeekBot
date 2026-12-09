---
section: Fixed
---

## en

- Fixed phones paired with Tobs Connect by scanning a code losing the computer for good after it was asleep or off for more than a few minutes. The relay gave the computer a new address each time, and only phones signed in to the account could find it. The computer now comes back on the address the phone saved. Phones that already lost it need one more scan of a new code, without approving the phone again ([#6273](https://github.com/BotHarness/DeepSeekBot/issues/6273)).

## zh

- 修复了扫码配对、通过 Tobs Connect 连接的手机，在电脑休眠或关机几分钟以上后再也连不上的问题。此前中继每次都会给电脑换一个新地址，只有登录了账号的手机才能找到。现在电脑回来后仍使用手机保存的地址。已经断开的手机需要再扫一次新的配对码，无需在电脑上重新批准（[#6273](https://github.com/BotHarness/DeepSeekBot/issues/6273)）。
