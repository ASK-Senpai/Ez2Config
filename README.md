# EZConfig

EZConfig is a web-based PC builder and hardware analysis system developed as an MCA project. It aims to help users select compatible PC components, estimate performance and make informed purchasing decisions within their budget.

**Live website:** [ez2config.vercel.app](https://ez2config.vercel.app)

## Features

Implemented:
- User authentication and account registration
- Dashboard and saved builds overview
- Firebase database integration
- Contact form with Gmail SMTP

Planned:
- Interactive PC builder and compatibility checking
- CPU/GPU bottleneck analysis and FPS estimation
- Component price comparison and budget optimization
- AI-powered hardware recommendations using Groq

## Tech Stack

- Next.js, React, JavaScript
- Tailwind CSS
- Firebase Authentication and Firestore
- Nodemailer (Gmail SMTP)
- Vercel

## Getting Started

```bash
git clone https://github.com/ASK-Senpai/Ez2Config.git
cd Ez2Config
npm install
```

Create a `.env.local` file using `.env.example` as a reference and configure the Firebase and SMTP credentials. Set `APP_URL=http://localhost:3000` for local development.

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Project Status

Under active development. Performance and FPS estimates are intended to be benchmark-based predictions, not actual hardware test results.
