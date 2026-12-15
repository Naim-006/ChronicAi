from typing import Annotated, Literal, Union

from pydantic import Field

from app.mcp_server.access import patient_access
from app.schemas.health import MedicationsResult, MedicationStatus
from app.services import health_data


async def get_medications(
    status: Annotated[
        Union[MedicationStatus, Literal["all"]], Field(description="Which medicines to list, or 'all'")
    ] = "active",
) -> MedicationsResult:
    """The signed-in patient's medicines as recorded in ChronicAI. Prescriptions not confirmed yet are listed apart."""
    async with patient_access("get_medications", "medication") as user:
        return await health_data.get_medications(user, status)
