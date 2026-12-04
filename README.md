# node-comply

Formerly MasterBPMN. The name has changed; existing browser storage keys,
the `masterbpmn-all-canvases` export identifier and BPMN XML namespace remain
unchanged for compatibility. The repository folder, existing Render service
name and deployment URLs are not renamed by this change.

Claim-led building-analysis planning with Design, Team diagrams and Subject diagrams.

```powershell
npm ci --include=dev
npm run validate
npm start
```

Open `http://localhost:3000`. Express serves the UI and API.

Use **Sign in / Profile** at the top right. After signing in with a
facilitator-created Supabase account, set **My team** and **Update my team**.
Students can change membership themselves; account
registration still happens in Supabase and public signup remains disabled.
Joining a team grants edit access to its workspace; switching removes previous
memberships. **View team**, only in Team diagrams, browses work without changing
membership. **Design** always shows your own team's claim, not the browsed team.

**Function**, between Design and Team diagrams, defaults to your own team.
Double-click a function block, or select it and choose **Edit** in the footer,
to open that exact block
in Function, keeping its diagram context and edit permissions. Select an existing
planned/built-in function or create a named six-C function. The same block,
sockets, notes and results appear in Team diagrams: **Save block** applies
fields to the draft; **Save team diagram** shares that same workspace.
**Show in team diagram** or **Show in subject diagram** returns to the same
selected block without copying. Subject inspection uses **Save subject diagram**;
creation is available only for your own team and adds a planning block, not a Python source file.
Information, claims and process-context blocks remain in the diagram.

Canvas function cards show the name above the team/category capsule, without
repeating a leading six-C category or showing the description. Descriptions
remain in Function. Choose **Suggestion**, **GitHub** (requires a linked A4
entry point), or **Speckle** (only the six predefined adapters). The JSON run
dropdown sits on the first output wire's row. Choose a shared/discovered run,
then click the eye icon immediately to its left to preview it. The icon is
disabled until a run is selected. Choosing/previewing never changes the shared
selection, saves the diagram or sends data automatically. GitHub code still
runs locally.

Team and subject diagrams have a full-width canvas with a floating toolbox:
**Pointer** selects/moves blocks or connects sockets; **New block** opens a
chooser, then a canvas click places the chosen block. Escape cancels placement.
**Eraser** deletes clicked blocks/wires from the draft and stays active until
Escape or **Pointer**. Removing a block also removes its attached wires, using
the same deletion behaviour as before; no online changes occur until Save.

The persistent footer holds feedback/errors, selection actions, backup-resolution
shortcuts, **Fit** and zoom. Copy/Paste/Delete remain available there and through
canvas keyboard shortcuts. Function details live in **Function**, with a return
to the originating diagram. Information/context blocks and connections use a
small details dialog; selecting a subject data wire also exposes **Send request**
in the footer. Close or Escape dismisses a dialog. Read-only diagrams retain
inspection and JSON previews, not editing. There are no permanent side panels.

The former Speckle model/property/IFC/count/display pipeline now consists of
six-C **suggestions** by default. Existing names, IDs, sockets, wires, notes,
implementation links and result/review histories are retained. Authorized
editors receive an unsaved conversion draft; only the normal **Save** shares it.
Read-only inspection does not rewrite the saved diagram or create a recovery
draft. A different or unreadable local backup must be resolved before the
conversion replaces it. Copies and pastes reset these implementation choices
to planning rather than carrying executable opt-in.

**Profile** contains your team's public GitHub repository setting and
**Open repository**. Team members can update the shared setting with
**Update team repository**; concurrent updates are conflict-checked. Existing
registered URLs remain defaults until a setting is saved. This requires the
additive [team-repositories migration](supabase/migrations/20261129_team_repositories.sql),
also included in the combined deployment file described below.

Design and A4 discovery read public GitHub repositories through the server.
For workshop traffic, configure the optional server-only `GITHUB_TOKEN` in
Render as described in [production setup](supabase/README.md).
Both features share a 60-second request cache and display explicit GitHub
rate-limit/reset or access errors. Never put this token in browser settings.

