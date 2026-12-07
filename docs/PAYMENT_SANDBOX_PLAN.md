# 支付渠道评估与测试方案

2026-12-05。用户确认以 Waffo Pancake 作为支付渠道，沿用 V1.3 第 20 节的一次性购买范围。正式售价、退款规则、商户审核和生产启用待确认。

## 渠道选择

首个测试商品为 Winter Silver，测试价 USD 2.99。站点内主题权益仍绑定到购买它的日历。Waffo Pancake 提供一次性托管结账，测试数据与正式数据分属不同环境。正式启用前须确认主体、商品审核及适用的交易、退款和提现费用。 [测试模式](https://docs.waffo.ai/features/test-mode) · [费率](https://docs.waffo.ai/mor/fees)

## 本地购买闭环

1. 在隔离本地 D1 验证商品、订单、支付事件和权益。商品按站点、节日和功能关联，订单保存买方、日历、商品版本、币种和金额快照。免费功能继续走现有权限路径。
2. 日历主人从管理入口购买。首个测试通过现有日历恢复凭证回到同一日历并读取购买权益，客户端 Cookie 仅维持会话。生产前需确认恢复凭证遗失、日历到期或删除时的购买凭证核验、保留和售后规则。
3. 服务端校验日历归属及当前策略后创建订单。订单写入先于创建渠道会话，重试沿用同一个订单引用。结账跳转只显示进度，权益由服务端确认到账后授予。渠道商品映射随价格版本保存，避免后台改价改变已创建订单。
4. 用合成回调验证原始请求体验签、测试环境、内部订单、渠道订单、一次性购买类型、已支付状态、商品、金额与币种。分别核对商品价格和含税实付。事件去重、订单更新与权益写入在一个 D1 批处理中提交。重复、乱序或已退款的事件不得重复授予或恢复权益。
5. 复用现有主题权限服务。后台切换为免费时结束新付费订单入口，已创建订单继续按原条件处理。退款、拒付和人工对账先用合成事件验证，已生成日历的历史展示和今后的付费操作分别按确认的规则处理。

## 渠道沙箱验收

- 使用 Waffo Pancake Test Mode 测试商品和测试回调公钥。测试渠道、D1、站点配置和订单数据隔离。供应商只接收结账所需信息和内部订单引用，祝福内容、恢复凭证和日历管理链接留在站内。
- 现有 staging 网站使用 HTTP Basic Auth，支付回调无法走访客口令入口。远程验收时另行确认专用的 HTTPS 回调入口，限定主机、路径和 POST 方法，通过签名授权并只接入测试库。保留现有访客访问保护。
- 验收覆盖成功购买、取消、超时重试、签名无效、金额或币种不符、跨日历访问、重复及乱序通知、退款拒付、恢复链接和切换免费期间的在途订单。正式启用前另行确认商户审核、首件商品与价格、退款、对账、权益恢复和生产发布。

## 本地操作

在仓库根目录运行 `pnpm build` 和 `pnpm preview:payments:local`。预览监听 `127.0.0.1:8789`，生成临时 D1 并导入 Winter Silver 的 USD 2.99 测试配置。退出预览后临时库会清理。

1. 在 [本地创建页](http://127.0.0.1:8789/create) 选择免费主题创建日历，保存私密恢复链接。进入管理页后点选 Winter Silver 测试订单。
2. 将管理页显示的测试订单编号填入下面的 `ORDER_ID`。在另一终端发送合成支付通知。回到管理页刷新订单后，Winter Silver 可在主题下拉框中选择并保存。

   ```sh
   ORDER_ID="在此填入测试订单编号"
   pnpm payment:event:local "$ORDER_ID" paid
   ```

3. 使用同一命令和 `refunded` 模拟退款。已选主题保持展示，切走后需要新权益才能再次选择。也可清除浏览器会话并通过私密恢复链接重新进入管理页，验证订单和有效权益随日历恢复。

兼容性已在本地 workerd 验证。Web Crypto HMAC-SHA256 校验接受带有中文内容的原始请求字节，拒绝重序列化后的正文和缺失签名的请求。本地闭环使用合成订单、签名和固定的回环地址。Waffo 测试账户的托管结账和回调需独立联调。

## Waffo Pancake 沙箱操作

在 Pancake Dashboard 切换到 Test Mode，使用一个已启用的一次性商品，税前标价为 USD 2.99。将非敏感标识保存到本机 Git 忽略的 `.wrangler/waffo-test.env`，字段为 `WAFFO_TEST_STORE_SLUG`、`WAFFO_TEST_STORE_ID`（`STO_…`）和 `WAFFO_TEST_PRODUCT_ID`（`PROD_…`）。结账命令按 Store Slug 鉴权并固定发送 `X-Environment: test`。 [鉴权与测试环境](https://docs.waffo.ai/api-reference/authentication) · [结账会话](https://docs.waffo.ai/api-reference/endpoints/orders/create-checkout-session)

```sh
pnpm waffo:sandbox check
pnpm waffo:sandbox checkout
```

测试结账地址会输出到终端。付款结果可在 Test Mode 的订单详情检查。完成回调的原始请求体、`X-Waffo-Signature` 头及渠道测试订单号（`ORD_…`）可以离线核对。将 Dashboard 中的测试回调 PEM 公钥放入 `.wrangler/waffo-test.env` 的 `WAFFO_TEST_WEBHOOK_PUBLIC_KEY`。原始请求体中的买家信息仅存本机受控目录。观察工具只输出事件编号、订单编号和金额。 [Waffo 回调与验签](https://docs.waffo.ai/api-reference/webhooks)

```sh
pnpm waffo:sandbox verify "$ORDER_ID" "$RAW_BODY_FILE" "$SIGNATURE_FILE"
```

Store Slug 创建的会话用于独立渠道演练。带站内订单号的结账与对账需要商户 Test Mode 凭证。将 `WAFFO_TEST_MERCHANT_ID` 和 `WAFFO_TEST_MERCHANT_PRIVATE_KEY` 保存至本机的 `.wrangler/waffo-test.env`。商户私钥只用于本机签名。 [商户鉴权](https://docs.waffo.ai/api-reference/authentication)

从本地支付预览创建测试订单后，将页面显示的订单 UUID 填入 `LOCAL_ORDER_ID`。商户结账先核对签名查询返回的商店、关联商品和标价，要求 `prodEnabled` 明确为 `false`，并通过公开 Test Mode 目录再次核对商品。会话锁定 USD 2.99 税前标价，有效期为 15 分钟。渠道在 24 小时内按幂等键复用成功请求，同一测试订单重试使用原 UUID。会话过期后，重新开始一次测试购买并使用新的站内测试订单。 [结账字段](https://docs.waffo.ai/api-reference/endpoints/orders/create-checkout-session) · [商店字段](https://docs.waffo.ai/api-reference/endpoints/graphql/stores-and-products) · [幂等规则](https://docs.waffo.ai/api-reference/introduction#idempotency)

```sh
pnpm waffo:sandbox merchant-checkout "$LOCAL_ORDER_ID"
```

商户对账命令先验证同一订单的 Waffo 测试回调原文、测试环境、商店、渠道订单和商户外部订单号，再核对渠道当前订单的状态、原价与实付总额。命令仅输出已核对的订单摘要。实际回调的接收及权益更新待沙箱联调，接通权益时还须核对订单保存的商品并在 D1 事务内去重及更新权益。 [按商户外部订单号查询](https://docs.waffo.ai/api-reference/endpoints/graphql/orders-and-payments)

```sh
pnpm waffo:sandbox reconcile "$LOCAL_ORDER_ID" "$ORDER_ID" "$RAW_BODY_FILE" "$SIGNATURE_FILE"
```

## 运行时接入与小批量商品运营

阶段 1 已完成 `workerd` 兼容的 Web Crypto Waffo 运行时接入、管理页托管结账 UI、商品运营 CLI 与生产部署门禁：

1. **商品目录运营（`scripts/products-ops.mjs`）**：通过可审计命令批量或逐个维护 Waffo 商品映射（每次写入均记录 `audit_logs`）：

   ```sh
   # 查看商品（本地或加 --remote --config <wrangler-config>）
   pnpm products:local list --site new-year --festival new-year-2027

   # 绑定或更新 Waffo 一次性商品（仅改价或上新时执行）
   pnpm products:local upsert \
     --site new-year \
     --festival new-year-2027 \
     --feature theme.winter-silver \
     --product-key waffo-winter-silver \
     --price 299 \
     --currency USD \
     --provider waffo \
     --provider-product-id PROD_REPLACE_ME \
     --actor ops@festivalwithfriends.com

   # 软停用商品（保留历史订单外键）
   pnpm products:local deactivate --site new-year --id <product-uuid> --actor ops@festivalwithfriends.com
   ```

2. **运行时环境变量与 Secrets**：
   - API Worker：`PAYMENTS_ENABLED: true`、`WAFFO_MODE`（非生产必须为 `"test"`，生产必须为 `"live"`）、`WAFFO_STORE_SLUG`、`WAFFO_STORE_ID`、`WAFFO_MERCHANT_ID`，以及两个 Wrangler Secrets：`WAFFO_MERCHANT_PRIVATE_KEY`（PKCS#8 PEM）和 `WAFFO_WEBHOOK_PUBLIC_KEY`（SPKI PEM）。
   - Web Worker：`PAYMENTS_ENABLED: true`（用于放行 `/api/v1/payments/webhook` 及 `/manage/[slug]` 的 `form-action` 至 Waffo 托管收银台）。
3. **进入阶段 2 真实沙箱联调所需字段**：在 Waffo Pancake Test Mode Dashboard 获取以下 6 项并填入本机忽略的 `.wrangler/waffo-test.env`：
   - `WAFFO_TEST_STORE_SLUG`
   - `WAFFO_TEST_STORE_ID`（`STO_...`）
   - `WAFFO_TEST_PRODUCT_ID`（`PROD_...`）
   - `WAFFO_TEST_WEBHOOK_PUBLIC_KEY`（SPKI PEM 公钥）
   - `WAFFO_TEST_MERCHANT_ID`（`MER_...`）
   - `WAFFO_TEST_MERCHANT_PRIVATE_KEY`（PKCS#8 PEM 私钥）
