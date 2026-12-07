/**
 * infrastructure/utils/Format.js —— 全站**唯一格式化层**（工作台 / 参数页 / 报告页族共用）。
 *
 * 职责边界（硬约束）
 * - 只做「值 → 字符串」，**不做任何业务计算**（不加、不减、不比较金额大小、不判断盈亏）。
 * - 金额/比率的**业务运算**必须留在调用方（Money / Percentage / Decimal）；这里只负责最后一步落地。
 * - 舍入**只在这里发生一次**：调用方不许先 toFixed 再传进来，否则就是二次舍入。
 *
 * 舍入模式（作者 2026-12-07 定稿：不自创，按三个数字类型各自的默认模式）
 * - 金额 → `Money.ROUND_DEFAULT`      = Decimal.ROUND_HALF_EVEN（银行家舍入，四舍六入五成双）
 * - 比率 → `Percentage.ROUND_DEFAULT` = Decimal.ROUND_HALF_UP（四舍五入）
 * - 整数 → `Integer.ROUND_DEFAULT`    = Decimal.ROUND_UP（away from zero）
 * 这些常量直接 import 自核心类（Money.js:23 / Percentage.js:6 / Integer.js:5），**不写死数字、
 * 不自己实现舍入算法**；舍入一律在 Decimal 上做（`toDecimalPlaces(digits, ROUND_*)`），
 * **不在 Number 上舍入**（门禁 N14 守）。
 *
 * 为什么放在 infrastructure/utils/（作者 2026-12-06 二次拍板）
 * - 红线 R2 的准确含义是「**现有**核心文件一个都不许改」，但**允许新增**（作者原话：「原先是核心，
 *   但不能改；你新增的倒是可以的」）。这里是通用格式化工具，与 PlanSummary.js / LnsawTool.js 同类，
 *   将来 domain 层打印也会用；页面侧只允许从 page/ 调用它。
 *
 * 依赖面：只 import ../decimal.mjs 与三个核心类常量。**不使用、也不包装 `LnsawTool`**
 * （作者 2026-12-06：NumberTools 已弃用，LnsawTool 将来停用；元/分/厘换算请直接用 Money 的方法或 decimal.mjs）。
 *
 * 已知影响（作者认可）：
 * - **真正的 tie 分歧**（银行家 vs 传统四舍五入，仅金额路径）：保留 2 位时
 *   `2.665 → 2.66`（传统 2.67）、`1.245 → 1.24`（传统 1.25）、`0.125 → 0.12`（传统 0.13）。
 * - **旧实现是错的、本次修正**（不是口径变化）：`9.995` 旧二进制显示 `9.99`——因为 double 存成
 *   9.9949999…；银行家与传统四舍五入**都应得 `10.00`**。同理 `-2.675` 旧 `-2.67`、比率
 *   `0.48995` 旧 `48.99%`（正确 49.00%）。
 * - 非 tie 情形逐字相同。受影响样本与实测见 dev/patch/numeric/README.md §2.1。
 */
import Decimal from '../decimal.mjs';
import Money from '../Money.js';
import Percentage from '../Percentage.js';
import Integer from '../Integer.js';

/** 「无此指标」语义：分母为 0 / 该方案不适用。汇总页与报告页文案用。 */
export const DASH = '--';
/** 「未填 / 未计算」语义：方案摘要还没生成、输入为空。工作台卡片与参数页预览用。 */
export const EM_DASH = '—';
/** 方案摘要尚未生成的占位文案（工作台卡片）。 */
export const PENDING = '待计算';

/** 十进制零：给 toDecimal 的兜底，避免在格式化里做浮点运算。 */
const ZERO = new Decimal(0);
const TEN_THOUSAND = new Decimal('10000');
const HUNDRED_MILLION = new Decimal('100000000');

