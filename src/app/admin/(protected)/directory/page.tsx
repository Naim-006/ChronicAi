import { DirectoryCrawlerManager } from "@/components/admin/DirectoryCrawlerManager";

export default function AdminDirectoryPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          Doctor Directory &amp; Web Crawler
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Crawl new specialists from web sources, verify updates, and edit or remove directory entries.
        </p>
      </div>

      <DirectoryCrawlerManager />
    </div>
  );
}
