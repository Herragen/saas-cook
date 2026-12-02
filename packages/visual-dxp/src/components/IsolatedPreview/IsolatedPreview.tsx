import '../../styles/base.css';
import '../../styles/shared.css';
import { useCallback, useEffect, useLayoutEffect, useReducer, useRef } from 'react';
import type { ConnectionPreview } from '../../lib/connections';
import { useBuilderI18n } from '../../lib/i18nContext';
import { PREVIEW_PROTOCOL } from '../../lib/previewBridge';
import { usePreviewUrl } from '../../lib/previewTransport';
import type { PreviewExecutionEvent, RunLog, Workflow } from '../../lib/types';
import { HostedPreviewOffer, PreviewConnecting } from '../WebsiteEditor/WebsiteEditor';
import { createPreviewConnection, type PreviewConnection } from './previewConnection';
import { readPreviewMessage } from './previewMessages';
import { initialPreviewState, previewReducer } from './previewState';
import { useDemoPreviewDocument } from './useDemoPreviewDocument';
import './IsolatedPreview.css';

interface IsolatedPreviewProps {
  url: string;
  searchParams?: string;
  /** Open Tour nodes at these zero-based steps. Keep the object stable between renders. */
  tourStartSteps?: Record<string, number>;
  workflow: Workflow;
  running: boolean;
  revision: number;
  title: string;
  showConnectingStatus?: boolean;
  onReady: (ready: boolean) => void;
  onHostedConnected?: (connected: boolean) => void;
  onLog?: (log: RunLog) => void;
  onConnectionPreview?: (edgeId: string, preview: ConnectionPreview) => void;
  onError: (error: string) => void;
  onClose: () => void;
  onExecution?: (event: PreviewExecutionEvent) => void;
  picking?: boolean;
  onPickElement?: (selector: string) => void;
  onPickCancel?: () => void;
  onPickingReady?: (supported: boolean) => void;
}

