import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';

export interface PreviewTransport {
  /** Attempt the installed bridge before requesting an isolated proxy session. */
  directFirst?: boolean;
  /** Link supplied by the host to its preview bridge installation instructions. */
  bridgeSetupHref?: string;
  /** Resolve an absolute target URL to an isolated preview URL. Never change the saved workflow. */
  resolve: (url: string, options: { signal: AbortSignal }) => Promise<string>;
}

const PreviewTransportContext = createContext<PreviewTransport | undefined>(undefined);

export function PreviewTransportProvider({
  transport,
  children,
}: {
  transport?: PreviewTransport;
  children: ReactNode;
}) {
  return (
    <PreviewTransportContext.Provider value={transport}>
      {children}
    </PreviewTransportContext.Provider>
  );
}

export function usePreviewTransport() {
  return useContext(PreviewTransportContext);
}

/**
 * Creates an adapter that POSTs target URLs to a session endpoint and returns
 * temporary, signed iframe URLs on a separate origin for picking and previews.
 * The backend proxies the content; saved and exported website URLs stay unchanged.
 * Handles cancellation, a 15-second timeout, server errors, and proxy URL validation.
 * @param endpoint Host's session endpoint; defaults to `/api/preview/sessions`.
 * @param options Connection order and an optional link to bridge setup instructions.
 */
export function createProxyPreviewTransport(
  endpoint = '/api/preview/sessions',
  {
    directFirst = false,
    bridgeSetupHref,
  }: Pick<PreviewTransport, 'directFirst' | 'bridgeSetupHref'> = {},
): PreviewTransport {
  return {
    directFirst,
    bridgeSetupHref,
    async resolve(url, { signal }) {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
        body: JSON.stringify({ url }),
      });
      const fallback = response.ok
        ? 'The preview service returned an invalid response. Please try again.'
        : `The preview service returned HTTP ${response.status}. Please try again later.`;
      const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
      if (contentType !== 'application/json') throw new Error(fallback);
      let result: unknown;
      try {
        result = await response.json();
      } catch (error) {
        if (error instanceof Error && ['AbortError', 'TimeoutError'].includes(error.name))
          throw error;
        throw new Error(fallback);
      }
      if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error(fallback);
      if (!response.ok)
        throw new Error(
          'error' in result && typeof result.error === 'string' && result.error.trim()
            ? result.error
            : fallback,
        );
      if (!('url' in result) || typeof result.url !== 'string') throw new Error(fallback);
      let resolved: URL;
      try {
        resolved = new URL(result.url);
      } catch {
        throw new Error(fallback);
      }
      if (
        !['http:', 'https:'].includes(resolved.protocol) ||
        resolved.username ||
        resolved.password ||
        resolved.origin === window.location.origin
      )
        throw new Error('The preview proxy must use a separate HTTP(S) origin.');
      return resolved.href;
    },
  };
}

/**
 * Resolve a preview target. Visible previews can require confirmation before a failed
 * bridge handshake replaces the direct document. Revision identifies a reload.
 */
export function usePreviewUrl(
  target: string,
  {
    transport: override,
    revision = 0,
    confirmHosted = false,
  }: { transport?: PreviewTransport; revision?: number; confirmHosted?: boolean } = {},
) {
  const inherited = usePreviewTransport();
  const transport = override ?? inherited;
  let absolute = '';
  try {
    absolute = new URL(target, window.location.href).href;
  } catch {
    /* Report below. */
  }
  const external = !!absolute && new URL(absolute).origin !== window.location.origin;
  const [fallback, setFallback] = useState<{
    target: string;
    revision: number;
    transport?: PreviewTransport;
    mode: 'offered' | 'hosted';
  }>();
  const fallbackMode =
    fallback?.target === absolute &&
    fallback.revision === revision &&
    fallback.transport === transport
      ? fallback.mode
      : undefined;
  const direct = external && transport?.directFirst === true && fallbackMode !== 'hosted';
  const proxied = !!transport && external && !direct;
  const deadline = useRef<number | undefined>(undefined);
  const clearDeadline = useCallback(() => window.clearTimeout(deadline.current), []);
  const connected = useCallback(() => {
    clearDeadline();
    setFallback((current) => (current?.mode === 'offered' ? undefined : current));
  }, [clearDeadline]);
  const chooseFallback = useCallback(
    (mode: 'offered' | 'hosted') => {
      if (!direct) return false;
      setFallback((current) =>
        current?.target === absolute &&
        current.revision === revision &&
        current.transport === transport &&
        (current.mode === 'hosted' || current.mode === mode)
          ? current
          : { target: absolute, revision, transport, mode },
      );
      return true;
    },
    [absolute, revision, transport, direct],
  );
  const tryFallback = useCallback(
    () => chooseFallback(confirmHosted ? 'offered' : 'hosted'),
    [chooseFallback, confirmHosted],
  );
  const openHosted = useCallback(() => chooseFallback('hosted'), [chooseFallback]);
  useEffect(() => {
    if (!direct) return;
    deadline.current = window.setTimeout(tryFallback, 2000);
    return clearDeadline;
  }, [direct, tryFallback, clearDeadline]);
  const [result, setResult] = useState<{
    target: string;
    transport: PreviewTransport;
    revision: number;
    url?: string;
    error?: string;
  }>();
  useEffect(() => {
    if (!proxied || !transport) return;
    const controller = new AbortController();
    void transport.resolve(absolute, { signal: controller.signal }).then(
      (url) => {
        if (!controller.signal.aborted) setResult({ target: absolute, transport, revision, url });
      },
      (error) => {
        if (!controller.signal.aborted)
          setResult({
            target: absolute,
            transport,
            revision,
            error: error instanceof Error ? error.message : 'The preview proxy could not connect.',
          });
      },
    );
    return () => controller.abort();
  }, [absolute, transport, proxied, revision]);
  const connection = {
    proxied,
    connected,
    tryFallback,
    offerHosted: direct && fallbackMode === 'offered' ? openHosted : undefined,
  };
  if (!absolute) return { url: undefined, error: 'Enter a valid website URL.', ...connection };
  if (!proxied) return { url: target, error: undefined, ...connection };
  const current =
    result?.target === absolute && result.transport === transport && result.revision === revision
      ? result
      : undefined;
  return { url: current?.url, error: current?.error, ...connection };
}