/** 舍入模式：一律引用核心类常量（见文件头） */
const MONEY_ROUND = Money.ROUND_DEFAULT;        // ROUND_HALF_EVEN
const RATE_ROUND = Percentage.ROUND_DEFAULT;    // ROUND_HALF_UP
const COUNT_ROUND = Integer.ROUND_DEFAULT;      // ROUND_UP

/**
 * 是否「没有值」。空串也算没有值（表单清空后是 ''）。
 * 注意：0 与 -0 **不是** nil（0 是合法金额/比率）。
 */
export function isNil(value) {
    if (value === null || value === undefined || value === '') return true;
    return typeof value === 'number' && !Number.isFinite(value);
}

/**
 * 边界转换：任意数值载体 → Decimal（**不做舍入**、不丢精度）。
 * 支持 Money / Percentage / Integer / Decimal / Decimal 字符串 / number。
 * 这是唯一允许把外部值「升格」为 Decimal 的入口；非法值返回 0（与旧实现的 || 0 语义一致）。
 */
export function toDecimal(value) {
    if (isNil(value)) return ZERO;
    if (value instanceof Decimal) return value;
    if (typeof value.toDecimal === 'function') return value.toDecimal();
    if (typeof value.value === 'object' && value.value !== null) {
        const inner = value.value;
        if (typeof inner.toDecimal === 'function') return inner.toDecimal();
        try { return new Decimal(inner.toString()); } catch { return ZERO; }
    }
    try { return new Decimal(String(value)); } catch { return ZERO; }
}

/**
 * 边界转换：任意数值载体 → number；nil → null（用 null 而不是 0，才能把「没有值」和「0」区分开）。
 * 只给绘图/比较用，**不允许**拿它的结果回去做金额运算（更不允许在它上面舍入）。
 */
export function toNumberOrNull(value) {
    if (isNil(value)) return null;
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value.toNumber === 'function') return value.toNumber();
    if (typeof value.value === 'object' && value.value !== null) {
        const inner = value.value;
        if (typeof inner.toNumber === 'function') return inner.toNumber();
        const n = Number(inner.toString());
        return Number.isNaN(n) ? null : n;
    }
    const n = Number(value);
    return Number.isNaN(n) ? null : n;
}

/** 唯一的舍入点：在 Decimal 上按给定模式保留 digits 位小数。 */
function quantize(decimal, digits, rounding) {
    return decimal.toDecimalPlaces(digits, rounding);
}

/** 千分位：只在整数部分插入逗号，负号保留在最前（纯字符串处理，不含任何数值运算）。 */
function groupInteger(text) {
    return text.replace(/^(-?)(\d+)/, (m, sign, integerPart) =>
        sign + integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ','));
}

/** 去掉定长小数的尾部 0 与孤立小数点（输入必须是 toFixed 出来的、带小数点的文本）。 */
function stripTrailingZeros(fixedText) {
    return fixedText.replace(/\.?0+$/, '');
}

/**
 * 金额 → "1,234.56"（无货币符号）。
 * 舍入：Money.ROUND_DEFAULT（银行家舍入）。
 * @param {*} value Money/Decimal/字符串/number/null
 * @param {{digits?: number, group?: boolean, nil?: string|null}} [options]
 *   digits 小数位（默认 2）；group 是否加千分位（默认 true）；nil 无值时的文案（默认 null → 由调用方决定）
 */
export function fmtMoney(value, { digits = 2, group = true, nil = null } = {}) {
    if (isNil(value)) return nil;
    const text = quantize(toDecimal(value), digits, MONEY_ROUND).toFixed(digits);
    return group ? groupInteger(text) : text;
}

/** 金额 → "¥1,234.56" / "-¥1,234.56"（负号在 ¥ 前面）。 */
export function fmtYuan(value, options = {}) {
    const text = fmtMoney(value, options);
    return text === null ? null : '¥' + text;
}

