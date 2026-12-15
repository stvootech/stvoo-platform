# Shared platform

This repository owns shared packages. Consumers receive immutable archives or hash-pinned source snapshots. Never add credentials, app databases or runtime HTTP dependencies to UI. Preserve React 18/19 and native HTML consumers. Never rewrite an existing versioned archive. Sync is a read-only preview unless --apply is explicit; no Git push, deployment, migration or auto-merge. Keep Business/Admin access snapshots unchanged unless an explicit release upgrade is requested.
