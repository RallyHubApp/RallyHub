const cooldown = (value: unknown) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.min(120, Math.ceil(number)) : 0;
};

export function directoryRetryAfter(error: any): number {
  const status = Number(error?.response?.status ?? error?.status ?? error?.statusCode);
  const info = error?.response?.data;
  const message = String(info?.error || info?.message || error?.message || '');
  if (status !== 429 && !/rate limit exceeded|too many requests|entity_list allows/i.test(message)) return 0;
  const header = error?.response?.headers?.get?.('retry-after') ?? error?.response?.headers?.['retry-after'];
  return cooldown(header) || cooldown(info?.retryAfterSeconds) || cooldown(message.match(/retry after\s+(\d+)\s*s/i)?.[1]) || 60;
}

export function directoryBusyResponse(retryAfterSeconds: number) {
  return Response.json({
    error: 'Directory data is temporarily busy. Please retry after a short interval.',
    code: 'DIRECTORY_RATE_LIMIT', retryAfterSeconds,
  }, { status: 429, headers: { 'Retry-After': String(retryAfterSeconds) } });
}
