import type { createAnalyticsTools } from '../analytics';
import type { buildCookie } from '../cookies';
import type { createDataTools, DataSelection } from '../data';
import type { createDataTransformTools } from '../dataTransform';
import type { getDateRange } from '../dateRange';
import type { createExperimentTools } from '../experiment';
import type { applyPageChange } from '../pageChanges';
import type { placePopover } from '../popoverPosition';
import type { getTimeRange } from '../timeRange';
import type { Workflow } from '../types';
import type { getWeekdays } from '../weekdays';
import type { matchesCondition } from './conditions';
import type { RuntimeContext } from './context';
import type { createExperimentAnalytics } from './experiment-analytics';
import type { createPopoverElements, showPopover } from './popovers';
import type { runTour } from './tours';
import type { WorkflowRuntime } from './types';
import type { createWorkflowAnalytics } from './workflow-analytics';

interface ExecutionModules {
  applyPageChange: typeof applyPageChange;
  createAnalyticsTools: typeof createAnalyticsTools;
  createWorkflowAnalytics: typeof createWorkflowAnalytics;
  createExperimentTools: typeof createExperimentTools;
  createExperimentAnalytics: typeof createExperimentAnalytics;
  createDataTransformTools: typeof createDataTransformTools;
  createDataTools: typeof createDataTools;
  buildCookie: typeof buildCookie;
  matchesCondition: typeof matchesCondition;
  getDateRange: typeof getDateRange;
  getTimeRange: typeof getTimeRange;
  getWeekdays: typeof getWeekdays;
  createPopoverElements: typeof createPopoverElements;
  showPopover: typeof showPopover;
  placePopover: typeof placePopover;
  runTour: typeof runTour;
}

