from app.mcp_server.access import patient_access
from app.mcp_server.tools.parameters import EndDate, Limit, StartDate, check_period
from app.schemas.health import BloodPressureResult
from app.services import health_data


async def get_blood_pressure(
    start_date: StartDate = None, end_date: EndDate = None, limit: Limit = 30
) -> BloodPressureResult:
    """The signed-in patient's blood pressure, newest first. Never fill in the missing half of an incomplete reading."""
    check_period(start_date, end_date)
    async with patient_access("get_blood_pressure", "health_metric") as user:
        return await health_data.get_blood_pressure(user, start_date, end_date, limit)
