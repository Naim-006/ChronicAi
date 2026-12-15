from typing import Annotated

from pydantic import Field

from app.mcp_server.access import patient_access
from app.schemas.health import HealthSummaryResult
from app.services import health_data


async def get_health_summary(
    days: Annotated[int, Field(ge=1, le=365, description="Days covered by the trends and logged doses")] = 30,
) -> HealthSummaryResult:
    """Overview of the signed-in patient: profile, latest readings, trends, medicines and logged doses. Facts only."""
    async with patient_access("get_health_summary", "health_summary") as user:
        return await health_data.get_summary(user, days)
