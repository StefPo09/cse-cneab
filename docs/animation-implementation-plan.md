# CȘE CNEAB — Animation Implementation Plan

## Objective

Implement a restrained, consistent animation system across the CȘE CNEAB public website and administration platform.

The intended result is **subtle, modern, and institutional**. Animations should make the application feel polished and responsive without making it look like a flashy portfolio, distracting visitors, or slowing down administrative work.

This is an implementation brief. Inspect the existing repository and adapt the plan to its current architecture, components, routes, and styling conventions. Do not redesign the application or change its content, branding, business logic, permissions, authentication, or API behavior.

## 1. Design principles

1. Prefer small transitions and micro-interactions over large decorative animations.
2. Preserve the existing visual identity:
   - Deep blue: `#02037A`
   - Yellow: `#FFCC00`
   - White: `#FFFFFF`
   - Existing pale blue and pale yellow supporting colors.
3. Preserve the current typography, layout, spacing, and component styling.
4. Use CSS transitions and keyframes for simple effects. Do not add a large animation dependency solely for these interactions.
5. Keep animations short and consistent. Never delay access to content or controls just to complete an animation.
6. Avoid animating every element independently. Animate coherent groups or key interface elements.
7. All interactive controls must remain usable with keyboard, touch, and assistive technologies.
8. Respect the user's `prefers-reduced-motion` setting throughout the application.

## 2. Public website animations

### 2.1 Hero section entrance

- On initial page load, let the main heading, supporting description, and primary actions appear with a gentle fade-in and a very small upward movement.
- Use a short stagger only between these major elements, if it improves the visual hierarchy.
- Do not make visitors wait for the animation before interacting with the page.
- Avoid replaying the entrance animation on every small state update.

### 2.2 Cards and content previews

Apply to relevant cards such as news, events, projects, and other clickable content previews:

- On hover-capable devices, slightly lift the card (approximately 2–4 px).
- Transition shadow and/or border subtly.
- Keep the effect restrained; no dramatic scaling, bouncing, or rotation.
- Ensure touch devices do not depend on hover to reveal information or actions.
- Make the whole card's interactive behavior and focus state clear where applicable.

### 2.3 Navigation

- Add a smooth underline, text-color, or background transition to navigation links.
- Clearly distinguish the current page/active navigation item.
- Animate mobile navigation opening and closing with a short, subtle slide/fade.
- Do not let the menu animation interfere with focus management, Escape-to-close behavior, or screen-reader semantics.

### 2.4 Scroll-based section reveal

- If the public site has distinct content sections, reveal them with a subtle fade-in and slight upward movement as they enter the viewport.
- Use this sparingly for major sections, not every paragraph, icon, or small element.
- Content must remain visible and readable if JavaScript is unavailable or the animation does not run.
- Avoid hiding important content until an observer fires.
- Do not repeatedly replay the reveal animation when users scroll back and forth unless the existing design clearly requires it.

### 2.5 Buttons and links

- Add short transitions for hover, focus-visible, and pressed states.
- Use a small color, border, shadow, or position change consistent with the existing design.
- Keep keyboard focus indicators clearly visible; never replace or remove them with animation.
- Do not use motion as the only indication that an action is available or has succeeded.

## 3. Administration platform animations

The administration platform should prioritize speed, clarity, and functional feedback. Use less decorative motion here than on the public website.

| Component or interaction | Recommended behavior |
|---|---|
| Sidebar | Short, smooth expand/collapse transition |
| Dashboard cards | Subtle entrance on initial page load, only if it does not delay use |
| Notifications/toasts | Small slide-and-fade entrance; quick, unobtrusive exit |
| Modal/dialog | Fade in with a very slight scale or vertical movement; reverse on close |
| Dropdown/select menus | Short fade/slide transition |
| Loading content | Skeleton placeholders where appropriate; avoid unnecessary spinners |
| Form submission | Clear loading state on the submit button; prevent duplicate submissions using existing logic |
| Success/error feedback | Short fade-in; keep messages visible long enough to read |
| Page navigation | Optional, very subtle content fade; do not animate the entire application shell unnecessarily |
| Status changes | Smooth visual transition when an item changes state, such as Draft to Published |

Important:
- Do not alter the underlying form submission, loading, error handling, authentication, permissions, or API logic.
- Do not imply an action succeeded until the server confirms success.
- Keep validation errors and security warnings immediately understandable.
- Avoid animations that conceal or delay security-related messages, login errors, access-denied states, or account lockout information.

## 4. Timing and motion tokens

Create a small centralized set of reusable timing and easing values, preferably as CSS custom properties in the project's existing global stylesheet or design-token location.

Suggested starting values:

| Token/use | Duration |
|---|---:|
| Fast control hover/focus transition | 150 ms |
| Card hover transition | 200 ms |
| Dropdown/menu transition | 180 ms |
| Modal entrance/exit | 200 ms |
| Toast/notification entrance | 250 ms |
| Public section reveal | 400 ms |
| Optional page-content transition | 150 ms |

Use a consistent, natural easing curve. Prefer ease-out for entrances and ease-in or ease-in-out for exits/transitions. Do not introduce long, springy, elastic, or bouncy motion.

These are target values, not a requirement to force every component to use a different duration. Reuse a small number of tokens.

## 5. Accessibility and reduced motion

This is mandatory.

- Implement a global `prefers-reduced-motion: reduce` strategy.
- When reduced motion is requested, remove or substantially reduce non-essential movement, scroll reveals, staggered entrances, and transforms.
- Keep essential state feedback available without motion (for example, visible status text, icons, and color/border changes that meet contrast requirements).
- Do not make content invisible by default and rely on animation to reveal it.
- Preserve visible keyboard focus indicators.
- Ensure animations do not cause layout shifts, unexpected scrolling, or focus loss.
- Test keyboard navigation and mobile/touch interaction after implementation.

## 6. Performance and implementation constraints

- Prefer `opacity` and `transform` for motion because they are generally less expensive to animate.
- Avoid repeatedly animating layout-affecting properties such as `width`, `height`, `top`, `left`, or large blur effects.
- Avoid continuous looping animations and animated backgrounds.
- Use `IntersectionObserver` only if scroll reveals are implemented and it fits the existing project architecture.
- Clean up observers and event listeners correctly.
- Do not add a new dependency unless the existing stack genuinely cannot support the required behavior. If a dependency is proposed, explain why it is necessary before adding it.
- Avoid changing server-rendered behavior or introducing hydration mismatches.
- Keep animations functional when JavaScript is disabled or fails; essential content must still be displayed.

## 7. Explicitly avoid

Do not add:

- Full-page parallax effects.
- Large animated or continuously moving backgrounds.
- Floating decorative elements.
- Long or elaborate page transitions.
- Excessive bounce, elastic, spin, or zoom effects.
- Animated counters without a meaningful informational purpose.
- Motion that delays access to content or actions.
- Animations on every paragraph, list item, or dashboard value.
- Any animation that makes the admin interface slower or harder to operate.

## 8. Suggested implementation approach

1. Inspect the existing frontend architecture, global styles, shared components, public pages, admin layout, and current tests.
2. Identify reusable components for buttons, cards, navigation, dialogs, dropdowns, notifications, and loading states.
3. Define centralized animation tokens and a reduced-motion rule in the existing styling system.
4. Implement the public-site interactions using shared styles/components where possible.
5. Implement the admin interactions separately, keeping them more restrained and utility-focused.
6. Check all existing pages and responsive breakpoints so the effects work on desktop, tablet, and mobile.
7. Add or update automated tests where the project already tests these behaviors. At minimum, verify reduced-motion behavior and that interactive controls remain accessible and usable.
8. Run the repository's relevant formatting, lint, type-check, build, unit, integration, and end-to-end checks. Use the actual scripts and CI workflow defined by the repository.
9. Fix any regressions introduced by the changes. Do not weaken, skip, delete, or loosen existing tests to obtain a passing result.
10. Summarize the files changed, the animations implemented, accessibility/performance considerations, and the exact test results.

## 9. Scope and Git workflow

- Keep this work focused on animations and the minimal accessibility/performance support required for them.
- Do not modify branding, copy, page structure, business logic, backend behavior, authentication, roles, permissions, database schema, or deployment configuration.
- Do not expose secrets or change environment variables.
- Follow the repository's existing branch and contribution conventions.
- If working through GitHub, create a dedicated feature branch and a pull request rather than committing directly to `main`.
- Ensure commits are authored by the repository owner's requested GitHub identity if the user has specified one.
- Do not merge the pull request or deploy the changes unless the user explicitly authorizes that action.

## 10. Acceptance criteria

The implementation is complete when:

- The public website has subtle hero, navigation, card, button, and selective section-reveal effects where appropriate.
- The admin platform has restrained transitions and clear functional feedback for menus, dialogs, notifications, loading, forms, and status changes.
- The public site and admin platform feel consistent with the existing CȘE CNEAB visual identity.
- No animation blocks or delays access to content or controls.
- Reduced-motion preferences are respected globally.
- Keyboard, touch, and screen-reader usability are preserved.
- No significant layout shifts, hydration issues, or performance regressions are introduced.
- Existing functionality and security behavior remain unchanged.
- All relevant local checks and CI checks pass.

**Overall rule:** if an animation does not improve clarity, feedback, or perceived polish, leave it out. A restrained implementation is preferable to adding motion everywhere.
