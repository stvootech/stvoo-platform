# Stvoo Platform

Private shared-source repository for Admin, Business, Modular and future apps.
It is a build/release repository, not another running server. No production
database, hosting deployment, runtime URL or secrets are required.

## Packages

- packages/stvoo-ui: React 18/19 components, native HTML adapters and design foundations.
- packages/stvoo-access: account protocol, authority/adapters and shared access forms.
- packages/stvoo-email: delivery status contract.

UI 0.1.8 is preserved byte-for-byte. UI 0.1.9 adds a scoped standalone stylesheet
so Modular can consume the same components without adopting Business's global
CSS or depending on Business at build time. Each app commits its approved archive.

## Release and adopt

Run npm ci, npm run ui:release, npm test. UI sources/version changes produce a new
immutable archive. Never overwrite an existing version. Preview a consumer update:

    npm run ui:sync -- --target E:/crm-codex
    npm run ui:sync -- --target E:/stvoo-admin
    npm run ui:sync -- --target E:/kitchen-codex

Add --apply to update that consumer's archive, manifest, dependency and lockfile.
Install dependencies and validate/build the consumer before committing/deploying it.
No command commits, pushes, deploys, auto-merges or runs database migrations.
The consumer builds from its own checked-in archive, without this checkout,
private registry credentials or runtime UI downloads from Admin.

Run npm run access:release for the source/Node protocol archive. access:sync also
defaults to preview. Business/Admin keep their existing hash-pinned access source
snapshots at this migration: Admin includes Modular isolation changes that
Business does not yet consume. Do not unify these silently. Modular imports only
the platform protocol entry; its existing authority/session adapter stays local.

## GitHub Free

Create a PRIVATE stvootech/stvoo-platform repository and push the reviewed local
repository when ready. Checked-in archives work without GitHub Packages tokens.
The included read-only CI uses standard runners and performs no cross-repository
writes. Consumers upgrade independently; retain their previous archive/pin for rollback.
Runtime branding can be added separately. Component changes still require an app deploy.
