# Develop an analysis tool others can use

Help another team analyse a building without repeating work unnecessarily.
Start with small functions that run, then improve them through feedback.

## Student tasks

### Find your way around

- **Profile** (top right): sign in/out and set **My team**, which controls your
  membership and edit permissions. Configure your team's shared public GitHub
  repository here; browsing another team does not change this setting.
- **Design**: your own team's claim, regardless of which team you are viewing.
- **Function**: select, edit or create one of your own team's functions.
  It edits the same block as Team diagrams, not a separate copy.
  **Save block** applies the fields; **Save team diagram** shares them online.
- **Team diagrams**: your team's analysis steps. **View team** browses another
  team without changing membership; other teams are read-only unless you are a
  facilitator. Use **Save team diagram** to share changes.
- **Subject diagrams**: reusable contributions across teams. Choose **Subject**
  and use **Save subject diagram** to share changes.
- **Settings**: downloads/imports, **Reload saved version**, and local backups.
  A saved version is shared online; a local backup is retained only for your
  account in this browser. **Restore local backup** does not save online.
  **Keep saved version** resolves a different backup without restoring it.
  Settings identifies the team and subject being managed; open the desired
  subject first. Save/error warnings and backup-resolution shortcuts remain in
  the persistent diagram footer.

Both diagram tabs use the same floating toolbox over a full-width canvas:

- **Pointer**: select/move blocks, drag on empty space to select a group, or
  connect an output socket to an input.
- **New block**: choose a six-C suggestion or information input, then click
  empty canvas space to place it. Escape cancels placement. Optional starters
  and older planning blocks are tucked into the chooser.
- **Eraser**: click blocks or wires to remove them from the draft. It remains
  active until **Pointer** or Escape; deleting a block removes its attached
  wires too. Save explicitly to share deletions.

Select an item for footer **Edit**, **Copy**, **Delete** and connection actions;
**Paste** appears after copying. The footer also contains feedback/errors,
**Fit** and zoom. Double-clicking a function opens it in **Function**.
Information/context blocks and connections open in a details dialog instead.
Close or Escape dismisses the dialog. Browsing another team's work still
allows inspection/JSON preview, not editing.

## Week 11: develop your team's tool

Work in **Team diagrams**. You do not need to copy your blocks into a subject
canvas or find a recipient for every internal function.

To work on one step, open **Function**, choose a function or enter a name and
six-C purpose to **Create function**. Define its Needs/Produces sockets and
purpose in Notes. **Show in team diagram** shows how it connects to other steps;
Double-clicking a team or subject function, or selecting it and choosing footer
**Edit**, opens that exact block
in Function. Its team/subject context and permissions stay the same; use
**Show in team diagram** or **Show in subject diagram** to return with it selected.
Subject edits use **Save subject diagram**. Opening Function directly defaults
to your own team.
Creating a function creates a planning block, not a Python file.

The former Speckle pipeline blocks are now suggestions, not automatically
executable functions. Their names, sockets, connections, notes, code links and
histories are preserved. Save the converted team or subject draft explicitly
to share this change; viewing another team's diagram does not modify it.
Resolve any different local backup in Settings first. Copies/pastes return
these blocks to planning.

Use local IFC/Python for native IFC and IfcOpenShell. If a property-counting
experiment specifically needs Speckle, open **Implementation** and choose
**Speckle properties** on each connected step before reading. This restores
the original controls as an optional implementation, not proof of a working
analysis. Speckle records are not native IFC entities. Switching approach
clears browser runtime drafts but retains saved configuration and historical
results; enabling an option never automatically reads or calculates.

In **Profile**, confirm your team's public repository or enter its URL and click
**Update team repository**. The setting is shared with your teammates, not
personal; **Refresh repository settings** reads their latest changes.

