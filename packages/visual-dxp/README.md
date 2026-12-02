# Visual DXP

A Next.js App Router application and embeddable React 19 workflow editor powered by React Flow. Build website experiences visually, pick elements inside an iframe, test the journey, and export a standalone JavaScript file.

## First workflow and interactive tutorial

Fresh sessions start with an empty canvas named **Untitled workflow** (localized in the demo), with no website target. Valid saved workflows still take precedence over an explicit `initialWorkflow`; missing or invalid saved data falls back to that input, then to the blank default. Existing Welcome Journey workflows are never migrated or cleared. Welcome Journey remains in Presets.

In the demo, the tutorial starts on page load unless it was completed or dismissed. Open **Canvas Help → Start interactive tutorial** to resume or replay it. The introduction and workflow naming are separate steps; any nonempty name different from the default is accepted. The optional guide uses the real editor to build **page load → 1000 ms delay → Popover**, retaining the catalog's default HTML. It tests on `/demo-site.html`, confirms the actual preview run, then introduces AI chat, Canvas Help, export and Presets. No API credentials, AI request, download, website installation or preset application is required.

Tutorial guidance uses floating popovers anchored to highlighted controls, with a bottom-right fallback when no control is available. Placement shares the workflow runtime’s positioning logic and follows scrolling and resizing.

Exit keeps your work. An active tutorial resumes automatically after reload, with a recovery choice if the associated workflow has changed. Completed tutorials and tutorials closed with Exit or Cancel stay closed until you launch them again. Progress is stored separately at `visual-dxp-workflow-v1:tutorial:v1`; recovery checks the associated workflow and required node IDs. Starting on a nonempty canvas or replaying asks before resetting it and offers JSON export first. Reset is undoable; cancel leaves the workflow intact. Storage failures leave the guide usable in memory.

Embedded builders do not enable the tutorial by default. Opt in with `tutorial={{ websiteUrl: '/demo-site.html' }}` and serve the bundled practice page at that path. Without application header controls, the guide offers a workflow-name field and a Test workflow action. AI and Presets steps appear only when those editor capabilities are supplied; export discovery needs the optional `tutorial.host` adapter. Hosts can provide `storageKey` for a distinct progress scope; otherwise the key derives from `persistenceKey`, or progress stays in memory when neither is supplied. Host controls use `data-tutorial="name"`, `"test"`, and `"export"` for highlights; the host adapter supplies a shared DOM `root` and its export dialog container so guidance stays within its focus context.

Connect nodes by dragging from an output socket to an input socket. Back revisits tutorial guidance without undoing edits.

## Common DXP presets

Import `commonDXPPresets` from `visual-dxp` and pass it as `<VisualDXPBuilder presets={commonDXPPresets} />` to enable Blank followed by sixteen editable examples, ordered from basic help to segmented onboarding. The demo opts in explicitly; builders without presets still have no Presets tab. See the [preset reference and setup guide](docs/common-dxp-presets.md) for every scenario, selectors, HTTP placeholders, CSS, and runtime limits.

## Run the demo

Requires Node.js 22.12+ (tested with Node.js 24) and pnpm 10.26 or a later 10.x
release (`engines` and `devEngines` in `package.json`). pnpm 10.26 is the first release
that understands every setting in `pnpm-workspace.yaml`, including `allowBuilds`. pnpm 11 and
later are rejected: they regenerate `pnpm-lock.yaml` differently, and some of their releases
silently skip the `minimumReleaseAge` policy.

```sh
pnpm install
cp .env.example .env.local
# Optional: set OPENAI_API_KEY for development, or configure a provider in AI Settings.
pnpm run dev
```

Open http://localhost:3000 (the default `PREVIEW_EDITOR_ORIGIN`). The page, AI API, and public preview proxy run in the same Next.js process; no sibling backend process is needed. The included demo website supports the element picker and live workflow testing without additional setup. The demo saves workflow changes and activity history in local browser storage and restores them when the page reloads. Its Activity tab starts empty until you make changes.

Dependency installation is configured in `pnpm-workspace.yaml`: newly resolved
versions must be at least 24 hours old, and dependency install scripts are blocked.
The esbuild and fsevents install scripts are explicitly denied. esbuild uses its
packaged platform binary; fsevents is an optional macOS file-watching dependency. Any new dependency build script causes
installation to fail until its policy is reviewed. Keep approvals narrow and
version-specific if a dependency later requires a build. This repository's own
`predev`, `prebuild`, `prebuild:lib`, and `pretest` hooks remain enabled, so the
bridge builds automatically. Use pnpm for installs and commit `pnpm-lock.yaml`;
the release delay applies to resolution, not a fresh review of existing lockfile entries.

```sh
pnpm test             # Frontend, integrated backend, and mocked Route Handler tests
pnpm run typecheck    # App, server, library, and test types
pnpm run build        # Production Next.js application (.next/)
pnpm start            # Serve the production application on port 3000
pnpm run build:lib    # Reusable dist/ library with declarations and public assets
node tests/export-library.mjs # Execute targeting tests against both built library bundles
pnpm run lint         # Check Biome lint rules
pnpm run lint:fix     # Apply safe lint fixes
pnpm run format       # Format supported files with Biome
pnpm run format:check # Check formatting without changing files
pnpm run check        # Check lint rules, formatting, and import organization
pnpm run check:fix    # Apply safe lint fixes, formatting, and import organization
```

