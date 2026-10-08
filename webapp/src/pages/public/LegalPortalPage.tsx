import React from 'react';
import { ArrowLeft } from 'lucide-react';

interface LegalPortalPageProps {
  onNavigate: (route: string) => void;
}

export const LegalPortalPage: React.FC<LegalPortalPageProps> = ({ onNavigate }) => (
  <div className="min-h-screen bg-page text-secondary py-10 px-4 sm:px-6">
    <main className="max-w-[800px] mx-auto space-y-6">
      <button
        type="button"
        onClick={() => onNavigate('/login')}
        className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-primary transition cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Return to sign in
      </button>

      <header className="space-y-2">
        <h1 className="text-2xl font-bold text-primary">Sygkro Legal &amp; Information</h1>
        <p className="text-sm leading-relaxed">
          Sygkro is an academic inventory management system intended for project
          demonstration and evaluation. This page describes its purpose and current
          prototype capabilities.
        </p>
      </header>

      <section id="privacy" aria-labelledby="privacy-title" className="bg-card border border-border rounded-xl p-6 space-y-2">
        <h2 id="privacy-title" className="text-lg font-semibold text-primary">Privacy</h2>
        <p className="text-sm leading-relaxed">
          The application handles account and profile information, inventory and
          operational data, and activity records. It uses Supabase-backed data when
          configured; some prototype updates and activity records are held in memory.
          This is an academic project environment, intended for project and test data.
        </p>
      </section>

      <section id="terms" aria-labelledby="terms-title" className="bg-card border border-border rounded-xl p-6 space-y-2">
        <h2 id="terms-title" className="text-lg font-semibold text-primary">Terms of Use</h2>
        <p className="text-sm leading-relaxed">
          Use this prototype only for authorized project activities, demonstrations,
          and evaluation. Do not rely on it as a production commercial service.
          Unauthorized access, misuse, or interference with other users' project data
          is not permitted.
        </p>
      </section>

      <section id="security" aria-labelledby="security-title" className="bg-card border border-border rounded-xl p-6 space-y-2">
        <h2 id="security-title" className="text-lg font-semibold text-primary">Security &amp; Compliance</h2>
        <p className="text-sm leading-relaxed">
          The interface demonstrates role-based access controls and sign-in workflows.
          The Supabase/PostgreSQL schema includes row-level security policies and audit
          triggers. Some interface updates and activity records currently remain in
          memory; active protections depend on the deployed configuration. These
          features do not establish compliance certification or an independent audit.
        </p>
      </section>

      <section id="about" aria-labelledby="about-title" className="bg-card border border-border rounded-xl p-6 space-y-2">
        <h2 id="about-title" className="text-lg font-semibold text-primary">About This System</h2>
        <p className="text-sm leading-relaxed">
          Sygkro is an Inventory Management &amp; Catering System developed as a senior
          Information Systems academic project. It demonstrates inventory operations,
          access control, reporting, and related system functionality. It is not
          currently presented as a public commercial SaaS.
        </p>
      </section>
    </main>
  </div>
);