Create functions normally, then click **Link GitHub...** beside the block's
implementation selector. This opens the selected block in **Function**, opens
**Implementation** and searches its responsible team's repository. You can also
use **Link GitHub function...** beside **Implementation approach**, or the
existing **Find A4 analyses** button. Discovery leaves the panel open so the
choices, missing-layout message or error remain visible; it does not save edits.
Choose the analysis folder and **Link analysis**, then **Save team diagram**
(or **Save subject diagram**) to retain it online. Its `src/main.py` is the entry
point; its committed `results/**/result.json` runs appear automatically. Discovery
is based on the template layout, not every Python helper or a guarantee that the
code works. **Open code on GitHub** follows the developing branch.

Use **Refresh from GitHub** after committing another run. Preview any available
JSON before reuse; timestamped run folders are newest first. **Use this result**
fills the exact file link into **Add an identified result**, leaving readiness
unchecked and execution provenance for you to confirm. It does not share
automatically. Only committed results are discoverable; ignored/local files are
not uploaded or fetched.

Team and subject links stay independent. Changing your Profile repository does
not silently relink existing blocks or alter shared results and receiver
histories. For a non-template layout, use **Manual code link (other layouts)**.
Private repositories are not supported. Users do not enter GitHub credentials;
an optional server-only token handles workshop request limits. Linking never
executes Python or infers the function's input/output sockets.

### 11.1 Find who needs your analysis

Identify a team that could use your analysis outputs in its own tool.
Your own team can be the first user.

In the relevant block's **Notes**, record:

- Who needs the output?
- What will their tool do with it?

**Responsible team** identifies the provider, not the receiver.

### 11.2 Agree a useful output

Discuss with the receiving team:

- What data should you return, including element IDs and units where relevant?
- Which building model and version will you use?
- What would make the output suitable for their tool?

Name the output under **Produces** and record scope and limitations in **Notes**.
Choose something small enough to implement and test.

For example: "Return door GlobalIds, measured widths and missing-width flags,
so the receiving team's escape-route tool can check its selected doors."

### 11.3 Check your agreement

Ask the receiving team:

> Would this output give your tool the information it needs?

Record their response or any unresolved questions in **Notes**. If no recipient
is available yet, record your intended use and continue; this does not block coding.

### 11.4 Build and test a small function

