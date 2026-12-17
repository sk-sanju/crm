import { useCallback, useEffect, useRef, useState } from 'react';

function isApiEnvelope(res: unknown): res is { success?: unknown; result?: unknown } {
  return Boolean(res && typeof res === 'object' && 'success' in res);
}

export default function useOnFetch() {
  const [result, setResult] = useState<unknown>(null);
  const [isSuccess, setIsSuccess] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const onFetch = useCallback(async (callback: (() => Promise<unknown>) | Promise<unknown>) => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setIsSuccess(false);
    try {
      const res = typeof callback === 'function' ? await callback() : await callback;
      if (!mountedRef.current || requestId !== requestIdRef.current) return;

      if (isApiEnvelope(res)) {
        const payload = 'result' in res ? res.result : res;
        setResult(payload ?? null);
        setIsSuccess(Boolean(res.success));
      } else {
        setResult(res);
        setIsSuccess(true);
      }
    } catch (e) {
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      setResult(e);
      setIsSuccess(false);
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, []);

  return { result, isSuccess, isLoading, onFetch };
}