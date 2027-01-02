export const dailyLimit = 'Дневной лимит сервиса ИИ исчерпан. Квота обновляется в 03:00 МСК';

export function dailyAllocationError(error) {
  // A generic 429 can also mean a short burst limit or the learner's budget.
  return [error, error?.cause, error?.errors?.[0]].some(item =>
    Number(item?.code) === 4006 || /daily free allocation|\b4006\b.*(?:neuron|allocation)|(?:neuron|allocation).*\b4006\b/i.test(String(item?.message ?? item)));
}
