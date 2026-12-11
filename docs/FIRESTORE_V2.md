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

## Before publication

Review the final dataset and resolve data reuse and pricing approval. The
final validation report must attest to all three approval gates. The seed
script independently checks the final records, approval manifest, references,
and Firestore write budgets. It writes only V2 hardware, support and metadata.
A failed import leaves the catalogue unavailable until a successful rerun.
Run one import at a time. Unreferenced documents from earlier imports are
retained and excluded by catalogue version.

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

