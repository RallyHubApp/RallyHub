const completePayment = ['paid','not_required','simulated'];

export function bulkRegistrationIds(value: unknown): string[] | null {
  if (!Array.isArray(value) || !value.length || value.length > 100 ||
    value.some(id => typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,120}$/.test(id))) return null;
  return [...new Set<string>(value)];
}

const eligible = (status: string, paymentStatus: string) =>
  status === 'confirmed' && completePayment.includes(paymentStatus);

export function rehearseBulkCheckIn(payload: any, ids: string[]) {
  const requested = new Set(ids);
  const withdrawn = new Set(payload.state?.withdrawnPlayerIds || []);
  const confirmedIds: string[] = [];
  let updated = 0;
  const rows = payload.rows.map((row: any) => {
    if (!requested.has(row.id) || withdrawn.has(row.playerId) || !eligible(row.status,row.paymentStatus)) return row;
    confirmedIds.push(row.id);
    if (row.checkedIn) return row;
    updated++;
    return {...row,checkedIn:true};
  });
  return {payload:updated ? {...payload,rows} : payload,confirmedIds,updated};
}

export async function saveBulkCheckIn(store: any, tournament: any, ids: string[], at: string) {
  const scope = {tournament_id:tournament.id,tenant_id:tournament.tenant_id};
  const rows = await store.filter({...scope,id:{$in:ids}},'-registered_at',ids.length);
  const requested = new Set(ids);
  const confirmed = new Set<string>();
  const pending = (rows || []).filter((row: any) => {
    if (!requested.has(row.id) || row.tournament_id !== scope.tournament_id || row.tenant_id !== scope.tenant_id ||
      !eligible(row.registration_status,row.payment_status)) return false;
    if (row.checked_in_at) { confirmed.add(row.id); return false; }
    return true;
  });
  let updated = 0, index = 0, paused = false;
  const recheck: string[] = [];
  // A single-ID conditional write rechecks eligibility at write time. Keep
  // parallelism small and stop the batch if the storage service throttles.
  async function save() {
    while (!paused && index < pending.length) {
      const row = pending[index++];
      try {
        const result = await store.updateMany({...scope,id:row.id,registration_status:'confirmed',
          payment_status:row.payment_status,checked_in_at:row.checked_in_at ?? null},{$set:{checked_in_at:at}});
        if (result.updated === 1) { confirmed.add(row.id); updated++; }
        else recheck.push(row.id);
      } catch {
        recheck.push(row.id);
        paused = true;
      }
    }
  }
  await Promise.all(Array.from({length:Math.min(3,pending.length)},()=>save()));
  if (recheck.length) {
    try {
      const current = await store.filter({...scope,id:{$in:recheck}},'-registered_at',recheck.length);
      const disputed = new Set(recheck);
      for (const row of current || []) {
        if (disputed.has(row.id) && row.tournament_id === scope.tournament_id && row.tenant_id === scope.tenant_id &&
          eligible(row.registration_status,row.payment_status) && row.checked_in_at) confirmed.add(row.id);
      }
    } catch { /* Report only confirmed check-ins; remaining names can be retried. */ }
  }
  return {confirmedIds:ids.filter(id=>confirmed.has(id)),updated};
}