export function createExecution(
  workflow: Workflow,
  context: RuntimeContext,
  {
    applyPageChange,
    createAnalyticsTools,
    createWorkflowAnalytics,
    createExperimentTools,
    createExperimentAnalytics,
    buildCookie,
    matchesCondition,
    getDateRange,
    getTimeRange,
    getWeekdays,
    createPopoverElements,
    showPopover,
    placePopover,
    runTour,
    createDataTools,
    createDataTransformTools,
  }: ExecutionModules,
): WorkflowRuntime['run'] {
  const { doc, win, signal, nodes, fetcher, maxSteps, aborted, log, wait, selectorElements } =
    context;
  const experimentTools = createExperimentTools();
  const experimentAnalytics = createExperimentAnalytics(context, experimentTools);
  const workflowAnalytics = createWorkflowAnalytics(
    workflow,
    context,
    createAnalyticsTools(),
    experimentTools,
  );
  const dataTools = createDataTools();
  const transformTools = createDataTransformTools(dataTools);
  type RunState = {
    steps: number;
    active: Set<string>;
    hadError: boolean;
    analytics: ReturnType<typeof workflowAnalytics.begin>;
  };

  /** Formats data passed to the next step for the run log, or undefined if it has no JSON form. */
  function loggedData(value: unknown): string | undefined {
    let text: string | undefined;
    try {
      text = JSON.stringify(value, null, 2);
    } catch {
      return undefined; // For example, cyclic or BigInt values from a custom event detail.
    }
    if (text === undefined) return undefined;
    return text.length > 8000 ? `${text.slice(0, 8000)}\n… (truncated in this log)` : text;
  }

  async function next(
    nodeId: string,
    state: RunState,
    data: DataSelection,
    handle?: string,
  ): Promise<void> {
    const edges = workflow.edges.filter(
      (edge) => edge.source === nodeId && (handle === undefined || edge.sourceHandle === handle),
    );
    for (const edge of edges) {
      const preview = { source: data };
      try {
        context.onConnectionPreview?.(edge.id, preview);
      } catch {
        /* Observers cannot interrupt execution. */
      }
      await execute(edge.target, state, data);
    }
  }

  async function execute(nodeId: string, state: RunState, input: DataSelection): Promise<void> {
    aborted();
    const node = nodes.get(nodeId);
    if (!node) throw new Error(`Step “${nodeId}” does not exist.`);
    // Imported graphs can bypass validation. An annotation never executes or
    // acts as a bridge to downstream steps, even if it has malformed connections.
    if (node.data.kind === 'note' || node.data.kind === 'frame') return;
    if (state.active.has(nodeId)) {
      const message = 'Circular connections are not supported. Use a Repeat step instead.';
      log(nodeId, 'error', message);
      throw new Error(message);
    }
    state.steps += 1;
    if (state.steps > maxSteps) {
      const message = `Execution stopped after ${maxSteps} steps. Check for cycles or excessive loops.`;
      log(nodeId, 'error', message);
      throw new Error(message);
    }
    state.active.add(nodeId);
    try {
      const config = node.data.config;
      // Data belongs to this path, never the shared runtime (runs may overlap).
      let output = input;
      let requestError: string | undefined;
      let selectedHandle: string | undefined;
      let loopIterations = 0;
      // A form popover closed without submitting ends this path without data.
      let dismissed = false;
      // Captured form data or event detail, formatted as the next step receives it, for the log.
      let capturedData: string | undefined;
      // Replaces the generic completion message for steps that report their own result.
      let resultMessage: string | undefined;
      log(nodeId, 'running', 'Running step');
      try {
        switch (node.data.kind) {
          case 'transform':
            output = transformTools.apply(input, config);
            break;
          case 'cookie': {
            const cookie = buildCookie({
              ...config,
              cookieName:
                typeof config.cookieName === 'string'
                  ? dataTools.interpolate(config.cookieName, input, undefined, 'cookie name')
                  : config.cookieName,
              cookieValue:
                typeof config.cookieValue === 'string'
                  ? dataTools.interpolate(config.cookieValue, input)
                  : config.cookieValue,
            });
            try {
              doc.cookie = cookie + (win.location.protocol === 'https:' ? '; Secure' : '');
              const pair = cookie.split(';', 1)[0];
              if (!doc.cookie.split(';').some((entry) => entry.trim() === pair)) throw new Error();
            } catch {
              throw new Error(
                'The browser could not save this cookie. Check the website’s cookie settings.',
              );
            }
            break;
          }
          case 'track-event':
            state.analytics.custom(
              node,
              dataTools.requestTemplate(config.analyticsPayload ?? '', input, true),
            );
            break;
          case 'trigger':
            // Custom event triggers pass the event's detail to the next step as incoming data.
            if (input.exists) capturedData = loggedData(input.value);
            break;
          case 'delay': {
            const duration = config.duration ?? 1000;
            if (!Number.isFinite(duration) || duration < 0 || duration > 86400000)
              throw new Error('Delay must be between 0 and 86,400,000 milliseconds.');
            await wait(duration);
            break;
          }
          case 'http': {
            dataTools.validateRequest(config);
            if (!fetcher) throw new Error('This browser does not support fetch.');
            if (!config.url?.trim()) throw new Error('Enter a request URL.');
            const requestUrl = dataTools.requestTemplate(config.url, input);
            if (!requestUrl.trim()) throw new Error('Enter a request URL.');
            const url = new URL(requestUrl, context.baseUrl);
            if (!['http:', 'https:'].includes(url.protocol))
              throw new Error('Requests require an HTTP or HTTPS URL.');
            const headers = config.headers?.trim()
              ? (JSON.parse(dataTools.requestTemplate(config.headers, input, true)) as Record<
                  string,
                  string
                >)
              : {};
            if (
              !headers ||
              typeof headers !== 'object' ||
              Array.isArray(headers) ||
              Object.values(headers).some((value) => typeof value !== 'string')
            ) {
              throw new Error('Request headers must be a JSON object with string values.');
            }
            const method = (config.method ?? 'GET').toUpperCase();
            const requestBody =
              method === 'GET' || method === 'HEAD' || !config.body
                ? undefined
                : dataTools.requestTemplate(config.body, input, true);
            let body: string;
            try {
              const response = await fetcher(url.href, {
                method,
                headers,
                signal,
                ...(requestBody === undefined ? {} : { body: requestBody }),
              });
              if (!response.ok) {
                requestError = `Request failed: HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''}.`;
                output = {
                  exists: true,
                  value: { error: { message: requestError, code: response.status } },
                };
                break;
              }
              body = await response.text();
            } catch (error) {
              aborted();
              requestError = error instanceof Error ? error.message : String(error);
              output = {
                exists: true,
                value: { error: { message: requestError, code: 'NETWORK_ERROR' } },
              };
              break;
            }
            output = dataTools.parseResponse(body);
            break;
          }
          case 'dom': {
            for (const config of node.data.config.changes ?? [node.data.config]) {
              const value = dataTools.elementValue(config, input);
              const selector = dataTools.interpolate(config.selector ?? '', input, undefined, true);
              const attribute =
                config.action === 'attribute'
                  ? dataTools.interpolate(config.attribute ?? '', input, undefined, true)
                  : undefined;
              const imageAlt =
                config.action === 'replace-image' && config.imageAlt !== undefined
                  ? dataTools.interpolate(config.imageAlt, input)
                  : undefined;
              const targets = selectorElements(selector);
              if (
                config.action === 'replace-image' &&
                targets.some((element) => element.localName !== 'img')
              )
                throw new Error('Replace image requires an img element.');
              for (const element of targets)
                applyPageChange(element, { ...config, selector, value, attribute, imageAlt });
            }
            break;
          }
          case 'experiment': {
            const variant = experimentTools.assign(nodeId, config, win);
            selectedHandle = variant;
            experimentAnalytics.track(
              nodeId,
              experimentTools.resolveAnalytics(config, workflow.analytics),
              variant,
            );
            break;
          }
          case 'fork':
            selectedHandle = matchesCondition(
              config,
              { ...context, data: input },
              { getDateRange, getTimeRange, getWeekdays, dataTools },
            )
              ? 'true'
              : 'false';
            break;
          case 'loop':
            loopIterations = config.iterations ?? 3;
            if (!Number.isInteger(loopIterations) || loopIterations < 1 || loopIterations > 1000)
              throw new Error('Repeat count must be an integer from 1 to 1,000.');
            break;
          case 'popover': {
            const submission = showPopover(node, context, createPopoverElements, placePopover);
            if (!submission) break;
            // Like an HTTP response, the submitted fields become this step's output.
            log(nodeId, 'running', 'Waiting for the form to be submitted');
            const result = await submission;
            aborted();
            if (result.submitted) {
              output = { exists: true, value: result.value };
              capturedData = loggedData(result.value);
            } else dismissed = true;
            break;
          }
          case 'tour': {
            // Incoming data passes through; the path continues once the tour ends either way.
            const tour = await runTour(node, context, {
              showPopover,
              createPopoverElements,
              placePopover,
            });
            aborted();
            if (tour.outcome === 'replaced') {
              // Like a replaced form popover, the superseded path ends here.
              dismissed = true;
              resultMessage = 'Tour was shown again before it ended';
            } else
              resultMessage =
                tour.outcome === 'completed'
                  ? `Tour completed after ${tour.total} ${tour.total === 1 ? 'step' : 'steps'}`
                  : `Tour closed at step ${tour.step} of ${tour.total}`;
            break;
          }
          default:
            throw new Error(`Unknown step type: ${String(node.data.kind)}.`);
        }
        aborted();
        log(
          nodeId,
          requestError !== undefined ? 'error' : 'success',
          requestError ??
            resultMessage ??
            (selectedHandle
              ? node.data.kind === 'experiment'
                ? `Experiment assigned variant ${selectedHandle.toUpperCase()}`
                : `Condition is ${selectedHandle}`
              : loopIterations
                ? `Repeating ${loopIterations} times`
                : dismissed
                  ? 'Popover closed before the form was submitted'
                  : capturedData !== undefined
                    ? node.data.kind === 'trigger'
                      ? 'Event received. Its detail is passed to the next step:'
                      : 'Form submission captured. The form was not sent; this data is passed to the next step:'
                    : 'Step completed'),
          capturedData,
        );
      } catch (error) {
        if (!signal.aborted)
          log(nodeId, 'error', error instanceof Error ? error.message : String(error));
        throw error;
      }
      if (dismissed) return;
      if (requestError !== undefined) state.hadError = true;
      if (!loopIterations && node.data.kind !== 'trigger' && requestError === undefined)
        state.analytics.step(node, selectedHandle);
      if (loopIterations) {
        for (let index = 0; index < loopIterations; index += 1) {
          aborted();
          await next(nodeId, state, output, 'body');
        }
        if (!state.hadError) state.analytics.step(node);
        await next(nodeId, state, output, 'done');
      } else {
        await next(nodeId, state, output, selectedHandle);
      }
    } finally {
      state.active.delete(nodeId);
    }
  }

  async function run(
    triggerId?: string,
    input: DataSelection = { exists: false, value: undefined },
  ): Promise<void> {
    if (context.destroyed) return;
    const triggers = triggerId
      ? [nodes.get(triggerId)]
      : workflow.nodes.filter((node) => node.data.kind === 'trigger');
    if (!triggers.length) throw new Error('Add a trigger to run this workflow.');
    try {
      for (const trigger of triggers) {
        if (trigger?.data.kind !== 'trigger')
          throw new Error('Choose a valid trigger to run this workflow.');
        aborted();
        const state: RunState = {
          steps: 0,
          active: new Set(),
          hadError: false,
          analytics: workflowAnalytics.begin(trigger.id),
        };
        await execute(trigger.id, state, input);
        aborted();
        if (!state.hadError) state.analytics.complete();
      }
    } catch (error) {
      if (!signal.aborted) throw error;
    }
  }

  return run;
}
