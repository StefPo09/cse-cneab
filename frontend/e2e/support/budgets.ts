export type Budgets = { allowancePercent: number; kilobytes: Record<string, number> };

export function checkBudgets(budgets: Budgets, measured: Record<string, number>) {
  const rows = ["| Page | KB | Baseline | Limit |", "| --- | ---: | ---: | ---: |"];
  const failures: string[] = [];
  for (const [name, size] of Object.entries(measured)) {
    const baseline = budgets.kilobytes[name];
    if (baseline === undefined) {
      failures.push(`${name}: no budget yet; run with UPDATE_BUDGETS=1`);
      continue;
    }
    const limit = Math.round(baseline * (100 + budgets.allowancePercent)) / 100;
    rows.push(`| ${name} | ${size} | ${baseline} | ${limit} |`);
    if (size > limit) {
      failures.push(
        `${name}: ${size} KB of JavaScript, over the limit of ${limit} KB (baseline ${baseline} KB)`,
      );
    }
  }
  for (const name of Object.keys(budgets.kilobytes)) {
    if (!(name in measured)) failures.push(`${name}: has a budget but was not measured`);
  }
  return { report: rows.join("\n"), failures };
}
