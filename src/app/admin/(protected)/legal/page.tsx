import { LegalDocsManager } from "@/components/admin/LegalDocsManager";

export default function AdminLegalPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Legal Documents
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Upload, replace, or remove Terms &amp; Conditions and Privacy Policy documents displayed on sign-in.
        </p>
      </div>

      <LegalDocsManager />
    </div>
  );
}
