# Ruse: design direction

## References looked at (live sites)

- Have I Been Pwned, https://haveibeenpwned.com/ : the check box is the page. One input, one button, the verdict replaces the hero. Switzer at 16px body with slight positive tracking (0.16px), headings tightened (-0.96px at 32px), 12px radii.
- urlscan.io, https://urlscan.io/ : the scanned address is the subject; results are listed plainly with the URL first, numbers second. Utilitarian, no decoration.

Shared principles taken: the tool sits above the fold with nothing competing; the address is the hero of the result; plain words over badges; numbers stated, not dramatised.

## Ruse's own idea

A ruse is caught by its tells. The result pulls the address apart and marks each tell on the address itself: the brand being borrowed, the real owner of the domain, the bait words, the swapped characters. People learn to read the next link without us.

## Tokens

- Light by default, follows the system for dark.
- Paper `#F5F3EE`, surface `#FFFFFF`, ink `#16150F`, muted `#6B675C`, rule `#E3DFD5`.
- Verdict colours, used only on verdicts and marks: danger `#C8381E`, caution `#B07A0C`, clear `#2E7048`.
- Dark: paper `#12110E`, surface `#1B1A16`, ink `#F1EEE6`, muted `#A29D90`, rule `#2D2B25`; verdict colours lifted for contrast.
- Type: Instrument Sans for text (400, 500, 600), IBM Plex Mono for every address and number. Headline 40/44 mobile, 56/60 desktop, tracking -0.02em.
- Radius 10px on inputs and cards, 999px only on the small verdict chip. One hairline rule colour; no shadows except the input focus ring.
- Spacing on a 4px grid; sections 72px apart on mobile, 112px on desktop.

## Motion

Only where it explains something. On a result, the address types in left to right, then each tell's mark draws under its characters in order of weight, then the reasons fade up. Under 900ms in total, and nothing moves under reduced motion. No scroll effects, no ambient animation: the page must stay light on a cheap Android phone.
