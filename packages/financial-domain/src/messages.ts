import { formatDate, formatMoney, formatMonth, formatNumber, type Locale } from './format.js';
import type { Message } from './types.js';

/**
 * Every explanation the engine can give, in both languages. One catalogue serves the UI, the
 * notifications and the offline advisor, so they always agree.
 * Placeholders: {name}, {amount|money}, {month|month}, {date|date}, {score|number}.
 */
const CATALOGUE: Record<string, Record<Locale, string>> = {
  'reason.fitsSafeToSpend': {
    en: 'It costs {amount|money} from your own money and you can safely spend {safe|money} right now.',
    ar: 'ستدفع {amount|money} ويمكنك إنفاق {safe|money} بأمان الآن.',
  },
  'reason.exceedsSafeToSpend': {
    en: 'You still need {amount|money}, but only {safe|money} is safely available. The gap is {gap|money}.',
    ar: 'ما زلت تحتاج {amount|money}، والمتاح بأمان {safe|money} فقط. الفرق {gap|money}.',
  },
  'reason.fundedBy': {
    en: 'At your current surplus it is fully funded in {month|month}.',
    ar: 'بمعدل الفائض الحالي يكتمل تمويله في {month|month}.',
  },
  'reason.alreadySaved': { en: 'You have already set aside {amount|money} for it.', ar: 'ادخرت له بالفعل {amount|money}.' },
  'reason.lowPriorityLargeShare': {
    en: 'It would use a large part of your safe-to-spend money for something with a priority of only {score|number}/100.',
    ar: 'سيستهلك جزءًا كبيرًا من المبلغ الآمن للإنفاق رغم أن أولويته {score|number}/١٠٠ فقط.',
  },
  'reason.class.ESSENTIAL': { en: 'You marked it as essential. Its priority is {score|number}/100.', ar: 'صنّفته كشيء أساسي، وأولويته {score|number}/١٠٠.' },
  'reason.class.IMPORTANT': { en: 'You marked it as important but not essential. Its priority is {score|number}/100.', ar: 'صنّفته كشيء مهم لكنه غير أساسي، وأولويته {score|number}/١٠٠.' },
  'reason.class.LUXURY': { en: 'You marked it as a luxury, so it comes after needs. Its priority is {score|number}/100.', ar: 'صنّفته ككماليات، فيأتي بعد الاحتياجات. أولويته {score|number}/١٠٠.' },
  'constraint.notWithinHorizon': {
    en: 'It cannot be funded safely within {months|number} months. The most you could reach is {budget|money}.',
    ar: 'لا يمكن تمويله بأمان خلال {months|number} شهرًا. أقصى ما يمكنك الوصول إليه {budget|money}.',
  },
  'constraint.shortfall': {
    en: 'Your bills, reserve and savings already exceed your available cash by {amount|money}.',
    ar: 'فواتيرك واحتياطيك ومدخراتك تتجاوز النقد المتاح بمقدار {amount|money}.',
  },
  'constraint.balanceIsProtected': {
    en: 'Your {balance|money} balance looks sufficient, but part of it is needed for commitments up to {date|date}.',
    ar: 'رصيدك {balance|money} يبدو كافيًا، لكن جزءًا منه مخصص لالتزامات حتى {date|date}.',
  },
  'constraint.missesDeadline': {
    en: 'It cannot be funded by {date|date}. By then you could safely spend up to {budget|money}.',
    ar: 'لا يمكن تمويله قبل {date|date}. حتى ذلك الحين يمكنك إنفاق {budget|money} بأمان كحد أقصى.',
  },
  'constraint.priceRising': {
    en: 'With the price change you expect, it would cost about {amount|money} in {month|month}.',
    ar: 'مع تغير السعر المتوقع ستصبح تكلفته نحو {amount|money} في {month|month}.',
  },
  'plan.rejected': { en: 'You removed this item from the plan.', ar: 'استبعدت هذا العنصر من الخطة.' },
  'plan.priority': { en: 'Its priority score is {score|number}/100.', ar: 'درجة أولويته {score|number}/١٠٠.' },
  'plan.unscheduled': {
    en: 'It does not fit safely in the next {months|number} months. {budget|money} is the most that could be set aside.',
    ar: 'لا يمكن إدراجه بأمان خلال {months|number} شهرًا. أقصى مبلغ يمكن تخصيصه {budget|money}.',
  },
  'plan.yourChoice': { en: 'You chose {month|month}, so the planner keeps it there.', ar: 'اخترت {month|month}، لذلك يبقيه المخطط كما هو.' },
  'plan.behindHigherPriority': {
    en: 'Higher-priority items are funded first, so this one moves to {month|month}.',
    ar: 'العناصر الأعلى أولوية تُموَّل أولًا، لذلك ينتقل هذا العنصر إلى {month|month}.',
  },
  'plan.fitsThisMonth': { en: 'It fits this month after protecting your commitments.', ar: 'يناسب هذا الشهر بعد حماية التزاماتك.' },
  'plan.savingNeeded': {
    en: 'It needs saving over the coming months and is fully funded in {month|month}.',
    ar: 'يحتاج إلى ادخار خلال الأشهر القادمة ويكتمل تمويله في {month|month}.',
  },
  'plan.conflict': {
    en: 'Buying it in {month|month} leaves {amount|money} without safe funding.',
    ar: 'شراؤه في {month|month} يترك {amount|money} دون تمويل آمن.',
  },
  'goal.completed': { en: 'You reached this goal.', ar: 'حققت هذا الهدف.' },
  'goal.noContribution': { en: 'Set a monthly contribution to see when you will finish.', ar: 'حدد مساهمة شهرية لتعرف موعد الاكتمال.' },
  'goal.completes': { en: 'Saving {amount|money} a month, you finish in {month|month}.', ar: 'بادخار {amount|money} شهريًا ستكتمل في {month|month}.' },
  'goal.notFunded': {
    en: 'Your forecast cannot fund this contribution consistently over the next five years.',
    ar: 'توقعاتك المالية لا تغطي هذه المساهمة بانتظام خلال السنوات الخمس القادمة.',
  },
  'goal.unrealistic': {
    en: 'Your date needs {required|money} a month, but about {affordable|money} a month is available.',
    ar: 'الموعد المحدد يحتاج {required|money} شهريًا، والمتاح نحو {affordable|money} شهريًا.',
  },
  'goal.raiseContribution': { en: 'Save {required|money} a month to finish on time.', ar: 'ادخر {required|money} شهريًا للاكتمال في الموعد.' },
  'health.essentialRatio': { en: 'Essential costs take {value|number}% of your typical monthly income.', ar: 'المصروفات الأساسية تستهلك {value|number}٪ من دخلك الشهري المعتاد.' },
  'health.savingsRate': { en: 'Your goal contributions are {value|number}% of your typical monthly income.', ar: 'مساهماتك في الأهداف تمثل {value|number}٪ من دخلك الشهري المعتاد.' },
  'health.discretionaryRatio': { en: 'Optional spending this month is {value|number}% of your typical income.', ar: 'الإنفاق الاختياري هذا الشهر {value|number}٪ من دخلك المعتاد.' },
  'health.debtToIncome': { en: 'Debt payments take {value|number}% of your typical monthly income.', ar: 'أقساط الديون تستهلك {value|number}٪ من دخلك الشهري المعتاد.' },
  'health.reserveCoverage': { en: 'Your savings accounts could cover {value|number} months of essential costs.', ar: 'حسابات الادخار تغطي {value|number} شهر من المصروفات الأساسية.' },
  'health.budgetUtilization': { en: 'You have used {value|number}% of this month’s budget.', ar: 'استخدمت {value|number}٪ من ميزانية هذا الشهر.' },
  'health.endOfMonthBalance': { en: 'You should end the month with about {amount|money}.', ar: 'من المتوقع أن تنهي الشهر برصيد نحو {amount|money}.' },
  'health.endOfMonthBalance.negative': { en: 'You are heading for {amount|money} at the end of the month.', ar: 'تتجه نحو رصيد {amount|money} في نهاية الشهر.' },
  'health.obligationPressure': { en: 'Payments due in {days|number} days equal {value|number}% of your spendable cash.', ar: 'المدفوعات المستحقة خلال {days|number} يومًا تعادل {value|number}٪ من النقد المتاح.' },
  'health.essentialRatio.unknown': { en: 'Add your income to see this.', ar: 'أضف دخلك لعرض هذا المؤشر.' },
  'health.savingsRate.unknown': { en: 'Add your income to see this.', ar: 'أضف دخلك لعرض هذا المؤشر.' },
  'health.discretionaryRatio.unknown': { en: 'Add your income to see this.', ar: 'أضف دخلك لعرض هذا المؤشر.' },
  'health.debtToIncome.unknown': { en: 'Add your income to see this.', ar: 'أضف دخلك لعرض هذا المؤشر.' },
  'health.reserveCoverage.unknown': { en: 'Add your essential expenses to see this.', ar: 'أضف مصروفاتك الأساسية لعرض هذا المؤشر.' },
  'health.budgetUtilization.unknown': { en: 'Set a budget for this month to see this.', ar: 'حدد ميزانية لهذا الشهر لعرض هذا المؤشر.' },
  'health.obligationPressure.unknown': { en: 'You have payments due soon and no spendable cash recorded.', ar: 'لديك مدفوعات قريبة ولا يوجد نقد متاح مسجل.' },
  'risk.negativeBalance': { en: 'Your balance would fall to {amount|money} in {month|month}.', ar: 'سينخفض رصيدك إلى {amount|money} في {month|month}.' },
  'risk.protectedMoneyUsed': { en: 'You would be {amount|money} short of what your commitments need up to {date|date}.', ar: 'سينقصك {amount|money} لتغطية التزاماتك حتى {date|date}.' },
  'risk.safeToSpendGone': { en: 'You would have nothing left that is safe to spend.', ar: 'لن يتبقى لديك مبلغ آمن للإنفاق.' },
  'risk.reserveBreached': { en: 'In {month|month} you would be {amount|money} below your protected money.', ar: 'في {month|month} ستكون أقل من المبلغ المحمي بمقدار {amount|money}.' },
  'risk.goalsDelayed': { en: 'Savings goals that would finish later: {count|number}.', ar: 'أهداف ادخار ستتأخر: {count|number}.' },
  'risk.purchasesDelayed': { en: 'Planned purchases that would move later: {count|number}.', ar: 'مشتريات مخططة ستتأخر: {count|number}.' },
  'insight.negativeBalance': { en: 'Your balance is projected to reach {amount|money} in {month|month}.', ar: 'من المتوقع أن يصل رصيدك إلى {amount|money} في {month|month}.' },
  'insight.overdue': { en: 'You have {amount|money} in overdue payments.', ar: 'لديك مدفوعات متأخرة بقيمة {amount|money}.' },
  'insight.obligationDue': { en: '{name}: {amount|money} is due on {date|date}.', ar: '{name}: مستحق {amount|money} في {date|date}.' },
  'insight.essentialsUp': { en: 'Essential spending is up {percent|number}% on the same point last month, at {amount|money}.', ar: 'زاد الإنفاق الأساسي {percent|number}٪ عن الفترة نفسها من الشهر الماضي ووصل إلى {amount|money}.' },
  'insight.discretionaryNear': { en: 'You have used {percent|number}% of your {limit|money} optional spending budget.', ar: 'استخدمت {percent|number}٪ من ميزانية الإنفاق الاختياري البالغة {limit|money}.' },
  'insight.discretionaryOver': { en: 'Optional spending is at {percent|number}% of its {limit|money} budget.', ar: 'وصل الإنفاق الاختياري إلى {percent|number}٪ من ميزانيته البالغة {limit|money}.' },
  'insight.categoryOver': { en: '{category} is over budget: {spent|money} spent of {limit|money}.', ar: 'تجاوزت ميزانية {category}: أنفقت {spent|money} من {limit|money}.' },
  'insight.goalReached': { en: '{name} is fully funded.', ar: 'اكتمل تمويل {name}.' },
  'insight.goalMilestone': { en: '{name} has passed {percent|number}% of its target.', ar: 'تجاوز {name} نسبة {percent|number}٪ من هدفه.' },
  'insight.goalSooner': { en: 'Adding {amount|money} a month to {name} would finish it in {month|month}.', ar: 'إضافة {amount|money} شهريًا إلى {name} تكمله في {month|month}.' },
  'insight.planOverBudget': { en: 'Planned purchases exceed your safe money by {amount|money}.', ar: 'المشتريات المخططة تتجاوز المبلغ الآمن بمقدار {amount|money}.' },
  'insight.itemDeadline': { en: '{name} is needed by {date|date}.', ar: 'تحتاج {name} قبل {date|date}.' },
  'insight.itemInactive': { en: '{name} has not changed in {days|number} days. Do you still want it?', ar: 'لم يتغير {name} منذ {days|number} يومًا. هل ما زلت تريده؟' },
  'advice.start': { en: 'Add your income, balances and essential expenses to get your first recommendation.', ar: 'أضف دخلك وأرصدتك ومصروفاتك الأساسية لتحصل على أول توصية.' },
  'advice.overdue': { en: 'Settle {amount|money} in overdue payments before any optional purchase.', ar: 'سدد {amount|money} من المدفوعات المتأخرة قبل أي شراء اختياري.' },
  'advice.shortfall': {
    en: 'Hold optional purchases for now. Your commitments up to {date|date} need {amount|money} more than you have available.',
    ar: 'أجّل المشتريات الاختيارية الآن. التزاماتك حتى {date|date} تحتاج {amount|money} أكثر من المتاح.',
  },
  'advice.buyNow': { en: 'You can buy {name} for {price|money} now and still cover your commitments.', ar: 'يمكنك شراء {name} مقابل {price|money} الآن مع تغطية التزاماتك.' },
  'advice.saveFor': { en: 'Set aside {amount|money} this month for {name}. It is planned for {month|month}.', ar: 'خصص {amount|money} هذا الشهر من أجل {name}. موعده المخطط {month|month}.' },
  'advice.waitFor': { en: 'Keep {name} for {month|month}. Buying it sooner would use protected money.', ar: 'أبقِ {name} إلى {month|month}. شراؤه قبل ذلك سيستخدم أموالًا محمية.' },
  'advice.steady': { en: 'Your commitments are covered and {safe|money} is safe to spend.', ar: 'التزاماتك مغطاة، و{safe|money} متاح للإنفاق بأمان.' },
  'advisor.buy': { en: 'Yes, {name} fits. It costs {price|money} and {safe|money} is safe to spend.', ar: 'نعم، {name} مناسب. سعره {price|money} والمتاح للإنفاق بأمان {safe|money}.' },
  'advisor.wait': { en: 'Not yet. At {price|money}, {name} fits in {month|month}.', ar: 'ليس الآن. سعر {name} هو {price|money}، والموعد المقترح {month|month}.' },
  'advisor.no': { en: 'I would not buy {name} at {price|money} with your current finances.', ar: 'لا أنصح بشراء {name} بسعر {price|money} في وضعك المالي الحالي.' },
  'advisor.cheaper': { en: 'Look for a cheaper {name}. Up to {budget|money} would be safe.', ar: 'ابحث عن بديل أرخص لـ{name}. حتى {budget|money} يكون آمنًا.' },
  'advisor.monthPlan': { en: 'For this month the plan suggests: {names}.', ar: 'الخطة تقترح لهذا الشهر: {names}.' },
  'advisor.monthPlanEmpty': { en: 'No wishlist item fits safely this month. {safe|money} is safe to spend.', ar: 'لا يوجد عنصر في القائمة يناسب هذا الشهر بأمان. المتاح للإنفاق {safe|money}.' },
  'advisor.optional': { en: 'Optional spending this month is {amount|money}, next to {essential|money} on essentials.', ar: 'إنفاقك الاختياري هذا الشهر {amount|money} مقابل {essential|money} على الأساسيات.' },
  'advisor.overview': { en: 'You have {balance|money}. Of that, {safe|money} is safe to spend after protecting your commitments up to {date|date}.', ar: 'لديك {balance|money}، منها {safe|money} متاح بأمان بعد حماية التزاماتك حتى {date|date}.' },
  'advisor.topPriorities': { en: 'Your highest-priority items are: {names}.', ar: 'أعلى العناصر أولوية لديك: {names}.' },
  'advisor.goal': { en: '{name}: {remaining|money} left, {progress|number}% done.', ar: '{name}: المتبقي {remaining|money}، والإنجاز {progress|number}٪.' },
  'notification.monthlySummary': {
    en: '{month|month}: income {income|money}, expenses {expenses|money}, net {net|money}.',
    ar: '{month|month}: الدخل {income|money}، المصروفات {expenses|money}، الصافي {net|money}.',
  },
};
export const messageCodes = Object.keys(CATALOGUE);

export function renderMessage(message: Message, locale: Locale, currency: string): string {
  const template = CATALOGUE[message.code]?.[locale];
  if (!template) return message.code;
  return template.replace(/\{(\w+)(?:\|(\w+))?\}/g, (_, key: string, kind?: string) => {
    const value = message.params[key];
    if (value === undefined) return '';
    if (kind === 'money') return formatMoney(value, currency, locale);
    if (kind === 'month') return formatMonth(String(value), locale);
    if (kind === 'date') return formatDate(String(value), locale);
    if (kind === 'number') return formatNumber(Number(value), locale);
    return String(value);
  });
}
