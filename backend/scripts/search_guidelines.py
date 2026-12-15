"""
Try the guideline search with real embeddings.

    python scripts/search_guidelines.py "When should metformin be stopped?"

Without a question it scores sample questions, to show where RAG_MIN_SIMILARITY should lie.
"""
import argparse
import asyncio
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.config import settings
from app.services.embeddings import EmbeddingError
from app.services.knowledge_store import KnowledgeStoreError
from app.services.retriever import GuidelineRetriever, RetrievalError, open_retriever

# Answered by the indexed guidelines.
COVERED = [
    "What blood pressure should start drug treatment in adults?",
    "What is the first medicine for type 2 diabetes?",
    "When is a high-intensity statin recommended?",
    "How do I measure my blood pressure at home?",
    "How much salt should an adult eat per day?",
    "Which foods should people with kidney disease limit?",
]
# Not answered by them. The last ones are medical, which is the harder case.
NOT_COVERED = [
    "Who won the football world cup?",
    "How do I reset my email password?",
    "What is the capital of Australia?",
    "How is a broken wrist treated?",
    "What causes migraine with aura?",
    "Which vaccine protects against yellow fever?",
]


async def search(retriever: GuidelineRetriever, question: str, top_k: int) -> None:
    found = await retriever.retrieve(question, top_k=top_k)
    print(f"status: {found.status}, cutoff {settings.RAG_MIN_SIMILARITY}")
    for item in found.results:
        chunk = item.chunk
        pages = str(chunk.page_number) if chunk.page_end == chunk.page_number else f"{chunk.page_number}-{chunk.page_end}"
        print(f"\n[{item.similarity:.3f}] {chunk.organization}, {chunk.filename}, PDF page {pages}")
        print(chunk.text[:400])


async def calibrate(retriever: GuidelineRetriever) -> None:
    best = {}
    for title, questions in (("Covered", COVERED), ("Not covered", NOT_COVERED)):
        print(f"\n{title} by the guidelines, best similarity:")
        best[title] = []
        for question in questions:
            found = await retriever.retrieve(question, top_k=1, min_similarity=-1)
            if found.status == "empty_index":
                raise RetrievalError("Nothing is indexed yet. Run scripts/ingest_guidelines.py first.")
            [item] = found.results
            best[title].append(item.similarity)
            print(f"  {item.similarity:.3f}  {question}  ({item.chunk.filename}, PDF page {item.chunk.page_number})")

    lowest, highest = min(best["Covered"]), max(best["Not covered"])
    print(f"\nLowest covered {lowest:.3f}, highest not covered {highest:.3f}, cutoff now {settings.RAG_MIN_SIMILARITY}")
    if lowest > highest:
        print(f"Suggestion: RAG_MIN_SIMILARITY={(lowest + highest) / 2:.2f}")
    else:
        print("They overlap, so no cutoff separates them. Stay below the lowest covered score.")


async def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("question", nargs="?")
    parser.add_argument("--top-k", type=int, default=settings.RAG_TOP_K)
    arguments = parser.parse_args()
    async with open_retriever() as retriever:
        if arguments.question:
            await search(retriever, arguments.question, arguments.top_k)
        else:
            await calibrate(retriever)


if __name__ == "__main__":
    # Extracted text contains symbols that the Windows console encoding lacks.
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    try:
        asyncio.run(main())
    except (EmbeddingError, KnowledgeStoreError, RetrievalError, ValueError) as exc:
        sys.exit(f"[!] {exc}" + (f" ({exc.__cause__})" if exc.__cause__ else ""))
