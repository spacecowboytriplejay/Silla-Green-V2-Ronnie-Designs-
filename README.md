# Silla Green · website V3 (Black and Gold)

Static site. No build step. Vercel project `silla-green-v2-ronnie-designs`, framework preset **Other**, live at sillagreen.com.

V3 is a rebuild from Ronny Stengert's 2026 company profile (Black & Gold, 17 pages). The site follows the profile page for page so print and web carry one CI. V2 (sand and mint, Skywell, Huawei, Eco Farm) is retired; it stays in git history.

---

## Brand tokens (sampled from the profile pages)

| Token | Value | Use |
|---|---|---|
| Ink | `#0D0C0C` | Page black |
| Ink 2 | `#121111` | Alternating section black |
| Panel | `#161515` | Cards |
| Gold | `#D3AE62` | Emphasis words, numbers, rules |
| Foil | `assets/sg/gold-foil.jpg` | Diagonals, closing triangles, primary buttons |
| Teal | `#2A9D8F` / `#39B3A3` | Eyebrows and icons (from the leaf) |
| Text | `#C8C7C7` | Body copy |

**Typeface: Raleway only**, self-hosted in `assets/fonts`.

Photography is greyscale, as in the profile. Every rendered image carries a "Concept visualisation" label, as in the profile.

---

## Page map (profile page → site section)

| Profile | Section |
|---|---|
| 1 Cover | `#top` hero |
| 2 Who we are | `#who` |
| 3 Why fleets stay on diesel | `#problem` |
| 4 One owner, five steps | `#approach` |
| 5 How a hub works | `#hub` |
| 6 What we deliver | `#services` |
| 7 Pilot 01, the N1 Green Corridor | `#pilot` |
| 8 Inside the hub | `#layout` |
| 9 Designed megawatt-ready | `#freight` |
| 10 South Africa first | `#where` |
| 11 Part of Silla Global | `#group` |
| 12 Roadmap | `#roadmap` |
| 13 to 16 Chairperson and leadership | `#leadership` |
| 17 Contact | `#contact` |

## Deliberate differences from the PDF

Public web is indexed and permanent, so a few lines are held tighter than the profile:

1. **Pilot 01 tense.** "will run five electric buses" and "a hub designed for on-site solar", not "puts into service" and "solar-powered hub". The pilot is in development; the site does not describe it as operating.
2. **How a hub works.** "is designed to generate, store and deliver", for the same reason.
3. **Partners.** Grey Matter Engineering is named. The clean power and charging operator is described, not named, until the consortium is cleared for public naming. To restore, add a second `.partner` block in `#group`.
4. **Bios.** Africa Media Fund lines removed from the Chairperson and CIO bios. Jan Aphane's advisory role is described as "traditional leadership in Makhado" rather than naming the Chief.
5. **Contact.** `info@sillaglobal.com` until a Silla Green mailbox exists. No company registration number until verified.
6. **Disclaimer** carried from page 17.

## Files

| Path | What |
|---|---|
| `index.html` | Whole site. CSS and JS inlined. |
| `links.html` | Link-in-bio page at `/links`. |
| `assets/sg/` | Images cropped from the profile, wordmark, G monogram, foil, grain, favicons. |
| `assets/fonts/` | Raleway, 6 weights, woff2. |
| `og.jpg` | 1200x630 share card. |
| `robots.txt`, `sitemap.xml`, `vercel.json` | Indexing, caching, security headers. |

Note: `/assets/*` is cached for 30 days. Ship changed images under new filenames rather than overwriting.

Scroll reveals respect `prefers-reduced-motion`.
