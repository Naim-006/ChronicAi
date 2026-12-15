"""Index the clinical guideline PDFs in ChromaDB. Safe to run again: only changes are processed."""
import argparse
import asyncio
import logging
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.schemas.documents import IngestReport
from app.services.document_loader import ManifestError
from app.services.knowledge_ingestion import ingest_documents
from app.services.knowledge_store import KnowledgeStore, KnowledgeStoreError


def print_report(report: IngestReport, store: KnowledgeStore) -> None:
    outcomes = {
        path: outcome
        for outcome in ("added", "updated", "unchanged", "failed")
        for path in getattr(report, outcome)
    }
    print(f"\n{'document':<50} {'pages':>5} {'chunks':>6} {'embedded':>8} {'reused':>6}  result")
    for item in report.stats:
        name = item.source_path if len(item.source_path) <= 50 else item.source_path[:47] + "..."
        print(
            f"{name:<50} {item.pages:>5} {item.chunks:>6} {item.embedded:>8} {item.reused:>6}"
            f"  {outcomes[item.source_path]}"
        )

    for title, files in (
        ("Not approved in the manifest, skipped", report.not_ready),
        ("Same file as another, skipped", report.duplicates),
        ("Removed from the database", report.removed),
        ("File is gone but still in the database", report.missing),
    ):
        if files:
            print(f"\n{title}:")
            print("\n".join(f"  {path}" for path in files))
    if report.failed:
        print("\nFailed (any earlier version stays searchable):")
        print("\n".join(f"  {path}: {reason}" for path, reason in report.failed.items()))

    print(
        f"""
PDFs found             {report.pdfs_found}
  indexed              {len(report.added) + len(report.updated) + len(report.unchanged)}\
 ({len(report.added)} added, {len(report.updated)} updated, {len(report.unchanged)} unchanged)
  skipped              {len(report.not_ready) + len(report.duplicates)}
  failed               {len(report.failed)}
Pages                  {report.pages}
Chunks                 {report.chunks}
  embedded now         {report.chunks_embedded}
  reused               {report.chunks_reused}
  not embedded         {report.chunks_not_embedded}
Searchable chunks      {store.searchable_count()}
Database               {store.path}"""
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--prune", action="store_true", help="also remove documents whose PDF is gone")
    prune = parser.parse_args().prune

    logging.basicConfig(level=logging.WARNING, format="%(levelname)s %(message)s")
    logging.getLogger("app").setLevel(logging.INFO)
    try:
        with KnowledgeStore() as store:
            report = asyncio.run(ingest_documents(store, prune=prune))
            print_report(report, store)
    except (KnowledgeStoreError, ManifestError, NotADirectoryError) as exc:
        sys.exit(f"[!] {exc}")
    if report.failed:
        sys.exit(1)


if __name__ == "__main__":
    main()