Follow the [Working Together example](https://github.com/timmcginley/41934/blob/main/Activities/workingTogether.md).
You can start coding now; do not wait for a finished output agreement.

1. Copy the [IFC starter template](https://github.com/timmcginley/node-comply-template) into your existing repository as
   `A4`. This separate repository is the maintained template; there is no
   duplicate starter in the node-comply application repository.
2. Follow its [setup instructions](https://github.com/timmcginley/node-comply-template#readme). In `settings.py`,
   set your local IFC path, keeping the `r` before the quotes:
   `MODEL_PATH = r"C:\Models\building.ifc"`.
   Run the unchanged example first; it counts windows.
3. Edit `window_count/src/main.py`: keep a clearly named callable function, starting with
   `analyse(model)`, and adapt it to one small part of your analysis.
4. Run again and inspect `window_count/results/run-.../result.json`. Each run creates a new
   folder; previous results are not overwritten.
5. Commit your code and link its GitHub folder in the block's **Notes**.

#### Run the example on Windows

Open a terminal in your copied `A4` folder. For first-time setup with
Python 3.14 installed:

```powershell
py -3.14 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe runall.py
```

After editing your function, repeat only the last command. Use your
course-supported Python version if different.

If you already installed IfcOpenShell directly into Python 3.14, you can instead
run `py -3.14 runall.py` from `A4`.
If `python` reports a missing package although `pip` says it is installed,
they may refer to different Python installations. Install packages using the
same interpreter that runs the script, for example
`py -3.14 -m pip install -r requirements.txt` from `A4`.

Run **`runall.py`**, not `main.py`: `main.py` defines the analysis function;
the runner loads your model, calls it and prints the saved result location.

For another analysis, copy the example analysis folder without its results,
rename it and register its callable in the shared `runall.py` as described in
the [template instructions](https://github.com/timmcginley/node-comply-template#add-another-analysis).
Each analysis keeps its own `src` and `results` folders; the shared runner opens
the model once. Do not modify the supplied model between analyses.

Give each function one main Capture, Connect, Calculate, Check, Compare or
Communicate purpose. Report missing information explicitly; do not turn errors
into valid zeros. Update `CHANGELOG.md` for meaningful changes and their effect
on the output.

The starter loads a real IfcOpenShell model and saves JSON locally. It does not
run inside node-comply or automatically share results. We will refine the outputs
from your agreements without requiring you to rewrite the whole tool.

Not every canvas block needs code: some describe decisions or manual activities.
Reuse existing analyses or functions where useful.

**Before the checkpoint:** save with **Save team diagram**. Moving blocks
or clicking **Save block** does not save the workspace to the shared database.

## Week 12: connect tools and exchange results

Revisit **Subject diagrams** to coordinate team contributions without redrawing
every internal function. Use a suggestion block to summarise each team's
contribution, assign its **Responsible team**, and **Save block**.
**Open [team] team diagram** opens that team's whole analysis without changing
your membership; **Back to subject diagram** returns to the subject.
This is navigation, not a synchronised copy of the team's internal blocks.

### 12.1 Share an identified result

Run the tested code on the agreed model and share one selected result, such as
the starter's `result.json`, through your repository. Prefer JSON so other teams
can inspect and reuse the data. Record alongside it:

- The model and version.
- The code revision and settings.
- The output meaning, units and limitations.

Keep previous shared results. Make clear which result is ready for review;
do not make receivers choose between all your test runs. Share only data you
have permission to redistribute.

On the providing **subject block**, open **Shared results** ->
**Add an identified result**. Enter the result link and the information above,
give it a name, mark **Ready for review**, then **Add result and select it**.
Use a commit-specific link for reviewed or used data: branch links can change.
The app records links and descriptions, not copies of result files.
For another delivery, add a new entry rather than replace the previous one.
Team-canvas result entries are not automatically copied to the subject canvas.
Click **Save subject diagram** to share.

#### Preview a result before reuse

On a canvas function, the **Output JSON / run** dropdown lines up with its first
output socket. Choose a run, then click the eye icon to its left to open the
preview. Choosing a run alone does not fetch/open it or change the shared result.
The icon is disabled without a selected run; previews also work in read-only
diagrams. Extra output sockets retain their own names/connections.

Open a retained result entry and click **Preview JSON**. The popup is also
available when inspecting a function or another team's read-only diagram, and
on historical receiver responses. Closing it keeps the same block/connection
selected; previewing does not edit or save anything.

**Pretty** shows labelled values, tables and expandable objects. Check the
source, model/version, revision, units, warnings and limitations before using
the data. Null means null, not zero, and a preview does not certify correctness.
Pretty view shows at most 50 entries per structure and six nested levels, with
explicit notices where limited. **Raw JSON** shows the complete original text.

Use a public HTTPS GitHub `.json` file link (regular file or raw link).
The browser fetches it without credentials or a server proxy; private files
are not supported. Files must be at most 2 MiB and load within 15 seconds.
For other sources or larger files, use **Open exact result**.
Historical responses preview their recorded reference, not the provider's newer
selection. A branch/tag link can still change its file contents; use a full
commit link for reviewed results.

### 12.2 Ask the receiving team to review it

> Is this the agreed output, in a form your tool can use?

Record a short response against the specific result:

- **Ready to try**
- **Needs changes**, with the smallest required change
- **Need clarified**, if the original agreement needs revising

Review checks suitability for the agreed purpose, not universal correctness.

Connect the provider's **Produces** socket to the receiver's **Needs** socket.
Select that information connection, open footer **Connection details**, then
**Receiver review and use**.
Choose the exact result and receiving team, select the review outcome and add
an explanation (required for **Needs changes** or **Need clarified**).
Click **Record response against this result**, then **Save subject diagram**.
Responses belong on the shared subject canvas so the receiver does not need
permission to edit the provider's team workspace. They are workshop declarations,
not authenticated approvals.

#### Request another team's analysis

A wire describes a dependency; a request identifies one particular exchange.
On a shared subject data connection, click **Send request**, choose a ready
shared JSON result with a full commit-pinned public GitHub file link, and describe
what the receiving function should return. Select the requested building and
registered IFC revision, plus an optional baseline (for example existing
**308X** compared with **2606**). IFC links identify context; the actual input
remains JSON. The facilitator must first register real revisions in
**Settings -> Buildings and models**.

Sending stages a local draft. **Save subject diagram** delivers it; leaving it
unsaved does not notify anyone. The saved request keeps its identified input and
model references when you later choose another JSON run. Canvas JSON dropdowns
are for preview only, not delivery selection.

The receiving team opens **Information requests -> Received**, or clicks the
in-app notice. Inspect the exact input/function/connection. Reading does not
accept the work. Use **Save response** to record **In progress**, explain a
**Blocked** request, or return an existing saved ready shared JSON result.
Confirm suitability for the requested buildings/revisions or explain differences.
Run the analysis locally first: the app does not execute Python. New outputs
must be saved in a team or subject diagram before they can be returned.

Senders use **Sent** to see replies or cancel their request. Receiving-team
members and facilitators manage responses; senders/facilitators manage
cancellation. Returned/cancelled requests are closed, and history is retained.
Read markers belong to each person. Notices are in-app only and refresh every
30 seconds.

This is ISO-informed information exchange terminology, not a prescribed ISO
19650 approval/publication process. **Result returned** does not certify a
result or make it Published. The request inbox needs the additive
[information-exchanges migration](supabase/migrations/20261129_information_exchanges.sql),
also included in the [combined workshop deployment](supabase/releases/20261130_workshop_update.sql).
Use the combined file instead of the four component scripts when none has
been applied; follow the [database setup instructions](supabase/README.md).
Diagram exports include undelivered drafts, not the delivered inbox/history or
building registry; those are separate database records.

### 12.3 Use the result in the receiving team's functions

The receiving team tries the result as an input to its own analysis tool.
Check the model version, format, IDs and units. Record any transformations or
extra assumptions.

Keep a reference to the exact result used. Do not silently replace it when the
provider shares a newer result.

In **Connection details** on the same subject connection, choose that exact
result and record **Used**
with a receiving-function code link, or **Blocked** with a reason. Leave the
review at **Not reviewed** if this entry only records use; earlier reviews
remain in the history. **Not tried** does not claim integration.

### 12.4 Explain what it enabled

After trying the result, add one short reflection:

> What did this enable our tool to do, or what was missing?

For example: "Our route-checking function can now flag narrow doors, but cannot
assess doors whose widths are missing."

Passing review and being used are different. If integration is blocked, explain
why rather than claiming successful use.

Put this reflection, including transformations and assumptions, in
**What it enabled, transformations, assumptions or blocker**.
Click **Record response against this result**, then **Save subject diagram**.
Each response retains its result reference and metadata even when the provider
selects a newer result. Copy/paste copies plans, not deliveries or review/use
history; avoid deleting blocks or connections whose history you need to keep.

## Week 13: present your work

### 13.1 Final presentation

Show:

1. Your analysis tool, its recipient and the agreed output.
2. Working code and an identified result from a specific building model.
3. The receiving team's review.
4. How another tool used the result, or what blocked integration.

Explain limitations and what you would improve next.

---

## Staff tasks and development notes

This section is for teaching preparation and node-comply development, not extra
student tasks. Proposed automation below is not currently available.

### Support week 11 first

1. Walk through 11.1-11.3 using existing Notes and Needs/Produces sockets.
   Avoid new forms, ratings or a requirement for demand on every function.
2. At the checkpoint, ask students to save explicitly, then **Download all
   canvases**. The combined export separates shared saves from this browser's
   recovery drafts; it does not collect other devices' unsaved work.
3. Use the [basic IFC starter](https://github.com/timmcginley/node-comply-template) for 11.4 now. Review the
   real handoffs before extending it with output contracts and run metadata.
   Do not promise to complete and test it during the break.
4. Walk through 11.4 locally with a small example. Linking code does not execute
   it in node-comply. Keep source-code review distinct from result review.

### Keep week 12 possible without building it all now

- A subject block summarises a team's contribution. Its responsible-team button
  opens the whole team canvas; it does not synchronise blocks or results.
- Agree stable output identifiers and model identity before automating discovery.
- Use explicit result links and receiver declarations on subject connections.
  Use the information-request inbox for identified building/revision exchanges,
  retaining exact run/output references. Discovered GitHub runs require explicit
  sharing; they are not automatically accepted or sent.
- New test runs must not update consumers. New shared results are updates to
  consider, not automatic replacements for inputs already used.
- Do not add a generic execution engine, duplicate matching, scoring or formal
  approval workflow to support these initial tasks.

### Available starter and proposed extensions

The [basic IFC starter](https://github.com/timmcginley/node-comply-template) is available now: an import-safe
`analyse(model)`, a local runner, JSON output in unique run folders, dependencies,
instructions, changelog and tests. It does not yet generate run provenance or
select results for sharing.

Keep its shared runner and settings at the A4 root, with source and results
under each named analysis. The fuller layout below is a direction for later
extension, not a checklist students must build before coding:

Adapted from Box 3 of
[Wilson et al. (2017), Good enough practices in scientific computing](https://doi.org/10.1371/journal.pcbi.1005510).
Run metadata and shared-result selection are our additions, not the paper's
prescribed structure.

```text
A4/
  README.md
  CHANGELOG.md
  CITATION.cff
  LICENSE
  requirements.txt
  settings.py
  runall.py
  capture-windows/
    data/
      README.md
    doc/
      output-contract.md
    src/
      main.py
    results/
      run-20261116-103000-a82f/
        run.json
        window-areas/
          data.csv
      published.json
```

- Copy a template folder into an existing repository; GitHub's **Use this
  template** normally creates a new repository.
- README: purpose and running instructions. Requirements: Python dependencies.
  Data README: approved inputs and how to obtain the identified model.
  Output contract: record meaning, fields, IDs, units, scope and missing-data
  behaviour.
- Reference existing repository citation/licensing where appropriate. A code
  licence does not grant permission to redistribute models or their data.
- Students edit the callable function in `<analysis-name>/src/main.py`. The shared
  `runall.py` already runs registered functions locally and saves each one's
  `result.json` under `<analysis-name>/results`; it does not
  execute the whole canvas. Add richer metadata around that boundary later.
- Require a short changelog for meaningful changes before updated delivery,
  not every test run. Enforcement is initially by peer review.
- `run.json` would record a unique run ID, model identity/version (ideally a
  local-file hash), code revision and dirty state, settings and named output
  paths. A dirty-state flag alone cannot reconstruct uncommitted code.
- Each run gets a new folder. Preserve shared outputs and use commit-specific
  links to identify the exact files reviewed or consumed.
- `published.json` is a provisional name for a selected run per model version.
  Selection means ready for review, not accepted or used. In ISO 19650 terms,
  that is closer to **Shared** than **Published**; settle naming before automation.
- Execution inside node-comply, automatic provenance records, publication
  selection and folder discovery are not implemented. Local execution and
  manual identified links are available now.

### IFC inputs and datasets

Prefer native IFC/IfcOpenShell for analyses that need the original model.
The retained Speckle-property route is experimental and requires explicit
implementation opt-in; it does not provide native IFC entities. Do not require
every function to receive a model or force downstream functions to use
extracted JSON.

Within one execution, a shared loader can pass real IfcOpenShell entities to
functions. Across independent executions, reopen the same identified IFC and
resolve selections by GlobalId when further interrogation is needed. JSON
records are dictionaries, not IFC entities; publish calculated datasets where
those are the intended inputs. Preserve necessary relationships and explicitly
report missing context.