/** React owns preview state; the connection owns the isolated iframe protocol. */
export function IsolatedPreview(props: IsolatedPreviewProps) {
  const {
    url,
    searchParams,
    tourStartSteps,
    workflow,
    running,
    revision,
    title,
    showConnectingStatus,
    picking = false,
  } = props;
  const { t } = useBuilderI18n();
  const frame = useRef<HTMLIFrameElement>(null);
  const connection = useRef<PreviewConnection | undefined>(undefined);
  const runId = useRef('');
  const [state, dispatch] = useReducer(previewReducer, initialPreviewState);
  const latest = useRef({ props, t });
  // Async bridge callbacks read committed props without restarting the connection.
  useLayoutEffect(() => {
    latest.current = { props, t };
  });
  const demo = url.split(/[?#]/, 1)[0] === '/demo-site.html';
  const preview = usePreviewUrl(url, { confirmHosted: true });
  const { html, failed: demoFailed } = useDemoPreviewDocument(demo ? url : undefined);
  const ready = state.status === 'ready' && state.target === url;
  const hostedConnected = ready && preview.proxied && !!preview.url;
  const connecting =
    showConnectingStatus &&
    state.status === 'connecting' &&
    !state.error &&
    !preview.error &&
    !demoFailed &&
    !preview.offerHosted;

  const receive = useCallback((data: Record<string, unknown>) => {
    const { props: current, t: translate } = latest.current;
    const message = readPreviewMessage(data, {
      workflow: current.workflow,
      runId: runId.current,
      picking: current.picking === true,
      stepLabel: translate('isolatedPreview.step'),
      now: Date.now(),
    });
    if (!message) return;
    switch (message.type) {
      case 'pick-element':
        current.onPickElement?.(message.selector);
        break;
      case 'pick-cancel':
        current.onPickCancel?.();
        break;
      case 'close':
        current.onClose();
        break;
      case 'error':
        dispatch({
          type: 'error',
          key: 'isolatedPreview.theIsolatedPreviewCouldNotRunThisWorkflow',
        });
        break;
      case 'connection-preview':
        current.onConnectionPreview?.(message.edgeId, message.preview);
        break;
      case 'log':
        current.onExecution?.({ type: 'log', runId: runId.current, log: message.log });
        current.onLog?.(message.log);
        break;
    }
  }, []);

  useEffect(() => {
    dispatch({
      type: 'reset',
      target: url,
      error: preview.error,
      errorKey: demoFailed ? 'isolatedPreview.theDemoCouldNotLoadReloadToTryAgain' : undefined,
    });
    if (demoFailed || (!demo && !preview.url)) return;
    const instance = createPreviewConnection({
      getWindow: () => frame.current?.contentWindow,
      proxied: preview.proxied,
      dispatch: (action) => {
        if (action.type === 'ready') preview.connected();
        if (['timeout', 'unavailable'].includes(action.type) && preview.tryFallback()) return;
        dispatch(action);
      },
      onMessage: receive,
    });
    connection.current = instance;
    instance.connect();
    return () => {
      instance.dispose();
      connection.current = undefined;
    };
  }, [
    url,
    demo,
    demoFailed,
    preview.url,
    preview.error,
    preview.proxied,
    preview.connected,
    preview.tryFallback,
    receive,
  ]);

  useEffect(() => {
    const current = latest.current.props;
    current.onReady(ready);
    current.onHostedConnected?.(hostedConnected);
    current.onPickingReady?.(ready && state.elementPicking);
    current.onError(
      state.error ? ('key' in state.error ? t(state.error.key) : state.error.message) : '',
    );
    if (
      state.status === 'unavailable' ||
      state.status === 'blocked' ||
      (ready && !state.elementPicking && current.picking)
    )
      current.onPickCancel?.();
  }, [state, ready, hostedConnected, t]);

  useEffect(() => {
    if (!ready) return;
    const instance = connection.current;
    if (!instance || instance.channel !== state.channel) return;
    const id = running ? `${revision}:${crypto.randomUUID()}` : '';
    runId.current = id;
    if (running) latest.current.props.onExecution?.({ type: 'start', runId: id });
    instance.send(
      running ? 'run' : 'stop',
      running ? { workflow, runId: id, searchParams, tourStartSteps } : {},
    );
    return () => {
      latest.current.props.onExecution?.({ type: 'stop', runId: id });
      runId.current = '';
      instance.send('stop');
    };
  }, [ready, state.channel, running, workflow, revision, searchParams, tourStartSteps]);

  useEffect(() => {
    if (!ready || !picking) return;
    const pickerWindow = frame.current?.contentWindow;
    const pickerChannel = state.channel;
    connection.current?.send('pick-start');
    // Capture the browsing context; a refresh can clear the iframe ref before cleanup.
    return () =>
      pickerWindow?.postMessage(
        { protocol: PREVIEW_PROTOCOL, channel: pickerChannel, type: 'pick-stop' },
        '*',
      );
  }, [ready, state.channel, picking]);

  return state.status === 'blocked' ? null : (
    <>
      {(demo || preview.url) && (
        <iframe
          ref={frame}
          src={demo ? undefined : preview.url}
          srcDoc={demo ? html : undefined}
          // allow-forms lets submit events reach workflow triggers and form popovers. The preview
          // bridge still cancels every native submission, so the tested website never submits.
          sandbox="allow-scripts allow-forms"
          referrerPolicy="no-referrer"
          title={title}
          onLoad={() => connection.current?.onLoad()}
          onError={() => {
            if (!preview.tryFallback())
              dispatch({ type: 'error', key: 'isolatedPreview.theWebsiteCouldNotLoad' });
          }}
        />
      )}
      {connecting && <PreviewConnecting label={t('preview.connectingToBridge')} />}
      {preview.offerHosted && !ready && <HostedPreviewOffer onOpen={preview.offerHosted} />}
    </>
  );
}
