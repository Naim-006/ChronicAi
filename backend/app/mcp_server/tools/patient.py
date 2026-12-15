from app.mcp_server.access import patient_access
from app.schemas.health import PatientProfileResult
from app.services import health_data


async def get_patient_profile() -> PatientProfileResult:
    """The signed-in patient's profile: name, age, sex, blood group, body measures, allergies and chronic conditions."""
    async with patient_access("get_patient_profile", "health_profile") as user:
        return await health_data.get_profile(user)
