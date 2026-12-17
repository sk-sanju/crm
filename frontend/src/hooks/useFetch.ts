import { useCallback, useEffect, useRef, useState } from 'react';

function isApiEnvelope(res: unknown): res is { success?: unknown; result?: unknown } {
  return Boolean(res && typeof res === 'object' && 'success' in res);
}

function useFetchData(fetchFunction: () => Promise<unknown>) {
  const [data, setData] = useState<unknown>(null);
  const [isLoading, setLoading] = useState<boolean>(true);
  const [isSuccess, setSuccess] = useState<boolean>(false);
  const [error, setError] = useState<unknown>(null);

  const fetchRef = useRef(fetchFunction);
  fetchRef.current = fetchFunction;
  const mountedRef = useRef(true);
  const requestIdRef = useRef(0);

  const fetchData = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setLoading(true);
    try {
      const res = await fetchRef.current();
      if (!mountedRef.current || requestId !== requestIdRef.current) return;

      if (isApiEnvelope(res)) {
        const payload = 'result' in res ? res.result : res;
        setData(payload ?? null);
        setSuccess(Boolean(res.success));
      } else {
        setData(res);
        setSuccess(true);
      }
    } catch (e) {
      if (!mountedRef.current || requestId !== requestIdRef.current) return;
      setError(e);
      setSuccess(false);
    } finally {
      if (mountedRef.current && requestId === requestIdRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    fetchData();
    return () => {
      mountedRef.current = false;
    };
  }, [fetchData]);

  return { result: data, data, isLoading, isSuccess, error, fetchData };
}

export default function useFetch(fetchFunction: () => Promise<unknown>) {
  return useFetchData(fetchFunction);
}