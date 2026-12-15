from typing import List, Literal, Optional

from pydantic import BaseModel, Field


class GuidelinePassage(BaseModel):
    ref: str = Field(..., description="Tag the model must use to cite this passage, such as G1")
    citation: str = Field(..., description="What the reader sees, such as 'World Health Organization 2021, PDF p. 30'")
    title: str
    organization: str
    year: Optional[int] = None
    region: Optional[str] = None
    filename: str
    source_path: str
    page_number: int
    page_end: int
    text: str
    similarity: float


class GuidelineEvidence(BaseModel):
    status: Literal["ok", "no_match", "empty_index", "unavailable"] = Field(
        ...,
        description="'no_match': the library does not cover the question. 'empty_index' and 'unavailable': "
        "it could not be consulted, so nothing can be concluded",
    )
    passages: List[GuidelinePassage] = Field(default_factory=list)


class GuidelineSearchRequest(BaseModel):
    question: str = Field(..., min_length=1)