Click **Link GitHub...** beside a block's implementation selector to open that
block in **Function** and find its A4 analyses. The same **Link GitHub function...**
action sits beside **Implementation approach** in the inspector.
Choose an analysis and **Link analysis**, then **Save team diagram** (or
**Save subject diagram**) to share the link. Discovery leaves Implementation
open, including empty results and errors, and does not discard unsaved inspector
fields. The existing **Find A4 analyses** action remains available.
Discovery recognises `A4/.../src/main.py` entry points and
their sibling `results/**/result.json` files, including model-specific run
folders. It does not inspect arbitrary Python helpers or run code.
Committed runs populate automatically when linking; **Refresh from GitHub**
updates the list. Timestamped runs are newest first, with undated runs labelled.
**Preview JSON** inspects a run; **Use this result** fills its exact commit-pinned
link into the existing sharing form. Confirm execution provenance and explicitly
add/select the result; discovery never changes shared selections or histories.

Discovery reads public repositories through the server, with optional server-only
credentials and explicit errors
for private/unavailable repositories, rate limits and incomplete/oversized trees.
Analysis links survive saves, backups, exports and planning copies, but
team/subject copies stay independent. Changing the Profile repository does not
retarget existing links. Developing code follows the branch; discovered result
files are commit-pinned. The file snapshot does not prove which code ran.
**Manual code link (other layouts)** retains the previous hyperlink workflow.

**Settings** contains downloads/imports and backup
controls. **Reload saved version** fetches the online shared version.
**Restore local backup** loads this account's unsaved browser copy without saving
it online; **Keep saved version** resolves a different backup without restoring
it. Settings labels the team and subject being managed; open the subject first.
Errors and backup-choice warnings remain beside the diagram with a Settings
shortcut. Storage keys and permissions are unchanged.

Facilitators can edit every team and subject diagram, even without team
membership. Members edit only their own team and shared subjects. Both can view
saved diagrams and export all diagrams. Account creation and facilitator
assignment remain in Supabase, not an in-app administration panel.

**Team diagrams** contains the viewed team's team-specific planning canvas, edited by
its members or facilitators. **Subject diagrams** contains only five course-wide
canvases in its **Subject** selector: Architecture, Indoor / energy, Structure,
Materials and Build. Any signed-in team member can edit a course canvas.
BPMN editing/upload/mapping controls are hidden; existing BPMN XML and archived
records remain in team saves, recovery and workspace downloads.
**Plan this claim in Team diagrams** takes a Design claim to the team canvas.
Use **New block** to choose a **Suggestion**
with any six-C category, then click to place it. Open **Edit** to name it,
describe its sockets/notes and assign any team or **Assign my team** in Function.
Suggestions remain non-executable
proposals. Use **Save subject diagram** to share edits, or **Save team diagram**
for the separate team workspace. Each focus has conflict-checked revisions,
explicit browser recovery and its own JSON download.

### Building-aware information requests

Facilitators maintain **Settings -> Buildings and models**. The registry starts
with 2508, 2601, 2602, 2606, 2608, 2609 and existing building **308X**.
Add real IFC revision labels and stable, credential-free HTTPS source links
before sending requests. Building identity is separate from revision; revisions
are append-only. No IFC versions or links are invented.

On a shared subject information connection, **Send request** stages a draft
with an exact ready shared JSON result, instructions, requested building/IFC
revision and optional baseline building/revision (for example 308X -> 2606).
Input links must be public GitHub JSON files pinned to a full 40-character commit,
without query strings/fragments. Identifying metadata is limited to 4,000
characters per field. **Save subject diagram** delivers atomically; a failed or
conflicting save delivers nothing and keeps the draft. Team-workspace connections
are not supported for requests.

**Information requests** has Received/Sent views, an awaiting-response badge and
clickable in-app notices opening the exact request. Notices refresh every 30
seconds; opening one marks only your own read state, not team acceptance.
Receiving-team members/facilitators can save **In progress**, **Blocked** (with
an explanation) or **Result returned**. Return an existing saved ready shared
JSON result and explicitly declare its suitability/differences for the requested
models. Requesters/facilitators can cancel; returned/cancelled requests are
closed. **Save response** is independent of diagram saves.

