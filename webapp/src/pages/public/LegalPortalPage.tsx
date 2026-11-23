import React from 'react';
import { ArrowLeft } from 'lucide-react';

interface LegalPortalPageProps {
  onNavigate: (route: string) => void;
}

export const LegalPortalPage: React.FC<LegalPortalPageProps> = ({ onNavigate }) => (
  <div className="min-h-dvh bg-page px-4 py-8 text-secondary sm:px-6 sm:py-10">
    <main className="mx-auto max-w-3xl space-y-5">
      <button
        type="button"
        onClick={() => onNavigate('/login')}
        className="inline-flex min-h-9 items-center gap-2 rounded-sm text-sm text-muted transition-colors hover:text-primary hover:underline cursor-pointer"
      >
        <ArrowLeft aria-hidden="true" className="size-4 shrink-0" />
        Return to sign in
      </button>

      <header className="space-y-2">
        <h1 className="app-page-title">Sygkro Legal &amp; Information</h1>
        <p className="text-sm leading-6">
          Sygkro is an academic inventory management system intended for project
          demonstration and evaluation. This page describes its purpose and current
          prototype capabilities.
        </p>
      </header>

      <section id="privacy" aria-labelledby="privacy-title" className="app-panel space-y-2 p-4 sm:p-5">
        <h2 id="privacy-title" className="app-section-title">Privacy</h2>
        <p className="text-sm leading-6">
          The application handles account and profile information, inventory and
          operational data, and activity records. It uses Supabase-backed data when
          configured; some prototype updates and activity records are held in memory.
          This is an academic project environment, intended for project and test data.
        </p>
      </section>

      <section id="terms" aria-labelledby="terms-title" className="app-panel space-y-2 p-4 sm:p-5">
        <h2 id="terms-title" className="app-section-title">Terms of Use</h2>
        <p className="text-sm leading-6">
          Use this prototype only for authorized project activities, demonstrations,
          and evaluation. Do not rely on it as a production commercial service.
          Unauthorized access, misuse, or interference with other users' project data
          is not permitted.
        </p>
      </section>

      <section id="security" aria-labelledby="security-title" className="app-panel space-y-2 p-4 sm:p-5">
        <h2 id="security-title" className="app-section-title">Security &amp; Compliance</h2>
        <p className="text-sm leading-6">
          The interface demonstrates role-based access controls and sign-in workflows.
          The Supabase/PostgreSQL schema includes row-level security policies and audit
          triggers. Some interface updates and activity records currently remain in
          memory; active protections depend on the deployed configuration. These
          features do not establish compliance certification or an independent audit.
        </p>
      </section>

      <section id="about" aria-labelledby="about-title" className="app-panel space-y-2 p-4 sm:p-5">
        <h2 id="about-title" className="app-section-title">About This System</h2>
        <p className="text-sm leading-6">
          Sygkro is an Inventory Management &amp; Catering System developed as a senior
          Information Systems academic project. It demonstrates inventory operations,
          access control, reporting, and related system functionality. It is not
          currently presented as a public commercial SaaS.
        </p>
      </section>
    </main>
  </div>
);
