from typing import Annotated

from pydantic import Field

from app.mcp_server.access import patient_access
from app.schemas.health import DocumentSearchResult
from app.services import health_data


async def search_patient_documents(
    query: Annotated[str, Field(min_length=2, max_length=500, description="What to look for, in words, such as 'creatinine' or 'cholesterol result'")],
    limit: Annotated[int, Field(ge=1, le=8, description="Most passages to return, the closest first")] = 4,
) -> DocumentSearchResult:
    """Passages of the signed-in patient's own uploaded documents (lab reports, prescriptions, discharge notes) that match a query."""
    async with patient_access("search_patient_documents", "medical_document") as user:
        return await health_data.search_documents(user, query, limit)
