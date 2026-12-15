# EZConfig Firestore V2

Development defaults to local hardware and builds. Production requires
`HARDWARE_DATA_SOURCE=firestore` and defaults to Firestore builds.
Set `BUILD_DATA_SOURCE=firestore` explicitly in the production configuration
or use `BUILD_DATA_SOURCE=local` for the development file store.
The local adapters require `NODE_ENV=development`.

Reuse the existing Firebase project settings:
`FIREBASE_PROJECT_ID`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`,
`FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY`.
The existing mutation origin check also requires `APP_URL`.
Keep Admin credentials on the server.

## Saved build index

The authenticated V2 list and recent-build queries filter `builds_v2` by
`userId == session.uid` and order by `updatedAt` descending. The standalone
count filters by owner only. The count can succeed while either ordered
query fails.

The composite index is already declared in `firestore.indexes.json`. To
create it manually, open the Firebase project used by the deployment,
select **Firestore Database → Indexes → Composite → Add index**, and set
the collection ID to `builds_v2`, the query scope to **Collection**, the
first field to `userId` **Ascending**, and the second field to `updatedAt`
**Descending**. Choose **Create** and wait for the index to become enabled
before retrying My Builds and Dashboard recent builds. Check the deployed
Firebase project ID if the error persists. The index on the legacy
`builds` collection covers only legacy queries.

Firestore returned `FAILED_PRECONDITION` (9), with an index-required
message, for the V2 ordered query in a read-only check of the configured
project. The V2 count and both legacy queries succeeded. The application
logs the failed V2 operation and Firestore code without customer details.

## Before publication

Review the final dataset and resolve data reuse and pricing approval. The
final validation report must attest to all three approval gates. The seed
script independently checks the final records, approval manifest, references,
and Firestore write budgets. It writes only V2 hardware, support and metadata.
A failed import leaves the catalogue unavailable until a successful rerun.
Run one import at a time. Unreferenced documents from earlier imports are
retained and excluded by catalogue version.

The private research import writes full records to Admin-only storage.
With `visibility: "private-research"` on active metadata, production
projections withhold unreviewed GPU and integrated graphics benchmarks. The existing
licensed CPU exceptions are preserved. Public release requires
`published`, `seedReady`, `dataReuseVerified` and
`priceApprovalComplete` to be true through the reviewed release process.
The approved importer carries the compact benchmark evidence required for
runtime normalization through its projection after the release checks.
An older published record that contains the index alone can still lack the
test configuration needed to resolve a GPU rating. The resolver reports
missing evidence for that case. Release gates apply to any future
publication of that evidence.

### Targeted graphics benchmark release

The active document is `hardware_metadata/catalogue_v2`. The repository
accepts either a complete private research import (`schemaVersion: 2`,
`importState: "complete"`, `visibility: "private-research"`,
`published: false`) or a full release with `published`, `seedReady`,
`dataReuseVerified` and `priceApprovalComplete` set to true. Both paths
also check the version, category counts and selectable motherboard IDs.
The full release validates licensed source and submission references,
reviewed retailer offers and support mappings before publication.

### College project research mode

The college project can use existing CPU, GPU and integrated graphics
research measurements through its normal Free hardware analysis flow.
Set the server switch in `.env.local` for development or in the college
project's deployment configuration.

```env
HARDWARE_DATA_SOURCE=firestore
HARDWARE_RESEARCH_MODE=true
```

Restart the local server after editing `.env.local` or redeploy after
changing the deployment setting. Existing route authentication and saved
build ownership still apply. Setting the switch to `false`, or leaving
it unset, uses the approved production projection. Keep it off for a
commercial rollout until the intended data reuse is approved. Research mode
is a project configuration choice and carries no commercial publication
approval.

The mode uses the existing Firestore import, retains provisional flags
and recorded price summaries, and leaves metadata and component records
intact. Development using the local JSON provider uses the same graphics
switch. The server keys its catalogue projection by the mode so an
approved-only request uses the correct projection.

### Graphics publication review

While research is active, production exposes the existing FPSHQ CPU
gaming exception only when the method and stored score match. The Blender
CPU exception requires the exact approved methodology and official
Blender Open Data measurement URLs and source IDs. A record's
`approvedForProduction: false` is separate from the catalogue gate. It
continues to mark its results as provisional.

The targeted graphics release writes one field on the active metadata
document, `graphicsBenchmarkRelease`. It exposes benchmark evidence for
reviewed GPU and integrated graphics records whose category, ID, active
catalogue version and benchmark/attribution digest match. It preserves the
existing private projection of retailer offers and keeps the original
records, measurements, prices and specifications in place. The same
production projection serves category lists and direct component lookups.

```powershell
node scripts/hardware/review-graphics-publication.mjs --dry-run
```

This offline audit lists exact document paths, benchmark digests,
methodology, evidence URLs and blockers. The current checkout has **zero
eligible records and 97 awaiting review** (76 dedicated and 21 integrated).
The structural validation report passes. Its publication flags are false,
and the retailer approval manifest contains no decisions.

Keep a private JSON review file with the active metadata `version` as
`catalogueVersion`, the reviewer name as `reviewedBy`, an ISO calendar
date as `reviewedAt`, and a `records` array. Include only approved records.
Each entry needs `category`, `id`, the audit's `digest`, a `sources`
object keyed by every reported exact URL with documentary reuse evidence
as the value, a `methodologyReview`, and a `referenceReview`. The review
must cover commercial redistribution and any derived-index or downstream
processing restrictions, including reference data, variant adjustments
and required attribution. The tool checks that the record matches the
review. The reviewer establishes the scope of permission.

```powershell
$ezconfigProject = 'EXISTING_FIREBASE_PROJECT_ID'
node scripts/hardware/review-graphics-publication.mjs --dry-run --approval ./graphics-approval.json --project $ezconfigProject
node scripts/hardware/review-graphics-publication.mjs --apply --approval ./graphics-approval.json --project $ezconfigProject --confirm-project $ezconfigProject
```

The first command checks active Firestore metadata and matching component
documents read-only. The second applies the same checks in a transaction
and writes only the release field. Run it after the updated server code is
deployed. There are no new environment variables. For a replacement, pass
`--replace-release CURRENT_RELEASE_ID` to both commands and include the
complete intended allowlist. Retain the prior review file for recovery.
To withdraw a release, use its exact ID from the audit output or metadata.

```powershell
node scripts/hardware/review-graphics-publication.mjs --rollback RELEASE_ID --project $ezconfigProject --confirm-project $ezconfigProject
```

Withdrawal removes the release field and leaves catalogue records intact.
The server reads refreshed metadata after its 15-second cache window.
Refresh the browser to replace previously loaded component cards. To
restore an earlier still-authorized release, re-run its reviewed manifest
through the dry run and apply.

Use the existing project's deployed Firestore rules and indexes as the
baseline. This checkout has no baseline. The root `firestore.rules` is a merge
fragment. Add it inside the existing database match in a complete ruleset
saved as `firestore.release.rules`. Rules grants are additive. For any
overlapping grant such as `match /{collection}/{document=**}`, include
`!isServerOnlyV2(collection)` in every applicable allow predicate. For a
wildcard that captures the entire path, split it by the first segment so the
predicate can check the collection. Preserve the original conditions for
all other collections. Test unauthenticated and authenticated V2 client
reads and writes, and verify existing legacy and user rules in the emulator.

Merge the root `firestore.indexes.json` addition into the complete index
configuration as `firestore.release.indexes.json`. Preserve existing index
entries and field overrides. Make `firebase.release.json` point to those two
reviewed files and the existing database. For the default database the config
is:

```json
{
  "firestore": {
    "rules": "firestore.release.rules",
    "indexes": "firestore.release.indexes.json"
  }
}
```

## Approved rollout commands

Run from the repository root with Node 22+ and an authenticated Firebase CLI.
Replace the placeholder with the existing project ID:

```powershell
$ezconfigProject = 'EXISTING_FIREBASE_PROJECT_ID'
node scripts/hardware/seed-firestore.mjs --dry-run --project $ezconfigProject
firebase deploy --only firestore:rules,firestore:indexes --config firebase.release.json --project $ezconfigProject
node scripts/hardware/seed-firestore.mjs --apply --project $ezconfigProject --confirm-project $ezconfigProject
```

Enable the production providers after the index is ready and
`hardware_metadata/catalogue_v2` reports the approved version as published.
Validate the authenticated builder and saved builds in that environment.
Existing local drafts stay in the development store.

