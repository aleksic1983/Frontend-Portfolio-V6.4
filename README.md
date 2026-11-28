# Sasa Aleksic — Frontend Developer Portfolio

Personal portfolio of Sasa Aleksic, a frontend developer based in London. It presents four projects with case studies and working in-browser demos.

## Projects

| Project | What it is | Demo |
| --- | --- | --- |
| **SOL** | Salon booking app with a customer booking flow and staff dashboard | [`demos/sol`](demos/sol) |
| **Luna** | Appointment booking system for independent professionals | [`demos/luna`](demos/luna) |
| **3D Real Estate** | Interactive 3D building and apartment explorer (Blender + JavaScript) | [Live site](https://digital-nest-3d-real-estate-en.netlify.app/) |
| **QR Ordering** | Café ordering flow with a table menu and staff order dashboard | [`demos/qr-ordering`](demos/qr-ordering) |

The original SOL, Luna and QR Ordering apps use Supabase. The versions in `demos/` are self-contained portfolio copies that store fictional sample data in the browser's `localStorage`, so they work without a backend.

## Tech

- Semantic HTML, modern CSS (Grid, Flexbox, custom properties) and vanilla JavaScript
- Mobile-first, responsive layouts
- Accessibility basics: skip link, landmarks, visible focus states, `prefers-reduced-motion`
- Lazy-loaded media
- No build step, no dependencies

## Structure

```
index.html          Homepage
projects/           Case study pages
demos/              Self-contained project demos
assets/styles.css   Site styles
assets/main.js      Footer year and lazy video loading
assets/             Screenshots, video, CV and certificates
```

## Running locally

The demos use `localStorage` and service workers, so serve the folder over HTTP instead of opening files directly, for example with the VS Code **Live Server** extension or:

```bash
npx serve .
```

## Contact

- GitHub: [aleksic1983](https://github.com/aleksic1983)
- LinkedIn: [Sasa Aleksic](https://www.linkedin.com/in/sasa-aleksic-247660345/)
