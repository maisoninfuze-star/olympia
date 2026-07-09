# Olympia — Restaurant, Reception & Catering

Static website for **Olympia Group** (Olympia Grille restaurant + Olympia Reception hall),
3855 A Boul. Saint-Jean, Dollard-Des-Ormeaux, QC. 100% halal — Greek/Mediterranean,
Indo-Pak and Canadian grill fusion.

## Pages

`index` · `about` · `menu` (140 real dishes, 9 categories) · `catering` · `contact` ·
`gift-cards` · `store` · `privacy-policy` · `terms-and-conditions` · `cookie-policy`

## Stack

Static HTML export with the full motion layer: GSAP + ScrollTrigger, SplitType
letter reveals, Lenis smooth scroll, Splide. All assets are local (`assets/`).

## Run locally

```bash
node server.mjs   # http://localhost:8220
```

The server adds extensionless-route resolution (`/menu` → `menu.html`) and correct
MIME types (including `.txt` custom-code files served as JS).

## Contact data

- Restaurant (Olympia Grille): grilleolympia@gmail.com · +1 (514) 626-6626
- Reception: receptionsolympia@gmail.com · +1 (514) 626-6000
- Open 7 days, 11 AM – 10 PM
