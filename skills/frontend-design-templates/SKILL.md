---
name: frontend-design-templates
description: Mandatory basis for starting or restructuring a frontend application — the shared app-template shell, two navigation levels, Tailwind 4 @theme palette and EventCompass styleguide.
---

# Frontend Design Templates

Every frontend application starts from the shared template, not from a blank
page and not from a new visual language. The template **is** the appearance and
the structural pattern; it is not a starting point to redesign.

## Where

- Templates: `~/Projects/wyssmann.com/documents/design/templates/`
- Web application: `app-template/` — React 19, React Router 7, Tailwind 4, Vite.
- Authority chain: `app-template/README.md` (structure and rules) →
  `app-template/STYLEGUIDE.md` (condensed UI reference) →
  `DOC-WE-DES-EVCMP-0001-EventCompass-Styleguide` (binding DOC). Each level
  defers to the next; where they disagree, the DOC wins.
- Copy the template into the new project. Do not import it at runtime and do
  not edit the template in place while building an app.

## What you adopt

- **The two shells.** Public (signed out): `AppHeader` → `main` → `AppFooter`.
  Authenticated: `AppHeader` → `PrimaryNavBar` → `ViewBar` → content →
  `AppFooter`.
- **The shared shell components** — `AppHeader`, `PrimaryNavBar`, `ViewBar`,
  `AppFooter`, `ViewActionControl`, `NavOverflowMenu`, `appNavIcons`. Used as
  they are, never rebuilt per screen.
- **The Tailwind 4 `@theme` palette** in `src/index.css`, the only place colour
  is declared. No second palette and no colour literals at call sites.
- **The typography and shape rules** from the styleguide: one control height at
  any viewport (`min-h-[44px] md:min-h-[36px]`), one radius for anything with an
  edge (`rounded-lg`), line-art icons from a registry.
- **`appNavigation.ts`** as the navigation model — pure data, testable, not JSX
  conditionals.

## Never

- Invent a bespoke layout, navigation scheme, colour scale or spacing rhythm.
- Add a component the template already has.
- Build a screen before deciding which shell it belongs to.
- Treat a deliberate simplification (overflow folding, data table, date field,
  record panel) as licence for a second vocabulary — pull the source component
  from `eventgenie` instead.

## When the template lacks something

Its README lists what was dropped on purpose and where each piece lives in the
source repo. Bring back that component **with its tests** rather than writing a
new one. A genuinely new need belongs in `documents/design` first, so the
template, the styleguide and the binding DOC change together.
