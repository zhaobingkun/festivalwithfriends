# 支付渠道评估与测试方案

2026-12-05。基于 V1.3 第 20 节评估一次性购买。正式收款主体、销售价格、退款规则和生产启用均待确认。本次评估只查阅公开资料及现有项目。

## 渠道选择

| 渠道 | 适用性及限制 |
| --- | --- |
| Creem，首选测试 | 支持一次性托管结账和独立测试环境。作为 Merchant of Record 处理买家销售税和付款相关事务。公开标准费率为成功交易的 3.9% 加 0.40 美元，银行出金另有费用。名单包含中国大陆和香港。官方说明中国大陆个人可通过支付宝收款，企业可用本地银行账户，具体以账户和商品审核结果为准。 [定价](https://www.creem.io/pricing) · [商户地区](https://docs.creem.io/merchant-of-record/supported-countries) · [出金规则](https://docs.creem.io/merchant-of-record/finance/payouts) |
| Paddle，备用 | 同为 Merchant of Record，有独立沙箱。公示标准费率为 5% 加 0.50 美元。其文档单列低于 10 美元的交易，实际费率需询价。商户所在地与产品按其审核结果确认。 [定价](https://www.paddle.com/pricing) · [商户地区](https://www.paddle.com/help/legal/sanctions/which-countries-are-supported-by-paddle) · [沙箱](https://developer.paddle.com/sdks/sandbox/) |
| Stripe Checkout，视主体而定 | 支持托管结账。标准 Stripe 商户支持清单包含香港，大陆版产品页注明服务在中国大陆不可用。有合适主体时再评估账户资格、税务安排和适用费率。 [全球商户支持](https://stripe.com/global) · [Checkout](https://stripe.com/en-cn/payments/checkout) |

建议用 `Winter Silver` 主题作为第一个合成商品，支付一次后只对指定日历生效。测试价格为 USD 2.99，仍由站点和节日配置控制。按 Creem 公开费率、以 2.99 美元作为计费基数估算，单笔平台费约 0.52 美元，约占 17.3%。出金、换汇和税费计入结账总额时的数据另行核算。Creem 的商品创建参考列出最低 100 个分币单位的限制，规格中 0.99 美元的候选价需按渠道实际规则复核。 [一次性支付](https://docs.creem.io/features/one-time-payment) · [API 参考](https://docs.creem.io/skills/creem-api/REFERENCE) · [费率及出金](https://docs.creem.io/merchant-of-record/finance/payouts)

## 本地购买闭环

1. 在隔离本地 D1 验证商品、订单、支付事件和权益。商品按站点、节日和功能关联，订单保存买方、日历、商品版本、币种和金额快照。免费功能继续走现有权限路径。
2. 日历主人从管理入口购买。首个测试通过现有日历恢复凭证回到同一日历并读取购买权益，客户端 Cookie 仅维持会话。生产前需确认恢复凭证遗失、日历到期或删除时的购买凭证核验、保留和售后规则。
3. 服务端校验日历归属及当前策略后创建订单。订单写入先于创建渠道会话，重试沿用同一个订单引用。结账跳转只显示进度，权益由服务端确认到账后授予。渠道商品映射随价格版本保存，避免后台改价改变已创建订单。
4. 用合成回调验证原始请求体验签、测试环境、内部订单、渠道订单、一次性购买类型、已支付状态、商品、金额与币种。分别核对商品价格和含税实付。事件去重、订单更新与权益写入在一个 D1 批处理中提交。重复、乱序或已退款的事件不得重复授予或恢复权益。 [Creem Webhook 参考](https://docs.creem.io/skills/creem-api/WEBHOOKS)
5. 复用现有主题权限服务。后台切换为免费时结束新付费订单入口，已创建订单继续按原条件处理。退款、拒付和人工对账先用合成事件验证，已生成日历的历史展示和今后的付费操作分别按确认的规则处理。

## 渠道沙箱验收

- 本地测试通过后，再申请使用 Creem 测试账户和测试商品。测试 API、密钥、Webhook 签名密钥、D1、站点配置和订单数据隔离。供应商只接收结账所需信息和内部订单引用，祝福内容、恢复凭证和日历管理链接留在站内。 [Creem 测试模式](https://docs.creem.io/getting-started/test-mode)
- 现有 staging 网站使用 HTTP Basic Auth，支付回调无法走访客口令入口。远程验收时另行确认专用的 HTTPS 回调入口，限定主机、路径和 POST 方法，通过签名授权并只接入测试库。保留现有访客访问保护。
- 验收覆盖成功购买、取消、超时重试、签名无效、金额或币种不符、跨日历访问、重复及乱序通知、退款拒付、恢复链接和切换免费期间的在途订单。正式启用前另行确认商户审核、首件商品与价格、退款、对账、权益恢复和生产发布。

兼容性已在临时本地 workerd 验证。Web Crypto HMAC-SHA256 校验接受带有中文内容的原始请求字节，拒绝重序列化后的正文和缺失签名的请求。三个用例均使用合成数据。订单和真实渠道回调留待下一阶段实现与测试。
