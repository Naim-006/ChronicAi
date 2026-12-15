from typing import Annotated

from pydantic import Field

from app.mcp_server.access import patient_access
from app.schemas.health import HealthTrendsResult, TrendMetric
from app.services import health_data


async def get_health_trends(
    metric: Annotated[TrendMetric, Field(description="What to analyse")],
    days: Annotated[int, Field(ge=1, le=365, description="How many days to look back from now")] = 90,
) -> HealthTrendsResult:
    """Average, range, change and direction of one of the signed-in patient's measurements over a period."""
    async with patient_access("get_health_trends", "health_metric") as user:
        return await health_data.get_trends(user, metric, days)
