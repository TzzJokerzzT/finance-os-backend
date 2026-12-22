export interface SavingsGoalProgressResult {
  targetAmount: bigint;
  accumulatedAmount: bigint;
  remainingAmount: bigint;
  progressPercent: number;
  suggestedMonthlyContribution: bigint | null;
  estimatedCompletionDate: Date | null;
}

export const SavingsGoalProgressService = {
  compute(input: {
    targetAmount: bigint;
    accumulatedAmount: bigint;
    targetDate: Date | null;
    now: Date;
  }): SavingsGoalProgressResult {
    const accumulated = input.accumulatedAmount > 0n ? input.accumulatedAmount : 0n;
    const remainingAmount =
      input.targetAmount > accumulated ? input.targetAmount - accumulated : 0n;

    const bps = input.targetAmount > 0n ? (accumulated * 10_000n) / input.targetAmount : 0n;
    const progressPercent = Number(bps) / 100;

    let suggestedMonthlyContribution: bigint | null = null;
    let estimatedCompletionDate: Date | null = null;

    if (remainingAmount === 0n) {
      suggestedMonthlyContribution = 0n;
      estimatedCompletionDate = input.now;
    } else if (input.targetDate) {
      estimatedCompletionDate = input.targetDate;
      const diffMs = input.targetDate.getTime() - input.now.getTime();
      const approxMonths = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24 * 30)));
      const monthsBig = BigInt(approxMonths);
      suggestedMonthlyContribution = (remainingAmount + monthsBig - 1n) / monthsBig;
    }

    return {
      targetAmount: input.targetAmount,
      accumulatedAmount: accumulated,
      remainingAmount,
      progressPercent,
      suggestedMonthlyContribution,
      estimatedCompletionDate,
    };
  },
};