[Biome](https://biomejs.dev/) handles linting and formatting, configured in `biome.json`.
Generated output, dependencies, and `pnpm-lock.yaml` are excluded.

## Pull request validation

The GitHub Actions workflow in `.github/workflows/ci.yml` runs on every pull request,
pushes to `main`, merge queues, and manual dispatches. It uses Node.js 24 and `pnpm install --frozen-lockfile`
with the committed lockfile. Four jobs validate:

- Biome lint, formatting, and import organization, then generated Next.js route types and TypeScript.
- The full Vitest suite (including frontend and mocked backend tests).
- The production Next.js build and HTTP smoke test.
- The reusable library build and ESM/UMD targeting, analytics, and cookie tests.

No provider API keys or repository secrets are required. New commits cancel outdated
runs for the same pull request. To enforce validation before merging, configure the
target branch's GitHub ruleset or branch protection to require **CI passed**. This
aggregate check fails if any validation fails, is cancelled, or is skipped; adding
the workflow alone does not enable branch protection.

## Use in another React project

Build and install this local package from your application (the package is not published to npm):

```sh
# In this repository
pnpm run build:lib
pnpm pack

# In your application, using the archive produced above
pnpm install /absolute/path/to/visual-dxp-0.1.0.tgz
```

React and React DOM 19 are peer dependencies. React Flow and icons are included in the built library.

```tsx
import { useState } from 'react';
import VisualDXPBuilder, { type VisualDXPBuilderApi, type Workflow } from 'visual-dxp';
import 'visual-dxp/styles.css';

const initialWorkflow: Workflow = {
  version: 1,
  name: 'My first experience',
  websiteUrl: '/my-preview-page',
  includeSubpages: false,
  nodes: [
    {
      id: 'visit',
      type: 'workflow',
      position: { x: 100, y: 200 },
      data: {
        kind: 'trigger',
        label: 'Page visited',
        config: { event: 'page-load' },
      },
    },
  ],
  edges: [],
};

export function ExperienceEditor() {
  const [builder, setBuilder] = useState<VisualDXPBuilderApi | null>(null);
  const [workflow, setWorkflow] = useState(initialWorkflow);

  return (
    <>
      <button disabled={!builder} onClick={() => builder?.testWorkflow()}>
        Test workflow
      </button>
      {/* Validate the target before exporting; see URL targeting below. */}
      <span>{workflow.name}</span>
      <div style={{ height: 600 }}>
        <VisualDXPBuilder
          initialWorkflow={initialWorkflow}
          onReady={setBuilder}
          onChange={setWorkflow}
          persistenceKey="my-experience"
        />
      </div>
    </>
  );
}
```

The builder owns the toolbar, canvas, inspector, activity view, footer, element picker, and test preview, including its own `ReactFlowProvider`. The hosting page owns its project header, test button, and export dialog. `src/components/App/App.tsx` demonstrates this split. It accepts `className` and `style`, uses scoped component styles, and does not require a router or backend. Render it on the client in SSR frameworks (for Next.js, use a client component; disable SSR for the editor if your environment requires it).

| Prop                 | Behavior                                                                                                                                                          |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `i18n` | Optional `{ locale, direction, messages }`. The host supplies languages and translations; missing messages fall back to English. See [Internationalization](docs/i18n.md). |
| `presets`            | Optional `readonly WorkflowPreset[]`. A nonempty array enables Presets; omitted or empty hides the tab and panel. |
| `tutorial` | Optional tutorial configuration: a host-served practice `websiteUrl`, optional scoped `storageKey`, and optional host controls. Omitted disables the entry and guide. |
| `initialWorkflow`    | Initial workflow; defaults to a localized, empty workflow with no website URL. Changes after mounting do not replace editor state; use a React `key` to open another workflow.       |
| `onChange`           | Receives the initial or restored workflow and all subsequent edits as a JSON-serializable `Workflow` object. Use it for persistence or your own export dialog.                                                 |
| `onReady`            | Receives a `VisualDXPBuilderApi` with `getWorkflow()`, `configureWebsite(options?)`, `testWorkflow()`, `renameWorkflow(name)`, `fitView()`, and `flushActivity()`. Receives `null` on cleanup; use a stable callback such as a state setter.                                                                                     |
| `persistenceKey`     | Optional localStorage key. A valid saved workflow takes precedence over `initialWorkflow`. Omit to disable browser persistence.                                   |
| `activityStore`      | Optional external activity store. Reads and subscribes to entries and appends new editor actions. Defaults to an empty in-memory store for this builder.         |
| `activityUser`       | Username attached to new activity entries; defaults to `"You"`. Pass the current user's display name.                                                             |
| `ai`                 | Optional `{ endpoint, showSettings?, headers?, credentials? }` for your chat API. A nonempty endpoint enables the assistant and AI Settings; `showSettings: false` hides only the settings tab. Omit the endpoint to hide both. |
| `className`, `style` | Customize the outer editor container. The parent must provide a height.                                                                                           |

`VisualDXPBuilder` is both the default and a named package export. Import `visual-dxp/styles.css` once in your application; it includes React Flow and all builder, inspector, dialog, picker, and activity styles. The package exposes the same stylesheet through its `style` field and marks CSS as a side effect so bundlers retain the import.

The stylesheet does not download web fonts. The interface uses DM Sans and Manrope when the page provides them and otherwise falls back to system fonts. To match the demo, add this to your document `<head>` (the demo does so in `src/app/layout.tsx`):

```html
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;450;500;550;600;650;700&family=Manrope:wght@400;500;600;650;700;750;800&display=swap" />
```

Load fonts from the document or self-host them rather than with a remote CSS `@import`. When a lazily loaded stylesheet contains an `@import` that fails (offline, firewall, or privacy blocker), browsers report the whole stylesheet as failed, and bundlers such as Turbopack then reject the chunk that imported it.

### Optional workflow presets

Import the public `WorkflowPreset` type from `visual-dxp`. It uses the existing `Workflow` schema:

```ts
interface WorkflowPreset {
  id: string;
  name: string;
  description: string;
  complexity: 'beginner' | 'intermediate' | 'advanced';
  order: number;
  tags?: string[];
  setupInstructions?: string[];
  workflow: Workflow;
}
```

Bundled examples of increasing complexity live in [`src/presets`](src/presets). Start with [Draw attention to newsletter](src/presets/draw-attention-to-newsletter.ts), which connects a page-load trigger to a form-exists condition and an anchored popover, and includes setup notes. See the [common DXP presets reference](docs/common-dxp-presets.md) for all sixteen presets and their required setup.

Pass a bundled preset explicitly from your host:

```tsx
import VisualDXPBuilder, { drawAttentionToNewsletterPreset } from 'visual-dxp';
import 'visual-dxp/styles.css';

export function ExperienceEditor() {
  return <VisualDXPBuilder presets={[drawAttentionToNewsletterPreset]} style={{ height: 600 }} />;
}
```

The builder never loads a collection automatically. Pass `commonDXPPresets` to offer the full bundled collection, or supply your own `WorkflowPreset[]`. Configure the target website and adapt the preset's selectors and content before publishing.

For custom presets, store each definition in its own `.ts` file and check the object with `satisfies WorkflowPreset`. Use fixed node/edge IDs and keep the resulting preset JSON-serializable, without functions or JSX in its data. The bundled definitions use factories and locale messages to produce plain objects; the campaign headline preset also calculates its current UTC week at module load and stores only the resulting date strings.

Choose ascending `order` values from least to most complex; this field determines display order without changing your array. Removing all presets while Presets is active returns to Canvas.

The first bundled preset, `blankPreset`, clears the canvas so you can start from scratch. Add a trigger and steps before previewing or exporting. Applying a nonempty preset validates the workflow structure, graph, and configuration before replacing all nodes and connections. Invalid presets display an error and leave the editor unchanged. The workflow's `name` is updated to the preset workflow's name; the current `websiteUrl` and `includeSubpages` are preserved. Preset data is deep-cloned, editor selections and transient state are cleared, and the applied graph is fitted on Canvas. Application uses the normal commit path: one undoable edit, one activity entry, and the usual `onChange` and optional localStorage persistence. It does not execute the workflow or make network requests. Setup instructions describe any site-specific changes required before testing or publishing.

### Brand colors with theme.css

For the LayerZ theme, pass `className="dxp-theme-layerz"` to `VisualDXPBuilder`. The theme follows the host's CSS `color-scheme` and uses the LayerZ design tokens available in SaaS Cook. For a standalone editor, set `color-scheme: light dark` on the host to let the browser select between the built-in palettes.

Create a `theme.css` file in your application and define the three CSS custom properties below. Setting them on `:root` applies your brand to every builder on the page:

```css
/* theme.css */
:root {
  --dxp-primary: #2457a7;
  --dxp-secondary: #167d8d;
  --dxp-tertiary: #a34b85;
}
```

Import your theme after the package stylesheet in your application's entry point or global stylesheet entry. No color props are needed on `VisualDXPBuilder`:

```tsx
import VisualDXPBuilder from 'visual-dxp';
import 'visual-dxp/styles.css';
import './theme.css';

export function ExperienceEditor() {
  return <VisualDXPBuilder style={{ height: 600 }} />;
}
```

| CSS custom property | Default | Applies to |
| --- | --- | --- |
| `--dxp-primary` | `#247252` | Editor actions, focus, and surface tints |
| `--dxp-secondary` | `#648bc4` | Supporting activity avatar accents |
| `--dxp-tertiary` | `#9d80c5` | Additional activity avatar accents |

Values can be any valid CSS color, including references to your existing design tokens such as `var(--brand-primary)`. Omit a property to use its inherited value or the default above. The package already includes its derived theme styles; only your application's `theme.css` needs customization.

To give part of your application a different palette, add a wrapper class to the same `theme.css`:

```css
.campaign-theme {
  --dxp-primary: #a32a56;
  --dxp-secondary: #a16616;
  --dxp-tertiary: #6b4ba8;
}
```

```tsx
<div className="campaign-theme" style={{ height: 600 }}>
  <VisualDXPBuilder />
</div>
```

Builders inherit the closest theme, including their dialogs and picker. Changing the CSS variables or wrapper class updates the colors without resetting the workflow. Node library icons, node cards, connection handles, notes, and frames retain their original colors regardless of the brand palette.

The palette derives hover colors, borders, backgrounds, shadows, and canvas colors with CSS `color-mix()`. Use brand colors with sufficient contrast for text on light surfaces. Solid primary buttons use white text by default; set `--dxp-on-primary` in your `theme.css` when your primary color needs a different foreground. Status indicators retain semantic success/warning/error colors. User-authored note colors, popover content, and preview websites remain part of the workflow rather than the editor theme.

Call `builder.testWorkflow()` from your own button to open the built-in preview. Use `exportWorkflow(workflow)` to generate JavaScript in your host. For JSON, call `validateExportTarget(workflow)` first, then serialize the workflow with its returned absolute URL and `includeSubpages: workflow.includeSubpages ?? false`. Export UI and the `onExport` callback now belong to the demo `App`, not `VisualDXPBuilder`. `renameWorkflow(name)` participates in undo/redo and activity; `flushActivity()` publishes pending edits when a host input loses focus.

The default workflow has no website target. The demo tutorial uses `/demo-site.html`; to offer it in another application, copy `dist/demo-site.html` to the application's public assets and opt into the tutorial. Otherwise configure your own target through the editor or `initialWorkflow.websiteUrl`.

## URL targeting and export requirements

The **Target website** dialog controls where the exported experience runs. **Include subpages** is unchecked by default. Its effective scope preview shows the normalized target and whether descendants are included:

| Target | Include subpages | Where the script runs |
| --- | --- | --- |
| `https://example.com` | Off | Homepage only |
| `https://example.com` | On | Homepage and all paths on that origin |
| `https://example.com/products` | Off | `/products` only |
| `https://example.com/products` | On | `/products`, `/products/item`, and deeper descendants; never `/products-sale` or unrelated paths |

Targeting uses parsed URLs and path-segment boundaries. The protocol, hostname, and effective port must match: subdomains, different ports, and HTTP versus HTTPS are separate origins. Standard URL parsing normalizes hostname case, default ports, and dot segments. Paths remain case-sensitive; percent-encoded path characters are not decoded for matching (an encoded slash is not a descendant boundary). All trailing slashes are ignored, so `/products`, `/products/`, and `/products///` have the same scope. Query parameters and fragments are ignored on both the target and the executing page. URL-parameter condition nodes can still distinguish query values within that scope.

Relative preview URLs remain supported, including `/products`, `./products`, and `products.html`; preview keeps the entered URL and its normal iframe resolution. **For production export**, relative targets resolve from the editor origin's root, regardless of the editor route or any HTML `<base>` tag. Both the demo app's JSON export and generated JavaScript embed the normalized absolute target. A script exported for `https://editor.example/products` stays restricted to that origin even when loaded elsewhere. Enter an absolute URL when targeting a separate production website.

The generated standalone JavaScript reads the actual page's `window.location.href` before replacing an existing `window.visualDXP`, creating a runtime, registering listeners, starting timers, or running actions. On a nonmatching page it exits without side effects. The URL configuration and self-contained matching function are embedded; the editor is not required. This check happens when the script loads; it does not monitor client-side SPA navigation. The low-level `createRuntime`/`executeWorkflow` API remains usable for explicit preview/test execution without the production target gate.

**Export workflow**, **Copy**, and **Download** require a nonempty HTTP(S) target URL, without embedded credentials, that is not the built-in demo. `/demo-site.html` is for preview only, including equivalent relative paths and same-editor-origin absolute URLs with queries, fragments, or trailing slashes. An external site's `demo-site.html` or a different path with that filename is allowed. Invalid export targets reopen the builder's existing configuration dialog. Saving a valid target returns to the export dialog; cancellation discards the draft and never exports. JavaScript also requires a valid executable graph. JSON retains the existing ability to export an incomplete graph once its target is configured.

`exportWorkflow(workflow, { baseUrl? })` enforces the same target eligibility for direct callers. `baseUrl` defaults to the browser's editor origin; outside a browser, pass the editor's URL/origin to resolve relative targets and identify same-origin absolute demo URLs. Without a base, Node callers must supply an absolute production URL. `validateWorkflow(workflow)` checks editable graph configuration and deliberately does not block building or testing on the demo.

Workflow schema version 1 remains compatible. `includeSubpages` is an optional boolean in the public TypeScript types so older workflows still load; missing values mean `false`. The builder, restored/imported workflows, AI request parsers, and exports default it to false. Both frontend and server AI parsers validate and preserve the field, and response operations preserve it. Changes use the existing save/restore, undo/redo, and activity history paths.

Hosts can reuse the configuration dialog with `builder.configureWebsite({ requireExportable: true, onSave: (workflow) => { /* reopen export UI */ } })`. The callback runs only after a valid save, never on cancellation. `builder.getWorkflow()` returns a copy of the latest committed workflow so action handlers can recheck `validateExportTarget` or `exportWorkflow` without relying on possibly stale host UI state.

## Nodes and execution

| Node           | Configuration and behavior                                                                                                                                                       |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Trigger        | Page ready, click, hover, submit, input change, element zoom-in, element swipe, exit intention, rage clicking, inactivity, scroll thrashing, scroll down threshold, or a website-defined custom event. Element events use delegated listeners. |
| HTTP request   | HTTP method, URL, JSON headers, and raw request body. Outputs the complete parsed JSON response or text. Failed requests pass error data downstream and continue the run. The target API must allow the site's origin through CORS.                |
| Data Transform | Selects a field using a nested data path, then applies an ordered list of text transformations or typed fallbacks. Outputs the selected result downstream. |
| Customize Page | Edit multiple elements in one page editor session. Review the saved changes in the inspector, then apply them together when the step runs. Supports text/HTML, links, images and alt text, classes, visibility, attributes, and incoming variables. |
| Set cookie     | Creates or updates a cookie on the current website using a name, value, and session or persistent expiration. The next step runs after the value can be read back. |
| Delay          | Wait 0–86,400,000 milliseconds.                                                                                                                                                  |
| Condition      | Tests incoming data, element existence, device, language, referrer, date ranges, time of day, URL parameters, or cookies (including local and session storage). The upper `true` output runs on a match; otherwise the lower `false` output runs.                                                          |
| Loop           | Executes the complete `body` path 1–1,000 times, then executes the `done` path once. Do not connect the body back to the loop; graph cycles are rejected.                        |
| Popover        | Author-provided HTML or a sandboxed iframe, 240–960px wide, placed at screen center, any corner, or beneath a picked anchor. Anchored popovers reposition on scrolling/resizing. HTML containing a `<form>` waits for its submission and outputs the submitted fields (see [Popover forms](#popover-forms)). |
| Tour           | An ordered list of steps, each one a Popover with the same content, placement, width and animation settings. One step is shown at a time with its progress and **Previous**, **Next** and **Done** buttons (labels are configurable). The next node runs only once the visitor finishes or closes the tour; incoming data passes through unchanged (see [Tours](#tours)). |
| Note           | Editable canvas text with bold, italic, and strikethrough formatting, preset or custom background colors, and a transparent option. Notes have no connections and do not run. |

Connections from a step execute in order. HTTP requests output their response body as incoming data for downstream nodes, including Conditions. Data Transform outputs its selected and transformed value, a Popover containing a form outputs its submitted fields, and a custom event Trigger outputs the event's `detail`; other nodes preserve their incoming data. Each outgoing path receives the same input independently; requests on one path do not overwrite sibling paths or concurrent runs. Repeat sends its incoming data to each body iteration and its Done branch. Conditions do not evaluate JavaScript expressions. An execution limit protects against excessive loops.

Select a node to see its setup guidance and **Outputs** in the step details panel. Outputs explain when the next step runs: **Next** for triggers and actions, **Data** for HTTP responses, Data Transform results, popover forms, and custom event details, **True**/**False** for conditions, and **Body**/**Done** for loops. Notes and frames show that they have no outputs. Trigger choices also include event-specific hints, and condition descriptions explain what each check matches. A trigger whose required parameter is empty (the target element of an element event, or a custom event's name) shows **Missing parameters** on its card instead of Configured or Completed; hover the status to see what to fill in.

Connections carry data unchanged. Add **Data Transform** (`kind: 'transform'`) between steps to select a field or change its value. Its `dataPath` uses properties and zero-based array indexes, such as `user.name`, `data.items[0].price`, or `[0].name`. An empty path selects the whole input. Quoted keys and wildcards are unsupported. An empty `transformations` list performs extraction only.

```json
{
  "dataPath": "user.name",
  "transformations": [
    { "type": "fallback", "value": "Guest" },
    { "type": "trim" },
    { "type": "capitalize" },
    { "type": "prefix", "value": "Hello " }
  ]
}
```

Transformations run from top to bottom, in the order shown in the inspector. Reorder them with the up/down controls. Supported operations are `capitalize` (first character uppercase, remaining text lowercase), `lowercase`, `uppercase`, `title-case` (each word starts uppercase), `trim`, `prefix`/`suffix` (string `value`), `replace` (nonempty literal `find` and `replacement`, replacing every exact occurrence), and `fallback` (a JSON `value`). Only fallback accepts arbitrary JSON values. Text operations reject numbers, booleans, arrays, objects, missing data, and null with a validation error; they never coerce the input into text. Place fallback before text operations when fields may be missing or null. Fallback leaves empty strings, false, and zero unchanged.

Extraction preserves the actual value and its missingness: a missing field or undefined value is missing, explicit null remains null, and an empty string remains `""`. The node outputs that result for all downstream steps, including conditions, element variables, and HTTP templates. Sibling paths and overlapping invocations remain independent.

HTTP URLs, headers, and request bodies accept incoming data templates: `{{name}}`, `{{user.name}}`, or array paths such as `{{items[0].id}}`. For example, connect a request returning `{ "user": { "id": 42, "name": "Ada" } }` to a POST request with URL `/api/users/{{user.id}}` and body `{ "name": "{{user.name}}", "id": {{user.id}} }`. It sends `/api/users/42` with `{ "name": "Ada", "id": 42 }`, then passes its own response to the next node. Paths refer to the previous node's output after any preceding Data Transform. Surrounding whitespace inside braces is allowed.

URLs and plain-text bodies insert strings directly and serialize other values as JSON. URL values are substituted before normal URL parsing and HTTP(S) validation; supply percent-encoded values when they must remain a single URL component. JSON object/array bodies escape substitutions inside quoted strings and retain native JSON types for unquoted placeholders. A body containing only `{{payload}}` sends that value as text or JSON. Substitution happens once; braces inside incoming values remain literal. Missing variables and malformed paths stop execution before the request is sent. GET and HEAD ignore body templates. Headers remain a JSON object with string values and support variables in names and values, for example `{ "Authorization": "Bearer {{token}}", "X-User-Id": "{{user.id}}" }`. Keep header placeholders inside quoted strings. Substitutions are JSON-escaped so quotes and backslashes in incoming values are preserved; non-string values become JSON text. Header variables are resolved for every HTTP method, including GET and HEAD.

Successful HTTP responses parse valid JSON into native values and otherwise preserve the complete body as text. Failed requests continue with `{ "error": { "message": "Request failed: HTTP 503 Unavailable.", "code": 503 } }`; network/body-read failures use `"NETWORK_ERROR"`. Select `error.code` or `error.message` with Data Transform before a condition to handle failures. The execution log still records the request error. Cancellation stops the workflow.

In Edit page, text, HTML, class, and attribute actions accept content; advanced controls expose the action and value directly. Combine text and variables, for example `Hello {{name}}`, `{{user.name}}`, or `{{items[0].price}}`. Variables resolve within the incoming data; `{{$}}` uses the entire input, including a primitive. Selectors also support variables for all actions (including Hide/Show), and the attribute action supports them in its attribute name. Input sockets use the data color when they receive data from a connected source; output sockets use it when their node produces or forwards data. This includes both outputs of conditions and repeat steps. There is no separate toggle. Data badges describe the connected path independently of variables: HTTP requests, Data Transform nodes, and Popovers whose HTML contains a `<form>` show **Produces data**; other nodes with data arriving from either source show **Forwards data** when connected to another executable step, or **Receives data** at the end of the path. Data is traced through intermediate steps, including delays and conditions. Nodes without an upstream data source show no data badge.

### Tours

A Tour node holds all of its steps; they are not separate nodes on the canvas. Select the node and choose **Edit tour** to open the same fullscreen editor used for popovers. The side panel lists the steps, where you can add, reorder and delete them (a tour keeps at least one), and edits the selected step with the Popover settings: HTML or an embedded website, position or anchor element (**Select on website** picks it for that step), animation and width. The website preview opens at the selected step, and its buttons move through the tour. **Button labels** sets the text visitors see; empty labels use Next, Previous and Done. Nothing is written to the workflow until **Save changes**, and the whole edit is one undo step.

At runtime the first step appears when the tour node runs. The first step has no **Previous** button and the last one shows **Done** instead of **Next**. After a visitor navigates, keyboard focus moves to the new step's primary button. When an anchored step's element is not fully visible, the page scrolls to center it (instantly for visitors who prefer reduced motion), and the step follows its element during the scroll. Standalone Popover nodes never scroll the page. Every step replaces the one before, so only one is visible at a time. The workflow waits at the node and continues to downstream steps once the visitor selects **Done** or closes any step with its close button. The execution log reports which of the two happened and at which step. If the same tour is shown again by a newer run, or the workflow stops, the earlier run ends there without running downstream steps, like a form popover. A step that cannot be shown (for example, its anchor element is missing) fails the node with the Popover error. Tour steps do not collect form data: submitting a form inside a step is never sent and simply advances the tour. Tour markup can be styled through `[data-visual-dxp-popover="NODE_ID"]`, with buttons identified by `[data-visual-dxp-action="previous|next|done"]`.

The [Guided website tour](src/presets/guided-website-tour.ts) preset shows a five-step tour once per browser, scrolling down to the newsletter form for its fourth step,, whether the visitor finishes or closes it.

The AI assistant keeps tours intact and can connect, move, relabel or remove them, but it does not create tours or edit their steps.

### Popover forms

When a Popover's HTML contains a `<form>` element, the node becomes a data producer, like an HTTP request. The canvas shows **Produces data**, the inspector shows a **Data** output, and the popover editor confirms that a form was detected. Detection ignores markup inside comments, `<script>`, `<style>`, `<textarea>`, and `<template>`; iframe popovers are never inspected.

At runtime the workflow waits at the popover until the visitor submits the form. Native submission is always prevented, so the page never navigates and the form's `action` is never contacted. The submitted fields become the step's output, keyed by field name, for example `{ "email": "ada@example.com", "topics": ["news", "offers"], "plan": "pro" }`. The values follow the browser's own form data rules: native validation such as `required` still runs first, unchecked boxes and disabled fields are omitted, the clicked submit button's `name`/`value` is included, repeated names become arrays, and file inputs contribute the file name. The popover then closes and downstream steps run with that data, for example an HTTP request with the body `{"email": {{email}}}`. In **Test workflow**, the execution log shows the capture and the exact data passed to the next step as formatted JSON (very large values are shortened in the log only). Previews allow form events so the capture works, but the preview bridge cancels every native submission, so neither popover forms nor the website's own forms are ever sent from a preview. If the visitor closes the popover without submitting, or the same popover is shown again, the waiting path stops without running downstream steps. Popovers without a form still continue immediately and forward incoming data unchanged.

For images, choose **Replace image**, target an `<img>` using the picker or a CSS selector, and enter an HTTP(S) or relative **Image URL**. URLs and optional **Alt text** support incoming variables such as `{{product.imageUrl}}`. Leaving alt text blank in the inspector preserves the existing description. Full HTTP(S) URLs show an inline preview; relative URLs and variables resolve on the target website. The action keeps the image element, classes, styles, and dimension attributes, and clears its `srcset`/`sizes` plus `srcset` on parent `<picture>` sources so responsive variants do not override the replacement. All matched targets must be images; CSS background images are not supported. In workflow configuration, omit `imageAlt` to preserve alt text or set it to an empty string to clear it.

Substitution runs once, without evaluating JavaScript or expanding braces inside returned data. Missing/null content variables become empty text; false and zero remain visible. Missing/null selector or attribute-name variables stop the step with an error. The HTML action interprets the interpolated content as HTML. See [the variable-interpolation decision](docs/decisions/0001-element-template-variables.md).

Empty paths select the whole value. Paths support properties and zero-based array indexes, such as `user.name`, `data.items[0].price`, or `[0].name`. Quoted keys and wildcards are unsupported. Missing paths remain distinct from explicit `null`. Exists includes null; Is null and Is not null require a resolved path. Other operators report missing data as an error. Comparisons use the actual value's type, with numeric ordering, exact text, JSON equality, containment, and regular expressions supported by the existing condition operators.

For example, connect **HTTP request → Data Transform → Condition → Customize Page**. If the response is `{ "user": { "name": "Ada" } }`, set Data Transform's path to `user.name`, choose **Exists** on the condition, and connect its True output to Customize Page with content `{{$}}`. Both the condition and element receive `Ada`.

After a test run, the Data Transform inspector shows incoming samples and the selected/transformed output for each incoming connection. Missing data, explicit null, empty strings, incompatible values, and unavailable samples are distinct. Samples are temporary, limited to 32,768 serialized characters per connection, and never saved or exported. Editing a transform retains its incoming samples while clearing downstream samples. Other node edits, undo/redo, and new tests clear samples. The built-in demo and sites using the current `installPreviewBridge` support samples; older external bridges may provide logs only.

Workflows use explicit Data Transform nodes and element templates throughout the editor, runtime, and export. The app has not shipped to production, so legacy connection mappings and node selection fields have no compatibility or automatic migration layer. See [ADR 0002](docs/decisions/0002-data-transform-nodes.md).

**Set cookie** (`kind: 'cookie'`) uses `cookieName`, `cookieValue`, and `cookieDays`. Both the name and value support incoming-data variables: `{{name}}`, nested paths such as `{{user.id}}`, array indexes such as `{{items[0].label}}`, and `{{$}}` for the whole input. Mix variables with literal text, for example `{ "cookieName": "audience_{{user.id}}", "cookieValue": "{{user.segment}}", "cookieDays": 30 }`. A preceding Data Transform can select or transform the input. Substitution happens once; strings, numbers, and booleans become text, and arrays/objects become JSON. Missing or null name variables stop the step; missing or null value variables become empty text. The resolved name must be nonempty and contain no spaces or cookie separators; the value may be empty. Incoming data passes downstream unchanged.

`cookieDays` is a whole number from 0 to 400: zero or omitted uses a browser-session cookie, and a positive value sets `Max-Age` to that many days from execution. The inspector offers **Browser session** or **After a number of days**. For example, `{ "cookieName": "audience", "cookieValue": "returning", "cookieDays": 30 }` stores a value that a later Cookies condition can match with `conditionKey: 'audience'` and `conditionValue: 'returning'`.

Cookie names and values are percent-encoded, with a 4,096-byte limit including settings. Writes use the current host, `Path=/`, `SameSite=Lax`, and `Secure` on HTTPS. Exported scripts write to the target page, where cookies remain after the runtime stops. Sandboxed previews cannot use real cookies, so preview writes go to an in-memory store for the previewed page, which cookie conditions also read; it is cleared whenever the workflow runs or restarts. If the browser rejects the write or the value cannot be read back, the node reports an error and stops that execution. Browser cookie settings and expiration limits still apply, and HttpOnly cookies require a server. See the [document.cookie reference](https://developer.mozilla.org/en-US/docs/Web/API/Document/cookie) for browser behavior.

Choose **Trigger → Start when → An element is zoomed into** and pick a **Target element** to detect zoom-in gestures over that element or its descendants (`event: 'zoom-in'`, `selector: '#product-image'`). Outward two-finger pinches and Safari scale gestures fire after a small 5% movement threshold; Ctrl+wheel zoom-in (including trackpad pinch where the browser emits it) fires once per wheel burst, rearming after a 300 ms pause. Pinches use their starting midpoint to identify the target. Native visual viewport scale changes can also complete an active pinch. Each gesture fires at most once, ordinary scrolling and zoom-out gestures are ignored, and dynamic target elements are supported.

Zoom detection observes browser gestures without preventing native zoom. It detects intent even if the host page prevents magnification; keyboard/menu zoom and application-specific zoom buttons or CSS transforms are not detected. Hidden tabs reset gesture tracking, and stopping the runtime removes all gesture and viewport listeners. The same detection runs in preview and exported JavaScript. Browser event behavior is described in the [wheel event](https://developer.mozilla.org/en-US/docs/Web/API/Element/wheel_event), [GestureEvent](https://developer.mozilla.org/en-US/docs/Web/API/GestureEvent), and [VisualViewport.scale](https://developer.mozilla.org/en-US/docs/Web/API/VisualViewport/scale) references.

Choose **Trigger → Start when → An element is swiped** and pick a **Target element** (`event: 'swipe'`, `selector: '#product-image'`). A single finger or pen gesture must start on the target or a descendant and finish at least 50 CSS pixels from its starting point within 1,000 ms. Any direction counts, including diagonals, and the gesture may finish outside the target. It fires once on release. Taps, slow drags, mouse dragging, wheel/trackpad scrolling, pinches, and cancelled gestures do not count. Detection preserves native scrolling; a qualifying touch swipe that also scrolls can count if the browser delivers its completion. Touch and pointer reports of the same contact are deduplicated. Hidden tabs and window blur clear active gestures, and stopping the runtime removes all listeners. Preview, exported JavaScript, JSON, and AI editing support this event. See the [Touch Events](https://developer.mozilla.org/en-US/docs/Web/API/Touch_events) and [Pointer Events](https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events) references for browser delivery details.

Choose **Trigger → Start when → A custom event is dispatched** and enter the **Custom event name** to let the website's own code start the workflow (`event: 'custom-event'`, `customEventName: 'cart:updated'`). Developers dispatch the event with the [CustomEvent](https://developer.mozilla.org/en-US/docs/Web/API/CustomEvent) API:

```js
window.dispatchEvent(new CustomEvent('cart:updated', { detail: { items: 3 } }));
```

The workflow runs each time an event with exactly that name is dispatched. Names are case-sensitive and must match in full: `Cart:Updated`, `cart:update`, and `cart:updated-v2` do not start a `cart:updated` trigger. No target element is needed. The runtime listens on `window` in the capture phase, so events dispatched on `window`, `document`, or any element are detected once per dispatch, whether or not they bubble or a page handler stops their propagation. Only `CustomEvent` instances (including subclasses) count; plain `Event` objects and built-in browser events that share the name, such as a native `click`, are ignored. The name is required. Leading and trailing whitespace is trimmed (the inspector trims it when the field loses focus, and the runtime ignores it in imported or AI-edited JSON); otherwise any string is accepted. Stopping the runtime removes the listener. Preview, exported JavaScript, JSON, and AI editing support this event; in preview, the tested page must dispatch the event itself.

The trigger produces data: the event's `detail` becomes the incoming data of the next steps, like an HTTP response, and the canvas marks the trigger **Produces data**. For the event above, a Customize Page step with the content `{{items}} items in your cart` shows `3 items in your cart`; use `{{$}}` for the whole detail, nested paths such as `{{product.name}}`, or a Data Transform to select a field. An event without a `detail` passes `null`. The detail is copied with `structuredClone` when the event is dispatched, so later changes to the page's object do not affect a run in progress, and each dispatch runs with its own detail. Values that cannot be cloned, such as objects containing functions, are passed unchanged, as is every detail in browsers without `structuredClone` (before 2022). The run log shows the received detail as JSON. Other triggers pass no data. Hosts can also start a trigger with data through the runtime: `runtime.run(triggerId, { exists: true, value: detail })`.

To practice, test a trigger named `demo-custom-event-1` on the bundled demo website (`/demo-site.html`). The page dispatches it on `window` 500 ms after loading, with the payload `{ source: 'demo-site', productId: 'stoneware-vase', price: 38 }` in `detail`, so the next steps can use `{{productId}}` or `{{price}}`. In **Test workflow** the page finishes loading before **Run workflow** starts the runtime, so the demo page dispatches the event again 500 ms after each run or restart begins, and the trigger runs right away. A run started within 500 ms of loading still receives a single dispatch.

Behavioral triggers are available in **Trigger → Start when** and watch the whole page without requiring an element selector:

| Event | Default configuration | Detection and repeat behavior |
| --- | --- | --- |
| `exit-intent` | No additional settings | Mouse exits through the top of the viewport toward browser controls. Fires once per runtime; intended for mouse users. |
| `rage-click` | `rageClickCount: 3`, `rageClickWindow: 1000` (ms), `rageClickRadius: 50` (px) | Rapid primary clicks within the time window and radius of the first click. Keyboard activation is ignored. Resets after each detected group. |
| `inactivity` | `duration: 30000` (ms) | No pointer, keyboard, touch, click, wheel, or scroll activity for the configured duration. Fires once per idle period, then rearms on activity. Hidden tabs pause the timer; returning starts a fresh interval. |
| `scroll-thrashing` | `scrollDirectionChanges: 4`, `scrollThrashWindow: 2000` (ms), `scrollMinDistance: 50` (px) | Rapid page scroll direction reversals within the time window. Movements below the minimum travel do not count as reversals. Resets after each detected group. |
| `scroll-depth` | `scrollThreshold: 75` (%) | Fires once on downward page scrolling at or beyond this percentage of the scrollable distance. 100 means the bottom. Does not fire on startup, upward scrolling, or pages that cannot scroll. |

All behavioral triggers ignore hidden-tab activity. Scroll thrashing and depth use the page scroll position, excluding nested scroll containers. These are browser-event heuristics; programmatic scrolling can also satisfy scroll triggers. `destroy()` removes their listeners and cancels inactivity timers. The editor, preview, exported JavaScript, and AI workflow tools use the same configuration. Counts accept integers from 2–100, time windows 100–60,000 ms, pixel distances 1–1,000 px, inactivity 1,000–86,400,000 ms, and scroll thresholds 1–100%.

Condition configuration uses `conditionType` (omitted in older workflows means `selector`):

| Type | Configuration | Match behavior |
| --- | --- | --- |
| `selector` | `condition`: CSS selector | At least one matching element exists. |
| `device` | `conditionValue`: `desktop` or `mobile` | Browser mobile hints when available; otherwise user agent detection, including touch-enabled iPads. Detection is best effort, independent of viewport width. |
| `language` | `conditionValue`: language tag | Primary browser language, case-insensitive. `en` matches `en-US` and `en-GB`; `en-US` matches only that locale. |
| `referrer` | `conditionValue`: domain, e.g. `example.com` | Exact, case-insensitive hostname equality. Protocol, port, path, query, and fragment are ignored; subdomains remain distinct. Existing HTTP(S) URL values are accepted and only their hostname is used. Missing referrers do not match. |
| `date-range` | `conditionStartDate`, `conditionEndDate`: `YYYY-MM-DD`; `conditionTimeZone`: `local` (default) or `utc` | **Within date range:** the current date in the selected time zone falls between the start and end dates, including both entire days. `local` uses the visitor's local date; `utc` uses the UTC date for all visitors. Both dates must be valid, with the end on or after the start; equal dates match that one day. |
| `time-of-day` | `conditionStartTime`, `conditionEndTime`: 24-hour `HH:MM`; `conditionTimeZone`: `local` (default) or `utc` | **Time of day:** the current time falls within the daily range, including both entire selected minutes. An end earlier than the start crosses midnight. Equal times match only that minute; `00:00`–`23:59` matches the whole day. |
| `query-param` | `conditionKey`, `conditionValue` | Current URL has a parameter with this exact name and decoded value. Any matching repeated value counts. |
| `cookie` | `conditionKey`, `conditionValue` | **Cookies (including local and session storage):** matches if a readable cookie, localStorage entry, or sessionStorage entry has this exact name and value. Cookie names and values are percent-decoded; localStorage and sessionStorage strings are compared as stored. HttpOnly cookies are unavailable. |

Named variables use case-sensitive string equality, including whitespace and empty values. An absent variable never matches an empty expected value. Missing referrers take the `false` path. The combined cookie condition takes `false` only when no source matches; access to each source is independent, so a blocked source does not prevent a match in another. Values are read each time the node runs. Preview uses the embedded page's context; exported scripts use the target page's context.

Example: `{ "conditionType": "query-param", "conditionKey": "utm_source", "conditionValue": "newsletter" }` takes the `true` path on `?utm_source=newsletter`.

Choose **Condition → Condition type → Within date range** to set **Date based on** to **Visitor local date** or **UTC**, then set **Start date** and **End date**. For example, `{ "conditionType": "date-range", "conditionStartDate": "2026-09-01", "conditionEndDate": "2026-09-30", "conditionTimeZone": "utc" }` takes the `true` path throughout September 2026 in UTC. Omitting `conditionTimeZone` preserves the visitor-local behavior of existing workflows. The date is checked whenever the node runs; this condition does not schedule or start a workflow by itself.

Choose **Condition → Condition type → Time of day** to set **Time based on** to **Visitor local time** or **UTC**, then choose **Start time** and **End time**. For example, `{ "conditionType": "time-of-day", "conditionStartTime": "22:00", "conditionEndTime": "06:00", "conditionTimeZone": "utc" }` matches from 22:00 through 06:00:59.999 UTC, crossing midnight. Both times are required in `00:00`–`23:59` format. The visitor's local clock is used when `conditionTimeZone` is omitted. The time is checked each time the node runs; the condition does not schedule a run or wait for its start time. Chain date-range and time-of-day conditions to require both a date and a daily time window.

The canvas includes a floating node library: hover or focus an icon to see its name, then click or drag it onto the canvas to add a step. It also supports dragging, connecting, node duplication/deletion, undo/redo, zoom, fit-to-view, minimap, and JSON import. The host handles export using the current workflow. Delete selects/removes nodes or connections; ⌘/Ctrl+Z undoes changes.

Add a **Note** from the library and type directly on it. Select text on the note or in its details panel, then choose bold, italic, or strikethrough to format just that selection. The details panel also controls the background color. Drag the note's header to move it. Notes are saved in workflow JSON, including mixed text formatting, but are excluded from exported JavaScript.

Add a **Frame** to group related nodes. Set its name in the details panel, drop nodes fully inside it, or resize its edges around existing nodes. Drag the frame's header to move all its contents together. Drag a node outside to ungroup it. Deleting a frame keeps its nodes and connections; duplicating it copies its contents and internal connections. Frames and membership are saved in workflow JSON and support undo/redo. Frames are top-level canvas containers and are excluded from exported JavaScript.

## Activity

The **Activity** tab shows recent actions with the username, action, and time. The builder records workflow edits, imports, and test previews. The demo host records exports in the same activity store. Undo removes the reverted edit's activity entry; Redo restores that original entry, including its username and timestamp. Typing and repeated keyboard moves are grouped into a single undoable edit and activity entry. Selecting nodes, panning, and zooming do not add entries. JavaScript and JSON remain available through **Export workflow**.

Pass a stable store instance to connect the activity feed to your application. Create a separate store for each workflow so their histories remain separate:

```tsx
import { createActivityStore, VisualDXPBuilder, type ActivityEntry } from 'visual-dxp';

const initialActivity: ActivityEntry[] = [];
const activityStore = createActivityStore(initialActivity);

export function ExperienceEditor() {
  return <VisualDXPBuilder activityStore={activityStore} activityUser="Daniel Beltrán" />;
}

// When the host receives the latest activity from its server:
// activityStore.replaceEntries(serverEntries);
```

An `ActivityEntry` has `{ id: string, username: string, action: string, timestamp: string }` and an optional structured `message: { key, params }`. Builder-generated entries include `message` so the activity panel can render them in the viewer’s language; persist it together with the English `action` snapshot. `timestamp` is an ISO date string. See [Internationalization](docs/i18n.md). The public `ActivityStore` contract is:

```ts
interface ActivityStore {
  getSnapshot(): readonly ActivityEntry[];
  subscribe(listener: () => void): () => void;
  append(entry: ActivityEntry): void;
  remove(id: string): void;
}
```

`getSnapshot` must return the same array reference until entries change. Publish a new immutable snapshot and notify subscribers when local or server updates arrive; `subscribe` returns an unsubscribe function. `append` and `remove` should update the local snapshot synchronously. A production adapter can then persist entries or their deletion asynchronously through the host's API, handling retries and reconciling server updates by entry ID. Undo targets the original entry's ID and store, leaving unrelated activity untouched. Edits undone before their activity is saved cancel the pending entry. The included `createActivityStore` supplies these in-memory operations plus `replaceEntries` to accept a complete updated history from the server.

The builder does not contact an activity server or store activity in localStorage itself; embedded builders start with an empty in-memory activity history unless the host supplies a store. This project's demo supplies a localStorage-backed store under `visual-dxp-activity-v1`, alongside the workflow saved under `visual-dxp-workflow-v1`. Activity updates, including Undo removals and Redo restorations, are saved automatically. Missing or invalid saved history starts empty; if browser storage is unavailable or full, activity continues in memory.

## AI workflow assistant

The **AI chat** button to the left of Canvas Help opens a conversation for creating, updating, removing, and connecting steps. It sends the current workflow and selected node with each message. Valid edits are applied together as one undoable change. If you edit the canvas before the assistant commits its batch, that batch is rejected so your changes are preserved. Chat history stays in memory and is not saved to browser storage. Replies appear incrementally as the provider generates text. Available reasoning summaries stream into a collapsible **Reasoning summary** section; they are kept separate from the answer and excluded from subsequent chat history. The assistant can commit its complete, validated edit batch before streaming its final explanation. Editing tools are disabled after commitment. Stopping or interrupting the explanation keeps already-applied edits, which can be reverted with Undo; interruption before commitment applies no edits. Backends without the `workflow-ready` event continue applying edits at the end of the response.

The demo configures the reusable builder with the same-origin endpoint:

```tsx
<VisualDXPBuilder ai={{ endpoint: '/api/ai/chat', credentials: 'same-origin' }} />
```

AI is enabled **only** by an explicitly supplied, nonempty `ai.endpoint`. There is no implicit endpoint or environment-based opt-in. Omit `ai`, or pass an empty endpoint, to hide both the assistant and AI Settings; saved browser settings do not enable either feature.

```tsx
// Assistant and AI Settings tab (default when endpoint is supplied).
<VisualDXPBuilder ai={{ endpoint: '/api/ai/chat', credentials: 'same-origin' }} />

// Assistant only. Existing settings stay saved; unlock/lock/remove remain in chat.
<VisualDXPBuilder ai={{ endpoint: 'https://builder.example/api/ai/chat', showSettings: false }} />

// No AI UI or AI requests, even if encrypted browser settings already exist.
<VisualDXPBuilder />
```

AI Settings has accessible **OpenAI**, **Claude**, and **Self-Hosted** tabs with brand/computer icons. Viewing a tab and activating a provider are independent. **Save and activate** persists valid settings before switching providers; failed saves preserve the previous configuration. An unlocked saved configuration can be activated without re-entering its key. The active badge and assistant header identify the selected provider, while readiness/lock errors are shown separately. The compact assistant settings use the same controls.

Each provider retains its own editable model ID and encrypted credentials. Self-Hosted uses an OpenAI-compatible API base URL and optional API key; no encryption passphrase is needed without a key. Model servers can use any HTTP(S) URL reachable from the backend and must support workflow tool calls. Localhost refers to the backend machine, not the visitor’s computer. See [provider and local runtime setup](docs/ai-integration.md).

Browser settings require HTTPS except on localhost, 127.0.0.1 and [::1]. Version-2 settings safely migrate existing OpenAI ciphertext under the historical `visual-dxp-ai-settings-v1` key. Active provider, viewed tab and non-secret configurations are stored separately from workflow data; API keys use AES-256-GCM/PBKDF2-SHA-256 encryption with provider/destination binding. No plaintext keys or passphrases are persisted. Reload locks credentials. Origin changes need session confirmation. Unsaved edits and tab browsing do not affect requests; effective configuration changes cancel requests and block stale edits.

> Your API key is stored encrypted in this browser. The application backend uses it only for the selected provider. It is never included in published sites or workflow exports.

Removing settings preserves provider selection; configure the provider again in AI Settings when needed. Direct provider execution uses Vercel AI SDK Core with request-scoped instances, fixed cloud destinations, configurable Self-Hosted HTTP(S) destinations, no redirects, disabled telemetry and OpenAI `store: false`. Development and debugging execution modes are documented separately in [backend setup](docs/langchain.md). All providers use the same workflow tools and atomic validated edit batches. The shared harness requires a successful `read_workflow` before enabling editing or completion, including streaming and LangGraph execution; mixed initial read-and-edit responses are rejected before any mutation executes. `ai.headers` remains reserved for application authentication/CSRF; provider headers come from saved settings.

The integrated chat route works without app login in development and production. It accepts browser AI Settings or the server’s configured provider credentials and retains same-origin checks and rate limiting. See [AI integration and deployment requirements](docs/ai-integration.md) and [server execution modes](docs/langchain.md).

## Visual element selection

**Customize Page** exposes **Edit page**. Click text to edit it inline; links and images open contextual controls on the right. Move between elements to accumulate changes, use the running list to revisit or remove an edit, and undo within the session. **Save changes** commits the entire list as one undoable workflow edit. Cancel offers to discard an unsaved draft. Reopening the editor reapplies the saved changes to a fresh preview. Advanced controls retain CSS selectors, HTML, classes, visibility, and attributes. Text segment edits preserve surrounding markup. Image replacement clears responsive sources so the selected image is displayed; alt text can be preserved or explicitly cleared.

Page-change summaries use the element’s semantic type and original name, followed by a description such as **Heading · “Good things.” — Text changed to “Something wonderful.”** The `describeElement` helper prefers explicit `data-dxp-label` / `data-visual-dxp-label` labels, accessible names (including `aria-labelledby`, `aria-label`, alt text, and form labels), and visible text. Location distinguishes repeated names and unlabeled elements; a selector is the last fallback. Optional `element: { kind, name?, context? }` metadata is captured before edits and saved with each change, so original names survive reopening, JSON round trips, and AI edits. Existing changes without metadata acquire names when Edit page opens. The summary shows only readable names and changes. Selectors remain available in the page editor’s Advanced controls and continue to identify elements at execution time.

New `dom` nodes store `config.changes`, an ordered array of `{ selector, action, value?, attribute?, imageAlt?, textPath?, element? }`. An empty list is a no-op. Historical single `selector`/`action`/`value` configurations remain executable and convert to a change list when saved in the editor. **Test workflow** and exported scripts use the same operation implementation, resolve incoming variables when the node runs, and pass incoming data onward unchanged. External websites using the installed bridge must update `bridge.js` to enable editing; proxied previews receive the bundled bridge automatically.

Trigger events and anchored Popover nodes expose **Select on website**. Enter a URL, hover to highlight elements, click to retain the selection, and choose **Use element**. You can also enter a CSS selector manually.

The Next.js application routes public external websites through a signed preview proxy for picking, workflow and popover previews, and website connection/branding checks. The proxy replaces upstream framing restrictions, rewrites HTML/CSS resource URLs and redirects, and injects the bridge automatically. Configure `PREVIEW_EDITOR_ORIGIN` (default `http://localhost:3000`) and a separate `PREVIEW_PROXY_ORIGIN` (default `http://127.0.0.1:3000`). Every environment requires an explicit `PREVIEW_PROXY_SECRET` of at least 32 random characters, shared across app instances. See [public preview proxy setup, deployment, and manual testing](docs/preview-proxy.md).

The builder uses opaque sandbox origins for all untrusted previews, including same-origin URLs. It never accesses their DOM directly. The reusable React library defaults to direct connections; supply `previewTransport={createProxyPreviewTransport('/api/preview/sessions')}` to use your host's proxy. For a direct external connection, include the bridge hosted by your editor:

```html
<script src="https://your-editor.example/bridge.js" data-parent-origin="https://your-editor.example"></script>
```

Use the exact editor origin, including its port when relevant, with no trailing slash. The bridge checks the parent window, exact origin, protocol, and session channel. It only operates while the authorized editor activates a picker session and removes selection listeners/outlines on stop.

To verify installation, open the host website's browser console and filter for `[Visual DXP picker bridge]`. The bridge logs when the script loads, why it is inactive, when it starts listening, and when a picker session is ready or stopped. Selection and selector lookup logs confirm interaction without logging page text or selector values. When visiting the website directly, an inactive message is expected; open it in the editor picker iframe to connect.

On a direct visit with a valid `data-parent-origin`, the bridge also makes a same-origin `HEAD` request to check `X-Frame-Options` and enforced CSP `frame-ancestors` against the editor origin. Blocking policies produce a warning; failed requests and unsupported policy syntax produce an unable-to-verify warning. This is a diagnostic, not a guarantee: navigation responses can differ from `HEAD`, and additional ancestors or browser policies can prevent framing. A blocked iframe cannot execute the bridge, so the editor also logs connection failures with troubleshooting guidance.

For direct connections, the target website must permit embedding via its `Content-Security-Policy: frame-ancestors` and `X-Frame-Options` settings. Neither a React component nor this bridge can override browser framing policy. The server proxy changes only the preview response; it does not change the target website's headers. Manual CSS selector entry remains available.

See [MDN: iframe contentDocument](https://developer.mozilla.org/en-US/docs/Web/API/HTMLIFrameElement/contentDocument) and [MDN: postMessage](https://developer.mozilla.org/en-US/docs/Web/API/Window/postMessage) for the browser model.

**Live previews run in an isolated sandbox origin.** The included demo works automatically. Element selection and live previews use the same `/bridge.js` script shown above. The standalone script bundles both bridges and the preview runtime, and works without React or the editor package. It is generated by `pnpm run build:bridge` and automatically before development, tests, application builds, and library builds. Alternatively, install the runtime bridge in the website's bundle:

```ts
import { installPreviewBridge } from 'visual-dxp';
installPreviewBridge('https://your-editor.example');
```

The bridge accepts workflow run/stop commands only from the exact parent origin. Parent messages validate the iframe source, sandbox origin (`null`), protocol and random channel; they carry no settings or credentials. Sandboxing disables access to cookies/localStorage and some integrations. So that cookie steps and cookie conditions can still be tested, the preview bridge keeps `document.cookie` in memory for the previewed page and clears it every time the workflow runs or restarts; expiry (`Max-Age`/`Expires`) is honored, other attributes are ignored, and nothing reaches the real website. Local and session storage stay unavailable, so storage-only matches take their unavailable-data branch. Test those integrations on a dedicated preview origin outside the builder. Serve published sites on a different origin from the builder; paths and storage prefixes do not isolate browser storage. Never install the builder or its settings code into a published site.

## JavaScript export and runtime

Export produces a dependency-free script. Host the downloaded file and load it on the target website:

```html
<script src="/welcome-journey.js" defer></script>
```

It registers triggers, executes actions, and exposes `window.visualDXP`. Reinjecting an exported script first disposes of the previous Visual DXP runtime. Stop it with `window.visualDXP.destroy()`.

You can also use the runtime directly:

```ts
import { createRuntime, exportWorkflow, validateWorkflow } from 'visual-dxp';

const issues = validateWorkflow(workflow);
if (issues.length) throw new Error(issues.map((issue) => issue.message).join('\n'));

const javascript = exportWorkflow(workflow);
const runtime = createRuntime(workflow, { onLog: console.log });
runtime.start(); // Install configured event/page-load triggers.
await runtime.run(); // Or manually run all triggers immediately.
runtime.destroy(); // Abort pending work and remove listeners/popovers.
```

**Run workflow** in the test preview installs the current workflow with `start()`, just like the exported script. Page-load triggers run immediately on the loaded page; clicks, form events, inactivity, and other behavioral triggers respond to interactions inside the preview website. The execution log shows the actions and branches that actually run. **Restart workflow** replaces the active runtime with a fresh run, and **Stop workflow** removes its listeners, cancels pending work, and closes its popovers. Editing the workflow, reloading or navigating the preview website, and closing the modal also stop the active runtime. DOM changes remain on the preview page until it is reloaded; `destroy()` does not revert page mutations or completed HTTP requests.

HTML and DOM actions are author-controlled content. Import workflows from trusted sources, and do not put server secrets in client-side request headers. HTML previews are sandboxed; the exported runtime intentionally inserts authored HTML on your website. The reusable editor/runtime remains independent of Next.js. Application authentication, server persistence, and publishing are supplied by the host.

## Source layout

- `src/app/` — Next.js layout, client-only editor entry, and Node API Route Handlers.
- `src/app/EditorApp.tsx` — demo activity, persistence, and same-origin AI configuration.
- `src/components/App/App.tsx` — reusable demo host UI, project header, test trigger, and export dialog.
- `src/components/VisualDXPBuilder/VisualDXPBuilder.tsx` — independent editor, state/history, import, persistence, and test preview.
- `src/components/` — workflow cards, node inspector, picker, and live preview. Each component has a `ComponentName/` folder containing `ComponentName.tsx` and its imported `ComponentName.css`.
- `src/styles/` — shared theme tokens, base styles, UI controls, and inspector primitives. Keep component-specific rules in the component's own stylesheet.
- `src/lib/runtime/` — workflow execution, conditions, popovers, and trigger modules; `index.ts` exposes the runtime API.
- `src/lib/export.ts` — graph/configuration validation and JavaScript generation.
- `src/lib/picker.ts` — selector generation and iframe highlighting.
- `src/lib/types.ts` — public workflow schema.
- `src/lib/ai.ts` — chat protocol, transport, and validated atomic workflow edits.
- `src/lib/activity.ts` — public activity entries and subscribable in-memory store.
- `src/server/ai/` — integrated agent, tools, independent server workflow validation, HTTP boundary, and deployable graph.
- `docs/ai-integration.md` — same-origin API contract and hosting guidance.
- `src/bridge.ts` — standalone picker and preview entry point, bundled as `public/bridge.js`.
- `public/demo-site.html` — working sample website.

The library entry point is `src/index.ts`. Build outputs include ESM, UMD, TypeScript declarations, CSS, and both public demo/bridge assets. React Flow's custom node and provider APIs are documented at [reactflow.dev](https://reactflow.dev/learn/customization/custom-nodes).

### AI observability

Server-side AI workflows export OpenTelemetry traces, metrics, and opt-in full conversation logs to Grafana Cloud Free (14-day retention), or to the local console when no OTLP endpoint is configured. See [setup, privacy controls, dashboards, and conversation inspection](docs/observability.md). No additional database or monitoring stack is required.

## Experiment (A/B testing)

Add **Experiment** from the Logic section of the node library. Connect a trigger or preceding step to it, then connect its **A** and **B** outputs to the two experiences. It executes only the assigned variant and passes incoming data through unchanged. The execution log shows the selected variant.

**Traffic to A (%)** defaults to 50; B receives the remainder. Whole percentages from 0 to 100 are supported. Assignments are random for new browsers and stored in localStorage on the target website's origin. Returning visitors keep their variant, even if you change the split. Clearing browser storage resets the assignment. Assignments use the node ID by default. An optional `experimentKey` in saved workflows or API configuration can identify the test; changing it starts a fresh test. Nodes using the same key on the same origin share assignments.

The live preview and exported JavaScript use the same execution logic. When storage is unavailable (including sandboxed previews), assignments remain consistent within the current runtime and reset when it restarts. To preview a particular branch, set its traffic to 100% and restart the sandboxed preview. This node allocates experiences; conversion tracking and statistical reporting are not collected automatically.

Saved workflow configuration uses `kind: 'experiment'`, `config: { experimentSplit: 50, experimentKey: 'checkout-v1' }`, and outgoing `sourceHandle` values of `'a'` and `'b'`.


### Optional Google Analytics 4 tracking

Open the **Analytics** tab to the right of **Activity** and select **Google Analytics**. Configure delivery and the optional measurement ID once for the workflow. Every executed Experiment is automatically tracked through `dxp_workflow_step`, with `experiment_id` (the Experiment ID or node ID when empty) and `variant_id` (`a` or `b`). The Experiment node’s Parameters section contains an info box linking directly to Analytics; it has no separate tracking controls. Use **Track event** nodes on the experiment’s paths to mark milestones or confirmed conversions.

Shared settings are saved with the workflow, support Undo/Redo, and apply in preview and exported scripts. Selecting **No tracking** disables workflow and experiment events.

The target website must already have analytics installed. Choose exactly one delivery method:

- **Google tag** calls existing `window.gtag('event', name, parameters)`. An optional workflow `analytics.measurementId` supplies `send_to`; omission uses the tag’s existing destinations.
- **Google Tag Manager** pushes `{ event: name, ...parameters }` to existing `window.dataLayer`. The website owner must configure custom event triggers for workflow lifecycle events and your custom milestone names, data layer variables for the parameters, and GA4 event tags to forward them. A data layer push alone does not deliver a GA4 event.

Visual DXP installs no Google tag, requests no API secret, and does not configure consent. Logs distinguish simulated events, events queued to the selected API (delivery unconfirmed), and unavailable analytics. Missing or throwing analytics never stops the workflow. Editor previews always simulate tracking and show the event name and parameters in the execution log.

Set the shared configuration in `workflow.analytics`:

```json
{ "provider": "ga4", "delivery": "gtag", "measurementId": "G-XXXXXXXXXX" }
```

The Analytics tab’s unified Guide covers Google tag and GTM setup, event verification, custom dimensions, funnel reporting, and data privacy. It explains event-scoped custom dimensions (`experiment_id`, `variant_id`), automatic parameter values, comparison of assignments using `dxp_workflow_step` and custom milestones in Explorations, and verification in DebugView. See [Google’s experiment integration guide](https://developers.google.com/analytics/devguides/collection/ga4/integration), specifically **In-house and custom experiments**, and [GA4 funnel exploration](https://support.google.com/analytics/answer/9327974?hl=en). Visual DXP executes experiments and GA4 reports results; the integration does not create native GA experiments or calculate statistical significance.

### Workflow funnels and custom milestones

Selecting **Google Analytics** in the **Analytics** tab also enables workflow progress events. Set a stable **Workflow ID** and **Reporting version** there. When omitted, these fields default to the workflow name and reporting version `1`; the reporting version is independent of the workflow JSON schema version.

| Event | When it is sent | Additional parameters |
| --- | --- | --- |
| `dxp_workflow_started` | Once per trigger invocation, before executing its path | — |
| `dxp_workflow_step` | After a successful action or condition; excludes triggers, notes, and frames | `step_id`, `step_type`, `step_index`; `branch` for conditions and experiments |
| `dxp_workflow_completed` | After all selected downstream paths finish without execution errors or cancellation | `step_count` |

All three events include `workflow_id`, `workflow_version`, `trigger_id`, and `run_id`. Each trigger invocation gets its own run ID, including overlapping invocations and multiple triggers. Step indexes start at 1 and reflect successful execution order. Repeated nodes emit a step event each time they execute; the Loop node emits its own step after its body iterations finish and before its Done path runs. Failed HTTP requests still pass their error data downstream, but do not emit a successful step or a workflow completion event for that run. Analytics delivery failures do not count as execution errors or stop the workflow.

Add a **Track event** node to mark a milestone on a specific path. Configure a static event name such as `offer_accepted` or `lead_confirmed`. It emits that name with the workflow/run/trigger metadata plus `step_id` and `step_type`, then passes incoming data unchanged. It also receives the normal `dxp_workflow_step` event. Place it after the action or condition that actually confirms the milestone: reaching the end of a workflow, displaying a popover, or clicking a submit button alone does not establish a conversion. In loops, the custom event fires on every execution; it is not deduplicated across runs or iterations.

Event names support 1–40 ASCII letters, numbers, and underscores, starting with a letter. Automatic GA4 web event names and Visual DXP lifecycle/experiment names are reserved; `dxp_`, `query_id`, `google_`, `ga_`, and `firebase_` prefixes are rejected. See [Google’s event naming rules](https://support.google.com/analytics/answer/13316687?hl=en). The optional **Payload (JSON)** field sends explicitly mapped event parameters, e.g. `{ "plan": "{{plan}}", "value": {{price}} }`. It uses incoming-data variables with the same JSON escaping and type preservation as HTTP request bodies. Leave it empty to send only workflow metadata. Missing variables or invalid JSON stop the step; reserved metadata and routing fields cannot be overridden. With GTM, map custom parameters in the GA4 event tag. Do not include personal information or secrets.

Google tag delivery uses the existing `gtag` function and optional measurement destination. For **GTM**, configure custom event triggers for the three lifecycle names and every custom milestone name, data layer variables for their parameters, and GA4 event tags. No tracking means no workflow or milestone events. Previews simulate all events in the execution log.

Register the low-cardinality identifiers you need as event-scoped custom dimensions and build a [GA4 Funnel exploration](https://support.google.com/analytics/answer/9327974?hl=en), for example `dxp_workflow_started → offer_accepted → lead_confirmed`. For automatic steps, filter `dxp_workflow_step` by `step_id` and the workflow ID/version. Verify collection with DebugView. Avoid registering unique `run_id` values as a custom dimension: GA4 funnels count users, while raw event exports can support exact per-run analysis.


## License

Visual DXP is source available under the [Elastic License 2.0 (ELv2)](LICENSE).
Self-hosting for your own use, including internal business use, is allowed.
You may not offer the software to third parties as a hosted or managed service
that gives users access to any substantial set of its features or functionality,
unless you obtain a separate license from the copyright holder.
See [COPYRIGHT](COPYRIGHT) for ownership details.

Use, modification, and redistribution are subject to the full license terms,
including preservation of notices and restrictions on circumventing license keys.
Third-party dependencies remain subject to their respective licenses.
