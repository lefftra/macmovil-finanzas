# ProfitFlow - Project Profitability Management

This is a modern full-stack web application scaffold for managing project profitability, built with Next.js (App Router), TypeScript, Tailwind CSS, and Supabase.

## Tech Stack
- **Framework:** Next.js 14 (App Router)
- **Language:** TypeScript
- **Styling:** Tailwind CSS (configured with dark mode and a premium glassmorphic UI)
- **Database & Auth:** Supabase (`@supabase/ssr` with App Router integration)
- **Icons:** Lucide React

## Getting Started

Follow these steps to get the development environment running:

### 1. Prerequisites
Ensure you have [Node.js](https://nodejs.org/) installed on your machine.

### 2. Install Dependencies
Navigate to the project root and install the required dependencies:

```bash
npm install
```

*(Note: If you encounter issues running `npm`, ensure your Node.js and package manager are properly configured in your terminal environment)*

### 3. Environment Variables
Copy the example environment file to `.env.local`:

```bash
cp .env.example .env.local
```

Then, fill out your `.env.local` file with your Supabase project URL and anon key:
- `NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key`

### 4. Run the Development Server
Start the Next.js development server:

```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) with your browser to see the result. You'll see a premium, vibrant overview dashboard with a glassmorphic sidebar and header.

## Architecture & Structure

- `app/layout.tsx`: Root layout implementing the main shell (Sidebar + Header).
- `app/page.tsx`: A visually rich, placeholder dashboard overview.
- `app/api/projects/route.ts`: Example API route using Server Components/handlers for fetching and inserting Supabase data.
- `components/`: Reusable UI components (`sidebar.tsx`, `header.tsx`), built to be premium and adaptive.
- `lib/supabase/`: Supabase client adapters for SSR, Client Components, and Next.js Edge Middleware.
- `middleware.ts`: Secures routes and automatically refreshes Supabase authentication tokens.

## Implementing Supabase Auth & Storage
The scaffold includes `@supabase/ssr` configured across server, client, and middleware. You can easily query the auth state using `supabase.auth.getUser()` in your API routes or server components. Storage can be accessed via `supabase.storage.from('bucket_name')` using similar patterns.