Delivered input/model/function references and response history remain separate
from later diagram selections. Permissions and revision conflicts are enforced
by the server. These are ISO-informed information exchanges, not a prescribed
ISO 19650 workflow, formal approval or Published status. There is no email/push,
hosted execution or BoxBuild implementation.

For the current deployment, where none of the four 29 November scripts has
been applied, run the [combined workshop migration](supabase/releases/20261130_workshop_update.sql)
once after the existing workspace/focus migrations, **instead of all four
component scripts**. It includes repository settings, information exchanges and
ARC-04/STR-27 removal. Referenced team data blocks and rolls back the whole
operation; no participant data is cascaded away. See the
[database setup](supabase/README.md) for prerequisites and alternative histories.
Delivered requests, registry
records, private reads and events live in separate database tables; diagram
downloads/combined exports retain staged drafts but do not export those tables.
See the [workshop guide](WORKSHOP_GUIDE.md) and [database setup](supabase/README.md).

### Week 12: share, review and use results

On a subject contribution, save its **Responsible team**, then use
**Open [team] team diagram** to view the whole team canvas. The return button
restores the subject; browsing does not change membership or editing permissions.
There is no block synchronisation.

On the providing subject block, **Shared results** records a named result link,
model/version, code revision, settings, meaning/units/limitations and readiness.
Add another entry for a new delivery and choose the selected result; old entries
remain. Use commit-specific links for reviewed/used data. The app stores
references, not file copies, and cannot freeze a mutable branch URL.
Entries on team blocks do not automatically appear on subject blocks.

JSON is the preferred result format. **Preview JSON** opens a read-only popup
from retained results in Team diagrams, Subject diagrams or Function, and from
receiver-response history. It shows recorded source/model/revision metadata,
scalar summaries, record tables and expandable nested data. Warnings and null
values remain visible; this is not verification or code execution. Close returns
to the same selection. Historical previews use the response's result reference.
Pretty view labels display limits; **Raw JSON** retains the complete original
source text. Preview fetches only public HTTPS GitHub `.json` file links directly
from the browser, without credentials or a server proxy, with a 2 MiB limit and
15-second timeout. Other sources remain available through **Open exact result**.
Fetched contents are transient and never saved into the diagram.

On the solid information wire from provider to receiver, **Receiver review and
use** records the receiving team and separate review/use outcomes against one
exact result. Changes/clarifications require an explanation; **Used** requires
a receiving-function code link and reflection; **Blocked** requires a reason.
Responses append to history with a snapshot of the result reference/metadata.
Selecting a newer result never silently updates prior responses. **Not reviewed**
on a use-only entry does not erase an earlier review.

These are workshop declarations, not authenticated approvals or proof of
engineering correctness. Any member may edit the shared subject canvas, but
other teams' workspaces remain read-only. Save with **Save subject diagram** to
share changes; recovery, conflict checks, downloads and exports retain the new
fields. Old canvases still load. Do not delete a block/connection whose embedded
result/response history you want to keep. This embedded review/use workflow needs
no additional migration or Python-template change; the separate request inbox
requires the migration described above. See the [workshop guide](WORKSHOP_GUIDE.md).

### Canvas exports and editing

**Download all diagrams** is available after sign-in in **Settings**. It downloads
one JSON file containing the latest saved workspace for every registered team
and all five subject canvases, with team repository metadata, revisions, full
records and archived BPMN XML. Canvases without a shared save are explicitly
listed with `shared: null`. This account's browser recovery drafts are included
separately under `browserRecovery`; they do not replace shared revisions.
The export does not save or switch canvases, include other devices' drafts,
capture in-memory-only edits, or include revision history. Save intended shared
changes before exporting. Reads occur over an interval, not an atomic database
snapshot. A failed read or invalid recovery draft stops the export rather than
producing a partial-success file. This is an inspection/data export, not a full
database backup, and the combined file cannot be loaded by **Import workspace**.
Keep the file private: it contains the course's shared work.

Suggestions use a light grey fill and dashed border. **+ Information input**
adds a square-edged document block: save its value, optional units and reference,
then wire it to a Capture suggestion. This is planning information, not an
executable property loader. Blocks show applied model/version, IFC class/property
path, current count (including zero), or saved Information value. Unsaved
inspector edits do not replace applied values; stale counts are marked not current.

