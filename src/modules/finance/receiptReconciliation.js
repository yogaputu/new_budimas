import { cents } from './receiptAllocation.js';

function withFees(row) {
  const real = cents(row.total_real), claim = cents(row.total_claim), fee = cents(row.other?.FEE);
  const feeOffset=Math.min(fee,Math.max(claim-real,0));
  const funds=real+fee+cents(row.other?.RETURN)+cents(row.other?.ADVANCE);
  const hasSettlement=row.paid!==undefined&&row.excess!==undefined;
  const settlementDifference=hasSettlement?funds-cents(row.paid)-cents(row.excess):null;
  return { ...row, total_funds:funds/100, fee_claim_offset:feeOffset/100,
    total_reconciled:(real+feeOffset)/100, cash_difference:(real-claim)/100,
    difference:(real+feeOffset-claim)/100, matched:real+feeOffset===claim,
    settlement_difference:settlementDifference===null?null:settlementDifference/100,
    settlement_matched:settlementDifference===null?null:settlementDifference===0 };
}

// Read-only projection also supports stored snapshots from before the fee fix.
// Actual bank/cash, allocations, balances and stored snapshots are never changed.
export function receiptReconciliationView(value) {
  if (!value?.summary) return value;
  const invoices = (value.invoices || []).map(withFees);
  let summary = withFees(value.summary);
  if (invoices.length) {
    summary = { ...summary, matched:invoices.every(row=>row.matched),
      settlement_matched:invoices.every(row=>row.settlement_matched===true) };
    for (const key of ['total_reconciled','total_funds','cash_difference','difference','fee_claim_offset']) {
      summary[key] = Math.round(invoices.reduce((total,row)=>total+Math.round(row[key]*100),0))/100;
    }
    summary.settlement_difference=invoices.every(row=>row.settlement_difference!==null)
      ?Math.round(invoices.reduce((n,row)=>n+Math.round(row.settlement_difference*100),0))/100:null;
    if(summary.settlement_difference===null)summary.settlement_matched=null;
  }
  return { ...value, invoices, summary };
}
