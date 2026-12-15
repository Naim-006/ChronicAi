"""The read-only tools of the MCP server. Add new ones to TOOLS."""
from app.mcp_server.tools.blood_pressure import get_blood_pressure
from app.mcp_server.tools.documents import search_patient_documents
from app.mcp_server.tools.glucose import get_glucose_readings
from app.mcp_server.tools.health_summary import get_health_summary
from app.mcp_server.tools.health_trends import get_health_trends
from app.mcp_server.tools.medications import get_medications
from app.mcp_server.tools.patient import get_patient_profile

TOOLS = (
    get_patient_profile,
    get_glucose_readings,
    get_blood_pressure,
    get_medications,
    get_health_trends,
    get_health_summary,
    search_patient_documents,
)