Drag a rectangle from empty canvas space to select overlapping blocks. Hold
Shift/Ctrl/Cmd while dragging to add blocks; Escape cancels. Selection works
with zoom/scroll and in read-only canvases without changing saved data.
Shift/Ctrl/Cmd-click also selects multiple blocks or wires. With the canvas focused,
use Ctrl/Cmd+A to select all, Ctrl/Cmd+C/V to copy/paste, and Delete/Backspace to
delete selected items and wires attached to deleted blocks. Drag or use arrow
keys to move selected blocks together (Shift+arrow moves farther). Toolbar Copy,
Paste and Delete buttons are also available. Text fields keep normal text shortcuts.
To copy between team and subject canvases: select blocks, **Copy selected**,
switch to **Team diagrams** or **Subject diagrams**, then click **Paste**.
To copy between subjects, choose Architecture,
Indoor / energy, Structure, Materials or Build in **Canvas**, then click **Paste**.
The copied-block hint stays visible after switching tabs or subjects, and the
last subject is remembered when returning from Team diagrams. Unsaved-departure
and explicit recovery prompts still apply. Keyboard paste works when
the canvas is focused, not while the Canvas dropdown or a text field has focus.
The clipboard is internal to this browser tab, works across editable canvases,
and clears on refresh or account change. Copies include internal wires and saved
settings, but get fresh identities and no execution results, shared deliveries,
receiver reviews or use declarations. Cross-canvas copies
bring linked planning context, not evidence, approvals or BPMN source links.
Save the destination canvas to share pasted changes. Existing database JSON
storage supports these additions; no further migration is needed.

Apply the additive [focus-canvas migration](supabase/migrations/20261102_focus_canvases.sql)
after the original workspace migration to enable these workflows.

