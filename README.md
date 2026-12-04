This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

## Automatic update of Pensadouro LSD

The `scripts/sync_pensadouro.py` script checks the two most recent Pensadouro LSD RSS
posts every hour (at minute 30). For each post, it checks Contentful by link and only
creates and publishes it if it is missing, so repeated runs do not create duplicates.

The homepage reads the two most recent news items from Contentful only. GitHub Actions
rebuilds and publishes the static site every two hours. To enable the importer, add a
`CONTENTFUL_CMA_TOKEN` repository secret with Content Management API access.

The site is rebuilt and published automatically:

- on each push to `main`;
- every two hours, by the schedule (cron) in `.github/workflows/deploy.yml`;
- manually, in **Actions > Build and Deploy via Docker > Run workflow**.

New Pensadouro posts appear on the site after the next synchronization and site build,
usually within two hours.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