/**
 * 紧凑金额：1 万～1 亿用「万」，≥1 亿用「亿」，1 万以下用元（千分位）。
 * 规则来自 TODO.md:208-210（作者 2026-12-05 定稿）：尾数最多 2 位；四舍五入到 10000 万时进位成亿。
 * 舍入：Money.ROUND_DEFAULT（银行家舍入）。
 * @param {{trimZeros?: boolean, nil?: string|null}} [options]
 *   trimZeros=true → 去掉尾零（工作台卡片："¥3亿" / "¥2,576"）；
 *   trimZeros=false → 固定 2 位（参数页预览："¥1.23万" / "¥2,576.00"）。
 */
export function fmtMoneyCompact(value, { trimZeros = false, nil = null } = {}) {
    if (isNil(value)) return nil;
    const decimal = toDecimal(value);
    const negative = decimal.isNegative();
    const abs = decimal.abs();
    const twoDecimals = (d) => {
        const text = quantize(d, 2, MONEY_ROUND).toFixed(2);
        return trimZeros ? stripTrailingZeros(text) : text;
    };
    let body;
    if (abs.gte(HUNDRED_MILLION)) {
        body = twoDecimals(abs.div(HUNDRED_MILLION)) + '亿';
    } else if (abs.gte(TEN_THOUSAND)) {
        const wan = twoDecimals(abs.div(TEN_THOUSAND));
        // 四舍五入到 10000 万时进位成亿，避免出现 "10十万"
        body = new Decimal(wan).gte(TEN_THOUSAND)
            ? twoDecimals(abs.div(HUNDRED_MILLION)) + '亿'
            : wan + '万';
    } else {
        const text = quantize(abs, 2, MONEY_ROUND).toFixed(2);
        body = trimZeros ? groupInteger(stripTrailingZeros(text)) : groupInteger(text);
    }
    return (negative ? '-¥' : '¥') + body;
}

/**
 * 比率（**比值**，如 0.0373）→ "3.73%"。
 * 这里的 ×100 是「比值 → 百分数」的显示换算，不是业务计算；比率本身仍由 Percentage/Decimal 持有。
 * 舍入：Percentage.ROUND_DEFAULT（四舍五入）。
 */
export function fmtPercent(ratio, { digits = 2, nil = null } = {}) {
    if (isNil(ratio)) return nil;
    const scaled = toDecimal(ratio).times(100);
    return quantize(scaled, digits, RATE_ROUND).toFixed(digits) + '%';
}

/**
 * **已是百分数单位**的数值（如 13.25 表示 13.25%）→ "13.25%"。
 * 参数页的税率/回收率就是这种单位，别再 ×100。
 * 舍入：Percentage.ROUND_DEFAULT。
 */
export function fmtPercentNumber(pct, { digits = 2, nil = null } = {}) {
    if (isNil(pct)) return nil;
    return quantize(toDecimal(pct), digits, RATE_ROUND).toFixed(digits) + '%';
}

/**
 * 单量/件数 → "1,234"（默认带千分位；group=false 时不带）。
 * 舍入：Integer.ROUND_DEFAULT（away from zero，即 1.4 → 2、-1.4 → -2）。
 * 业务数据里单量/件数本来就该是整数，因此该模式只在脏数据（小数单量）上才会体现。
 */
export function fmtCount(value, { group = true, nil = null } = {}) {
    if (isNil(value)) return nil;
    const text = quantize(toDecimal(value), 0, COUNT_ROUND).toFixed(0);
    return group ? groupInteger(text) : text;
}

/**
 * 绘图专用：Decimal → number，**只允许**用于 D3/ECharts 坐标。
 * 调用点必须同时留 `// → 绘图坐标系` 注释（门禁 N9）。
 */
export function toNum(decimalLike) {
    const n = toNumberOrNull(decimalLike);
    return n === null ? 0 : n;
}

export default {
    DASH, EM_DASH, PENDING,
    isNil, toDecimal, toNumberOrNull,
    fmtMoney, fmtYuan, fmtMoneyCompact,
    fmtPercent, fmtPercentNumber, fmtCount, toNum,
    ROUNDING: { MONEY_ROUND, RATE_ROUND, COUNT_ROUND },
};
