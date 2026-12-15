"""What the API's MCP client gives the rest of the backend."""
from typing import Any, Dict, Optional

from pydantic import BaseModel, Field


class McpToolSpec(BaseModel):
    """A tool as the MCP server describes it, read at run time rather than written down here."""

    name: str
    title: Optional[str] = None
    description: str = ""
    input_schema: Dict[str, Any] = Field(default_factory=dict)
    output_schema: Optional[Dict[str, Any]] = None
    read_only: bool = Field(False, description="Only true when the server marks the tool as read-only.")


class McpToolResult(BaseModel):
    """
    The outcome of one tool call. A failed call is a result too, with `ok` false and a message that
    can be shown to the model, so that it can correct its arguments. Problems with the connection
    itself raise McpUnavailable or McpUnauthorized instead.
    """

    tool: str
    ok: bool
    data: Optional[Dict[str, Any]] = Field(None, description="The tool's structured result.")
    text: Optional[str] = Field(None, description="The result of a tool that has no structured result.")
    error: Optional[str] = None
