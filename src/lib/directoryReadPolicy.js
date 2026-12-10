import { useEffect, useState } from 'react';

const cleanSeconds = value => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? Math.min(120, Math.ceil(number)) : 0;
};

export function directoryRetryDelay(error) {
  const data = error?.response?.data || error?.directoryData || {};
  const message = String(data.error || data.message || error?.message || '');
  if (/too many new listing submissions|too many ownership claims/i.test(message)) return 0;
  if (Number(error?.response?.status ?? error?.status) !== 429 && data.code !== 'DIRECTORY_RATE_LIMIT' &&
      !/rate limit|too many requests|entity_list allows|directory data is temporarily busy/i.test(message)) return 0;
  return cleanSeconds(data.retryAfterSeconds) || cleanSeconds(error?.response?.headers?.['retry-after']) ||
    cleanSeconds(message.match(/retry after\s+(\d+)\s*s/i)?.[1]) || 60;
}

export function directoryErrorText(error, fallback, delay = directoryRetryDelay(error)) {
  return delay ? 'Directory is temporarily busy. Try again in ' + delay + ' seconds.' : fallback;
}

export function unwrapDirectoryResult(response) {
  if (response?.data?.error) {
    throw Object.assign(new Error(response.data.error), {directoryData:response.data,status:response.status});
  }
  return response?.data || {};
}

export const pendingDirectoryCountKey = userId => ['directory-verification', 'pending-count', userId || ''];
export function useDirectoryRetryCountdown(error, errorTime) {
  const deadline = errorTime + directoryRetryDelay(error) * 1000;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!deadline || deadline <= Date.now()) return;
    setNow(Date.now());
    const clock = window.setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= deadline) window.clearInterval(clock);
    }, 1000);
    return () => window.clearInterval(clock);
  }, [deadline]);
  return deadline ? Math.max(0, Math.ceil((deadline - Math.max(now, errorTime)) / 1000)) : 0;
}