- [Current behaviour and next steps](PROJECT_NOTES.md)
- [Email-code authentication, database setup and pilot checks](supabase/README.md)
- [Changelog](CHANGELOG.md)
- [Standalone student Speckle template](student-template/README.md)
- [Student IFC template (separate repository)](https://github.com/timmcginley/node-comply-template)

### Production deployment

The target URL is `https://tools.boxbuild.dk`. Render uses Node 24.x from
[.node-version](.node-version), installs from the lockfile, then runs the full
test/build gate with `npm run validate` before starting Express.

**Before enabling the optional Speckle implementation**, register a production
Speckle app with this exact callback:

```text
https://tools.boxbuild.dk/speckle/callback
```

Set its public app ID as `SPECKLE_APP_ID` in Render; `SPECKLE_REDIRECT_URL`
must match the callback above and `NODE_ENV` must be `production`.
Production never falls back to the localhost registration. Missing/invalid
settings explicitly disable Speckle, without disabling the rest of the app.
No app secret or personal access token is required.
See the [production setup and release checklist](supabase/README.md#4-deploy-or-run-locally)
for dashboard settings, backup and post-deploy checks.

### Optional Speckle-property implementation

Prefer local IFC/Python analyses for native IFC and IfcOpenShell. Speckle
property records are not native IFC models or IfcOpenShell entities; enabling
this option does not certify that an analysis works.

For the retained experimental property-counting controls, open a suggestion's
**Implementation** and explicitly choose **Speckle properties**. Opt in on
each connected step separately, before reading data. Planning startup makes
no Speckle configuration/authentication/data request. Opting in initializes
the connection controls but does not automatically read or calculate.
Changing implementation approach clears browser runtime drafts; saved
configuration and historical output remain available separately.

In **Model reference**, choose that implementation, connect Speckle, enter a
project URL, choose a model and exact version, then save the reference.
This captures a reference, not the model itself.
Choosing a version only stages it: click **Use selected version** to update the
block's applied reference. The inspector confirms the pending selection.
For troubleshooting, the browser console logs `[node-comply Speckle]` events for
version selection (including ignored selections) and application, with reference
IDs and edit/currentness checks only, never authentication tokens or model data.
**Read model properties** also logs unavailable/ignored actions, clicks, request
starts, version-format resolution, completion counts and failures. A started read
without completion or failure is still pending; disabled reads log their input
or editability checks when the IFC inspector opens.
Unsupported-format errors include the returned schema version and reference
format (not the reference contents), so a rejected version can be diagnosed
without copying network responses.
Object-graph reads show each pending page and received/total child-object count
in the inspector and console. A single GraphQL request (including its response
body) has a 20-second timeout, reported explicitly; no partial result is captured.
Large graphs may require many pages even when each request completes normally.

For the optional IFC-class property-counting example, add and wire suggestions:
**Model reference → Read model data → Select IFC elements → Count elements → Display result**.
Choose the Speckle implementation on all five steps. The controls below retain
their original Speckle/property-reader terminology.
Choose **Read model properties** once in the loader. Its **Model properties**
output can feed several IFC filters, for example one for `IfcWindow` and one
for `IfcSlab`. In each filter, choose the actual property path corresponding to
**Attributes > type** (not Element Type Attributes), enter the exact IFC class,
and choose **Apply IFC filter**. Filtering makes no Speckle request.
In each count block, choose
**Calculate count**, then **Save team diagram**. Count stays disabled until
the IFC filter has captured a current collection; **Go to IFC filter** takes you
to the required read/capture steps. Errors appear in the inspector as well as
the workspace feedback.

Loaded property tables stay in memory in this browser session only. Refreshing
or changing the app account/workspace clears them, but saved IDs/counts and load
provenance remain. To apply a new filter after refresh, read once again in its
loader. A successful reread or changed model/version invalidates downstream
filters/counts; reapply the filters and recalculate. No raw property tables are
added to shared workspace storage or exports.
Existing combined **Capture: IFC elements** blocks remain usable with their
original direct model input and read/capture controls after explicit Speckle
opt-in. They also become suggestions by default; conversion does not rewire
them. To share one read, add a loader and filters; their ID outputs can connect
to Count blocks after deliberately removing the old input wires.

Within the opted-in pipeline, Display value is a read-only text box on the canvas and in its details, with an
editable result label. It accepts one Count output and updates after calculation
without another trigger. Missing/stale data replaces the number with a warning;
a valid zero is displayed as `0`. The displayed value is derived from the saved
Count result rather than stored separately.

This browser-only reader supports both Speckle bundle versions (`schemaVersion: 3`,
`bundle.` reference) and object-graph versions (`schemaVersion: null` or `3`,
32-character content-hash reference). Schema version 3 alone does not imply a
bundle; the reference format determines which supported reader is used.
Bundles use three property tables without geometry; older versions read root JSON
metadata and paginated, projected child properties through the project API.
Both feed the same IFC filter and count unique retained application IDs (using
the instance GlobalId when an older object has no application ID).
Missing data/access is an error, not zero. Changing the source,
class, path or input wire invalidates downstream results. No Python runs and
nothing is published to Speckle. Connect, Check and Compare remain empty.
Category badges and block top accents use the supplied pastel scheme: blue
Capture, red Connect, green Check, purple Calculate/Compare and yellow Communicate.
The canvas remains white and block bodies light grey.

The registered local app uses `http://localhost:3000/speckle/callback`.
Restart Express after rebuilding. `SPECKLE_APP_ID` and `SPECKLE_REDIRECT_URL`
are optional overrides locally but required in production, and must match
the app registration. Use a separate production registration for `tools.boxbuild.dk`.
Grant only the read scopes needed for project/model/version metadata and model
artifact reads; a denied artifact read reports the access/scope issue explicitly.
The private model's raw classification path and data access still need live
validation against the registered app. The bundle reader limits each
property file to 32 MiB, objects/paths to 100,000 rows and values to 2,000,000 rows;
older reads use 250-child pages, at most 100,000 objects including the root, and
a 32 MiB root/child JSON budget. Larger models report an error rather than a
partial count. Detached property dictionaries in old graphs are currently
rejected explicitly rather than counted incompletely.
Saved element IDs/results inherit authenticated cross-team workspace visibility,
so use only models approved for sharing with the class.
No Speckle secret or personal access token belongs in configuration or blocks.

Shared saving requires the Supabase migrations and facilitator-created accounts.
Membership is self-service after sign-in. Until setup is complete, GitHub sources remain
publicly viewable, but shared loading/editing is unavailable.
