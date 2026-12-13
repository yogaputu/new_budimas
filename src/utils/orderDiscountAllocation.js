// Allocate in cents so preview and server round each line consistently.
function distribute(amount, weights) {
  const total = weights.reduce((sum, value) => sum + value, 0);
  if (!total || !amount) return weights.map(() => 0);
  const exact = weights.map((weight) => (amount * weight) / total);
  const shares = exact.map(Math.floor);
  const remaining = amount - shares.reduce((sum, share) => sum + share, 0);
  const ranked = exact.map((value, index) => ({ index, rest: value - shares[index] }))
    .sort((left, right) => right.rest - left.rest || left.index - right.index);
  for (const { index } of ranked.slice(0, remaining)) shares[index] += 1;
  return shares;
}

export function allocateDiscountPreview(rows, groups, manualType, manualValue, manualPrincipal = null) {
  const available = rows.map(row => Math.max(0, Math.round((Number(row.subtotalorder) || 0) * 100)));
  const product = rows.map(() => 0);
  const promo = rows.map(() => 0);
  const productTiers = rows.map(() => ({}));
  for (const tier of ['', '1', '2', '3']) {
    rows.forEach((row, index) => {
      const discount = row.productDiscounts[tier];
      if (!discount) return;
      const value = Math.max(Number(discount.value) || 0, 0);
      const amount = discount.type === 'percent'
        ? Math.round(available[index] * Math.min(value, 100) / 100)
        : Math.round(value * 100);
      const applied = Math.min(available[index], amount);
      productTiers[index][tier] = applied / 100;
      product[index] += applied;
      available[index] -= applied;
    });

    for (const group of groups) {
      if (!group.qualified) continue;
      const split = group.discount_tiers;
      const share = Number(split?.[tier] || 0);
      if (split ? !share : tier !== '') continue;
      const matched = new Set((group.products || []).map(item => String(item.id_produk)));
      const weights = available.map((value, i) => !split || matched.has(String(rows[i].id)) ? value : 0);
      const eligible = weights.reduce((sum, value) => sum + value, 0);
      let wanted = Math.max(0, Math.round(Number(group.estimated_benefit || 0) * 100));
      if (split) {
        wanted = group.benefit_type === 'percent'
          ? Math.round(Math.min(wanted * share / Number(group.benefit_value), eligible * share / 100))
          : distribute(wanted, ['1', '2', '3'].map(key => Number(split[key] || 0)))[Number(tier) - 1];
      }
      distribute(Math.min(wanted, eligible), weights).forEach((value, i) => {
        promo[i] += value;
        available[i] -= value;
      });
    }
  }
  const manualWeights = available.map((value, index) =>
    manualPrincipal == null || String(rows[index].id_principal) === String(manualPrincipal) ? value : 0);
  const base = manualWeights.reduce((sum, value) => sum + value, 0);
  const manual = manualType === 'percent'
    ? Math.round(base * Math.min(manualValue, 100) / 100)
    : manualType === 'nominal' ? Math.round(manualValue * 100) : 0;
  const shares = distribute(Math.min(Math.max(0, manual), base), manualWeights);
  return new Map(rows.map((row, i) => [row.row_key ?? String(row.id), { product: product[i] / 100, productTiers: productTiers[i], promo: promo[i] / 100, manual: shares[i] / 100 }]));
}
