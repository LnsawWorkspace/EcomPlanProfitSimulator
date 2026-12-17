# 参数字段字典（readParams.values ↔ fillParams / act）

`readParams.values` 是 `dtoUnwrap` 后的 JSON（比例已经变成 0–1 小数，数字字段为 number）。
写操作时传的百分比是**百分数点**（例如 13 表示 13%）。

## 1. sale / refund（fillParams）

| fillParams 字段 | readParams 字段 | UI id | 输入单位 |
|---|---|---|---|
| `salePrice` | `sale.salePrice` | `sale_price` | 元 |
| `payOrderQuantity` | `sale.payOrderQuantity` | `sale_Number` | 单，整数 |
| `saleMethod:'cost'|'fair'` | `sale.method` | 单选 `sale_method_cost/fair` | — |
| — | `sale.quantityPattern` | （当前页无可见控件） | 只读 |
| `refundBefPer` | `refund.refundBefPer` | `refund_bef_per` | %（0–100） |
| `refundIngPer` | `refund.refundIngPer` | `refund_ing_per` | % |
| `refundAftPer` | `refund.refundAftPer` | `refund_aft_per` | % |
| — | `refund.refundTotalPer` | 自动合计 | 0–1 小数 |

`refundTotalPer` 由页面算：`bef + ing + aft`。**只给总退款率时放售后并标注**。

## 2. advertising（fillParams）

| fillParams 字段 | readParams 字段 | UI id | 单位 |
|---|---|---|---|
| `advertisingName` | `advertising.name` | `advertising_name` | 文本 |
| `advertisingRoi` | `advertising.roi` | `advertising_roi` | 数字；**输入值** |
| `advertisingRate` | `advertising.inputRate` | `advertising_rate` | % |
| `advertisingRefundBefRec` | `advertising.refundBefRec` | `advertising_refund_bef_rec` | % |
| `advertisingRefundIngRec` | `advertising.refundIngRec` | `advertising_refund_ing_rec` | % |
| `advertisingRefundAftRec` | `advertising.refundAftRec` | `advertising_refund_aft_rec` | % |

无推广：不填 `advertisingName`。ROI=0 或空同样不出广告指标。

## 3. goods / gift（addGoods / addGift）

| add 系参数 | readParams 行字段 | UI id 前缀 | 单位 |
|---|---|---|---|
| `name` | `name` | `goods-name` / `gift-name` | 文本（必填） |
| `quantity` | `quantity` | `-num` | 整数件数 |
| `costIncTax` | `valueIncTax` | `-cost_withtax` | 元 |
| `costExcTax` | `valueExcTax` | `-cost_notax` | 元 |
| `inputRate` | `inputRate` | `-input_rate` | % |
| `outputRate` | `outputRate` | `-output_rate` | % |
| `fairValue` | `fairValue` | `-fair_value` | 元（不含税） |
| `purchaseAmount` | `purchaseAmount` | `-purchase_amount` | 元 |
| `purchaseQuantity` | `purchaseQuantity` | `-purchase_quantity` | 数字 |
| `refundBefRec` / `refundIngRec` / `refundAftRec` | 同名 | `-refund_bef_rec` 等 | % |
| `subjectType`（仅 gift） | `subjectType` | `gift-deemedSale` / `gift-salesExpense` | `视同销售` / `销售费用` |

关于含税/不含税成本：站点用**销项税率**互算（商品/赠品行），`costIncTax` 与 `costExcTax` 给一个即可；两个都给也可以（act 会先填税率再填两个值）。
`rowIndex` 不传 = 新增；传 `0` = 改 DOM 第 0 行（`.modify` 按钮）。

## 4. 支出（addExpense）

| addExpense 参数 | 一般行字段 | perOrder / mnPerOrder / fixed 前缀 | 单位 |
|---|---|---|---|
| `group` | — | `perOrder` / `mnPerOrder` / `fixed` | — |
| `rowIndex` | — | — | 0 起；不传=新增 |
| `name` | `name` | `-name` | 文本 |
| `type` | `valueType`：`num` / `per` | 单选 `-cost_type_money/percent` | — |
| `money` | `valueMoney` | `-value` | 元（type=money 时用） |
| `percent` | `valuePercentage` | `-value` | %（type=percent 时用） |
| `inputRate` | `inputRate` | `-input_rate` | % |
| `base` | `base` | select `-base` | `-` `售价` `付款金额` `销售金额` `收入` `利润`（按组） |
| `withTax` | `baseHaveTax` | `-with_tax` / `-no_tax` | 仅 perOrder / mnPerOrder |
| `orderPer` | `orderPer` | `expenseMNPerOrder-order_per` | %（仅 mnPerOrder，必填） |
| `refundBefPer/IngPer/AftPer` | 同名 | `expenseMNPerOrder-refund_*_per` | %（仅 mnPerOrder） |
| `refundBefRec/IngRec/AftRec` | 同名 | `-refund_*_rec` | %（perOrder / mnPerOrder） |

合法 base 按当前站点的下拉选项（`error.detail.options` 会列）；百分比选 `-` → `E_BAD_BASE` / 不提交。
固定支出没有 `withTax` 单选；不要传。

## 5. 读回来的其他字段

- `planId`、`createdAt`、`updatedAt`：参数记录自身的 id/时间。
- `counts`：`goods/gifts/expensePerOrder/expenseMNPerOrder/expenseFixed` 行数。
- `checks.refundSumMatchesTotal`：三段退款率之和 ≈ `refundTotalPer`。
- `checks.hasGoodsRow` / `hasAdvertisingName`：不是业务对错，只反映有没有填。
- `empty:true`（`saved:false`）：新方案还没有保存过参数；`data:null`。
