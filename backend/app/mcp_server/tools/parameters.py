"""Parameters that several tools share."""
from datetime import date
from typing import Annotated, Optional

from mcp.server.mcpserver.exceptions import ToolError
from pydantic import Field

StartDate = Annotated[Optional[date], Field(description="First day to include, as YYYY-MM-DD in UTC")]
EndDate = Annotated[Optional[date], Field(description="Last day to include, as YYYY-MM-DD in UTC")]
Limit = Annotated[int, Field(ge=1, le=100, description="Most readings to return, the newest first")]


def check_period(start: Optional[date], end: Optional[date]) -> None:
    if start and end and start > end:
        raise ToolError("start_date must not be after end_date.")
