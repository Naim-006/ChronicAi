from typing import Annotated, Optional

from pydantic import Field

from app.mcp_server.access import patient_access
from app.mcp_server.tools.parameters import EndDate, Limit, StartDate, check_period
from app.schemas.health import GlucoseContext, GlucoseReadingsResult
from app.services import health_data


async def get_glucose_readings(
    start_date: StartDate = None,
    end_date: EndDate = None,
    context: Annotated[Optional[GlucoseContext], Field(description="Only readings taken in this situation")] = None,
    limit: Limit = 30,
) -> GlucoseReadingsResult:
    """The signed-in patient's glucose readings, newest first. Compare values only if their units are the same."""
    check_period(start_date, end_date)
    async with patient_access("get_glucose_readings", "health_metric") as user:
        return await health_data.get_glucose(user, start_date, end_date, context, limit)
