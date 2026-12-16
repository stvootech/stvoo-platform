# Stvoo UI

The canonical source lives in `stvoo-platform/packages/stvoo-ui`. Edit here, bump the
version, and release once for all consumers. Published webapps consume an exact,
checked-in `.tgz` release, so builds need neither another app's source checkout
nor credentials for a private package registry. No CSS is fetched at runtime.

- `@stvoo/ui/styles.css`: shared base CSS, focus, surfaces, forms and selection.
- `@stvoo/ui/auth.css`: responsive account-access layouts and visual scene.
- `@stvoo/ui/tailwind-preset`: colors, font stack and shadows.
- `@stvoo/ui/content`: include `uiContent()` in Tailwind content configuration.
- `@stvoo/ui/button`, `/input`, `/card`, `/badge`, `/modal`, `/cn`: React/native
  primitives. The consuming app owns authentication, routing, data, permissions,
  branding resolution and specialized date/calendar behavior.
- `@stvoo/ui/classes`: class builders for native HTML applications such as admin.
- `@stvoo/ui/postcss`: expand shared CSS imports in native PostCSS pipelines.

Import `styles.css` once in global CSS. Import `auth.css` only when using the
account-access layout. Each application can retain app-scoped overrides.

For apps without Tailwind, import `@stvoo/ui/standalone.css` and wrap shared controls in `className="stvoo-ui"`. Its utilities are scoped and do not reset application styles. Never import the native HTML server renderer into a browser bundle.

Typography is owned by the --stvoo-font-sans token in styles.css and included in standalone.css. Headings and controls inherit this stack; consumers should not load alternate app fonts or redefine font families. The Tailwind font-sans utility references the same token.
